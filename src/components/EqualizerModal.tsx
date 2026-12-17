import React from 'react';
import { X, Sliders, RotateCcw } from 'lucide-react';
import { usePlayerStore, EQ_PRESETS } from '../store/usePlayerStore';
import { audioEngine } from '../services/audioEngine';

export const EqualizerModal: React.FC = () => {
  const isEqualizerOpen = usePlayerStore((s) => s.isEqualizerOpen);
  const toggleEqualizerOpen = usePlayerStore((s) => s.toggleEqualizerOpen);
  const eqBands = usePlayerStore((s) => s.eqBands);
  const eqPreset = usePlayerStore((s) => s.eqPreset);
  const setEqBand = usePlayerStore((s) => s.setEqBand);
  const setEqPreset = usePlayerStore((s) => s.setEqPreset);

  if (!isEqualizerOpen) return null;

  const bandLabels = ['60 Hz', '230 Hz', '910 Hz', '3.6 kHz', '14 kHz'];
  const bandRoles = ['Sub-Bass', 'Bass', 'Midrange', 'Upper Mid', 'Treble'];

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
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-label="Equalizer"
    >
      <div className="bg-[#12141a] border border-[#2b303d] w-full max-w-xl p-6 shadow-[0_0_30px_rgba(0,0,0,0.9)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#20242e] pb-3 mb-6">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-[#00f0ff]" />
            <h3 className="font-mono text-base font-bold text-white uppercase tracking-wider">
              HARDWARE 5-BAND EQUALIZER
            </h3>
          </div>
          <button
            onClick={toggleEqualizerOpen}
            className="p-1 hover:text-[#00f0ff] text-zinc-400"
            aria-label="Close Equalizer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Presets Row */}
        <div className="mb-6">
          <label className="text-[10px] font-mono uppercase text-zinc-400 font-bold block mb-2">
            AUDIO PROFILES / PRESETS:
          </label>
          <div className="flex flex-wrap gap-1.5">
            {Object.keys(EQ_PRESETS).map((preset) => (
              <button
                key={preset}
                onClick={() => handlePresetChange(preset)}
                className={`px-3 py-1 text-xs font-mono border transition-all ${
                  eqPreset === preset
                    ? 'bg-[#00f0ff] text-black font-bold border-[#00f0ff] shadow-[0_0_8px_rgba(0,240,255,0.4)]'
                    : 'bg-[#181b22] text-zinc-300 border-[#2b303d] hover:border-zinc-500'
                }`}
              >
                {preset}
              </button>
            ))}
            {eqPreset === 'Custom' && (
              <span className="px-3 py-1 text-xs font-mono bg-[#9d4edd] text-white font-bold border border-[#9d4edd]">
                Custom Profile
              </span>
            )}
          </div>
        </div>

        {/* Sliders Grid */}
        <div className="grid grid-cols-5 gap-3 bg-[#0d0e12] p-5 border border-[#20242e] mb-6">
          {eqBands.map((gain, i) => (
            <div key={i} className="flex flex-col items-center">
              <span className="text-[11px] font-mono text-[#00f0ff] font-bold mb-2">
                {gain > 0 ? `+${gain}` : gain} dB
              </span>

              {/* Vertical Slider Wrapper */}
              <div className="h-44 flex items-center justify-center my-1 relative">
                <input
                  type="range"
                  min="-12"
                  max="12"
                  step="1"
                  value={gain}
                  onChange={(e) =>
                    handleBandChange(i as 0 | 1 | 2 | 3 | 4, parseInt(e.target.value, 10))
                  }
                  className="accent-[#00f0ff] h-36 -rotate-90 cursor-pointer"
                  style={{ width: '130px' }}
                  aria-label={`${bandLabels[i]} gain slider`}
                />
              </div>

              <span className="text-xs font-mono font-bold text-white mt-2">
                {bandLabels[i]}
              </span>
              <span className="text-[9px] font-mono text-zinc-500">{bandRoles[i]}</span>
            </div>
          ))}
        </div>

        {/* Footer info & Reset */}
        <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 bg-[#00ff88]"></span>
            <span>BIQUAD FILTER ENGINE: ACTIVE</span>
          </div>

          <button
            onClick={() => handlePresetChange('Flat')}
            className="flex items-center gap-1 hover:text-[#00f0ff] text-zinc-400 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>RESET TO FLAT</span>
          </button>
        </div>
      </div>
    </div>
  );
};
