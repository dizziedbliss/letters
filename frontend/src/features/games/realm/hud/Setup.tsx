import { useState } from 'react';
import type { HouseRules } from '../engine/types/game.interfaces';
import { CHOICES, PRESETS, lastRules, rememberRules } from '../presets';
import { Sheet } from './Sheet';

const same = (a: HouseRules, b: HouseRules) => CHOICES.every(({ key }) => a[key] === b[key]);

const pick = (on: boolean) =>
  `min-h-[44px] px-3 font-outfit text-[14px] tabular-nums border-b-2 transition-colors active:scale-95 ${on ? 'border-[var(--realm-lilac)] text-[var(--realm-lilac)]' : 'border-transparent opacity-60'}`;

/** Before a tale begins: how much gold, and what things cost. */
export function SetupSheet({ replacing, onBegin, onClose }: {
  /** A tale is already on the table and this would end it. */
  replacing: boolean;
  onBegin: (rules: HouseRules) => Promise<void>;
  onClose: () => void;
}) {
  const [rules, setRules] = useState(lastRules);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const begin = () => {
    setBusy(true);
    setFailed(false);
    rememberRules(rules);
    onBegin(rules)
      .then(onClose)
      .catch(() => {
        setFailed(true);
        setBusy(false);
      });
  };

  return (
    <Sheet
      over="House rules"
      title="Set the stakes"
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2">
          {replacing && <p className="realm-label text-[8px] text-center text-[var(--realm-pink)]">This ends the tale in progress, for both of you</p>}
          {failed && <p className="realm-label text-[8px] text-center text-[var(--realm-pink)]">Couldn’t start. Try again.</p>}
          <button className="realm-cta" disabled={busy} onClick={begin}>{busy ? 'Lighting candles…' : 'Begin the tale →'}</button>
        </div>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        {PRESETS.map((p) => (
          <button key={p.name} aria-pressed={same(rules, p.rules)} onClick={() => setRules(p.rules)} className={`${pick(same(rules, p.rules))} py-2`}>
            <span className="realm-display block text-[26px]">{p.name}</span>
            <span className="realm-label block text-[7px] tracking-[0.18em] mt-1 leading-relaxed">{p.note}</span>
          </button>
        ))}
      </div>
      {CHOICES.map(({ key, label, values }) => (
        <fieldset key={key} className="mt-4">
          <legend className="realm-label text-[8px] opacity-60">{label}</legend>
          <div className="flex flex-wrap gap-1 mt-1">
            {values.map((v) => (
              <button key={v} aria-pressed={rules[key] === v} onClick={() => setRules({ ...rules, [key]: v })} className={pick(rules[key] === v)}>
                {v} gp
              </button>
            ))}
          </div>
        </fieldset>
      ))}
    </Sheet>
  );
}
