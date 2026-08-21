import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from 'chess.js';
import { promotionUci, requiresPromotion, type PromotionPiece } from './promotion.ts';

test('white promotion is pending until a piece is selected, then undo restores the pawn', () => {
  const chess = new Chess('7k/4P3/8/8/8/8/8/K7 w - - 0 1');
  assert.equal(requiresPromotion(chess.get('e7'), 'e8'), true);
  assert.equal(chess.fen(), '7k/4P3/8/8/8/8/8/K7 w - - 0 1');

  const move = chess.move({ from: 'e7', to: 'e8', promotion: 'r' });
  assert.equal(move.promotion, 'r');
  assert.match(move.san, /^e8=R/);
  assert.equal(promotionUci(move.from, move.to, move.promotion as PromotionPiece), 'e7e8r');
  const promotedFen = chess.fen();
  chess.undo();
  assert.equal(chess.get('e7')?.type, 'p');
  chess.move({ from: 'e7', to: 'e8', promotion: 'r' });
  assert.equal(chess.fen(), promotedFen);
});

test('black can underpromote and the selected piece is preserved in FEN and UCI', () => {
  const chess = new Chess('k7/8/8/8/8/8/4p3/7K b - - 0 1');
  assert.equal(requiresPromotion(chess.get('e2'), 'e1'), true);

  const move = chess.move({ from: 'e2', to: 'e1', promotion: 'n' });
  assert.equal(move.promotion, 'n');
  assert.match(move.san, /^e1=N/);
  assert.equal(chess.get('e1')?.type, 'n');
  assert.equal(chess.get('e1')?.color, 'b');
  assert.equal(promotionUci(move.from, move.to, move.promotion as PromotionPiece), 'e2e1n');
});

test('non-pawns and pawns away from their final rank do not promote', () => {
  assert.equal(requiresPromotion({ type: 'p', color: 'w' }, 'e7'), false);
  assert.equal(requiresPromotion({ type: 'p', color: 'b' }, 'e2'), false);
  assert.equal(requiresPromotion({ type: 'r', color: 'w' }, 'e8'), false);
});

test('all four FIDE promotion choices produce an explicit UCI suffix', () => {
  assert.deepEqual(
    (['q', 'r', 'b', 'n'] as const).map((piece) => promotionUci('a7', 'a8', piece)),
    ['a7a8q', 'a7a8r', 'a7a8b', 'a7a8n'],
  );
});
