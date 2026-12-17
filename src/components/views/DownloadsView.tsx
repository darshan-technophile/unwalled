import React from 'react';
import { Download, Play, Trash2, CheckCircle2, Clock, FileAudio, ExternalLink } from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { formatDuration } from '../../utils/audioMath';
import { toast } from 'sonner';

export const DownloadsView: React.FC = () => {
  const downloads = useLibraryStore((s) => s.downloads);
  const removeDownload = useLibraryStore((s) => s.removeDownload);
  const playTrack = usePlayerStore((s) => s.playTrack);

  const completed = downloads.filter((d) => d.status === 'completed');
  const inProgress = downloads.filter((d) => d.status === 'downloading');

  const handleExportMp3 = (d: any) => {
    const downloadUrl = `/api/download?id=${encodeURIComponent(d.track.id)}&title=${encodeURIComponent(d.track.title)}&artist=${encodeURIComponent(d.track.artist)}`;
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `${d.track.artist} - ${d.track.title}.mp3`;
    a.click();
    toast.success(`Exporting "${d.track.title}" as MP3...`);
  };

  const handlePlayAllOffline = () => {
    if (completed.length > 0) {
      const tracks = completed.map((d) => d.track);
      playTrack(tracks[0], tracks);
      toast.success(`Playing offline library (${tracks.length} tracks)`);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#20242e] pb-4">
        <div>
          <h2 className="font-mono text-xl font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Download className="w-6 h-6 text-[#00ff88]" />
            <span>OFFLINE DOWNLOADS & EXPORT</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            {completed.length} tracks saved offline • Ready for playback without internet connection
          </p>
        </div>

        {completed.length > 0 && (
          <button
            onClick={handlePlayAllOffline}
            className="cyber-button-accent px-4 py-2 text-xs font-mono uppercase flex items-center gap-2"
          >
            <Play className="w-4 h-4 fill-black" />
            <span>PLAY ALL OFFLINE</span>
          </button>
        )}
      </div>

      {/* In-progress Downloads */}
      {inProgress.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-mono text-xs font-bold text-[#00f0ff] uppercase tracking-wider flex items-center gap-1.5">
            <Clock className="w-4 h-4 animate-spin" />
            <span>DOWNLOADING ({inProgress.length})</span>
          </h3>

          <div className="space-y-1.5">
            {inProgress.map((item) => (
              <div
                key={item.id}
                className="cyber-panel p-3 flex items-center justify-between gap-4 bg-[#14161f]"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <img
                    src={item.track.thumbnail}
                    alt=""
                    className="w-9 h-9 object-cover border border-[#2b303d] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-bold text-white truncate">{item.track.title}</h4>
                    <p className="text-[10px] text-zinc-400 truncate">{item.track.artist}</p>
                    {/* Progress Bar */}
                    <div className="w-full bg-[#20232b] h-1.5 mt-1.5 relative overflow-hidden">
                      <div
                        className="bg-[#00f0ff] h-full transition-all duration-300"
                        style={{ width: `${item.progress}%` }}
                      ></div>
                    </div>
                  </div>
                </div>
                <span className="text-xs font-mono text-[#00f0ff] shrink-0">
                  {item.progress}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Completed Downloads */}
      <div className="space-y-2">
        <h3 className="font-mono text-xs font-bold text-zinc-400 uppercase tracking-wider">
          SAVED OFFLINE TRACKS ({completed.length})
        </h3>

        {completed.length === 0 && inProgress.length === 0 ? (
          <div className="p-12 border border-dashed border-[#262a34] bg-[#0d0e12] text-center text-zinc-500 font-mono text-xs">
            <FileAudio className="w-10 h-10 mx-auto mb-2 text-zinc-600" />
            <p className="font-bold text-white uppercase mb-1">No Offline Downloads</p>
            <p>Click the download icon on any song or playlist to save it for offline listening.</p>
          </div>
        ) : (
          <div className="border border-[#20242e] bg-[#101217]">
            {completed.map((item, idx) => (
              <div
                key={item.id}
                className="group flex items-center justify-between p-3 border-b border-[#1c1f26] hover:bg-[#161821] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-6 text-center text-xs font-mono text-zinc-500">
                    <CheckCircle2 className="w-4 h-4 text-[#00ff88] mx-auto" />
                  </div>

                  <img
                    src={item.track.thumbnail}
                    alt=""
                    className="w-10 h-10 object-cover border border-[#2b303d] shrink-0"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h4
                        onClick={() => playTrack(item.track)}
                        className="text-xs font-bold text-white hover:text-[#00f0ff] cursor-pointer truncate"
                      >
                        {item.track.title}
                      </h4>
                      <span className="text-[9px] font-mono px-1 py-0.2 bg-[#00ff88]/10 text-[#00ff88] border border-[#00ff88]/30">
                        OFFLINE
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate">{item.track.artist}</p>
                    <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                      {item.fileSize || '4.8 MB'} • {formatDuration(item.track.duration)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => playTrack(item.track)}
                    className="cyber-button p-2 text-xs font-mono text-zinc-200 hover:text-[#00f0ff] flex items-center gap-1"
                    title="Play Track"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span className="hidden sm:inline">PLAY</span>
                  </button>

                  <button
                    onClick={() => handleExportMp3(item)}
                    className="cyber-button p-2 text-xs font-mono text-zinc-200 hover:text-[#00ff88] flex items-center gap-1"
                    title="Save MP3 File"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">EXPORT MP3</span>
                  </button>

                  <button
                    onClick={() => {
                      removeDownload(item.id);
                      toast.info(`Removed "${item.track.title}" from downloads`);
                    }}
                    className="p-2 text-zinc-500 hover:text-red-400 transition-colors"
                    title="Delete download"
                    aria-label={`Delete download ${item.track.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
