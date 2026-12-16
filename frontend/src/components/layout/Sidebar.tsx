import { BarChart3, BookOpen, Crown, Brain, Puzzle, Shield, ChevronLeft, ChevronRight, CircleHelp, FileText, Globe, History, LayoutDashboard, LogIn, LogOut, Mail, Lock, ScanLine, Settings, Swords, Trophy, UserRound, Users, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useEngine } from '../../context/EngineContext';
import { useActiveGameStatus } from '../../context/ActiveGameContext';
import { isAiPath } from '../online/ActiveGameNotice';

const items = [
  { label: 'Dashboard', icon: LayoutDashboard, to: '/dashboard' },
  { label: 'Chơi online', icon: Globe, to: '/online' },
  { label: 'Đấu giải', icon: Trophy, to: '/tournaments' },
  { label: 'Bạn bè', icon: UserRound, to: '/friends' },
  { label: 'Chơi với máy', icon: Swords, to: '/play/computer' },
  { label: 'Tự luyện', icon: Brain, to: '/play/practice' },
  { label: 'Học khai cuộc', icon: BookOpen, to: '/openings' },
  { label: 'Câu đố chiếu hết', icon: Puzzle, to: '/puzzles' },
  { label: 'Chiếu hết cơ bản', icon: Crown, to: '/mates' },
  { label: 'Chơi Offline', icon: Users, to: '/play/two-player' },
  { label: 'AI nhận diện bàn cờ', icon: ScanLine, to: '/recognition' },
  { label: 'Phân tích PGN', icon: FileText, to: '/dashboard#pgn-analysis' },
  { label: 'Lịch sử', icon: History, to: '/dashboard#history' },
];
const secondary = [
  { label: 'Cài đặt', icon: Settings, to: '/settings' },
  { label: 'Hướng dẫn', icon: CircleHelp, to: '/dashboard#guide' },
  { label: 'Liên hệ', icon: Mail, to: '/contact' },
];

export default function Sidebar({ mobileOpen, onMobileClose, collapsed, onCollapsedChange }: { mobileOpen: boolean; onMobileClose: () => void; collapsed: boolean; onCollapsedChange: (value:boolean)=>void }) {
  const location = useLocation(); const navigate = useNavigate(); const { logout, isGuest, user } = useAuth(); const { engineSource } = useEngine(); const { aiLocked } = useActiveGameStatus();
  const go = (to: string) => { const [path, hash] = to.split('#'); navigate(path + (hash ? `#${hash}` : '')); onMobileClose(); requestAnimationFrame(() => hash && document.getElementById(hash)?.scrollIntoView({behavior:'smooth'})); };
  const menu = (list: typeof items) => list.map(({label, icon:Icon, to}) => {
    const [path, hash] = to.split('#'); const locked = aiLocked && isAiPath(path, hash ? `#${hash}` : '');
    const active = !to.includes('#') && (to === '/online' || to === '/tournaments' || to === '/puzzles' ? location.pathname.startsWith(to) : location.pathname === to);
    return <button key={label} type="button" title={locked ? `${label}: khóa trong lúc đang đấu online` : collapsed ? label : undefined} onClick={()=>go(to)} className={`group flex h-10 w-full items-center rounded-xl text-sm font-medium transition-all duration-200 ${collapsed?'justify-center px-0':'gap-3 px-3'} ${active?'bg-brand-primary/14 text-[#a8ca82]':locked?'text-[#666] hover:bg-white/[0.03]':'text-[#a0a0a0] hover:bg-white/[0.05] hover:text-white'}`}><Icon size={19} strokeWidth={active?2.2:1.8}/>{!collapsed&&<span className="truncate">{label}</span>}{locked&&!collapsed&&<Lock size={13} className="ml-auto shrink-0 text-amber-300/80"/>}</button>;
  });
  return <>
    {mobileOpen&&<button aria-label="Đóng menu" onClick={onMobileClose} className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"/>}
    <aside className={`fixed bottom-0 left-0 top-16 z-40 flex flex-col overflow-y-auto border-r border-white/[0.08] bg-bg-sunken p-3 transition-all duration-200 ${collapsed?'w-20':'w-64'} ${mobileOpen?'translate-x-0':'-translate-x-full'} lg:translate-x-0`}>
      <div className="mb-3 flex items-center justify-between px-2"><span className={`text-[10px] font-semibold uppercase tracking-[.16em] text-[#666] ${collapsed?'hidden':''}`}>Không gian làm việc</span><button onClick={onMobileClose} className="rounded-lg p-1.5 text-[#777] hover:bg-white/[0.06] hover:text-white lg:hidden"><X size={18}/></button></div>
      <nav className="space-y-0.5">{menu(items)}</nav>
      <div className="my-2 border-t border-white/[0.07]"/>
      <nav className="space-y-0.5">{menu(user?.isAdmin ? [{ label: 'Quản trị', icon: Shield, to: '/admin' }, ...secondary] : secondary)}</nav>
      <div className="mt-auto space-y-1 pt-2">
        <div className={`rounded-xl border border-brand-primary/20 bg-bg-dark p-3 ${collapsed?'hidden':''}`}><div className="flex items-center gap-2 text-xs font-semibold text-white"><BarChart3 size={15} className="text-brand-primary"/>{engineSource === 'offline' ? 'Stockfish 18' : 'Cloud Evaluation'}</div><div className="mt-1 flex items-center gap-1.5 text-[10px] text-[#8fad70]"><span className="h-1.5 w-1.5 rounded-full bg-brand-primary"/>{engineSource === 'offline' ? 'Chạy bằng CPU máy bạn' : 'Đã kết nối máy chủ Cloud'}</div></div>
        {isGuest
          ? <button onClick={()=>{logout();navigate('/login')}} className={`flex h-10 w-full items-center rounded-xl text-sm font-semibold text-[#a8ca82] transition hover:bg-brand-primary/10 ${collapsed?'justify-center':'gap-3 px-3'}`} title="Đăng nhập để lưu lịch sử"><LogIn size={18}/>{!collapsed&&'Đăng nhập / Đăng ký'}</button>
          : <button onClick={()=>{logout();navigate('/login')}} className={`flex h-10 w-full items-center rounded-xl text-sm text-[#888] transition hover:bg-[#D9534F]/10 hover:text-[#e47d79] ${collapsed?'justify-center':'gap-3 px-3'}`} title="Đăng xuất"><LogOut size={18}/>{!collapsed&&'Đăng xuất'}</button>}
        <button onClick={()=>onCollapsedChange(!collapsed)} className="hidden h-9 w-full items-center justify-center rounded-lg text-[#666] transition hover:bg-white/[0.05] hover:text-white lg:flex">{collapsed?<ChevronRight size={18}/>:<><ChevronLeft size={18}/><span className="ml-2 text-xs">Thu gọn</span></>}</button>
      </div>
    </aside>
  </>;
}
