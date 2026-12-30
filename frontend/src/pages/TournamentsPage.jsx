import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Trophy } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import StatusBadge from '../components/StatusBadge';
import { SkeletonTable } from '../components/SkeletonLoader';
import EmptyState from '../components/EmptyState';

export default function TournamentsPage() {
  const { hasAnyRole } = useAuth();
  const { showToast } = useToast();
  const [tournaments, setTournaments] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: '',
    season: '2026',
    ballType: 'Tennis Ball',
    format: 'League',
    venue: '',
    teamIds: []
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [tRes, teamRes] = await Promise.all([api.get('/tournaments'), api.get('/teams?limit=50')]);
      setTournaments(tRes.data.tournaments || []);
      setTeams(teamRes.data.teams || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/tournaments', form);
      showToast('Tournament created!');
      setShowCreate(false);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="lc-card-header">
        <div>
          <h2>Tournaments</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Browse local leagues, schedules, points tables, and published champions.
          </p>
        </div>
        {hasAnyRole(['ORGANIZER', 'SUPER_ADMIN']) && (
          <button type="button" className="lc-btn lc-btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={16} /> Organize Tournament
          </button>
        )}
      </div>

      {loading ? (
        <SkeletonTable rows={4} />
      ) : tournaments.length === 0 ? (
        <EmptyState icon={Trophy} title="No tournaments yet" description="Organizers and super admins can launch new tournaments." />
      ) : (
        <div className="lc-grid-2">
          {tournaments.map((t) => (
            <Link key={t._id} to={`/tournaments/${t._id}`} className="lc-card" style={{ display: 'block' }}>
              <div className="lc-card-header" style={{ marginBottom: '0.4rem' }}>
                <strong>{t.name}</strong>
                <StatusBadge status={t.status} />
              </div>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                {t.tournamentCode} · Season {t.season} · {t.ballType} · {t.format}
              </div>
              <div style={{ fontSize: '0.84rem', marginTop: '0.5rem', color: 'var(--text-muted)' }}>
                {t.teams?.length || 0} Participating Teams · Venue: {t.venue || 'TBD'}
              </div>
            </Link>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="lc-modal-backdrop" role="dialog" aria-modal="true">
          <div className="lc-modal">
            <h3>Create Tournament</h3>
            <form onSubmit={handleCreate}>
              <div className="lc-field">
                <label className="lc-label lc-required">Tournament Name</label>
                <input
                  className="lc-input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div className="lc-grid-3">
                <div className="lc-field">
                  <label className="lc-label">Season</label>
                  <input className="lc-input" value={form.season} onChange={(e) => setForm({ ...form, season: e.target.value })} />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Ball Type</label>
                  <select className="lc-select" value={form.ballType} onChange={(e) => setForm({ ...form, ballType: e.target.value })}>
                    <option>Tennis Ball</option>
                    <option>Leather Ball</option>
                  </select>
                </div>
                <div className="lc-field">
                  <label className="lc-label">Format</label>
                  <select className="lc-select" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })}>
                    <option>League</option>
                    <option>Knockout</option>
                    <option>League + Knockout</option>
                  </select>
                </div>
              </div>
              <div className="lc-field">
                <label className="lc-label">Venue</label>
                <input className="lc-input" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} />
              </div>
              <div className="lc-field">
                <label className="lc-label">Participating Teams</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {teams.map((tm) => {
                    const checked = form.teamIds.includes(tm._id);
                    return (
                      <button
                        key={tm._id}
                        type="button"
                        className={`lc-btn lc-btn-sm ${checked ? 'lc-btn-primary' : 'lc-btn-secondary'}`}
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            teamIds: checked ? f.teamIds.filter((x) => x !== tm._id) : [...f.teamIds, tm._id]
                          }))
                        }
                      >
                        {tm.shortName}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
                <button type="submit" className="lc-btn lc-btn-primary">Create Tournament</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
