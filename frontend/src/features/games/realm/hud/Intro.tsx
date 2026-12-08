import { useEffect, useState } from 'react';
import { INTRO } from '../lore';

const LINE_MS = 3400;

/** The story before the first throw, one line at a time over the scene. Tap to move on. */
export function Intro({ names, onDone }: { names: [string, string]; onDone: () => void }) {
  const [at, setAt] = useState(0);
  const next = () => (at + 1 < INTRO.length ? setAt(at + 1) : onDone());
  useEffect(() => {
    const id = window.setTimeout(next, LINE_MS);
    return () => window.clearTimeout(id);
  });
  const text = INTRO[at].replace('{a}', names[0]).replace('{b}', names[1]);
  return (
    <div className="realm-backdrop-in pointer-events-auto fixed inset-0 z-40 flex flex-col items-center justify-end px-8 pb-[14%] bg-gradient-to-t from-[#06061a] via-[#06061a]/55 to-transparent text-center" onClick={next}>
      <span className="realm-label opacity-55">The dungeon master</span>
      <p key={at} className="realm-fade-in realm-lift realm-serif italic text-[27px] leading-snug mt-4 max-w-[420px] min-h-[110px]">{text}</p>
      <span className="realm-slashes h-[6px] mt-3 transition-[width] duration-500 text-[var(--realm-lilac)]" style={{ width: `${(at + 1) * 34}px` }} />
      <button className="realm-link mt-6 text-[var(--realm-text)]" onClick={(e) => { e.stopPropagation(); onDone(); }}>Skip</button>
    </div>
  );
}
