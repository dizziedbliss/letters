import type { Art } from './symbols';

/** Draw a symbol onto a canvas, scaled so its 64-unit grid fills `size` px with its corner at (x, y). */
export function drawArt(ctx: CanvasRenderingContext2D, art: Art, x: number, y: number, size: number) {
  const k = size / 64;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const l of art) {
    const path = new Path2D(l.d);
    ctx.save();
    if (l.m) {
      ctx.translate(l.m[0], l.m[1]);
      ctx.scale(l.m[2], l.m[2]);
    }
    if (l.fill && l.fill !== 'none') {
      ctx.fillStyle = l.fill;
      ctx.fill(path);
    }
    if (l.stroke && l.w !== 0) {
      ctx.strokeStyle = l.stroke;
      ctx.lineWidth = l.w ?? 2.4;
      ctx.stroke(path);
    }
    ctx.restore();
  }
  ctx.restore();
}
