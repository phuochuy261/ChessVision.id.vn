// Checks every opening line in src/lib/openings.ts is legal (node scripts/check-openings.mjs).
import fs from 'node:fs';
import { Chess } from 'chess.js';
const src = fs.readFileSync(new URL('../src/lib/openings.ts', import.meta.url), 'utf8');
const lines = [...src.matchAll(/name: '([^']+)', moves: '([^']+)'/g)];
let bad = 0;
for (const [, name, moves] of lines) {
  const chess = new Chess();
  for (const san of moves.split(' ')) {
    try { chess.move(san); } catch { console.log(`ILLEGAL ${san} in "${name}" after: ${chess.history().join(' ')}`); bad++; break; }
  }
}
console.log(`${lines.length} lines checked, ${bad} broken`);
process.exit(bad ? 1 : 0);
