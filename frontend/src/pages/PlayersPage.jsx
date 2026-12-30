import React, { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import StatusBadge from '../components/StatusBadge';
import Pagination from '../components/Pagination';
import { SkeletonTable } from '../components/SkeletonLoader';
import EmptyState from '../components/EmptyState';

export default function PlayersPage() {
  const { showToast } = useToast();
  const [players, setPlayers] = useState([]);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const loadPlayers = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 12 });
      if (search) params.set('search', search);
      if (role) params.set('role', role);
      const res = await api.get(`/players?${params.toString()}`);
      setPlayers(res.data.players || []);
      setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlayers(1);
  }, []);

  return (
    <div>
      <div className="lc-card-header">
        <div>
          <h2>Registered Players</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Public player directory with masked contact details and career statistics.
          </p>
        </div>
      </div>

      <div className="lc-toolbar">
        <input
          className="lc-input"
          placeholder="Search player name, code, city..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="lc-select" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">All Playing Roles</option>
          <option>Batsman</option>
          <option>Bowler</option>
          <option>All-Rounder</option>
          <option>Wicket-Keeper</option>
        </select>
        <button type="button" className="lc-btn lc-btn-secondary" onClick={() => loadPlayers(1)}>
          Search
        </button>
      </div>

      {loading ? (
        <SkeletonTable rows={6} />
      ) : players.length === 0 ? (
        <EmptyState icon={Users} title="No players found" />
      ) : (
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Player ID</th>
                <th>Name</th>
                <th>Teams Played</th>
                <th>Role</th>
                <th>Matches</th>
                <th>Runs (HS)</th>
                <th>30s / 50s / 100s</th>
                <th>Wickets</th>
                <th>Awards</th>
                <th>Verification</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {players.map((p) => {
                const awardTotal =
                  (p.awards?.playerOfTheMatch || 0) +
                  (p.awards?.mvp || 0) +
                  (p.awards?.bestPlayer || 0) +
                  (p.awards?.bestBowler || 0) +
                  (p.awards?.bestBatsman || 0) +
                  (p.awards?.playerOfTheTournament || 0);
                return (
                  <tr key={p._id}>
                    <td>{p.playerCode}</td>
                    <td>
                      <strong>{p.fullName}</strong>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        {p.phoneMasked} {p.location ? `· ${p.location}` : ''}
                      </div>
                    </td>
                    <td style={{ fontSize: '0.8rem' }}>
                      {p.teams?.length
                        ? p.teams.map((t) => t.shortName || t.name).join(', ')
                        : 'Free Agent'}
                    </td>
                    <td>{p.playingRole}</td>
                    <td>{p.stats?.matches || 0}</td>
                    <td>
                      <strong>{p.stats?.runs || 0}</strong>{' '}
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        (HS {p.stats?.highScore || 0})
                      </span>
                    </td>
                    <td style={{ fontSize: '0.82rem' }}>
                      {p.stats?.thirties || 0} / {p.stats?.fifties || 0} / {p.stats?.hundreds || 0}
                    </td>
                    <td><strong>{p.stats?.wickets || 0}</strong></td>
                    <td>
                      {awardTotal > 0 ? (
                        <span className="lc-badge lc-badge-blue">
                          {awardTotal} Tags
                          {p.awards?.playerOfTheMatch ? ` · POTM ${p.awards.playerOfTheMatch}` : ''}
                          {p.awards?.mvp ? ` · MVP ${p.awards.mvp}` : ''}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>—</span>
                      )}
                    </td>
                    <td><StatusBadge status={p.verificationStatus} /></td>
                    <td>
                      <button
                        type="button"
                        className="lc-btn lc-btn-secondary lc-btn-sm"
                        onClick={() => setSelectedPlayer(p)}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={loadPlayers} />

      {selectedPlayer && (
        <div className="lc-modal-backdrop" role="dialog" aria-modal="true">
          <div className="lc-modal lc-modal-lg">
            <div className="lc-card-header">
              <div>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  {selectedPlayer.playerCode} · {selectedPlayer.phoneMasked}
                </span>
                <h3 style={{ margin: '0.15rem 0' }}>{selectedPlayer.fullName}</h3>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  {selectedPlayer.playingRole} · {selectedPlayer.battingStyle} · {selectedPlayer.bowlingStyle}
                </div>
              </div>
              <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => setSelectedPlayer(null)}>
                Close
              </button>
            </div>

            <div className="lc-grid-3" style={{ gap: '0.6rem', marginBottom: '1rem' }}>
              <div className="lc-stat-card"><div><div className="lc-stat-label">Matches / Inns</div><div className="lc-stat-value">{selectedPlayer.stats?.matches || 0} / {selectedPlayer.stats?.innings || 0}</div></div></div>
              <div className="lc-stat-card"><div><div className="lc-stat-label">Runs / High Score</div><div className="lc-stat-value">{selectedPlayer.stats?.runs || 0} ({selectedPlayer.stats?.highScore || 0})</div></div></div>
              <div className="lc-stat-card"><div><div className="lc-stat-label">30s / 50s / 100s</div><div className="lc-stat-value">{selectedPlayer.stats?.thirties || 0} / {selectedPlayer.stats?.fifties || 0} / {selectedPlayer.stats?.hundreds || 0}</div></div></div>
              <div className="lc-stat-card"><div><div className="lc-stat-label">Wickets</div><div className="lc-stat-value">{selectedPlayer.stats?.wickets || 0}</div></div></div>
              <div className="lc-stat-card"><div><div className="lc-stat-label">Teams Played</div><div style={{ fontWeight: 700, fontSize: '0.9rem', marginTop: '0.25rem' }}>{selectedPlayer.teams?.length ? selectedPlayer.teams.map((t) => t.name).join(', ') : 'Free Agent'}</div></div></div>
              <div className="lc-stat-card"><div><div className="lc-stat-label">Honours (POTM / MVP / Best)</div><div style={{ fontWeight: 700, fontSize: '0.88rem', marginTop: '0.25rem' }}>POTM: {selectedPlayer.awards?.playerOfTheMatch || 0} · MVP: {selectedPlayer.awards?.mvp || 0} · Best Player: {selectedPlayer.awards?.bestPlayer || 0} · Best Bowler: {selectedPlayer.awards?.bestBowler || 0}</div></div></div>
            </div>

            {(selectedPlayer.appreciations || []).length > 0 && (
              <div>
                <h4 style={{ marginBottom: '0.45rem' }}>Career Milestone Appreciations</h4>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                  {selectedPlayer.appreciations.map((ap, idx) => (
                    <span key={ap.code || idx} className="lc-badge lc-badge-amber">🏅 {ap.title}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
