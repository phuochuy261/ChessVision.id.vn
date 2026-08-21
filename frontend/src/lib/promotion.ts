export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type ChessColor = 'w' | 'b';

interface PawnLike {
  type: string;
  color: string;
}

export interface PendingPromotion {
  from: string;
  to: string;
  color: ChessColor;
}

export const PROMOTION_PIECES: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];

export function requiresPromotion(piece: PawnLike | undefined, targetSquare: string): piece is PawnLike & { color: ChessColor } {
  if (piece?.type !== 'p') return false;
  return (piece.color === 'w' && targetSquare[1] === '8')
    || (piece.color === 'b' && targetSquare[1] === '1');
}

export function promotionUci(from: string, to: string, promotion: PromotionPiece): string {
  return `${from}${to}${promotion}`;
}
