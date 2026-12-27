import React, { useEffect, useState } from 'react';
import { Download, Play, Trash2, CheckCircle2, Clock, FileAudio, Music, RotateCcw, FolderOpen, RefreshCw } from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { formatDuration } from '../../utils/audioMath';
import { toast } from 'sonner';
import {
  downloadsDir,
  isTauri,
  listLocalDownloads,
  openDownloadsFolder,
  saveDownloadToDevice,
} from '../../services/platform';
import type { DownloadItem } from '../../types/nuclear';

export const DownloadsView: React.FC = () => {
  const downloads = useLibraryStore((s) => s.downloads);
  const removeDownload = useLibraryStore((s) => s.removeDownload);
  const startDownload = useLibraryStore((s) => s.startDownload);
  const mergeLocalDownloads = useLibraryStore((s) => s.mergeLocalDownloads);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const inApp = isTauri();
  const [folderPath, setFolderPath] = useState<string | null>(null);
  const [rescanning, setRescanning] = useState(false);

  // In the app, downloads are real files: scan the folder on mount and
  // merge whatever is on disk into the library.
  useEffect(() => {
    if (!inApp) return;
    let cancelled = false;
    listLocalDownloads()
      .then((files) => {
        if (!cancelled) mergeLocalDownloads(files);
      })
      .catch(() => {
        if (!cancelled) toast.error('the downloads folder could not be read');
      });
    downloadsDir()
      .then((dir) => {
        if (!cancelled) setFolderPath(dir);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [inApp, mergeLocalDownloads]);

  const completed = downloads.filter((d) => d.status === 'completed');
  const inProgress = downloads.filter((d) => d.status === 'downloading' || d.status === 'pending');
  const failed = downloads.filter((d) => d.status === 'error');

  const handleSaveFile = (d: DownloadItem) => {
    saveDownloadToDevice(d).catch(() => toast.error('the file could not be saved'));
    toast.info(
      inApp
        ? 'opening the downloads folder'
        : `saving "${d.track.title}" to this device`,
    );
  };

  const handleRescan = async () => {
    if (rescanning) return;
    setRescanning(true);
    try {
      const files = await listLocalDownloads();
      mergeLocalDownloads(files);
      toast.success(
        files.length === 1
          ? 'rescanned: 1 audio file in the downloads folder'
          : `rescanned: ${files.length} audio files in the downloads folder`,
      );
    } catch {
      toast.error('the downloads folder could not be read');
    } finally {
      setRescanning(false);
    }
  };

  const handleOpenFolder = () => {
    openDownloadsFolder().catch(() => toast.error('the downloads folder could not be opened'));
  };

  const playDownload = (d: DownloadItem) =>
    playTrack({
      ...d.track,
      source: 'local' as const,
      localPath: d.localPath || d.track.localPath,
    });

  const handlePlayAllOffline = () => {
    if (completed.length > 0) {
      const tracks = completed.map((d) => ({
        ...d.track,
        source: 'local' as const,
        localPath: d.localPath,
      }));
      playTrack(tracks[0], tracks);
      toast.success(`playing offline library (${tracks.length} tracks)`);
    }
  };

  return (
    <div className="min-w-0 flex-1 space-y-6 overflow-y-auto p-4 pb-6 text-ink sm:p-6 sm:pb-6">
      <div className="hairline flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-xl font-medium lowercase text-ink sm:text-2xl">
            <Download className="h-6 w-6 shrink-0 text-accent" />
            downloads
          </h2>
          <p className="mt-1 text-sm text-muted">
            {completed.length} tracks saved offline, ready without a connection.
          </p>
          {inApp && folderPath && (
            <p className="meta mt-1 max-w-full truncate" title={folderPath}>
              {folderPath}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {inApp && (
            <button
              onClick={handleRescan}
              disabled={rescanning}
              className="btn min-h-11 sm:min-h-10"
            >
              <RefreshCw className={`h-4 w-4 ${rescanning ? 'animate-spin' : ''}`} />
              {rescanning ? 'rescanning…' : 'rescan folder'}
            </button>
          )}
          {inApp && (
            <button onClick={handleOpenFolder} className="btn min-h-11 sm:min-h-10">
              <FolderOpen className="h-4 w-4" />
              open folder
            </button>
          )}
          {completed.length > 0 && (
            <button onClick={handlePlayAllOffline} className="btn btn-primary min-h-11 sm:min-h-10">
              <Play className="h-4 w-4 fill-current" />
              play all offline
            </button>
          )}
        </div>
      </div>

      {inProgress.length > 0 && (
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 font-display text-base font-medium lowercase text-ink">
            <Clock className="h-4 w-4 animate-spin text-accent" />
            downloading <span className="text-muted">({inProgress.length})</span>
          </h3>

          <div className="space-y-2">
            {inProgress.map((item) => (
              <div key={item.id} className="panel flex items-center gap-3 p-3">
                <div className="thumb relative hidden h-10 w-10 min-[400px]:flex" aria-hidden="true">
                  <Music className="h-4 w-4" />
                  {item.track.thumbnail && (
                    <img
                      src={item.track.thumbnail}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover"
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="truncate text-sm font-medium text-ink">{item.track.title}</h4>
                  <p className="truncate text-xs text-muted">{item.track.artist}</p>
                  <div className="progress-track mt-2 h-1.5 w-full overflow-hidden">
                    <div
                      className="progress-fill h-full"
                      style={{ width: `${item.progress}%` }}
                    ></div>
                  </div>
                </div>
                <span className="time shrink-0">{item.progress}%</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {failed.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-display text-base font-medium lowercase text-ink">
            needs another try <span className="text-muted">({failed.length})</span>
          </h3>
          {failed.map((item) => (
            <div key={item.id} className="panel flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <h4 className="truncate text-sm font-medium text-ink">{item.track.title}</h4>
                <p className="truncate text-xs text-muted">{item.track.artist}</p>
                <p className="mt-0.5 text-xs text-error">{item.error || 'download failed'}</p>
              </div>
              {item.track.source === 'local' ? (
                <span className="shrink-0 text-xs text-muted">
                  local file, nothing to download. rescan or remove it.
                </span>
              ) : (
                <button
                  onClick={() => startDownload(item.track)}
                  className="btn h-11 shrink-0 sm:h-10"
                  aria-label={`Retry download of ${item.track.title}`}
                >
                  <RotateCcw className="h-4 w-4" />
                  retry
                </button>
              )}
              <button
                onClick={() => removeDownload(item.id)}
                className="icon-btn h-11 w-10 shrink-0 hover:text-error sm:h-10"
                title="remove"
                aria-label={`Remove ${item.track.title} from downloads`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <h3 className="font-display text-base font-medium lowercase text-ink">
          saved offline <span className="text-muted">({completed.length})</span>
        </h3>

        {completed.length === 0 && inProgress.length === 0 && failed.length === 0 ? (
          <div className="hairline rounded-card border border-dashed bg-paper-2 p-8 text-center sm:p-12">
            <FileAudio className="mx-auto mb-3 h-10 w-10 text-muted" />
            <h4 className="font-display text-base font-medium lowercase text-ink">
              no offline downloads
            </h4>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
              tap the download icon on any track to save the audio file to this device and keep an offline copy here.
            </p>
          </div>
        ) : (
          <div className="hairline rounded-card border p-1.5">
            {completed.map((item, idx) => (
              <div key={item.id} className="track-row group w-full min-w-0">
                <CheckCircle2 className="hidden h-4 w-4 shrink-0 text-accent md:block" aria-hidden="true" />

                <div className="thumb relative hidden h-10 w-10 min-[400px]:flex" aria-hidden="true">
                  <Music className="h-4 w-4" />
                  {item.track.thumbnail && (
                    <img
                      src={item.track.thumbnail}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover"
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <h4
                      onClick={() => playDownload(item)}
                      className="cursor-pointer truncate text-sm font-medium text-ink hover:text-accent"
                    >
                      {item.track.title}
                    </h4>
                    <span className="chip hidden shrink-0 min-[400px]:inline-flex">
                      {item.track.source === 'local' ? 'local file' : 'offline'}
                    </span>
                  </div>
                  <p className="truncate text-xs text-muted">{item.track.artist}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                    <span>{item.fileSize || 'saved'}</span>{item.fileName ? <><span aria-hidden="true">·</span><span className="truncate">{item.fileName}</span></> : null}
                    <span aria-hidden="true">·</span>
                    <span className="time">{formatDuration(item.track.duration)}</span>
                  </p>
                </div>

                <div className="flex shrink-0 items-center">
                  <button
                    onClick={() => playDownload(item)}
                    className="icon-btn icon-btn-wide h-11 min-w-10 sm:h-10"
                    title="play track"
                    aria-label={`Play ${item.track.title}`}
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span className="hidden sm:inline">play</span>
                  </button>

                  <button
                    onClick={() => handleSaveFile(item)}
                    className="icon-btn icon-btn-wide h-11 min-w-10 sm:h-10"
                    title={inApp ? 'open the folder holding this file' : 'save the audio file to this device'}
                    aria-label={
                      inApp
                        ? `Open the folder holding ${item.track.title}`
                        : `Save ${item.track.title} to this device`
                    }
                  >
                    {inApp ? <FolderOpen className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                    <span className="hidden sm:inline">{inApp ? 'folder' : 'save file'}</span>
                  </button>

                  <button
                    onClick={() => {
                      removeDownload(item.id);
                      toast.info(`removed "${item.track.title}" from downloads`);
                    }}
                    className="icon-btn h-11 w-10 shrink-0 hover:text-error sm:h-10"
                    title="delete download"
                    aria-label={`Delete download ${item.track.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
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
