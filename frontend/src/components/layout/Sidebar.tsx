import { useEffect, useState } from 'react';
import { BookOpen, Bot, Brain, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Crown, FileText, Globe, GraduationCap, History, LayoutDashboard, LogIn, LogOut, Lock, Mail, Microscope, Puzzle, ScanLine, Settings, Shield, Trophy, UserRound, X, type LucideIcon } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useActiveGameStatus } from '../../context/ActiveGameContext';
import { isAiPath } from '../online/ActiveGameNotice';

interface Item { label: string; icon: LucideIcon; to: string; match?: (path: string) => boolean }
interface Group { label: string; icon: LucideIcon; id: string; children: Item[] }
type Entry = Item | Group;

const isGroup = (entry: Entry): entry is Group => 'children' in entry;

/** Main menu: a few top-level places, related tools folded into groups. */
const entries: Entry[] = [
  { label: 'Tổng quan', icon: LayoutDashboard, to: '/dashboard' },
  { label: 'Chơi online', icon: Globe, to: '/online', match: (p) => p.startsWith('/online') },
  { label: 'Đấu giải', icon: Trophy, to: '/tournaments', match: (p) => p.startsWith('/tournaments') },
  { label: 'Chơi với máy', icon: Bot, to: '/play/computer', match: (p) => p === '/play/computer' || p === '/play/two-player' },
  { label: 'Tự luyện', icon: Brain, to: '/play/practice', match: (p) => p === '/play/practice' },
  {
    label: 'Học', icon: GraduationCap, id: 'learn', children: [
      { label: 'Khai cuộc', icon: BookOpen, to: '/openings' },
      { label: 'Câu đố chiếu hết', icon: Puzzle, to: '/puzzles', match: (p) => p.startsWith('/puzzles') },
      { label: 'Chiếu hết cơ bản', icon: Crown, to: '/mates' },
    ],
  },
  {
    label: 'Phân tích', icon: Microscope, id: 'analyse', children: [
      { label: 'Nhận diện từ ảnh', icon: ScanLine, to: '/recognition' },
      { label: 'Phân tích PGN', icon: FileText, to: '/dashboard#pgn-analysis', match: (p) => p.startsWith('/analysis') },
      { label: 'Lịch sử', icon: History, to: '/dashboard#history' },
    ],
  },
  { label: 'Bạn bè', icon: UserRound, to: '/friends' },
];
const secondary: Item[] = [
  { label: 'Cài đặt', icon: Settings, to: '/settings' },
  { label: 'Hướng dẫn', icon: CircleHelp, to: '/guide' },
  { label: 'Liên hệ', icon: Mail, to: '/contact' },
];

const OPEN_KEY = 'sidebarGroups';
const readOpen = (): Record<string, boolean> => {
  try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}'); } catch { return {}; }
};

