import { LogIn, Menu, MessageCircle, Moon, Settings, Sun, Swords } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FullscreenIconButton } from './Fullscreen';
import LiveStats from '../ui/LiveStats';
import { useUnreadMessages } from '../../lib/useUnreadMessages';

export default function Navbar({ onMenuClick, minimal = false }: { onMenuClick: () => void; minimal?: boolean }) {
  const { user, isGuest, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const unread = useUnreadMessages(!isGuest);
  const initials = (user?.name || 'Khách').split(/\s+/).slice(-2).map(part => part[0]).join('').toUpperCase();
  const onOnline = location.pathname.startsWith('/online');
  return (
    <header className="fixed inset-x-0 top-0 z-50 flex h-14 items-center gap-3 border-b border-white/[0.07] bg-bg-dark/95 px-3 backdrop-blur lg:px-4">
      {!minimal && <button type="button" onClick={onMenuClick} aria-label="Mở menu" className="rounded-md p-2 text-[#b5b5b5] transition hover:bg-white/[0.06] hover:text-white lg:hidden"><Menu size={20}/></button>}
      <Link to="/dashboard" title="Về trang tổng quan" className="flex shrink-0 items-center gap-2.5">
        <div className="grid h-8 w-8 place-items-center rounded-md bg-brand-primary text-base font-black text-[#151515]">C</div>
        <span className="hidden text-[15px] font-bold tracking-tight text-white sm:inline">ChessVision</span>
      </Link>

      {!minimal && <>
        <div className="mx-2 hidden h-5 w-px bg-white/10 md:block" />
        <LiveStats compact className="hidden md:flex" />
      </>}

      <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
        {!minimal && !onOnline && (
          <button type="button" onClick={() => navigate('/online')} className="mr-1 hidden items-center gap-1.5 rounded-md bg-brand-primary px-3 py-1.5 text-xs font-bold text-[#151515] transition hover:bg-brand-primary-hover sm:inline-flex">
            <Swords size={15}/> Chơi ngay
          </button>
        )}
        {!isGuest && !minimal && (
          <button type="button" onClick={() => navigate('/friends')} title={unread ? `${unread} tin nhắn chưa đọc` : 'Tin nhắn & bạn bè'} aria-label="Tin nhắn" className="nav-icon-button relative">
            <MessageCircle size={18}/>
            {unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[17px] rounded-full bg-[#D9534F] px-1 text-center text-[10px] font-bold leading-[17px] text-white">{unread > 99 ? '99+' : unread}</span>}
          </button>
        )}
        <FullscreenIconButton />
        <button type="button" onClick={toggleTheme} title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'} aria-label="Đổi giao diện" className="nav-icon-button">{theme === 'dark' ? <Sun size={18}/> : <Moon size={18}/>}</button>
        <button type="button" onClick={() => navigate('/settings')} title="Cài đặt" aria-label="Cài đặt" className="nav-icon-button"><Settings size={18}/></button>
        {isGuest ? (
          <div className="ml-1 flex items-center gap-2 border-l border-white/[0.08] pl-3">
            <span className="hidden text-[11px] font-semibold text-amber-200/90 lg:inline">Chế độ khách</span>
            <button type="button" onClick={() => { logout(); navigate('/login'); }} className="inline-flex items-center gap-1.5 rounded-md border border-white/15 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/[0.06]"><LogIn size={15}/>Đăng nhập</button>
          </div>
        ) : (
          <Link to="/profile/me" title="Hồ sơ của bạn" className="ml-1 flex items-center gap-2 border-l border-white/[0.08] pl-3">
            <div className="grid h-8 w-8 place-items-center rounded-full bg-[#303030] text-xs font-bold text-white ring-1 ring-white/10">{initials}</div>
            <div className="hidden max-w-36 lg:block"><div className="truncate text-xs font-semibold text-white">{user?.name || 'User'}</div><div className="truncate text-[10px] text-[#777]">Xem hồ sơ</div></div>
          </Link>
        )}
      </div>
    </header>
  );
}
