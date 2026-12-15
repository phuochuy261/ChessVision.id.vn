import { useEffect } from 'react';

export const SITE_URL = 'https://chessvision.id.vn';
export const SITE_NAME = 'ChessVision';
export const DEFAULT_TITLE = 'ChessVision — Chơi cờ vua online, đấu giải & nhận diện bàn cờ từ ảnh';
export const DEFAULT_DESCRIPTION = 'Chơi cờ vua online miễn phí với bạn bè hoặc người lạ, đấu giải Thụy Sĩ / vòng tròn / Arena, Chess960, đấu với Stockfish, phân tích ván cờ và nhận diện bàn cờ từ ảnh bằng AI.';

function setMeta(selector: string, attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.content = content;
}

/** Sets the tab title, description, canonical URL and social preview text for a page. */
export function usePageMeta(title: string | null, description: string = DEFAULT_DESCRIPTION, path?: string) {
  useEffect(() => {
    if (!title) return;
    const fullTitle = title === DEFAULT_TITLE ? title : `${title} — ${SITE_NAME}`;
    document.title = fullTitle;
    setMeta('meta[name="description"]', 'name', 'description', description);
    setMeta('meta[property="og:title"]', 'property', 'og:title', fullTitle);
    setMeta('meta[property="og:description"]', 'property', 'og:description', description);
    const url = `${SITE_URL}${path ?? window.location.pathname}`;
    setMeta('meta[property="og:url"]', 'property', 'og:url', url);
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = url;
  }, [title, description, path]);
}
