// Local CLI and observational hook. Compiled with the in-box .NET Framework.
// No shell evaluation, package lookup, model call, or app startup on the hook path.
using System;
using System.IO;
using System.Net;
using System.IO.Pipes;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;
using Map = System.Collections.Generic.Dictionary<string, object>;

static partial class LabGateway
{
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 2097152, RecursionLimit = 38 };
    static string root, profile, client, file, pipe, kind;
    static byte[] key;
    static Map registration;
    static bool quiet, machine, hook;
    static int timeout = 10000;
    static string Get(Map m, string k)
    {
        object v;
        return m != null && m.TryGetValue(k, out v) ? v as string ?? "" : "";
    }
    static Map Child(Map m, string k)
    {
        object v;
        return m != null && m.TryGetValue(k, out v) ? v as Map : null;
    }
    static long Now()
    {
        return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    }
    static string Id()
    {
        return Guid.NewGuid().ToString("N");
    }
    static byte[] Bytes(string s)
    {
        return Utf8.GetBytes(s);
    }
    static string Sign(string text)
    {
        using (var mac = new HMACSHA256(key))
            return Convert.ToBase64String(mac.ComputeHash(Bytes(text)));
    }
    static string Digest(string text)
    {
        using (var sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(Bytes(text))).Replace("-", "").ToLowerInvariant();
    }
    static string Tag(string name)
    {
        return Digest(client + "|" + name).Substring(0, 20);
    }
    static string ReadInput(int max)
    {
        var b = new char[4096];
        var buf = new StringBuilder();
        int n;
        while ((n = Console.In.Read(b, 0, b.Length)) > 0)
        {
            if (buf.Length + n > max)
                throw new InvalidDataException();
            buf.Append(b, 0, n);
        }
        return buf.ToString();
    }
    static bool Equal(string a, string b)
    {
        if (a.Length != b.Length)
            return false;
        int diff = 0;
        for (int i = 0; i < a.Length; i++)
            diff |= a[i] ^ b[i];
        return diff == 0;
    }
    static void Load(string id)
    {
        string dir = Path.GetDirectoryName(typeof(LabGateway).Assembly.Location);
        var bundled = Path.Combine(dir, "profile.json");
        root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Artifacts Lab", "Profiles", profile, "Gateway");
        string isolated = Environment.GetEnvironmentVariable("ARTIFACTS_LAB_TEST_ROOT");
        if (!String.IsNullOrEmpty(isolated))
        {
            if (!Regex.IsMatch(Path.GetFileName(isolated), @"^ArtifactsLab-test-[\w-]+\z") || !String.Equals(Path.GetDirectoryName(Path.GetFullPath(isolated)), Path.GetTempPath().TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException();
            root = Path.Combine(isolated, "Profiles", profile, "Gateway");
        }
        if (File.Exists(bundled))
        {
            if (Get(Json.Deserialize<Map>(File.ReadAllText(bundled)), "profile") != profile)
                throw new InvalidDataException();
            root = dir;
        }
        if (String.IsNullOrEmpty(id))
            id = File.ReadAllText(Path.Combine(root, kind + ".default")).Trim();
        if (!Regex.IsMatch(id, @"^[a-f0-9]{32}\z"))
            throw new InvalidDataException();
        client = id;
        file = Path.Combine(root, id + ".json");
        if (!File.Exists(file) || (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidDataException();
        registration = Json.Deserialize<Map>(File.ReadAllText(file));
        if (Get(registration, "id") != client || Get(registration, "profile") != profile || Get(registration, "type") != kind)
            throw new InvalidDataException();
        pipe = Get(registration, "pipe");
        if (!Regex.IsMatch(pipe, @"^ArtifactsLab-[a-f0-9]{32}\z"))
            throw new InvalidDataException();
        key = ProtectedData.Unprotect(Convert.FromBase64String(Get(registration, "credential")), Bytes(profile + "|" + client), DataProtectionScope.CurrentUser);
    }
    // A Framework Process.Start can leak the caller's redirected pipe handles
    // into the long-lived tray process. Even a completed CLI or MCP invocation
    // then keeps its caller waiting for EOF. Start with zero inherited handles.
    [StructLayout(LayoutKind.Sequential)]
    struct StartupInfo
    {
        public uint Size;
        public IntPtr Reserved, Desktop, Title;
        public uint X, Y, Width, Height, ConsoleWidth, ConsoleHeight, Fill, Flags;
        public ushort ShowWindow, ReservedSize;
        public IntPtr ReservedBytes, Input, Output, Error;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInfo
    {
        public IntPtr Process, Thread;
        public uint ProcessId, ThreadId;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
    static extern bool CreateProcessW(string application, StringBuilder command, IntPtr processAttributes,
        IntPtr threadAttributes, bool inheritHandles, uint flags, IntPtr environment,
        string directory, ref StartupInfo startup, out ProcessInfo created);

    [DllImport("kernel32.dll", ExactSpelling = true)]
    static extern bool CloseHandle(IntPtr handle);

    // Wake is an installer-only, per-profile opt-in. The executable contains
    // Electron's integrity record for app.asar. Only a fixed version directory,
    // executable name and command line may be launched, never a client-supplied path.
    static bool Wake()
    {
        if (hook || kind != "cli" && kind != "mcp")
            return false;
        var wake = Child(registration, "wake");
        var build = Get(wake, "build");
        var sha = Get(wake, "sha");
        var expiry = Get(wake, "expires");
        long expires;
        if (!Regex.IsMatch(build, @"^\d+\.\d+\.\d+-[a-f0-9]{12}\z") || !long.TryParse(expiry, out expires) || expires != 0 && Now() >= expires)
            return false;
        if (!Equal(Sign("wake|" + profile + "|" + client + "|" + pipe + "|" + build + "|" + sha + "|" + expiry), Get(wake, "proof")))
            return false;
        var isolated = Environment.GetEnvironmentVariable("ARTIFACTS_LAB_TEST_ROOT");
        var program = String.IsNullOrEmpty(isolated) ? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) : isolated;
        var dir = Path.Combine(program, "Programs", "Artifacts Lab", "Versions", build);
        var exe = Path.Combine(dir, "Artifacts Lab.exe");
        if (!File.Exists(exe) || (File.GetAttributes(exe) & FileAttributes.ReparsePoint) != 0 || (File.GetAttributes(dir) & FileAttributes.ReparsePoint) != 0)
            return false;
        using (var fileStream = File.Open(exe, FileMode.Open, FileAccess.Read, FileShare.Read))
        using (var digest = SHA256.Create())
        {
            if (!Equal(sha, BitConverter.ToString(digest.ComputeHash(fileStream)).Replace("-", "").ToLowerInvariant()))
                return false;
            var command = new StringBuilder("\"" + exe + "\" --lab-profile=" + profile + " --lab-background --lab-gateway-wake");
            var startup = new StartupInfo { Size = (uint)Marshal.SizeOf(typeof(StartupInfo)) };
            ProcessInfo created;
            const uint NoConsole = 0x08000000;
            if (!CreateProcessW(exe, command, IntPtr.Zero, IntPtr.Zero, false, NoConsole, IntPtr.Zero, dir, ref startup, out created))
                return false;
            CloseHandle(created.Thread);
            CloseHandle(created.Process);
            return true;
        }
    }
    sealed class Channel : IDisposable
    {
        public NamedPipeClientStream Wire;
        public StreamReader Reader;
        public StreamWriter Writer;
        public Channel(int ms)
        {
            Wire = new NamedPipeClientStream(".", pipe, PipeDirection.InOut, PipeOptions.Asynchronous, TokenImpersonationLevel.Identification);
            try
            {
                try
                {
                    Wire.Connect(ms);
                }
                catch (TimeoutException)
                {
                    if (!Wake())
                        throw;
                    Wire.Connect(timeout);
                }
                Reader = new StreamReader(Wire, Utf8, false, 4096, true);
                Writer = new StreamWriter(Wire, Utf8, 4096, true) { NewLine = "\n", AutoFlush = true };
                string nonce = Id();
                Writer.WriteLine(Json.Serialize(new
                {
                    client = client,
                    nonce = nonce,
                    profile = profile
                }));
                var hello = Json.Deserialize<Map>(Reader.ReadLine());
                string challenge = Get(hello, "challenge");
                string both = profile + "|" + client + "|" + nonce + "|" + challenge;
                if (!Equal(Sign("server|" + both), Get(hello, "proof")))
                    throw new InvalidDataException();
                Writer.WriteLine(Sign("client|" + both));
            }
            catch { Dispose(); throw; }
        }
        public void Dispose()
        {
            Wire.Dispose();
        }
        public Map Send(string line)
        {
            Writer.WriteLine(line);
            string res;
            while ((res = Reader.ReadLine()) != null)
            {
                var answer = Json.Deserialize<Map>(res);
                if (answer.ContainsKey("progress"))
                    continue;
                return answer;
            }
            throw new IOException();
        }
    }
    static string Tools(string value)
    {
        if (value.StartsWith("mcp_", StringComparison.OrdinalIgnoreCase) || value == "call_mcp_tool")
            return "MCP";
        switch (value.ToLowerInvariant())
        {
            case "run_command":
            case "bash":
            case "powershell":
            case "shell":
            case "exec_command":
            case "shell_command":
            case "run_in_terminal":
                return "Shell";
            case "write_to_file":
            case "replace_file_content":
            case "multi_replace_file_content":
            case "apply_patch":
            case "edit":
            case "write":
            case "multiedit":
            case "create":
                return "Patch";
            case "view_file":
            case "read":
            case "read_file":
            case "view":
                return "Read";
            case "glob":
            case "grep":
            case "search":
                return "Search";
            case "web_search":
            case "websearch":
                return "Web search";
            case "update_plan":
                return "Plan";
            case "spawn_agent":
            case "wait_agent":
                return "Agent";
            case "write_stdin":
                return "Terminal input";
            default:
                return "Other tool";
        }
    }
    // Scan only Node's option list. A script's own --test, an option value or
    // --test-reporter alone does not establish that the test runner was used.
    static bool RunsNodeTests(string cmd)
    {
        if (cmd.IndexOf("--test", StringComparison.Ordinal) < 0)
            return false;
        bool start = true, node = false, value = false;
        foreach (Match token in Regex.Matches(cmd, @"[;&|()\r\n]|(?:[^\s'"";&|()]+|'[^'\r\n]*'|""[^""\r\n]*"")+"))
        {
            string word = token.Value;
            if (word.Length == 1 && ";&|()\r\n".IndexOf(word[0]) >= 0)
            {
                start = true;
                node = value = false;
                continue;
            }
            word = word.Trim('\'', '"');
            if (start)
            {
                start = false;
                node = Regex.IsMatch(word, @"(?i)(?:^|[\\/])node(?:\.exe)?$");
                continue;
            }
            if (!node)
                continue;
            if (value)
            {
                value = false;
                continue;
            }
            if (word == "--test")
                return true;
            if (word.Length < 2 || word[0] != '-' || word == "--" ||
                Regex.IsMatch(word, @"^(?:-[ep]|--(?:eval|print|run)(?:=|$))"))
                node = false;
            else
                value = Regex.IsMatch(word, @"^(?:-r|--(?:import|require|loader|experimental-loader|env-file|env-file-if-exists|conditions|test-reporter|test-reporter-destination|test-name-pattern|test-skip-pattern|test-concurrency|test-timeout))$");
        }
        return false;
    }
    static string Category(string tool, string cmd)
    {
        if (tool != "Shell" && tool != "Patch")
            return tool;
        if (tool == "Patch")
            return "Edit";
        if (cmd.Length > 4096)
            cmd = cmd.Substring(0, 4096);
        if (RunsNodeTests(cmd) || Regex.IsMatch(cmd, @"(?i)\b(?:npm(?:\.cmd)?\s+(?:run\s+)?test|dotnet test|pytest|cargo test|vitest|go test)\b"))
            return "Tests";
        if (Regex.IsMatch(cmd, @"(?i)\b(?:npm(?:\.cmd)?\s+run\s+build|dotnet build|cargo build|go build|msbuild|node(?:\.exe)?\s+build\.)"))
            return "Build";
        if (Regex.IsMatch(cmd, @"(?i)\b(?:get-content|cat|type|head|tail)\s"))
            return "Read";
        if (Regex.IsMatch(cmd, @"(?i)\b(?:get-childitem|ls|dir|rg|find|git status|select-string)\b"))
            return "Inspect";
        if (Regex.IsMatch(cmd, @"(?i)\b(?:set-content|out-file|add-content)\b"))
            return "Edit";
        return "Command";
    }
    static int? Number(Map m, string field)
    {
        object v;
        if (m != null && m.TryGetValue(field, out v) && v is int)
            return (int)v;
        return null;
    }
    static void Outcome(Map src, Map d)
    {
        var response = Child(src, "tool_response");
        int? code = Number(response, "exit_code") ?? Number(response, "exitCode") ?? Number(Child(response, "metadata"), "exit_code") ?? Number(src, "exit_code");
        // Codex unified exec frequently supplies only stdout. Recognize numeric
        // runner summaries locally. Never persist output or invent a process exit.
        if (!code.HasValue && (string)d["tool"] == "Shell" && (string)d["category"] == "Tests")
        {
            string raw = Get(src, "tool_response");
            if (raw.Length > 64000)
                raw = raw.Substring(0, 32000) + "\n" + raw.Substring(raw.Length - 32000);
            var totals = Regex.Match(raw, @"(?m)^(?:\u2139|#) tests (\d{1,8})\r?\n(?:\u2139|#) suites \d+\r?\n(?:\u2139|#) pass (\d{1,8})\r?\n(?:\u2139|#) fail (\d{1,8})\r?\n(?:\u2139|#) cancelled (\d{1,8})\b");
            if (totals.Success)
            {
                int total = int.Parse(totals.Groups[1].Value), passed = int.Parse(totals.Groups[2].Value), failed = int.Parse(totals.Groups[3].Value);
                if (total >= passed + failed && total > 0)
                {
                    d["tests"] = total;
                    d["failedTests"] = failed;
                    d["outcome"] = failed > 0 ? "failure" : totals.Groups[4].Value != "0" ? "cancelled" : passed > 0 ? "success" : "unknown";
                    d["evidence"] = "Test summary";
                    return;
                }
            }
        }
        if (!code.HasValue && (string)d["tool"] == "Patch" && Get(src, "tool_response").StartsWith("Success. Updated the following files:", StringComparison.Ordinal))
        {
            d["outcome"] = "success";
            d["evidence"] = "Patch receipt";
            return;
        }
        if (!code.HasValue && (string)d["tool"] == "Shell")
        {
            string text = Get(src, "tool_response");
            if (text.Length > 2048)
                text = text.Substring(0, 2048);
            var match = Regex.Match(text, @"\A(?:(?:Chunk ID: [a-fA-F0-9]+|Wall time: [\d.]+ seconds)\r?\n){0,3}(?:Process exited with code |Exit code: )(-?\d{1,10})\b");
            int actual;
            if (match.Success && int.TryParse(match.Groups[1].Value, out actual))
                code = actual;
        }
        if (code.HasValue)
        {
            d["evidence"] = "Exit code";
            d["exitCode"] = code.Value;
            d["outcome"] = code == 0 ? "success" : "failure";
            return;
        }
        object v;
        if (response != null && response.TryGetValue("isError", out v) && v is bool)
            d["outcome"] = (bool)v ? "failure" : "success";
        else if (response != null && response.TryGetValue("success", out v) && v is bool)
            d["outcome"] = (bool)v ? "success" : "failure";
        else
            d["outcome"] = "unknown";
        if ((string)d["outcome"] != "unknown")
            d["evidence"] = "Tool result";
    }
    static bool InCheckout(string cwd)
    {
        // Folder grants follow a single checkout, not linked paths or nested repositories.
        if (!Regex.IsMatch(cwd, @"^[A-Za-z]:[\\/]"))
            return false;
        string repo = Path.GetFullPath(Get(registration, "directory")).TrimEnd('\\');
        DirectoryInfo here = new DirectoryInfo(cwd);
        if (!(here.FullName.TrimEnd('\\') + "\\").StartsWith(repo + "\\", StringComparison.OrdinalIgnoreCase))
            return false;
        while (here != null)
        {
            if (!here.Exists || (here.Attributes & FileAttributes.ReparsePoint) != 0)
                return false;
            string marker = Path.Combine(here.FullName, ".git");
            bool hasGit = Directory.Exists(marker) || File.Exists(marker);
            if (String.Equals(here.FullName.TrimEnd('\\'), repo, StringComparison.OrdinalIgnoreCase))
            {
                if (!hasGit || (File.GetAttributes(marker) & FileAttributes.ReparsePoint) != 0)
                    return false;
                for (DirectoryInfo parent = here.Parent; parent != null; parent = parent.Parent)
                    if ((parent.Attributes & FileAttributes.ReparsePoint) != 0)
                        return false;
                return true;
            }
            if (hasGit)
                return false;
            here = here.Parent;
        }
        return false;
    }
    static string Normalize(string raw, long at)
    {
        Map src = Json.Deserialize<Map>(raw);
        var cwd = Get(src, "cwd");
        if (!InCheckout(cwd))
            return null;
        string agent = Get(registration, "agent");
        bool agy = agent == "Antigravity";
        if (agy)
        {
            // Read only documented metadata, never result text, paths or prompts.
            src["session_id"] = Get(src, "conversationId");
            var parent = Get(src, "rootConversationId");
            if (parent != "" && parent != Get(src, "conversationId"))
                src["parent_session_id"] = parent;
            src["hook_event_name"] = Get(src, "hookEventName");
            var call = Child(src, "toolCall");
            src["tool_name"] = Get(call, "name");
            src["tool_use_id"] = Get(call, "id");
        }
        string phase = Get(src, "hook_event_name");
        bool failed = phase == "PostToolUseFailure" && (agent == "Claude Code" || agent == "Copilot");
        if (failed)
            phase = "PostToolUse";
        if (!Regex.IsMatch(phase, @"^(SessionStart|SessionEnd|UserPromptSubmit|PreToolUse|PostToolUse|PermissionRequest|SubagentStart|SubagentStop|Stop|Interrupt|PreCompact|PostCompact|PreModelRequest|PostModelRequest)\z"))
            return null;
        var d = new Map { { "agent", Get(registration, "agent") }, { "phase", phase } };
        foreach (var p in new[] { new[] { "session_id", "session" }, new[] { "turn_id", "turn" }, new[] { "tool_use_id", "operation" }, new[] { "parent_session_id", "parent" } })
        {
            string value = Get(src, p[0]);
            if (value.Length > 0 && value.Length < 300)
                d[p[1]] = Tag(value);
        }
        string name = Get(src, "tool_name");
        if (name.Length > 0)
        {
            if (name.StartsWith("mcp__artifacts_lab__", StringComparison.OrdinalIgnoreCase))
                return null;
            string tool = Tools(name);
            object omit;
            if (registration.TryGetValue("excluded", out omit) && omit is System.Collections.IEnumerable)
                foreach (var x in (System.Collections.IEnumerable)omit)
                if ((string)x == tool)
                    return null;
            d["tool"] = tool;
            string cmd = agy ? Get(Child(Child(src, "toolCall"), "args"), "CommandLine") : Get(Child(src, "tool_input"), "command");
            d["category"] = Category(tool, cmd);
            if (tool == "Patch" && cmd.StartsWith("*** Begin Patch", StringComparison.Ordinal))
            {
                var paths = Regex.Matches(cmd, @"(?m)^\*\*\* (?:Update|Delete|Add) File: ([^\r\n]+)");
                if (paths.Count > 0)
                    d["files"] = paths.Count;
                object files;
                if (registration.TryGetValue("files", out files) && true.Equals(files))
                {
                    var refs = new List<string>();
                    foreach (Match m in paths)
                    {
                        var leaf = Path.GetFileName(m.Groups[1].Value);
                        if (refs.Count < 8 && Regex.IsMatch(leaf, @"^[\w.-]{1,80}\.(js|css|tsx?|md|cs|py|rs|go|html|java)\z"))
                            refs.Add(leaf);
                    }
                    if (refs.Count > 0)
                        d["references"] = refs;
                }
            }
            if (phase == "PostToolUse")
            {
                if (failed)
                {
                    d["outcome"] = "failure";
                    d["evidence"] = "Tool result";
                }
                else if (agy)
                {
                    d["outcome"] = Get(src, "error") != "" ? "failure" : "success";
                    d["evidence"] = "Tool result";
                }
                else if (agent == "Copilot" && Get(Child(src, "tool_result"), "result_type") == "success")
                {
                    d["outcome"] = "success";
                    d["evidence"] = "Tool result";
                }
                else
                    Outcome(src, d);
            }
        }
        string id = Id();
        if (Get(d, "operation").Length != 0)
            id = Tag(phase + "|" + Get(d, "session") + "|" + Get(d, "operation"));
        return Json.Serialize(new
        {
            op = "emit",
            app = Get(registration, "app"),
            name = Get(registration, "name"),
            version = 1,
            input = d,
            meta = new
            {
                id = id,
                at = at
            }
        });
    }

    static string QueuePath
    {
        get
        {
            return Path.Combine(root, "queue-" + client);
        }
    }
    static void Queue(string item)
    {
        if (!File.Exists(file) || item == null || item.Length > 4096)
            return;
        using (var mutex = new Mutex(false, @"Local\ArtifactsLabSpool-" + client))
        {
            if (!mutex.WaitOne(45))
                return;
            try
            {
                var path = QueuePath;
                Directory.CreateDirectory(path);
                if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0 || !File.Exists(file))
                    return;
                if (Directory.EnumerateFiles(path).Take(256).Count() >= 256)
                {
                    File.WriteAllText(Path.Combine(path, "full"), "1");
                    return;
                }
                var dest = Path.Combine(path, Now().ToString() + "-" + Id());
                File.WriteAllBytes(dest + ".tmp", ProtectedData.Protect(Bytes(item), Bytes(profile + "|" + client), DataProtectionScope.CurrentUser));
                File.Move(dest + ".tmp", dest + ".event");
            }
            finally { mutex.ReleaseMutex(); }
        }
    }
    static int Drain()
    {
        var path = QueuePath;
        if (!Directory.Exists(path) || (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            return 0;
        int delivered = 0, rejected = 0;
        using (var channel = new Channel(400))
        {
            foreach (string p in Directory.EnumerateFiles(path, "*.event").Take(256).OrderBy(f => f))
            {
                if (!File.Exists(file))
                    break;
                string line;
                try
                {
                    var f = new FileInfo(p);
                    if (f.Length > 8192 || (f.Attributes & FileAttributes.ReparsePoint) != 0)
                        throw new InvalidDataException();
                    line = Utf8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(p), Bytes(profile + "|" + client), DataProtectionScope.CurrentUser));
                }
                catch { File.Move(p, p + ".bad"); rejected++; continue; }
                var reply = channel.Send(line);
                if (reply.ContainsKey("error"))
                {
                    var code = Get(Child(reply, "error"), "code");
                    if (code == "BUSY" || code == "UNAVAILABLE")
                        break;
                    File.Move(p, p + ".bad");
                    rejected++;
                    continue;
                }
                File.Delete(p);
                delivered++;
            }
        }
        Console.WriteLine(Json.Serialize(new
        {
            delivered = delivered,
            rejected = rejected
        }));
        return 0;
    }
    static void Observe()
    {
        string item = null;
        try
        {
            var start = Now();
            using (var timer = new Timer(_ => Environment.Exit(0), null, 1200, Timeout.Infinite))
            {
                Load(client);
                if (Get(registration, "agent") == "Antigravity")
                    Console.Write("{}");
                if (registration.ContainsKey("paused") && Object.Equals(registration["paused"], true))
                    return;
                item = Normalize(ReadInput(1048576), start);
                if (item == null)
                    return;
                using (var ch = new Channel(65))
                {
                    var answer = ch.Send(item);
                    string error = Get(Child(answer, "error"), "code");
                    if (error == "BUSY" || error == "UNAVAILABLE")
                        Queue(item);
                }
            }
        }
        catch { try { Queue(item); } catch { } }
    }
    static bool Flag(List<string> args, string k)
    {
        return args.Remove(k);
    }
    static string Option(List<string> args, string k, string fallback)
    {
        for (int i = 0; i < args.Count; i++)
        {
            if (args[i].StartsWith(k + "=", StringComparison.Ordinal))
            {
                string v = args[i].Substring(k.Length + 1);
                args.RemoveAt(i);
                return v;
            }
            if (args[i] == k)
            {
                string v = args[i + 1];
                args.RemoveRange(i, 2);
                return v;
            }
        }
        return fallback;
    }
    static void Show(object x, int indent)
    {
        if (x is Map)
        {
            foreach (var f in (Map)x)
            {
                Console.Write(new string(' ', indent) + f.Key + "  ");
                if (f.Value is Map || f.Value is System.Collections.ICollection)
                {
                    Console.WriteLine();
                    Show(f.Value, indent + 2);
                }
                else
                    Console.WriteLine(f.Value ?? "—");
            }
        }
        else if (x is System.Collections.IEnumerable && !(x is string))
        {
            int n = 0;
            foreach (var e in (System.Collections.IEnumerable)x)
            {
                if (n++ > 0)
                    Console.WriteLine();
                Show(e, indent + 2);
            }
            if (n == 0)
                Console.WriteLine("No results.");
        }
        else
            Console.WriteLine(x ?? "—");
    }
    static int Error(string code, string message, int status)
    {
        if (!quiet)
        {
            if (machine)
                Console.WriteLine(Json.Serialize(new
                {
                    error = new
                    {
                        code = code,
                        message = message
                    }
                }));
            else
                Console.Error.WriteLine(message);
        }
        return status;
    }
    static int Print(Map res)
    {
        if (res == null)
            return Error("UNAVAILABLE", "The profile is unavailable. Open Lab and review Connections.", 4);
        var err = Child(res, "error");
        if (err != null)
        {
            string code = Get(err, "code");
            return Error(code, Get(err, "message"), code == "INVALID" ? 2 : code == "DENIED" || code == "APPROVAL" ? 3 : 4);
        }
        if (!quiet)
        {
            if (machine)
                Console.WriteLine(Json.Serialize(res["value"]));
            else
                Show(res["value"], 0);
        }
        return 0;
    }
    static int Bridge(Channel c)
    {
        // A JSON-RPC notification has no reply. Use overlapped pipe I/O so an
        // outstanding read cannot prevent the next request from being written.
        var relay = new Thread(() => { try { string line; while ((line = c.Reader.ReadLineAsync().GetAwaiter().GetResult()) != null) Console.WriteLine(line); } catch { } Environment.Exit(0); }) { IsBackground = true };
        relay.Start();
        string next;
        while ((next = Console.ReadLine()) != null)
        {
            if (next.Length > 524288)
                return 2;
            c.Writer.WriteLineAsync(next).GetAwaiter().GetResult();
        }
        return 0;
    }
    static int Main(string[] values)
    {
        hook = values.Length > 0 && values[0] == "hook";
        try
        {
            Console.InputEncoding = Utf8;
            Console.OutputEncoding = Utf8;
            var args = new List<string>(values);
            quiet = Flag(args, "--quiet");
            machine = Flag(args, "--json");
            string chosen = Option(args, "--profile", "personal").ToLowerInvariant();
            if (chosen != "personal" && chosen != "work")
                throw new ArgumentException();
            profile = chosen == "work" ? "Work" : "Personal";
            client = Option(args, "--client", "");
            if (args.Count == 1 && args[0] == "seal")
            {
                if (!Regex.IsMatch(client, @"^[a-f0-9]{32}\z"))
                    return 2;
                byte[] secret = Convert.FromBase64String(ReadInput(256));
                Console.Write(Convert.ToBase64String(ProtectedData.Protect(secret, Bytes(profile + "|" + client), DataProtectionScope.CurrentUser)));
                return 0;
            }
            hook = args.Count == 1 && args[0] == "hook";
            if (hook)
            {
                kind = "repository";
                Observe();
                return 0;
            }
            if (args.Count == 1 && args[0] == "probe")
            {
                kind = "repository";
                Load(client);
                using (var c = new Channel(1200))
                {
                    var result = c.Send(Json.Serialize(new
                    {
                        op = "status"
                    }));
                    if (result.ContainsKey("error") || Get(Child(result, "value"), "profile") != profile)
                        return 3;
                    Console.WriteLine("ready");
                    return 0;
                }
            }
            if (args.Count == 1 && args[0] == "drain")
            {
                kind = "repository";
                Load(client);
                return Drain();
            }
            if (args.Count == 0 || args.Contains("--help") || args.Contains("help"))
            {
                Console.WriteLine(@"Artifacts Lab   [--profile personal|work] [--client ID] [--json] [--quiet]
  apps                          List approved applications
  gateway status | clients      Inspect this connection
  gateway openapi --http        Read your API specification
  capabilities APP              Show approved operations
  query APP NAME [--stdin]      Read app data
  resource APP NAME             Read published information
  invoke APP NAME --stdin       Submit a JSON action
  emit APP NAME --stdin         Send an event [--id ID]
  subscribe APP TOPIC           Follow changes [--after SEQUENCE]
  mcp --stdio                   Run the authorized MCP bridge
Use --timeout MS (100–120000) or --http for approved HTTP calls.
Example: artifacts-lab query developer-pulse development.summary --json");
                return 0;
            }
            bool http = Flag(args, "--http"), stdin = Flag(args, "--stdin"), stdio = Flag(args, "--stdio");
            timeout = int.Parse(Option(args, "--timeout", "10000"));
            if (timeout < 100 || timeout > 120000)
                throw new ArgumentException();
            string id = Option(args, "--id", ""), after = Option(args, "--after", "0");
            bool mcp = args.Count == 1 && args[0] == "mcp" && stdio;
            if (mcp)
                quiet = true;
            string op = args[0];
            if (op == "gateway" && args.Count == 2 && (args[1] == "status" || args[1] == "clients" || args[1] == "openapi" && http))
            {
                op = args[1];
                args.RemoveAt(0);
            }
            if (!mcp && !(args.Count == 1 && new[] { "apps", "status", "clients", "openapi" }.Contains(op) || args.Count == 2 && op == "capabilities" || args.Count == 3 && new[] { "query", "resource", "invoke", "emit", "subscribe" }.Contains(op)))
                throw new ArgumentException();
            kind = mcp ? "mcp" : http ? "http" : "cli";
            try
            {
                Load(client);
            }
            catch { return Error("DENIED", "Open " + profile + " → Connections → Gateway to approve this " + kind + " client.", 3); }
            var q = new Map { { "op", op } };
            if (args.Count > 1)
                q["app"] = args[1];
            if (args.Count > 2)
                q["name"] = args[2];
            if (stdin)
            {
                string text = ReadInput(524288);
                var input = Json.DeserializeObject(text) as Map;
                if (input == null)
                    throw new ArgumentException();
                q["input"] = input;
            }
            if (id != "")
                q["meta"] = new
                {
                    id = id
                };
            if (op == "subscribe")
                q["cursor"] = long.Parse(after);
            using (var timer = new Timer(_ => Environment.Exit(Error("TIMEOUT", "Gateway timed out.", 5)), null, timeout, Timeout.Infinite))
            {
                if (http)
                    return Http(q);
                using (var ch = new Channel(Math.Min(1200, timeout)))
                {
                    if (mcp)
                    {
                        timer.Change(Timeout.Infinite, Timeout.Infinite);
                        return Bridge(ch);
                    }
                    var answer = ch.Send(Json.Serialize(q));
                    int result = Print(answer);
                    if (result != 0 || op != "subscribe")
                        return result;
                    timer.Change(Timeout.Infinite, Timeout.Infinite);
                    string next;
                    while ((next = ch.Reader.ReadLine()) != null)
                    {
                        result = Print(Json.Deserialize<Map>(next));
                        if (result != 0)
                            break;
                    }
                    return result;
                }
            }
        }
        catch (ArgumentException) { return hook ? 0 : Error("INVALID", "Check arguments and JSON. Run --help.", 2); }
        catch { return hook ? 0 : Error("UNAVAILABLE", "Open the matching Lab profile and check Gateway in Connections.", 4); }
    }
    static int Http(Map q)
    {
        if (Get(q, "op") == "subscribe")
            return Error("INVALID", "Use the signed SSE route for continuous HTTP subscriptions.", 2);
        var endpoint = Json.Deserialize<Map>(File.ReadAllText(Path.Combine(root, "endpoint.json")));
        int port = (int)endpoint["port"];
        string instance = Get(endpoint, "instance");
        if (port < 1 || port > 65535 || Get(endpoint, "profile") != profile || !Regex.IsMatch(instance, @"^[a-f0-9]{32}\z"))
            throw new InvalidDataException();
        bool schema = Get(q, "op") == "openapi";
        string line = schema ? "" : Json.Serialize(q), now = Now().ToString(), salt = Id(), path = schema ? "/v1/openapi.json" : "/v1/request";
        byte[] data = Bytes(line);
        string proof = Sign(String.Join("|", profile, instance, schema ? "GET" : "POST", path, now, salt, Digest(line)));
        var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + path);
        req.Proxy = null;
        req.AllowAutoRedirect = false;
        req.UseDefaultCredentials = false;
        req.KeepAlive = false;
        req.Method = schema ? "GET" : "POST";
        req.Timeout = timeout;
        req.ReadWriteTimeout = timeout;
        req.ServicePoint.Expect100Continue = false;
        req.ContentLength = data.Length;
        req.ContentType = "application/json";
        req.Headers[HttpRequestHeader.Authorization] = "Lab " + client + ":" + now + ":" + salt + ":" + proof;
        if (!schema)
        using (var stream = req.GetRequestStream())
            stream.Write(data, 0, data.Length);
        WebResponse reply;
        try
        {
            reply = req.GetResponse();
        }
        catch (WebException e) { if (e.Response == null) throw; reply = e.Response; }
        using (reply)
        using (var reader = new StreamReader(reply.GetResponseStream(), Utf8))
        {
            var chars = new char[1200000];
            int n = reader.ReadBlock(chars, 0, chars.Length);
            if (n >= chars.Length)
                throw new InvalidDataException();
            var result = Json.Deserialize<Map>(new string(chars, 0, n));
            if (schema && !result.ContainsKey("error"))
                return Print(new Map { { "value", result } });
            return Print(result);
        }
    }
}
