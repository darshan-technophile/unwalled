import React, { useRef } from 'react';
import {
  Settings,
  Sliders,
  Palette,
  HardDrive,
  DownloadCloud,
  UploadCloud,
  Trash2,
  Globe,
  Radio,
  Check,
} from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import type { AudioSource } from '../../types/nuclear';
import { toast } from 'sonner';

export const SettingsView: React.FC = () => {
  const settings = useLibraryStore((s) => s.settings);
  const updateSettings = useLibraryStore((s) => s.updateSettings);
  const exportLibrary = useLibraryStore((s) => s.exportLibrary);
  const importLibrary = useLibraryStore((s) => s.importLibrary);
  const clearHistory = useLibraryStore((s) => s.clearHistory);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExport = () => {
    const jsonStr = exportLibrary();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nuclear-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Library exported to JSON successfully');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        const success = importLibrary(content);
        if (success) {
          toast.success('Library restored from JSON backup!');
        } else {
          toast.error('Invalid Unwalled JSON format.');
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-8 max-w-4xl">
      {/* Header */}
      <div className="border-b border-[#20242e] pb-4">
        <h2 className="font-mono text-xl font-bold text-white uppercase tracking-wider flex items-center gap-2">
          <Settings className="w-6 h-6 text-[#00f0ff]" />
          <span>SETTINGS & PREFERENCES</span>
        </h2>
        <p className="text-xs text-zinc-400 mt-1">
          Configure streaming sources, audio engine fidelity, brutalist theme, and library backups.
        </p>
      </div>

      {/* 1. Stream Sources & Prioritization */}
      <div className="space-y-4">
        <h3 className="font-mono text-sm font-bold text-[#00f0ff] uppercase flex items-center gap-2">
          <Radio className="w-4 h-4" />
          <span>Stream Sources & Quality</span>
        </h3>

        <div className="cyber-panel p-5 space-y-4">
          <div>
            <label className="text-xs font-mono font-bold text-white block mb-1">
              DEFAULT SEARCH & STREAM PROVIDER
            </label>
            <p className="text-[11px] text-zinc-400 mb-2">
              Select which source gets primary stream priority when initiating playback.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'all', label: 'All Sources', color: '#00f0ff' },
                { id: 'youtube', label: 'YouTube Music', color: '#ef4444' },
                { id: 'soundcloud', label: 'SoundCloud', color: '#ff7700' },
                { id: 'deezer', label: 'Deezer Hi-Fi', color: '#00b4d8' },
              ].map((src) => (
                <button
                  key={src.id}
                  onClick={() => updateSettings({ preferredSource: src.id as AudioSource | 'all' })}
                  className={`p-3 text-xs font-mono border text-left transition-all flex items-center justify-between ${
                    settings.preferredSource === src.id
                      ? 'border-[#00f0ff] bg-[#1a1f2c] text-white shadow-[0_0_8px_rgba(0,240,255,0.2)]'
                      : 'border-[#262a34] bg-[#12141a] text-zinc-400 hover:border-zinc-500'
                  }`}
                >
                  <span className="font-semibold">{src.label}</span>
                  {settings.preferredSource === src.id && (
                    <Check className="w-3.5 h-3.5 text-[#00f0ff]" />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[#1c1f26]">
            <label className="text-xs font-mono font-bold text-white block mb-1">
              AUDIO STREAM BITRATE PREFERENCE
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'high', label: 'High (320kbps Opus / MP3)' },
                { id: 'medium', label: 'Balanced (256kbps)' },
                { id: 'low', label: 'Bandwidth Saver (128kbps)' },
              ].map((q) => (
                <button
                  key={q.id}
                  onClick={() => updateSettings({ defaultQuality: q.id as any })}
                  className={`p-2.5 text-xs font-mono border text-left transition-all ${
                    settings.defaultQuality === q.id
                      ? 'border-[#00f0ff] bg-[#1a1f2c] text-[#00f0ff] font-bold'
                      : 'border-[#262a34] bg-[#12141a] text-zinc-400 hover:text-white'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Theme & Visual Style */}
      <div className="space-y-4">
        <h3 className="font-heading text-sm font-extrabold uppercase flex items-center gap-2 text-[var(--accent-purple)]">
          <Palette className="w-4 h-4" />
          <span>Neo-Brutalist Theme & Color Mode</span>
        </h3>

        <div className="neo-panel p-5 space-y-4">
          <div>
            <label className="text-xs font-mono font-bold block mb-1">
              COLOR MODE
            </label>
            <p className="text-[11px] opacity-70 mb-3">
              Switch between Light Mode, Dark Mode, or auto-detect system preference.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: 'system', name: 'System Preference', desc: 'Auto-syncs with OS' },
                { id: 'dark', name: 'Dark Mode', desc: 'oklch(0.22 0.03 5)' },
                { id: 'light', name: 'Light Mode', desc: 'oklch(0.9163 0.0361 7.16)' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    updateSettings({ theme: m.id as any });
                    toast.success(`Theme mode set to ${m.name}`);
                  }}
                  className={`p-3 border-[var(--border-width)] rounded-[var(--radius-sm)] text-left transition-all flex flex-col justify-between ${
                    settings.theme === m.id
                      ? 'border-[var(--border)] bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[var(--shadow-x)_var(--shadow-y)_0px_var(--border)] font-bold'
                      : 'border-[var(--border)] bg-[var(--muted)] opacity-80 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold font-heading">{m.name}</span>
                    {settings.theme === m.id && (
                      <Check className="w-3.5 h-3.5" />
                    )}
                  </div>
                  <span className="text-[10px] font-mono opacity-80">{m.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t-[var(--border-width)] border-[var(--border)]">
            <label className="text-xs font-mono font-bold block mb-1.5">
              NEO-BRUTALIST ACCENT PALETTE (OKLCH TOKENS)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {[
                { name: 'Cyan', color: 'var(--accent-cyan)', hex: 'oklch(0.88 0.09 200)' },
                { name: 'Green', color: 'var(--accent-green)', hex: 'oklch(0.88 0.13 145)' },
                { name: 'Yellow', color: 'var(--accent-yellow)', hex: 'oklch(0.8882 0.15 95)' },
                { name: 'Purple', color: 'var(--accent-purple)', hex: 'oklch(0.82 0.1 300)' },
                { name: 'Blue', color: 'var(--accent-blue)', hex: 'oklch(0.84 0.083 250)' },
                { name: 'Orange', color: 'var(--accent-orange)', hex: 'oklch(0.88 0.085 65)' },
                { name: 'Red', color: 'var(--accent-red)', hex: 'oklch(0.7327 0.2428 18)' },
              ].map((swatch) => (
                <div
                  key={swatch.name}
                  className="p-2 border-[var(--border-width)] border-[var(--border)] rounded-[var(--radius-sm)] shadow-[1px_1px_0px_var(--border)] bg-[var(--muted)] text-center"
                >
                  <div
                    className="w-full h-6 border border-[var(--border)] rounded-[var(--radius-sm)] mb-1"
                    style={{ backgroundColor: swatch.color }}
                  />
                  <div className="text-[10px] font-bold font-mono">{swatch.name}</div>
                  <div className="text-[8px] font-mono opacity-60 truncate">{swatch.hex}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Library Backup & Persistence */}
      <div className="space-y-4">
        <h3 className="font-mono text-sm font-bold text-[#ffb703] uppercase flex items-center gap-2">
          <HardDrive className="w-4 h-4" />
          <span>Library Storage & Backup</span>
        </h3>

        <div className="cyber-panel p-5 space-y-4">
          <p className="text-xs text-zinc-400">
            Your favorites, custom playlists, offline downloads, and audio FX preferences are
            persisted locally using Zustand and LocalStorage / IndexedDB.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleExport}
              className="cyber-button px-4 py-2 text-xs font-mono text-zinc-200 hover:text-[#00f0ff] flex items-center gap-2"
            >
              <DownloadCloud className="w-4 h-4" />
              <span>EXPORT BACKUP (JSON)</span>
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="cyber-button px-4 py-2 text-xs font-mono text-zinc-200 hover:text-[#9d4edd] flex items-center gap-2"
            >
              <UploadCloud className="w-4 h-4" />
              <span>IMPORT BACKUP (JSON)</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              onClick={() => {
                if (confirm('Clear recently played history?')) {
                  clearHistory();
                  toast.info('Playback history cleared');
                }
              }}
              className="cyber-button px-4 py-2 text-xs font-mono text-zinc-400 hover:text-red-400 flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" />
              <span>CLEAR HISTORY</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4. Deployment Info (Vercel) */}
      <div className="cyber-panel p-5 space-y-2 border-l-4 border-l-[#00ff88]">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#00ff88]" />
          <h4 className="font-mono text-xs font-bold text-white uppercase">
            VERCEL DEPLOYMENT & CUSTOM DOMAIN READY
          </h4>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed font-mono">
          Configured with <code className="text-[#00f0ff]">vercel.json</code> routing, edge API
          proxies for YouTube, SoundCloud, and Deezer, plus full custom domain support.
        </p>
      </div>
    </div>
  );
};
