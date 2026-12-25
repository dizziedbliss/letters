import React from 'react';

// The toolbar's drawings. They stand in the bar and rise when picked, like pens in a cup.

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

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
