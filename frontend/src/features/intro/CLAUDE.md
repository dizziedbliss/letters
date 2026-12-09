# intro

The intro page ("Hello, ___") each person builds for the other: built at `/write/intro`, read at
`/letters`.

## Rules

- **Saved pages are versioned JSON** (`doc.ts`). `parseDoc()` turns any older version into the
  current one on load; a new shape means a new version number and a branch in `parseDoc()`, never a
  change that breaks published pages.
- The page is laid out at a fixed design width (`DESIGN_WIDTH`) and scaled to the screen, so the
  builder and the reader see the same thing, sticker positions included. Positions are design px.
- The letters button can be restyled and moved but never deleted: `ensureLettersButton()` puts it
  back.
- The body has its own BlockNote schema (`introSchema.tsx`), built from the letters' style specs
  (`letterStyleSpecs`) plus the letters button: a change to those specs shows up here too.
