import { lazy, Suspense, type ComponentType } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import AppShell from './components/layout/AppShell';
import Landing from './pages/Landing';
import { ThemeProvider } from './context/ThemeContext';
import { EngineProvider } from './context/EngineContext';

/**
 * Pages load on demand so the first visit only downloads what it shows.
 * After a deploy, an open tab may ask for a chunk whose old hash no longer exists:
 * reload once to pick up the new build instead of showing a blank page.
 */
function lazyPage<T extends ComponentType<object>>(load: () => Promise<{ default: T }>) {
  return lazy(() => load().then((mod) => {
    sessionStorage.removeItem('chunkReload');
    return mod;
  }).catch((err) => {
    if (!sessionStorage.getItem('chunkReload')) {
      sessionStorage.setItem('chunkReload', '1');
      window.location.reload();
      return new Promise<{ default: T }>(() => {});
    }
    throw err;
  }));
}

const ForgotPassword = lazyPage(() => import('./pages/ForgotPassword'));
const ResetPassword = lazyPage(() => import('./pages/ResetPassword'));
const Dashboard = lazyPage(() => import('./pages/Dashboard'));
const GameAnalysis = lazyPage(() => import('./pages/GameAnalysis'));
const PlayChess = lazyPage(() => import('./pages/PlayChess'));
const OnlineLobby = lazyPage(() => import('./pages/OnlineLobby'));
const OnlineGame = lazyPage(() => import('./pages/OnlineGame'));
const SettingsPage = lazyPage(() => import('./pages/Settings'));
const Contact = lazyPage(() => import('./pages/Contact'));
const Guide = lazyPage(() => import('./pages/Guide'));
const Learn = lazyPage(() => import('./pages/Learn'));
const Tournaments = lazyPage(() => import('./pages/Tournaments'));
const TournamentDetail = lazyPage(() => import('./pages/TournamentDetail'));
const Profile = lazyPage(() => import('./pages/Profile'));
const Friends = lazyPage(() => import('./pages/Friends'));
const Openings = lazyPage(() => import('./pages/Openings'));
const Puzzles = lazyPage(() => import('./pages/Puzzles'));
const PuzzleSolve = lazyPage(() => import('./pages/PuzzleSolve'));
const Mates = lazyPage(() => import('./pages/Mates'));
const Admin = lazyPage(() => import('./pages/Admin'));

function PageLoading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-label="Đang tải">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-brand-primary" />
    </div>
  );
}

function App() {
  return (
    <ThemeProvider><EngineProvider><AuthProvider>
      <Router>
        <Suspense fallback={<PageLoading />}><Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route
            path="/contact"
            element={<ProtectedRoute publicPage><AppShell><Contact /></AppShell></ProtectedRoute>}
          />
          <Route
            path="/guide"
            element={<ProtectedRoute publicPage><AppShell><Guide /></AppShell></ProtectedRoute>}
          />
          <Route
            path="/settings"
            element={<ProtectedRoute><AppShell><SettingsPage /></AppShell></ProtectedRoute>}
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <AppShell><Dashboard /></AppShell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/analysis/:id"
            element={
              <ProtectedRoute>
                <AppShell><GameAnalysis /></AppShell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/play/:mode"
            element={
              <ProtectedRoute>
                <AppShell><PlayChess /></AppShell>
              </ProtectedRoute>
            }
          />
          <Route
            path="/recognition"
            element={
              <ProtectedRoute>
                <AppShell><PlayChess initialRecognitionMode /></AppShell>
              </ProtectedRoute>
            }
          />
          <Route path="/online" element={<ProtectedRoute><AppShell><OnlineLobby /></AppShell></ProtectedRoute>} />
          <Route path="/online/setup" element={<ProtectedRoute><AppShell><PlayChess onlineSetup /></AppShell></ProtectedRoute>} />
          <Route path="/online/invite/:code" element={<ProtectedRoute><AppShell><OnlineLobby /></AppShell></ProtectedRoute>} />
          <Route path="/online/game/:gameId" element={<ProtectedRoute><AppShell><OnlineGame /></AppShell></ProtectedRoute>} />
          <Route path="/tournaments" element={<ProtectedRoute publicPage><AppShell><Tournaments /></AppShell></ProtectedRoute>} />
          <Route path="/tournaments/:id" element={<ProtectedRoute publicPage><AppShell><TournamentDetail /></AppShell></ProtectedRoute>} />
          <Route path="/learn" element={<ProtectedRoute publicPage><AppShell><Learn /></AppShell></ProtectedRoute>} />
          <Route path="/openings" element={<ProtectedRoute publicPage><AppShell><Openings /></AppShell></ProtectedRoute>} />
          <Route path="/puzzles" element={<ProtectedRoute publicPage><AppShell><Puzzles /></AppShell></ProtectedRoute>} />
          <Route path="/mates" element={<ProtectedRoute publicPage><AppShell><Mates /></AppShell></ProtectedRoute>} />
          <Route path="/puzzles/:id" element={<ProtectedRoute publicPage><AppShell><PuzzleSolve /></AppShell></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute><AppShell><Admin /></AppShell></ProtectedRoute>} />
          <Route path="/friends" element={<ProtectedRoute><AppShell><Friends /></AppShell></ProtectedRoute>} />
          <Route path="/profile/:id" element={<ProtectedRoute><AppShell><Profile /></AppShell></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes></Suspense>
      </Router>
    </AuthProvider></EngineProvider></ThemeProvider>
  );
}

export default App;
