import type { ShapeName } from './items';
import type { Pen } from './stroke';

export type Tool = 'select' | 'hand' | Pen | 'tape' | 'eraser' | 'note' | 'shape' | 'arrow' | 'text' | 'section' | 'table' | 'stamp';

/** What a drawing tool draws with. Each remembers its own. */
export interface Ink {
  color: string;
  size: number;
}
export type Inked = Pen | 'tape' | 'arrow' | 'text';

export const isPen = (t: Tool): t is Pen => t === 'marker' || t === 'highlighter';
/** The tools that share the pen's place in the bar. */
export const isDrawing = (t: Tool) => isPen(t) || t === 'tape' || t === 'eraser';

interface Swatch {
  name: string;
  hex: string;
}

export const COLORS: Swatch[] = [
  { name: 'Ink', hex: '#1e1e1e' },
  { name: 'Red', hex: '#f24822' },
  { name: 'Orange', hex: '#ffa629' },
  { name: 'Yellow', hex: '#ffcd29' },
  { name: 'Green', hex: '#14ae5c' },
  { name: 'Cyan', hex: '#00d8ff' },
  { name: 'Purple', hex: '#6100d8' },
  { name: 'Pink', hex: '#ff4fa3' },
];

/** For things you write on: notes, shapes and sections. */
export const PAPERS: Swatch[] = [
  { name: 'White', hex: '#ffffff' },
  { name: 'Grey', hex: '#dcdce0' },
  { name: 'Coral', hex: '#ffb3a7' },
  { name: 'Orange', hex: '#ffcb7d' },
  { name: 'Yellow', hex: '#ffe08a' },
  { name: 'Green', hex: '#b5ecc0' },
  { name: 'Blue', hex: '#aadcff' },
  { name: 'Purple', hex: '#dcc0ff' },
];

const thinThick = (thin: number, thick: number) => [
  { name: 'Thin', size: thin },
  { name: 'Thick', size: thick },
];
export const SIZES: Record<Inked, { name: string; size: number }[]> = {
  marker: thinThick(5, 14),
  highlighter: thinThick(18, 36),
  tape: thinThick(22, 40),
  arrow: thinThick(3, 7),
  text: [
    { name: 'Small', size: 18 },
    { name: 'Medium', size: 28 },
    { name: 'Large', size: 48 },
    { name: 'Huge', size: 88 },
  ],
};

export const START_INKS: Record<Inked, Ink> = {
  marker: { color: '#1e1e1e', size: 5 },
  highlighter: { color: '#ffcd29', size: 18 },
  tape: { color: '#ff4fa3', size: 22 },
  arrow: { color: '#1e1e1e', size: 3 },
  text: { color: '#1e1e1e', size: 28 },
};

export const SHAPES: { name: ShapeName; label: string }[] = [
  { name: 'square', label: 'Square' },
  { name: 'circle', label: 'Circle' },
  { name: 'triangle', label: 'Triangle' },
  { name: 'diamond', label: 'Diamond' },
];

export const STAMPS = ['❤️', '😂', '🥺', '😭', '😳', '😡', '💀', '👍', '⭐', '🔥', '🎉', '🐱'];
