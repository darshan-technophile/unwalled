import React, { useEffect, useRef, useState } from 'react';
import { X, Sparkles, Activity, Layers } from 'lucide-react';
import { usePlayerStore } from '../store/usePlayerStore';
import { audioEngine } from '../services/audioEngine';

export const Visualizer: React.FC = () => {
  const isVisualizerOpen = usePlayerStore((s) => s.isVisualizerOpen);
  const toggleVisualizerOpen = usePlayerStore((s) => s.toggleVisualizerOpen);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const [mode, setMode] = useState<'bars' | 'wave' | 'mirror'>('bars');
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!isVisualizerOpen) return;

    let animFrame: number;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const render = () => {
      animFrame = requestAnimationFrame(render);

      const width = (canvas.width = canvas.parentElement?.clientWidth || 800);
      const height = (canvas.height = canvas.parentElement?.clientHeight || 500);

      const freqData = audioEngine.getVisualizerData();
      const length = freqData.length;

      ctx.fillStyle = 'rgba(11, 12, 16, 0.4)';
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(32, 36, 46, 0.4)';
      ctx.lineWidth = 1;
      const gridSize = 40;
      for (let x = 0; x < width; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      if (mode === 'bars') {
        const barWidth = (width / length) * 1.5;
        let x = 0;

        for (let i = 0; i < length; i++) {
          const val = isPlaying ? freqData[i] || (Math.sin(Date.now() / 200 + i) * 30 + 50) : 10;
          const barHeight = (val / 255) * (height * 0.7);

          const grad = ctx.createLinearGradient(0, height, 0, height - barHeight);
          grad.addColorStop(0, '#00f0ff');
          grad.addColorStop(0.7, '#9d4edd');
          grad.addColorStop(1, '#ff2a85');

          ctx.fillStyle = grad;
          ctx.fillRect(x, height - barHeight, barWidth - 2, barHeight);

          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x, height - barHeight - 3, barWidth - 2, 2);

          x += barWidth;
        }
      } else if (mode === 'wave') {
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#00f0ff';
        ctx.shadowBlur = 12;
        ctx.shadowColor = '#00f0ff';

        ctx.beginPath();
        const sliceWidth = width / length;
        let x = 0;

        for (let i = 0; i < length; i++) {
          const v = (isPlaying ? freqData[i] || 128 : 128) / 128.0;
          const y = (v * height) / 2;

          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
          x += sliceWidth;
        }

        ctx.lineTo(width, height / 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else if (mode === 'mirror') {
        const centerX = width / 2;
        const barWidth = (centerX / length) * 1.2;

        for (let i = 0; i < length; i++) {
          const val = isPlaying ? freqData[i] || 40 : 10;
          const barHeight = (val / 255) * (height * 0.45);

          const grad = ctx.createLinearGradient(0, height / 2 - barHeight, 0, height / 2 + barHeight);
          grad.addColorStop(0, '#ff2a85');
          grad.addColorStop(0.5, '#00f0ff');
          grad.addColorStop(1, '#ff2a85');

          ctx.fillStyle = grad;

          ctx.fillRect(centerX + i * barWidth, height / 2 - barHeight / 2, barWidth - 1, barHeight);
          ctx.fillRect(centerX - (i + 1) * barWidth, height / 2 - barHeight / 2, barWidth - 1, barHeight);
        }
      }
    };

    render();

    return () => {
      cancelAnimationFrame(animFrame);
    };
  }, [isVisualizerOpen, mode, isPlaying]);

  if (!isVisualizerOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0b0c10]/95 backdrop-blur-md flex flex-col p-6 animate-in fade-in duration-200"
      role="dialog"
      aria-label="Visualizer"
    >
      <div className="flex items-center justify-between border-b border-[#20242e] pb-4">
        <div className="flex items-center gap-3">
          <Activity className="w-5 h-5 text-[#00f0ff]" />
          <div>
            <h2 className="font-mono text-base font-bold text-white tracking-wider">
              VISUALIZER
            </h2>
            <p className="text-[10px] font-mono text-zinc-500">
              FREQUENCY SPECTRUM
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex bg-[#12141a] p-1 border border-[#262a34]">
            <button
              onClick={() => setMode('bars')}
              className={`px-3 py-1 text-xs font-mono uppercase transition-all ${
                mode === 'bars' ? 'bg-[#00f0ff] text-black font-bold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Spectrum Bars
            </button>
            <button
              onClick={() => setMode('wave')}
              className={`px-3 py-1 text-xs font-mono uppercase transition-all ${
                mode === 'wave' ? 'bg-[#00f0ff] text-black font-bold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Oscilloscope
            </button>
            <button
              onClick={() => setMode('mirror')}
              className={`px-3 py-1 text-xs font-mono uppercase transition-all ${
                mode === 'mirror' ? 'bg-[#00f0ff] text-black font-bold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Mirror
            </button>
          </div>

          <button
            onClick={toggleVisualizerOpen}
            className="cyber-button p-2 text-zinc-400 hover:text-white"
            aria-label="Close Visualizer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 relative my-4 border border-[#20242e] bg-[#090a0d] overflow-hidden flex items-center justify-center">
        <canvas ref={canvasRef} className="w-full h-full block" />

        {currentTrack && (
          <div className="absolute bottom-6 left-6 bg-[#0e1014]/90 border border-[#00f0ff] p-4 max-w-md shadow-[0_0_20px_rgba(0,240,255,0.2)]">
            <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 bg-[#00f0ff] text-black font-bold">
              NOW PLAYING [{currentTrack.source.toUpperCase()}]
            </span>
            <h3 className="text-lg font-bold text-white mt-1 truncate">{currentTrack.title}</h3>
            <p className="text-xs text-[#00f0ff] truncate">{currentTrack.artist}</p>
            <p className="text-[10px] font-mono text-zinc-400 mt-1">
              ALBUM: {currentTrack.album || 'Single'} | BITRATE: {currentTrack.bitrate || '320kbps'}
            </p>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-xs font-mono text-zinc-500">
        <div>STATUS: {isPlaying ? 'STREAMING ACTIVE' : 'PAUSED'}</div>
        <div>AUDIO CONTEXT: RUNNING</div>
      </div>
    </div>
  );
};
