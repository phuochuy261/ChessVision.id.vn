import { useLocation, useNavigate } from 'react-router-dom';
import { Bot, Globe, GraduationCap, LayoutDashboard, Menu, Swords } from 'lucide-react';
import { useActiveGameStatus } from '../../context/ActiveGameContext';

/** Bottom navigation on phones: the main places within thumb reach. */
export default function MobileTabBar({ onMore }: { onMore: () => void }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { game } = useActiveGameStatus();
  const tabs = [
    { label: 'Trang chủ', icon: LayoutDashboard, to: '/dashboard', match: (p: string) => p === '/dashboard' },
    game
      ? { label: 'Trận đấu', icon: Swords, to: `/online/game/${game.gameId}`, match: (p: string) => p.startsWith('/online/game'), live: true }
      : { label: 'Chơi', icon: Globe, to: '/online', match: (p: string) => p.startsWith('/online') },
    { label: 'Với máy', icon: Bot, to: '/play/computer', match: (p: string) => p.startsWith('/play/') },
    { label: 'Học', icon: GraduationCap, to: '/learn', match: (p: string) => p === '/learn' || p.startsWith('/puzzles') || p === '/openings' || p === '/mates' },
  ];
  return (
    <nav aria-label="Điều hướng nhanh" className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-bg-dark/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
      <div className="mx-auto grid h-16 max-w-md grid-cols-5">
        {tabs.map(({ label, icon: Icon, to, match, ...rest }) => {
          const active = match(pathname);
          const live = 'live' in rest && rest.live;
          return (
            <button key={label} type="button" onClick={() => navigate(to)} aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 whitespace-nowrap text-[10px] font-semibold leading-none transition active:scale-95 ${active ? 'text-brand-primary' : 'text-[#8a8a8a]'}`}>
              {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-brand-primary" />}
              <span className="relative">
                <Icon size={21} strokeWidth={active ? 2.3 : 1.8} />
                {live && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-bg-dark" />}
              </span>
              {label}
            </button>
          );
        })}
        <button type="button" onClick={onMore} className="flex flex-col items-center justify-center gap-1 whitespace-nowrap text-[10px] font-semibold leading-none text-[#8a8a8a] transition active:scale-95">
          <Menu size={21} strokeWidth={1.8} />Thêm
        </button>
      </div>
    </nav>
  );
}
