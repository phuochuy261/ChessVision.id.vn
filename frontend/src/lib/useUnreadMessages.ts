import { useEffect, useState } from 'react';
import { getSocket, request } from './online';

/** Total unread direct messages for the signed-in user (live). */
export function useUnreadMessages(enabled: boolean) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) { setCount(0); return; }
    const socket = getSocket();
    const load = () => request<{ ok: boolean; unread: Record<string, number> }>('chat:unread')
      .then((res) => { if (res.ok) setCount(Object.values(res.unread).reduce((a, b) => a + b, 0)); })
      .catch(() => undefined);
    void load();
    // Reading a conversation marks it read on the server; re-count shortly after.
    const onChange = () => window.setTimeout(load, 400);
    socket.on('chat:message', onChange);
    socket.on('me', onChange);
    window.addEventListener('focus', onChange);
    const timer = window.setInterval(load, 60_000);
    return () => { socket.off('chat:message', onChange); socket.off('me', onChange); window.removeEventListener('focus', onChange); window.clearInterval(timer); };
  }, [enabled]);
  return count;
}
