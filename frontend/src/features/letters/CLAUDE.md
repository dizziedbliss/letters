# letters

Writing (`write/`, `LetterEditor.tsx`), reading (`LetterBody.tsx`, `LetterCanvas.tsx`), and the reply
thread under each letter (`thread/`).

## Rules

- **The lock lives in the database.** The reader can't select `letters` or `letter_bodies` at all; a
  body reaches them only through the `open_letter` RPC, which checks the lock and the quota first
  (0005). The lock text in `lock.ts` only explains a refusal; it never decides one.
- **Sent letters are final** (triggers in 0013): their words, title, banner, look, locks and
  notification text can't change. The way to fix one is unsend (only until it's opened), edit, and
  send again. The UI must not offer an edit the database will refuse.
- **`schema.tsx` is shared by the editor and the reader.** Saved letters keep the old block and
  style props, so a change to a spec must still render letters already sent.
- Letter images are stored as `storage:letters/...`; 0006 lets the reader fetch one only once the
  letter using it is opened.
