import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? 'http://localhost:5000' : window.location.origin);

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10 * 60 * 1000, // analysis can take several minutes
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401) {
      const path = window.location.pathname;
      const guest = localStorage.getItem('guestMode') === '1' && !localStorage.getItem('token');
      if (!guest && !path.startsWith('/login') && !path.startsWith('/register') && !path.startsWith('/forgot-password') && !path.startsWith('/reset-password')) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        // Soft redirect — AuthContext will also clear state
        if (!path.startsWith('/login')) {
          window.location.assign('/login');
        }
      }
    }
    return Promise.reject(error);
  }
);

export interface User {
  id: string;
  email: string;
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  isAdmin?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AnalysisData {
  id: string;
  moveId: string;
  evalType: string;
  evalScore: number;
  bestMove: string;
  bestMoveUci?: string | null;
  depth: number;
  moveQuality: string;
  suggestionMove?: string | null;
  evalBeforeType?: string | null;
  evalBeforeScore?: number | null;
  bestLineUci?: string | null;
  punishmentLineUci?: string | null;
  classificationReason?: string | null;
  winChanceBefore?: number | null;
  winChanceAfter?: number | null;
}

export interface MoveData {
  id: string;
  gameId: string;
  moveNumber: number;
  ply: number;
  notation: string;
  fenBefore: string;
  fenAfter: string;
  color: string;
  analysis?: AnalysisData | null;
}

export interface StatisticsData {
  id: string;
  gameId: string;
  totalMoves: number;
  blunderCount: number;
  mistakeCount: number;
  inaccuracyCount: number;
  bestCount: number;
  excellentCount: number;
  goodCount: number;
  bookCount: number;
  accuracy: number;
  whiteAccuracy?: number;
  blackAccuracy?: number;
  avgCentipawnLoss: number;
  whiteAvgCentipawnLoss?: number;
  blackAvgCentipawnLoss?: number;
}

export interface GameData {
  id: string;
  userId?: string | null;
  event?: string | null;
  site?: string | null;
  date?: string | null;
  white: string;
  black: string;
  whiteElo?: number | null;
  blackElo?: number | null;
  result: string;
  engineSource?: string | null;
  pgnText: string;
  createdAt: string;
  updatedAt: string;
  moves: MoveData[];
  statistics?: StatisticsData | null;
}

export function getErrorMessage(error: unknown, fallback = 'Có lỗi xảy ra'): string {
  if (axios.isAxiosError(error)) {
    return (error.response?.data as { message?: string })?.message || error.message || fallback;
  }
  if (error instanceof Error) return error.message;
  return fallback;
}
