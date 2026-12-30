// Read the current multimedia output. No audio capture, playback, device change
// or volume write. Private device labels are shown only inside the local view.
using System;
using System.Runtime.InteropServices;
namespace Tune {
    [ComImport,Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator {}
    [ComImport,Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Devices {
        void Skip0();
        [PreserveSig] int GetDefaultAudioEndpoint(int direction,int role,out Device device);
    }
    [ComImport,Guid("D666063F-1587-4E43-81F1-B948E807363F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Device {
        [PreserveSig] int Activate(ref Guid iid, uint cls,IntPtr args,[MarshalAs(UnmanagedType.IUnknown)]out object volume);
        [PreserveSig] int OpenPropertyStore(int mode,out Props store);
    }
    [StructLayout(LayoutKind.Sequential)] struct Key { public Guid fmt;public uint id; }
    [StructLayout(LayoutKind.Explicit,Size=24)] struct Value {
       [FieldOffset(0)] public ushort type;
       [FieldOffset(8)] public IntPtr pointer;
    }
    [ComImport,Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Props {
        void Skip0(); void Skip1();
        [PreserveSig] int GetValue(ref Key key,out Value prop);
    }
    [ComImport,Guid("5CDF2C82-841E-4546-9722-0CF74078229A"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Levels {
        void Skip0(); void Skip1(); void Skip2(); void Skip3(); void Skip4(); void Skip5();
        [PreserveSig] int GetMasterVolumeLevelScalar(out float scalar);
        void Skip7(); void Skip8(); void Skip9(); void Skip10(); void Skip11();
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)]out bool muted);
    }
    public sealed class Audio {
        [DllImport("ole32.dll")] static extern int PropVariantClear(ref Value value);
        public string name;
        public bool? muted;
        public int? level;
        public bool present;
        public static Audio Inspect() {
            var a=new Audio();
            Devices devices=null; Device dev=null; Props props=null; object raw=null;
            try {
                devices=(Devices)new Enumerator();
                if(devices.GetDefaultAudioEndpoint(0,1,out dev)!=0 || dev==null)return a;
                a.present=true;
                var key=new Key {fmt=new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"),id=14};
                Value value;
                if(dev.OpenPropertyStore(0,out props)==0 && props.GetValue(ref key,out value)==0) {
                   try { if(value.type==31)a.name=Marshal.PtrToStringUni(value.pointer); }
                   finally {PropVariantClear(ref value);}
                }
                var iid=typeof(Levels).GUID;
                if(dev.Activate(ref iid,1,IntPtr.Zero,out raw)==0) {
                    var v=(Levels)raw;
                    float scalar;
                    bool mute;
                    if(v.GetMasterVolumeLevelScalar(out scalar)==0)a.level=(int)Math.Round(scalar*100);
                    if(v.GetMute(out mute)==0)a.muted=mute;
                }
            } catch {} finally {
                foreach(object obj in new object[]{raw,props,dev,devices})if(obj!=null&&Marshal.IsComObject(obj)) Marshal.ReleaseComObject(obj);
            }
            return a;
        }
    }
}

namespace Tune {
    public sealed class Problem {public string label,kind; public int code;}
    public sealed class Hardware {
        public int total,disabled,bluetooth,unknown;
        public System.Collections.Generic.List<Problem> issues=new System.Collections.Generic.List<Problem>();
        [StructLayout(LayoutKind.Sequential)] struct Node {
            public int size;
            public Guid kind;
            public int id;
            public IntPtr reserved;
        }
        [DllImport("setupapi.dll",CharSet=CharSet.Unicode)] static extern IntPtr SetupDiGetClassDevs(IntPtr kind,IntPtr filter,IntPtr owner,int flags);
        [DllImport("setupapi.dll",SetLastError=true)] static extern bool SetupDiEnumDeviceInfo(IntPtr list,int index,ref Node node);
        [DllImport("setupapi.dll",CharSet=CharSet.Unicode)] static extern bool SetupDiGetDeviceRegistryProperty(IntPtr list,ref Node node,int property,out int type,byte[] buffer,int length,out int written);
        [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr list);
        [DllImport("cfgmgr32.dll")] static extern int CM_Get_DevNode_Status(out int status,out int problem,int id,int flags);
        static string Read(IntPtr list,Node node,int field){
            int type,n;var b=new byte[512];
            if(!SetupDiGetDeviceRegistryProperty(list,ref node,field,out type,b,b.Length,out n)||n>b.Length||type!=1)return null;
            var value=System.Text.Encoding.Unicode.GetString(b,0,n).TrimEnd('\0');
            return value.Length>96?value.Substring(0,96):value;
        }
        public static Hardware Inspect(){
            var list=SetupDiGetClassDevs(IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,6); // Present devices, all setup classes.
            if(list==new IntPtr(-1))return null;
            var h=new Hardware();
            try {
                var radio=new Guid("e0cbf06c-cd8b-4647-bb8a-263b43f0f974");
                var d=new Node();d.size=Marshal.SizeOf(d);
                for(int i=0;;i++){
                    if(!SetupDiEnumDeviceInfo(list,i,ref d)){
                        if(Marshal.GetLastWin32Error()!=259)h.unknown++;
                        break;
                    }
                    if(d.kind==radio)h.bluetooth++;
                    int status,code;
                    if(CM_Get_DevNode_Status(out status,out code,d.id,0)!=0){h.unknown++;continue;}
                    if((status&0x400)==0 || code==0)continue;
                    if(code==22){h.disabled++;continue;}
                    if(code==24||code==45){h.unknown++;continue;}
                    h.total++;
                    if(h.issues.Count<18)h.issues.Add(new Problem{
                      label=Read(list,d,12)??Read(list,d,0)??"Device",kind=Read(list,d,7)??"Unknown",code=code
                    });
                }
            }finally{SetupDiDestroyDeviceInfoList(list);}
            return h;
        }
    }
}
