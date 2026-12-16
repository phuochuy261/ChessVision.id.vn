import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const inputClass =
  'w-full px-4 py-3 bg-bg-panel-light border border-border-dark rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20 transition-colors';

export default function Login() {
  const { login, user, loading, continueAsGuest } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/dashboard';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  const playAsGuest = () => {
    continueAsGuest();
    navigate(redirectTo, { replace: true });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg-dark px-4 py-8">
      <div className="ui-fade-in w-full max-w-[420px] rounded-2xl border border-white/[0.08] bg-bg-panel p-7 shadow-[0_24px_80px_rgba(0,0,0,.28)] sm:p-9">
        <div className="text-center mb-8">
          <h1 className="flex items-center justify-center gap-2.5 text-2xl font-bold tracking-tight text-white">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-primary text-base font-black text-[#151515]">C</span> ChessVision
          </h1>
          <p className="mt-2 text-sm text-[#888]">Đăng nhập để lưu lịch sử ván đấu và phân tích</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5" noValidate={false}>
          {error && (
            <div role="alert" className="text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-gray-300 mb-2">Email hoặc tên đăng nhập</label>
            <input
              id="login-email"
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
              placeholder="email@example.com hoặc tên đăng nhập"
              required
              autoFocus
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>

          <div>
            <label htmlFor="login-password" className="mb-2 block text-sm font-medium text-gray-300">Mật khẩu</label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputClass} pr-11`}
                placeholder="••••••••"
                required
                autoComplete="current-password"
              />
              {/* tabIndex -1: Tab goes email → password → submit, like popular chess sites */}
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center text-gray-500 transition hover:text-white"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-60 text-bg-dark font-bold rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#232323]"
          >
            {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>

          <div className="text-right">
            <Link to="/forgot-password" className="text-xs font-medium text-brand-primary hover:underline">
              Quên mật khẩu?
            </Link>
          </div>
        </form>

        <div className="my-6 flex items-center gap-3 text-[11px] uppercase tracking-[.14em] text-[#666]">
          <span className="h-px flex-1 bg-white/[0.08]" />hoặc<span className="h-px flex-1 bg-white/[0.08]" />
        </div>

        <button
          type="button"
          onClick={playAsGuest}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] py-3 text-sm font-semibold text-white transition hover:border-white/20 hover:bg-white/[0.08] cursor-pointer"
        >
          <UserRound size={17} /> Tiếp tục với tư cách khách
        </button>
        <p className="mt-2 text-center text-[11px] leading-4 text-[#777]">
          Khách vẫn chơi, phân tích và nhận diện ảnh được, nhưng không lưu lịch sử.
        </p>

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
