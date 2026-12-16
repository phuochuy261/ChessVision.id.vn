import { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { getSocket, request } from '../../lib/online';

export interface ChatMessage { id: string; from: string; to: string; body: string; createdAt: string; read: boolean }
interface Peer { id: string; name: string; online: boolean }

const time = (iso: string) => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

/** One-to-one chat with a friend, live over Socket.IO. */
export default function ChatPanel({ me, peer, onClose }: { me: string; peer: Peer; onClose: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [more, setMore] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);
  const stickBottom = useRef(true);

  useEffect(() => {
    let alive = true;
    setMessages([]);
    setLoading(true);
    setError('');
    stickBottom.current = true;
    request<{ ok: boolean; error?: string; messages: ChatMessage[]; more: boolean }>('chat:history', { userId: peer.id })
      .then((res) => {
        if (!alive) return;
        if (res.ok) { setMessages(res.messages); setMore(res.more); } else setError(res.error || 'Không tải được tin nhắn');
      })
      .catch(() => { if (alive) setError('Không tải được tin nhắn'); })
      .finally(() => { if (alive) setLoading(false); });
    const socket = getSocket();
    const onMessage = (m: ChatMessage) => {
      const mine = m.from === me && m.to === peer.id;
      const theirs = m.from === peer.id && m.to === me;
      if (!mine && !theirs) return;
      setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
      if (theirs) void request('chat:read', { userId: peer.id }).catch(() => undefined);
    };
    const onRead = ({ by }: { by: string }) => {
      if (by === peer.id) setMessages((list) => list.map((m) => (m.from === me ? { ...m, read: true } : m)));
    };
    socket.on('chat:message', onMessage);
    socket.on('chat:read', onRead);
    return () => { alive = false; socket.off('chat:message', onMessage); socket.off('chat:read', onRead); };
  }, [me, peer.id]);

  useEffect(() => {
    const el = listRef.current;
    if (el && stickBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const loadOlder = async () => {
    const first = messages[0];
    if (!first) return;
    const el = listRef.current;
    const before = el?.scrollHeight ?? 0;
    const res = await request<{ ok: boolean; messages: ChatMessage[]; more: boolean }>('chat:history', { userId: peer.id, before: first.createdAt }).catch(() => null);
    if (!res?.ok) return;
    stickBottom.current = false;
    setMessages((list) => [...res.messages, ...list]);
    setMore(res.more);
    requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - before; });
  };

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    stickBottom.current = true;
    const res = await request<{ ok: boolean; error?: string; message?: ChatMessage }>('chat:send', { userId: peer.id, body })
      .catch((err) => ({ ok: false, error: (err as Error).message, message: undefined }));
    if (!res.ok) { setError(res.error || 'Không gửi được'); setText(body); return; }
    setError('');
    const sent = res.message;
    if (sent) setMessages((list) => (list.some((x) => x.id === sent.id) ? list : [...list, sent]));
  };

  const lastMine = [...messages].reverse().find((m) => m.from === me);

  return (
    <div className="fixed bottom-0 right-0 z-50 flex h-[min(560px,85vh)] w-full flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-bg-card shadow-2xl sm:bottom-4 sm:right-4 sm:w-[380px] sm:rounded-2xl">
      <header className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
        <span className={`h-2.5 w-2.5 rounded-full ${peer.online ? 'bg-brand-primary' : 'bg-[#555]'}`} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold text-white">{peer.name}</div>
          <div className="text-[11px] text-[#888]">{peer.online ? 'Đang online' : 'Offline · sẽ thấy tin khi vào lại'}</div>
        </div>
        <button onClick={onClose} aria-label="Đóng" className="rounded-lg p-1 text-[#aaa] hover:bg-white/[0.06] hover:text-white"><X size={18} /></button>
      </header>
      <div
        ref={listRef}
        onScroll={(e) => { const el = e.currentTarget; stickBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}
        className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3"
      >
        {more && <button onClick={() => void loadOlder()} className="mx-auto mb-2 block rounded-full bg-white/[0.06] px-3 py-1 text-xs text-[#bbb] hover:bg-white/[0.1]">Xem tin cũ hơn</button>}
        {loading
          ? <p className="py-8 text-center text-sm text-[#888]">Đang tải…</p>
          : messages.length === 0 && <p className="py-8 text-center text-sm text-[#888]">Chưa có tin nhắn. Gửi lời chào nhé!</p>}
        {messages.map((m) => {
          const mine = m.from === me;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-1.5 text-sm ${mine ? 'rounded-br-md bg-brand-primary text-[#151515]' : 'rounded-bl-md bg-white/[0.08] text-white'}`}>
                {m.body}
                <div className={`mt-0.5 text-right text-[10px] ${mine ? 'text-[#151515]/60' : 'text-[#999]'}`}>
                  {time(m.createdAt)}{mine && m.id === lastMine?.id ? (m.read ? ' · Đã xem' : ' · Đã gửi') : ''}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {error && <div className="border-t border-[#D9534F]/30 bg-[#D9534F]/10 px-3 py-1.5 text-xs text-[#ef8d89]">{error}</div>}
      <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex items-end gap-2 border-t border-white/10 p-2.5">
        <textarea
          value={text}
          maxLength={1000}
          rows={1}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
          placeholder="Nhập tin nhắn… (Enter để gửi)"
          className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-white/10 bg-bg-dark px-3 py-2 text-sm text-white outline-none focus:border-brand-primary/60"
        />
        <button type="submit" disabled={!text.trim()} aria-label="Gửi" className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary text-[#151515] disabled:opacity-40"><Send size={17} /></button>
      </form>
    </div>
  );
}
