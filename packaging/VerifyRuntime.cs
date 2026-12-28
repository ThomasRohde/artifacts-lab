// Read-only, embedded in per-user Setup. The file list and hashes come from the
// reviewed payload at package time. Never load code or a manifest from the target.
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;

internal static class VerifyRuntime {
    private const int Verified = 0, Damaged = 10, Unknown = 20;
    private static bool Linked(FileSystemInfo path) {
        return (path.Attributes & FileAttributes.ReparsePoint) != 0;
    }

    private static int Main(string[] args) {
        try {
            if (args.Length != 1 || !Path.IsPathRooted(args[0])) return Unknown;
            var root = new DirectoryInfo(Path.GetFullPath(args[0]));
            if (!root.Exists || Linked(root) || Linked(root.Parent) || Linked(root.Parent.Parent)) return Unknown;
            var files = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            var directories = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Payload"))
            using (var input = new StreamReader(stream)) {
                string line;
                while ((line = input.ReadLine()) != null) {
                    var path = line.Substring(66).Replace('/', '\\');
                    files.Add(path, line.Substring(0, 64));
                    for (var dir = Path.GetDirectoryName(path); !string.IsNullOrEmpty(dir); dir = Path.GetDirectoryName(dir))
                        directories.Add(dir);
                }
            }

            // Unexpected files, reparse points or a bad ownership marker stop Setup.
            // A missing or changed payload file can be repaired only for a registered copy.
            var pending = new Stack<DirectoryInfo>();
            pending.Push(root);
            bool damaged = false;
            using (var sha = SHA256.Create()) {
                while (pending.Count > 0) {
                    foreach (var item in pending.Pop().EnumerateFileSystemInfos()) {
                        if (Linked(item)) return Unknown;
                        var path = item.FullName.Substring(root.FullName.Length + 1);
                        if (item is DirectoryInfo) {
                            if (!directories.Contains(path)) return Unknown;
                            pending.Push((DirectoryInfo)item);
                            continue;
                        }
                        string expected;
                        if (!files.TryGetValue(path, out expected)) return Unknown;
                        using (var data = File.Open(item.FullName, FileMode.Open, FileAccess.Read, FileShare.Read)) {
                            var digest = BitConverter.ToString(sha.ComputeHash(data)).Replace("-", "");
                            if (!string.Equals(digest, expected, StringComparison.OrdinalIgnoreCase)) {
                                if (path.Equals(".lab-build", StringComparison.OrdinalIgnoreCase)) return Unknown;
                                damaged = true;
                            }
                        }
                        files.Remove(path);
                    }
                }
            }
            if (files.ContainsKey(".lab-build")) return Unknown;
            return damaged || files.Count > 0 ? Damaged : Verified;
        } catch {
            return Unknown;
        }
    }
}
