import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';

const PAGES: { label: string; to: string; keys: string }[] = [
  { label: 'Tổng quan', to: '/dashboard', keys: 'dashboard trang chu home' },
  { label: 'Chơi online', to: '/online', keys: 'online ghep tran nguoi' },
  { label: 'Đấu giải', to: '/tournaments', keys: 'giai dau tournament' },
  { label: 'Chơi với máy', to: '/play/computer', keys: 'may bot stockfish computer' },
  { label: 'Tự luyện (thế cờ tự do)', to: '/play/practice', keys: 'tu luyen practice' },
  { label: 'Hai người cùng máy', to: '/play/two-player', keys: '2 nguoi hai nguoi local' },
  { label: 'Học', to: '/learn', keys: 'hoc learn' },
  { label: 'Câu đố chiếu hết', to: '/puzzles', keys: 'cau do puzzle chieu het' },
  { label: 'Khai cuộc', to: '/openings', keys: 'khai cuoc opening' },
  { label: 'Chiếu hết cơ bản', to: '/mates', keys: 'chieu het co ban mate' },
  { label: 'Phân tích PGN / nhận diện ảnh', to: '/dashboard#pgn-analysis', keys: 'phan tich pgn anh nhan dien' },
  { label: 'Lịch sử ván đã phân tích', to: '/dashboard#history', keys: 'lich su history' },
  { label: 'Bạn bè & tin nhắn', to: '/friends', keys: 'ban be tin nhan chat friends' },
  { label: 'Cài đặt', to: '/settings', keys: 'cai dat settings theme giao dien' },
  { label: 'Hướng dẫn', to: '/guide', keys: 'huong dan guide help' },
  { label: 'Hồ sơ của bạn', to: '/profile/me', keys: 'ho so profile' },
];
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase();

/** Ctrl+K (or ⌘K): jump to any page by typing. Desktop shortcut, also opened from the top bar. */
export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('open-command-palette', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('open-command-palette', onOpen); };
  }, []);
  useEffect(() => { if (open) { setQuery(''); setActive(0); window.setTimeout(() => input.current?.focus(), 0); } }, [open]);

  const results = useMemo(() => {
    const q = fold(query.trim());
    return q ? PAGES.filter((p) => fold(p.label).includes(q) || p.keys.includes(q)) : PAGES;
  }, [query]);
  if (!open) return null;

  const go = (to: string) => { setOpen(false); navigate(to); };
  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center bg-black/50 px-4 pt-[12vh]" onClick={() => setOpen(false)}>
      <div role="dialog" aria-label="Đi tới trang" className="w-full max-w-md overflow-hidden rounded-lg border border-white/10 bg-bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <label className="flex items-center gap-2 border-b border-white/[0.08] px-3">
          <Search size={16} className="text-[#777]" />
          <input ref={input} value={query} placeholder="Đi tới… (gõ tên trang)"
            onChange={(e) => { setQuery(e.target.value); setActive(0); }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
              else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              else if (e.key === 'Enter' && results[active]) go(results[active].to);
            }}
            className="h-11 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-[#666]" />
          <kbd className="rounded border border-white/10 px-1.5 text-[10px] text-[#777]">Esc</kbd>
        </label>
        <ul className="max-h-80 overflow-y-auto py-1">
          {results.map((p, i) => (
            <li key={p.to}>
              <button type="button" onMouseEnter={() => setActive(i)} onClick={() => go(p.to)}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm ${i === active ? 'bg-white/[0.06] text-white' : 'text-[#bbb]'}`}>
                {p.label}{i === active && <span className="text-[10px] text-[#777]">Enter</span>}
              </button>
            </li>
          ))}
          {results.length === 0 && <li className="px-3 py-4 text-center text-sm text-[#777]">Không có trang nào khớp.</li>}
        </ul>
      </div>
    </div>
  );
}
