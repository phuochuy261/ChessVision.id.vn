import { useCallback, useEffect, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

const supported = () => typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

/** Real fullscreen (Fullscreen API), plus F11 mapped to it on supporting browsers. */
export function useFullscreen() {
  const [active, setActive] = useState(() => Boolean(document.fullscreenElement));
  useEffect(() => {
    const onChange = () => setActive(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggle = useCallback(() => {
    if (!supported()) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }, []);
  return { active, toggle, supported: supported() };
}

/**
 * F11 uses the same fullscreen as the button, so the site can switch to its
 * focus layout (the browser's own F11 mode is invisible to the page).
 */
export function useF11(toggle: () => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'F11' || e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, enabled]);
}

/** Compact icon button for the top bar. */
export function FullscreenIconButton() {
  const { active, toggle, supported: ok } = useFullscreen();
  if (!ok) return null;
  return (
    <span className="hidden sm:contents"><button type="button" onClick={toggle} className="nav-icon-button" title={active ? 'Thoát toàn màn hình (F11 / Esc)' : 'Toàn màn hình (F11)'} aria-label={active ? 'Thoát toàn màn hình' : 'Toàn màn hình'}>
      {active ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
    </button></span>
  );
}

/** The labelled button shown next to the board. */
export function FullscreenButton({ className = '' }: { className?: string }) {
  const { active, toggle, supported: ok } = useFullscreen();
  if (!ok) return null;
  return (
    <button type="button" onClick={toggle} title={active ? 'Thoát toàn màn hình' : 'Chơi toàn màn hình, ẩn menu và thanh trình duyệt'}
      className={`group inline-flex items-center gap-2 rounded-xl border border-white/[0.1] bg-gradient-to-b from-white/[0.07] to-white/[0.02] px-3 py-2 text-xs font-semibold text-[#ddd] shadow-sm transition hover:border-brand-primary/50 hover:text-white active:scale-[.98] ${className}`}>
      <span className="grid h-6 w-6 place-items-center rounded-md bg-brand-primary/15 text-brand-primary transition group-hover:bg-brand-primary group-hover:text-[#111]">
        {active ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
      </span>
      {active ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
      <kbd className="hidden rounded-md border border-white/15 border-b-2 bg-black/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#aaa] sm:inline">{active ? 'Esc' : 'F11'}</kbd>
    </button>
  );
}
