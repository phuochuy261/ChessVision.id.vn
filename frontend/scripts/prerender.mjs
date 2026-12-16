/**
 * Post-build SEO step (runs after `vite build`).
 *
 * The app is a client-rendered SPA, so the HTML Cloudflare serves is an empty
 * <div id="root">. For the public pages this writes a copy of dist/index.html
 * with that page's title / description / canonical URL and a plain-HTML
 * version of its content inside #root, so search engines (and link previews)
 * see real text immediately. React replaces it when the app mounts.
 *
 * dist/index.html is also Cloudflare's fallback for every other route, so the
 * static block carries its path and an inline script drops it on other URLs.
 *
 * Also writes dist/sitemap.xml.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = 'https://chessvision.id.vn';
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const template = readFileSync(join(dist, 'index.html'), 'utf8');

const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const FAQ = [
  ['ChessVision có miễn phí không?', 'Có. Mọi tính năng đều miễn phí. Bạn có thể chơi ngay với tư cách khách; đăng ký tài khoản để lưu lịch sử ván đấu, phân tích và nhận huy hiệu giải đấu.'],
  ['Làm sao chơi cờ vua online với bạn bè?', 'Vào Chơi online, phần "Chơi với bạn bè", chọn thời gian và màu quân rồi bấm "Tạo link mời". Gửi link cho bạn, ván bắt đầu ngay khi bạn ấy chấp nhận.'],
  ['Nhận diện bàn cờ từ ảnh hoạt động thế nào?', 'Tải lên hoặc dán (Ctrl+V) ảnh chụp màn hình bàn cờ 2D. Mô hình AI nhận ra từng quân và hướng bàn cờ, sau đó bạn chỉnh lại nếu cần và bắt đầu phân tích.'],
  ['Có thể tổ chức giải cờ vua cho câu lạc bộ không?', 'Có. Tạo giải ở mục Đấu giải, chọn thể thức Thụy Sĩ, vòng tròn hoặc Arena, đặt mật khẩu để chỉ thành viên vào được. Bảng xếp hạng cập nhật trực tiếp với hệ số phụ Buchholz, Sonneborn-Berger.'],
];

const NAV = `<nav><a href="/">Trang chủ</a> · <a href="/online">Chơi cờ vua online</a> · <a href="/tournaments">Đấu giải</a> · <a href="/play/computer">Đấu với máy</a> · <a href="/recognition">Nhận diện bàn cờ từ ảnh</a> · <a href="/contact">Liên hệ</a></nav>`;

const PAGES = [
  {
    path: '/',
    title: 'ChessVision — Chơi cờ vua online, đấu giải & nhận diện bàn cờ từ ảnh',
    description: 'Chơi cờ vua online miễn phí với bạn bè hoặc người lạ, đấu giải Thụy Sĩ / vòng tròn / Arena, Chess960, đấu với Stockfish, phân tích ván cờ và nhận diện bàn cờ từ ảnh bằng AI.',
    priority: '1.0',
    body: `
      <h1>Chơi cờ vua online, đấu giải và nhận diện bàn cờ từ ảnh</h1>
      <p>ChessVision là nền tảng cờ vua tiếng Việt miễn phí: ghép trận với người chơi khác trong vài giây, mời bạn bè bằng link, tổ chức giải hệ Thụy Sĩ hay vòng tròn, đấu với Stockfish và phân tích mọi ván cờ ngay trên trình duyệt, không cần cài đặt.</p>
      <p><a href="/online">Chơi ngay</a></p>
      <h2>Tính năng</h2>
      <ul>
        <li><h3>Chơi cờ vua online</h3><p>Ghép trận nhanh theo thời gian (bullet, blitz, rapid) hoặc ghép ngẫu nhiên với người đang chờ. Đồng hồ do máy chủ giữ, có bù độ trễ mạng.</p></li>
        <li><h3>Mời bạn bè bằng link</h3><p>Tạo phòng, chọn màu quân và gửi link. Có thể xếp thế cờ riêng, chấp quân (chấp Hậu, chấp Xe) hoặc lấy thế cờ từ ảnh.</p></li>
        <li><h3>Đấu giải cờ vua</h3><p>Tạo giải hệ Thụy Sĩ, vòng tròn hoặc Arena, đặt mật khẩu, tính hệ số phụ như chess-results. Vô địch nhận huy hiệu trên hồ sơ.</p></li>
        <li><h3>Cờ vua 960 (Chess960)</h3><p>Biến thể Fischer Random: hàng quân sau xáo trộn ngẫu nhiên, không cần học khai cuộc.</p></li>
        <li><h3>Đấu với máy Stockfish</h3><p>Năm mức độ từ người mới (~800) đến Stockfish 18 mạnh nhất, có premove và gợi ý nước đi.</p></li>
        <li><h3>Nhận diện bàn cờ từ ảnh</h3><p>Chụp hoặc dán ảnh bàn cờ, AI đọc ra thế cờ (FEN) để phân tích hoặc chơi tiếp.</p></li>
        <li><h3>Phân tích ván cờ</h3><p>Đánh giá từng nước: nước hay, sai lầm, sai lầm nghiêm trọng, độ chính xác và biểu đồ lợi thế.</p></li>
      </ul>
      <h2>Câu hỏi thường gặp</h2>
      ${FAQ.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('\n      ')}`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  },
  {
    path: '/tournaments',
    title: 'Đấu giải cờ vua online — ChessVision',
    description: 'Tạo và tham gia giải cờ vua online miễn phí: hệ Thụy Sĩ, vòng tròn, Arena. Đặt mật khẩu cho giải, bảng xếp hạng trực tiếp với hệ số phụ Buchholz, Sonneborn-Berger.',
    priority: '0.8',
    body: `
      <h1>Đấu giải cờ vua online</h1>
      <p>Tạo giải cờ vua cho câu lạc bộ, lớp học hoặc nhóm bạn. Chọn thể thức Thụy Sĩ, vòng tròn hoặc Arena, số ván và thời gian mỗi ván. Thắng 1 điểm, hòa ½, thua 0.</p>
      <h2>Thể thức</h2>
      <ul>
        <li><b>Hệ Thụy Sĩ</b>: ghép cặp theo điểm, không gặp lại đối thủ cũ; hệ số phụ Buchholz Cut 1, Buchholz, Sonneborn-Berger.</li>
        <li><b>Vòng tròn</b>: mỗi người gặp tất cả những người còn lại (bảng Berger).</li>
        <li><b>Arena</b>: đấu liên tục trong thời gian định trước, ai xong ván được ghép ngay với người khác.</li>
      </ul>
      <p>Giải có thể đặt mật khẩu: ai cũng thấy tên giải nhưng chỉ người có mật khẩu mới vào được. Người vô địch nhận huy hiệu trên hồ sơ.</p>`,
  },
  {
    path: '/openings',
    title: 'Học khai cuộc cờ vua — Tây Ban Nha, Sicilia Rồng, Con Nhím, Najdorf | ChessVision',
    description: 'Học và luyện hơn 100 biến khai cuộc cờ vua miễn phí: Tây Ban Nha (Ruy Lopez), Sicilia biến Rồng, Con Nhím, Najdorf, Phòng thủ Pháp, Caro-Kann, Gambit Hậu, Ấn Độ cổ Vua, Grünfeld...',
    priority: '0.8',
    body: `
      <h1>Học khai cuộc cờ vua</h1>
      <p>Xem từng nước kèm ý tưởng, rồi tự đi lại các nước của bên Trắng hoặc Đen — hệ thống sẽ đi nước còn lại và báo ngay khi bạn đi sai.</p>
      <ul>
        <li>Ván mở 1.e4 e5: Tây Ban Nha (Marshall, Berlin, Breyer, Zaitsev), khai cuộc Ý, Scotland, Petrov, Gambit Vua.</li>
        <li>Phòng thủ Sicilia: biến Rồng (Tấn công Nam Tư), Najdorf, Con Nhím, Sveshnikov, Taimanov, Scheveningen.</li>
        <li>Phòng thủ Pháp, Caro-Kann, Pirc, Alekhine, Scandinavia.</li>
        <li>Gambit Hậu, Slav, Semi-Slav, London, Catalan, Hà Lan, Ấn Độ cổ Vua, Grünfeld, Nimzo-Ấn, Benoni, khai cuộc Anh, Réti.</li>
      </ul>`,
  },
  {
    path: '/puzzles',
    title: 'Câu đố cờ vua chiếu hết — ChessVision',
    description: 'Giải câu đố chiếu hết sau 1, 2, 3, 4 nước với Stockfish đóng vai đối thủ. Tự đăng câu đố bằng FEN hoặc ảnh chụp bàn cờ.',
    priority: '0.8',
    body: `
      <h1>Câu đố cờ vua chiếu hết</h1>
      <p>Tìm đường chiếu hết trong số nước cho phép. Mỗi nước bạn đi, Stockfish trả lời bằng nước phòng thủ tốt nhất.</p>
      <p>Bạn cũng có thể đăng câu đố của mình: dán FEN hoặc chụp ảnh bàn cờ để AI nhận diện, chọn bên đi trước, Stockfish sẽ kiểm tra thế cờ có chiếu hết bắt buộc.</p>`,
  },
  {
    path: '/contact',
    title: 'Liên hệ — ChessVision',
    description: 'Liên hệ tác giả ChessVision để góp ý, báo lỗi hoặc hợp tác.',
    priority: '0.4',
    body: `
      <h1>Liên hệ</h1>
      <p>Góp ý, báo lỗi hoặc hợp tác về ChessVision, hãy liên hệ với tác giả Nguyễn Bá Phước Huy.</p>
      <ul>
        <li>Email: <a href="mailto:nguyenbaphuochuy@gmail.com">nguyenbaphuochuy@gmail.com</a></li>
        <li>Facebook: <a href="https://www.facebook.com/huy2601/">facebook.com/huy2601</a></li>
      </ul>`,
  },
];

function setMeta(html, pattern, replacement) {
  if (!pattern.test(html)) throw new Error(`prerender: pattern not found ${pattern}`);
  return html.replace(pattern, replacement);
}

for (const page of PAGES) {
  const url = `${SITE}${page.path === '/' ? '/' : page.path}`;
  let html = template;
  html = setMeta(html, /<title>[^<]*<\/title>/, `<title>${esc(page.title)}</title>`);
  html = setMeta(html, /<meta name="description" content="[^"]*"/, `<meta name="description" content="${esc(page.description)}"`);
  html = setMeta(html, /<link rel="canonical" href="[^"]*"/, `<link rel="canonical" href="${url}"`);
  html = setMeta(html, /<meta property="og:url" content="[^"]*"/, `<meta property="og:url" content="${url}"`);
  html = setMeta(html, /<meta property="og:title" content="[^"]*"/, `<meta property="og:title" content="${esc(page.title)}"`);
  html = setMeta(html, /<meta property="og:description" content="[^"]*"/, `<meta property="og:description" content="${esc(page.description)}"`);
  if (page.jsonLd) html = html.replace('</head>', `  <script type="application/ld+json">${JSON.stringify(page.jsonLd)}</script>\n  </head>`);
  const block = `<div id="seo-static" data-path="${page.path}" style="max-width:960px;margin:0 auto;padding:32px 20px;line-height:1.6;color:#cfcfcf;font-family:Inter,system-ui,sans-serif">${NAV}${page.body}</div>`
    // Only show this text on its own URL (index.html is also the fallback for every other route).
    + `<script>(function(){var s=document.getElementById('seo-static');var p=location.pathname.replace(/\\/+$/,'')||'/';if(s&&p!==s.getAttribute('data-path'))s.remove();})()</script>`;
  html = setMeta(html, /<!--prerender-->/, block);
  // "/contact" -> contact.html: Cloudflare Pages serves it at /contact without a trailing-slash redirect.
  const file = page.path === '/' ? join(dist, 'index.html') : join(dist, `${page.path.slice(1)}.html`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  console.log(`prerendered ${page.path} -> ${file.slice(dist.length + 1)}`);
}

const today = new Date().toISOString().slice(0, 10);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map((p) => `  <url><loc>${SITE}${p.path}</loc><lastmod>${today}</lastmod><priority>${p.priority}</priority></url>`).join('\n')}
</urlset>
`;
writeFileSync(join(dist, 'sitemap.xml'), sitemap);
console.log('wrote sitemap.xml');
