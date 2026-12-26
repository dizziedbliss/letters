import { useEffect, useState } from 'react';
import { joinRoom, type LiveRoom } from '../../lib/live';
import { currentUserId } from '../../utils/api';
import { GONE_MS, HEARTBEAT_MS, ROOM } from './live';

/** Is the other person on the board right now? Only listens: they aren't told you're looking. */
export function useSomeoneThere(): boolean {
  const [there, setThere] = useState(false);
  useEffect(() => {
    let room: LiveRoom | null = null;
    let stopped = false;
    let lastSeen = 0;
    const look = () => room?.send('look', {});
    currentUserId()
      .then((me) => {
        if (stopped || !me) return;
        const seen = (p: Record<string, unknown>) => {
          if (p.who === me) return; // you, on your other device
          lastSeen = Date.now();
          setThere(true);
        };
        room = joinRoom(ROOM, { here: seen, now: seen, bye: (p) => p.who !== me && setThere(false) }, (status) => {
          if (status === 'live') look();
          else setThere(false);
        });
      })
      .catch(() => {});
    const beat = setInterval(() => {
      if (Date.now() - lastSeen > GONE_MS) setThere(false);
    }, HEARTBEAT_MS);
    return () => {
      stopped = true;
      clearInterval(beat);
      room?.leave();
    };
  }, []);
  return there;
}
