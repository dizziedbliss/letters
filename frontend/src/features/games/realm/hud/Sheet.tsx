import type { ReactNode } from 'react';

/** The middle of the screen: one card, over a dimmed board. Tapping outside closes it, if it can close. */
export function Overlay({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div className="realm-backdrop-in pointer-events-auto fixed inset-0 z-30 grid place-items-center bg-[#05051a]/65 px-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

/** A sheet from the bottom: a small numbered label, a big title, then whatever it holds. */
export function Sheet({ over, title, onClose, tall, children, footer }: {
  over: string;
  title: string;
  onClose?: () => void;
  tall?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="realm-shade-in pointer-events-auto fixed inset-0 z-40 bg-[#05051a]/55" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
        className={`realm-sheet-in realm-glass absolute inset-x-0 bottom-0 mx-auto max-w-[560px] rounded-t-[28px] flex flex-col text-left max-h-[86%] ${tall ? 'h-[70%]' : ''}`}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-white/20" />
        <div className="flex items-end justify-between gap-3 px-5 pt-3 pb-3 shrink-0">
          <div className="min-w-0">
            <div className="realm-label opacity-55">{over}</div>
            <div className="realm-display text-[34px] mt-1.5">{title}</div>
          </div>
          {onClose && <button onClick={onClose} className="realm-link text-[var(--realm-text)]">Close</button>}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-3">{children}</div>
        <div className="shrink-0 px-5 pt-2 pb-[max(16px,env(safe-area-inset-bottom))]">{footer}</div>
      </div>
    </div>
  );
}
