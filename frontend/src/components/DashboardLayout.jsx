import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Coins,
  Gavel,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareWarning,
  Radio,
  Settings,
  Shield,
  ShieldCheck,
  Trophy,
  User,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import StatusBadge from './StatusBadge';
import BrandLogo from './BrandLogo';

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'LC';
}

export default function DashboardLayout({ adminMode = false }) {
  const { user, logout, hasRole, hasAnyRole } = useAuth();
  const { unreadCount, setUnreadCount } = useSocket();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!user) return;
    api
      .get('/notifications/my?limit=1')
      .then((res) => setUnreadCount(res.data.unreadCount || 0))
      .catch(() => {});
  }, [user?._id, setUnreadCount]);

  const handleLogout = async () => {
    await logout();
    navigate(adminMode ? '/admin/login' : '/login');
  };

  const adminSections = [
    {
      title: 'Governance',
      items: [
        { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/admin/players', label: 'Players', icon: Users },
        { to: '/admin/teams', label: 'Teams', icon: Shield },
        { to: '/admin/matches', label: 'Matches', icon: Calendar },
        { to: '/admin/live-matches', label: 'Live Matches', icon: Radio },
        { to: '/admin/tournaments', label: 'Tournaments', icon: Trophy },
        { to: '/admin/auctions', label: 'Auctions', icon: Gavel },
        { to: '/admin/complaints', label: 'Complaints', icon: MessageSquareWarning },
        { to: '/admin/statistics', label: 'Statistics', icon: BarChart3 },
        { to: '/admin/notifications', label: 'Notifications', icon: Bell },
        { to: '/admin/verification', label: 'Verification', icon: ShieldCheck },
        { to: '/admin/settings', label: 'Settings', icon: Settings },
        { to: '/admin/activity-logs', label: 'Activity Logs', icon: Activity }
      ]
    },
    {
      title: 'Switch Portals',
      items: [
        { to: '/', label: 'Player Arena', icon: Home },
        { to: '/organizer/auctions', label: 'Organizer Desk', icon: Gavel },
        { to: '/profile', label: 'My Cricket Profile', icon: User }
      ]
    }
  ];

  const mainSections = [
    {
      title: 'Cricket Arena',
      items: [
        { to: '/', label: 'Home & Live', icon: Home, end: true },
        { to: '/matches', label: 'Matches & Scorecards', icon: Calendar },
        { to: '/tournaments', label: 'Tournaments', icon: Trophy },
        { to: '/teams', label: 'Teams', icon: Shield },
        { to: '/players', label: 'Players', icon: Users },
        { to: '/auctions', label: 'Auctions', icon: Gavel }
      ]
    },
    ...(user
      ? [
          {
            title: 'Player Desk',
            items: [
              { to: '/profile', label: 'My Profile & Stats', icon: User },
              { to: '/player/verification', label: 'Verification', icon: ShieldCheck },
              { to: '/player/invitations', label: 'Match Invitations', icon: UserPlus },
              { to: '/player/complaints', label: 'My Complaints', icon: MessageSquareWarning },
              { to: '/notifications', label: 'Notifications', icon: Bell }
            ]
          },
          ...(hasAnyRole(['CAPTAIN', 'ORGANIZER', 'SUPER_ADMIN'])
            ? [
                {
                  title: 'Organizer & Captain Desk',
                  items: [
                    { to: '/captain/squads', label: 'Squad & Playing XI', icon: CheckSquare },
                    ...(hasAnyRole(['ORGANIZER', 'SUPER_ADMIN'])
                      ? [
                          { to: '/tournaments', label: 'Start & Schedule Leagues', icon: Trophy },
                          { to: '/teams', label: 'Manage Teams & Players', icon: Shield },
                          { to: '/organizer/auctions', label: 'Start / Manage Auctions', icon: Gavel },
                          { to: '/organizer/auctions/new', label: 'Create Auction', icon: Award }
                        ]
                      : [])
                  ]
                }
              ]
            : []),
          ...(hasAnyRole(['TEAM_OWNER', 'SUPER_ADMIN'])
            ? [
                {
                  title: 'Team Owner Desk',
                  items: [{ to: '/owner/purses', label: 'Team Desk & Bidding', icon: Coins }]
                }
              ]
            : []),
          ...(hasRole('SUPER_ADMIN')
            ? [
                {
                  title: 'Operations',
                  items: [{ to: '/admin', label: 'Operations Console', icon: LayoutDashboard }]
                }
              ]
            : [])
        ]
      : [])
  ];

  const sections = adminMode ? adminSections : mainSections;

  return (
    <div className="lc-shell">
      <div
        className={`lc-backdrop-mobile ${mobileOpen ? 'open' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      <aside className={`lc-sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="lc-brand">
          <BrandLogo size={38} />
          <div className="lc-brand-text">
            <strong>LOCAL CRICKET</strong>
            <span>{adminMode ? 'Operations Console' : 'Matchday & Auctions'}</span>
          </div>
          <button
            type="button"
            className="lc-icon-btn lc-mobile-only"
            style={{ marginLeft: 'auto', background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff' }}
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="lc-nav-scroll" aria-label="Primary Sidebar">
          {sections.map((sec) => (
            <div key={sec.title}>
              <div className="lc-nav-section-title">{sec.title}</div>
              {sec.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => `lc-nav-item ${isActive ? 'active' : ''}`}
                  >
                    <Icon size={18} style={{ flexShrink: 0 }} />
                    <span className="lc-nav-label">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div style={{ padding: '0.75rem', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          {user ? (
            <button type="button" className="lc-nav-item" onClick={handleLogout}>
              <LogOut size={18} style={{ flexShrink: 0 }} />
              <span className="lc-nav-label">Sign Out</span>
            </button>
          ) : (
            <Link to="/login" className="lc-nav-item">
              <User size={18} style={{ flexShrink: 0 }} />
              <span className="lc-nav-label">Sign In / Register</span>
            </Link>
          )}
        </div>
      </aside>

      <div className="lc-main">
        <header className="lc-topbar">
          <div className="lc-topbar-left">
            <button
              type="button"
              className="lc-icon-btn lc-mobile-only"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <button
              type="button"
              className="lc-icon-btn lc-desktop-only"
              onClick={() => setCollapsed((c) => !c)}
              aria-label="Toggle sidebar"
            >
              {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            </button>
            <div>
              <strong style={{ fontSize: '0.96rem', display: 'block', fontFamily: 'Outfit, sans-serif' }}>
                {adminMode ? 'Operations & Governance' : 'LOCAL CRICKET'}
              </strong>
              <span className="lc-desktop-only" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                {adminMode ? 'Platform Management Suite' : 'Live Scoring · Verified Squads · Virtual Auctions'}
              </span>
            </div>
          </div>

          <div className="lc-topbar-right">
            {user ? (
              <>
                <StatusBadge status={user.verificationStatus} />
                <Link to="/notifications" className="lc-icon-btn" aria-label="Notifications">
                  <Bell size={18} />
                  {unreadCount > 0 && (
                    <span
                      style={{
                        position: 'absolute',
                        top: -4,
                        right: -4,
                        background: 'var(--brand-danger)',
                        color: '#fff',
                        borderRadius: 999,
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        minWidth: 18,
                        height: 18,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '0 4px'
                      }}
                    >
                      {unreadCount}
                    </span>
                  )}
                </Link>
                <Link to="/profile" className="lc-user-chip">
                  <span className="lc-avatar-circle">{getInitials(user.fullName)}</span>
                  <span className="lc-desktop-only">{user.fullName}</span>
                </Link>
                {hasRole('SUPER_ADMIN') && !adminMode && (
                  <Link to="/admin" className="lc-btn lc-btn-primary lc-btn-sm">
                    Console
                  </Link>
                )}
              </>
            ) : (
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Link to="/login" className="lc-btn lc-btn-secondary lc-btn-sm">
                  Sign In
                </Link>
                <Link to="/register" className="lc-btn lc-btn-primary lc-btn-sm">
                  Create Account
                </Link>
              </div>
            )}
          </div>
        </header>

        <main className="lc-content">
          <Outlet />
        </main>

        {!adminMode && (
          <nav className="lc-bottom-nav" aria-label="Mobile Quick Navigation">
            <NavLink to="/" end className={({ isActive }) => `lc-bottom-nav-item ${isActive ? 'active' : ''}`}>
              <Home size={18} />
              <span>Home</span>
            </NavLink>
            <NavLink to="/matches" className={({ isActive }) => `lc-bottom-nav-item ${isActive ? 'active' : ''}`}>
              <Calendar size={18} />
              <span>Matches</span>
            </NavLink>
            <NavLink to="/tournaments" className={({ isActive }) => `lc-bottom-nav-item ${isActive ? 'active' : ''}`}>
              <Trophy size={18} />
              <span>Leagues</span>
            </NavLink>
            <NavLink to="/teams" className={({ isActive }) => `lc-bottom-nav-item ${isActive ? 'active' : ''}`}>
              <Shield size={18} />
              <span>Teams</span>
            </NavLink>
            <NavLink
              to={user ? '/profile' : '/login'}
              className={({ isActive }) => `lc-bottom-nav-item ${isActive ? 'active' : ''}`}
            >
              <User size={18} />
              <span>{user ? 'Profile' : 'Sign In'}</span>
            </NavLink>
          </nav>
        )}
      </div>
    </div>
  );
}
