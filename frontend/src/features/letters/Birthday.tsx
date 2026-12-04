import React, { useState } from 'react';

const COLORS = ['#ff5fa2', '#ffd166', '#5ee7ff', '#b794f6', '#7ee787'];

// Sunday 6 Dec 2026, device's local time. Add ?bday to the URL to preview.
const isBirthday = () => {
  const d = new Date();
  const today = d.getFullYear() === 2026 && d.getMonth() === 11 && d.getDate() === 6;
  return today || new URLSearchParams(window.location.search).has('bday');
};

const makePieces = () =>
  Array.from({ length: 120 }, (_, i) => ({
    left: `${Math.random() * 100}%`,
    background: COLORS[i % COLORS.length],
    animation: `bday-fall ${3 + Math.random() * 3}s linear ${Math.random() * 2}s both`,
  }));

export const Birthday: React.FC = () => {
  const [show] = useState(isBirthday);
  const [pieces] = useState(makePieces);
  if (!show) return null;
  return (
    <>
      <style>{'@keyframes bday-fall{from{transform:translateY(-5vh) rotate(0)}to{transform:translateY(110vh) rotate(720deg)}}'}</style>
      <div aria-hidden className="fixed inset-0 z-50 pointer-events-none overflow-hidden motion-reduce:hidden">
        {pieces.map((style, i) => (
          <span key={i} className="absolute top-0 w-2 h-3" style={style} />
        ))}
      </div>
      <p className="relative z-10 text-center font-heading text-3xl mb-6 px-4">happy birthday 🎂</p>
    </>
  );
};
