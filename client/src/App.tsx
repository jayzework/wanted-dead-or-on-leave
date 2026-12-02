import type { ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { Loading } from './components/ui';
import { ForcePasswordChange } from './components/ForcePasswordChange';
import { LoginPage } from './pages/Login';
import { DashboardPage } from './pages/Dashboard';
import { PostersPage } from './pages/Posters';
import { PosterDetailPage } from './pages/PosterDetail';
import { PosterFormPage } from './pages/PosterForm';
import { SightingsPage } from './pages/Sightings';
import { InvestigationsPage } from './pages/Investigations';
import { InvestigationDetailPage } from './pages/InvestigationDetail';
import { LeaderboardPage } from './pages/Leaderboard';
import { UsersPage } from './pages/Users';
import { RegisterPage } from './pages/Register';
import { ProfilePage } from './pages/Profile';
import { ActivityPage } from './pages/Activity';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Loading label="Checking your badge…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.mustChangePassword) return <ForcePasswordChange />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <Forbidden />;
  return <>{children}</>;
}

function Forbidden() {
  return (
    <div className="card mx-auto mt-10 max-w-md p-10 text-center">
      <div className="text-5xl">🚫</div>
      <h1 className="heading-western mt-3 text-2xl">Sheriffs Only</h1>
      <p className="mt-2 text-sm text-ink-soft">This part of the office is restricted to administrators.</p>
      <Link to="/" className="btn-primary mt-5">
        Back to the dashboard
      </Link>
    </div>
  );
}

function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-md p-10 text-center">
      <div className="text-5xl">🌵</div>
      <h1 className="heading-western mt-3 text-2xl">Nothin’ out here but tumbleweeds</h1>
      <p className="mt-2 text-sm text-ink-soft">The page you’re looking for has gone missing. Perhaps file a poster?</p>
      <Link to="/" className="btn-primary mt-5">
        Head back to town
      </Link>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="posters" element={<PostersPage />} />
        <Route path="posters/new" element={<PosterFormPage />} />
        <Route path="posters/:id" element={<PosterDetailPage />} />
        <Route path="posters/:id/edit" element={<PosterFormPage />} />
        <Route path="sightings" element={<SightingsPage />} />
        <Route path="investigations" element={<InvestigationsPage />} />
        <Route path="investigations/:id" element={<InvestigationDetailPage />} />
        <Route path="leaderboard" element={<LeaderboardPage />} />
        <Route
          path="users"
          element={
            <RequireAdmin>
              <UsersPage />
            </RequireAdmin>
          }
        />
        <Route
          path="users/new"
          element={
            <RequireAdmin>
              <RegisterPage />
            </RequireAdmin>
          }
        />
        <Route path="users/:id" element={<ProfilePage />} />
        <Route path="me" element={<ProfilePage />} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
