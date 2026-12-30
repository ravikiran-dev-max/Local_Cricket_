import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Gavel, Radio, Shield, Trophy, Users } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import StatusBadge from '../components/StatusBadge';
import { SkeletonCards } from '../components/SkeletonLoader';

export default function HomePage() {
  const { user, hasRole } = useAuth();
  const { socket } = useSocket();
  const [matches, setMatches] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [auctions, setAuctions] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      const [mRes, tRes, aRes] = await Promise.all([
        api.get('/matches?limit=6'),
        api.get('/tournaments?limit=4'),
        api.get('/auctions?limit=4')
      ]);
      setMatches(mRes.data.matches || []);
      setTournaments(tRes.data.tournaments || []);
      setAuctions(aRes.data.auctions || []);
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!socket) return;
    socket.emit('live_matches:join');
    const onSummaryUpdate = (updated) => {
      setMatches((prev) =>
        prev.map((m) => (m._id === updated._id ? { ...m, ...updated } : m))
      );
    };
    socket.on('match:summaryUpdated', onSummaryUpdate);
    return () => {
      socket.emit('live_matches:leave');
      socket.off('match:summaryUpdated', onSummaryUpdate);
    };
  }, [socket]);

  const liveMatchesCount = matches.filter((m) => m.status === 'Live').length;

  const activePortalLabel = hasRole('SUPER_ADMIN')
    ? 'SUPER ADMIN PORTAL · FULL CONTROL'
    : hasRole('ORGANIZER')
    ? 'ORGANIZER PORTAL · TOURNAMENTS & AUCTIONS'
    : hasRole('TEAM_OWNER')
    ? 'TEAM OWNER PORTAL · PURSE & BIDDING DESK'
    : user
    ? 'PLAYER ARENA · PROFILE, BIDDING VIEW & MATCHES'
    : 'MATCHDAY & AUCTION ARENA';

  return (
    <div>
      <section className="lc-hero">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1.25rem' }}>
          <div style={{ maxWidth: 680 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.85rem', flexWrap: 'wrap' }}>
              <span className="lc-badge lc-badge-green">
                {liveMatchesCount > 0 && <span className="lc-live-dot" />}
                {liveMatchesCount > 0 ? `${liveMatchesCount} LIVE MATCHDAY` : activePortalLabel}
              </span>
              {user && (
                <span className="lc-badge lc-badge-blue">
                  {(user.roles || []).join(' · ')}
                </span>
              )}
            </div>
            <h1 style={{ fontSize: '2.15rem', color: '#fff', lineHeight: 1.15, marginBottom: '0.55rem' }}>
              LOCAL CRICKET Control & Live Arena
            </h1>
            <p style={{ color: '#cbd5e1', margin: 0, fontSize: '0.96rem' }}>
              Real-time ball-by-ball scoring, mobile-verified player squads, customizable virtual coin auctions, tournament standings, and transparent support resolution.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {!user ? (
              <>
                <Link to="/register" className="lc-btn lc-btn-primary">
                  Join as Player
                </Link>
                <Link to="/matches" className="lc-btn lc-btn-secondary">
                  Explore Scorecards
                </Link>
              </>
            ) : hasRole('SUPER_ADMIN') ? (
              <>
                <Link to="/admin" className="lc-btn lc-btn-primary">
                  Admin Control Console
                </Link>
                <Link to="/admin/players" className="lc-btn lc-btn-secondary">
                  Approve Organizers
                </Link>
                <Link to="/admin/matches" className="lc-btn lc-btn-secondary">
                  Approve Matches
                </Link>
              </>
            ) : hasRole('ORGANIZER') ? (
              <>
                <Link to="/tournaments" className="lc-btn lc-btn-primary">
                  Start & Schedule Tournaments
                </Link>
                <Link to="/organizer/auctions" className="lc-btn lc-btn-secondary">
                  Run Auctions
                </Link>
                <Link to="/teams" className="lc-btn lc-btn-secondary">
                  Manage Teams
                </Link>
              </>
            ) : hasRole('TEAM_OWNER') ? (
              <>
                <Link to="/owner/purses" className="lc-btn lc-btn-primary">
                  My Team Bidding Desk
                </Link>
                <Link to="/auctions" className="lc-btn lc-btn-secondary">
                  Live Auctions
                </Link>
                <Link to="/teams" className="lc-btn lc-btn-secondary">
                  My Team Squad
                </Link>
              </>
            ) : (
              <>
                <Link to="/auctions" className="lc-btn lc-btn-primary">
                  View Live Auctions & Register
                </Link>
                <Link to="/matches" className="lc-btn lc-btn-secondary">
                  Start / View Matches
                </Link>
                <Link to="/profile" className="lc-btn lc-btn-secondary">
                  Career Stats & Organizer Request
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      {loading ? (
        <SkeletonCards count={4} />
      ) : (
        <>
          <div className="lc-grid-cards" style={{ marginBottom: '1.5rem' }}>
            <Link to="/matches" className="lc-stat-card">
              <div>
                <div className="lc-stat-label">Scheduled & Live Matches</div>
                <div className="lc-stat-value">{matches.length}</div>
              </div>
              <div className="lc-stat-icon"><Radio size={20} /></div>
            </Link>
            <Link to="/tournaments" className="lc-stat-card">
              <div>
                <div className="lc-stat-label">Tournaments</div>
                <div className="lc-stat-value">{tournaments.length}</div>
              </div>
              <div className="lc-stat-icon" style={{ background: '#e0f2fe', color: '#0284c7' }}><Trophy size={20} /></div>
            </Link>
            <Link to="/auctions" className="lc-stat-card">
              <div>
                <div className="lc-stat-label">Virtual Coin Auctions</div>
                <div className="lc-stat-value">{auctions.length}</div>
              </div>
              <div className="lc-stat-icon" style={{ background: '#fef3c7', color: '#d97706' }}><Gavel size={20} /></div>
            </Link>
            <Link to="/teams" className="lc-stat-card">
              <div>
                <div className="lc-stat-label">Teams & Players</div>
                <div className="lc-stat-value" style={{ fontSize: '1.05rem', marginTop: '0.65rem' }}>
                  Browse Directory →
                </div>
              </div>
              <div className="lc-stat-icon" style={{ background: '#ede9fe', color: '#6d28d9' }}><Users size={20} /></div>
            </Link>
          </div>

          <div className="lc-grid-2">
            <div className="lc-card">
              <div className="lc-card-header">
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Calendar size={18} /> Match Center
                </h3>
                <Link to="/matches" className="lc-btn lc-btn-secondary lc-btn-sm">
                  View All
                </Link>
              </div>
              {matches.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No matches scheduled yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {matches.map((m) => (
                    <Link
                      key={m._id}
                      to={`/matches/${m._id}`}
                      className="lc-card-interactive"
                      style={{
                        border: '1px solid var(--border-color)',
                        borderRadius: '10px',
                        padding: '0.9rem',
                        display: 'block'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span className="lc-team-pill">{m.teamA?.shortName || (m.teamAName || 'A').slice(0, 4).toUpperCase()}</span>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>VS</span>
                          <span className="lc-team-pill" style={{ background: '#065f46' }}>{m.teamB?.shortName || (m.teamBName || 'B').slice(0, 4).toUpperCase()}</span>
                          <strong style={{ marginLeft: '0.25rem' }}>{m.title}</strong>
                        </div>
                        <StatusBadge status={m.status} />
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.45rem' }}>
                        {m.oversPerSide} Overs · {m.ballType} · {m.venue}
                      </div>
                      {m.innings?.length > 0 && (
                        <div style={{ fontSize: '0.86rem', fontWeight: 700, marginTop: '0.35rem', color: 'var(--brand-primary)' }}>
                          {m.innings.map((inn) => `${inn.totalRuns}/${inn.wickets} (${inn.oversText})`).join(' | ')}
                        </div>
                      )}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="lc-card">
              <div className="lc-card-header">
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Gavel size={18} /> Auction Arena & Tournaments
                </h3>
                <Link to="/auctions" className="lc-btn lc-btn-secondary lc-btn-sm">
                  All Auctions
                </Link>
              </div>
              {auctions.length === 0 && tournaments.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No active auctions or tournaments yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {auctions.map((a) => (
                    <Link
                      key={a._id}
                      to={`/auctions/${a._id}`}
                      className="lc-card-interactive"
                      style={{
                        border: '1px solid var(--border-color)',
                        borderRadius: '10px',
                        padding: '0.9rem',
                        display: 'block'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{a.name}</strong>
                        <StatusBadge status={a.status} />
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.3rem' }}>
                        {a.ballType} · Starting Purse: {a.startingPursePerTeam.toLocaleString()} virtual coins
                      </div>
                    </Link>
                  ))}
                  {tournaments.map((t) => (
                    <Link
                      key={t._id}
                      to={`/tournaments/${t._id}`}
                      className="lc-card-interactive"
                      style={{
                        border: '1px solid var(--border-color)',
                        borderRadius: '10px',
                        padding: '0.9rem',
                        display: 'block'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong><Shield size={14} style={{ verticalAlign: 'middle' }} /> {t.name}</strong>
                        <StatusBadge status={t.status} />
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.3rem' }}>
                        {t.format} · {t.ballType} · {t.teams?.length || 0} Teams
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
