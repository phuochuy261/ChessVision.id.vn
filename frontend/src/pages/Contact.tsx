import { Copy, Mail } from 'lucide-react';
import { usePageMeta } from '../lib/seo';
import { useState } from 'react';

export const AUTHOR = {
  name: 'Nguyễn Bá Phước Huy',
  email: 'nguyenbaphuochuy@gmail.com',
  facebook: 'https://www.facebook.com/huy2601/',
  facebookHandle: 'huy2601',
};

export function FacebookIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.32l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07Z" />
    </svg>
  );
}

export default function Contact() {
  usePageMeta('Liên hệ', 'Liên hệ tác giả ChessVision để góp ý, báo lỗi hoặc hợp tác.', '/contact');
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
          <a href={AUTHOR.facebook} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-border-dark bg-bg-dark/40 px-4 py-3 text-sm font-semibold text-white transition hover:border-[#1877F2]/60">
            <span className="text-[#1877F2]"><FacebookIcon /></span>
            <span className="min-w-0 flex-1 truncate">facebook.com/{AUTHOR.facebookHandle}</span>
            <span className="text-xs font-semibold text-gray-400">Nhắn tin</span>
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
