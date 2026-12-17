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
    <div className="min-w-0 max-w-4xl flex-1 space-y-8 overflow-y-auto p-4 pb-6 text-ink sm:p-6 sm:pb-6">
      <div className="hairline border-b pb-4">
        <h2 className="flex items-center gap-2 font-display text-xl font-medium lowercase text-ink sm:text-2xl">
          <Settings className="h-6 w-6 shrink-0 text-accent" />
          settings
        </h2>
        <p className="mt-1 text-sm text-muted">
          audio quality, appearance and library backups.
        </p>
      </div>

      <div className="space-y-3">
        <h3 className="flex items-center gap-2 font-display text-base font-medium lowercase text-ink">
          <Radio className="h-4 w-4 text-accent" />
          audio
        </h3>

        <div className="panel space-y-5 p-4 sm:p-5">
          <div>
            <label className="label">audio stream quality</label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { id: 'high', label: 'high' },
                { id: 'medium', label: 'balanced' },
                { id: 'low', label: 'saver' },
              ].map((q) => (
                <button
                  key={q.id}
                  onClick={() => updateSettings({ defaultQuality: q.id as any })}
                  data-active={settings.defaultQuality === q.id}
                  className="pill min-h-11 w-full justify-between px-4 sm:min-h-10"
                >
                  <span>{q.label}</span>
                  {settings.defaultQuality === q.id && <Check className="h-4 w-4 shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="flex items-center gap-2 font-display text-base font-medium lowercase text-ink">
          <Palette className="h-4 w-4 text-accent" />
          appearance
        </h3>

        <div className="panel space-y-5 p-4 sm:p-5">
          <div>
            <label className="label">colour mode</label>
            <p className="mb-3 text-sm text-muted">
              light, dark, or follow your system.
            </p>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { id: 'system', name: 'system', desc: 'follows your device' },
                { id: 'dark', name: 'dark', desc: 'deep violet for night listening' },
                { id: 'light', name: 'light', desc: 'soft lavender for daytime' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    updateSettings({ theme: m.id as any });
                    toast.success(`Theme mode set to ${m.name}`);
                  }}
                  className={`min-h-11 rounded-card p-3 text-left transition-colors sm:min-h-10 ${
                    settings.theme === m.id
                      ? 'bg-accent text-accent-ink'
                      : 'bg-paper text-ink hover:bg-paper-3'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-medium lowercase">{m.name}</span>
                    {settings.theme === m.id && <Check className="h-4 w-4 shrink-0" />}
                  </span>
                  <span className="mt-1 block text-xs opacity-80">{m.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="hairline border-t pt-5">
            <label className="label">accent</label>
            <div className="flex items-center gap-3">
              <span
                className="h-10 w-10 shrink-0 rounded-pill"
                style={{ backgroundColor: 'var(--color-accent)' }}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-display text-sm font-medium lowercase text-ink">ultraviolet</p>
                <p className="text-xs text-muted">one violet accent across the whole app.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="flex items-center gap-2 font-display text-base font-medium lowercase text-ink">
          <HardDrive className="h-4 w-4 text-accent" />
          library storage &amp; backup
        </h3>

        <div className="panel space-y-4 p-4 sm:p-5">
          <p className="text-sm text-muted">
            favorites, playlists, downloads and preferences are saved on this device.
            export a backup before switching browsers.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button onClick={handleExport} className="btn min-h-11 hover:bg-paper-3 sm:min-h-10">
              <DownloadCloud className="h-4 w-4" />
              export backup (json)
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="btn min-h-11 hover:bg-paper-3 sm:min-h-10"
            >
              <UploadCloud className="h-4 w-4" />
              import backup (json)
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
              className="btn min-h-11 text-error hover:bg-paper-3 hover:text-error sm:min-h-10"
            >
              <Trash2 className="h-4 w-4" />
              clear history
            </button>
          </div>
        </div>
      </div>

      <div className="panel space-y-2 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 shrink-0 text-accent" />
          <h4 className="font-display text-base font-medium lowercase text-ink">about unwalled</h4>
        </div>
        <p className="text-sm leading-relaxed text-muted">
          music without paywalls, streaming from youtube with a working equalizer, synced lyrics and real downloads.
          your library stays on this device.
        </p>
      </div>
    </div>
  );
};
