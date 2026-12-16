import { defaultPieces } from 'react-chessboard';
import { PROMOTION_PIECES, type ChessColor, type PromotionPiece } from '../../lib/promotion';

interface PromotionPickerProps {
  color: ChessColor;
  square: string;
  orientation: 'white' | 'black';
  onSelect: (piece: PromotionPiece) => void;
}

const LABELS: Record<PromotionPiece, string> = {
  q: 'Hậu',
  r: 'Xe',
  b: 'Tượng',
  n: 'Mã',
};

export default function PromotionPicker({ color, square, orientation, onSelect }: PromotionPickerProps) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  const column = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 8 - rank : rank - 1;
  const anchor = Math.min(75, Math.max(25, (column + 0.5) * 12.5));
  const opensBelow = row < 4;

  return (
    <div
      className="absolute z-30 w-[min(15rem,92%)] animate-[promotion-in_200ms_ease-out] rounded-xl border border-white/15 bg-bg-panel/98 p-2 shadow-2xl backdrop-blur"
      style={{
        left: `${anchor}%`,
        transformOrigin: opensBelow ? 'top center' : 'bottom center',
        ...(opensBelow
          ? { top: `calc(${(row + 1) * 12.5}% + 6px)`, transform: 'translateX(-50%)' }
          : { bottom: `calc(${(8 - row) * 12.5}% + 6px)`, transform: 'translateX(-50%)' }),
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Chọn quân phong cấp"
    >
      <div className="mb-1.5 px-1 text-center text-xs font-semibold text-white/70">Chọn quân phong cấp</div>
      <div className="grid grid-cols-4 gap-1.5">
        {PROMOTION_PIECES.map((piece) => {
          const Piece = defaultPieces[`${color}${piece.toUpperCase()}`];
          return (
            <button
              key={piece}
              type="button"
              title={LABELS[piece]}
              aria-label={`Phong cấp thành ${LABELS[piece]}`}
              onClick={() => onSelect(piece)}
              className="aspect-square rounded-lg border border-transparent bg-white/5 p-1 transition duration-200 hover:-translate-y-0.5 hover:border-brand-primary/70 hover:bg-brand-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              {Piece ? <Piece svgStyle={{ width: '100%', height: '100%' }} /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
