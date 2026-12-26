# board

The Scrapbook door (`/board`): one endless whiteboard for the two of them, laid out like FigJam
(white, grey dots, a floating bar of drawn tools). Migration `0019`.

## How it fits together

- `view.ts`: the camera, outside React. Panning and zooming set one CSS transform on the world
  `<div>`; nothing re-renders. Never put the camera in React state.
- `store.ts`: every item, and saving it. One row per item, last write wins. Unsaved changes sit in
  `pending` and in a per-person outbox in `localStorage`. Loads and saves never overlap. Undo is
  here too: your own steps on this visit only.
- `ui.ts`: the tool in hand, the selection, and things mid-drag. Never saved.
- `input.ts`: fingers, stylus, mouse and wheel, as one small state machine with no React. Decides
  whether a press moves the board or belongs to the tool; `gestures.ts` is what each tool then does.
- `items.ts`: what each kind saves, its box, hits, resizing and turning. `stroke.ts` is the same for
  strokes, plus the outline (`perfect-freehand`).
- `ItemView.tsx` draws each kind, `Words.tsx` is typing on them, `Selection.tsx` the purple frame.
- `live.ts`: the other person, over the private "board" channel: who's there, cursors, strokes and
  drags in progress (sent at most every 50 ms, only while someone's there), and every change the
  moment it's made. It also decides when to buzz the other phone. `Friend.tsx` draws them,
  `useSomeoneThere.ts` is the listen-only version for Home.
- `Toolbar.tsx` is the bar, `Tray.tsx` the options above it for the tool or the selection.
- `Surface.tsx`: puts items near the screen on the page, bottom to top, as DOM (so GIFs will play and
  can sit between strokes). The stroke being drawn is on a canvas on top until it's finished.

## Rules

- **Saved docs live forever**, so new code must still draw old ones. Add fields, don't rename them.
- A new kind of item is a new `kind` string and a view in `ItemView.tsx`, listed in
  `items.ts`; the database takes any `kind`, and older pages keep kinds they don't know.
- Sizes and positions are world units; only the camera knows about pixels.
- **The database decides, live messages only hurry it along.** A change is sent as it's made and saved
  after; then `saved` makes the other phone fetch, so a lost message never leaves the two different.
- Every live message carries `who`. Your own second device gets changes, but never counts as company.
- One thing you do is one undo step: `commit` for a finished change, or `nudge` while it's going on
  and `record` at the end (typing).
- On a phone, dragging something moves the board unless it was tapped first.
- Our own drawings for the tools (`art.tsx`), not Figma's artwork.
