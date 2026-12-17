import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_BASE_URL } from './api';
import { getGuestId } from '../context/AuthContext';

export type Color = 'w' | 'b';

export interface TimeControl {
  initial: number; // seconds
  increment: number; // seconds
}

export interface OnlineSeat {
  name: string;
  isGuest: boolean;
  connected: boolean;
  /** Round trip to the server in ms (null when unknown). */
  pingMs?: number | null;
  /** Left the game: ms until they lose if they do not come back. */
  awayMs?: number | null;
  /** How many more times this player may leave the site before losing on the spot. */
  leavesLeft?: number;
}

export interface OnlineState {
  id: string;
  fen: string;
  moves: string[];
  lastMove: { from: string; to: string } | null;
  turn: Color;
  inCheck: boolean;
  white: OnlineSeat;
  black: OnlineSeat;
  timeControl: TimeControl;
  clock: { whiteMs: number; blackMs: number; running: Color | null; firstMoveDeadlineMs: number | null };
  status: 'playing' | 'ended';
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  termination: string | null;
  drawOffer: Color | null;
  tournament: { id: string; name: string; round: number } | null;
  variant: 'standard' | 'chess960' | 'custom';
  startFen: string;
  /** Chess960 only: rook squares that may still castle. */
  castlingRights: string[] | null;
  /** Both clocks stopped while this player is away. */
  pause?: { color: Color; remainingMs: number } | null;
  pausesLeft?: Record<Color, number>;
}

/** The player's game in progress, as every page sees it. */
export interface ActiveGame {
  gameId: string | null;
  playing?: boolean;
  color?: Color;
  opponent?: string;
  awayMs?: number | null;
  result?: string;
  termination?: string | null;
  /** Local time the summary arrived (to count awayMs down). */
  receivedAt: number;
}

export interface Me {
  id: string;
  name: string;
  isGuest: boolean;
  isAdmin?: boolean;
  activeGameId: string | null;
}

export interface LobbyStats {
  online: number;
  playing: number;
  seeks: Record<string, number>;
  /** Everyone waiting in the lobby (any time control / variant / random). */
  waiting?: number;
}

export const tcKey = (tc: TimeControl) => `${tc.initial}+${tc.increment}`;

export function formatTimeControl(tc: TimeControl): string {
  const minutes = tc.initial / 60;
  const label = Number.isInteger(minutes) ? String(minutes) : minutes < 1 ? ({ 15: '¼', 30: '½', 45: '¾' } as Record<number, string>)[tc.initial] || minutes.toFixed(1) : minutes.toFixed(1);
  return `${label}+${tc.increment}`;
}

/** Lichess-style category from the estimated game duration (initial + 40 × increment). */
export function speedOf(tc: TimeControl): 'Bullet' | 'Blitz' | 'Rapid' | 'Classical' {
  const estimate = tc.initial + 40 * tc.increment;
  if (estimate < 180) return 'Bullet';
  if (estimate < 480) return 'Blitz';
  if (estimate < 1500) return 'Rapid';
  return 'Classical';
}

export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSeconds = Math.floor(safe / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  if (safe < 10_000) return `${minutes}:${String(seconds).padStart(2, '0')}.${Math.floor((safe % 1000) / 100)}`;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

let socket: Socket | null = null;
let socketAuthKey = '';
let currentMe: Me | null = null;
const meListeners = new Set<(me: Me | null) => void>();

function authPayload() {
  const token = localStorage.getItem('token');
  return token ? { token } : { guestId: getGuestId() };
}

/** One shared connection; recreated when the user logs in or out. */
export function getSocket(): Socket {
  const auth = authPayload();
  const key = JSON.stringify(auth);
  if (socket && key === socketAuthKey) return socket;
  socket?.disconnect();
  currentMe = null;
  meListeners.forEach((listener) => listener(null));
  socketAuthKey = key;
  socket = io(API_BASE_URL, { auth, transports: ['websocket', 'polling'], reconnectionDelayMax: 4000 });
  // The server measures our round trip to forgive network delay on the clock.
  socket.on('net:ping', (_sentAt: number, ack?: () => void) => { if (typeof ack === 'function') ack(); });
  socket.on('me', (me: Me) => {
    currentMe = me;
    meListeners.forEach((listener) => listener(me));
  });
  return socket;
}

/** Calls an event with an acknowledgement, rejecting after a timeout. */
export function request<T = Record<string, unknown>>(event: string, payload?: unknown, timeoutMs = 10_000): Promise<T> {
  const s = getSocket();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { meListeners.delete(onReady); reject(new Error('Máy chủ không phản hồi, vui lòng thử lại')); }, timeoutMs);
    const done = (response: T) => {
      clearTimeout(timer);
      resolve(response);
    };
    const send = () => {
      if (payload === undefined) s.emit(event, done);
      else s.emit(event, payload, done);
    };
    // The server registers its handlers only after identifying the connection
    // (it then sends "me"); an event sent earlier would be dropped.
    function onReady(me: Me | null) {
      if (!me) return;
      meListeners.delete(onReady);
      send();
    }
    if (currentMe) send();
    else meListeners.add(onReady);
  });
}

/** Connection status + identity + lobby stats, for components. */
export function useOnline() {
  const s = getSocket();
  const [connected, setConnected] = useState(s.connected);
  const [me, setMe] = useState<Me | null>(currentMe);
  const [stats, setStats] = useState<LobbyStats | null>(null);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      s.emit('lobby:stats', (value: LobbyStats) => setStats(value));
    };
    const onDisconnect = () => setConnected(false);
    const onStats = (value: LobbyStats) => setStats(value);
    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);
    s.on('lobby:stats', onStats);
    meListeners.add(setMe);
    if (s.connected) onConnect();
    return () => {
      s.off('connect', onConnect);
      s.off('disconnect', onDisconnect);
      s.off('lobby:stats', onStats);
      meListeners.delete(setMe);
    };
  }, [s]);

  return { socket: s, connected, me, stats };
}

export const PRESETS: TimeControl[] = [
  { initial: 60, increment: 0 },
  { initial: 120, increment: 1 },
  { initial: 180, increment: 0 },
  { initial: 180, increment: 2 },
  { initial: 300, increment: 0 },
  { initial: 300, increment: 3 },
  { initial: 600, increment: 0 },
  { initial: 600, increment: 5 },
  { initial: 900, increment: 10 },
  { initial: 1800, increment: 0 },
  { initial: 1800, increment: 20 },
];

/**
 * Whether the player has an online game in progress (on any page). The server
 * pushes "game:active" whenever that game changes; we also ask on (re)connect.
 */
export function useActiveGame(): ActiveGame | null {
  const hasIdentity = Boolean(localStorage.getItem('token') || localStorage.getItem('guestId'));
  const [active, setActive] = useState<ActiveGame | null>(null);
  useEffect(() => {
    if (!hasIdentity) return;
    const s = getSocket();
    let cancelled = false;
    const set = (value: Omit<ActiveGame, 'receivedAt'>) => { if (!cancelled) setActive({ ...value, receivedAt: Date.now() }); };
    const ask = () => { request<Omit<ActiveGame, 'receivedAt'>>('game:active').then(set).catch(() => {}); };
    s.on('game:active', set);
    s.on('connect', ask);
    s.on('game:start', ask);
    ask();
    return () => { cancelled = true; s.off('game:active', set); s.off('connect', ask); s.off('game:start', ask); };
  }, [hasIdentity]);
  return active;
}
