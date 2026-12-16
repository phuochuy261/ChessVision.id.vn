import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AtSign, Crown, LockKeyhole, Moon, MousePointerClick, Move, Save, Sun, UserRound, Volume2, VolumeX, Zap } from 'lucide-react';
import { resetBoardSizes, setBoardPrefs, useBoardPrefs, type MoveMode } from '../lib/boardPrefs';
import { playSound } from '../lib/sound';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function SettingsPage() {
  const { user, updateLocalUser } = useAuth();
  const prefs = useBoardPrefs();
  const [sizeMessage, setSizeMessage] = useState('');
  const { theme, setTheme } = useTheme();
  const [name, setName] = useState(user?.name || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [profileMessage, setProfileMessage] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [username, setUsername] = useState('');
  const [usernameMessage, setUsernameMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingUsername, setSavingUsername] = useState(false);
  useEffect(() => { setUsername(user?.username || ''); }, [user?.username]);
  const saveUsername = async (event: React.FormEvent) => {
    event.preventDefault(); setUsernameMessage(null); setSavingUsername(true);
    try { const response = await api.patch('/api/auth/username', { username }); updateLocalUser(response.data.data.user); setUsernameMessage({ ok: true, text: 'Đã lưu. Từ giờ bạn có thể đăng nhập bằng tên này.' }); }
    catch (error) { setUsernameMessage({ ok: false, text: getErrorMessage(error, 'Không thể lưu tên đăng nhập') }); }
    finally { setSavingUsername(false); }
  };
  const [savingPassword, setSavingPassword] = useState(false);
  useEffect(() => { setName(user?.name || ''); setAvatarUrl(user?.avatarUrl || ''); }, [user]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault(); setProfileMessage(''); setSavingProfile(true);
    try { const response = await api.patch('/api/auth/profile', { name, avatarUrl }); updateLocalUser(response.data.data.user); setProfileMessage('Đã lưu thông tin cá nhân.'); }
    catch (error) { setProfileMessage(getErrorMessage(error, 'Không thể lưu thông tin')); }
    finally { setSavingProfile(false); }
  };
  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault(); setPasswordMessage('');
    if (newPassword !== confirmPassword) return setPasswordMessage('Hai mật khẩu mới chưa trùng khớp.');
    setSavingPassword(true);
    try { await api.post('/api/auth/change-password', { currentPassword, newPassword }); setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setPasswordMessage('Đổi mật khẩu thành công.'); }
    catch (error) { setPasswordMessage(getErrorMessage(error, 'Không thể đổi mật khẩu')); }
    finally { setSavingPassword(false); }
  };

  const panel = 'rounded-2xl border border-white/[0.08] bg-[#232323] p-5 sm:p-6';
  const input = 'mt-2 w-full rounded-xl border border-white/10 bg-[#181818] px-4 py-3 text-sm text-white outline-none transition focus:border-[#7FA650]/70 focus:ring-2 focus:ring-[#7FA650]/10';
  return <div className="ui-fade-in mx-auto max-w-4xl space-y-6">
    <div><div className="text-xs font-semibold uppercase tracking-[.16em] text-[#7FA650]">Cài đặt</div><h1 className="mt-1 text-2xl font-bold text-white">Cài đặt</h1><p className="mt-1 text-sm text-[#888]">Bàn cờ, âm thanh, giao diện{user ? ', hồ sơ và mật khẩu' : ''}.</p></div>
    <section className={panel}><div className="mb-5 flex items-center gap-3"><Crown className="text-[#9fc47a]"/><div><h2 className="font-bold text-white">Bàn cờ</h2><p className="text-xs text-[#888]">Áp dụng cho chơi với máy, chơi online và phân tích. Lưu trên thiết bị này.</p></div></div>
      <div className="text-sm font-semibold text-[#ddd]">Cách di chuyển quân</div>
      <div className="mt-2 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Cách di chuyển quân">
        {([
          { id: 'drag', title: 'Kéo thả', text: 'Giữ quân cờ, kéo đến ô cần đi rồi thả.', icon: Move },
          { id: 'click', title: 'Nhấp chuột', text: 'Nhấp vào quân để hiện các chấm, nhấp chấm để đi.', icon: MousePointerClick },
          { id: 'both', title: 'Cả hai', text: 'Kéo thả hoặc nhấp đều được (như Chess.com).', icon: Zap },
        ] as Array<{ id: MoveMode; title: string; text: string; icon: typeof Move }>).map(({ id, title, text, icon: Icon }) => (
          <button key={id} type="button" role="radio" aria-checked={prefs.moveMode === id} onClick={() => setBoardPrefs({ moveMode: id })} className={`rounded-xl border p-4 text-left transition ${prefs.moveMode === id ? 'border-[#7FA650] bg-[#7FA650]/10' : 'border-white/10 hover:border-white/20'}`}>
            <div className="flex items-center gap-2 text-sm font-semibold text-white"><Icon size={17} className="text-[#9fc47a]"/>{title}</div>
            <p className="mt-1.5 text-xs leading-5 text-[#888]">{text}</p>
          </button>
        ))}
      </div>
      <div className="mt-5 divide-y divide-white/[0.06] rounded-xl border border-white/10">
        <label className="flex cursor-pointer items-center justify-between gap-4 p-4">
          <span><span className="flex items-center gap-2 text-sm font-semibold text-white">{prefs.sound ? <Volume2 size={16}/> : <VolumeX size={16}/>}Âm thanh</span><span className="mt-0.5 block text-xs text-[#888]">Tiếng đi quân, ăn quân, chiếu, nhập thành, hết giờ.</span></span>
          <span className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#7FA650]" checked={prefs.sound} onChange={(e) => setBoardPrefs({ sound: e.target.checked })}/></span>
        </label>
          <div className="flex flex-wrap gap-2 px-4 py-3">
            {([['move', 'self', 'Mình đi'], ['move', 'opponent', 'Đối thủ đi'], ['premove', 'self', 'Đi trước'], ['capture', 'self', 'Ăn quân'], ['check', 'self', 'Chiếu'], ['checkmate', 'self', 'Chiếu hết'], ['start', 'self', 'Bắt đầu'], ['end', 'self', 'Kết thúc'], ['warning', 'self', 'Bỏ vua']] as const).map(([kind, side, label]) => (
              <button key={label} type="button" onClick={() => playSound(kind, true, side)} className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-[#bbb] hover:bg-white/[0.06]">▶ {label}</button>
            ))}
          </div>
        <label className="flex cursor-pointer items-center justify-between gap-4 p-4">
          <span><span className="text-sm font-semibold text-white">Premove (đi trước)</span><span className="mt-0.5 block text-xs text-[#888]">Đặt sẵn nước đi trong lượt đối thủ (chơi online và chơi với máy); nước đi tự thực hiện ngay khi đến lượt bạn. Chuột phải để hủy. Mặc định: bật.</span></span>
          <input type="checkbox" className="h-5 w-5 accent-[#7FA650]" checked={prefs.premove} onChange={(e) => setBoardPrefs({ premove: e.target.checked })}/>
        </label>
        <div className="flex items-center justify-between gap-4 p-4">
          <span><span className="text-sm font-semibold text-white">Kích thước bàn cờ</span><span className="mt-0.5 block text-xs text-[#888]">{sizeMessage || 'Kéo góc dưới phải của bàn cờ để đổi. Nhấp đúp góc đó để về mặc định.'}</span></span>
          <button type="button" onClick={() => { resetBoardSizes(); setSizeMessage('Đã đưa mọi bàn cờ về kích thước mặc định (vừa khít màn hình).'); }} className="shrink-0 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-xs font-bold text-white hover:bg-white/10">Về mặc định</button>
        </div>
      </div>
    </section>
    {!user && <section className={`${panel} flex flex-col justify-between gap-3 sm:flex-row sm:items-center`}><div><h2 className="font-bold text-white">Tài khoản</h2><p className="mt-1 text-xs text-[#888]">Đăng nhập để đổi tên hiển thị, mật khẩu và lưu lịch sử ván đấu.</p></div><Link to="/login" className="rounded-xl bg-[#7FA650] px-4 py-2.5 text-center text-sm font-bold text-[#171717]">Đăng nhập / Đăng ký</Link></section>}
    {user && <section className={panel}><div className="mb-5 flex items-center gap-3"><UserRound className="text-[#9fc47a]"/><div><h2 className="font-bold text-white">Thông tin cá nhân</h2><p className="text-xs text-[#888]">Email không thể thay đổi tại đây.</p></div></div>
      <form onSubmit={saveProfile} className="grid gap-4 sm:grid-cols-2"><label className="text-sm text-[#bbb]">Tên hiển thị<input value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={80} required className={input}/></label><label className="text-sm text-[#bbb]">Email<input value={user?.email || ''} disabled className={`${input} opacity-60`}/></label><label className="text-sm text-[#bbb] sm:col-span-2">URL ảnh đại diện<input value={avatarUrl} onChange={e => setAvatarUrl(e.target.value)} maxLength={500} placeholder="https://..." className={input}/></label><div className="flex items-center justify-between gap-3 sm:col-span-2"> <span className="text-xs text-[#9fc47a]">{profileMessage}</span><button disabled={savingProfile} className="inline-flex items-center gap-2 rounded-xl bg-[#7FA650] px-4 py-2.5 text-sm font-bold text-[#171717] disabled:opacity-60"><Save size={16}/>{savingProfile ? 'Đang lưu...' : 'Lưu thay đổi'}</button></div></form>
    </section>}
    {user && <section className={panel}><div className="mb-5 flex items-center gap-3"><AtSign className="text-[#9fc47a]"/><div><h2 className="font-bold text-white">Tên đăng nhập</h2><p className="text-xs text-[#888]">{user.username ? 'Đăng nhập bằng tên này hoặc bằng email đều được.' : 'Bạn chưa có tên đăng nhập — đặt một tên để đăng nhập nhanh hơn thay vì gõ email.'}</p></div></div>
      <form onSubmit={saveUsername} className="flex flex-col gap-3 sm:flex-row sm:items-end"><label className="flex-1 text-sm text-[#bbb]">Tên đăng nhập<input value={username} onChange={e => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))} minLength={3} maxLength={20} pattern="[a-z0-9._]{3,20}" required placeholder="vd: huy2601" autoComplete="username" autoCapitalize="none" spellCheck={false} className={input}/></label><button disabled={savingUsername || username === (user.username || '')} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#7FA650] px-4 py-2.5 text-sm font-bold text-[#171717] disabled:opacity-60"><Save size={16}/>{savingUsername ? 'Đang lưu...' : user.username ? 'Đổi tên' : 'Đặt tên'}</button></form>
      <p className="mt-2 text-xs text-[#777]">3–20 ký tự: chữ không dấu, số, dấu chấm hoặc gạch dưới.</p>
      {usernameMessage && <p className={`mt-2 text-xs ${usernameMessage.ok ? 'text-[#9fc47a]' : 'text-[#ef8d89]'}`}>{usernameMessage.text}</p>}
    </section>}
    {user && <section className={panel}><div className="mb-5 flex items-center gap-3"><LockKeyhole className="text-[#9fc47a]"/><div><h2 className="font-bold text-white">Đổi mật khẩu</h2><p className="text-xs text-[#888]">Bạn cần nhập đúng mật khẩu hiện tại.</p></div></div>
      <form onSubmit={changePassword} className="space-y-4"><label className="block text-sm text-[#bbb]">Mật khẩu hiện tại<input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required autoComplete="current-password" className={input}/></label><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm text-[#bbb]">Mật khẩu mới<input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required minLength={6} autoComplete="new-password" className={input}/></label><label className="text-sm text-[#bbb]">Nhập lại mật khẩu mới<input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required minLength={6} autoComplete="new-password" className={input}/></label></div><div className="flex items-center justify-between gap-3"><span className="text-xs text-[#9fc47a]">{passwordMessage}</span><button disabled={savingPassword} className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10 disabled:opacity-60">{savingPassword ? 'Đang đổi...' : 'Đổi mật khẩu'}</button></div></form>
    </section>}
    <section className={panel}><h2 className="font-bold text-white">Giao diện</h2><p className="mt-1 text-xs text-[#888]">Lựa chọn được lưu trên thiết bị này.</p><div className="mt-4 grid max-w-md grid-cols-2 gap-3"><button onClick={() => setTheme('dark')} className={`flex items-center gap-3 rounded-xl border p-4 text-left ${theme === 'dark' ? 'border-[#7FA650] bg-[#7FA650]/10' : 'border-white/10'}`}><Moon size={19}/><span className="text-sm font-semibold">Tối</span></button><button onClick={() => setTheme('light')} className={`flex items-center gap-3 rounded-xl border p-4 text-left ${theme === 'light' ? 'border-[#7FA650] bg-[#7FA650]/10' : 'border-white/10'}`}><Sun size={19}/><span className="text-sm font-semibold">Sáng</span></button></div></section>
  </div>;
}
