import { STICKERS, type Art as ArtData } from './symbols';

/** A symbol as an inline <svg>. Size it with a className; it keeps its square shape. */
export function Art({ art, className, title }: { art: ArtData; className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} strokeLinejoin="round" strokeLinecap="round">
      {art.map((l, k) => (
        <path
          key={k}
          d={l.d}
          fill={l.fill ?? 'none'}
          stroke={l.stroke}
          strokeWidth={l.stroke ? (l.w ?? 2.4) : undefined}
          transform={l.m ? `translate(${l.m[0]} ${l.m[1]}) scale(${l.m[2]})` : undefined}
        />
      ))}
    </svg>
  );
}

/** A reaction sticker by its id (the id is what goes over the wire). Unknown ids draw nothing. */
export function Sticker({ id, className }: { id: string; className?: string }) {
  const art = STICKERS[id];
  return art ? <Art art={art} className={className} /> : null;
}
