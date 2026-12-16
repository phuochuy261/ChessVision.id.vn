import { BOARD_SQUARE_STYLES } from '../lib/boardThemes';
import { Link, useNavigate } from 'react-router-dom';
import { Chessboard } from 'react-chessboard';
import { BarChart3, Bot, Camera, Dices, Globe, LogIn, Moon, Sun, Swords, Trophy } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import Footer from '../components/layout/Footer';
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, usePageMeta } from '../lib/seo';
import LiveStats from '../components/ui/LiveStats';

const HERO_FEN = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5';

const FEATURES = [
  { icon: Globe, title: 'Chơi cờ vua online', text: 'Ghép trận nhanh theo thời gian (bullet, blitz, rapid) hoặc ghép ngẫu nhiên với người đang chờ. Đồng hồ do máy chủ giữ, có bù độ trễ mạng.', to: '/online' },
  { icon: Swords, title: 'Mời bạn bè bằng link', text: 'Tạo phòng, chọn màu quân và gửi link. Có thể xếp thế cờ riêng, chấp quân (chấp Hậu, chấp Xe) hoặc lấy thế cờ từ ảnh.', to: '/online' },
  { icon: Trophy, title: 'Đấu giải cờ vua', text: 'Tạo giải hệ Thụy Sĩ, vòng tròn hoặc Arena, đặt mật khẩu, tính hệ số phụ như chess-results. Vô địch nhận huy hiệu trên hồ sơ.', to: '/tournaments' },
  { icon: Dices, title: 'Cờ vua 960 (Chess960)', text: 'Biến thể Fischer Random: hàng quân sau xáo trộn ngẫu nhiên, không cần học khai cuộc. Chơi online hoặc mời bạn.', to: '/online' },
  { icon: Bot, title: 'Đấu với máy Stockfish', text: 'Năm mức độ từ người mới (~800) đến Stockfish 19 mạnh nhất, có premove và gợi ý nước đi khi tự luyện.', to: '/play/computer' },
  { icon: Camera, title: 'Nhận diện bàn cờ từ ảnh', text: 'Chụp hoặc dán ảnh bàn cờ, AI đọc ra thế cờ (FEN) để bạn phân tích hoặc chơi tiếp từ vị trí đó.', to: '/recognition' },
  { icon: BarChart3, title: 'Phân tích ván cờ', text: 'Đánh giá từng nước: nước hay, sai lầm, sai lầm nghiêm trọng, độ chính xác và biểu đồ lợi thế.', to: '/dashboard' },
];

const FAQ = [
  { q: 'ChessVision có miễn phí không?', a: 'Có. Mọi tính năng đều miễn phí. Bạn có thể chơi ngay với tư cách khách; đăng ký tài khoản để lưu lịch sử ván đấu, phân tích và nhận huy hiệu giải đấu.' },
  { q: 'Làm sao chơi cờ vua online với bạn bè?', a: 'Vào Chơi online, phần "Chơi với bạn bè", chọn thời gian và màu quân rồi bấm "Tạo link mời". Gửi link cho bạn, ván bắt đầu ngay khi bạn ấy chấp nhận.' },
  { q: 'Nhận diện bàn cờ từ ảnh hoạt động thế nào?', a: 'Tải lên hoặc dán (Ctrl+V) ảnh chụp màn hình bàn cờ 2D. Mô hình AI nhận ra từng quân và hướng bàn cờ, sau đó bạn chỉnh lại nếu cần và bắt đầu phân tích.' },
  { q: 'Có thể tổ chức giải cờ vua cho câu lạc bộ không?', a: 'Có. Tạo giải ở mục Đấu giải, chọn thể thức Thụy Sĩ, vòng tròn hoặc Arena, đặt mật khẩu để chỉ thành viên vào được. Bảng xếp hạng cập nhật trực tiếp với hệ số phụ Buchholz, Sonneborn-Berger.' },
];

