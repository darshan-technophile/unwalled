import React, { useState } from 'react';
import { Search, Sliders, Radio, Music2, ListMusic, Download, Menu, Sun, Moon } from 'lucide-react';
import type { AudioSource } from '../types/nuclear';
import { usePlayerStore } from '../store/usePlayerStore';
import { useLibraryStore } from '../store/useLibraryStore';

interface TopHeaderProps {
  onSearch: (query: string, source: AudioSource | 'all') => void;
  currentSource: AudioSource | 'all';
  setCurrentSource: (source: AudioSource | 'all') => void;
  activeView: string;
  setActiveView: (view: any) => void;
  onOpenMobileSidebar?: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  onSearch,
  currentSource,
  setCurrentSource,
  activeView,
  setActiveView,
  onOpenMobileSidebar,
}) => {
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
      onSearch(inputVal.trim(), currentSource);
    }
  };

  const handleSourceChange = (src: AudioSource | 'all') => {
    setCurrentSource(src);
    if (inputVal.trim()) {
      onSearch(inputVal.trim(), src);
    }
  };

  return (
    <header className="h-14 bg-[var(--muted)] text-[var(--foreground)] border-b-[var(--border-width)] border-[var(--border)] flex items-center justify-between px-3 sm:px-4 shrink-0 z-10">
      {/* Mobile Menu Button */}
      {onOpenMobileSidebar && (
        <button
          onClick={onOpenMobileSidebar}
          className="md:hidden mr-2 p-1.5 neo-button"
          aria-label="Open Navigation Menu"
        >
          <Menu className="w-4 h-4" />
        </button>
      )}

      {/* Search Bar */}
      <div className="flex items-center gap-2 flex-1 max-w-lg">
        <div className="relative w-full">
          <input
            type="text"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search artists, tracks, or paste YouTube/SoundCloud URL..."
            className="w-full bg-[var(--input)] text-[var(--input-foreground)] text-xs font-mono pl-9 pr-4 py-2 border-[var(--border-width)] border-[var(--border)] rounded-[var(--radius-sm)] focus:outline-none focus:shadow-[2px_2px_0px_var(--border)] transition-all placeholder:text-[var(--foreground)]/50"
          />
          <Search className="w-4 h-4 text-[var(--foreground)]/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {/* Provider Selector Tabs */}
      <div className="hidden lg:flex items-center gap-1 bg-[#0a0b0e] p-1 border border-[#20242e] mx-4">
        <span className="text-[10px] font-mono text-zinc-500 px-2 uppercase font-semibold">SOURCE:</span>
        <button
          onClick={() => handleSourceChange('all')}
          className={`px-2.5 py-1 text-[11px] font-mono uppercase transition-all ${
            currentSource === 'all'
              ? 'bg-[#00f0ff] text-black font-bold shadow-[0_0_8px_rgba(0,240,255,0.4)]'
              : 'text-zinc-400 hover:text-white hover:bg-[#1a1c24]'
          }`}
        >
          ALL
        </button>
        <button
          onClick={() => handleSourceChange('youtube')}
          className={`px-2.5 py-1 text-[11px] font-mono uppercase flex items-center gap-1 transition-all ${
            currentSource === 'youtube'
              ? 'bg-[#ef4444] text-white font-bold shadow-[0_0_8px_rgba(239,68,68,0.4)]'
              : 'text-zinc-400 hover:text-white hover:bg-[#1a1c24]'
          }`}
        >
          <span className="w-1.5 h-1.5 bg-red-500 inline-block"></span>
          YouTube
        </button>
        <button
          onClick={() => handleSourceChange('soundcloud')}
          className={`px-2.5 py-1 text-[11px] font-mono uppercase flex items-center gap-1 transition-all ${
            currentSource === 'soundcloud'
              ? 'bg-[#ff7700] text-black font-bold shadow-[0_0_8px_rgba(255,119,0,0.4)]'
              : 'text-zinc-400 hover:text-white hover:bg-[#1a1c24]'
          }`}
        >
          <span className="w-1.5 h-1.5 bg-[#ff7700] inline-block"></span>
          SoundCloud
        </button>
      </div>

      {/* Header Quick Controls */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={toggleEqualizerOpen}
          className="cyber-button p-2 text-zinc-300 hover:text-[#00f0ff] text-xs font-mono flex items-center gap-1.5"
          title="Open Equalizer"
          aria-label="Equalizer"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">EQ</span>
        </button>

        <button
          onClick={toggleVisualizerOpen}
          className="cyber-button p-2 text-zinc-300 hover:text-[#9d4edd] text-xs font-mono flex items-center gap-1.5"
          title="Toggle Visualizer"
          aria-label="Visualizer"
        >
          <Radio className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">VISUALIZER</span>
        </button>

        <button
          onClick={toggleLyricsOpen}
          className="cyber-button p-2 text-zinc-300 hover:text-[#ffb703] text-xs font-mono flex items-center gap-1.5"
          title="Toggle Lyrics"
          aria-label="Lyrics"
        >
          <Music2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">LYRICS</span>
        </button>

        <button
          onClick={toggleQueueOpen}
          className="neo-button p-2 text-xs font-mono flex items-center gap-1.5 relative"
          title="Toggle Queue"
          aria-label="Toggle Playback Queue"
        >
          <ListMusic className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">QUEUE</span>
          {queue.length > 0 && (
            <span className="bg-[var(--accent-cyan)] text-black text-[9px] font-bold px-1 font-mono border border-[var(--border)]">
              {queue.length}
            </span>
          )}
        </button>

        {/* Dark / Light Theme Toggle */}
        <button
          onClick={handleToggleTheme}
          className="neo-button p-2 text-xs font-mono flex items-center gap-1.5"
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
          aria-label="Toggle theme mode"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 text-[var(--accent-yellow)]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[var(--accent-purple)]" />
          )}
          <span className="hidden sm:inline uppercase text-[10px]">{theme === 'dark' ? 'LIGHT' : 'DARK'}</span>
        </button>
      </div>
    </header>
  );
};
