import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Crown, Medal, Trophy } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { FORMAT_INFO, formatScore, PLACE_INFO, type TournamentAward } from '../lib/tournaments';

interface ProfileData {
  id: string;
  name: string;
  createdAt: string;
  stats: { games: number; wins: number; draws: number; losses: number };
  awards: TournamentAward[];
}

export default function Profile() {
  const { id: paramId } = useParams();
  const { user } = useAuth();
  const id = paramId === 'me' ? user?.id : paramId;
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) { setError('Hãy đăng nhập để có hồ sơ và huy hiệu giải đấu.'); return; }
    setProfile(null);
    setError('');
    api.get(`/api/users/${id}/profile`).then((res) => setProfile(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id]);

  if (error) return <div className="mx-auto max-w-3xl rounded-xl border border-white/10 bg-bg-panel p-6 text-center text-sm text-[#bbb]">{error} {!user && <Link to="/login" className="font-semibold text-[#a8ca82] underline">Đăng nhập</Link>}</div>;
  if (!profile) return <div className="mx-auto h-48 max-w-3xl animate-pulse rounded-2xl bg-white/[0.04]" />;

  const titles = profile.awards.filter((a) => a.place === 1);
  const others = profile.awards.filter((a) => a.place !== 1);
  const initials = profile.name.split(/\s+/).slice(-2).map((p) => p[0]).join('').toUpperCase();
  const { games, wins, draws, losses } = profile.stats;

  return (
    <div className="ui-fade-in mx-auto max-w-4xl">
      <section className="rounded-2xl border border-white/[0.08] bg-bg-panel p-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative">
            <div className="grid h-16 w-16 place-items-center rounded-full bg-brand-primary text-xl font-extrabold text-[#111]">{initials}</div>
            {titles.length > 0 && <span className="absolute -right-1 -top-1 grid h-7 w-7 place-items-center rounded-full bg-amber-300 text-[#111] shadow-lg ring-2 ring-[#232323]" title={`${titles.length} chức vô địch`}><Crown size={15} /></span>}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-bold text-white">{profile.name}</h1>
            <div className="text-sm text-[#999]">Tham gia từ {new Date(profile.createdAt).toLocaleDateString('vi-VN')}</div>
            {titles.length > 0 && <div className="mt-1 text-sm font-semibold text-amber-200">🏆 {titles.length} chức vô địch giải đấu</div>}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          {[['Ván online', games, 'text-white'], ['Thắng', wins, 'text-[#a8ca82]'], ['Hòa', draws, 'text-[#ccc]'], ['Thua', losses, 'text-[#ef8d89]']].map(([label, value, color]) => (
            <div key={label as string} className="rounded-xl bg-white/[0.04] px-2 py-2.5">
              <div className={`text-xl font-extrabold ${color}`}>{value as number}</div>
              <div className="text-[11px] text-[#888]">{label as string}</div>
            </div>
          ))}
        </div>
      </section>

      <h2 className="mt-6 flex items-center gap-2 text-lg font-bold text-white"><Trophy size={19} className="text-amber-300" /> Thành tích giải đấu</h2>
      {profile.awards.length === 0 && <div className="mt-3 rounded-2xl border border-dashed border-white/10 p-8 text-center text-sm text-[#888]">Chưa có thành tích nào. <Link to="/tournaments" className="font-semibold text-[#a8ca82] hover:underline">Tham gia một giải đấu</Link>!</div>}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {[...titles, ...others].map((a) => {
          const info = PLACE_INFO[a.place] ?? PLACE_INFO[3];
          return (
            <Link key={a.id} to={`/tournaments/${a.tournamentId}`} className={`flex items-center gap-3 rounded-2xl border bg-gradient-to-br p-4 transition hover:-translate-y-0.5 ${info.ring}`}>
              <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-full bg-black/20 ${info.color}`}>{a.place === 1 ? <Crown size={26} /> : <Medal size={24} />}</div>
              <div className="min-w-0">
                <div className={`text-xs font-bold uppercase tracking-wide ${info.color}`}>{info.label}</div>
                <div className="truncate font-bold text-white">{a.tournamentName}</div>
                <div className="truncate text-xs text-[#aaa]">Giải của {a.creatorName} · {FORMAT_INFO[a.format]?.short ?? a.format} · {a.playerCount} kỳ thủ</div>
                <div className="text-xs text-[#888]">{formatScore(a.score)} điểm · {new Date(a.createdAt).toLocaleDateString('vi-VN')}</div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
