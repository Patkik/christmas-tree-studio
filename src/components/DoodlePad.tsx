import { Eraser } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { compressImageToWebP } from '../utils/imageCompression';

const DOODLE_COLORS = [
  '#ffffff',
  '#fbbf24',
  '#fb7185',
  '#34d399',
  '#38bdf8',
  '#c084fc',
] as const;

interface DoodlePadProps {
  onChangeDataUrl: (dataUrl: string | undefined) => void;
}

export function DoodlePad({ onChangeDataUrl }: DoodlePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasInkRef = useRef(false);
  const [brushColor, setBrushColor] = useState<string>(DOODLE_COLORS[0]);

  const paintBackground = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, '#172033');
    grad.addColorStop(1, '#0b1120');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
    hasInkRef.current = false;
  }, []);

  useEffect(() => {
    paintBackground();
  }, [paintBackground]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const commitCanvas = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasInkRef.current) return;
    try {
      const dataUrl = await compressImageToWebP(canvas, 384, 140_000);
      onChangeDataUrl(dataUrl);
    } catch {
      // Ignore compression error silently
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    hasInkRef.current = true;
    const p = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.1, p.y + 0.1);
    ctx.strokeStyle = brushColor;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const p = getCoords(e);
    ctx.strokeStyle = brushColor;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    void commitCanvas();
  };

  const handleClear = () => {
    paintBackground();
    onChangeDataUrl(undefined);
  };

  return (
    <div className="flex flex-col items-center gap-2.5">
      <canvas
        ref={canvasRef}
        width={320}
        height={320}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="aspect-square w-48 cursor-crosshair touch-none rounded-xl border border-white/15 bg-slate-900"
        aria-label="Doodle drawing canvas"
      />
      <div className="flex w-full items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" role="group" aria-label="Brush color">
          {DOODLE_COLORS.map((col) => (
            <button
              key={col}
              type="button"
              onClick={() => setBrushColor(col)}
              className={`studio-btn h-6 w-6 rounded-full border ${
                brushColor === col
                  ? 'scale-110 border-white ring-2 ring-amber-400/70'
                  : 'border-white/25 hover:border-white/60'
              }`}
              style={{ backgroundColor: col }}
              aria-label={`Select color ${col}`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={handleClear}
          className="studio-btn flex h-7 items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-medium text-neutral-300 hover:bg-white/10 hover:text-white"
        >
          <Eraser className="h-3 w-3" aria-hidden="true" />
          Clear
        </button>
      </div>
    </div>
  );
}
