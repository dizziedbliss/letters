import React from 'react';

// The toolbar's drawings. They stand in the bar and rise when picked, like pens in a cup.

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

/** A line icon from one path. */
export const Icon: React.FC<{ d: string }> = ({ d }) => (
  <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]" {...line} aria-hidden="true">
    <path d={d} />
  </svg>
);

export const PointerIcon: React.FC = () => <Icon d="M6 4l12.5 6.8-5.6 1.6-2.6 5.4z" />;
export const TextIcon: React.FC = () => <Icon d="M5.5 7.5V5h13v2.5M12 5v14M9 19h6" />;
export const SectionIcon: React.FC = () => <Icon d="M4 8.5h16V20H4zM4 8.500V4h8v4.5" />;
export const TableIcon: React.FC = () => <Icon d="M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14" />;
export const StampIcon: React.FC = () => <Icon d="M5 19.5h14M6 16v-1.500A1.5 1.5 0 0 1 7.5 13h2.700c.5-2-1.4-3-1.4-5.200a3.2 3.2 0 0 1 6.4 0c0 2.2-1.9 3.2-1.4 5.200h2.700a1.5 1.5 0 0 1 1.5 1.500V16z" />;
export const UndoIcon: React.FC = () => <Icon d="M8.5 5L4.5 9l4 4M5 9h9a5 5 0 0 1 0 10H9.5" />;
export const RedoIcon: React.FC = () => <Icon d="M15.5 5l4 4-4 4M19 9h-9a5 5 0 0 0 0 10h4.5" />;
export const ArrowIcon: React.FC = () => <Icon d="M5 19L18 6M9.5 5.500H18.500V14.5" />;
export const FrontIcon: React.FC = () => <Icon d="M12 19V9M8 12.500L12 8.500l4 4M5 5h14" />;
export const BackIcon: React.FC = () => <Icon d="M12 5v10M8 11.500l4 4 4-4M5 19h14" />;
export const CopyIcon: React.FC = () => <Icon d="M9 9h11v11H9zM15 9V4H4v11h5" />;
export const BinIcon: React.FC = () => <Icon d="M4.5 7h15M9.5 7V4.500h5V7M6.5 7l1 13h9l1-13" />;

export const HandIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" {...line} aria-hidden="true">
    <path d="M7.5 12.5V6.8a1.4 1.4 0 0 1 2.8 0V11M10.3 11V4.9a1.4 1.4 0 0 1 2.8 0V11M13.1 11V5.9a1.4 1.4 0 0 1 2.8 0v5.6M15.9 11.5V8.4a1.4 1.4 0 0 1 2.8 0v6.1c0 3.6-2.3 6-5.8 6-2.6 0-4.2-1-5.6-3.3L4.6 13a1.4 1.4 0 0 1 2.3-1.6l.6 1.1" />
  </svg>
);

export const MarkerArt: React.FC<{ color: string }> = ({ color }) => (
  <svg viewBox="0 0 34 84" className="w-full h-full" aria-hidden="true">
    <path d="M17 2c1.6 0 2.6 1.4 3.2 3.4L23 16H11l2.8-10.600C14.4 3.4 15.4 2 17 2z" fill={color} />
    <path d="M10.5 16h13l3.5 14H7z" fill="#e4e4e7" />
    <path d="M17 16h6.500L27 30H17z" fill="#cfcfd6" />
    <rect x="5" y="30" width="24" height="54" fill="#fafafa" />
    <rect x="19" y="30" width="10" height="54" fill="#e4e4e7" />
    <rect x="5" y="38" width="24" height="7" fill={color} />
  </svg>
);

export const HighlighterArt: React.FC<{ color: string }> = ({ color }) => (
  <svg viewBox="0 0 34 84" className="w-full h-full" aria-hidden="true">
    <path d="M11 12l12-7v13H11z" fill={color} />
    <path d="M9 18h16l3 12H6z" fill="#3a3a40" />
    <rect x="4" y="30" width="26" height="54" fill={color} />
    <rect x="20" y="30" width="10" height="54" fill="#000" opacity="0.12" />
    <rect x="4" y="38" width="26" height="4" fill="#fff" opacity="0.7" />
  </svg>
);

export const EraserArt: React.FC = () => (
  <svg viewBox="0 0 34 84" className="w-full h-full" aria-hidden="true">
    <path d="M5 34V15a9 9 0 0 1 9-9h6a9 9 0 0 1 9 9v19z" fill="#ff9ecb" />
    <path d="M20 6a9 9 0 0 1 9 9v19h-9z" fill="#f77fb8" />
    <rect x="4" y="32" width="26" height="52" rx="1.5" fill="#6100d8" />
    <rect x="20" y="32" width="10" height="52" fill="#000" opacity="0.15" />
    <rect x="4" y="40" width="26" height="4" fill="#00d8ff" />
  </svg>
);

export const TapeArt: React.FC<{ color: string }> = ({ color }) => (
  <svg viewBox="0 0 34 84" className="w-full h-full" aria-hidden="true">
    <path d="M6 8l5-4 4 4 4-4 4 4 5-4v80H6z" fill={color} />
    <path d="M6 24l22-14v10L6 34zM6 46l22-14v10L6 56zM6 68l22-14v10L6 78z" fill="#fff" opacity="0.45" />
  </svg>
);

export const NoteArt: React.FC<{ color: string }> = ({ color }) => (
  <svg viewBox="0 0 64 84" className="w-full h-full" aria-hidden="true">
    <rect x="12" y="8" width="46" height="70" fill="#1e1e1e" opacity="0.1" transform="rotate(7 34 42)" />
    <rect x="10" y="8" width="46" height="70" fill={color} style={{ filter: 'brightness(0.86)' }} transform="rotate(7 34 42)" />
    <rect x="8" y="9" width="46" height="72" fill={color} style={{ filter: 'brightness(0.94)' }} transform="rotate(1 31 42)" />
    <rect x="5" y="12" width="46" height="72" fill={color} transform="rotate(-4 28 46)" />
  </svg>
);

export const ShapesArt: React.FC<{ color: string }> = ({ color }) => (
  <svg viewBox="0 0 52 52" className="w-full h-full" fill={color} stroke="#1e1e1e" strokeOpacity="0.35" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
    <circle cx="13" cy="14" r="10" />
    <path d="M29 4h19v19H29z" />
    <path d="M13 29l11 19H2z" />
    <path d="M30 47c0-9 3-13 14-13M39 29l6 5-5 6" fill="none" stroke="#1e1e1e" strokeOpacity="0.8" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/** A photo with a cat sticker and a star: pictures, GIFs and stickers. */
export const PicturesArt: React.FC = () => (
  <svg viewBox="0 0 64 84" className="w-full h-full" aria-hidden="true">
    <g transform="rotate(-8 24 44)">
      <rect x="4" y="16" width="40" height="48" rx="2" fill="#fff" stroke="#1e1e1e" strokeOpacity="0.2" />
      <rect x="8" y="20" width="32" height="30" fill="#aadcff" />
      <path d="M8 50l11-14 8 9 5-6 8 11z" fill="#14ae5c" />
      <circle cx="32" cy="28" r="4" fill="#ffcd29" />
    </g>
    <g transform="rotate(9 46 52)" stroke="#1e1e1e" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
      <path d="M31 42l3-13 8 6h9l8-6 3 13v11c0 8-7 12-15.5 12S31 61 31 53z" fill="#ffcb7d" />
      <path d="M41 48v3M52 48v3M44 56c1.2 1.5 2.5 1.5 2.5 0 0 1.5 1.3 1.5 2.5 0" fill="none" />
    </g>
  </svg>
);
