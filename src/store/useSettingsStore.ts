import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Newer settings only (accent, sponsorblock, autoplay, mini player),
 * mirroring Unwalled-mobile v1.0. Theme/volume/quality stay in
 * useLibraryStore.settings — nothing is migrated or duplicated here.
 * Defaults match mobile LibraryStore: sponsorblock on, autoplay on,
 * mini player off, ultraviolet accent.
 */

export interface AccentPreset {
  id: string;
  label: string;
  /** Swatch colour, the mobile Theme.kt hex. */
  swatch: string;
}

/** Same 7 presets, same order and hexes, as mobile ui/Theme.kt ACCENTS. */
export const ACCENTS: AccentPreset[] = [
  { id: 'ultraviolet', label: 'ultraviolet', swatch: '#7c3aed' },
  { id: 'teal', label: 'teal', swatch: '#0d9488' },
  { id: 'rose', label: 'rose', swatch: '#e11d48' },
  { id: 'amber', label: 'amber', swatch: '#d97706' },
  { id: 'green', label: 'green', swatch: '#16a34a' },
  { id: 'blue', label: 'blue', swatch: '#2563eb' },
  { id: 'pink', label: 'pink', swatch: '#db2777' },
];

interface SettingsState {
  accentId: string;
  sponsorBlock: boolean;
  autoplayRelated: boolean;
  /** YouTube embed mini player drives playback instead of the daemon. */
  miniPlayerMode: boolean;
  /** Compact always-on-top desktop window (PiP). Session-only. */
  miniWindow: boolean;

  setAccentId: (accentId: string) => void;
  setSponsorBlock: (on: boolean) => void;
  setAutoplayRelated: (on: boolean) => void;
  setMiniPlayerMode: (on: boolean) => void;
  setMiniWindow: (on: boolean) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      accentId: 'ultraviolet',
      sponsorBlock: true,
      autoplayRelated: true,
      miniPlayerMode: false,
      miniWindow: false,

      setAccentId: (accentId) =>
        set({
          accentId: ACCENTS.some((a) => a.id === accentId)
            ? accentId
            : 'ultraviolet',
        }),
      setSponsorBlock: (sponsorBlock) => set({ sponsorBlock }),
      setAutoplayRelated: (autoplayRelated) => set({ autoplayRelated }),
      setMiniPlayerMode: (miniPlayerMode) => set({ miniPlayerMode }),
      setMiniWindow: (miniWindow) => set({ miniWindow }),
    }),
    {
      name: 'unwalled-settings-v2',
      // miniWindow is a live window state, never restored on launch.
      partialize: (state) => ({
        accentId: state.accentId,
        sponsorBlock: state.sponsorBlock,
        autoplayRelated: state.autoplayRelated,
        miniPlayerMode: state.miniPlayerMode,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<SettingsState>;
        return {
          ...current,
          accentId: ACCENTS.some((a) => a.id === saved.accentId)
            ? (saved.accentId as string)
            : current.accentId,
          sponsorBlock:
            typeof saved.sponsorBlock === 'boolean'
              ? saved.sponsorBlock
              : current.sponsorBlock,
          autoplayRelated:
            typeof saved.autoplayRelated === 'boolean'
              ? saved.autoplayRelated
              : current.autoplayRelated,
          miniPlayerMode:
            typeof saved.miniPlayerMode === 'boolean'
              ? saved.miniPlayerMode
              : current.miniPlayerMode,
          miniWindow: false,
        };
      },
    },
  ),
);
