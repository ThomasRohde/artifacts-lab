// Read-only Windows diagnostics. Network destinations are a closed list. Never return
// SSIDs, profiles, interface aliases, IPs, cookies, headers or response contents.
using System;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;

namespace Tune {
    public sealed class Link {
        public int? quality, channel, frequency, rssi;
        public double? receive, transmit;
        public bool multi;
        public string source = "Unavailable";
    }
    public sealed class Head {
        public double? tcp, tls, wait, total;
        public int? status;
        public string error;
    }
    public sealed class Lookup {
        public double? ms;
        public bool v4, v6;
        public string error;
        internal IPAddress echo;
    }
    public static class PathCheck {
        [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(int version, IntPtr reserved, out int negotiated, out IntPtr client);
        [DllImport("wlanapi.dll")] static extern int WlanQueryInterface(IntPtr client, ref Guid guid, int opcode, IntPtr reserved, out int size, out IntPtr data, IntPtr type);
        [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr data);
        [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr client, IntPtr reserved);
        static readonly IntPtr Nil = IntPtr.Zero;
        public static Link Radio(Guid id) {
            Link l = new Link();
            IntPtr client = Nil, ptr = Nil;
            int n;
            try {
                if (WlanOpenHandle(2, Nil, out n, out client) != 0) return l;
                try {
                    // WLAN_REALTIME_CONNECTION_QUALITY is available without a location prompt
                    // on newer systems. Avoid current_connection, which returns an SSID/BSSID.
                    int hr = WlanQueryInterface(client, ref id, 19, Nil, out n, out ptr, Nil);
                    if (hr == 0 && n >= 24) {
                        l.source = "WLAN";
                        int q = Marshal.ReadInt32(ptr,4);
                        if(q >= 0 && q <= 100) l.quality = q;
                        int rx = Marshal.ReadInt32(ptr,8), tx = Marshal.ReadInt32(ptr,12);
                        if(rx > 0) l.receive = rx / 1000d;
                        if(tx > 0) l.transmit = tx / 1000d;
                        l.multi = Marshal.ReadInt32(ptr,16) != 0;
                        if(Marshal.ReadInt32(ptr,20) > 0 && n >= 40) {
                            int mhz = Marshal.ReadInt32(ptr,28);
                            if (mhz >= 2400 && mhz <= 7125) l.frequency = mhz;
                            int db = Marshal.ReadInt32(ptr,36);
                            if (db < 0 && db >= -115) l.rssi = db;
                        }
                    } else if (hr == 5) l.source = "Restricted";
                } finally { if(ptr != Nil) WlanFreeMemory(ptr); ptr = Nil; }
                if(WlanQueryInterface(client,ref id,8,Nil,out n,out ptr,Nil)==0 && n>=4) {
                    int ch = Marshal.ReadInt32(ptr);
                    if(ch > 0 && ch <= 233) l.channel = ch;
                }
            } catch { l.source = "Unavailable"; }
            finally {
                if(ptr != Nil) WlanFreeMemory(ptr);
                if(client != Nil) WlanCloseHandle(client,Nil);
            }
            return l;
        }

        [StructLayout(LayoutKind.Sequential)] struct WinProxy { public int type; public IntPtr proxy, bypass; }
        [DllImport("winhttp.dll")] static extern bool WinHttpGetDefaultProxyConfiguration(out WinProxy info);
        [DllImport("kernel32.dll")] static extern IntPtr GlobalFree(IntPtr p);
        public static string Proxy(string service) {
            WinProxy w = new WinProxy();
            try {
                if (!WinHttpGetDefaultProxyConfiguration(out w)) return "Unknown";
                if (w.type != 1) return "Configured";
                var proxy = WebRequest.DefaultWebProxy;
                foreach (string h in new string[] { Reference, Service(service) }) {
                    if (proxy != null && !proxy.IsBypassed(new Uri("https://" + h + "/"))) return "Configured";
                }
                return "Direct";
            } catch { return "Unknown"; }
            finally { if (w.proxy != Nil) GlobalFree(w.proxy); if (w.bypass != Nil) GlobalFree(w.bypass); }
        }
        const string Reference = "www.microsoft.com";
        static string Service(string key) {
            if (key == "reference") return Reference;
            if (key == "github") return "github.com";
            if (key == "learn") return "learn.microsoft.com";
            throw new ArgumentException("Unsupported service.");
        }
        static bool Public(IPAddress a) {
            if (IPAddress.IsLoopback(a) || a.Equals(IPAddress.Any) || a.Equals(IPAddress.IPv6Any)) return false;
            byte[] b = a.GetAddressBytes();
            if (a.AddressFamily == AddressFamily.InterNetworkV6)
                return (b[0] & 0xE0) == 0x20 && !(b[0]==32 && b[1]==1 && b[2]==13 && b[3]==184);
            return b[0] > 0 && b[0] < 224 && b[0]!=10 && b[0]!=127 &&
                !(b[0]==100 && b[1]>=64 && b[1]<=127) && !(b[0]==169 && b[1]==254) &&
                !(b[0]==172 && b[1]>=16 && b[1]<=31) && !(b[0]==192 && (b[1]==168 || b[1]==0)) &&
                !(b[0]==198 && (b[1]==18 || b[1]==19 || b[1]==51)) &&
                !(b[0]==203 && b[1]==0 && b[2]==113);
        }
        public static Lookup Resolve(string key, bool v4, bool v6) {
            var r = new Lookup();
            try {
                var sw = Stopwatch.StartNew();
                var task = Dns.GetHostAddressesAsync(Service(key));
                if (!task.Wait(3000)) { r.error = "Timed out"; return r; }
                sw.Stop();
                foreach(var a in task.Result) {
                    if(!Public(a)) { r.echo = null; r.error = "Non-public answer"; return r; }
                    if(a.AddressFamily == AddressFamily.InterNetwork) r.v4 = true; else r.v6 = true;
                    if(r.echo==null && (a.AddressFamily == AddressFamily.InterNetwork ? v4 : v6)) r.echo = a;
                }
                if(r.echo==null) r.error = "No matching route";
                else r.ms = Math.Round(sw.Elapsed.TotalMilliseconds,2);
            } catch { r.error = "Lookup failed"; }
            return r;
        }

        static double? Echo(IPAddress address) {
            try {
                using(var p = new Ping()) {
                    PingReply r = p.Send(address, 950, new byte[16]);
                    return r.Status == IPStatus.Success ? (double?)r.RoundtripTime : null;
                }
            } catch { return null; }
        }
        public static double?[] Router(string address) {
            IPAddress a;
            if(!IPAddress.TryParse(address, out a) || IPAddress.IsLoopback(a) || a.IsIPv6Multicast ||
                a.Equals(IPAddress.IPv6Any) || a.Equals(IPAddress.Any) ||
                (a.AddressFamily==AddressFamily.InterNetwork && a.GetAddressBytes()[0]>=224))
                return new double?[0];
            double?[] replies = new double?[5];
            for(int i=0;i<5;i++) { replies[i]=Echo(a); if(i<4) Thread.Sleep(210); }
            return replies;
        }

        // WinHTTP uses the Windows automatic proxy path and certificate checks.
        // Do not request content, forward credentials, reuse cookies or follow redirects.
        [DllImport("winhttp.dll", CharSet=CharSet.Unicode, SetLastError=true)]
        static extern IntPtr WinHttpOpen(string agent,int access,string proxy,string bypass,int flags);
        [DllImport("winhttp.dll", CharSet=CharSet.Unicode, SetLastError=true)]
        static extern IntPtr WinHttpConnect(IntPtr session,string domain,ushort port,int reserved);
        [DllImport("winhttp.dll", CharSet=CharSet.Unicode, SetLastError=true)]
        static extern IntPtr WinHttpOpenRequest(IntPtr connection,string verb,string path,string version,string referer,IntPtr accepts,int flags);
        [DllImport("winhttp.dll", SetLastError=true)]
        static extern bool WinHttpSendRequest(IntPtr request,IntPtr headers,int len,IntPtr body,int size,int total,IntPtr context);
        [DllImport("winhttp.dll", SetLastError=true)] static extern bool WinHttpReceiveResponse(IntPtr request,IntPtr reserved);
        [DllImport("winhttp.dll")] static extern bool WinHttpSetOption(IntPtr handle,int option,ref int value,int bytes);
        [DllImport("winhttp.dll")] static extern bool WinHttpSetTimeouts(IntPtr handle,int resolve,int connect,int send,int receive);
        [DllImport("winhttp.dll")] static extern bool WinHttpQueryHeaders(IntPtr request,int info,IntPtr name,out int result,ref int size,IntPtr index);
        [DllImport("winhttp.dll")] static extern bool WinHttpQueryOption(IntPtr request,int info, [In, Out] long[] result,ref int size);
        [DllImport("winhttp.dll")] static extern bool WinHttpCloseHandle(IntPtr handle);

        static double? Span(long[] ticks,int start,int end) {
            long a = ticks[start+1], b = ticks[end+1];
            if (ticks[0] <= end || a<=0 || b<a) return null;
            return Math.Round((b-a)*1000.0/Stopwatch.Frequency,2);
        }
        static string Problem(int code) {
            switch(code) {
                case 12002: return "Timed out";
                case 12007: return "Lookup failed";
                case 12029: return "Connection failed";
                case 12175: return "TLS validation failed";
                case 12030: return "Connection interrupted";
                default: return "HTTPS unavailable";
            }
        }
        static Head Header(string key) {
            IntPtr session = Nil, connection = Nil, request = Nil;
            var h = new Head();
            try {
                session = WinHttpOpen("Tune/2.0",4,null,null,0);
                if(session == Nil || !WinHttpSetTimeouts(session,2500,2500,2500,3000)) throw new InvalidOperationException();
                int one=1, disable=15;
                if(!WinHttpSetOption(session,4,ref one,4)) throw new InvalidOperationException();
                connection = WinHttpConnect(session,Service(key),443,0);
                if (connection==Nil) throw new InvalidOperationException();
                request = WinHttpOpenRequest(connection,"HEAD","/",null,null,Nil,0x800000);
                if(request == Nil || !WinHttpSetOption(request,63,ref disable,4)) throw new InvalidOperationException();
                var sw = Stopwatch.StartNew();
                if(!WinHttpSendRequest(request,Nil,0,Nil,0,0,Nil) || !WinHttpReceiveResponse(request,Nil)) {
                    h.error=Problem(Marshal.GetLastWin32Error());
                    return h;
                }
                sw.Stop();
                h.total = Math.Round(sw.Elapsed.TotalMilliseconds,2);
                int bytes = 4,status;
                if(WinHttpQueryHeaders(request,19 | 0x20000000,Nil,out status,ref bytes,Nil)) h.status=status;
                // WINHTTP_REQUEST_TIMES (x64) is a count, 4 bytes padding and 64 QPC values.
                var t = new long[65]; t[0]=64; bytes=520;
                if(WinHttpQueryOption(request,142,t,ref bytes)) {
                    t[0] &= 0xffffffffL;
                    h.tcp = Span(t,7,8);
                    for(int i=14;i>=10;i-=2) if(t[i+1]>0) { h.tls=Span(t,9,i); break; }
                    h.wait=Span(t,21,25);
                }
            } catch { h.error = "HTTPS unavailable"; }
            finally { if(request!=Nil) WinHttpCloseHandle(request); if(connection!=Nil) WinHttpCloseHandle(connection); if(session!=Nil) WinHttpCloseHandle(session); }
            return h;
        }
        public sealed class Result {
            public List<Lookup> dns = new List<Lookup>();
            public List<Head> https = new List<Head>();
            public List<double?> echo = new List<double?>();
        }
        public static Result Check(string key, bool v4, bool v6) {
            Result r = new Result();
            for(int i=0;i<3;i++) {
                if (i>0) Thread.Sleep(260);
                var a = Resolve(key,v4,v6);
                r.dns.Add(a);
                if(a.error=="Non-public answer" || a.error=="No matching route") break;
                if(a.echo==null) continue;
                if(key == "reference") {
                    r.echo.Add(Echo(a.echo));
                    if(i<2) { Thread.Sleep(170); r.echo.Add(Echo(a.echo)); }
                }
                r.https.Add(Header(key));
            }
            return r;
        }
    }
}
