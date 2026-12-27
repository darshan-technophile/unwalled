import React from 'react';
import { X, Sliders, RotateCcw } from 'lucide-react';
import { usePlayerStore, EQ_PRESETS } from '../store/usePlayerStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { audioEngine, isEmbedActive } from '../services/audioEngine';

export const EqualizerModal: React.FC = () => {
  const isEqualizerOpen = usePlayerStore((s) => s.isEqualizerOpen);
  const toggleEqualizerOpen = usePlayerStore((s) => s.toggleEqualizerOpen);
  const eqBands = usePlayerStore((s) => s.eqBands);
  const eqPreset = usePlayerStore((s) => s.eqPreset);
  const setEqBand = usePlayerStore((s) => s.setEqBand);
  const setEqPreset = usePlayerStore((s) => s.setEqPreset);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  // Re-render when mini player flips so the grey-out tracks reality.
  useSettingsStore((s) => s.miniPlayerMode);
  const embedActive = isEmbedActive(currentTrack);

  if (!isEqualizerOpen) return null;

  const bandLabels = ['60 hz', '230 hz', '910 hz', '3.6 khz', '14 khz'];
  const bandRoles = ['sub-bass', 'bass', 'midrange', 'upper mid', 'treble'];

  const handleBandChange = (index: 0 | 1 | 2 | 3 | 4, val: number) => {
    setEqBand(index, val);
    const newBands = [...eqBands] as [number, number, number, number, number];
    newBands[index] = val;
    audioEngine.updateEqGains(newBands);
  };

  const handlePresetChange = (presetName: string) => {
    setEqPreset(presetName);
    if (EQ_PRESETS[presetName]) {
      audioEngine.updateEqGains(EQ_PRESETS[presetName]);
    }
  };

  return (
    <div className="scrim" role="dialog" aria-label="equalizer">
      <div className="sheet max-w-xl">
        <div className="safe-bottom overflow-y-auto p-5 sm:p-6">
          {/* header */}
          <div className="mb-5 flex items-center justify-between gap-3 border-b hairline pb-3">
            <div className="flex min-w-0 items-center gap-2">
              <Sliders className="h-5 w-5 shrink-0 text-accent" />
              <h3 className="font-display text-lg font-medium text-ink">equalizer</h3>
            </div>
            <button
              onClick={toggleEqualizerOpen}
              className="icon-btn shrink-0"
              aria-label="close equalizer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {embedActive && (
            <p className="mb-5 rounded-card bg-accent-soft px-3 py-2 text-sm text-ink" role="note">
              the mini player bypasses the audio engine, so the equalizer
              cannot touch this track. turn mini player off to use it.
            </p>
          )}

          {/* presets */}
          <div className={`mb-5 ${embedActive ? 'pointer-events-none opacity-50' : ''}`} aria-disabled={embedActive}>
            <span className="label">presets</span>
            <div className="flex flex-wrap gap-1.5">
              {Object.keys(EQ_PRESETS).map((preset) => (
                <button
                  key={preset}
                  onClick={() => handlePresetChange(preset)}
                  disabled={embedActive}
                  className="pill"
                  data-active={eqPreset === preset}
                >
                  {preset}
                </button>
              ))}
              {eqPreset === 'Custom' && <span className="chip">custom</span>}
            </div>
          </div>

          {/* sliders */}
          <div className={`panel mb-5 grid grid-cols-5 gap-2 overflow-hidden p-4 sm:gap-3 sm:p-5 ${embedActive ? 'pointer-events-none opacity-50' : ''}`} aria-disabled={embedActive}>
            {eqBands.map((gain, i) => (
              <div key={i} className="flex min-w-0 flex-col items-center">
                <span className="mb-2 font-display text-xs font-medium text-accent">
                  {gain > 0 ? `+${gain}` : gain} db
                </span>

                {/* vertical slider */}
                <div className="relative my-1 flex h-44 items-center justify-center">
                  <input
                    type="range"
                    min="-12"
                    max="12"
                    step="1"
                    disabled={embedActive}
                    value={gain}
                    onChange={(e) =>
                      handleBandChange(i as 0 | 1 | 2 | 3 | 4, parseInt(e.target.value, 10))
                    }
                    className="h-36 -rotate-90 cursor-pointer"
                    style={{ width: '130px' }}
                    aria-label={`${bandLabels[i]} gain slider`}
                  />
                </div>

                <span className="mt-2 text-center font-display text-xs font-medium text-ink">
                  {bandLabels[i]}
                </span>
                <span className="text-center text-xs text-muted">{bandRoles[i]}</span>
              </div>
            ))}
          </div>

          {/* footer */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-pill bg-accent"></span>
              <span className="text-xs text-muted">biquad filter engine active</span>
            </div>

            <button onClick={() => handlePresetChange('Flat')} disabled={embedActive} className="btn btn-quiet">
              <RotateCcw className="h-4 w-4" />
              <span>reset to flat</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
