// Putting photos, GIFs and stickers on the board.
import { resolveMedia, uploadMedia } from '../../lib/media';
import type { Board } from './store';
import type { Ui } from './ui';
import type { Point } from './view';

const LONGEST = 340; // world units

async function shapeOf(src: string): Promise<{ w: number; h: number }> {
  const img = new Image();
  img.src = await resolveMedia(src);
  await img.decode();
  return { w: img.naturalWidth || 1, h: img.naturalHeight || 1 };
}

/** `src` is a media reference or a web address. Resolves once it's on the board, middle at `at`. */
export async function addPicture(board: Board, ui: Ui, src: string, at: Point, known?: { w: number; h: number }) {
  const real = known ?? (await shapeOf(src));
  const k = Math.min(LONGEST / Math.max(real.w, real.h), 2); // tiny stickers aren't blown up past twice their size
  const w = Math.round(real.w * k);
  const h = Math.round(real.h * k);
  const item = board.add('image', { x: Math.round(at.x - w / 2), y: Math.round(at.y - h / 2), w, h, src });
  ui.set({ tool: 'select', selected: new Set([item.id]), editing: null, fresh: item.id });
}

/** Pictures dropped or pasted from the device, laid out in a row. */
export async function addFiles(board: Board, ui: Ui, files: File[], at: Point) {
  for (const [i, file] of files.entries()) {
    const src = await uploadMedia(file, 'board');
    await addPicture(board, ui, src, { x: at.x + i * 60, y: at.y + i * 40 });
  }
}
