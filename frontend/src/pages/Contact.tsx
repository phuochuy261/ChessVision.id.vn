import { Copy, Mail, User } from 'lucide-react';
import { useState } from 'react';

export const AUTHOR = {
  name: 'Nguyễn Bá Phước Huy',
  email: 'nguyenbaphuochuy@gmail.com',
  github: 'https://github.com/phuochuy261',
  githubHandle: 'phuochuy261',
  repo: 'https://github.com/phuochuy261/ChessVision.id.vn',
};

export function GithubIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

export default function Contact() {
  const [copied, setCopied] = useState(false);
  const copyEmail = async () => {
    try { await navigator.clipboard.writeText(AUTHOR.email); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };

  return (
    <div className="ui-fade-in mx-auto max-w-2xl">
      <h1 className="text-2xl font-bold text-white">Liên hệ</h1>
      <p className="mt-1 text-sm text-gray-400">Góp ý, báo lỗi hoặc hợp tác về ChessVision, hãy liên hệ với tác giả.</p>

      <section className="mt-5 rounded-2xl border border-border-dark bg-bg-panel p-5">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-primary text-lg font-extrabold text-bg-dark">PH</div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">Tác giả</div>
            <div className="text-lg font-bold text-white">{AUTHOR.name}</div>
            <div className="text-sm text-gray-400">Người phát triển ChessVision</div>
          </div>
        </div>

        <div className="mt-5 grid gap-2">
          <div className="flex items-center gap-3 rounded-xl border border-border-dark bg-bg-dark/40 px-4 py-3">
            <Mail size={18} className="text-[#a8ca82]" />
            <a href={`mailto:${AUTHOR.email}`} className="min-w-0 flex-1 truncate text-sm font-semibold text-white hover:underline">{AUTHOR.email}</a>
            <button type="button" onClick={() => void copyEmail()} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-gray-400 hover:bg-white/[0.06] hover:text-white cursor-pointer">
              <Copy size={13} /> {copied ? 'Đã chép' : 'Chép'}
            </button>
          </div>
          <a href={AUTHOR.github} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-border-dark bg-bg-dark/40 px-4 py-3 text-sm font-semibold text-white transition hover:border-white/20">
            <GithubIcon /> github.com/{AUTHOR.githubHandle}
          </a>
          <a href={AUTHOR.repo} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-border-dark bg-bg-dark/40 px-4 py-3 text-sm font-semibold text-white transition hover:border-white/20">
            <User size={18} className="text-[#a8ca82]" /> Mã nguồn dự án ChessVision
          </a>
        </div>
      </section>

      <section className="mt-4 rounded-2xl border border-border-dark bg-bg-panel p-5 text-sm leading-relaxed text-gray-400">
        <div className="mb-1 font-bold text-white">Về ChessVision</div>
        Nền tảng cờ vua: chơi online theo thời gian thực, đấu với Stockfish, phân tích ván cờ theo chuẩn đánh giá nước đi, và nhận diện thế cờ từ ảnh bằng AI.
      </section>
    </div>
  );
}
