import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { usePageMeta } from '../lib/seo';

const sections = [
  ['bat-dau', 'Bắt đầu nhanh'],
  ['engine', 'Các bản Stockfish'],
  ['muc-do', 'Mức độ của máy'],
  ['online', 'Chơi online'],
  ['giai-dau', 'Đấu giải'],
  ['hoc', 'Học & luyện tập'],
  ['phan-tich', 'Phân tích ván cờ'],
  ['nhan-dien', 'Nhận diện từ ảnh'],
  ['ban-co', 'Bàn cờ & phím tắt'],
  ['ban-be', 'Bạn bè & tin nhắn'],
] as const;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-white/[0.06] pt-6">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-7 text-[#bdbdbd] [&_b]:font-semibold [&_b]:text-white [&_a]:text-brand-primary [&_a:hover]:underline">{children}</div>
    </section>
  );
}

const Kbd = ({ children }: { children: ReactNode }) => <kbd className="rounded border border-white/15 border-b-2 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[11px] text-white">{children}</kbd>;

export default function Guide() {
  usePageMeta('Hướng dẫn', 'Cách dùng ChessVision: các bản Stockfish, chơi online, đấu giải, học và phân tích ván cờ.', '/guide');
  return (
    <div className="mx-auto grid max-w-[1080px] gap-8 lg:grid-cols-[200px_minmax(0,1fr)]">
      <nav aria-label="Mục lục" className="hidden lg:block">
        <div className="sticky top-20 space-y-0.5 text-sm">
          <div className="mb-2 text-xs font-semibold text-[#7d7d7d]">Mục lục</div>
          {sections.map(([id, title]) => <a key={id} href={`#${id}`} className="block rounded px-2 py-1 text-[#a3a3a3] hover:bg-white/[0.04] hover:text-white">{title}</a>)}
        </div>
      </nav>

      <article className="min-w-0 max-w-[720px] space-y-8 pb-10">
        <header>
          <h1 className="text-[26px] font-semibold tracking-tight text-white">Hướng dẫn sử dụng</h1>
          <p className="mt-1 text-sm text-[#8a8a8a]">Mọi thứ bạn cần biết để chơi, học và phân tích trên ChessVision.</p>
        </header>

        <Section id="bat-dau" title="Bắt đầu nhanh">
          <p>Không cần tài khoản: bạn chơi được ngay với tư cách <b>khách</b>. Tạo tài khoản để lưu lịch sử ván đấu, ván đã phân tích, thế cờ đã nhận diện, kết bạn và nhắn tin.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Chơi người thật:</b> bấm <b>Chơi ngay</b> ở thanh trên, hoặc chọn một thể thức trong <Link to="/dashboard">Tổng quan</Link>.</li>
            <li><b>Chơi với máy:</b> vào <Link to="/play/computer">Chơi với máy</Link>. Ở đó có ba chế độ: Máy, Tự luyện (có gợi ý) và 2 người cùng máy.</li>
            <li><b>Học:</b> nhóm <b>Học</b> ở menu trái gồm Khai cuộc, Câu đố chiếu hết và Chiếu hết cơ bản.</li>
          </ul>
        </Section>

        <Section id="engine" title="Các bản Stockfish">
          <p>Stockfish là chương trình đánh cờ mạnh nhất thế giới. ChessVision dùng nó để làm đối thủ, đưa gợi ý và chấm điểm nước đi. Bạn chọn bản dùng ở Tổng quan hoặc ngay trên trang chơi.</p>
          <div className="overflow-x-auto rounded-lg border border-white/[0.07]">
            <table className="w-full min-w-[520px] text-left text-[13px] leading-6">
              <thead className="bg-white/[0.03] text-xs text-[#8a8a8a]"><tr><th className="px-3 py-2 font-medium"></th><th className="px-3 py-2 font-medium">Stockfish 19 · CPU máy bạn</th><th className="px-3 py-2 font-medium">Stockfish Cloud</th></tr></thead>
              <tbody className="divide-y divide-white/[0.05]">
                <tr><td className="px-3 py-2 text-[#8a8a8a]">Chạy ở đâu</td><td className="px-3 py-2">Ngay trong trình duyệt, bằng CPU máy bạn</td><td className="px-3 py-2">Kho phân tích sẵn của Lichess (hàng tỉ thế cờ đã được tính rất sâu)</td></tr>
                <tr><td className="px-3 py-2 text-[#8a8a8a]">Tốc độ</td><td className="px-3 py-2">Nhanh, khoảng 0,5–2 giây mỗi nước tùy máy</td><td className="px-3 py-2">Gần như tức thì với thế cờ phổ biến (nhất là khai cuộc)</td></tr>
                <tr><td className="px-3 py-2 text-[#8a8a8a]">Độ sâu</td><td className="px-3 py-2">Khoảng 14–20 nước tính trước</td><td className="px-3 py-2">Thường 30–50 nước tính trước</td></tr>
                <tr><td className="px-3 py-2 text-[#8a8a8a]">Khi thế cờ lạ</td><td className="px-3 py-2">Luôn tính được</td><td className="px-3 py-2">Kho không có thì tự chuyển sang Stockfish trên máy bạn</td></tr>
                <tr><td className="px-3 py-2 text-[#8a8a8a]">Hợp với</td><td className="px-3 py-2">Đa số máy tính và điện thoại đời mới</td><td className="px-3 py-2">Máy yếu, điện thoại cũ, muốn tiết kiệm pin</td></tr>
              </tbody>
            </table>
          </div>
          <p><b>Lần đầu dùng</b> bản CPU, trình duyệt tải bộ máy Stockfish khoảng 2 MB, sau đó lưu lại nên những lần sau không phải tải nữa. Cả hai bản đều <b>cần internet</b> để mở trang, ghép trận và lưu kết quả. Bản CPU chỉ không gửi từng thế cờ lên máy chủ để tính.</p>
          <p>Khi máy tính, máy bạn có thể nóng lên một chút và tốn pin hơn (nhất là lúc phân tích cả ván). Nếu trình duyệt quá cũ không chạy được, ChessVision tự nhờ máy chủ tính thay. Cách đó chậm hơn vì máy chủ nhỏ và dùng chung cho mọi người.</p>
        </Section>

        <Section id="muc-do" title="Mức độ của máy">
          <p>Khi chơi với máy bằng bản CPU, bạn chọn được 5 mức. Số Elo chỉ là <b>ước tính</b>: sức mạnh thật còn tùy thời gian suy nghĩ và tốc độ máy bạn.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Người mới · ~800:</b> hay đi nước ngẫu nhiên, phù hợp người mới học luật.</li>
            <li><b>Dễ · ~1000</b> và <b>Trung bình · ~1200:</b> thỉnh thoảng bỏ sót đòn, phù hợp người chơi phong trào.</li>
            <li><b>Nâng cao · ~1500:</b> ít sai, bắt lỗi treo quân rất nhanh.</li>
            <li><b>Stockfish 19 · mạnh nhất ~3000+:</b> mạnh hơn mọi kiện tướng. Hãy dùng để kiểm tra một thế cờ hơn là để thắng.</li>
          </ul>
          <p>Ở chế độ <b>Tự luyện</b>, bật <b>Gợi ý</b> để thấy nước tốt nhất. Bạn vẫn đi quân bình thường trong lúc gợi ý đang được tính.</p>
        </Section>

        <Section id="online" title="Chơi online">
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Thể thức:</b> viết theo dạng phút + giây cộng thêm mỗi nước. Ví dụ 3+2 là mỗi bên 3 phút, đi xong một nước được cộng 2 giây. Bullet dưới 3 phút, Blitz 3–8 phút, Rapid từ 10 phút.</li>
            <li><b>Nước đầu tiên</b> phải đi trong thời hạn hiện ở panel bên phải, nếu không ván bị hủy (trong giải đấu thì bị xử thua).</li>
            <li><b>Xem trang khác, đổi tab, bấm F11:</b> không sao cả, không bị tính là rời trận (đồng hồ vẫn chạy bình thường). Quay lại ván bằng thông báo "Bạn đang có trận đấu dở".</li>
            <li><b>Rời trận</b> là đóng hẳn ChessVision (tắt mọi tab) hoặc mất mạng quá 5 giây. Mỗi lần rời bạn có 30 giây để quay lại, nếu không sẽ bị xử thua.
              <ul className="mt-1 list-[circle] space-y-0.5 pl-5">
                <li>Lần 1 và 2: trận tạm dừng, đồng hồ hai bên đứng yên.</li>
                <li>Lần 3: không tạm dừng nữa, đồng hồ của bạn vẫn chạy.</li>
                <li>Lần 4: xử thua ngay, để không ai câu giờ.</li>
              </ul>
              Đối thủ chỉ thấy thông báo ở panel bên phải, bàn cờ không bị che.</li>
            <li><b>Premove:</b> đi trước nước của mình khi chưa đến lượt. Chuột phải hoặc chạm ô trống để hủy.</li>
            <li><b>Trong lúc đấu</b>, menu bên trái được ẩn đi để bạn tập trung. Nếu bạn mở ChessVision ở một tab khác, các công cụ có máy hỗ trợ (phân tích, chơi với máy, khai cuộc, nhận diện) ở tab đó bị khóa cho tới khi ván kết thúc, để ván đấu công bằng.</li>
          </ul>
        </Section>

        <Section id="giai-dau" title="Đấu giải">
          <p>Vào <Link to="/tournaments">Đấu giải</Link> để tham gia hoặc tạo giải theo hệ <b>Thụy Sĩ</b> (mỗi vòng gặp người cùng điểm) hoặc <b>vòng tròn</b> (gặp tất cả). Khi đến lượt, ván của bạn tự mở ở bất kỳ trang nào bạn đang xem.</p>
        </Section>

        <Section id="hoc" title="Học & luyện tập">
          <ul className="list-disc space-y-1 pl-5">
            <li><b><Link to="/openings">Khai cuộc</Link>:</b> mỗi nước có lời giải thích (vì sao đi, ý đồ là gì). Bạn có thể tự đi nước khác để tạo <b>biến riêng</b>, Stockfish sẽ nhận xét, rồi bấm “Quay về biến chính”. Chế độ Luyện tập kiểm tra xem bạn đã thuộc biến chưa.</li>
            <li><b><Link to="/puzzles">Câu đố chiếu hết</Link>:</b> gần 600 thế cờ. Giải xong, trang tự chuyển sang loại tiếp theo (hết 1 → hết 2 → hết 3…). Muốn ở lại cùng loại thì chọn “Giữ cùng loại”.</li>
            <li><b><Link to="/mates">Chiếu hết cơ bản</Link>:</b> các kỹ thuật phải thuộc lòng: hai xe, hậu + xe, vua + hậu, vua + xe, hai tượng, mã + tượng. Mỗi bài có hướng dẫn từng bước, còn Stockfish giữ bên vua đơn và chạy trốn tốt nhất có thể.</li>
          </ul>
        </Section>

        <Section id="phan-tich" title="Phân tích ván cờ">
          <p>Dán PGN ở <Link to="/dashboard#pgn-analysis">Tổng quan</Link>, hoặc bấm <b>Phân tích</b> sau một ván online. Với bản CPU, Stockfish tính từng thế cờ ngay trên máy bạn (có thanh tiến độ ở góc dưới). Một ván khoảng 40 nước mất chừng nửa phút.</p>
          <p>Mỗi nước được xếp loại theo mức <b>% thắng bị mất</b>:</p>
          <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {[
              ['Sách', 'Nước trong lý thuyết khai cuộc'],
              ['Thiên tài', 'Thí quân đúng, được Stockfish kiểm chứng'],
              ['Tuyệt vời', 'Nước duy nhất giữ được thế cờ'],
              ['Tốt nhất', 'Đúng nước Stockfish chọn'],
              ['Xuất sắc', 'Mất không quá 2%'],
              ['Tốt', 'Mất không quá 5%'],
              ['Thiếu chính xác', 'Mất 5–10%'],
              ['Sai lầm', 'Mất 10–20%'],
              ['Bỏ lỡ', 'Bỏ qua cơ hội thắng lớn'],
              ['Sai lầm nghiêm trọng', 'Mất trên 20%'],
            ].map(([name, text]) => <div key={name} className="flex gap-2 text-[13px]"><b className="w-36 shrink-0">{name}</b><span>{text}</span></div>)}
          </div>
        </Section>

        <Section id="nhan-dien" title="Nhận diện từ ảnh">
          <p>Tải lên hoặc dán (<Kbd>Ctrl</Kbd> + <Kbd>V</Kbd>) ảnh chụp màn hình hay ảnh chụp bàn cờ. AI dựng lại vị trí. Hãy kiểm tra và sửa nếu sai bằng cách kéo quân, rồi bấm <b>Bắt đầu</b> và chọn:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Tự nghiên cứu:</b> tự đi cả hai bên, bật/tắt gợi ý Stockfish.</li>
            <li><b>Chơi với máy:</b> chọn bên mình cầm, máy tự đi nước tốt nhất cho bên kia. Nút “Máy tự đi” tắt được khi bạn muốn tự thử nước cho cả hai bên.</li>
          </ul>
          <p>Ảnh rõ, chụp thẳng, thấy đủ 64 ô sẽ cho kết quả tốt nhất.</p>
        </Section>

        <Section id="ban-co" title="Bàn cờ & phím tắt">
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Đổi cỡ bàn cờ:</b> kéo góc dưới bên phải bàn cờ (có ở mọi chế độ). Nhấp đúp vào góc đó để về cỡ mặc định.</li>
            <li><b>Toàn màn hình</b> (<Kbd>F11</Kbd>, thoát bằng <Kbd>Esc</Kbd>) có cỡ bàn cờ riêng: chỉnh to trong toàn màn hình không làm đổi cỡ ở chế độ thường.</li>
            <li>Lăn chuột trên bàn cờ không làm trang cuộn, nên bạn không lỡ tay kéo trang khi đang đi quân.</li>
            <li><Kbd>←</Kbd> <Kbd>→</Kbd> để xem lại nước trước/sau ở các trang có biên bản nước đi.</li>
            <li>Màu bàn cờ, kiểu quân, âm thanh và premove chỉnh trong <Link to="/settings">Cài đặt</Link>.</li>
          </ul>
        </Section>

        <Section id="ban-be" title="Bạn bè & tin nhắn">
          <p>Ở <Link to="/friends">Bạn bè</Link>, tìm theo tên hoặc tên đăng nhập để kết bạn. Bạn bè có thể <b>mời nhau chơi</b>, xem tỉ số đối đầu và <b>nhắn tin</b>. Biểu tượng tin nhắn ở thanh trên hiện số tin chưa đọc. Chỉ bạn bè mới nhắn được cho nhau.</p>
          <p>Vẫn còn thắc mắc? Gửi cho chúng tôi ở trang <Link to="/contact">Liên hệ</Link>.</p>
        </Section>
      </article>
    </div>
  );
}
