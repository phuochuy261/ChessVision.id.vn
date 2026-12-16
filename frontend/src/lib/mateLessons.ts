/**
 * Basic checkmates every player should know, each with a step-by-step guide and several
 * starting positions. White to move in every position; Stockfish defends with Black.
 */
export interface MateLesson {
  id: string;
  name: string;
  pieces: string;
  /** Moves White may use before the lesson counts as failed (the 50-move rule is the real limit). */
  moveLimit: number;
  intro: string;
  steps: string[];
  positions: string[];
  difficulty: 'Dễ' | 'Vừa' | 'Khó';
}

export const MATE_LESSONS: MateLesson[] = [
  {
    id: 'two-rooks', name: 'Hai Xe — chiếu hết bậc thang', pieces: 'Vua + 2 Xe', moveLimit: 15, difficulty: 'Dễ',
    intro: 'Hai xe thay nhau chiếu, mỗi lần đẩy vua đối phương lùi một hàng như bước xuống cầu thang. Không cần đến vua của bạn.',
    steps: [
      'Một xe "cắt" hàng (hoặc cột) để vua đối phương không vượt qua được.',
      'Xe còn lại chiếu ở hàng kế tiếp, buộc vua lùi thêm một hàng.',
      'Lặp lại: hai xe luân phiên, xe nào ở phía sau thì nhảy lên phía trước.',
      'Nếu vua đối phương tiến sát một xe để ăn nó, đưa xe đó sang cánh xa (cùng hàng) rồi tiếp tục.',
      'Khi vua bị dồn ra mép bàn, nước chiếu ở mép là chiếu hết.',
    ],
    positions: ['8/8/3k4/8/8/8/6K1/R6R w - - 0 1', '8/8/8/8/4k3/8/R7/1R4K1 w - - 0 1', '4k3/8/8/8/8/8/1K6/6RR w - - 0 1'],
  },
  {
    id: 'queen-rook', name: 'Hậu + Xe', pieces: 'Vua + Hậu + Xe', moveLimit: 12, difficulty: 'Dễ',
    intro: 'Giống bậc thang của hai xe nhưng hậu còn mạnh hơn: thường chỉ cần vài nước.',
    steps: [
      'Dùng xe hoặc hậu khóa một hàng phía sau vua đối phương.',
      'Quân còn lại chiếu ở hàng kế tiếp; hậu còn kiểm soát cả đường chéo nên vua thoát rất khó.',
      'Giữ hậu và xe cách xa vua đối phương để nó không tấn công được quân của bạn.',
      'Chiếu hết ở mép bàn: một quân chiếu, quân kia giữ hàng bên cạnh.',
    ],
    positions: ['8/8/8/3k4/8/8/8/QR2K3 w - - 0 1', '8/8/1k6/8/8/8/8/4K1RQ w - - 0 1', '8/5k2/8/8/8/8/8/R2QK3 w - - 0 1'],
  },
  {
    id: 'queen', name: 'Vua + Hậu', pieces: 'Vua + Hậu', moveLimit: 25, difficulty: 'Vừa',
    intro: 'Hậu một mình không chiếu hết được: cần dồn vua đối phương ra mép bàn rồi đưa vua mình lại gần.',
    steps: [
      'Đặt hậu cách vua đối phương một nước mã — hậu tạo ra một "chiếc hộp" vua không thể thoát.',
      'Mỗi khi vua đối phương di chuyển, hậu đi theo, giữ khoảng cách nước mã để thu nhỏ chiếc hộp.',
      'Khi vua đối phương bị nhốt ở mép bàn, dừng thu hẹp và đưa vua của bạn lại gần.',
      'Coi chừng hết nước (hòa): luôn để vua đối phương còn ít nhất một ô đi nếu bạn chưa chiếu hết.',
      'Chiếu hết: hậu chiếu ở mép bàn, được vua bảo vệ (hậu đứng ngay trước vua đối phương) hoặc vua bạn đứng đối diện.',
    ],
    positions: ['8/8/8/4k3/8/8/8/4K2Q w - - 0 1', '8/8/3k4/8/8/8/1Q6/6K1 w - - 0 1', '8/8/8/8/3k4/8/8/K6Q w - - 0 1'],
  },
  {
    id: 'rook', name: 'Vua + Xe', pieces: 'Vua + Xe', moveLimit: 35, difficulty: 'Vừa',
    intro: 'Tàn cuộc quan trọng nhất: xe cắt vua, vua của bạn hỗ trợ, và nước chờ khi cần.',
    steps: [
      'Dùng xe cắt vua đối phương theo một hàng hoặc một cột, nhốt nó vào phần nhỏ của bàn cờ.',
      'Đưa vua của bạn lại gần. Mục tiêu là đứng "đối diện" vua đối phương (cùng cột, cách một ô).',
      'Khi hai vua đối diện, xe chiếu theo hàng đó — vua đối phương phải lùi thêm một hàng.',
      'Nếu chưa đối diện được, dùng một nước chờ bằng xe (đi dọc hàng đang cắt) để đổi lượt đi.',
      'Giữ xe cách xa vua đối phương; nếu nó đến gần, chuyển xe sang đầu bên kia của hàng.',
      'Lặp lại đến khi vua đối phương ở mép bàn: chiếu khi hai vua đối diện là chiếu hết.',
    ],
    positions: ['8/8/8/4k3/8/8/8/R3K3 w - - 0 1', '8/8/3k4/8/8/8/8/5RK1 w - - 0 1', '8/4k3/8/8/8/8/2K5/7R w - - 0 1'],
  },
  {
    id: 'two-bishops', name: 'Hai Tượng', pieces: 'Vua + 2 Tượng', moveLimit: 40, difficulty: 'Khó',
    intro: 'Hai tượng đứng cạnh nhau tạo thành bức tường chéo. Vua đối phương bị dồn vào góc, rồi chiếu hết bằng tượng.',
    steps: [
      'Đặt hai tượng cạnh nhau ở trung tâm: chúng chặn hai đường chéo liền kề — vua đối phương không vượt qua được.',
      'Đưa vua của bạn lên hỗ trợ; tượng chỉ di chuyển từng chút để thu hẹp vùng của vua đối phương.',
      'Dồn vua về mép bàn rồi về một góc bất kỳ.',
      'Cẩn thận hết nước: ở góc, vua đối phương thường chỉ còn 1–2 ô — luôn để lại một ô nếu chưa chiếu hết.',
      'Chiếu hết: một tượng chiếu ở góc, tượng kia khóa đường chéo bên cạnh, vua bạn giữ các ô còn lại.',
    ],
    positions: ['8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', '8/8/3k4/8/8/8/2K5/4BB2 w - - 0 1', '8/8/8/8/8/5k2/8/1BB1K3 w - - 0 1'],
  },
  {
    id: 'bishop-knight', name: 'Mã + Tượng', pieces: 'Vua + Mã + Tượng', moveLimit: 50, difficulty: 'Khó',
    intro: 'Khó nhất trong các chiếu hết cơ bản: chỉ chiếu hết được ở góc cùng màu với tượng, và cần trong vòng 50 nước.',
    steps: [
      'Xác định góc cùng màu với ô tượng đứng — đó là góc chiếu hết. Ở góc khác chỉ có thể hòa.',
      'Dùng vua, mã và tượng dồn vua đối phương ra mép bàn (bất kỳ góc nào trước cũng được).',
      'Nếu vua đối phương chạy vào góc sai màu, đẩy nó dọc mép bàn sang góc đúng màu bằng "đường chữ W" của mã.',
      'Tượng giữ các ô cùng màu, mã che các ô khác màu mà tượng không với tới.',
      'Chiếu hết ở góc đúng: vua bạn đứng chéo phía trước, tượng chiếu theo đường chéo, mã giữ ô thoát.',
    ],
    positions: ['8/8/8/4k3/8/8/8/4KBN1 w - - 0 1', '7k/8/8/8/8/8/8/4KBN1 w - - 0 1', '8/8/8/8/8/2k5/8/3BKN2 w - - 0 1'],
  },
];
