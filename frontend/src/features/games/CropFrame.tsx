import React, { useRef } from 'react';
import { cropRect, type Crop } from './jigsaw';

interface CropFrameProps {
  photo: { url: string; w: number; h: number };
  /** Frame shape: width / height. */
  aspect: number;
  cols: number;
  rows: number;
  crop: Crop | null;
  onChange: (c: Crop) => void;
}

/** Shows the part of the photo that will become the puzzle. Drag to move it, slider to zoom. */
export const CropFrame: React.FC<CropFrameProps> = ({ photo, aspect, cols, rows, crop, onChange }) => {
  const { w, h, url } = photo;
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const { sx, sy, sw, sh } = cropRect(w, h, aspect, crop);
  const z = crop?.z ?? 1;

  const set = (next: Partial<Crop>) => {
    const r = cropRect(w, h, aspect, crop);
    onChange({ z, cx: r.sx + r.sw / 2, cy: r.sy + r.sh / 2, ...next });
  };

  const down = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !box.current) return;
    const rect = box.current.getBoundingClientRect();
    // dragging the photo right means the frame looks further left
    set({
      cx: sx + sw / 2 - ((e.clientX - d.x) / rect.width) * sw,
      cy: sy + sh / 2 - ((e.clientY - d.y) / rect.height) * sh,
    });
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const up = () => {
    drag.current = null;
  };

  return (
    <div>
      <div
        ref={box}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className="relative mx-auto overflow-hidden bg-white border-l-4 border-brand-purple shadow-[4px_4px_0_rgba(17,17,20,0.12)] cursor-grab active:cursor-grabbing select-none"
        style={{ aspectRatio: String(aspect), maxHeight: '55vh', maxWidth: '100%', touchAction: 'none' }}
      >
        <img
          src={url}
          alt="Your photo: drag to choose which part to use"
          draggable={false}
          className="absolute max-w-none pointer-events-none"
          style={{
            width: `${(w / sw) * 100}%`,
            height: `${(h / sh) * 100}%`,
            left: `${(-sx / sw) * 100}%`,
            top: `${(-sy / sh) * 100}%`,
          }}
        />
        {/* the cut lines, so you can see the pieces' size */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.35) 1px, transparent 1px)',
            backgroundSize: `${100 / cols}% ${100 / rows}%`,
          }}
        />
      </div>
      <label className="flex items-center gap-3 mt-3 font-mono text-[11px] tracking-[0.15em] text-ink/70">
        ZOOM
        <input
          type="range"
          min={1}
          max={3}
          step={0.01}
          value={z}
          onChange={(e) => set({ z: Number(e.target.value) })}
          className="flex-1 accent-brand-purple"
        />
      </label>
      <p className="font-mono text-[11px] tracking-[0.15em] text-ink/50 mt-1">DRAG THE PHOTO TO MOVE IT</p>
    </div>
  );
};
