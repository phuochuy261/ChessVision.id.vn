import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, getErrorMessage } from '../lib/api';

export default function ResetPassword() {
  const [params] = useSearchParams(); const navigate = useNavigate();
  const [password, setPassword] = useState(''); const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState(''); const [submitting, setSubmitting] = useState(false);
  const token = params.get('token') || '';
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== confirmPassword) return setError('Hai mật khẩu chưa trùng khớp');
    if (password.length < 6) return setError('Mật khẩu phải có ít nhất 6 ký tự');
    setError(''); setSubmitting(true);
    try { await api.post('/api/auth/reset-password', { token, password }); navigate('/login', { replace: true }); }
    catch (err) { setError(getErrorMessage(err, 'Không thể đặt lại mật khẩu')); }
    finally { setSubmitting(false); }
  };
  return <div className="flex min-h-screen items-center justify-center bg-[#181818] px-4">
    <div className="ui-fade-in w-full max-w-[420px] rounded-2xl border border-white/[0.08] bg-[#232323] p-7 shadow-[0_24px_80px_rgba(0,0,0,.28)] sm:p-9">
      <h1 className="text-2xl font-bold text-white">Tạo mật khẩu mới</h1>
      <p className="mt-2 text-sm text-[#999]">Liên kết chỉ dùng một lần và hết hạn sau 15 phút.</p>
      {!token ? <div className="mt-6 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">Liên kết không hợp lệ.</div> : <form onSubmit={submit} className="mt-7 space-y-5">
        {error && <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</div>}
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} autoComplete="new-password" placeholder="Mật khẩu mới" className="w-full rounded-lg border border-border-dark bg-bg-panel-light px-4 py-3 text-white outline-none transition focus:border-brand-primary" />
        <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={6} autoComplete="new-password" placeholder="Nhập lại mật khẩu" className="w-full rounded-lg border border-border-dark bg-bg-panel-light px-4 py-3 text-white outline-none transition focus:border-brand-primary" />
        <button disabled={submitting} className="w-full rounded-lg bg-brand-primary py-3 font-bold text-bg-dark transition hover:bg-brand-primary-hover disabled:opacity-60">{submitting ? 'Đang lưu...' : 'Đổi mật khẩu'}</button>
      </form>}
      <Link to="/login" className="mt-6 block text-center text-sm text-[#999] hover:text-white">Quay lại đăng nhập</Link>
    </div>
  </div>;
}
