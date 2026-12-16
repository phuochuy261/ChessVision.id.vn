import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Register() {
  const { register, user, loading } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }
    if (password.length < 6) {
      setError('Mật khẩu phải có ít nhất 6 ký tự');
      return;
    }
    if (!/^[a-z0-9._]{3,20}$/.test(username)) {
      setError('Tên đăng nhập gồm 3–20 ký tự: chữ không dấu, số, dấu chấm hoặc gạch dưới');
      return;
    }

    setSubmitting(true);
    try {
      await register(name, email, password, username);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng ký thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg-dark px-4 py-8">
      <div className="ui-fade-in w-full max-w-[420px] rounded-2xl border border-white/[0.08] bg-bg-panel p-7 shadow-[0_24px_80px_rgba(0,0,0,.28)] sm:p-9">
        <div className="text-center mb-8">
          <h2 className="flex items-center justify-center gap-2.5 text-2xl font-bold tracking-tight text-white">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-primary text-base font-black text-[#151515]">C</span> ChessVision
          </h2>
          <p className="text-gray-400 mt-2">Đăng ký tài khoản mới</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Tên hiển thị</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-2.5 bg-bg-panel-light border border-border-dark rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-brand-primary transition-colors"
              placeholder="Nguyễn Văn A"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Tên đăng nhập</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
              className="w-full px-4 py-2.5 bg-bg-panel-light border border-border-dark rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-brand-primary transition-colors"
              placeholder="vd: huy2601"
              required
              minLength={3}
              maxLength={20}
              pattern="[a-z0-9._]{3,20}"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
            />
            <p className="mt-1 text-xs text-gray-500">Dùng để đăng nhập thay cho email. 3–20 ký tự: chữ không dấu, số, dấu chấm, gạch dưới.</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-2.5 bg-bg-panel-light border border-border-dark rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-brand-primary transition-colors"
              placeholder="email@example.com"
              required
              autoComplete="email"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Mật khẩu</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2.5 bg-bg-panel-light border border-border-dark rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-brand-primary transition-colors"
              placeholder="••••••••"
              required
              autoComplete="new-password"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Xác nhận mật khẩu</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-4 py-2.5 bg-bg-panel-light border border-border-dark rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-brand-primary transition-colors"
              placeholder="••••••••"
              required
              autoComplete="new-password"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-60 text-bg-dark font-bold rounded-lg transition-colors cursor-pointer mt-2"
          >
            {submitting ? 'Đang đăng ký...' : 'Đăng ký'}
          </button>
        </form>

        <p className="text-center text-gray-400 mt-6 text-sm">
          Đã có tài khoản?{' '}
          <Link to="/login" className="text-brand-primary hover:underline">
            Đăng nhập ngay
          </Link>
        </p>
      </div>
    </div>
  );
}
