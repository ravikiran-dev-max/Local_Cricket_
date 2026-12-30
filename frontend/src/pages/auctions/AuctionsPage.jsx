import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Gavel, Play, Plus, Square } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export function formatStartCountdown(scheduledStartTime, nowMs) {
  if (!scheduledStartTime) return null;
  const diff = new Date(scheduledStartTime).getTime() - nowMs;
  if (Number.isNaN(diff)) return null;
  if (diff <= 0) return { label: 'Ready to Start Now', elapsed: true };
  const totalSec = Math.floor(diff / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return { label: `Starting in ${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`, elapsed: false };
  }
  return { label: `Starting in ${mins}m ${String(secs).padStart(2, '0')}s`, elapsed: false };
}

export default function AuctionsPage() {
  const { user, hasRole, hasAnyRole } = useAuth();
  const { showToast } = useToast();
  const [auctions, setAuctions] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());

  const loadAuctions = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: 30 });
      if (statusFilter) params.set('status', statusFilter);
      if (search) params.set('search', search);
      const res = await api.get(`/auctions?${params.toString()}`);
      setAuctions(res.data.auctions || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAuctions();
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const handleQuickOrganizerAction = async (auctionId, action) => {
    try {
      const body = action === 'start' ? { autoSelectFirst: true, autoAdvanceLots: true } : {};
      const res = await api.post(`/auctions/${auctionId}/${action}`, body);
      showToast(res.data.message);
      loadAuctions();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="lc-card-header">
        <div>
          <h2>Virtual Coin Player Auctions</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Live realistic player auctions — randomized Batsman/All-Rounder/Bowler draw, 5s–30s hammer timer, Team Owner Bidding Desks, and instant squad acquisition.
          </p>
        </div>
        {hasAnyRole(['ORGANIZER', 'SUPER_ADMIN']) && (
          <Link to="/organizer/auctions/new" className="lc-btn lc-btn-primary">
            <Plus size={16} /> Create Customizable Auction
          </Link>
        )}
      </div>

      <div className="lc-toolbar">
        <input
          className="lc-input"
          placeholder="Search auction name or code..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="lc-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option>Registration Open</option>
          <option>Live</option>
          <option>Paused</option>
          <option>Completed</option>
          <option>Suspended</option>
          <option>Canceled</option>
        </select>
        <button type="button" className="lc-btn lc-btn-secondary" onClick={loadAuctions}>
          Filter
        </button>
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : auctions.length === 0 ? (
        <EmptyState
          icon={Gavel}
          title="No auctions found"
          description="Organizers can configure custom virtual coin auctions with tailored team purses, 5s–30s timers, and squad rules."
        />
      ) : (
        <div className="lc-grid-2">
          {auctions.map((a) => {
            const isOrganizer =
              user &&
              (String(a.organizer?._id || a.organizer) === String(user._id) || hasRole('SUPER_ADMIN'));
            const countdown = ['Draft', 'Registration Open', 'Ready'].includes(a.status)
              ? formatStartCountdown(a.scheduledStartTime, nowMs)
              : null;

            return (
              <div key={a._id} className="lc-card">
                <div className="lc-card-header" style={{ marginBottom: '0.5rem' }}>
                  <div>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {a.auctionCode} · {a.ballType}
                    </span>
                    <h3 style={{ margin: 0 }}>{a.name}</h3>
                  </div>
                  <StatusBadge status={a.status} />
                </div>

                {countdown && (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.35rem 0.65rem',
                      borderRadius: '8px',
                      background: countdown.elapsed ? '#fef3c7' : '#eff6ff',
                      color: countdown.elapsed ? '#92400e' : '#1e3a8a',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      marginBottom: '0.55rem'
                    }}
                  >
                    <Clock size={14} /> {countdown.label}
                  </div>
                )}

                <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginBottom: '0.45rem' }}>
                  Purse: <strong>{a.startingPursePerTeam.toLocaleString()} coins</strong> · Min Base:{' '}
                  {a.minPlayerBasePrice.toLocaleString()} · Increment: +{a.minBidIncrement.toLocaleString()} · Timer:{' '}
                  <strong>{a.countdownSeconds}s</strong>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
                  Teams: {a.teams?.length || 0}/{a.participatingTeamsCount} · Squad Limit: {a.minSquadSize}–{a.maxSquadSize} · Pool: {a.playerPool?.length || 0} players
                </div>

                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <Link to={`/auctions/${a._id}`} className="lc-btn lc-btn-primary lc-btn-sm">
                    Open Auction Room
                  </Link>
                  {user &&
                    ['Draft', 'Registration Open', 'Ready'].includes(a.status) &&
                    a.participationRules?.allowSelfRegistration !== false &&
                    !(a.playerPool || []).some((p) => String(p.player?._id || p.player) === String(user._id)) && (
                      <button
                        type="button"
                        className="lc-btn lc-btn-secondary lc-btn-sm"
                        onClick={() => handleQuickOrganizerAction(a._id, 'players')}
                      >
                        Register Myself in Pool
                      </button>
                    )}
                  {hasAnyRole(['TEAM_OWNER']) && (
                    <Link to={`/owner/auctions/${a._id}/bid`} className="lc-btn lc-btn-amber lc-btn-sm">
                      Team Bidding Desk
                    </Link>
                  )}
                  {isOrganizer && ['Draft', 'Registration Open', 'Ready'].includes(a.status) && (
                    <button
                      type="button"
                      className="lc-btn lc-btn-primary lc-btn-sm"
                      onClick={() => handleQuickOrganizerAction(a._id, 'start')}
                    >
                      <Play size={14} /> Start Auction
                    </button>
                  )}
                  {isOrganizer && ['Live', 'Paused'].includes(a.status) && (
                    <button
                      type="button"
                      className="lc-btn lc-btn-danger lc-btn-sm"
                      onClick={() => handleQuickOrganizerAction(a._id, 'end')}
                    >
                      <Square size={14} /> End Auction
                    </button>
                  )}
                  {isOrganizer && (
                    <Link to={`/organizer/auctions/${a._id}/control`} className="lc-btn lc-btn-secondary lc-btn-sm">
                      Organizer Control
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
