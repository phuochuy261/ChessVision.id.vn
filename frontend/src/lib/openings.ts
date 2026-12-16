/**
 * Opening repertoire for the trainer. Moves are SAN separated by spaces, from the
 * initial position. Every line is checked with chess.js (scripts/check-openings.mjs).
 */
export interface OpeningLine { name: string; moves: string; idea: string }
export interface Opening { id: string; name: string; eco: string; group: string; side: 'w' | 'b'; description: string; lines: OpeningLine[] }

export const OPENING_GROUPS = ['1.e4 e5 (Ván mở)', 'Phòng thủ Sicilia', 'Phòng thủ Pháp', 'Phòng thủ Caro-Kann', '1.e4 — Phòng thủ khác', '1.d4 d5 (Ván đóng)', 'Phòng thủ Ấn Độ', 'Khai cuộc cánh', 'Bẫy khai cuộc'] as const;

export const OPENINGS: Opening[] = [
  /* ---------------------------- 1.e4 e5 ---------------------------- */
  {
    id: 'ruy-lopez', name: 'Tây Ban Nha (Ruy Lopez)', eco: 'C60–C99', group: '1.e4 e5 (Ván mở)', side: 'w',
    description: 'Tượng b5 gây áp lực lên mã c6 — quân bảo vệ tốt e5. Một trong những khai cuộc lâu đời và sâu sắc nhất.',
    lines: [
      { name: 'Biến đóng — Chigorin', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4', idea: 'Trắng xây trung tâm c3–d4; Đen mở rộng cánh Hậu với ...Na5 và ...c5.' },
      { name: 'Biến Breyer', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7', idea: 'Mã lui về b8 để tái triển khai sang d7, giải phóng tốt c và giữ vững e5.' },
      { name: 'Biến Zaitsev', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Bb7 d4 Re8 Nbd2 Bf8', idea: 'Tượng b7 và xe e8 cùng đè vào e4 — biến cờ yêu thích của Karpov.' },
      { name: 'Tấn công Marshall', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5 exd5 Nxd5 Nxe5 Nxe5 Rxe5 c6', idea: 'Đen thí một tốt để lấy thế công mạnh vào vua Trắng.' },
      { name: 'Phòng thủ Berlin', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8', idea: '"Bức tường Berlin": đổi Hậu sớm, Đen có cặp tượng và thế thủ rất vững.' },
      { name: 'Biến đổi quân', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4 exd4 Nxd4 c5', idea: 'Trắng phá cấu trúc tốt của Đen, nhắm tới tàn cuộc 4 tốt chống 3 bên cánh Vua.' },
      { name: 'Biến mở', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4 d4 b5 Bb3 d5 dxe5 Be6', idea: 'Đen ăn tốt e4 và chơi cởi mở, đổi lại mã e4 dễ bị tấn công.' },
      { name: 'Gambit Schliemann', moves: 'e4 e5 Nf3 Nc6 Bb5 f5 Nc3 fxe4 Nxe4 d5', idea: 'Phản công bằng ...f5 ngay lập tức — sắc bén và nhiều bẫy.' },
      { name: 'Biến Arkhangelsk', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O b5 Bb3 Bb7 Re1 Bc5', idea: 'Hai tượng của Đen hướng thẳng vào trung tâm và vua Trắng.' },
    ],
  },
  {
    id: 'italian', name: 'Khai cuộc Ý (Giuoco Piano)', eco: 'C50–C54', group: '1.e4 e5 (Ván mở)', side: 'w',
    description: 'Tượng c4 nhắm vào điểm f7 yếu. Dễ học, phát triển quân nhanh, phù hợp cho người mới.',
    lines: [
      { name: 'Giuoco Pianissimo', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a5', idea: 'Xây dựng chậm với d3 — kế hoạch điển hình là Nbd2–f1–g3.' },
      { name: 'Biến chính c3–d4', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5', idea: 'Trắng có trung tâm tốt; Đen phá ngay bằng ...d5.' },
      { name: 'Gambit Evans', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O', idea: 'Thí tốt b để giành tiên và trung tâm — vũ khí của Kasparov.' },
      { name: 'Hai Mã — Fried Liver', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3', idea: 'Thí mã ở f7, kéo vua Đen ra giữa bàn. Đen phải tránh 5...Nxd5.' },
      { name: 'Hai Mã — biến chính 5...Na5', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4 Ne5', idea: 'Cách chơi đúng của Đen: thí tốt lấy phát triển và đuổi quân Trắng.' },
      { name: 'Phản công Traxler', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5 Nxf7 Bxf2+ Kxf2 Nxe4+', idea: 'Đen mặc kệ f7, thí lại tượng để tấn công vua Trắng.' },
    ],
  },
  {
    id: 'scotch', name: 'Khai cuộc Scotland', eco: 'C44–C45', group: '1.e4 e5 (Ván mở)', side: 'w',
    description: 'Trắng mở trung tâm ngay bằng 3.d4, chơi cởi mở và rõ ràng.',
    lines: [
      { name: 'Biến Mieses', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4', idea: 'Trắng chiếm không gian với e5–c4, Đen có cặp tốt c chập nhưng hoạt động.' },
      { name: 'Biến cổ điển 4...Bc5', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4', idea: 'Đen đè mã d4; Trắng giữ chắc bằng Be3 và c3.' },
      { name: 'Gambit Scotland', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Bc5 c3 Nf6 e5 d5 Bb5 Ne4', idea: 'Trắng không ăn lại tốt mà ưu tiên phát triển quân.' },
    ],
  },
  {
    id: 'open-games', name: 'Các ván mở khác', eco: 'C20–C47', group: '1.e4 e5 (Ván mở)', side: 'w',
    description: 'Petrov, Philidor, Bốn Mã, Vienna, Gambit Vua, Gambit Đan Mạch — những khai cuộc kinh điển sau 1.e4 e5.',
    lines: [
      { name: 'Phòng thủ Petrov', moves: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7', idea: 'Đen phản công đối xứng — rất vững, khó thua. Không ăn ngay 3...Nxe4?' },
      { name: 'Phòng thủ Philidor', moves: 'e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7 Bc4 Be7 O-O O-O', idea: 'Đen giữ e5 bằng cấu trúc vững chắc, chấp nhận chơi thụ động hơn.' },
      { name: 'Bốn Mã — Tây Ban Nha', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6 Bg5', idea: 'Phát triển đối xứng; Bg5 ghim mã f6 tạo áp lực.' },
      { name: 'Khai cuộc Vienna — Gambit', moves: 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7', idea: 'Trắng mở cột f; Đen phản công trung tâm bằng ...d5.' },
      { name: 'Gambit Vua — chấp nhận', moves: 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5', idea: 'Khai cuộc lãng mạn: thí tốt f để mở đường tấn công.' },
      { name: 'Gambit Vua — Falkbeer', moves: 'e4 e5 f4 d5 exd5 e4', idea: 'Đen từ chối và phản thí, tốt e4 chặn sự phát triển của Trắng.' },
      { name: 'Gambit Đan Mạch', moves: 'e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2', idea: 'Thí hai tốt để có hai tượng nhắm thẳng vào vua Đen.' },
    ],
  },

  {
    id: 'vienna-bishop', name: 'Vienna, Ponziani & Khai cuộc Tượng', eco: 'C23–C29, C44', group: '1.e4 e5 (Ván mở)', side: 'w',
    description: 'Những lựa chọn ít lý thuyết hơn Tây Ban Nha nhưng giàu bẫy và dễ chơi ở trình độ câu lạc bộ.',
    lines: [
      { name: 'Vienna — Frankenstein-Dracula', moves: 'e4 e5 Nc3 Nf6 Bc4 Nxe4 Qh5 Nd6 Bb3 Nc6 Nb5 g6 Qf3 f5 Qd5 Qe7 Nxc7+ Kd8 Nxa8 b6', idea: 'Trắng ăn xe a8 nhưng mã bị nhốt; Đen đổi lại có thế công mạnh — biến cờ cực sắc.' },
      { name: 'Vienna — biến yên tĩnh', moves: 'e4 e5 Nc3 Nf6 g3 d5 exd5 Nxd5 Bg2 Nxc3 bxc3 Bd6 Nf3 O-O O-O', idea: 'Tượng g2 quét đường chéo dài, tốt c3 giúp Trắng giữ trung tâm.' },
      { name: 'Khai cuộc Tượng', moves: 'e4 e5 Bc4 Nf6 d3 c6 Nf3 d5 Bb3 Bd6 Nc3 dxe4 Ng5 O-O Ngxe4', idea: 'Trắng giữ linh hoạt, tránh Petrov; tượng b3 vẫn đè điểm f7.' },
      { name: 'Khai cuộc Ponziani', moves: 'e4 e5 Nf3 Nc6 c3 Nf6 d4 Nxe4 d5 Ne7 Nxe5 Ng6 Qd4 Qf6', idea: 'c3 chuẩn bị d4; Đen phản công ngay vào e4 là cách đáp tốt nhất.' },
      { name: 'Gambit Latvia', moves: 'e4 e5 Nf3 f5 Nxe5 Qf6 d4 d6 Nc4 fxe4 Nc3 Qg6', idea: 'Đen thí ngay để tấn công — rủi ro cao, Trắng phát triển nhanh là đủ ưu thế.' },
    ],
  },

  /* ---------------------------- Sicilian ---------------------------- */
  {
    id: 'sicilian-dragon', name: 'Sicilia — biến Con Rồng', eco: 'B70–B79', group: 'Phòng thủ Sicilia', side: 'b',
    description: 'Tượng g7 như "lưng rồng" quét đường chéo dài. Hai bên thường nhập thành khác cánh và tấn công nhau.',
    lines: [
      { name: 'Tấn công Nam Tư (Yugoslav)', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4 Bd7 O-O-O Rc8 Bb3 Ne5', idea: 'Trắng chơi h4–h5 tấn công vua; Đen phản công cột c, thường thí xe ở c3.' },
      { name: 'Biến cổ điển', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be2 Bg7 O-O O-O Be3 Nc6 Nb3', idea: 'Trắng chơi vị trí; Đen thường phá trung tâm bằng ...a5 hoặc ...Be6.' },
      { name: 'Rồng gia tốc — Maróczy', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3 Nf6 Nc3 O-O Be2 d6', idea: 'Trắng dựng "kẹp Maróczy" c4–e4 khóa ...d5; cờ chậm, nặng vị trí.' },
    ],
  },
  {
    id: 'sicilian-najdorf', name: 'Sicilia — biến Najdorf', eco: 'B90–B99', group: 'Phòng thủ Sicilia', side: 'b',
    description: 'Nước 5...a6 linh hoạt: chặn Nb5/Bb5, chuẩn bị ...e5 hoặc ...b5. Khai cuộc của Fischer và Kasparov.',
    lines: [
      { name: 'Tấn công Anh (English Attack)', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7', idea: 'Trắng chơi g4–g5; Đen phản công bằng ...b5–b4.' },
      { name: '6.Bg5 — biến chính', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7', idea: 'Trắng ghim mã f6 và chuẩn bị e5 sắc bén.' },
      { name: 'Tốt bị đầu độc', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Qb6 Qd2 Qxb2 Rb1 Qa3', idea: 'Hậu Đen ăn tốt b2 — cực kỳ sắc, cần học thuộc kỹ.' },
      { name: '6.Be2 — cổ điển', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O Be3 Be6', idea: 'Cờ vị trí: tranh giành ô d5.' },
    ],
  },
  {
    id: 'sicilian-hedgehog', name: 'Sicilia — biến Con Nhím', eco: 'B41–B43, A30', group: 'Phòng thủ Sicilia', side: 'b',
    description: 'Đen xếp tốt ở a6–b6–d6–e6 như những chiếc gai, chờ thời điểm bung ra bằng ...b5 hoặc ...d5.',
    lines: [
      { name: 'Con nhím từ biến Kan', moves: 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 c4 Nf6 Nc3 Qc7 Be2 b6 O-O Bb7 f3 d6 Be3 Nbd7', idea: 'Trắng nhiều không gian; Đen kiên nhẫn chờ phá ...b5/...d5 đúng lúc.' },
      { name: 'Con nhím từ Khai cuộc Anh', moves: 'c4 c5 Nf3 Nf6 Nc3 e6 g3 b6 Bg2 Bb7 O-O Be7 d4 cxd4 Qxd4 d6 Rd1 a6 b3 Nbd7', idea: 'Cấu trúc con nhím kinh điển: tượng b7 đè đường chéo dài.' },
      { name: 'Biến Kan — Bd3', moves: 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Bd3 Nf6 O-O Qc7 Qe2 d6 c4', idea: 'Trắng dựng kẹp Maróczy, Đen chuyển sang cấu trúc con nhím.' },
    ],
  },
  {
    id: 'sicilian-other', name: 'Sicilia — các biến khác', eco: 'B20–B89', group: 'Phòng thủ Sicilia', side: 'b',
    description: 'Sveshnikov, Taimanov, Scheveningen, Rauzer, Alapin, Smith-Morra, Rossolimo, Sicilia đóng...',
    lines: [
      { name: 'Sveshnikov', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5 Bxf6 gxf6 Nd5 f5', idea: 'Đen nhận ô d5 yếu để đổi lấy cặp tượng và hoạt động mạnh.' },
      { name: 'Kalashnikov', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 e5 Nb5 d6 N1c3 a6 Na3 b5 Nd5', idea: 'Người anh em của Sveshnikov, Đen giữ mã g8 linh hoạt.' },
      { name: 'Taimanov', moves: 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Be2 Nf6 O-O Bb4', idea: 'Linh hoạt, Đen ghim mã c3 và đè e4.' },
      { name: 'Scheveningen — Tấn công Keres', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6 g4 h6 h4 Nc6 Rg1', idea: 'Trắng đẩy tốt g ngay để đuổi mã f6.' },
      { name: 'Richter-Rauzer', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bg5 e6 Qd2 a6 O-O-O Bd7', idea: 'Nhập thành khác cánh, Trắng gây áp lực lên d6.' },
      { name: 'Tấn công Sozin', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bc4 e6 Be3 Be7 Qe2 a6 O-O-O', idea: 'Tượng c4 nhắm e6/f7, Trắng chuẩn bị g4 tấn công.' },
      { name: 'Alapin 2.c3', moves: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4', idea: 'Tránh các biến lý thuyết dài, Trắng dựng trung tâm d4.' },
      { name: 'Gambit Smith-Morra', moves: 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 O-O Nf6 Qe2 Be7 Rd1', idea: 'Thí tốt để phát triển nhanh và mở cột c, d.' },
      { name: 'Rossolimo', moves: 'e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7 Re1 Nf6 c3 O-O d4', idea: 'Trắng sẵn sàng đổi tượng lấy mã để phá cấu trúc tốt Đen.' },
      { name: 'Biến Moscow 3.Bb5+', moves: 'e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7 O-O Nc6 c3 Nf6 Re1 e6 d4', idea: 'Đổi tượng sớm, Trắng chơi vững với c3–d4.' },
      { name: 'Sicilia đóng', moves: 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6 f4 e6 Nf3 Nge7 O-O O-O', idea: 'Trắng chơi chậm, sau đó tấn công cánh Vua với f5.' },
      { name: 'Tấn công Grand Prix', moves: 'e4 c5 Nc3 Nc6 f4 g6 Nf3 Bg7 Bb5 Nd4', idea: 'f4 chuẩn bị tấn công thẳng vào cánh Vua Đen.' },
    ],
  },

  /* ---------------------------- French ---------------------------- */
  {
    id: 'french', name: 'Phòng thủ Pháp', eco: 'C00–C19', group: 'Phòng thủ Pháp', side: 'b',
    description: '1...e6 rồi ...d5: thế thủ vững chắc, Đen phản công bằng ...c5 và ...f6. Nhược điểm là tượng c8 bị kẹt.',
    lines: [
      { name: 'Winawer', moves: 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Qg4 Qc7', idea: 'Đen phá cấu trúc tốt Trắng; Trắng tấn công g7.' },
      { name: 'Cổ điển — Steinitz', moves: 'e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 f4 c5 Nf3 Nc6 Be3 a6 Qd2 b5', idea: 'Trắng xây chuỗi tốt e5–f4; Đen tấn công gốc chuỗi d4.' },
      { name: 'Cổ điển 4.Bg5', moves: 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7 f4 O-O Nf3 c5', idea: 'Đổi tượng đen tốt của Đen, Trắng chiếm không gian.' },
      { name: 'Tarrasch 3...c5', moves: 'e4 e6 d4 d5 Nd2 c5 exd5 Qxd5 Ngf3 cxd4 Bc4 Qd6 O-O Nf6 Nb3 Nc6 Nbxd4 Nxd4 Nxd4 a6', idea: 'Đen nhận tốt d cô lập hoặc hoạt động tự do.' },
      { name: 'Tarrasch 3...Nf6', moves: 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6 Ne2 cxd4 cxd4 f6', idea: 'Đen phá trung tâm bằng ...f6 ngay.' },
      { name: 'Biến tiến (Advance)', moves: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 c4 Nbd2 Na5', idea: 'Đen đè d4 rồi khóa cánh Hậu với ...c4.' },
      { name: 'Rubinstein', moves: 'e4 e6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Nf3 Ngf6 Nxf6+ Nxf6 Bd3 c5', idea: 'Đen đổi tốt trung tâm, chơi vững nhưng kém không gian.' },
      { name: 'Biến đổi', moves: 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O', idea: 'Cấu trúc đối xứng, giải phóng tượng c8 của Đen.' },
    ],
  },

  /* ---------------------------- Caro-Kann ---------------------------- */
  {
    id: 'caro-kann', name: 'Phòng thủ Caro-Kann', eco: 'B10–B19', group: 'Phòng thủ Caro-Kann', side: 'b',
    description: '1...c6 rồi ...d5: vững như Pháp nhưng tượng c8 được ra ngoài. Khai cuộc yêu thích của Karpov.',
    lines: [
      { name: 'Cổ điển 4...Bf5', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6 Bd2 Ngf6 O-O-O Be7', idea: 'Trắng giành không gian cánh Vua; Đen thủ chắc chờ phản công.' },
      { name: 'Biến tiến — Short', moves: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 Nd7 O-O Ne7', idea: 'Trắng chơi đơn giản, Đen phá ...c5.' },
      { name: 'Biến tiến — Tal', moves: 'e4 c6 d4 d5 e5 Bf5 h4 h5 c4 e6 Nc3', idea: 'Trắng đuổi tượng f5 ngay bằng tốt h.' },
      { name: 'Panov-Botvinnik', moves: 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Be7 cxd5 Nxd5 Bd3 Nc6 O-O O-O', idea: 'Cờ với tốt d cô lập — Trắng có hoạt động, Đen nhắm vào điểm yếu.' },
      { name: 'Biến đổi', moves: 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3 Qd7 Nd2 e6', idea: 'Cấu trúc Carlsbad đảo ngược, Trắng tấn công cánh Vua.' },
      { name: 'Karpov 4...Nd7', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Ng5 Ngf6 Bd3 e6 N1f3 Bd6 Qe2 h6 Ne4 Nxe4 Qxe4', idea: 'Cẩn thận bẫy Nxf7/Bxe6 trong biến này.' },
      { name: 'Hai Mã', moves: 'e4 c6 Nc3 d5 Nf3 Bg4 h3 Bxf3 Qxf3 e6 d4 Nf6 Bd3 dxe4 Nxe4', idea: 'Trắng có cặp tượng, Đen phát triển dễ dàng.' },
    ],
  },

  /* ---------------------------- Other e4 ---------------------------- */
  {
    id: 'e4-others', name: 'Pirc, Alekhine, Scandinavia', eco: 'B00–B09', group: '1.e4 — Phòng thủ khác', side: 'b',
    description: 'Các phòng thủ "siêu hiện đại": cho Trắng chiếm trung tâm rồi tấn công nó từ xa.',
    lines: [
      { name: 'Pirc — Tấn công Áo', moves: 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O Bd3 Na6 O-O c5', idea: 'Trắng có bức tường tốt e4–f4; Đen phá bằng ...c5.' },
      { name: 'Pirc — Tấn công 150', moves: 'e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2 c6 f3 b5 Bh6', idea: 'Trắng đổi tượng g7 rồi tấn công thẳng vào vua.' },
      { name: 'Phòng thủ Hiện đại', moves: 'e4 g6 d4 Bg7 Nc3 d6 Be3 a6 Qd2 Nd7 f4 b5', idea: 'Đen giữ mã g8 ở nhà, mở rộng ở cánh Hậu.' },
      { name: 'Alekhine — biến hiện đại', moves: 'e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6 O-O Be7 c4 Nb6', idea: 'Mã Đen dụ tốt Trắng tiến lên rồi tấn công chúng.' },
      { name: 'Alekhine — Bốn Tốt', moves: 'e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 f4 dxe5 fxe5 Nc6 Be3 Bf5 Nc3 e6 Nf3', idea: 'Trắng chiếm tối đa trung tâm — đầy rủi ro cho cả hai.' },
      { name: 'Scandinavia 3...Qa5', moves: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5 Bc4 e6 Bd2 c6', idea: 'Hậu ra sớm nhưng cấu trúc vững chắc.' },
      { name: 'Scandinavia 3...Qd6', moves: 'e4 d5 exd5 Qxd5 Nc3 Qd6 d4 Nf6 Nf3 a6 g3', idea: 'Hậu ở d6 an toàn hơn, Đen chuẩn bị ...b5 hoặc ...Bg4.' },
      { name: 'Scandinavia 2...Nf6', moves: 'e4 d5 exd5 Nf6 d4 Nxd5 Nf3 g6 c4 Nb6', idea: 'Đen ăn lại tốt bằng mã và fianchetto tượng.' },
    ],
  },

  /* ---------------------------- 1.d4 d5 ---------------------------- */
  {
    id: 'queens-gambit', name: 'Gambit Hậu', eco: 'D06–D69', group: '1.d4 d5 (Ván đóng)', side: 'w',
    description: '2.c4 thí tốt (thực ra không hẳn) để tranh trung tâm. Khai cuộc chủ lực ở mọi cấp độ.',
    lines: [
      { name: 'Từ chối — Orthodox', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3 dxc4 Bxc4 Nd5', idea: 'Đen giải tỏa thế bị dồn bằng cách đổi quân.' },
      { name: 'Từ chối — Tartakower', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7 Nxd5 exd5', idea: 'Tượng c8 ra b7, Đen có cặp tốt "treo" c–d.' },
      { name: 'Từ chối — biến đổi', moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 Nbd7 Qc2 O-O Nge2 Re8', idea: 'Cấu trúc Carlsbad: Trắng tấn công thiểu số bằng b4–b5.' },
      { name: 'Ragozin', moves: 'd4 d5 c4 e6 Nc3 Nf6 Nf3 Bb4 Bg5 Nbd7 cxd5 exd5 e3 c5', idea: 'Kết hợp ý tưởng Nimzo và Gambit Hậu.' },
      { name: 'Phòng thủ Tarrasch', moves: 'd4 d5 c4 e6 Nc3 c5 cxd5 exd5 Nf3 Nc6 g3 Nf6 Bg2 Be7 O-O O-O', idea: 'Đen chấp nhận tốt d cô lập để có hoạt động tự do.' },
      { name: 'Gambit Hậu chấp nhận', moves: 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6 dxc5 Qxd1 Rxd1 Bxc5', idea: 'Đen trả lại tốt và phá trung tâm bằng ...c5.' },
      { name: 'Phản gambit Albin', moves: 'd4 d5 c4 e5 dxe5 d4 Nf3 Nc6 g3 Be6 Nbd2 Qd7', idea: 'Đen thí tốt, tốt d4 chèn ép Trắng; cẩn thận bẫy Lasker.' },
      { name: 'Phòng thủ Chigorin', moves: 'd4 d5 c4 Nc6 Nf3 Bg4 cxd5 Bxf3 gxf3 Qxd5 e3 e5 Nc3 Bb4', idea: 'Đen ưu tiên mã và hoạt động quân hơn cấu trúc.' },
    ],
  },
  {
    id: 'slav', name: 'Slav & Semi-Slav', eco: 'D10–D49', group: '1.d4 d5 (Ván đóng)', side: 'b',
    description: '2...c6 giữ d5 mà không chặn tượng c8. Semi-Slav thêm ...e6 tạo thế cực vững và nhiều biến sắc.',
    lines: [
      { name: 'Slav — biến chính', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O O-O Qe2 Nbd7', idea: 'Đen ăn tốt c4, ra tượng f5 trước rồi mới ...e6.' },
      { name: 'Semi-Slav — Meran', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5 Bd3 Bb7 O-O a6 e4 c5', idea: 'Đen mở rộng cánh Hậu, phá trung tâm bằng ...c5.' },
      { name: 'Semi-Slav — Botvinnik', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 Bg5 dxc4 e4 b5 e5 h6 Bh4 g5 Nxg5 hxg5 Bxg5 Nbd7', idea: 'Một trong những biến sắc bén nhất trong cờ vua.' },
      { name: 'Semi-Slav — Moscow', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 Bg5 h6 Bxf6 Qxf6 e3 Nd7 Bd3 dxc4 Bxc4 g6', idea: 'Đen lấy cặp tượng, cờ vững và lâu dài.' },
    ],
  },
  {
    id: 'systems', name: 'Hệ thống London, Colle, Catalan', eco: 'D02–D05, E00–E09', group: '1.d4 d5 (Ván đóng)', side: 'w',
    description: 'Các "hệ thống" dễ học: xếp quân gần như giống nhau trước mọi cách đi của Đen.',
    lines: [
      { name: 'Hệ thống London', moves: 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3', idea: 'Tượng f4 ra trước e3, xây tam giác tốt c3–d4–e3 chắc chắn.' },
      { name: 'London chống KID', moves: 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3 c5 c3', idea: 'h3 giữ chỗ lui cho tượng f4.' },
      { name: 'Jobava London', moves: 'd4 d5 Nc3 Nf6 Bf4 e6 Nb5 Na6 e3 Be7', idea: 'Mã c3 thay vì c3 — đe dọa Nb5 nhắm c7.' },
      { name: 'Hệ thống Colle', moves: 'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3 Nc6 Nbd2 Bd6 O-O O-O dxc5 Bxc5 e4', idea: 'Trắng chuẩn bị e4 để mở thế công vào vua Đen.' },
      { name: 'Catalan mở', moves: 'd4 Nf6 c4 e6 g3 d5 Bg2 dxc4 Nf3 Be7 O-O O-O Qc2 a6 Qxc4 b5 Qc2 Bb7', idea: 'Tượng g2 đè đường chéo dài, Trắng ăn lại tốt c4.' },
      { name: 'Catalan đóng', moves: 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O Nbd7 Qc2 c6 Nbd2 b6 e4 Bb7', idea: 'Cờ vị trí lâu dài, Trắng chuẩn bị e4.' },
    ],
  },
  {
    id: 'dutch', name: 'Phòng thủ Hà Lan', eco: 'A80–A99', group: '1.d4 d5 (Ván đóng)', side: 'b',
    description: '1...f5 kiểm soát e4, thường tấn công cánh Vua. Táo bạo và mất cân bằng.',
    lines: [
      { name: 'Stonewall', moves: 'd4 f5 c4 Nf6 g3 e6 Bg2 d5 Nf3 c6 O-O Bd6 b3 Qe7 Bb2 O-O', idea: '"Bức tường đá" c6–d5–e6–f5, mã Đen nhảy vào e4.' },
      { name: 'Leningrad', moves: 'd4 f5 c4 Nf6 g3 g6 Bg2 Bg7 Nf3 O-O O-O d6 Nc3 Qe8 d5 Na6', idea: 'Kết hợp Hà Lan với tượng g7 kiểu KID.' },
      { name: 'Gambit Staunton', moves: 'd4 f5 e4 fxe4 Nc3 Nf6 Bg5 Nc6 d5 Ne5 Qd4 Nf7', idea: 'Trắng thí tốt e để phát triển nhanh và tấn công.' },
    ],
  },

  /* ---------------------------- Indian ---------------------------- */
  {
    id: 'kid', name: 'Phòng thủ Ấn Độ cổ Vua (KID)', eco: 'E60–E99', group: 'Phòng thủ Ấn Độ', side: 'b',
    description: 'Đen cho Trắng chiếm trung tâm, rồi phản công bằng ...e5 và tấn công cánh Vua với ...f5. Vũ khí của Fischer, Kasparov.',
    lines: [
      { name: 'Cổ điển — Mar del Plata', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1 Nd7 Nd3 f5', idea: 'Trắng tấn công cánh Hậu (c5), Đen tấn công cánh Vua (f5–f4–g5).' },
      { name: 'Sämisch', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 c5 Nge2 Nc6 d5 Ne5 Ng3', idea: 'f3 củng cố e4, Trắng có thể nhập thành dài và tấn công.' },
      { name: 'Bốn Tốt', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4 O-O Nf3 c5 d5 e6 Be2 exd5 cxd5 Bg4', idea: 'Trắng chiếm tối đa trung tâm; Đen phá ngay bằng ...c5/...e6.' },
      { name: 'Fianchetto', moves: 'd4 Nf6 c4 g6 Nf3 Bg7 g3 O-O Bg2 d6 O-O Nbd7 Nc3 e5 e4 c6 h3', idea: 'Trắng chơi vị trí an toàn với tượng g2.' },
    ],
  },
  {
    id: 'grunfeld', name: 'Phòng thủ Grünfeld', eco: 'D70–D99', group: 'Phòng thủ Ấn Độ', side: 'b',
    description: 'Đen phá trung tâm ngay bằng ...d5, rồi tấn công nó bằng tượng g7 và ...c5.',
    lines: [
      { name: 'Biến đổi', moves: 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5 Rb1 O-O Be2 cxd4 cxd4 Qa5+ Bd2 Qxa2 O-O Bg4', idea: 'Trắng có trung tâm lớn; Đen tấn công d4 và có thể ăn tốt a2.' },
      { name: 'Hệ thống Nga 5.Qb3', moves: 'd4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 Qb3 dxc4 Qxc4 O-O e4 Bg4 Be3 Nfd7', idea: 'Hậu Trắng ăn tốt c4, Đen phát triển nhanh và đè d4.' },
    ],
  },
  {
    id: 'nimzo', name: 'Nimzo-Ấn & Ấn Độ cổ Hậu', eco: 'E12–E59', group: 'Phòng thủ Ấn Độ', side: 'b',
    description: 'Ghim mã c3 bằng ...Bb4 để kiểm soát e4. Một trong những phòng thủ tốt nhất chống 1.d4.',
    lines: [
      { name: 'Nimzo — Rubinstein 4.e3', moves: 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3 bxc3 dxc4 Bxc4 Qc7', idea: 'Trắng có cặp tượng và tốt c chập; Đen chơi ...e5.' },
      { name: 'Nimzo — Cổ điển 4.Qc2', moves: 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 b6 Bg5 Bb7 f3 h6 Bh4 d5', idea: 'Trắng tránh tốt chập, giữ cặp tượng.' },
      { name: 'Nimzo — Sämisch', moves: 'd4 Nf6 c4 e6 Nc3 Bb4 a3 Bxc3+ bxc3 c5 f3 d5 cxd5 Nxd5', idea: 'Trắng ép đổi ngay, chuẩn bị e4 mạnh.' },
      { name: 'Ấn Độ cổ Hậu (QID)', moves: 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3 Bb4+ Bd2 Be7 Bg2 c6 Bc3 d5 Ne5 Nfd7', idea: 'Tượng a6 đè c4; cuộc chiến giành ô e4.' },
      { name: 'Bogo-Ấn', moves: 'd4 Nf6 c4 e6 Nf3 Bb4+ Bd2 Qe7 g3 Nc6 Nc3 Bxc3 Bxc3 Ne4', idea: 'Chiếu sớm để đổi tượng, cờ vững vàng.' },
    ],
  },
  {
    id: 'benoni', name: 'Benoni, Benko, Budapest', eco: 'A43–A79, A51–A59', group: 'Phòng thủ Ấn Độ', side: 'b',
    description: 'Đen tấn công trung tâm bằng ...c5 hoặc ...e5 sớm, tạo cờ mất cân bằng.',
    lines: [
      { name: 'Benoni hiện đại', moves: 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7 Be2 O-O O-O Re8', idea: 'Trắng đa số tốt trung tâm, Đen đa số cánh Hậu và tượng g7.' },
      { name: 'Gambit Benko', moves: 'd4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6 Nc3 d6 e4 Bxf1 Kxf1 g6 g3 Bg7 Kg2 O-O', idea: 'Đen thí tốt lấy áp lực bền lâu ở cột a và b.' },
      { name: 'Gambit Budapest', moves: 'd4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+ Nbd2 Qe7 e3 Ngxe5 Nxe5 Nxe5', idea: 'Đen thường lấy lại tốt e5 và có quân hoạt động.' },
      { name: 'Trompowsky', moves: 'd4 Nf6 Bg5 Ne4 Bf4 c5 f3 Qa5+ c3 Nf6 d5', idea: 'Trắng tránh lý thuyết bằng Bg5 ngay nước 2.' },
    ],
  },

  /* ---------------------------- Flank ---------------------------- */
  {
    id: 'english', name: 'Khai cuộc Anh', eco: 'A10–A39', group: 'Khai cuộc cánh', side: 'w',
    description: '1.c4 kiểm soát d5 từ cánh. Linh hoạt, có thể chuyển sang nhiều cấu trúc khác.',
    lines: [
      { name: 'Đối xứng', moves: 'c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 Nf6 O-O O-O d4 cxd4 Nxd4', idea: 'Hai tượng g2/g7 đối đầu trên đường chéo dài.' },
      { name: 'Sicilia đảo ngược', moves: 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7', idea: 'Trắng chơi Sicilia với một nước đi thêm.' },
      { name: 'Hệ thống Botvinnik', moves: 'c4 e5 Nc3 Nc6 g3 g6 Bg2 Bg7 e4 d6 Nge2 Nge7 O-O O-O d3', idea: 'Trắng khóa ô d5 bằng c4–e4, chơi f4 sau đó.' },
    ],
  },
  {
    id: 'reti', name: 'Réti, KIA, Bird, Larsen', eco: 'A00–A09', group: 'Khai cuộc cánh', side: 'w',
    description: 'Các khai cuộc linh hoạt bắt đầu bằng Nf3, f4 hoặc b3.',
    lines: [
      { name: 'Réti', moves: 'Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7 O-O O-O b3 c5 Bb2 Nc6', idea: 'Trắng tấn công trung tâm từ cánh bằng hai tượng fianchetto.' },
      { name: 'Ấn Độ cổ Vua cầm Trắng (KIA)', moves: 'Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4 d3 Nbd7 Nbd2 e5 e4', idea: 'Trắng dùng sơ đồ KID với một nước đi thêm.' },
      { name: 'Khai cuộc Bird', moves: 'f4 d5 Nf3 Nf6 e3 g6 b3 Bg7 Bb2 O-O Be2 c5 O-O', idea: 'f4 kiểm soát e5 — giống Hà Lan đảo ngược.' },
      { name: 'Gambit From (chống Bird)', moves: 'f4 e5 fxe5 d6 exd6 Bxd6 Nf3 g5', idea: 'Đen thí tốt để tấn công vua Trắng — cẩn thận bẫy Qh4#!' },
      { name: 'Larsen 1.b3', moves: 'b3 e5 Bb2 Nc6 e3 Nf6 Bb5 Bd6 Na3', idea: 'Tượng b2 đè e5, Trắng chơi linh hoạt.' },
    ],
  },
  {
    id: 'traps-white', name: 'Bẫy cho Trắng', eco: 'Bẫy', group: 'Bẫy khai cuộc', side: 'w',
    description: 'Những bẫy kinh điển Trắng giăng ra trong khai cuộc. Học để dùng — và để không bao giờ dính phải khi cầm Đen.',
    lines: [
      { name: 'Chiếu hết học trò', moves: 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#', idea: 'Hậu và tượng cùng đánh f7. Đen chặn được dễ dàng bằng ...g6 hoặc ...Qe7 — đừng mải phát triển mã mà quên f7.' },
      { name: 'Chiếu hết Legal', moves: 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#', idea: 'Trắng bỏ hậu! Nếu Đen tham ăn hậu, ba quân nhỏ chiếu hết vua. Đúng ra Đen nên ăn mã e5.' },
      { name: 'Mã ngạt trong Caro-Kann', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6 Nd6#', idea: 'Tốt e7 bị ghim vào vua bởi hậu e2, nên mã d6 chiếu hết — vua bị chính quân mình vây kín.' },
      { name: 'Bẫy Petrov: chiếu phát hiện', moves: 'e4 e5 Nf3 Nf6 Nxe5 Nxe4 Qe2 Nf6 Nc6+', idea: 'Mã nhảy đi mở đường hậu e2 chiếu vua và đồng thời tấn công hậu d8. Đen phải đi 3...d6 trước rồi mới ăn e4.' },
      { name: 'Phòng thủ Damiano bị trừng phạt', moves: 'e4 e5 Nf3 f6 Nxe5 fxe5 Qh5+ Ke7 Qxe5+ Kf7 Bc4+ d5 Bxd5+ Kg6', idea: '...f6 làm yếu vua. Trắng thí mã để kéo vua Đen ra giữa bàn và tấn công liên tục.' },
      { name: 'Bẫy Siberia (Smith-Morra)', moves: 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 h3 Nd4', idea: 'Ở đây Đen giăng bẫy: nếu 11.Nxd4?? thì ...Qh2#. Trắng cầm Smith-Morra phải nhớ thế này.' },
    ],
  },
  {
    id: 'traps-black', name: 'Bẫy cho Đen', eco: 'Bẫy', group: 'Bẫy khai cuộc', side: 'b',
    description: 'Đen cũng có những cú lừa chết người. Cầm Trắng nhớ kỹ để né.',
    lines: [
      { name: 'Chiếu hết kẻ ngốc', moves: 'f3 e5 g4 Qh4#', idea: 'Ván cờ ngắn nhất có thể: Trắng mở toang đường chéo e1–h4. Không bao giờ đẩy f và g sớm như vậy.' },
      { name: 'Bẫy Blackburne Shilling', moves: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', idea: 'Đen bỏ tốt e5 làm mồi. Nếu Trắng ăn và tiếp tục tham, hậu và mã Đen chiếu hết. Trắng nên đáp 4.O-O hoặc 4.Nxd4.' },
      { name: 'Gambit Stafford', moves: 'e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 d3 Bc5 Bg5 Nxe4 Bxd8 Bxf2+ Ke2 Bg4#', idea: 'Đen thí tốt để có thế công. Trắng tưởng ăn được hậu nhưng bị chiếu hết bởi hai tượng.' },
      { name: 'Bẫy Englund', moves: 'd4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4 Qd2 Bxc3 Qxc3 Qc1#', idea: 'Gambit Englund ít được chơi nhưng bẫy này rất hiệu quả: hậu Đen ăn tốt b2 rồi chiếu hết ở c1.' },
      { name: 'Bẫy cần câu (Fishing Pole)', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4 h3 h5 hxg4 hxg4 Ne1 Qh4 f3 g3', idea: 'Đen thí mã để mở cột h. Nếu Trắng ăn mã, hậu và tốt g3 đe dọa chiếu hết ở h2.' },
      { name: 'Bẫy con thuyền Noah', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 d4 b5 Bb3 Nxd4 Nxd4 exd4 Qxd4 c5 Qd5 Be6 Qc6+ Bd7 Qd5 c4', idea: 'Chuỗi tốt a6–b5–c4 nhốt tượng b3 của Trắng. Trắng không nên ăn lại tốt d4 bằng hậu quá sớm.' },
      { name: 'Bẫy con voi (Gambit Hậu)', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8', idea: 'Mã d5 trông như bị treo nhưng là mồi: nếu Trắng ăn, Đen được hơn một quân nhờ chiếu Bb4+.' },
      { name: 'Bẫy Lasker (Phản gambit Albin)', moves: 'd4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2 fxg1=N+ Rxg1 Bg4+', idea: 'Tốt Đen tiến tới hàng 1 và phong thành mã có chiếu! Sau đó Bg4+ xiên vua và hậu Trắng.' },
      { name: 'Bẫy Mortimer', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6 d3 Ne7 Nxe5 c6 Bc4 Qa5+', idea: 'Đen cố ý bỏ tốt e5. Khi mã Trắng ăn, ...c6 đuổi tượng và Qa5+ đánh đôi vua và mã e5.' },
    ],
  },
];

export const TOTAL_LINES = OPENINGS.reduce((sum, o) => sum + o.lines.length, 0);
