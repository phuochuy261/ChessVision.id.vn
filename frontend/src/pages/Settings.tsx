import { useEffect, useState } from 'react';
import { LockKeyhole, Moon, Save, Sun, UserRound } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function SettingsPage() {
  const { user, updateLocalUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [name, setName] = useState(user?.name || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [profileMessage, setProfileMessage] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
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
    <div><div className="text-xs font-semibold uppercase tracking-[.16em] text-[#7FA650]">Tài khoản</div><h1 className="mt-1 text-2xl font-bold text-white">Cài đặt</h1><p className="mt-1 text-sm text-[#888]">Quản lý hồ sơ, mật khẩu và giao diện ChessVision.</p></div>
    <section className={panel}><div className="mb-5 flex items-center gap-3"><UserRound className="text-[#9fc47a]"/><div><h2 className="font-bold text-white">Thông tin cá nhân</h2><p className="text-xs text-[#888]">Email không thể thay đổi tại đây.</p></div></div>
      <form onSubmit={saveProfile} className="grid gap-4 sm:grid-cols-2"><label className="text-sm text-[#bbb]">Tên hiển thị<input value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={80} required className={input}/></label><label className="text-sm text-[#bbb]">Email<input value={user?.email || ''} disabled className={`${input} opacity-60`}/></label><label className="text-sm text-[#bbb] sm:col-span-2">URL ảnh đại diện<input value={avatarUrl} onChange={e => setAvatarUrl(e.target.value)} maxLength={500} placeholder="https://..." className={input}/></label><div className="flex items-center justify-between gap-3 sm:col-span-2"> <span className="text-xs text-[#9fc47a]">{profileMessage}</span><button disabled={savingProfile} className="inline-flex items-center gap-2 rounded-xl bg-[#7FA650] px-4 py-2.5 text-sm font-bold text-[#171717] disabled:opacity-60"><Save size={16}/>{savingProfile ? 'Đang lưu...' : 'Lưu thay đổi'}</button></div></form>
    </section>
    <section className={panel}><div className="mb-5 flex items-center gap-3"><LockKeyhole className="text-[#9fc47a]"/><div><h2 className="font-bold text-white">Đổi mật khẩu</h2><p className="text-xs text-[#888]">Bạn cần nhập đúng mật khẩu hiện tại.</p></div></div>
      <form onSubmit={changePassword} className="space-y-4"><label className="block text-sm text-[#bbb]">Mật khẩu hiện tại<input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required autoComplete="current-password" className={input}/></label><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm text-[#bbb]">Mật khẩu mới<input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required minLength={6} autoComplete="new-password" className={input}/></label><label className="text-sm text-[#bbb]">Nhập lại mật khẩu mới<input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required minLength={6} autoComplete="new-password" className={input}/></label></div><div className="flex items-center justify-between gap-3"><span className="text-xs text-[#9fc47a]">{passwordMessage}</span><button disabled={savingPassword} className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10 disabled:opacity-60">{savingPassword ? 'Đang đổi...' : 'Đổi mật khẩu'}</button></div></form>
    </section>
    <section className={panel}><h2 className="font-bold text-white">Giao diện</h2><p className="mt-1 text-xs text-[#888]">Lựa chọn được lưu trên thiết bị này.</p><div className="mt-4 grid max-w-md grid-cols-2 gap-3"><button onClick={() => setTheme('dark')} className={`flex items-center gap-3 rounded-xl border p-4 text-left ${theme === 'dark' ? 'border-[#7FA650] bg-[#7FA650]/10' : 'border-white/10'}`}><Moon size={19}/><span className="text-sm font-semibold">Tối</span></button><button onClick={() => setTheme('light')} className={`flex items-center gap-3 rounded-xl border p-4 text-left ${theme === 'light' ? 'border-[#7FA650] bg-[#7FA650]/10' : 'border-white/10'}`}><Sun size={19}/><span className="text-sm font-semibold">Sáng</span></button></div></section>
  </div>;
}
