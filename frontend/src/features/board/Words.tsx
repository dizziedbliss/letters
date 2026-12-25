import React, { useLayoutEffect, useRef } from 'react';
import type { BoxDoc } from './items';
import { LINE, textHeight } from './measure';
import type { Board } from './store';
import type { Ui } from './ui';

interface WordsProps {
  id: string;
  doc: BoxDoc;
  /** For a table: which cell these words are in. */
  cell?: readonly [number, number];
  kind: string;
  size: number;
  editing: boolean;
  board: Board;
  ui: Ui;
  placeholder: string;
  className?: string;
}

const wordsOf = (doc: BoxDoc, cell?: readonly [number, number]) => (cell ? doc.cells?.[cell[0]]?.[cell[1]] : doc.text) ?? '';
const withWords = (doc: BoxDoc, text: string, cell?: readonly [number, number]): BoxDoc =>
  cell ? { ...doc, cells: doc.cells?.map((row, r) => (r === cell[0] ? row.map((was, c) => (c === cell[1] ? text : was)) : row)) } : { ...doc, text };

/** The words on something: plain text, or a box to type in while it's being edited. */
export const Words: React.FC<WordsProps> = ({ id, doc, cell, kind, size, editing, board, ui, placeholder, className = '' }) => {
  const style = { fontSize: size, lineHeight: LINE };
  const shared = `font-hand whitespace-pre-wrap wrap-anywhere ${className}`;
  if (!editing) {
    return (
      <div className={shared} style={style}>
        {wordsOf(doc, cell)}
      </div>
    );
  }
  return <Typing id={id} doc={doc} cell={cell} kind={kind} board={board} ui={ui} placeholder={placeholder} className={shared} style={style} />;
};

type TypingProps = Omit<WordsProps, 'size' | 'editing'> & { style: React.CSSProperties };

const Typing: React.FC<TypingProps> = ({ id, doc, cell, kind, board, ui, placeholder, className, style }) => {
  const box = useRef<HTMLTextAreaElement>(null);
  const hopping = useRef(false); // moving on to the next cell, not done
  const before = useRef(board.item(id) ?? null);

  useLayoutEffect(() => {
    const el = box.current!;
    el.focus({ preventScroll: true });
    if (kind === 'section') el.select();
    else el.setSelectionRange(el.value.length, el.value.length);
  }, [kind]);

  const type = (text: string) => {
    const item = board.item(id);
    if (!item) return;
    const next = withWords(item.doc as BoxDoc, text, cell);
    if (kind === 'text') next.h = textHeight(text, next.w, next.size!);
    board.nudge([{ id, item: { ...item, doc: next } }]);
  };

  const finish = () => {
    if (!hopping.current) ui.set({ editing: null });
    const start = before.current;
    const text = (board.item(id)?.doc as BoxDoc | undefined)?.text?.trim();
    if (kind === 'text' && !text) {
      // text with no words is nothing: take back the one just added, or remove the one just emptied
      if (start && !(start.doc as BoxDoc).text) board.undo();
      else board.remove([id]);
      ui.select([]);
      return;
    }
    if (start) board.record([{ id, item: start }]);
  };

  return (
    <textarea
      ref={box}
      value={wordsOf(doc, cell)}
      rows={1}
      maxLength={5000}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => type(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        e.stopPropagation(); // letters are words here, not shortcuts
        if (cell && (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey))) {
          e.preventDefault();
          const cols = doc.cells![0].length;
          const count = cols * doc.cells!.length;
          const step = e.key === 'Enter' ? cols : e.shiftKey ? -1 : 1;
          const next = cell[0] * cols + cell[1] + step;
          if (next < 0 || next >= count) return e.currentTarget.blur();
          hopping.current = true;
          e.currentTarget.blur(); // saves this one as its own step
          return ui.set({ cell: [Math.floor(next / cols), next % cols] });
        }
        if (e.key === 'Escape' || (e.key === 'Enter' && kind === 'section')) e.currentTarget.blur();
      }}
      className={`block resize-none bg-transparent outline-none p-0 w-full overflow-hidden field-sizing-content select-text touch-auto cursor-text pointer-events-auto placeholder:text-current placeholder:opacity-35 ${className}`}
      style={style}
    />
  );
};