export default function Landing() {
  usePageMeta(DEFAULT_TITLE, DEFAULT_DESCRIPTION, '/');
  const navigate = useNavigate();
  const { user, isGuest, continueAsGuest } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const signedIn = Boolean(user) || isGuest;

  const playNow = (to = '/online') => {
    if (!signedIn) continueAsGuest();
    navigate(to);
  };

  return (
    <div className="min-h-screen bg-bg-dark text-white">
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-bg-dark/95 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5" aria-label="ChessVision — trang chủ">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-primary text-lg font-black text-[#151515]">C</span>
            <span className="text-base font-bold tracking-tight text-white">ChessVision</span>
          </Link>
          <nav className="ml-6 hidden items-center gap-5 text-sm text-[#aaa] md:flex" aria-label="Điều hướng chính">
            <Link to="/online" onClick={(e) => { e.preventDefault(); playNow('/online'); }} className="hover:text-white">Chơi online</Link>
            <Link to="/tournaments" className="hover:text-white">Đấu giải</Link>
            <a href="#tinh-nang" className="hover:text-white">Tính năng</a>
            <a href="#hoi-dap" className="hover:text-white">Hỏi đáp</a>
            <Link to="/contact" className="hover:text-white">Liên hệ</Link>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={toggleTheme} className="nav-icon-button" aria-label="Đổi giao diện sáng/tối">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
            {signedIn ? (
              <Link to="/dashboard" className="rounded-xl bg-brand-primary px-4 py-2 text-sm font-bold text-[#151515] hover:brightness-110">Vào ứng dụng</Link>
            ) : (
              <Link to="/login" className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-sm font-semibold text-white hover:bg-white/[0.06]"><LogIn size={16} />Đăng nhập</Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="grid items-center gap-10 py-12 md:grid-cols-[1.1fr_1fr] md:py-20">
          <div>
            <div className="mb-3 text-xs font-semibold uppercase tracking-[.16em] text-[#a8ca82]">Nền tảng cờ vua tiếng Việt · miễn phí</div>
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl">
              Chơi cờ vua online, đấu giải và <span className="text-[#a8ca82]">nhận diện bàn cờ từ ảnh</span>
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#aaa]">
              Ghép trận với người chơi khác trong vài giây, mời bạn bè bằng link, tổ chức giải hệ Thụy Sĩ hay vòng tròn,
              đấu với Stockfish và phân tích mọi ván cờ — ngay trên trình duyệt, không cần cài đặt.
            </p>
            <LiveStats className="mt-5" />
            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" onClick={() => playNow('/online')} className="rounded-xl bg-brand-primary px-6 py-3 text-base font-extrabold text-[#151515] shadow-lg transition hover:-translate-y-0.5 hover:brightness-110">Chơi ngay</button>
              <button type="button" onClick={() => playNow('/play/computer')} className="rounded-xl border border-white/15 bg-white/[0.04] px-6 py-3 text-base font-bold text-white transition hover:bg-white/[0.08]">Đấu với máy</button>
            </div>
            {!signedIn && <p className="mt-3 text-xs text-[#777]">Không cần đăng ký — chơi ngay với tư cách khách. <Link to="/register" className="font-semibold text-[#a8ca82] hover:underline">Tạo tài khoản</Link> để lưu lịch sử.</p>}
          </div>
          <div className="mx-auto w-full max-w-[440px] overflow-hidden rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,.35)] ring-1 ring-white/10">
            <Chessboard options={{ id: 'landing-board', position: HERO_FEN, allowDragging: false, animationDurationInMs: 0, ...BOARD_SQUARE_STYLES, boardStyle: { width: '100%', aspectRatio: '1 / 1' } }} />
          </div>
        </section>

        <section id="tinh-nang" aria-labelledby="features-title" className="scroll-mt-20 py-10">
          <h2 id="features-title" className="text-2xl font-bold text-white">Mọi thứ bạn cần để chơi và tiến bộ</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text, to }) => (
              <a key={title} href={to} onClick={(e) => { e.preventDefault(); playNow(to); }} className="group rounded-2xl border border-white/[0.08] bg-bg-panel p-5 transition hover:-translate-y-0.5 hover:border-brand-primary/50">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-primary/15 text-[#a8ca82]"><Icon size={20} /></span>
                <h3 className="mt-3 text-base font-bold text-white">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#999]">{text}</p>
              </a>
            ))}
          </div>
        </section>

        <section aria-labelledby="start-title" className="py-10">
          <h2 id="start-title" className="text-2xl font-bold text-white">Bắt đầu trong 3 bước</h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {[
              ['Mở ChessVision', 'Bấm "Chơi ngay" — không cần tải ứng dụng hay đăng ký.'],
              ['Chọn cách chơi', 'Ghép trận nhanh, ghép ngẫu nhiên, mời bạn bằng link hoặc vào một giải đấu.'],
              ['Phân tích & tiến bộ', 'Sau ván, xem đánh giá từng nước để biết mình sai ở đâu.'],
            ].map(([title, text], i) => (
              <li key={title} className="rounded-2xl border border-white/[0.08] bg-bg-panel p-5">
                <span className="text-sm font-extrabold text-[#a8ca82]">Bước {i + 1}</span>
                <h3 className="mt-1 font-bold text-white">{title}</h3>
                <p className="mt-1 text-sm text-[#999]">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="hoi-dap" aria-labelledby="faq-title" className="scroll-mt-20 py-10">
          <h2 id="faq-title" className="text-2xl font-bold text-white">Câu hỏi thường gặp</h2>
          <div className="mt-6 space-y-3">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="group rounded-2xl border border-white/[0.08] bg-bg-panel p-5 open:border-brand-primary/40">
                <summary className="cursor-pointer list-none font-bold text-white">{q}</summary>
                <p className="mt-2 text-sm leading-relaxed text-[#aaa]">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="my-10 rounded-2xl border border-brand-primary/35 bg-gradient-to-r from-brand-primary/15 to-transparent p-6 text-center sm:p-10">
          <h2 className="text-2xl font-bold text-white">Sẵn sàng cho ván cờ tiếp theo?</h2>
          <p className="mt-2 text-sm text-[#aaa]">Có người đang chờ ghép trận ngay lúc này.</p>
          <button type="button" onClick={() => playNow('/online')} className="mt-5 rounded-xl bg-brand-primary px-7 py-3 font-extrabold text-[#151515] hover:brightness-110">Chơi ngay miễn phí</button>
        </section>
        <Footer />
      </main>
    </div>
  );
}
