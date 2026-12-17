import React, { useState } from 'react';
import { Search, Sliders, Radio, Music2, ListMusic, Sun, Moon } from 'lucide-react';
import { usePlayerStore } from '../store/usePlayerStore';
import { useLibraryStore } from '../store/useLibraryStore';

interface TopHeaderProps {
  onSearch: (query: string) => void;
  setActiveView: (view: any) => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({ onSearch, setActiveView }) => {
  const [inputVal, setInputVal] = useState('');
  const queue = usePlayerStore((s) => s.queue);
  const toggleQueueOpen = usePlayerStore((s) => s.toggleQueueOpen);
  const toggleLyricsOpen = usePlayerStore((s) => s.toggleLyricsOpen);
  const toggleVisualizerOpen = usePlayerStore((s) => s.toggleVisualizerOpen);
  const toggleEqualizerOpen = usePlayerStore((s) => s.toggleEqualizerOpen);

  const theme = useLibraryStore((s) => s.settings.theme);
  const updateSettings = useLibraryStore((s) => s.updateSettings);

  const handleToggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    updateSettings({ theme: nextTheme });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && inputVal.trim()) {
      setActiveView('search');
      onSearch(inputVal.trim());
    }
  };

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
        onChange={(e) => setInputVal(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="search or paste a link"
        aria-label="search"
        className="field pl-11 pr-4"
      />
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
