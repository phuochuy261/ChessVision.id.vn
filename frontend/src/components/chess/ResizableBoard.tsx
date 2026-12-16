import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Square board container with a Lichess-style resize handle (bottom-right corner).
 *
 * The size is kept in *device pixels* (CSS px × devicePixelRatio). Browser zoom
 * (Ctrl + / Ctrl −) changes devicePixelRatio, so dividing by it again keeps the
 * board the same physical size on screen while the rest of the page zooms.
 * A size chosen by dragging is remembered per board (localStorage).
 * Double-click the handle (or press Home) to go back to the automatic size.
 * Fullscreen keeps its own size: making the board huge in fullscreen does not
 * change the normal view, and the other way round.
 * The mouse wheel does nothing over the board (no accidental page scroll mid-move),
 * and on wide screens the board stays in view while the side panel scrolls.
 *
 * The automatic size (like Lichess) fills the window height from where the board
 * starts down to the bottom of the viewport, minus `reserveBelow` for whatever
 * sits under the board, so the whole board is visible as soon as the page opens.
 */

const MIN_CSS = 200;
const STEP_CSS = 16;

const isFullscreen = () => typeof document !== 'undefined' && Boolean(document.fullscreenElement);
const NAVBAR_PX = 56;

const dpr = () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);

function readStored(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

interface ResizableBoardProps {
  /** Remembers the size: boards with the same id share it. */
  storageId: string;
  children: ReactNode;
  /** Upper bound for the automatic size, in CSS px. */
  defaultMax?: number;
  /** Horizontal space next to the board inside the same row (e.g. an eval bar). */
  reserveWidth?: number;
  /** Height of the content directly under the board that should stay on screen (player bar, buttons). */
  reserveBelow?: number;
  className?: string;
  /** Rendered over the board, outside the scaled area (e.g. promotion picker). */
  overlay?: ReactNode;
  /** Size against the parent element (a grid column) instead of the whole page content. */
  fitParent?: boolean;
}

export default function ResizableBoard({
  storageId,
  children,
  defaultMax = 720,
  reserveWidth = 0,
  reserveBelow = 16,
  className = '',
  overlay,
  fitParent = false,
}: ResizableBoardProps) {
  const [fullscreen, setFullscreen] = useState(isFullscreen);
  const storageKey = `board-size:${storageId}${fullscreen ? ':fullscreen' : ''}`;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [userDevicePx, setUserDevicePx] = useState<number | null>(() => readStored(storageKey));

  // Entering or leaving fullscreen switches to that mode's own remembered size.
  useEffect(() => {
    const onChange = () => setFullscreen(isFullscreen());
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  useEffect(() => { setUserDevicePx(readStored(storageKey)); }, [storageKey]);

  // Wheel over the board never scrolls the page.
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const stop = (event: WheelEvent) => { if (!event.ctrlKey) event.preventDefault(); };
    el.addEventListener('wheel', stop, { passive: false });
    return () => el.removeEventListener('wheel', stop);
  }, []);
  const [autoDevicePx, setAutoDevicePx] = useState<number | null>(null);
  const [ratio, setRatio] = useState(dpr);
  const drag = useRef<{ startX: number; startY: number; startCss: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  /** Width of the page's content area (closest <main>), so the board never overflows it. */
  const availableWidth = useCallback(() => {
    const main = fitParent ? wrapperRef.current?.parentElement : wrapperRef.current?.closest('main');
    if (!main) return window.innerWidth - 32;
    const style = getComputedStyle(main);
    return main.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  }, [fitParent]);

  const maxCss = useCallback(() => {
    const width = availableWidth() - reserveWidth;
    const height = window.innerHeight - (fullscreen ? 0 : NAVBAR_PX) - 16;
    return Math.max(MIN_CSS, Math.min(width, Math.max(height, 480)));
  }, [availableWidth, reserveWidth, fullscreen]);

  const computeAuto = useCallback(() => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    // Distance from the top of the document, so a scrolled page measures the same.
    const top = rect ? rect.top + window.scrollY : 140;
    const fitHeight = window.innerHeight - top - reserveBelow - 12;
    const css = Math.min(defaultMax, availableWidth() - reserveWidth, Math.max(fitHeight, 320));
    return Math.max(MIN_CSS, Math.floor(css)) * dpr();
  }, [availableWidth, defaultMax, reserveWidth, reserveBelow, fullscreen]);

  useLayoutEffect(() => {
    setAutoDevicePx(computeAuto());
  }, [computeAuto]);

  useEffect(() => {
    const onResize = () => {
      const next = dpr();
      setRatio((previous) => {
        // Same ratio = the window itself changed size: refresh the automatic size.
        // A new ratio = browser zoom: keep the device-pixel size (that is the point).
        if (Math.abs(previous - next) < 0.001) setAutoDevicePx(computeAuto());
        return next;
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [computeAuto]);

  const devicePx = userDevicePx ?? autoDevicePx ?? computeAuto();
  const cssSize = Math.round(Math.max(MIN_CSS, Math.min(maxCss(), devicePx / ratio)));

  const commit = (css: number) => {
    const clamped = Math.round(Math.max(MIN_CSS, Math.min(maxCss(), css)));
    const device = clamped * dpr();
    setUserDevicePx(device);
    try { localStorage.setItem(storageKey, String(device)); } catch { /* storage full or blocked */ }
  };

  const reset = () => {
    setUserDevicePx(null);
    try { localStorage.removeItem(storageKey); } catch { /* ignore */ }
    setAutoDevicePx(computeAuto());
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startY: event.clientY, startCss: cssSize };
    setDragging(true);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.startX;
    const dy = event.clientY - drag.current.startY;
    commit(drag.current.startCss + (Math.abs(dx) > Math.abs(dy) ? dx : dy));
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); commit(cssSize + STEP_CSS); }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); commit(cssSize - STEP_CSS); }
    if (event.key === 'Home') { event.preventDefault(); reset(); }
  };

  return (
    <div
      ref={wrapperRef}
      className={`relative shrink-0 select-none lg:sticky lg:top-[68px] lg:self-start ${dragging ? 'cursor-nwse-resize' : ''} ${className}`}
      style={{ width: cssSize, height: cssSize }}
      data-board-size={cssSize}
    >
      <div className="h-full w-full overflow-hidden rounded-lg shadow-2xl [&_*]:touch-none">{children}</div>
      {overlay}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Kéo để đổi kích thước bàn cờ"
        aria-valuemin={MIN_CSS}
        aria-valuemax={Math.round(maxCss())}
        aria-valuenow={cssSize}
        title="Kéo để phóng to / thu nhỏ bàn cờ · nhấp đúp để về mặc định"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={reset}
        onKeyDown={onKeyDown}
        className={`group absolute -bottom-1 -right-1 z-30 grid h-6 w-6 [@media(pointer:coarse)]:hidden cursor-nwse-resize place-items-center rounded-br-lg outline-none transition focus-visible:ring-2 focus-visible:ring-brand-primary ${dragging ? 'opacity-100' : 'opacity-60 hover:opacity-100'}`}
      >
        <svg viewBox="0 0 12 12" className="h-3.5 w-3.5 text-white drop-shadow-[0_1px_1px_rgba(0,0,0,.8)]" aria-hidden>
          <path d="M11 3 3 11M11 7 7 11M11 11h0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </div>
      {dragging && (
        <div className="pointer-events-none absolute left-1/2 top-2 z-30 -translate-x-1/2 rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white">
          {cssSize}px
        </div>
      )}
    </div>
  );
}
