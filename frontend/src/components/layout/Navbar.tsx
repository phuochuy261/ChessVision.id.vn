import { LogIn, Menu, Moon, Settings, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Link, useNavigate } from 'react-router-dom';
import { FullscreenIconButton } from './Fullscreen';

export default function Navbar({ onMenuClick }: { onMenuClick: () => void }) {
  const { user, isGuest, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const initials = (user?.name || 'Khách').split(/\s+/).slice(-2).map(part => part[0]).join('').toUpperCase();
  return (
    <header className="fixed inset-x-0 top-0 z-50 flex h-16 items-center border-b border-white/[0.08] bg-bg-dark/95 px-4 backdrop-blur-xl lg:px-5">
      <button type="button" onClick={onMenuClick} aria-label="Mở menu" className="mr-3 rounded-lg p-2 text-[#b5b5b5] transition hover:bg-white/[0.06] hover:text-white lg:hidden"><Menu size={20}/></button>
      <Link to="/dashboard" title="Về Dashboard" className="flex min-w-0 items-center gap-3 rounded-xl text-left">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-primary text-lg font-black text-[#151515]">C</div>
        <span className="hidden text-base font-bold tracking-tight text-white sm:inline">ChessVision</span>
      </Link>
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <FullscreenIconButton />
        <button type="button" onClick={toggleTheme} title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'} aria-label="Đổi giao diện" className="nav-icon-button">{theme === 'dark' ? <Sun size={18}/> : <Moon size={18}/>}</button>
        {<button type="button" onClick={() => navigate('/settings')} title="Cài đặt" aria-label="Cài đặt" className="nav-icon-button"><Settings size={18}/></button>}
        {isGuest ? (
          <div className="ml-1 flex items-center gap-2 border-l border-white/[0.08] pl-3">
            <span className="hidden rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200 sm:inline">Chế độ khách</span>
            <button type="button" onClick={() => { logout(); navigate('/login'); }} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-primary px-3 py-2 text-xs font-bold text-[#151515] transition hover:bg-brand-primary-hover"><LogIn size={15}/>Đăng nhập</button>
          </div>
        ) : (
          <Link to="/profile/me" title="Hồ sơ của bạn" className="ml-1 flex items-center gap-2 border-l border-white/[0.08] pl-3">
            <div className="grid h-8 w-8 place-items-center rounded-full bg-[#303030] text-xs font-bold text-white ring-1 ring-white/10">{initials}</div>
            <div className="hidden max-w-32 sm:block"><div className="truncate text-xs font-semibold text-white">{user?.name || 'User'}</div><div className="truncate text-[10px] text-[#777]">Xem hồ sơ</div></div>
          </Link>
        )}
      </div>
    </header>
  );
}
