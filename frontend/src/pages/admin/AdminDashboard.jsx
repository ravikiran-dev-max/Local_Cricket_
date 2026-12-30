import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Ban,
  Calendar,
  Gavel,
  MessageSquareWarning,
  Radio,
  Shield,
  ShieldCheck,
  Trophy,
  Users
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { SkeletonCards } from '../../components/SkeletonLoader';
import StatusBadge from '../../components/StatusBadge';

export default function AdminDashboard() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/admin/overview')
      .then((res) => setData(res.data))
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <SkeletonCards count={9} />;
  if (!data) return <div className="lc-card">Unable to load overview statistics.</div>;

  const c = data.cards || {};
  const cards = [
    { label: 'Total Registered Players', value: c.totalRegisteredPlayers ?? 0, icon: Users, to: '/admin/players', bg: '#ecfdf5', fg: '#059669' },
    { label: 'Verified Players', value: c.verifiedPlayers ?? 0, icon: ShieldCheck, to: '/admin/verification', bg: '#e0f2fe', fg: '#0284c7' },
    { label: 'Blocked Players', value: c.blockedPlayers ?? 0, icon: Ban, to: '/admin/players', bg: '#fee2e2', fg: '#dc2626' },
    { label: 'Total Teams', value: c.totalTeams ?? 0, icon: Shield, to: '/admin/teams', bg: '#ede9fe', fg: '#6d28d9' },
    { label: 'Active Tournaments', value: c.activeTournaments ?? 0, icon: Trophy, to: '/admin/tournaments', bg: '#fef3c7', fg: '#d97706' },
    { label: 'Total Matches', value: c.totalMatches ?? 0, icon: Calendar, to: '/admin/matches', bg: '#f1f5f9', fg: '#334155' },
    { label: 'Live Matches', value: c.liveMatches ?? 0, icon: Radio, to: '/admin/live-matches', bg: '#dcfce7', fg: '#15803d' },
    { label: 'Active Auctions', value: c.activeAuctions ?? 0, icon: Gavel, to: '/admin/auctions', bg: '#ffedd5', fg: '#c2410c' },
    { label: 'Pending Complaints', value: c.pendingComplaints ?? 0, icon: MessageSquareWarning, to: '/admin/complaints', bg: '#fef2f2', fg: '#b91c1c' },
    { label: 'Pending Match Starts', value: c.pendingMatchApprovals ?? 0, icon: Radio, to: '/admin/matches', bg: '#dbeafe', fg: '#1d4ed8' },
    { label: 'Organizer Requests', value: c.pendingOrganizerRequests ?? 0, icon: ShieldCheck, to: '/admin/players', bg: '#fae8ff', fg: '#7e22ce' }
  ];

  const matchTotal = (data.charts?.matchesByStatus || []).reduce((sum, r) => sum + r.count, 0) || 1;
  const complaintTotal = (data.charts?.complaintsByStatus || []).reduce((sum, r) => sum + r.count, 0) || 1;

  return (
    <div>
      <div className="lc-card-header">
        <div>
          <h2>Platform Governance Overview</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Real-time MongoDB metrics across players, squads, tournaments, live scoring, auctions, and support.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <Link to="/admin/complaints" className="lc-btn lc-btn-amber lc-btn-sm">Review Complaints</Link>
          <Link to="/admin/activity-logs" className="lc-btn lc-btn-secondary lc-btn-sm">Audit Logs</Link>
        </div>
      </div>

      <div className="lc-grid-cards" style={{ marginBottom: '1.5rem' }}>
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.label} to={card.to} className="lc-stat-card">
              <div>
                <div className="lc-stat-label">{card.label}</div>
                <div className="lc-stat-value">{card.value}</div>
              </div>
              <div className="lc-stat-icon" style={{ background: card.bg, color: card.fg }}>
                <Icon size={20} />
              </div>
            </Link>
          );
        })}
      </div>

      <div className="lc-grid-2">
        <div className="lc-card">
          <h3>Matches & Complaints Distribution</h3>
          <div style={{ marginBottom: '1.25rem' }}>
            <strong style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Match Status Breakdown</strong>
            {(data.charts?.matchesByStatus || []).length === 0 ? (
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No match records yet.</p>
            ) : (
              (data.charts?.matchesByStatus || []).map((row) => (
                <div key={row._id} style={{ marginTop: '0.6rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <StatusBadge status={row._id} />
                    <strong>{row.count}</strong>
                  </div>
                  <div className="lc-progress-track">
                    <div className="lc-progress-fill" style={{ width: `${Math.round((row.count / matchTotal) * 100)}%` }} />
                  </div>
                </div>
              ))
            )}
          </div>

          <div>
            <strong style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Complaint Status Breakdown</strong>
            {(data.charts?.complaintsByStatus || []).length === 0 ? (
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No complaints submitted yet.</p>
            ) : (
              (data.charts?.complaintsByStatus || []).map((row) => (
                <div key={row._id} style={{ marginTop: '0.6rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <StatusBadge status={row._id} />
                    <strong>{row.count}</strong>
                  </div>
                  <div className="lc-progress-track">
                    <div
                      className="lc-progress-fill"
                      style={{
                        width: `${Math.round((row.count / complaintTotal) * 100)}%`,
                        background: 'linear-gradient(90deg, #f59e0b, #d97706)'
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lc-card">
          <div className="lc-card-header">
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Activity size={18} /> Recent Governance Activity
            </h3>
            <Link to="/admin/activity-logs" className="lc-btn lc-btn-secondary lc-btn-sm">View All</Link>
          </div>
          {(data.recentLogs || []).length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>No activity logs recorded yet.</p>
          ) : (
            (data.recentLogs || []).map((log) => (
              <div key={log._id} style={{ padding: '0.55rem 0', borderBottom: '1px solid var(--border-color)', fontSize: '0.85rem' }}>
                <strong>{log.action}</strong> ({log.entityType}) — {log.admin?.fullName}
                {log.reason && <div style={{ color: 'var(--text-secondary)' }}>Reason: {log.reason}</div>}
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{new Date(log.createdAt).toLocaleString()}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
