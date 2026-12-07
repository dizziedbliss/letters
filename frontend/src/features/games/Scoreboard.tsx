import React from 'react';
import type { JigsawStats } from '../../utils/api';

/** Who's done more: pieces this puzzle, all time, and days in a row. */
export const Scoreboard: React.FC<{ stats: JigsawStats; final?: boolean }> = ({ stats, final }) => {
  const people = [...stats.people].sort((a, b) => Number(b.mine) - Number(a.mine));
  if (!people.length) return null;
  const sum = people.reduce((n, p) => n + p.here, 0);
  const top = Math.max(...people.map((p) => p.here));
  const leaders = people.filter((p) => p.here === top);
  const label = (p: JigsawStats['people'][number]) => (p.mine ? 'YOU' : p.name.toUpperCase());
  const run = stats.run && stats.run.count >= 3 ? stats.run : null;

  return (
    <div className="mb-3 font-mono text-[11px] tracking-[0.12em]">
      {sum > 0 && (
        <div aria-hidden="true" className="flex h-1.5 bg-ink/10">
          {people.map((p) => (
            <div
              key={String(p.mine)}
              className={`transition-[width] duration-500 ${p.mine ? 'bg-brand-purple' : 'bg-brand-cyan'}`}
              style={{ width: `${(p.here / sum) * 100}%` }}
            />
          ))}
        </div>
      )}
      <ul className="flex flex-wrap justify-between gap-x-4 gap-y-1 mt-1.5">
        {people.map((p) => (
          <li key={String(p.mine)}>
            <b>
              {label(p)} {p.here}
            </b>
            <span className="text-ink/50">
              {' '}
              · {p.total} EVER{p.days > 0 ? ` · 🔥 ${p.days} DAY${p.days > 1 ? 'S' : ''}` : ''}
            </span>
          </li>
        ))}
      </ul>
      {final && top > 0 && (
        <p className="mt-2">
          {leaders.length > 1 ? 'DEAD EVEN <3' : leaders[0].mine ? 'YOU DID MORE' : `${label(leaders[0])} DID MORE`}
        </p>
      )}
      {!final && run && (
        <p role="status" className="mt-1 text-brand-purple">
          {run.mine ? "YOU'RE" : 'THEY’RE'} ON A ROLL × {run.count}
        </p>
      )}
    </div>
  );
};
