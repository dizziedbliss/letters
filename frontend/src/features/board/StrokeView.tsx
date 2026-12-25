import React, { memo } from 'react';
import { HIGHLIGHT_OPACITY, strokePath, type StrokeDoc } from './stroke';

/** One saved stroke. `fading` = the eraser has touched it and will remove it when lifted. */
export const StrokeView: React.FC<{ stroke: StrokeDoc; fading: boolean }> = memo(({ stroke: s, fading }) => (
  <svg className="absolute w-px h-px overflow-visible pointer-events-none" style={{ left: s.x, top: s.y }} aria-hidden="true">
    <path d={strokePath(s)} fill={s.color} opacity={(s.pen === 'highlighter' ? HIGHLIGHT_OPACITY : 1) * (fading ? 0.25 : 1)} />
  </svg>
));
