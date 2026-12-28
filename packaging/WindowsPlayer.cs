// Read the current Windows media session or seek the same paused item after review.
// No player-specific cookies, Web requests, process inspection or audio capture.
using System;
using System.Text;
using System.Threading;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using Windows.Media.Control;

internal static class WindowsPlayer {
    static T Wait<T>(Windows.Foundation.IAsyncOperation<T> operation) {
        for(int i=0;i<100 && operation.Status==Windows.Foundation.AsyncStatus.Started;i++) Thread.Sleep(20);
        return operation.GetResults();
    }
    static string Key(params string[] values) {
        using (var h = SHA256.Create())
            return BitConverter.ToString(h.ComputeHash(Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(values)))).Replace("-", "");
    }
    static string Clean(string value) {
        var sb = new StringBuilder();
        foreach (char c in value ?? "") {
            if (sb.Length >= 220) break;
            if (c >= ' ' && c != 127 && !(c >= 0x202a && c <= 0x202e) && !(c >= 0x2066 && c <= 0x2069)) sb.Append(c);
        }
        return sb.ToString().Trim();
    }
    static int Main(string[] args) {
        try {
            Console.OutputEncoding = new UTF8Encoding(false);
            if (args.Length != 1 || (args[0] != "current" && args[0] != "seek")) return 1;
            var manager = Wait(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
            var session = manager.GetCurrentSession();
            if (session == null) { if (args[0] == "seek") return 3; Console.WriteLine("null"); return 0; }
            var item = Wait(session.TryGetMediaPropertiesAsync());
            var info = session.GetPlaybackInfo();
            var line = session.GetTimelineProperties();
            var title = Clean(item.Title);
            var app = session.SourceAppUserModelId;
            var owner = Clean(app.Substring(Math.Max(app.LastIndexOf('\\'),app.LastIndexOf('/')) + 1));
            var id = Key(app,item.Title,item.Artist,item.AlbumTitle,line.StartTime.Ticks.ToString(),line.EndTime.Ticks.ToString());
            long pos = (long)line.Position.TotalMilliseconds;
            long seconds = (long)line.EndTime.TotalMilliseconds;
            bool paused = info.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Paused;
            bool canSeek = info.Controls.IsPlaybackPositionEnabled && title.Length > 0 &&
                seconds > 0 && pos >= 0 && pos <= seconds && line.StartTime.Ticks == 0;
            var json = new JavaScriptSerializer();
            if (args[0] == "current") {
                Console.WriteLine(json.Serialize(new { id = id, title = title, artist = Clean(item.Artist),
                    source = owner, positionMs = Math.Max(0,pos), durationMs = Math.Max(0,seconds), paused = paused, canSeek = canSeek }));
                return 0;
            }
            string expected = Console.ReadLine();
            long prior, target;
            if (!long.TryParse(Console.ReadLine(),out prior) || !long.TryParse(Console.ReadLine(),out target)) return 1;
            if (!canSeek || !paused || expected != id || prior!=pos || target<0 || target>=seconds ||
                (line.MaxSeekTime.Ticks > 0 && target > line.MaxSeekTime.TotalMilliseconds) ||
                target < line.MinSeekTime.TotalMilliseconds) return 3;
            var ok = Wait(session.TryChangePlaybackPositionAsync(TimeSpan.FromMilliseconds(target).Ticks));
            bool observed = false;
            for (int i=0;ok && i<15;i++) {
                Thread.Sleep(150);
                var actual = session.GetTimelineProperties();
                if (Math.Abs(actual.Position.TotalMilliseconds - target)<1500) {
                    var current = Wait(session.TryGetMediaPropertiesAsync());
                    observed = item.Title == current.Title && item.Artist == current.Artist &&
                        item.AlbumTitle == current.AlbumTitle && line.StartTime == actual.StartTime &&
                        line.EndTime == actual.EndTime && session.GetPlaybackInfo().PlaybackStatus ==
                        GlobalSystemMediaTransportControlsSessionPlaybackStatus.Paused;
                    break;
                }
            }
            Console.WriteLine(json.Serialize(new {accepted=ok, verified=observed}));
            return 0;
        } catch { return 2; }
    }
}
