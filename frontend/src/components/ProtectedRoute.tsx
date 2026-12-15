import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/** Lets in logged-in users and guests. `accountOnly` pages (settings) need a real account. */
export default function ProtectedRoute({ children, accountOnly = false }: { children: React.ReactNode; accountOnly?: boolean }) {
  const { user, loading, isGuest } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-dark flex items-center justify-center text-gray-300">
        Đang tải...
      </div>
    );
  }

  if (!user && !(isGuest && !accountOnly)) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <>{children}</>;
}
