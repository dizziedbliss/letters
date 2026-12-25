import type { Pen } from './stroke';

export type Tool = 'hand' | 'eraser' | Pen;

/** What the pens draw with. Each pen remembers its own. */
export interface Ink {
  color: string;
  size: number;
}

export const isPen = (t: Tool): t is Pen => t === 'marker' || t === 'highlighter';

export const COLORS = [
  { name: 'Ink', hex: '#1e1e1e' },
  { name: 'Red', hex: '#f24822' },
  { name: 'Orange', hex: '#ffa629' },
  { name: 'Yellow', hex: '#ffcd29' },
  { name: 'Green', hex: '#14ae5c' },
  { name: 'Cyan', hex: '#00d8ff' },
  { name: 'Purple', hex: '#6100d8' },
  { name: 'Pink', hex: '#ff4fa3' },
] as const;

export const SIZES: Record<Pen, { name: string; size: number }[]> = {
  marker: [
    { name: 'Thin', size: 5 },
    { name: 'Thick', size: 14 },
  ],
  highlighter: [
    { name: 'Thin', size: 18 },
    { name: 'Thick', size: 36 },
  ],
};

export const START_INK: Record<Pen, Ink> = {
  marker: { color: COLORS[0].hex, size: SIZES.marker[0].size },
  highlighter: { color: COLORS[3].hex, size: SIZES.highlighter[0].size },
};
