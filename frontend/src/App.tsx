import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Dashboard from './pages/Dashboard';
import GameAnalysis from './pages/GameAnalysis';
import PlayChess from './pages/PlayChess';
import OnlineLobby from './pages/OnlineLobby';
import OnlineGame from './pages/OnlineGame';
import AppShell from './components/layout/AppShell';
import SettingsPage from './pages/Settings';
import Contact from './pages/Contact';
import Tournaments from './pages/Tournaments';
import TournamentDetail from './pages/TournamentDetail';
import Profile from './pages/Profile';
import Landing from './pages/Landing';
import Friends from './pages/Friends';
import Openings from './pages/Openings';
import Puzzles from './pages/Puzzles';
import PuzzleSolve from './pages/PuzzleSolve';
import Admin from './pages/Admin';
import { ThemeProvider } from './context/ThemeContext';
import { EngineProvider } from './context/EngineContext';

function App() {
  return (
    <ThemeProvider><EngineProvider><AuthProvider>
      <Router>
        <Routes>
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
          <Route path="/openings" element={<ProtectedRoute publicPage><AppShell><Openings /></AppShell></ProtectedRoute>} />
          <Route path="/puzzles" element={<ProtectedRoute publicPage><AppShell><Puzzles /></AppShell></ProtectedRoute>} />
          <Route path="/puzzles/:id" element={<ProtectedRoute publicPage><AppShell><PuzzleSolve /></AppShell></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute><AppShell><Admin /></AppShell></ProtectedRoute>} />
          <Route path="/friends" element={<ProtectedRoute><AppShell><Friends /></AppShell></ProtectedRoute>} />
          <Route path="/profile/:id" element={<ProtectedRoute><AppShell><Profile /></AppShell></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Router>
    </AuthProvider></EngineProvider></ThemeProvider>
  );
}

export default App;
