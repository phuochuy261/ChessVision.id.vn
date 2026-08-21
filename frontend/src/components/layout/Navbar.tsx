import { Bell, Menu, Moon, Settings, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useNavigate } from 'react-router-dom';

export default function Navbar({ onMenuClick }: { onMenuClick: () => void }) {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const initials = (user?.name || 'User').split(/\s+/).slice(-2).map(part => part[0]).join('').toUpperCase();
  return (
    <header className="fixed inset-x-0 top-0 z-50 flex h-16 items-center border-b border-white/[0.08] bg-[#181818]/95 px-4 backdrop-blur-xl lg:px-5">
      <button type="button" onClick={onMenuClick} aria-label="Mở menu" className="mr-3 rounded-lg p-2 text-[#b5b5b5] transition hover:bg-white/[0.06] hover:text-white lg:hidden"><Menu size={20}/></button>
      <button type="button" onClick={() => window.location.assign('/dashboard')} title="Về Dashboard" className="flex min-w-0 items-center gap-3 rounded-xl text-left">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#7FA650] text-lg font-black text-[#151515]">C</div>
        <div className="flex items-center gap-2"><span className="text-base font-bold tracking-tight text-white">Chess</span><span className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-semibold text-[#b5b5b5]">v1.0</span></div>
      </button>
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <button type="button" onClick={toggleTheme} title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'} aria-label="Đổi giao diện" className="nav-icon-button">{theme === 'dark' ? <Sun size={18}/> : <Moon size={18}/>}</button>
        <button type="button" title="Thông báo" aria-label="Thông báo" className="nav-icon-button relative"><Bell size={18}/><span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#7FA650]"/></button>
        <button type="button" onClick={() => navigate('/settings')} title="Cài đặt" aria-label="Cài đặt" className="nav-icon-button"><Settings size={18}/></button>
        <div className="ml-1 flex items-center gap-2 border-l border-white/[0.08] pl-3">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-[#303030] text-xs font-bold text-white ring-1 ring-white/10">{initials}</div>
          <div className="hidden max-w-32 sm:block"><div className="truncate text-xs font-semibold text-white">{user?.name || 'User'}</div><div className="truncate text-[10px] text-[#777]">Tài khoản cá nhân</div></div>
        </div>
      </div>
    </header>
  );
}
