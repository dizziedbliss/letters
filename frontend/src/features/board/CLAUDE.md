# board

The Scrapbook door (`/board`): one endless whiteboard for the two of them, laid out like FigJam
(white, grey dots, a floating bar of drawn tools). Migration `0019`.

## How it fits together

- `view.ts`: the camera, outside React. Panning and zooming set one CSS transform on the world
  `<div>`; nothing re-renders. Never put the camera in React state.
- `store.ts`: every item, and saving it. One row per item, last write wins. Unsaved changes sit in
  `pending` and in a per-person outbox in `localStorage`. Loads and saves never overlap.
- `input.ts`: fingers, stylus, mouse and wheel, as one small state machine with no React.
- `stroke.ts`: the saved shape of a stroke, its outline (`perfect-freehand`), box and eraser hits.
- `Surface.tsx`: puts items near the screen on the page, bottom to top, as DOM (so GIFs will play and
  can sit between strokes). The stroke being drawn is on a canvas on top until it's finished.

## Rules

- **Saved docs live forever**, so new code must still draw old ones. Add fields, don't rename them.
- A new kind of item is a new `kind` string and a view in `Surface.tsx`; the table takes any `kind`.
- Sizes and positions are world units; only the camera knows about pixels.
- Our own drawings for the tools (`art.tsx`), not Figma's artwork.

## Not built yet, in order

1. Select, move, resize and rotate, undo, text, sticky notes, shapes, washi tape, photos, GIFs and
   stickers. Each takes its place in the toolbar when it works; no dead buttons.
2. Live: cursors, strokes as they're drawn, a dot on the home door, and a notification when one of
   them draws while the other isn't there (at most one an hour). Until then the other person's
   changes arrive when the page opens or gets focus.
