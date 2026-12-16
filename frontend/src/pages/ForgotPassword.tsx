import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getErrorMessage } from '../lib/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [resetUrl, setResetUrl] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setSubmitting(true);
    try {
      const response = await api.post('/api/auth/forgot-password', { email });
      setMessage(response.data.message); setResetUrl(response.data.data?.resetUrl || '');
    } catch (err) { setError(getErrorMessage(err, 'Không thể tạo yêu cầu đặt lại mật khẩu')); }
    finally { setSubmitting(false); }
  };

  return <div className="flex min-h-screen items-center justify-center bg-bg-dark px-4">
    <div className="ui-fade-in w-full max-w-[420px] rounded-2xl border border-white/[0.08] bg-bg-panel p-7 shadow-[0_24px_80px_rgba(0,0,0,.28)] sm:p-9">
      <h1 className="text-2xl font-bold text-white">Đặt lại mật khẩu</h1>
      <p className="mt-2 text-sm text-[#999]">Nhập email đã đăng ký với ChessVision.</p>
      <form onSubmit={submit} className="mt-7 space-y-5">
        {error && <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</div>}
        {message && <div className="rounded-lg border border-brand-primary/30 bg-brand-primary/10 px-3 py-2 text-sm text-[#b6d58f]">{message}</div>}
        <div><label className="mb-2 block text-sm font-medium text-gray-300">Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" className="w-full rounded-lg border border-border-dark bg-bg-panel-light px-4 py-3 text-white outline-none transition focus:border-brand-primary" /></div>
        <button disabled={submitting} className="w-full rounded-lg bg-brand-primary py-3 font-bold text-bg-dark transition hover:bg-brand-primary-hover disabled:opacity-60">{submitting ? 'Đang xử lý...' : 'Tạo liên kết đặt lại'}</button>
      </form>
      {resetUrl && <a href={resetUrl} className="mt-4 block rounded-lg border border-white/10 px-3 py-2 text-center text-sm font-medium text-brand-primary hover:bg-white/5">Mở liên kết đặt lại mật khẩu</a>}
      <Link to="/login" className="mt-6 block text-center text-sm text-[#999] hover:text-white">Quay lại đăng nhập</Link>
    </div>
  </div>;
}
