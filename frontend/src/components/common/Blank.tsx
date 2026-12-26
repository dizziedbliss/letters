import React from 'react';

const ground = (path: string) => (/^\/(home|games)?\/?$/.test(path) ? 'bg-paper' : path.startsWith('/board') ? 'bg-white' : 'bg-[#151515]');

/** What shows for a moment before a page is ready: the same ground as that page, so nothing flashes. */
export const Blank: React.FC = () => <div className={`min-h-dvh ${ground(window.location.pathname)}`} />;
