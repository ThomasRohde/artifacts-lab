// Locale-independent, bounded Windows counters. No process arguments, files or window titles.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Linq;

namespace Tune {
    public sealed class Point {
        public int elapsed;
        public double? cpu, available, commit, incoming, outgoing, diskMs, queue;
    }
    public sealed class TaskCost {
        public int pid;
        public string name;
        public long bytes;
        public double? cpu, age;
        public bool? parentGone;
        internal long start, ticks;
    }
    public sealed class Source {
        public string power="Unknown", plan="Unknown", mode="Unreported";
        public int? battery;
        public bool? saver, charging;
    }
    public sealed class Counters : IDisposable {
        [StructLayout(LayoutKind.Sequential)] struct Battery {
            public byte plugged, flags, percent, saver;
            public int seconds, full;
        }
        [StructLayout(LayoutKind.Sequential)] struct Memory {
            public int size, load;
            public long total, available, limit, remain, system, free, extended;
        }
        [StructLayout(LayoutKind.Explicit)] struct Metric {
            [FieldOffset(0)] public int status;
            [FieldOffset(8)] public double value;
        }
        [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
        [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref Memory info);
        [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out Battery status);
        [DllImport("powrprof.dll")] static extern int PowerGetActiveScheme(IntPtr key, out IntPtr policy);
        delegate void ModeCallback(int mode, IntPtr context);
        [DllImport("powrprof.dll")] static extern int PowerRegisterForEffectivePowerModeNotifications(uint version, ModeCallback call, IntPtr context, out IntPtr handle);
        [DllImport("powrprof.dll")] static extern int PowerUnregisterFromEffectivePowerModeNotifications(IntPtr handle);
        [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr p);
        [DllImport("pdh.dll", CharSet=CharSet.Unicode)] static extern int PdhOpenQuery(string source, IntPtr data, out IntPtr query);
        [DllImport("pdh.dll", CharSet=CharSet.Unicode)] static extern int PdhAddEnglishCounter(IntPtr query,string path,IntPtr data,out IntPtr counter);
        [DllImport("pdh.dll")] static extern int PdhCollectQueryData(IntPtr query);
        [DllImport("pdh.dll")] static extern int PdhGetFormattedCounterValue(IntPtr counter,int format,IntPtr type,out Metric value);
        [DllImport("pdh.dll")] static extern int PdhCloseQuery(IntPtr query);
        static readonly IntPtr Nil=IntPtr.Zero;
        IntPtr query=Nil;
        readonly IntPtr[] counters=new IntPtr[5];
        readonly Stopwatch clock=new Stopwatch();
        long lastIdle, lastTotal;
        readonly int me=Process.GetCurrentProcess().Id;
        readonly int cores=Environment.ProcessorCount;
        Dictionary<int,TaskCost> start;
        public int seen, unreadable;
        public long installed;
        public static Source Supply(){
            Battery b;
            var s=new Source();
            if(GetSystemPowerStatus(out b)){
                s.power=b.plugged==1?"AC":b.plugged==0?"Battery":"Unknown";
                if(b.percent<=100 && b.flags!=128) s.battery=b.percent;
                if(b.flags!=255 && b.flags!=128)s.charging=(b.flags & 8)!=0;
                if(b.saver<=1)s.saver=b.saver==1;
            }
            IntPtr p=Nil;
            try {
                if(PowerGetActiveScheme(Nil,out p)==0 && p!=Nil){
                    var g=(Guid)Marshal.PtrToStructure(p,typeof(Guid));
                    switch(g.ToString("D")){
                      case "381b4222-f694-41f0-9685-ff5bb260df2e": s.plan="Balanced"; break;
                      case "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c": s.plan="High performance"; break;
                      case "a1841308-3541-4fab-bc81-f71556f20b4a": s.plan="Power saver"; break;
                      default: s.plan="Custom plan"; break;
                    }
                }
                // The initial notification gives the effective mode. Never register beyond this sample.
                using(var arrived = new System.Threading.ManualResetEvent(false)){
                    string[] modes={"Energy saver","Better battery","Balanced","High performance","Max performance","Game mode","Mixed reality"};
                    ModeCallback cb=delegate(int mode,IntPtr ctx) {
                        if(mode>=0 && mode<modes.Length) s.mode=modes[mode];
                        arrived.Set();
                    };
                    IntPtr handle;
                    if(PowerRegisterForEffectivePowerModeNotifications(2,cb,Nil,out handle)==0){
                        try{arrived.WaitOne(300);}finally{PowerUnregisterFromEffectivePowerModeNotifications(handle);}
                    }
                    GC.KeepAlive(cb);
                }
            } catch {} finally {if(p!=Nil)LocalFree(p);}
            return s;
        }

        public Counters() {
            try {
                if(PdhOpenQuery(null,Nil,out query)==0) {
                    var names=new string[]{
                      @"\Memory\Pages Input/sec", @"\Memory\Pages Output/sec",
                      @"\PhysicalDisk(_Total)\Avg. Disk sec/Transfer", @"\System\Processor Queue Length",
                      @"\Memory\% Committed Bytes In Use"
                    };
                    for(int i=0;i<names.Length;i++)
                        if(PdhAddEnglishCounter(query,names[i],Nil,out counters[i])!=0)counters[i]=Nil;
                }
            } catch {}
            start=Snapshot();
            clock.Start();
            Sample();
        }
        double? Read(int i,double scale) {
            if(counters[i]==Nil)return null;
            Metric v;
            if(PdhGetFormattedCounterValue(counters[i],512,Nil,out v)!=0 || v.status<0 || v.status>1 ||
               v.value<0 || double.IsNaN(v.value) || double.IsInfinity(v.value))return null;
            return Math.Round(v.value*scale,2);
        }
        public Point Sample(){
            var p=new Point();
            long idle,k,u;
            if(GetSystemTimes(out idle,out k,out u)) {
                long t=k+u;
                if(lastTotal>0 && t>lastTotal && idle>=lastIdle)
                    p.cpu=Math.Round(100.0*Math.Min(1,Math.Max(0,1.0-(double)(idle-lastIdle)/(t-lastTotal))),1);
                lastTotal=t;lastIdle=idle;
            }
            var m=new Memory();
            m.size=Marshal.SizeOf(m);
            if(GlobalMemoryStatusEx(ref m)){
                installed=m.total;
                p.available=Math.Round(m.available/1048576d,1);
            }
            try {
                if(query!=Nil && PdhCollectQueryData(query)==0) {
                    p.incoming=Read(0,1);p.outgoing=Read(1,1);p.diskMs=Read(2,1000);p.queue=Read(3,1);p.commit=Read(4,1);
                }
            } catch {}
            p.elapsed=(int)clock.ElapsedMilliseconds;
            return p;
        }
        // One Toolhelp snapshot. Open only query-limited handles while sampling times
        // and resident size. No privilege adjustment, VM read, path or command line.
        [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct Entry {
            public uint size,usage;
            public int id;
            public UIntPtr heap;
            public uint module,threads;
            public int parent,priority;
            public uint flags;
            [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)] public string name;
        }
        [StructLayout(LayoutKind.Sequential)] struct Resident {
            public int size, faults;
            public UIntPtr peak, working,pagedPeak,paged,nonPeak,non,page,peakPage;
        }
        [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint id);
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Process32First(IntPtr h,ref Entry e);
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Process32Next(IntPtr h,ref Entry e);
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access,bool inherit,int id);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h,out long first,out long last,out long system,out long user);
        [DllImport("psapi.dll")] static extern bool GetProcessMemoryInfo(IntPtr h,ref Resident m,int size);
        Dictionary<int,TaskCost> Snapshot(){
            var snap=new Dictionary<int,TaskCost>();
            seen=unreadable=0;
            IntPtr list=CreateToolhelp32Snapshot(2,0);
            if(list==new IntPtr(-1))return snap;
            var parents=new Dictionary<int,int>();
            var known=new HashSet<int>();
            try{
                var e=new Entry();
                e.size=unchecked((uint)Marshal.SizeOf(e));
                if(Process32First(list,ref e))do {
                    known.Add(e.id);
                    if(e.id==0||e.id==me)continue;
                    seen++;
                    IntPtr p=OpenProcess(0x1000,false,e.id);
                    if(p==Nil){unreadable++;continue;}
                    try{
                        long created,last,k,u;
                        var m=new Resident(); m.size=Marshal.SizeOf(m);
                        if(!GetProcessTimes(p,out created,out last,out k,out u) ||
                           !GetProcessMemoryInfo(p,ref m,m.size)){
                            unreadable++;
                            continue;
                        }
                        string name=e.name??"Unknown";
                        if(name.EndsWith(".exe",StringComparison.OrdinalIgnoreCase))name=name.Substring(0,name.Length-4);
                        var c=new TaskCost {pid=e.id,name=name,bytes=unchecked((long)m.working.ToUInt64()),start=created,ticks=k+u};
                        if(created>0)c.age=Math.Round((DateTime.UtcNow.ToFileTimeUtc()-created)/36000000000d,1);
                        snap[e.id]=c;
                        parents[e.id]=e.parent;
                    } finally {CloseHandle(p);}
                }while(Process32Next(list,ref e));
            }finally{CloseHandle(list);}
            foreach(var pair in parents)if(pair.Value>0){
                TaskCost owner;
                if(!known.Contains(pair.Value))snap[pair.Key].parentGone=true;
                else if(snap.TryGetValue(pair.Value,out owner)&&owner.start>0)
                    snap[pair.Key].parentGone=owner.start>snap[pair.Key].start;
            }
            return snap;
        }
        public TaskCost[] ProcessCosts(){
            double elapsed=clock.Elapsed.TotalSeconds;
            var all=Snapshot();
            foreach(var x in all.Values){
                TaskCost old;
                if(elapsed>0 && x.start!=0 && start.TryGetValue(x.pid,out old) && x.start==old.start && x.ticks>=old.ticks)
                   x.cpu=Math.Round(Math.Min(100,(x.ticks-old.ticks)*1e-5/(elapsed*cores)),2);
            }
            return all.Values.OrderByDescending(c=>c.cpu).Take(20)
              .Union(all.Values.OrderByDescending(c=>c.bytes).Take(25))
              .Union(all.Values.Where(c=>c.bytes>=64*1048576 && IsTool(c.name)).OrderByDescending(c=>c.bytes).Take(25))
              .ToArray();
        }
        public static bool IsTool(string name){
            switch(name.ToLowerInvariant()){
              case "node":case "python":case "pythonw":case "dotnet":case "java":case "javaw":
              case "msbuild":case "esbuild":case "vite":case "cargo":case "rustc":case "vmmemwsl":
              case "code":case "devenv":case "electron":case "codex":case "claude":case "copilot":return true;
            }
            return false;
        }
        public void Dispose(){if(query!=Nil)PdhCloseQuery(query);query=Nil;}
    }
}
