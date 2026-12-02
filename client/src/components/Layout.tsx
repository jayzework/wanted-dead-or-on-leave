import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { Avatar, RoleBadge } from './ui';
import { useDialog } from '../lib/useDialog';

const NAV = [
  { to: '/', label: 'Dashboard', icon: '🏠', end: true },
  { to: '/posters', label: 'Wanted Posters', icon: '📜' },
  { to: '/sightings', label: 'Sightings', icon: '👀' },
  { to: '/investigations', label: 'Investigations', icon: '🔎' },
  { to: '/leaderboard', label: 'Leaderboard', icon: '🏆' },
  { to: '/users', label: 'Users', icon: '🤠', admin: true, end: true },
  { to: '/users/new', label: 'Register User', icon: '➕', admin: true },
  { to: '/activity', label: 'Activity Logs', icon: '📒' },
  { to: '/me', label: 'My Profile', icon: '🪪' },
];

export function Layout() {
  const { user, isAdmin, logout } = useAuth();
  const { confirm, toast } = useUi();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);

  useEffect(() => setOpen(false), [location.pathname]);
  useDialog(drawer, { open, onClose: () => setOpen(false), returnFocus: menuButton });

  // The drawer is lg:hidden; close it if the viewport grows past lg so the page isn't left inert.
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia('(min-width: 64rem)');
    const onChange = () => mq.matches && setOpen(false);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [open]);

  const doLogout = async () => {
    if (!(await confirm({ title: 'Ride off into the sunset?', message: 'You will be logged out of the sheriff’s office.', confirmLabel: 'Log out' }))) return;
    await logout();
    toast('Logged out. Happy trails, partner!', 'info');
    navigate('/login');
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-5 pt-6 pb-5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gold-500 text-2xl shadow-inner ring-2 ring-gold-300/60" aria-hidden>
            ⭐
          </span>
          <div className="leading-tight">
            <div className="heading-western text-lg text-gold-300">WANTED</div>
            <div className="font-type text-[11px] uppercase tracking-[0.2em] text-parchment-300">Dead or On Leave</div>
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Main">
        {NAV.filter((n) => !n.admin || isAdmin).map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                isActive
                  ? 'bg-gradient-to-r from-gold-500/25 to-transparent text-gold-300 shadow-[inset_3px_0_0_var(--color-gold-400)]'
                  : 'text-parchment-200/80 hover:bg-saddle-800 hover:text-parchment-50'
              }`
            }
          >
            <span className="text-base transition group-hover:scale-110" aria-hidden>
              {n.icon}
            </span>
            {n.label}
          </NavLink>
        ))}
        <button
          onClick={doLogout}
          className="group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-parchment-200/80 transition hover:bg-saddle-800 hover:text-rust-500"
        >
          <span className="text-base transition group-hover:scale-110" aria-hidden>
            🚪
          </span>
          Logout
        </button>
      </nav>

      {user && (
        <div className="m-3 flex items-center gap-3 rounded-xl border border-saddle-700 bg-saddle-850 p-3">
          <Avatar user={user} size={38} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-parchment-50">{user.displayName}</div>
            <div className="mt-0.5 flex items-center gap-1.5">
              <RoleBadge role={user.role} />
              <span className="truncate text-xs text-parchment-300">@{user.username}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-saddle-700/80 bg-saddle-950/95 lg:block">{sidebar}</aside>

      {/* Mobile top bar + drawer */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-saddle-700 bg-saddle-950/95 px-4 py-3 backdrop-blur lg:hidden">
        <button
          ref={menuButton}
          className="rounded-lg p-2 text-parchment-100 hover:bg-saddle-800"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
          aria-controls="mobile-nav"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <span className="heading-western text-gold-300">⭐ WANTED</span>
        {user ? <Avatar user={user} size={32} /> : <span />}
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-saddle-950/70" onClick={() => setOpen(false)} />
          <aside
            ref={drawer}
            id="mobile-nav"
            role="dialog"
            aria-modal="true"
            aria-label="Main menu"
            tabIndex={-1}
            className="absolute inset-y-0 left-0 w-72 animate-fade-in border-r border-saddle-700 bg-saddle-950 outline-none"
          >
            {sidebar}
          </aside>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
        <Outlet />
      </main>
    </div>
  );
}
