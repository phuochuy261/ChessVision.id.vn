import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { login, user, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#181818] px-4">
      <div className="ui-fade-in w-full max-w-[420px] rounded-2xl border border-white/[0.08] bg-[#232323] p-7 shadow-[0_24px_80px_rgba(0,0,0,.28)] sm:p-9">
        <div className="text-center mb-8">
          <h2 className="flex items-center justify-center gap-2.5 text-2xl font-bold tracking-tight text-white">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#7FA650] text-base font-black text-[#151515]">C</span> ChessEval
          </h2>
          <p className="mt-2 text-sm text-[#888]">Đăng nhập để tiếp tục không gian phân tích</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div className="text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 bg-bg-panel-light border border-border-dark rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-brand-primary transition-colors"
              placeholder="nhap-email@example.com"
              required
              autoComplete="email"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="block text-sm font-medium text-gray-300">Mật khẩu</label>
              <Link to="/forgot-password" className="text-xs font-medium text-brand-primary hover:underline">
                Quên mật khẩu?
              </Link>
            </div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 bg-bg-panel-light border border-border-dark rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-brand-primary transition-colors"
              placeholder="••••••••"
              required
              autoComplete="current-password"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-60 text-bg-dark font-bold rounded-lg transition-colors cursor-pointer"
          >
            {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>
        </form>

        <p className="text-center text-gray-400 mt-6 text-sm">
          Chưa có tài khoản?{' '}
          <Link to="/register" className="text-brand-primary hover:underline">
            Đăng ký ngay
          </Link>
        </p>
      </div>
    </div>
  );
}
