import { useState, type ReactNode } from 'react';
import Navbar from './Navbar'; import Sidebar from './Sidebar'; import Footer from './Footer';

export default function AppShell({children}:{children:ReactNode}) {
  const [mobileOpen,setMobileOpen]=useState(false);
  const [collapsed,setCollapsed]=useState(false);
  return <div className="min-h-screen bg-[#181818] text-white"><Navbar onMenuClick={()=>setMobileOpen(true)}/><Sidebar mobileOpen={mobileOpen} onMobileClose={()=>setMobileOpen(false)} collapsed={collapsed} onCollapsedChange={setCollapsed}/><div className={`flex min-h-screen flex-col pt-16 transition-[padding] duration-200 ${collapsed?'lg:pl-20':'lg:pl-64'}`}><main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 lg:px-8">{children}</main><div className="px-4 sm:px-6 lg:px-8"><Footer/></div></div></div>;
}
