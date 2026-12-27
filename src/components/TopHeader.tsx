import React, { useEffect, useState } from 'react';
import {
  Search,
  Sliders,
  Radio,
  Music2,
  ListMusic,
  Sun,
  Moon,
  History,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { usePlayerStore } from '../store/usePlayerStore';
import { useLibraryStore } from '../store/useLibraryStore';
import { useSearchStore } from '../store/useSearchStore';
import { fetchSuggestions, isTauri } from '../services/platform';
import {
  dedupeSuggestions,
  filterRecentSearches,
} from '../utils/searchHistory';
import { parseYouTubeLink, trackFromVideoId } from '../utils/youtubeLink';

interface TopHeaderProps {
  onSearch: (query: string) => void;
  setActiveView: (view: any) => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({ onSearch, setActiveView }) => {
  // The header remembers the last search, same as the search view.
  const [inputVal, setInputVal] = useState(() => useSearchStore.getState().lastQuery);
  const [panelOpen, setPanelOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);

  const queue = usePlayerStore((s) => s.queue);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const toggleQueueOpen = usePlayerStore((s) => s.toggleQueueOpen);
  const toggleLyricsOpen = usePlayerStore((s) => s.toggleLyricsOpen);
  const toggleVisualizerOpen = usePlayerStore((s) => s.toggleVisualizerOpen);
  const toggleEqualizerOpen = usePlayerStore((s) => s.toggleEqualizerOpen);

  const theme = useLibraryStore((s) => s.settings.theme);
  const updateSettings = useLibraryStore((s) => s.updateSettings);

  const lastQuery = useSearchStore((s) => s.lastQuery);
  const recentSearches = useSearchStore((s) => s.recentSearches);
  const removeRecent = useSearchStore((s) => s.removeRecent);
  const clearRecents = useSearchStore((s) => s.clearRecents);
  const recordSearch = useSearchStore((s) => s.recordSearch);
  const setRetainedMarker = useSearchStore((s) => s.setRetainedMarker);

  // Searches submitted elsewhere (search view, browse chips) show up here.
  // Typing never changes lastQuery, so this can't fight the user mid-word.
  useEffect(() => {
    setInputVal(lastQuery);
  }, [lastQuery]);

  // Autocomplete, debounced. Failure just leaves the recents standing there.
  useEffect(() => {
    const query = inputVal.trim();
    if (!panelOpen || !query || parseYouTubeLink(query)) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const found = await fetchSuggestions(query);
          if (!cancelled) setSuggestions(found ?? []);
        } catch {
          if (!cancelled) setSuggestions([]);
        }
      })();
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [inputVal, panelOpen]);

  const handleToggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    updateSettings({ theme: nextTheme });
  };

  const submitQuery = (rawQuery: string) => {
    const query = rawQuery.trim();
    if (!query) return;
    setInputVal(query);
    setPanelOpen(false);
    // An explicit header submit is a fresh search, not a tab-switch return.
    setRetainedMarker(null);
    const link = parseYouTubeLink(query);
    if (link?.videoId) {
      // Autoplay on submit; the search view shows the row (and the
      // playlist import card, if the link carried one) without replaying.
      if (isTauri()) {
        const track = trackFromVideoId(link.videoId);
        playTrack(track, [track]);
        toast.success('playing your youtube link');
      } else {
        toast.info('link spotted — playback needs the desktop app, this preview cannot play it');
      }
    } else if (!link) {
      recordSearch(query);
    }
    setActiveView('search');
    onSearch(query);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      submitQuery(inputVal);
    } else if (e.key === 'Escape') {
      setPanelOpen(false);
    }
  };

  const recentsShown = filterRecentSearches(recentSearches, inputVal);
  const suggestionsShown = dedupeSuggestions(suggestions, recentsShown, inputVal);
  const showPanel = panelOpen && (recentsShown.length > 0 || suggestionsShown.length > 0);

  const controls = (
    <>
      <button onClick={toggleEqualizerOpen} className="icon-btn icon-btn-wide h-11 sm:h-10" title="open equalizer" aria-label="equalizer">
        <Sliders className="w-4 h-4" />
        <span className="hidden lg:inline">eq</span>
      </button>
      <button onClick={toggleVisualizerOpen} className="icon-btn icon-btn-wide h-11 sm:h-10" title="toggle visualizer" aria-label="visualizer">
        <Radio className="w-4 h-4" />
        <span className="hidden lg:inline">visualizer</span>
      </button>
      <button onClick={toggleLyricsOpen} className="icon-btn icon-btn-wide h-11 sm:h-10" title="toggle lyrics" aria-label="lyrics">
        <Music2 className="w-4 h-4" />
        <span className="hidden lg:inline">lyrics</span>
      </button>
      <button onClick={toggleQueueOpen} className="icon-btn icon-btn-wide h-11 sm:h-10" title="toggle queue" aria-label="toggle playback queue">
        <ListMusic className="w-4 h-4" />
        <span className="hidden lg:inline">queue</span>
        {queue.length > 0 && <span className="chip">{queue.length}</span>}
      </button>
      <button
        onClick={handleToggleTheme}
        className="icon-btn icon-btn-wide h-11 sm:h-10"
        title={`switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        aria-label="toggle theme mode"
      >
        {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        <span className="hidden lg:inline">{theme === 'dark' ? 'light' : 'dark'}</span>
      </button>
    </>
  );

  const searchField = (
    <div className="relative w-full">
      <Search className="w-4 h-4 text-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={inputVal}
        onChange={(e) => {
          setInputVal(e.target.value);
          setPanelOpen(true);
        }}
        onFocus={() => setPanelOpen(true)}
        onBlur={() => setPanelOpen(false)}
        onKeyDown={handleKeyDown}
        placeholder="search or paste a link"
        aria-label="search"
        className="field pl-11 pr-11"
      />
      {inputVal && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setInputVal('');
            setPanelOpen(true);
          }}
          aria-label="clear search"
          className="icon-btn absolute right-1 top-1/2 h-9 w-9 -translate-y-1/2"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      {showPanel && (
        <div className="panel-raised hairline absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto border p-2">
          {recentsShown.length > 0 && (
            <>
              <div className="flex items-center justify-between px-2 pt-1">
                <span className="meta">recent searches</span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={clearRecents}
                  className="btn btn-quiet h-8 min-h-8 px-2 text-xs"
                >
                  clear all
                </button>
              </div>
              {recentsShown.map((entry) => (
                <div key={`recent-${entry}`} className="flex items-center">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => submitQuery(entry)}
                    className="nav-item min-w-0 flex-1"
                  >
                    <History className="h-4 w-4 shrink-0" />
                    <span className="truncate">{entry}</span>
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => removeRecent(entry)}
                    aria-label={`remove ${entry} from recent searches`}
                    className="icon-btn h-9 w-9 shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </>
          )}
          {suggestionsShown.length > 0 && (
            <>
              <div className="px-2 pt-2">
                <span className="meta">suggestions</span>
              </div>
              {suggestionsShown.map((entry) => (
                <button
                  key={`suggestion-${entry}`}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => submitQuery(entry)}
                  className="nav-item min-w-0"
                >
                  <Search className="h-4 w-4 shrink-0" />
                  <span className="truncate">{entry}</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );

  return (
    <header className="shrink-0 bg-paper border-b hairline z-10 px-4 sm:px-6 pt-3 pb-3 sm:py-3">
      {/* mobile: wordmark and controls, then search full width */}
      <div className="flex items-center justify-between gap-2 md:hidden">
        <span className="font-display font-medium text-lg lowercase text-ink">unwalled</span>
        <div className="flex items-center gap-1">{controls}</div>
      </div>
      <div className="mt-3 md:hidden">{searchField}</div>

      {/* desktop: search and controls on one row */}
      <div className="hidden md:flex items-center gap-4">
        <div className="flex-1 max-w-xl min-w-0">{searchField}</div>
        <div className="flex items-center gap-1 ml-auto">{controls}</div>
      </div>
    </header>
  );
};
