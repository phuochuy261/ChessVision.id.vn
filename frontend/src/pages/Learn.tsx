import { Link } from 'react-router-dom';
import { BookOpen, ChevronRight, Crown, Puzzle } from 'lucide-react';
import { loadSolved } from '../lib/puzzles';
import { OPENINGS } from '../lib/openings';
import { MATE_LESSONS } from '../lib/mateLessons';
import { usePageMeta } from '../lib/seo';

const readSet = (key: string) => {
  try { return new Set<string>(JSON.parse(localStorage.getItem(key) || '[]')); } catch { return new Set<string>(); }
};

/** Everything to study in one place (the "Học" tab on phones). */
export default function Learn() {
  usePageMeta('Học cờ', 'Khai cuộc có giải thích, câu đố chiếu hết và các kỹ thuật chiếu hết cơ bản.', '/learn');
  const lines = OPENINGS.reduce((n, o) => n + o.lines.length, 0);
  const items = [
    { to: '/puzzles', icon: Puzzle, title: 'Câu đố chiếu hết', text: 'Tìm đường chiếu hết, Stockfish phòng thủ. Giải xong tự sang loại khó hơn.', progress: `Đã giải ${loadSolved().size} câu` },
    { to: '/openings', icon: BookOpen, title: 'Khai cuộc', text: 'Giải thích từng nước, tự đi thử biến riêng, luyện cho thuộc.', progress: `Đã thuộc ${readSet('openingProgress').size}/${lines} biến` },
    { to: '/mates', icon: Crown, title: 'Chiếu hết cơ bản', text: 'Hai xe, hậu, xe, hai tượng, mã tượng: có hướng dẫn từng bước.', progress: `Đã thành thạo ${readSet('mateLessonsDone').size}/${MATE_LESSONS.length} bài` },
  ];
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <header className="mb-4">
        <h1 className="text-[26px] font-semibold tracking-tight text-white">Học</h1>
        <p className="text-sm text-[#8a8a8a]">Mỗi ngày một chút là tiến bộ.</p>
      </header>
      {items.map(({ to, icon: Icon, title, text, progress }) => (
        <Link key={to} to={to} className="group flex items-center gap-4 rounded-lg border border-white/[0.07] bg-bg-card p-4 transition hover:border-white/20 active:bg-white/[0.03]">
          <Icon size={26} strokeWidth={1.6} className="shrink-0 text-brand-primary" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-white">{title}</div>
            <p className="mt-0.5 text-sm leading-5 text-[#9a9a9a]">{text}</p>
            <p className="mt-1.5 text-xs text-[#7d7d7d]">{progress}</p>
          </div>
          <ChevronRight size={18} className="shrink-0 text-[#666] transition group-hover:translate-x-0.5" />
        </Link>
      ))}
    </div>
  );
}
