import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Swords, X } from 'lucide-react';
import { formatTimeControl, getSocket, request, type TimeControl } from '../../lib/online';
import Navbar from './Navbar'; import Sidebar from './Sidebar'; import Footer from './Footer';

interface FriendChallenge { code: string; from: { id: string; name: string }; timeControl: TimeControl; variant: string; yourColor: 'w' | 'b' | 'random' }

export default function AppShell({children}:{children:ReactNode}) {
  const [mobileOpen,setMobileOpen]=useState(false);
  const [collapsed,setCollapsed]=useState(false);
  const [invites,setInvites]=useState<FriendChallenge[]>([]);
  const [inviteError,setInviteError]=useState('');
  const navigate=useNavigate(); const location=useLocation();
  // A new game (tournament pairing, accepted invitation) can start while the player is on any page: open it.
  useEffect(()=>{
    if(!localStorage.getItem('token')&&!localStorage.getItem('guestId')) return;
    const socket=getSocket();
    const onStart=({gameId}:{gameId:string})=>{ setInvites([]); if(!location.pathname.endsWith(gameId)) navigate(`/online/game/${gameId}`); };
    socket.on('game:start',onStart);
    return ()=>{ socket.off('game:start',onStart); };
  },[navigate,location.pathname]);
  // Friends' game invitations, shown on every page.
  useEffect(()=>{
    if(!localStorage.getItem('token')) return;
    const socket=getSocket();
    const onInvite=(invite:FriendChallenge)=>setInvites((list)=>[...list.filter((i)=>i.from.id!==invite.from.id),invite]);
    socket.on('friend:challenge',onInvite);
    return ()=>{ socket.off('friend:challenge',onInvite); };
  },[]);
  const accept=async(invite:FriendChallenge)=>{
    setInviteError('');
    const res=await request<{ok:boolean;error?:string;activeGameId?:string}>('challenge:accept',{code:invite.code}).catch((err)=>({ok:false,error:(err as Error).message,activeGameId:undefined}));
    if(!res.ok){ if(res.activeGameId) return navigate(`/online/game/${res.activeGameId}`); setInviteError(res.error||'Không nhận được lời mời'); setInvites((list)=>list.filter((i)=>i.code!==invite.code)); }
  };
  const decline=(invite:FriendChallenge)=>{ getSocket().emit('friends:challenge-decline',{code:invite.code}); setInvites((list)=>list.filter((i)=>i.code!==invite.code)); };
  const colorText=(c:FriendChallenge['yourColor'])=>c==='w'?'bạn cầm Trắng':c==='b'?'bạn cầm Đen':'màu ngẫu nhiên';
  return <div className="min-h-screen bg-[#181818] text-white"><Navbar onMenuClick={()=>setMobileOpen(true)}/><Sidebar mobileOpen={mobileOpen} onMobileClose={()=>setMobileOpen(false)} collapsed={collapsed} onCollapsedChange={setCollapsed}/><div className={`flex min-h-screen flex-col pt-16 transition-[padding] duration-200 ${collapsed?'lg:pl-20':'lg:pl-64'}`}><main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 lg:px-8"><Suspense fallback={<div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Đang tải"><div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-[#7FA650]"/></div>}>{children}</Suspense></main><div className="px-4 sm:px-6 lg:px-8"><Footer/></div></div>
    {(invites.length>0||inviteError)&&<div className="fixed bottom-4 right-4 z-[60] w-[min(360px,calc(100vw-2rem))] space-y-2">
      {inviteError&&<div className="flex items-start gap-2 rounded-xl border border-[#D9534F]/40 bg-[#2a1d1d] p-3 text-sm text-[#ef8d89] shadow-xl"><span className="flex-1">{inviteError}</span><button onClick={()=>setInviteError('')}><X size={16}/></button></div>}
      {invites.map((invite)=><div key={invite.code} className="rounded-xl border border-[#7FA650]/40 bg-[#202020] p-3 shadow-xl">
        <div className="flex items-center gap-2 text-sm font-bold"><Swords size={16} className="text-[#7FA650]"/>{invite.from.name} mời bạn chơi</div>
        <div className="mt-1 text-xs text-[#999]">{formatTimeControl(invite.timeControl)}{invite.variant==='chess960'?' · Chess960':invite.variant==='custom'?' · Thế cờ tự xếp':''} · {colorText(invite.yourColor)}</div>
        <div className="mt-2 flex gap-2"><button onClick={()=>void accept(invite)} className="flex-1 rounded-lg bg-[#7FA650] py-1.5 text-sm font-semibold text-[#111] hover:bg-[#91b963]">Chơi</button><button onClick={()=>decline(invite)} className="flex-1 rounded-lg border border-white/10 py-1.5 text-sm text-[#ccc] hover:bg-white/[0.05]">Từ chối</button></div>
      </div>)}
    </div>}
  </div>;
}
