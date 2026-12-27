import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Import,
  Link2,
  FileUp,
  FolderOpen,
  Copy,
  Check,
  Ghost,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLibraryStore } from '../store/useLibraryStore';
import {
  fetchUrlText,
  isTauri,
  scanFolder,
  searchTracks,
} from '../services/platform';
import {
  entryLabel,
  folderNameFromPath,
  importFromLink,
  localTrackFromScan,
  matchTracks,
  parseImportFile,
  parsePlaylistLink,
  type ImportEntry,
  type ImportedPlaylist,
  type MatchProgress,
} from '../services/playlistImport';
import type { Track } from '../types/nuclear';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Tab = 'link' | 'file' | 'folder';
type Phase = 'idle' | 'fetching' | 'matching' | 'review' | 'saved';

interface Review {
  name: string;
  matched: Track[];
  ghosts: ImportEntry[];
  notes: string[];
}

const DESKTOP_ONLY =
  'this bit needs the desktop app — the browser preview can look, but not fetch or scan.';

export const ImportModal: React.FC<ImportModalProps> = ({ isOpen, onClose }) => {
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const addTrackToPlaylist = useLibraryStore((s) => s.addTrackToPlaylist);
  const desktop = isTauri();

  const [tab, setTab] = useState<Tab>('link');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [folderPath, setFolderPath] = useState('');
  const [progress, setProgress] = useState<MatchProgress | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [playlistName, setPlaylistName] = useState('');
  const [savedName, setSavedName] = useState('');
  const [copied, setCopied] = useState(false);
  // Browser preview: a file can be parsed, just not matched.
  const [parsedOnly, setParsedOnly] = useState<ImportedPlaylist | null>(null);

  const cancelRef = useRef<{ aborted: boolean }>({ aborted: false });
  const busy = phase === 'fetching' || phase === 'matching';

  const reset = () => {
    setPhase('idle');
    setError(null);
    setProgress(null);
    setReview(null);
    setParsedOnly(null);
    setCopied(false);
  };

  const switchTab = (next: Tab) => {
    if (busy) return;
    setTab(next);
    reset();
  };

  // ---------------------------------------------------------- folder scan

  const runFolderScan = async (path: string) => {
    const trimmed = path.trim();
    if (!trimmed) {
      setError('give me a folder path first. i believe in you.');
      return;
    }
    if (!desktop) {
      setError(DESKTOP_ONLY);
      return;
    }
    reset();
    setPhase('fetching');
    try {
      const files = await scanFolder(trimmed);
      if (files.length === 0) {
        setPhase('idle');
        setError(
          'no audio files in there. either the wrong folder, or a very quiet one. ' +
            '(scan found 0 playable files)',
        );
        return;
      }
      const tracks = files.map(localTrackFromScan);
      setReview({
        name: folderNameFromPath(trimmed),
        matched: tracks,
        ghosts: [],
        notes: [
          `${tracks.length} local tracks, played straight from disk.`,
          ...(tracks.length >= 500
            ? ['500 is the scan cap — if the folder holds more, the rest stayed behind.']
            : []),
        ],
      });
      setPlaylistName(folderNameFromPath(trimmed));
      setPhase('review');
    } catch (err) {
      setPhase('idle');
      setError(
        `that folder said no. (${String((err as Error)?.message || err)})`,
      );
    }
  };

  // Drag a folder onto the window (desktop only; the webview reports
  // real paths, the browser never does).
  useEffect(() => {
    if (!isOpen || !desktop) return;
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    import('@tauri-apps/api/webview')
      .then(({ getCurrentWebview }) =>
        getCurrentWebview().onDragDropEvent((event) => {
          if (event.payload.type !== 'drop') return;
          const dropped = event.payload.paths[0];
          if (!dropped) return;
          if (/\.(json|csv|m3u|txt)$/i.test(dropped)) {
            setTab('file');
            reset();
            setError(
              "dropped files can't be read from here — pick it with the file button instead. folders drop just fine, though.",
            );
            return;
          }
          setTab('folder');
          setFolderPath(dropped);
          void runFolderScan(dropped);
        }),
      )
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {
        // drag-drop is a bonus; the path field still works
      });
    return () => {
      cancelled = true;
      unlisten?.();
    };
    // runFolderScan is stable enough for the modal's lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, desktop]);

  if (!isOpen) return null;

  // ------------------------------------------------------------- matching

  const runMatch = async (imported: ImportedPlaylist) => {
    const notes: string[] = [];
    if (imported.truncated) {
      notes.push('only the first 200 tracks came along. the rest stayed home.');
    }
    if (imported.partial) {
      notes.push(
        'youtube only handed over the first chunk of this playlist — there are more tracks it kept to itself.',
      );
    }
    if (imported.skippedUnplayable) {
      notes.push(
        `${imported.skippedUnplayable} private/deleted videos were skipped — youtube wouldn't play them anyway.`,
      );
    }
    if (imported.directTracks) {
      setReview({
        name: imported.name,
        matched: imported.directTracks,
        ghosts: [],
        notes,
      });
      setPlaylistName(imported.name);
      setPhase('review');
      return;
    }
    cancelRef.current = { aborted: false };
    setPhase('matching');
    setProgress(null);
    const result = await matchTracks(imported.entries, searchTracks, {
      signal: cancelRef.current,
      onProgress: setProgress,
    });
    if (result.cancelled) {
      notes.push('matching was cancelled — whatever was found so far is below.');
    }
    if (result.searchFailures > 0) {
      notes.push(
        `${result.searchFailures} searches failed outright (daemon having a moment?). those tracks are in the ghost list.`,
      );
    }
    setReview({
      name: imported.name,
      matched: result.matched,
      ghosts: result.unmatched,
      notes,
    });
    setPlaylistName(imported.name);
    setPhase('review');
  };

  const runLink = async () => {
    const parsed = parsePlaylistLink(link);
    if (!parsed) {
      setError(
        "that link and i don't speak the same language. " +
          '(spotify, apple music or youtube playlist links only)',
      );
      return;
    }
    if (!desktop) {
      setError(DESKTOP_ONLY);
      return;
    }
    reset();
    setPhase('fetching');
    try {
      const imported = await importFromLink(parsed, fetchUrlText);
      await runMatch(imported);
    } catch (err) {
      setPhase('idle');
      setError(String((err as Error)?.message || err));
    }
  };

  const runFile = async (file: File) => {
    reset();
    try {
      const text = await file.text();
      const imported = parseImportFile(file.name, text);
      if (!desktop) {
        setParsedOnly(imported);
        return;
      }
      await runMatch(imported);
    } catch (err) {
      setPhase('idle');
      setError(String((err as Error)?.message || err));
    }
  };

  // ----------------------------------------------------------------- save

  const save = () => {
    if (!review || review.matched.length === 0) return;
    const created = createPlaylist(playlistName.trim() || review.name);
    for (const track of review.matched) {
      addTrackToPlaylist(created.id, track);
    }
    setSavedName(created.name);
    setPhase('saved');
    toast.success(
      `imported "${created.name}" — ${review.matched.length} tracks` +
        (review.ghosts.length > 0
          ? `, ${review.ghosts.length} ghosts left behind`
          : ''),
    );
  };

  const copyGhosts = async () => {
    if (!review) return;
    try {
      await navigator.clipboard.writeText(
        review.ghosts.map(entryLabel).join('\n'),
      );
      setCopied(true);
      toast.success('ghost list copied');
    } catch {
      toast.error("clipboard said no. the ghosts stay uncopied, for now.");
    }
  };

  const close = () => {
    if (phase === 'matching') cancelRef.current.aborted = true;
    onClose();
  };

  const progressPct =
    progress && progress.total > 0
      ? Math.round((progress.done / progress.total) * 100)
      : 0;

  return (
    <div className="scrim" role="dialog" aria-label="import playlist">
      <div className="sheet max-w-lg">
        <div className="safe-bottom max-h-[85dvh] overflow-y-auto p-5 sm:p-6">
          <div className="hairline mb-4 flex items-center justify-between gap-3 border-b pb-3">
            <div className="flex min-w-0 items-center gap-2">
              <Import className="h-5 w-5 shrink-0 text-accent" />
              <h3 className="font-display text-lg font-medium text-ink">
                import playlist
              </h3>
            </div>
            <button onClick={close} className="icon-btn shrink-0" aria-label="close">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mb-4 flex gap-2">
            <button
              onClick={() => switchTab('link')}
              className="pill flex-1 justify-center"
              data-active={tab === 'link'}
              disabled={busy}
            >
              <Link2 className="h-4 w-4" />
              playlist link
            </button>
            <button
              onClick={() => switchTab('file')}
              className="pill flex-1 justify-center"
              data-active={tab === 'file'}
              disabled={busy}
            >
              <FileUp className="h-4 w-4" />
              file
            </button>
            <button
              onClick={() => switchTab('folder')}
              className="pill flex-1 justify-center"
              data-active={tab === 'folder'}
              disabled={busy}
            >
              <FolderOpen className="h-4 w-4" />
              folder
            </button>
          </div>

          {error && (
            <p className="mb-4 rounded-card bg-paper-2 p-3 text-sm text-ink" role="alert">
              {error}
            </p>
          )}

          {phase === 'idle' && tab === 'link' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runLink();
              }}
              className="space-y-4"
            >
              <div>
                <label className="label" htmlFor="import-link">
                  spotify, apple music or youtube playlist link
                </label>
                <input
                  id="import-link"
                  type="text"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://open.spotify.com/playlist/…"
                  className="field"
                />
                <p className="meta mt-2">
                  public playlists only — private ones keep their secrets.
                  tracks are matched on youtube; anything unmatched is
                  reported, not faked.
                </p>
                {!desktop && <p className="meta mt-1">{DESKTOP_ONLY}</p>}
              </div>
              <div className="flex justify-end gap-2">
                <button type="submit" className="btn btn-primary">
                  fetch tracks
                </button>
              </div>
            </form>
          )}

          {phase === 'idle' && tab === 'file' && (
            <div className="space-y-4">
              <div>
                <label className="label" htmlFor="import-file">
                  exportify csv, spotify export json, m3u, or artist - title lines
                </label>
                <input
                  id="import-file"
                  type="file"
                  accept=".json,.csv,.m3u,.txt"
                  className="field"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void runFile(file);
                    e.target.value = '';
                  }}
                />
                {!desktop && (
                  <p className="meta mt-2">
                    the file parses right here in the browser, but matching
                    tracks needs youtube search — that part needs the
                    desktop app.
                  </p>
                )}
              </div>
              {parsedOnly && (
                <div>
                  <p className="text-sm text-ink">
                    found {parsedOnly.entries.length} tracks in "
                    {parsedOnly.name}". open unwalled on desktop to match
                    and save them.
                  </p>
                  <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto pr-1">
                    {parsedOnly.entries.slice(0, 50).map((entry, i) => (
                      <li key={i} className="truncate text-sm text-muted">
                        {entryLabel(entry)}
                      </li>
                    ))}
                  </ul>
                  {parsedOnly.entries.length > 50 && (
                    <p className="meta mt-1">
                      …and {parsedOnly.entries.length - 50} more
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {phase === 'idle' && tab === 'folder' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runFolderScan(folderPath);
              }}
              className="space-y-4"
            >
              <div>
                <label className="label" htmlFor="import-folder">
                  folder of music on this machine
                </label>
                <input
                  id="import-folder"
                  type="text"
                  value={folderPath}
                  onChange={(e) => setFolderPath(e.target.value)}
                  placeholder="~/music/chill"
                  className="field"
                />
                <p className="meta mt-2">
                  ~/music works too — the ~ is expanded for you. subfolders
                  are included, files stay where they are and play from
                  disk.
                  {desktop && ' or drop a folder anywhere on the window.'}
                </p>
                {!desktop && <p className="meta mt-1">{DESKTOP_ONLY}</p>}
              </div>
              <div className="flex justify-end gap-2">
                <button type="submit" className="btn btn-primary">
                  scan folder
                </button>
              </div>
            </form>
          )}

          {phase === 'fetching' && (
            <p className="py-6 text-center text-sm text-muted">
              {tab === 'folder'
                ? 'rummaging through the folder…'
                : 'asking nicely for the track list…'}
            </p>
          )}

          {phase === 'matching' && (
            <div className="space-y-3 py-2">
              <p className="text-sm text-ink">
                matching on youtube… {progress?.done ?? 0}/
                {progress?.total ?? 0}
              </p>
              <div
                className="h-2 overflow-hidden rounded-pill bg-paper-2"
                role="progressbar"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-accent transition-[width]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {progress?.current && (
                <p className="meta truncate">
                  now hunting: {entryLabel(progress.current)}
                </p>
              )}
              <div className="flex justify-end">
                <button
                  onClick={() => {
                    cancelRef.current.aborted = true;
                  }}
                  className="btn btn-quiet"
                >
                  cancel matching
                </button>
              </div>
            </div>
          )}

          {(phase === 'review' || phase === 'saved') && review && (
            <div className="space-y-4">
              {phase === 'saved' ? (
                <p className="flex items-center gap-2 text-sm text-ink">
                  <Check className="h-4 w-4 shrink-0 text-accent" />
                  saved "{savedName}" with {review.matched.length} tracks.
                  it's in your playlists.
                </p>
              ) : (
                <>
                  <div>
                    <label className="label" htmlFor="import-name">
                      playlist name
                    </label>
                    <input
                      id="import-name"
                      type="text"
                      value={playlistName}
                      onChange={(e) => setPlaylistName(e.target.value)}
                      className="field"
                    />
                  </div>
                  <p className="text-sm text-ink">
                    {review.matched.length} tracks ready
                    {review.ghosts.length > 0 &&
                      `, ${review.ghosts.length} couldn't be matched`}
                    .
                  </p>
                  {review.matched.length > 0 && (
                    <ul className="max-h-40 space-y-1 overflow-y-auto pr-1">
                      {review.matched.slice(0, 8).map((track) => (
                        <li key={track.id} className="truncate text-sm text-muted">
                          {track.artist} — {track.title}
                        </li>
                      ))}
                      {review.matched.length > 8 && (
                        <li className="meta">
                          …and {review.matched.length - 8} more
                        </li>
                      )}
                    </ul>
                  )}
                </>
              )}

              {review.notes.map((note) => (
                <p key={note} className="meta">
                  {note}
                </p>
              ))}

              {review.ghosts.length > 0 && (
                <div className="rounded-card bg-paper-2 p-3">
                  <p className="flex items-center gap-2 text-sm font-medium text-ink">
                    <Ghost className="h-4 w-4 shrink-0 text-accent" />
                    ghost tracks ({review.ghosts.length}) — no youtube match
                    found, so they're not in the playlist
                  </p>
                  <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto pr-1">
                    {review.ghosts.map((ghost, i) => (
                      <li key={i} className="truncate text-sm text-muted">
                        {entryLabel(ghost)}
                      </li>
                    ))}
                  </ul>
                  <button onClick={() => void copyGhosts()} className="btn mt-3">
                    {copied ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    copy ghost list
                  </button>
                </div>
              )}

              <div className="hairline flex justify-end gap-2 border-t pt-4">
                {phase === 'review' ? (
                  <>
                    <button onClick={reset} className="btn btn-quiet">
                      start over
                    </button>
                    <button
                      onClick={save}
                      disabled={review.matched.length === 0}
                      className="btn btn-primary"
                    >
                      save playlist
                    </button>
                  </>
                ) : (
                  <button onClick={close} className="btn btn-primary">
                    done
                  </button>
                )}
              </div>
              {phase === 'review' && review.matched.length === 0 && (
                <p className="meta">
                  nothing matched, so there's nothing to save. the ghosts
                  above are the whole story.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
