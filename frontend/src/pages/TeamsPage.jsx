import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Shield } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import StatusBadge from '../components/StatusBadge';
import { SkeletonTable } from '../components/SkeletonLoader';
import EmptyState from '../components/EmptyState';

export default function TeamsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [teams, setTeams] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', shortName: '', city: '' });

  const loadTeams = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/teams?search=${encodeURIComponent(search)}`);
      setTeams(res.data.teams || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeams();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/teams', form);
      showToast('Team created successfully!');
      setShowCreate(false);
      setForm({ name: '', shortName: '', city: '' });
      loadTeams();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleJoin = async (teamId) => {
    try {
      const res = await api.post(`/teams/${teamId}/join`);
      showToast(res.data.message);
      loadTeams();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="lc-card-header">
        <div>
          <h2>Registered Cricket Teams</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Browse verified local squads, create a franchise, or join an eligible team.
          </p>
        </div>
        {user && (
          <button type="button" className="lc-btn lc-btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={16} /> Create Team
          </button>
        )}
      </div>

      <div className="lc-toolbar">
        <input
          className="lc-input"
          placeholder="Search team name, code, city..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button type="button" className="lc-btn lc-btn-secondary" onClick={loadTeams}>
          Search
        </button>
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : teams.length === 0 ? (
        <EmptyState icon={Shield} title="No teams registered yet" description="Create the first cricket team to get started." />
      ) : (
        <div className="lc-grid-3">
          {teams.map((t) => (
            <div key={t._id} className="lc-card">
              <div className="lc-card-header" style={{ marginBottom: '0.4rem' }}>
                <strong>{t.name} ({t.shortName})</strong>
                <StatusBadge status={t.verificationStatus} />
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {t.teamCode} · {t.city || 'Local'} · {t.players?.length || 0} Players
              </div>
              <div style={{ fontSize: '0.82rem', marginTop: '0.4rem', color: 'var(--text-secondary)' }}>
                Owner: {t.owner?.fullName || '—'} · Captain: {t.captain?.fullName || '—'}
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.9rem' }}>
                <Link to={`/teams/${t._id}`} className="lc-btn lc-btn-secondary lc-btn-sm">
                  View Roster
                </Link>
                {user && (
                  <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" onClick={() => handleJoin(t._id)}>
                    Join Team
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="lc-modal-backdrop" role="dialog" aria-modal="true">
          <div className="lc-modal">
            <h3>Create Cricket Team</h3>
            <form onSubmit={handleCreate}>
              <div className="lc-field">
                <label className="lc-label lc-required">Team Name</label>
                <input className="lc-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div className="lc-grid-2">
                <div className="lc-field">
                  <label className="lc-label lc-required">Short Code (max 8)</label>
                  <input className="lc-input" maxLength={8} value={form.shortName} onChange={(e) => setForm({ ...form, shortName: e.target.value })} required />
                </div>
                <div className="lc-field">
                  <label className="lc-label">City</label>
                  <input className="lc-input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
                <button type="submit" className="lc-btn lc-btn-primary">Create Team</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
