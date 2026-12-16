import { useEffect, useRef, useState } from 'react';
import { Users, UserPlus } from 'lucide-react';
import { api } from '../../lib/api';
import { getSocket } from '../../lib/online';

interface Stats { online: number; registered: number }

/** Counts up (or down) to the target, like an odometer. */
function useCountTo(target: number) {
  const [value, setValue] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = from.current;
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / 900);
      const eased = 1 - (1 - t) ** 3;
      const next = Math.round(start + (target - start) * eased);
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = target;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

/** Live site counters: people online now and accounts registered (refreshed every 20 s). */
export default function LiveStats({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => api.get('/api/stats').then((res) => { if (alive) setStats(res.data.data); }).catch(() => undefined);
    // Being on the site counts as online: join the realtime connection the rest of the app shares.
    const socket = getSocket();
    // The server counts a connection once it has identified it, and then sends "me".
    const onConnect = () => void load();
    socket.on('me', onConnect);
    void load();
    const timer = window.setInterval(load, 20_000);
    return () => { alive = false; window.clearInterval(timer); socket.off('me', onConnect); };
  }, []);
  const online = useCountTo(stats?.online ?? 0);
  const registered = useCountTo(stats?.registered ?? 0);
  if (!stats) return null;
  if (compact) return (
    <div className={`flex items-center gap-3 text-xs text-[#9a9a9a] ${className}`} title="Số người đang mở ChessVision và số tài khoản đã đăng ký">
      <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-brand-primary" /><b className="font-semibold tabular-nums text-white">{online.toLocaleString('vi-VN')}</b> online</span>
      <span className="h-3 w-px bg-white/10" />
      <span><b className="font-semibold tabular-nums text-white">{registered.toLocaleString('vi-VN')}</b> thành viên</span>
    </div>
  );
  return (
    <div className={`flex flex-wrap items-center gap-2 text-xs ${className}`}>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-primary/30 bg-brand-primary/10 px-2.5 py-1 font-semibold text-[#cfe6b4]">
        <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-primary opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-brand-primary" /></span>
        <Users size={13} /> <b className="tabular-nums text-white">{online.toLocaleString('vi-VN')}</b> đang online
      </span>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-semibold text-[#ccc]">
        <UserPlus size={13} /> <b className="tabular-nums text-white">{registered.toLocaleString('vi-VN')}</b> tài khoản đã đăng ký
      </span>
    </div>
  );
}