export default function Sidebar({ mobileOpen, onMobileClose, collapsed, onCollapsedChange }: { mobileOpen: boolean; onMobileClose: () => void; collapsed: boolean; onCollapsedChange: (value: boolean) => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout, isGuest, user } = useAuth();
  const { aiLocked } = useActiveGameStatus();
  const [open, setOpen] = useState<Record<string, boolean>>(readOpen);

  const isActive = (item: Item) => (item.to.includes('#') ? Boolean(item.match?.(location.pathname)) : item.match ? item.match(location.pathname) : location.pathname === item.to);

  // Being on a page inside a group opens that group.
  useEffect(() => {
    for (const entry of entries) {
      if (isGroup(entry) && entry.children.some(isActive)) setOpen((o) => (o[entry.id] ? o : { ...o, [entry.id]: true }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);
  useEffect(() => { try { localStorage.setItem(OPEN_KEY, JSON.stringify(open)); } catch { /* ignore */ } }, [open]);

  const go = (to: string) => {
    const [path, hash] = to.split('#');
    navigate(path + (hash ? `#${hash}` : ''));
    onMobileClose();
    requestAnimationFrame(() => hash && document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' }));
  };

  const link = (item: Item, nested = false) => {
    const { label, icon: Icon, to } = item;
    const [path, hash] = to.split('#');
    const locked = aiLocked && isAiPath(path, hash ? `#${hash}` : '');
    const active = isActive(item);
    return (
      <button key={label} type="button" title={locked ? `${label}: tạm khóa khi bạn đang đấu online ở tab khác` : collapsed ? label : undefined} onClick={() => go(to)}
        className={`relative flex h-9 w-full items-center rounded-md text-[13.5px] transition-colors ${collapsed ? 'justify-center' : nested ? 'gap-2.5 pl-9 pr-2' : 'gap-3 px-2.5'} ${active ? 'bg-white/[0.07] font-semibold text-white' : locked ? 'text-[#666] hover:bg-white/[0.03]' : 'text-[#a3a3a3] hover:bg-white/[0.04] hover:text-white'}`}>
        {active && <span className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r bg-brand-primary" />}
        <Icon size={nested ? 16 : 18} strokeWidth={active ? 2.1 : 1.7} className={active ? 'text-brand-primary' : ''} />
        {!collapsed && <span className="truncate">{label}</span>}
        {locked && !collapsed && <Lock size={12} className="ml-auto shrink-0 text-amber-300/80" />}
      </button>
    );
  };

  const group = (g: Group) => {
    const childActive = g.children.some(isActive);
    if (collapsed) return <div key={g.id} className="space-y-0.5 border-y border-white/[0.05] py-1">{g.children.map((c) => link(c))}</div>;
    const expanded = open[g.id] ?? false;
    const Icon = g.icon;
    return (
      <div key={g.id}>
        <button type="button" aria-expanded={expanded} onClick={() => setOpen((o) => ({ ...o, [g.id]: !expanded }))}
          className={`flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-[13.5px] transition-colors hover:bg-white/[0.04] hover:text-white ${childActive && !expanded ? 'text-white' : 'text-[#a3a3a3]'}`}>
          <Icon size={18} strokeWidth={1.7} className={childActive ? 'text-brand-primary' : ''} />
          <span className="truncate">{g.label}</span>
          <ChevronDown size={15} className={`ml-auto text-[#666] transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>
        {expanded && <div className="mt-0.5 space-y-0.5">{g.children.map((c) => link(c, true))}</div>}
      </div>
    );
  };

  return <>
    {mobileOpen && <button aria-label="Đóng menu" onClick={onMobileClose} className="fixed inset-0 z-30 bg-black/60 lg:hidden" />}
    <aside className={`fixed bottom-0 left-0 top-14 z-40 flex flex-col overflow-y-auto border-r border-white/[0.07] bg-bg-sunken px-2.5 py-3 transition-[width,transform] duration-200 ${collapsed ? 'w-[68px]' : 'w-60'} ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0`}>
      <div className="mb-1 flex justify-end lg:hidden"><button onClick={onMobileClose} aria-label="Đóng menu" className="rounded-md p-1.5 text-[#777] hover:bg-white/[0.06] hover:text-white"><X size={18} /></button></div>
      <nav className="space-y-0.5">{entries.map((e) => (isGroup(e) ? group(e) : link(e)))}</nav>
      <div className="my-3 border-t border-white/[0.06]" />
      <nav className="space-y-0.5">{(user?.isAdmin ? [{ label: 'Quản trị', icon: Shield, to: '/admin' }, ...secondary] : secondary).map((i) => link(i))}</nav>
      <div className="mt-auto space-y-0.5 pt-3">
        {isGuest
          ? <button onClick={() => { logout(); navigate('/login'); }} className={`flex h-9 w-full items-center rounded-md text-[13.5px] font-semibold text-brand-primary transition hover:bg-brand-primary/10 ${collapsed ? 'justify-center' : 'gap-3 px-2.5'}`} title="Đăng nhập để lưu lịch sử"><LogIn size={18} />{!collapsed && 'Đăng nhập / Đăng ký'}</button>
          : <button onClick={() => { logout(); navigate('/login'); }} className={`flex h-9 w-full items-center rounded-md text-[13.5px] text-[#888] transition hover:bg-[#D9534F]/10 hover:text-[#e47d79] ${collapsed ? 'justify-center' : 'gap-3 px-2.5'}`} title="Đăng xuất"><LogOut size={18} />{!collapsed && 'Đăng xuất'}</button>}
        <button onClick={() => onCollapsedChange(!collapsed)} className="hidden h-8 w-full items-center justify-center rounded-md text-[#666] transition hover:bg-white/[0.05] hover:text-white lg:flex">{collapsed ? <ChevronRight size={17} /> : <><ChevronLeft size={17} /><span className="ml-2 text-xs">Thu gọn</span></>}</button>
      </div>
    </aside>
  </>;
}
