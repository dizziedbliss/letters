// How tall words come out, before they're on the page.
import { PAD } from './itemStyle';

export const LINE = 1.3;
let probe: HTMLDivElement | null = null;
const known = new Map<string, number>();

/** Height of `text` in the board's handwriting, wrapped to `width`. */
export function textHeight(text: string, width: number, size: number): number {
  const key = `${size}|${width}|${text}`;
  let h = known.get(key);
  if (h !== undefined) return h;
  if (!probe) {
    probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = `position:fixed;left:-9999px;top:0;visibility:hidden;white-space:pre-wrap;overflow-wrap:anywhere;line-height:${LINE};font-family:var(--font-hand)`;
    document.body.append(probe);
  }
  probe.style.width = `${width}px`;
  probe.style.fontSize = `${size}px`;
  probe.textContent = text.endsWith('\n') || !text ? `${text}\u200b` : text;
  h = probe.offsetHeight;
  if (known.size > 2000) known.clear();
  known.set(key, h);
  return h;
}

// Measured with a stand-in font before the real one arrived? Forget those.
document.fonts?.addEventListener('loadingdone', () => known.clear());

const FITS = [30, 26, 22, 19, 16, 14, 12, 10];
/** The biggest letters that keep `text` inside a w x h note or shape. */
export function fitSize(text: string, w: number, h: number): number {
  const biggest = Math.max(10, Math.min(w, h) / 4.5);
  for (const size of FITS) {
    if (size <= biggest * 1.05 && textHeight(text, w - PAD * 2, size) <= h - PAD * 2) return size;
  }
  return 10;
}
