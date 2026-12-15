import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getSocket } from '../../lib/online';
import Navbar from './Navbar'; import Sidebar from './Sidebar'; import Footer from './Footer';

export default function AppShell({children}:{children:ReactNode}) {
  const [mobileOpen,setMobileOpen]=useState(false);
  const [collapsed,setCollapsed]=useState(false);
  const navigate=useNavigate(); const location=useLocation();
  // A tournament pairing can start while the player is on any page: open the game.
  useEffect(()=>{
    if(!localStorage.getItem('token')&&!localStorage.getItem('guestId')) return;
    const socket=getSocket();
    const onStart=({gameId,tournament}:{gameId:string;tournament?:unknown})=>{ if(tournament&&!location.pathname.endsWith(gameId)) navigate(`/online/game/${gameId}`); };
    socket.on('game:start',onStart);
    return ()=>{ socket.off('game:start',onStart); };
  },[navigate,location.pathname]);
  return <div className="min-h-screen bg-[#181818] text-white"><Navbar onMenuClick={()=>setMobileOpen(true)}/><Sidebar mobileOpen={mobileOpen} onMobileClose={()=>setMobileOpen(false)} collapsed={collapsed} onCollapsedChange={setCollapsed}/><div className={`flex min-h-screen flex-col pt-16 transition-[padding] duration-200 ${collapsed?'lg:pl-20':'lg:pl-64'}`}><main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 lg:px-8">{children}</main><div className="px-4 sm:px-6 lg:px-8"><Footer/></div></div></div>;
}
