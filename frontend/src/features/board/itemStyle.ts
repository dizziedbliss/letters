import type { CSSProperties } from 'react';
import type { ShapeName } from './items';

export const PAD = 14; // around the words in notes and shapes

/** A darker line to go with a paper colour. */
export const edgeOf = (paper: string) => `color-mix(in oklab, ${paper} 62%, #1e1e1e)`;

export function shapePath(shape: ShapeName, w: number, h: number): string {
  const i = 1.5; // half the line, so it stays inside the box
  const [r, b] = [w - i, h - i];
  if (shape === 'circle') {
    const [rx, ry] = [w / 2 - i, h / 2 - i];
    return `M${i} ${h / 2}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0z`;
  }
  if (shape === 'triangle') return `M${w / 2} ${i}L${r} ${b}H${i}z`;
  if (shape === 'diamond') return `M${w / 2} ${i}L${r} ${h / 2}L${w / 2} ${b}L${i} ${h / 2}z`;
  return `M${i} ${i}H${r}V${b}H${i}z`;
}

/** How much of a shape its words can use: a triangle has less room than a square. */
export const wordRoom: Record<ShapeName, CSSProperties & { w: number; h: number }> = {
  square: { w: 1, h: 1, inset: 0 },
  circle: { w: 0.76, h: 0.76, inset: '12%' },
  diamond: { w: 0.6, h: 0.6, inset: '20%' },
  triangle: { w: 0.6, h: 0.55, inset: '42% 20% 3% 20%' },
};

/** Stripes for washi tape. */
export const tapePaint = (color: string, size: number): CSSProperties => ({
  background: `repeating-linear-gradient(-45deg, ${color} 0 ${size * 0.28}px, color-mix(in oklab, ${color} 62%, white) ${size * 0.28}px ${size * 0.56}px)`,
  opacity: 0.86,
});
