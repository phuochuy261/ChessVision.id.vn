import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, MessageCircle, Search, Swords, UserMinus, UserPlus, Users, X } from 'lucide-react';
import ChatPanel from '../components/friends/ChatPanel';
import { Button } from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { formatTimeControl, getSocket, PRESETS, request, tcKey, type TimeControl } from '../lib/online';
import { usePageMeta } from '../lib/seo';

interface Person { id: string; name: string; avatarUrl?: string | null; online: boolean; playingGameId?: string | null }
interface Friend extends Person { record: { wins: number; draws: number; losses: number } }
interface SearchUser extends Person { relation: 'none' | 'friend' | 'outgoing' | 'incoming' }
interface H2HGame { id: string; meWhite: boolean; whiteName: string; blackName: string; result: string; timeControl: string; termination: string; createdAt: string }

const Avatar = ({ p }: { p: Person }) => (
  <div className="relative h-10 w-10 shrink-0">
    {p.avatarUrl
      ? <img src={p.avatarUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
      : <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-primary/20 text-sm font-bold text-[#a8ca82]">{p.name.slice(0, 1).toUpperCase()}</div>}
    <span className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#202020] ${p.online ? 'bg-brand-primary' : 'bg-[#555]'}`} />
  </div>
);

function Score({ r }: { r: Friend['record'] }) {
  const total = r.wins + r.draws + r.losses;
  const points = r.wins + r.draws / 2;
  return (
    <div className="text-right">
      <div className="text-sm font-bold text-white">{points} – {total - points}</div>
      <div className="text-[11px] text-[#888]">{total ? `${r.wins} thắng · ${r.draws} hòa · ${r.losses} thua` : 'Chưa đấu ván nào'}</div>
    </div>
  );
}

export default function Friends() {
  usePageMeta('Bạn bè', 'Kết bạn, mời bạn chơi cờ và xem tỉ số đối đầu.', '/friends');
  const { isGuest, user } = useAuth();
  const [chatWith, setChatWith] = useState<Friend | null>(null);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const navigate = useNavigate();
  const [data, setData] = useState<{ friends: Friend[]; incoming: Person[]; outgoing: Person[] }>({ friends: [], incoming: [], outgoing: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchUser[] | null>(null);
  const [inviting, setInviting] = useState<Friend | null>(null);
  const [tc, setTc] = useState<TimeControl>({ initial: 300, increment: 0 });
  const [color, setColor] = useState<'random' | 'w' | 'b'>('random');
  const [variant, setVariant] = useState<'standard' | 'chess960'>('standard');
  const [sent, setSent] = useState<string | null>(null);
  const [h2h, setH2h] = useState<{ friend: Friend; games: H2HGame[] } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await request<{ ok: boolean; error?: string; friends: Friend[]; incoming: Person[]; outgoing: Person[] }>('friends:list');
      if (!res.ok) throw new Error(res.error);
      setData({ friends: res.friends, incoming: res.incoming, outgoing: res.outgoing });
      setError('');
    } catch (err) {
      setError((err as Error).message || 'Không tải được danh sách bạn bè');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isGuest) return;
    void load();
    const socket = getSocket();
    const onChanged = () => void load();
    const onDeclined = ({ by }: { by: string }) => { setSent(null); setError(`${by} đã từ chối lời mời chơi`); };
    const loadUnread = () => request<{ ok: boolean; unread: Record<string, number> }>('chat:unread').then((res) => res.ok && setUnread(res.unread)).catch(() => {});
    void loadUnread();
    const onMessage = () => void loadUnread();
    const onConnect = () => { onChanged(); void loadUnread(); };
    socket.on('chat:message', onMessage);
    socket.on('friends:changed', onChanged);
    socket.on('friend:challenge-declined', onDeclined);
    socket.on('connect', onConnect);
    const timer = setInterval(onChanged, 30_000); // online status
    return () => { socket.off('friends:changed', onChanged); socket.off('friend:challenge-declined', onDeclined); socket.off('connect', onConnect); socket.off('chat:message', onMessage); clearInterval(timer); };
  }, [isGuest, load]);

  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return; }
    const timer = setTimeout(() => {
      request<{ ok: boolean; users: SearchUser[] }>('friends:search', { q }).then((res) => res.ok && setResults(res.users)).catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  const act = async (event: string, payload: Record<string, unknown>) => {
    const res = await request<{ ok: boolean; error?: string }>(event, payload).catch((err) => ({ ok: false, error: (err as Error).message }));
    if (!res.ok) setError(res.error || 'Thao tác thất bại');
    else setError('');
    await load();
    if (q.trim().length >= 2) request<{ ok: boolean; users: SearchUser[] }>('friends:search', { q }).then((r) => r.ok && setResults(r.users)).catch(() => {});
  };

  const invite = async () => {
    if (!inviting) return;
    const res = await request<{ ok: boolean; error?: string; activeGameId?: string }>('friends:challenge', { userId: inviting.id, ...tc, color, variant })
      .catch((err) => ({ ok: false, error: (err as Error).message, activeGameId: undefined }));
    if (!res.ok) {
      if (res.activeGameId) return navigate(`/online/game/${res.activeGameId}`);
      return setError(res.error || 'Không gửi được lời mời');
    }
    setSent(inviting.name);
    setInviting(null);
    setError('');
  };

  const openH2H = async (friend: Friend) => {
    const res = await request<{ ok: boolean; games: H2HGame[] }>('friends:h2h', { userId: friend.id }).catch(() => ({ ok: false, games: [] }));
    setH2h({ friend, games: res.ok ? res.games : [] });
  };

  if (isGuest) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-bg-card p-8 text-center">
        <Users className="mx-auto text-brand-primary" size={36} />
        <h1 className="mt-3 text-xl font-bold">Bạn bè</h1>
        <p className="mt-2 text-sm text-[#999]">Đăng nhập để kết bạn, mời bạn chơi và xem tỉ số đối đầu.</p>
        <Button variant="primary" className="mt-5" onClick={() => navigate('/login')}>Đăng nhập</Button>
      </div>
    );
  }

  const relationButton = (u: SearchUser) => {
    if (u.relation === 'friend') return <span className="text-xs text-[#a8ca82]">Đã là bạn</span>;
    if (u.relation === 'outgoing') return <Button variant="ghost" onClick={() => void act('friends:remove', { userId: u.id })}>Hủy lời mời</Button>;
    if (u.relation === 'incoming') return <Button variant="primary" icon={<Check size={15} />} onClick={() => void act('friends:respond', { userId: u.id, accept: true })}>Chấp nhận</Button>;
    return <Button variant="primary" icon={<UserPlus size={15} />} onClick={() => void act('friends:request', { userId: u.id })}>Kết bạn</Button>;
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header className="flex items-center gap-3">
        <Users className="text-brand-primary" />
        <div>
          <h1 className="text-2xl font-bold">Bạn bè</h1>
          <p className="text-sm text-[#999]">Kết bạn, mời chơi trực tiếp và xem tổng tỉ số giữa hai người.</p>
        </div>
      </header>

      {error && <div role="alert" className="rounded-lg border border-[#D9534F]/30 bg-[#D9534F]/10 px-3 py-2 text-sm text-[#ef8d89]">{error}</div>}
      {sent && <div className="flex items-center justify-between rounded-lg border border-brand-primary/30 bg-brand-primary/10 px-3 py-2 text-sm text-[#cfe6b4]">Đã gửi lời mời tới {sent}. Ván sẽ tự mở khi bạn ấy đồng ý.<button onClick={() => setSent(null)}><X size={16} /></button></div>}

      <section className="rounded-2xl border border-white/10 bg-bg-card p-4">
        <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-bg-dark px-3">
          <Search size={17} className="text-[#777]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên, tên đăng nhập hoặc email…" className="h-11 w-full bg-transparent text-sm outline-none" />
        </label>
        {results && (
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {results.length === 0 && <li className="py-3 text-sm text-[#888]">Không tìm thấy ai.</li>}
            {results.map((u) => (
              <li key={u.id} className="flex items-center gap-3 py-2.5">
                <Avatar p={u} />
                <button className="min-w-0 flex-1 truncate text-left text-sm font-semibold hover:underline" onClick={() => navigate(`/profile/${u.id}`)}>{u.name}</button>
                {relationButton(u)}
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.incoming.length > 0 && (
        <section className="rounded-2xl border border-brand-primary/25 bg-brand-primary/[0.05] p-4">
          <h2 className="mb-2 text-sm font-bold text-[#cfe6b4]">Lời mời kết bạn ({data.incoming.length})</h2>
          <ul className="space-y-2">
            {data.incoming.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <Avatar p={p} />
                <span className="flex-1 truncate text-sm font-semibold">{p.name}</span>
                <Button variant="primary" icon={<Check size={15} />} onClick={() => void act('friends:respond', { userId: p.id, accept: true })}>Đồng ý</Button>
                <Button variant="ghost" onClick={() => void act('friends:respond', { userId: p.id, accept: false })}>Từ chối</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-white/10 bg-bg-card p-4">
        <h2 className="mb-2 text-sm font-bold">Bạn bè ({data.friends.length})</h2>
        {loading ? <p className="py-6 text-center text-sm text-[#888]">Đang tải…</p> : data.friends.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#888]">Chưa có bạn nào. Tìm tên ở ô phía trên để kết bạn.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {data.friends.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 py-3">
                <Avatar p={f} />
                <div className="min-w-0 flex-1">
                  <button className="truncate text-sm font-semibold hover:underline" onClick={() => navigate(`/profile/${f.id}`)}>{f.name}</button>
                  <div className="text-[11px] text-[#888]">{f.playingGameId ? 'Đang chơi' : f.online ? 'Đang online' : 'Offline'}</div>
                </div>
                <button title="Xem lịch sử đối đầu" onClick={() => void openH2H(f)} className="rounded-lg px-2 py-1 hover:bg-white/[0.05]"><Score r={f.record} /></button>
                <div className="flex gap-1.5">
                  <Button variant="ghost" title="Nhắn tin" onClick={() => { setChatWith(f); setUnread((u) => ({ ...u, [f.id]: 0 })); }}>
                    <span className="relative inline-flex"><MessageCircle size={16} />{(unread[f.id] ?? 0) > 0 && <span className="absolute -right-2 -top-2 min-w-[16px] rounded-full bg-[#D9534F] px-1 text-center text-[10px] font-bold leading-4 text-white">{unread[f.id]}</span>}</span>
                  </Button>
                  <Button variant="primary" icon={<Swords size={15} />} disabled={!f.online || Boolean(f.playingGameId)} title={!f.online ? 'Bạn ấy đang offline' : undefined} onClick={() => setInviting(f)}>Mời chơi</Button>
                  <Button variant="ghost" title="Hủy kết bạn" onClick={() => { if (window.confirm(`Hủy kết bạn với ${f.name}?`)) void act('friends:remove', { userId: f.id }); }}><UserMinus size={16} /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {data.outgoing.length > 0 && (
          <div className="mt-3 border-t border-white/[0.06] pt-3">
            <h3 className="mb-1 text-xs font-semibold text-[#888]">Đang chờ đồng ý</h3>
            {data.outgoing.map((p) => (
              <div key={p.id} className="flex items-center gap-2 py-1 text-sm">
                <span className="flex-1 truncate">{p.name}</span>
                <Button variant="ghost" onClick={() => void act('friends:remove', { userId: p.id })}>Hủy</Button>
              </div>
            ))}
          </div>
        )}
      </section>

      {inviting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setInviting(null)}>
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-bg-card p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold">Mời {inviting.name} chơi</h2>
            <p className="mt-1 text-xs text-[#888]">Muốn chơi bàn cờ tự xếp? Tạo lời mời ở mục Chơi online rồi gửi link.</p>
            <div className="mt-4 grid grid-cols-4 gap-1.5">
              {PRESETS.map((p) => (
                <button key={tcKey(p)} onClick={() => setTc(p)} className={`rounded-lg border py-2 text-sm font-semibold ${tcKey(p) === tcKey(tc) ? 'border-brand-primary bg-brand-primary/15 text-[#cfe6b4]' : 'border-white/10 bg-bg-panel-light text-[#ccc]'}`}>{formatTimeControl(p)}</button>
              ))}
            </div>
            <div className="mt-3 flex gap-1.5">
              {([['random', 'Ngẫu nhiên'], ['w', 'Cầm Trắng'], ['b', 'Cầm Đen']] as const).map(([value, label]) => (
                <button key={value} onClick={() => setColor(value)} className={`flex-1 rounded-lg border py-2 text-sm ${color === value ? 'border-brand-primary bg-brand-primary/15 text-[#cfe6b4]' : 'border-white/10 bg-bg-panel-light text-[#ccc]'}`}>{label}</button>
              ))}
            </div>
            <div className="mt-3 flex gap-1.5">
              {([['standard', 'Cờ vua thường'], ['chess960', 'Chess960']] as const).map(([value, label]) => (
                <button key={value} onClick={() => setVariant(value)} className={`flex-1 rounded-lg border py-2 text-sm ${variant === value ? 'border-brand-primary bg-brand-primary/15 text-[#cfe6b4]' : 'border-white/10 bg-bg-panel-light text-[#ccc]'}`}>{label}</button>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setInviting(null)}>Hủy</Button>
              <Button variant="primary" icon={<Swords size={15} />} onClick={() => void invite()}>Gửi lời mời</Button>
            </div>
          </div>
        </div>
      )}

      {chatWith && user && <ChatPanel me={user.id} peer={data.friends.find((f) => f.id === chatWith.id) ?? chatWith} onClose={() => setChatWith(null)} />}

      {h2h && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setH2h(null)}>
          <div className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-bg-card p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Bạn vs {h2h.friend.name}</h2>
              <button onClick={() => setH2h(null)}><X size={18} /></button>
            </div>
            <div className="my-3 rounded-xl bg-bg-dark p-3"><Score r={h2h.friend.record} /></div>
            {h2h.games.length === 0 ? <p className="text-sm text-[#888]">Hai bạn chưa đấu ván online nào.</p> : (
              <ul className="divide-y divide-white/[0.06] text-sm">
                {h2h.games.map((g) => {
                  const won = g.result === (g.meWhite ? '1-0' : '0-1');
                  const draw = g.result === '1/2-1/2';
                  return (
                    <li key={g.id} className="flex items-center gap-2 py-2">
                      <span className={`w-14 rounded px-1.5 py-0.5 text-center text-xs font-bold ${draw ? 'bg-white/10 text-[#ccc]' : won ? 'bg-brand-primary/20 text-[#a8ca82]' : 'bg-[#D9534F]/15 text-[#ef8d89]'}`}>{draw ? 'Hòa' : won ? 'Thắng' : 'Thua'}</span>
                      <span className="flex-1 truncate">{g.meWhite ? 'Trắng' : 'Đen'} · {g.timeControl} · {g.termination}</span>
                      <span className="text-xs text-[#777]">{new Date(g.createdAt).toLocaleDateString('vi-VN')}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
