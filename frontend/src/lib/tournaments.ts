import type { TimeControl } from './online';

export type TournamentFormat = 'swiss' | 'round_robin' | 'arena';
export type TournamentStatus = 'registering' | 'running' | 'finished' | 'cancelled';
export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export interface TournamentSummary {
  id: string;
  name: string;
  creatorName: string;
  format: TournamentFormat;
  timeControl: TimeControl;
  rounds: number;
  totalRounds: number;
  durationMinutes: number;
  maxPlayers: number;
  playerCount: number;
  hasPassword: boolean;
  status: TournamentStatus;
  startsAt: number | null;
  startedAt: number | null;
  endsAt: number | null;
  finishedAt: number | null;
  currentRound: number;
  createdAt: number;
  winner: { name: string; score: number } | null;
  isOwner?: boolean;
  joined?: boolean;
}

export interface TournamentPlayer {
  key: number;
  name: string;
  userId: string | null;
  withdrawn: boolean;
  paused: boolean;
  online: boolean;
  gameId: string | null;
}

export interface Standing {
  rank: number;
  key: number;
  name: string;
  userId: string | null;
  withdrawn: boolean;
  score: number;
  played: number;
  wins: number;
  tiebreaks: number[];
  roundResults: string[];
  history: number[];
}

export interface TournamentGame {
  gameId: string | null;
  round: number;
  white: { key: number; name: string | null };
  black: { key: number; name: string | null } | null;
  result: GameResult;
  status: 'playing' | 'done';
  termination: string | null;
}

export interface TournamentDetail extends TournamentSummary {
  description: string;
  roundBreakSeconds: number;
  nextRoundAt: number | null;
  notice: string | null;
  serverNow: number;
  tiebreakLabels: string[];
  tiebreakHelp: string[];
  players: TournamentPlayer[];
  standings: Standing[];
  games: TournamentGame[];
}

export interface Viewer {
  isOwner: boolean;
  isAdmin?: boolean;
  key: number | null;
  joined: boolean;
  withdrawn: boolean;
  paused: boolean;
  canJoin: boolean;
  joinBlockedReason: string | null;
}

export interface TournamentAward {
  id: string;
  tournamentId: string;
  tournamentName: string;
  creatorName: string;
  format: TournamentFormat;
  place: number;
  score: number;
  playerCount: number;
  createdAt: string;
}

export const FORMAT_INFO: Record<TournamentFormat, { label: string; short: string; description: string }> = {
  swiss: {
    label: 'Hệ Thụy Sĩ',
    short: 'Thụy Sĩ',
    description: 'Mỗi vòng ghép người cùng điểm với nhau, không gặp lại đối thủ cũ. Đấu đủ số vòng chủ giải đặt.',
  },
  round_robin: {
    label: 'Vòng tròn',
    short: 'Vòng tròn',
    description: 'Mỗi kỳ thủ gặp tất cả những người còn lại (1 lượt hoặc nhiều lượt đổi màu quân).',
  },
  arena: {
    label: 'Arena (ghép ngẫu nhiên)',
    short: 'Arena',
    description: 'Trong X phút, ai xong ván là được ghép ngay với người khác (không gặp lại đối thủ vừa đấu). Nhiều điểm nhất thắng.',
  },
};

export const STATUS_INFO: Record<TournamentStatus, { label: string; className: string }> = {
  registering: { label: 'Sắp diễn ra', className: 'border-sky-400/30 bg-sky-400/10 text-sky-200' },
  running: { label: 'Đang diễn ra', className: 'border-[#7FA650]/40 bg-[#7FA650]/15 text-[#b7d798]' },
  finished: { label: 'Đã kết thúc', className: 'border-white/10 bg-white/[0.05] text-[#aaa]' },
  cancelled: { label: 'Đã hủy', className: 'border-[#D9534F]/30 bg-[#D9534F]/10 text-[#ef8d89]' },
};

export function formatScore(score: number): string {
  const whole = Math.floor(score);
  const half = score - whole >= 0.5;
  if (!half) return String(whole);
  return whole === 0 ? '½' : `${whole}½`;
}

export function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, '').replace('.', ',');
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d > 0) return `${d} ngày ${h} giờ`;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDateTime(ms: number | string): string {
  return new Date(ms).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** "2026-12-15T21:30" for <input type="datetime-local"> in local time. */
export function toLocalInput(ms: number | null): string {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const PLACE_INFO: Record<number, { label: string; color: string; ring: string }> = {
  1: { label: 'Vô địch', color: 'text-amber-300', ring: 'from-amber-300/30 to-amber-500/5 border-amber-300/40' },
  2: { label: 'Á quân', color: 'text-slate-200', ring: 'from-slate-200/20 to-slate-400/5 border-slate-300/30' },
  3: { label: 'Hạng ba', color: 'text-orange-300', ring: 'from-orange-400/20 to-orange-600/5 border-orange-400/30' },
};
