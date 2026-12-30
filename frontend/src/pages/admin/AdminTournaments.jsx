import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Trophy } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import ConfirmModal from '../../components/ConfirmModal';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function AdminTournaments() {
  const { showToast } = useToast();
  const [tournaments, setTournaments] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createModal, setCreateModal] = useState(false);
  const [form, setForm] = useState({ name: '', season: '2026', ballType: 'Tennis Ball', format: 'League', venue: '', teamIds: [] });
  const [publishModal, setPublishModal] = useState(null);
  const [confirmState, setConfirmState] = useState({ open: false });

  const loadData = async () => {
    setLoading(true);
    try {
      const [trRes, tmRes] = await Promise.all([api.get('/admin/tournaments?limit=50'), api.get('/admin/teams?limit=50')]);
      setTournaments(trRes.data.tournaments || []);
      setTeams(tmRes.data.teams || []);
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
      await api.post('/admin/tournaments', form);
      showToast('Tournament created.');
      setCreateModal(false);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handlePublish = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/admin/tournaments/${publishModal._id}/publish-results`, {
        winnerTeam: publishModal.winnerTeam || undefined,
        summary: publishModal.summary
      });
      showToast('Tournament results published!');
      setPublishModal(null);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const openSuspend = (tr) => {
    setConfirmState({
      open: true,
      title: 'Suspend Tournament',
      message: `Suspend ${tr.name}?`,
      variant: 'danger',
      requireReason: true,
      confirmLabel: 'Suspend Tournament',
      onConfirm: async (reason) => {
        try {
          await api.patch(`/admin/tournaments/${tr._id}/suspend`, { reason });
          showToast('Tournament suspended.');
          setConfirmState({ open: false });
          loadData();
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });
  };

  const openDelete = (tr) => {
    setConfirmState({
      open: true,
      title: 'Delete Tournament',
      message: `Delete ${tr.name}?`,
      variant: 'danger',
      requireReason: true,
      confirmLabel: 'Delete Tournament',
      onConfirm: async (reason) => {
        try {
          await api.delete(`/admin/tournaments/${tr._id}`, { data: { reason } });
          showToast('Tournament deleted.');
          setConfirmState({ open: false });
          loadData();
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });
  };

  return (
    <div>
      <div className="lc-card-header">
        <div>
          <h2>Tournament Management</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Organize tournaments, manage teams/schedules, publish official results, or suspend competitions.</p>
        </div>
        <button type="button" className="lc-btn lc-btn-primary" onClick={() => setCreateModal(true)}>
          <Plus size={16} /> Create Tournament
        </button>
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : tournaments.length === 0 ? (
        <EmptyState icon={Trophy} title="No tournaments created yet" />
      ) : (
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Tournament</th>
                <th>Format</th>
                <th>Teams</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {tournaments.map((t) => (
                <tr key={t._id}>
                  <td><strong>{t.name}</strong><div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{t.tournamentCode} · {t.season}</div></td>
                  <td>{t.format} · {t.ballType}</td>
                  <td>{t.teams?.length || 0}</td>
                  <td><StatusBadge status={t.status} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <Link to={`/tournaments/${t._id}`} className="lc-btn lc-btn-secondary lc-btn-sm">Manage & Schedule</Link>
                      {['Upcoming', 'Registration Open'].includes(t.status) && (
                        <button
                          type="button"
                          className="lc-btn lc-btn-primary lc-btn-sm"
                          onClick={async () => {
                            try {
                              await api.post(`/admin/tournaments/${t._id}/start`, {});
                              showToast(`${t.name} is now Ongoing!`);
                              loadData();
                            } catch (err) {
                              showToast(err.message, 'error');
                            }
                          }}
                        >
                          Start
                        </button>
                      )}
                      <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => setPublishModal({ _id: t._id, name: t.name, teams: t.teams || [], winnerTeam: '', summary: '' })}>
                        Publish Results
                      </button>
                      {t.status !== 'Suspended' && (
                        <button type="button" className="lc-btn lc-btn-amber lc-btn-sm" onClick={() => openSuspend(t)}>Suspend</button>
                      )}
                      <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => openDelete(t)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {createModal && (
        <div className="lc-modal-backdrop">
          <div className="lc-modal">
            <h3>Create Tournament (Admin)</h3>
            <form onSubmit={handleCreate}>
              <div className="lc-field"><label className="lc-label lc-required">Name</label><input className="lc-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
              <div className="lc-grid-3">
                <div className="lc-field"><label className="lc-label">Season</label><input className="lc-input" value={form.season} onChange={(e) => setForm({ ...form, season: e.target.value })} /></div>
                <div className="lc-field"><label className="lc-label">Ball Type</label><select className="lc-select" value={form.ballType} onChange={(e) => setForm({ ...form, ballType: e.target.value })}><option>Tennis Ball</option><option>Leather Ball</option></select></div>
                <div className="lc-field"><label className="lc-label">Format</label><select className="lc-select" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })}><option>League</option><option>Knockout</option><option>League + Knockout</option></select></div>
              </div>
              <div className="lc-field">
                <label className="lc-label">Teams</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {teams.map((tm) => {
                    const checked = form.teamIds.includes(tm._id);
                    return (
                      <button
                        key={tm._id}
                        type="button"
                        className={`lc-btn lc-btn-sm ${checked ? 'lc-btn-primary' : 'lc-btn-secondary'}`}
                        onClick={() => setForm((f) => ({ ...f, teamIds: checked ? f.teamIds.filter((x) => x !== tm._id) : [...f.teamIds, tm._id] }))}
                      >
                        {tm.shortName}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setCreateModal(false)}>Cancel</button>
                <button type="submit" className="lc-btn lc-btn-primary">Create</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {publishModal && (
        <div className="lc-modal-backdrop">
          <div className="lc-modal">
            <h3>Publish Results: {publishModal.name}</h3>
            <form onSubmit={handlePublish}>
              <div className="lc-field">
                <label className="lc-label">Winner Team</label>
                <select className="lc-select" value={publishModal.winnerTeam} onChange={(e) => setPublishModal({ ...publishModal, winnerTeam: e.target.value })}>
                  <option value="">Select Champion</option>
                  {publishModal.teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                </select>
              </div>
              <div className="lc-field"><label className="lc-label lc-required">Summary</label><textarea className="lc-textarea" rows={3} value={publishModal.summary} onChange={(e) => setPublishModal({ ...publishModal, summary: e.target.value })} required /></div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setPublishModal(null)}>Cancel</button>
                <button type="submit" className="lc-btn lc-btn-primary">Publish Results</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal {...confirmState} onCancel={() => setConfirmState({ open: false })} />
    </div>
  );
}
