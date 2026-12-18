import React, { useEffect, useRef, useState } from 'react';
import { X, Activity } from 'lucide-react';
import { usePlayerStore } from '../store/usePlayerStore';
import { audioEngine } from '../services/audioEngine';
import { isShellbeatsPlatform } from '../services/platform';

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

      const styles = getComputedStyle(document.documentElement);
      const accent = styles.getPropertyValue('--color-accent').trim() || 'var(--color-accent)';
      const accentDeep =
        styles.getPropertyValue('--color-accent-deep').trim() || 'var(--color-accent-deep)';
      const accentSoft =
        styles.getPropertyValue('--color-accent-soft').trim() || 'var(--color-accent-soft)';
      const paper = styles.getPropertyValue('--color-paper').trim() || 'var(--color-paper)';
      const rule = styles.getPropertyValue('--color-rule').trim() || 'var(--color-rule)';
      const ink = styles.getPropertyValue('--color-ink').trim() || 'var(--color-ink)';

      ctx.globalAlpha = 0.4;
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;

      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = rule;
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
      ctx.globalAlpha = 1;

      if (mode === 'bars') {
        const barWidth = (width / length) * 1.5;
        let x = 0;

        for (let i = 0; i < length; i++) {
          const val = isPlaying ? freqData[i] || 0 : 10;
          const barHeight = (val / 255) * (height * 0.7);

          const grad = ctx.createLinearGradient(0, height, 0, height - barHeight);
          grad.addColorStop(0, accentDeep);
          grad.addColorStop(0.7, accent);
          grad.addColorStop(1, accentSoft);

          ctx.fillStyle = grad;
          ctx.fillRect(x, height - barHeight, barWidth - 2, barHeight);

          ctx.fillStyle = ink;
          ctx.fillRect(x, height - barHeight - 3, barWidth - 2, 2);

          x += barWidth;
        }
      } else if (mode === 'wave') {
        ctx.lineWidth = 3;
        ctx.strokeStyle = accent;

        ctx.beginPath();
        const sliceWidth = width / length;
        let x = 0;

        for (let i = 0; i < length; i++) {
          const v = (isPlaying ? freqData[i] ?? 128 : 128) / 128.0;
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
      } else if (mode === 'mirror') {
        const centerX = width / 2;
        const barWidth = (centerX / length) * 1.2;

        for (let i = 0; i < length; i++) {
          const val = isPlaying ? freqData[i] || 0 : 10;
          const barHeight = (val / 255) * (height * 0.45);

          const grad = ctx.createLinearGradient(0, height / 2 - barHeight, 0, height / 2 + barHeight);
          grad.addColorStop(0, accentSoft);
          grad.addColorStop(0.5, accent);
          grad.addColorStop(1, accentSoft);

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
    <div className="scrim" role="dialog" aria-label="visualizer">
      <div className="sheet h-full max-w-5xl">
        <div className="safe-bottom flex min-h-0 flex-1 flex-col p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b hairline pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <Activity className="h-5 w-5 shrink-0 text-accent" />
              <div className="min-w-0">
                <h2 className="font-display text-lg font-medium text-ink">visualizer</h2>
                <p className="meta">{isShellbeatsPlatform() ? "not available with the shellbeats engine" : "frequency spectrum"}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex flex-wrap gap-1.5">
                <button
                  onClick={() => setMode('bars')}
                  className="pill"
                  data-active={mode === 'bars'}
                >
                  bars
                </button>
                <button
                  onClick={() => setMode('wave')}
                  className="pill"
                  data-active={mode === 'wave'}
                >
                  wave
                </button>
                <button
                  onClick={() => setMode('mirror')}
                  className="pill"
                  data-active={mode === 'mirror'}
                >
                  mirror
                </button>
              </div>

              <button
                onClick={toggleVisualizerOpen}
                className="icon-btn shrink-0"
                aria-label="close visualizer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="panel relative my-4 flex min-h-0 flex-1 items-center justify-center overflow-hidden">
            <canvas ref={canvasRef} className="block h-full w-full" />

            {currentTrack && (
              <div className="panel-raised absolute right-4 bottom-4 left-4 max-w-md p-4 sm:right-auto">
                <span className="chip chip-outline">{currentTrack.source === 'local' ? 'offline' : 'youtube'}</span>
                <h3 className="mt-1.5 truncate font-display text-lg font-medium text-ink">
                  {currentTrack.title}
                </h3>
                <p className="truncate text-sm text-muted">{currentTrack.artist}</p>
                <p className="meta mt-1">
                  {currentTrack.bitrate || 'youtube audio'}
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="meta">status: {isPlaying ? 'playing' : 'paused'}</span>
            <span className="meta hidden sm:inline">{isShellbeatsPlatform() ? "shellbeats + mpv playback" : "audio context running"}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
