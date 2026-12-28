// Windows x64 transport for trusted Lab drivers. No service, pairing, active scan or network listener.
// The parent supplies an exact friendly name, paired endpoint and service. All IPC is on private pipes.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal static class WindowsDevices {
    [StructLayout(LayoutKind.Sequential)]
    struct Search {
        public int size, authenticated, remembered, unknown, connected, inquire;
        public byte timeout;
        public IntPtr radio;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Device {
        public int size;
        public ulong address;
        public int category, connected, remembered, authenticated;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 16)] public ushort[] times;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 248)] public string name;
    }
    [DllImport("bthprops.cpl")] static extern IntPtr BluetoothFindFirstDevice(ref Search search, ref Device device);
    [DllImport("bthprops.cpl")] static extern bool BluetoothFindNextDevice(IntPtr list, ref Device device);
    [DllImport("bthprops.cpl")] static extern bool BluetoothFindDeviceClose(IntPtr list);
    [StructLayout(LayoutKind.Sequential)]
    struct Node { public int size; public Guid cls; public uint id; public IntPtr reserved; }
    [StructLayout(LayoutKind.Sequential)]
    struct Key { public Guid fmt; public uint pid; }
    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern IntPtr SetupDiGetClassDevsW(IntPtr cls, string enumerator, IntPtr parent, uint flags);
    [DllImport("setupapi.dll")] static extern bool SetupDiEnumDeviceInfo(IntPtr list, uint nth, ref Node node);
    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern bool SetupDiGetDeviceInstanceIdW(IntPtr list, ref Node node, StringBuilder value, int size, out int used);
    [DllImport("setupapi.dll", ExactSpelling = true)]
    static extern bool SetupDiGetDevicePropertyW(IntPtr list, ref Node node, ref Key key, out uint type, byte[] bytes, uint size, out uint used, uint flags);
    [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr list);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern bool GetVolumeInformationW(string drive, StringBuilder label, int size, out uint serial, out uint max, out uint flags, StringBuilder fs, int cap);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern bool GetDiskFreeSpaceW(string drive, out uint sectors, out uint bytes, out uint free, out uint clusters);

    static int? Battery(string address) {
        var list = SetupDiGetClassDevsW(IntPtr.Zero, "BTHENUM", IntPtr.Zero, 6);
        if (list == new IntPtr(-1)) return null;
        try {
            var key = new Key { fmt = new Guid("104ea319-6ee2-4701-bd47-8ddbf425bbe5"), pid = 2 };
            var node = new Node { size = Marshal.SizeOf(typeof(Node)) };
            for (uint n = 0; n < 4096 && SetupDiEnumDeviceInfo(list, n, ref node); n++) {
                int len; uint type, used;
                var text = new StringBuilder(1024);
                if (!SetupDiGetDeviceInstanceIdW(list, ref node, text, text.Capacity, out len)) continue;
                if (text.ToString().IndexOf(address, StringComparison.OrdinalIgnoreCase) < 0) continue;
                byte[] data = new byte[1];
                if (SetupDiGetDevicePropertyW(list, ref node, ref key, out type, data, 1, out used, 0)
                    && type == 3 && used == 1 && data[0] <= 100) return data[0];
            }
            return null;
        } finally { SetupDiDestroyDeviceInfoList(list); }
    }

    static List<string> Paired(string name) {
        var result = new List<string>();
        var s = new Search { size = Marshal.SizeOf(typeof(Search)), authenticated = 1, remembered = 1, connected = 1 };
        var d = new Device { size = Marshal.SizeOf(typeof(Device)) };
        var found = BluetoothFindFirstDevice(ref s, ref d);
        if (found != IntPtr.Zero) {
            try {
                for (int i = 0; i < 256; i++) {
                    if (d.authenticated != 0 && d.connected != 0 && name == d.name)
                        result.Add(d.address.ToString("X12", CultureInfo.InvariantCulture));
                    if (!BluetoothFindNextDevice(found, ref d)) break;
                }
            } finally { BluetoothFindDeviceClose(found); }
        }
        return result;
    }

    static List<object> Volumes() {
        var result = new List<object>();
        foreach (var d in DriveInfo.GetDrives()) {
            try {
                if (d.DriveType != DriveType.Removable || !d.IsReady) continue;
                var name = new StringBuilder(256);
                var fs = new StringBuilder(64);
                uint serial, max, flags, sectors, bytes, free, clusters;
                if (!GetVolumeInformationW(d.Name, name, name.Capacity, out serial, out max, out flags, fs, fs.Capacity) ||
                    !GetDiskFreeSpaceW(d.Name, out sectors, out bytes, out free, out clusters)) continue;
                result.Add(new { root = d.Name, label = name.ToString(), format = fs.ToString(),
                    total = d.TotalSize, available = d.AvailableFreeSpace, cluster = sectors * bytes,
                    serial = serial, writable = (flags & 0x80000) == 0 });
            } catch (IOException) { } catch (UnauthorizedAccessException) { }
        }
        return result;
    }

    [DllImport("ws2_32.dll")] static extern int WSAStartup(ushort version, byte[] data);
    [DllImport("ws2_32.dll")] static extern IntPtr socket(int family, int type, int protocol);
    [DllImport("ws2_32.dll")] static extern int connect(IntPtr sock, byte[] address, int len);
    [DllImport("ws2_32.dll")] static extern int send(IntPtr sock, byte[] bytes, int len, int flags);
    [DllImport("ws2_32.dll")] static extern int recv(IntPtr sock, [Out] byte[] bytes, int len, int flags);
    [DllImport("ws2_32.dll")] static extern int closesocket(IntPtr sock);
    [DllImport("ws2_32.dll")] static extern int WSACleanup();

    static int Relay(string model, Guid service) {
        var address = Console.ReadLine();
        if (!Paired(model).Contains(address)) return 3;
        if (WSAStartup(0x0202, new byte[1024]) != 0) return 4;
        var sock = socket(32, 1, 3); // AF_BTH, SOCK_STREAM, BTHPROTO_RFCOMM
        if (sock == new IntPtr(-1)) return 5;
        try {
            var target = new byte[30]; // SOCKADDR_BTH packed, port 0 lets Windows resolve SDP
            target[0] = 32;
            BitConverter.GetBytes(Convert.ToUInt64(address, 16)).CopyTo(target, 2);
            service.ToByteArray().CopyTo(target, 10);
            if (connect(sock, target, target.Length) != 0) return 6;
            Console.WriteLine("ready");
            var reader = new Thread(delegate() {
                try {
                    byte[] data = new byte[8192];
                    for (;;) {
                        int n = recv(sock, data, data.Length, 0);
                        if (n < 1) break;
                        Console.WriteLine(Convert.ToBase64String(data, 0, n));
                    }
                } catch (IOException) { }
                Environment.Exit(7);
            });
            reader.IsBackground = true;
            reader.Start();
            string line;
            while ((line = Console.ReadLine()) != null) {
                if (line.Length > 32768) return 8;
                var data = Convert.FromBase64String(line);
                int left = data.Length;
                while (left > 0) {
                    int n = send(sock, data, left, 0);
                    if (n < 1) return 9;
                    left -= n;
                    if (left > 0) Buffer.BlockCopy(data, n, data, 0, left);
                }
            }
            return 0;
        } finally { closesocket(sock); WSACleanup(); }
    }

    static int Main(string[] args) {
        try {
            Console.OutputEncoding = new UTF8Encoding(false);
            var json = new JavaScriptSerializer();
            if (args.Length == 1 && args[0] == "volumes") Console.WriteLine(json.Serialize(Volumes()));
            else if (args.Length == 2 && args[0] == "paired") {
                var rows = new List<object>();
                foreach (var id in Paired(args[1])) rows.Add(new { id = id, battery = Battery(id) });
                Console.WriteLine(json.Serialize(rows));
            } else if (args.Length == 3 && args[0] == "open") return Relay(args[1], new Guid(args[2]));
            else return 2;
            return 0;
        } catch { return 1; }
    }
}
