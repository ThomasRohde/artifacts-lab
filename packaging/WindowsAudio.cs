// Windows codecs only. Input and scratch filenames are supplied by the host over stdin.
using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Windows.Foundation;
using Windows.Media.MediaProperties;
using Windows.Media.Transcoding;
using Windows.Storage;

internal static class WindowsAudio {
    static T Wait<T>(IAsyncOperation<T> operation) {
        while (operation.Status==AsyncStatus.Started) Thread.Sleep(8);
        return operation.GetResults();
    }
    static bool Render(StorageFile input, string path, long start, long end, MediaEncodingProfile profile) {
        if (new FileInfo(path).Length != 0) return false;
        var output = Wait(StorageFile.GetFileFromPathAsync(path));
        var encoder = new MediaTranscoder();
        encoder.AlwaysReencode = true;
        encoder.TrimStartTime = TimeSpan.FromMilliseconds(start);
        encoder.TrimStopTime = TimeSpan.FromMilliseconds(end);
        var job = Wait(encoder.PrepareFileTranscodeAsync(input, output, profile));
        if (!job.CanTranscode) return false;
        var run = job.TranscodeAsync();
        while (run.Status == AsyncStatus.Started) Thread.Sleep(10);
        run.GetResults();
        return true;
    }

    // Decode at most 6 seconds into private scratch space. Search the nearby audio
    // for a quiet 220 ms window. Keep the nominal split if no useful gap is found.
    static long Nearby(StorageFile input, string path, long end, int radius) {
        if (radius < 500 || radius > 3000 || end < radius) return end;
        long from = end - radius;
        try {
            if (!Render(input, path, from, end + radius, MediaEncodingProfile.CreateWav(AudioEncodingQuality.Low)))
                return end;
            if (new FileInfo(path).Length > 6000000) return end;
            var bytes = File.ReadAllBytes(path);
            if (bytes.Length < 44 || BitConverter.ToInt32(bytes, 0) != 0x46464952 ||
                BitConverter.ToInt32(bytes, 8) != 0x45564157) return end;
            int channels=0, rate=0, at=0, size=0;
            for (int p=12; p<=bytes.Length-8;) {
                int id = BitConverter.ToInt32(bytes,p), n = BitConverter.ToInt32(bytes,p+4);
                p+=8;
                if (n<0 || n>bytes.Length-p) return end;
                if (id==0x20746d66 && n>=16) {
                    int format=BitConverter.ToUInt16(bytes,p);
                    if (format==65534 && n>=40) format=BitConverter.ToUInt16(bytes,p+24);
                    if (format!=1 || BitConverter.ToUInt16(bytes,p+14)!=16) return end;
                    channels=BitConverter.ToUInt16(bytes,p+2);
                    rate=BitConverter.ToInt32(bytes,p+4);
                }
                if (id==0x61746164) {
                    at=p;
                    size=n;
                    break;
                }
                p+=n+(n&1);
            }
            if (at==0 || rate<8000 || rate>192000 || channels<1 || channels>8) return end;
            int frames=size/(channels*2);
            if (Math.Abs(frames*1000.0/rate-2*radius)>250) return end;
            var energy=new double[frames+1];
            for (int k=0;k<frames;k++) {
                double sum=0;
                for (int c=0;c<channels;c++) {
                    double sample=BitConverter.ToInt16(bytes,at+(k*channels+c)*2);
                    sum+=sample*sample;
                }
                energy[k+1]=energy[k]+sum/channels;
            }
            long best=end;
            double score=60;
            int half=rate*110/1000;
            for (int ms=130;ms<radius*2-130;ms+=10) {
                int mid=ms*rate/1000;
                if (mid+half>frames) break;
                double power=(energy[mid+half]-energy[mid-half])/(2*half);
                // Equal low noise floors should favour the nearer gap.
                double cost=10*Math.Log10(Math.Max(4096,power))+Math.Abs(ms-radius)*.002;
                if (cost<score) {
                    score=cost;
                    best=from+ms;
                }
            }
            return best;
        } catch { return end; }
    }
    static int Main(string[] args) {
        try {
            Console.InputEncoding = new UTF8Encoding(false);
            Console.OutputEncoding = new UTF8Encoding(false);
            if(args.Length!=1) return 1;
            var input = Wait(StorageFile.GetFileFromPathAsync(Console.ReadLine()));
            if (args[0]=="info") {
                var props = Wait(input.Properties.GetMusicPropertiesAsync());
                var json = new JavaScriptSerializer();
                Console.WriteLine(json.Serialize(new { title = props.Title, author = props.Artist, album = props.Album,
                    durationMs = (long)props.Duration.TotalMilliseconds, number = props.TrackNumber }));
                return 0;
            }
            if (args[0]!="encode") return 2;
            var destination = Console.ReadLine();
            long start, end;
            if (!long.TryParse(Console.ReadLine(),out start) || !long.TryParse(Console.ReadLine(),out end)
                || start<0 || start>=end || end-start>7200000 ||
                Path.GetExtension(destination)!=".mp3" || new FileInfo(destination).Length!=0) return 3;
            int radius;
            if (!int.TryParse(Console.ReadLine(), out radius) || radius<0 || radius>3000) return 3;
            if (radius>0) end=Nearby(input, destination+".wav", end, radius);
            if (start>=end || !Render(input,destination,start,end,MediaEncodingProfile.CreateMp3(AudioEncodingQuality.Medium))) return 4;
            Console.WriteLine(end);
            return 0;
        } catch { return 5; }
    }
}
