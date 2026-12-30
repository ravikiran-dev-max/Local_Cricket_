import React, { useEffect, useState } from 'react';
import { Plus, Shield } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import Pagination from '../../components/Pagination';
import ConfirmModal from '../../components/ConfirmModal';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function AdminTeams() {
  const { showToast } = useToast();
  const [teams, setTeams] = useState([]);
  const [players, setPlayers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [accountStatus, setAccountStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [createModal, setCreateModal] = useState(false);
  const [newTeam, setNewTeam] = useState({ name: '', shortName: '', city: '' });
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [addPlayerId, setAddPlayerId] = useState('');
  const [newCaptainId, setNewCaptainId] = useState('');
  const [confirmState, setConfirmState] = useState({ open: false });

  const loadTeams = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 12 });
      if (search) params.set('search', search);
      if (accountStatus) params.set('accountStatus', accountStatus);
      const res = await api.get(`/admin/teams?${params.toString()}`);
      setTeams(res.data.teams || []);
      setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeams(1);
    api.get('/admin/players?limit=50').then((r) => setPlayers(r.data.players || [])).catch(() => {});
  }, []);

  const openDetails = async (teamId) => {
    try {
      const res = await api.get(`/admin/teams/${teamId}`);
      setSelectedTeam(res.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/teams', newTeam);
      showToast('Team created by Super Admin.');
      setCreateModal(false);
      setNewTeam({ name: '', shortName: '', city: '' });
      loadTeams(1);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAddPlayer = async (e) => {
    e.preventDefault();
    if (!selectedTeam || !addPlayerId) return;
    try {
      const res = await api.post(`/admin/teams/${selectedTeam.team._id}/players`, { playerId: addPlayerId });
      showToast(res.data.message);
      openDetails(selectedTeam.team._id);
      loadTeams(pagination.page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRemovePlayer = async (playerId) => {
    try {
      await api.delete(`/admin/teams/${selectedTeam.team._id}/players/${playerId}`);
      showToast('Player removed from team.');
      openDetails(selectedTeam.team._id);
      loadTeams(pagination.page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleChangeCaptain = async (e) => {
    e.preventDefault();
    if (!newCaptainId) return;
    try {
      await api.patch(`/admin/teams/${selectedTeam.team._id}/captain`, { captainId: newCaptainId });
      showToast('Team captain updated.');
      openDetails(selectedTeam.team._id);
      loadTeams(pagination.page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const openConfirm = (team, action, title, message, variant = 'danger') => {
    setConfirmState({
      open: true,
      title,
      message,
      variant,
      requireReason: true,
      confirmLabel: title,
      onConfirm: async (reason) => {
        try {
          if (action === 'delete') {
            await api.delete(`/admin/teams/${team._id}`, { data: { reason } });
          } else if (action === 'verify') {
            await api.patch(`/admin/teams/${team._id}`, { verificationStatus: 'Verified', reason });
          } else {
            await api.patch(`/admin/teams/${team._id}/${action}`, { reason });
          }
          showToast(`Team action (${action}) completed.`);
          setConfirmState({ open: false });
          loadTeams(pagination.page);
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
          <h2>Team Management</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Manage team rosters, captains, verification status, blocks, and suspensions.
          </p>
        </div>
        <button type="button" className="lc-btn lc-btn-primary" onClick={() => setCreateModal(true)}>
          <Plus size={16} /> Create Team
        </button>
      </div>

      <div className="lc-toolbar">
        <input className="lc-input" placeholder="Search team name, code, city..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="lc-select" value={accountStatus} onChange={(e) => setAccountStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option>Active</option>
          <option>Blocked</option>
          <option>Suspended</option>
        </select>
        <button type="button" className="lc-btn lc-btn-secondary" onClick={() => loadTeams(1)}>Filter</button>
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : teams.length === 0 ? (
        <EmptyState icon={Shield} title="No teams found" />
      ) : (
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Team</th>
                <th>Owner / Captain</th>
                <th>Players</th>
                <th>Verification</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {teams.map((t) => (
                <tr key={t._id}>
                  <td>
                    <strong>{t.name} ({t.shortName})</strong>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{t.teamCode} · {t.city || 'Local'}</div>
                  </td>
                  <td>Owner: {t.owner?.fullName || '—'}<br />Capt: {t.captain?.fullName || '—'}</td>
                  <td>{t.players?.length || 0}</td>
                  <td><StatusBadge status={t.verificationStatus} /></td>
                  <td><StatusBadge status={t.accountStatus} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => openDetails(t._id)}>Manage</button>
                      {t.verificationStatus !== 'Verified' && (
                        <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" onClick={() => openConfirm(t, 'verify', 'Verify Team', `Mark ${t.name} as Verified?`, 'primary')}>
                          Verify
                        </button>
                      )}
                      {t.accountStatus === 'Active' ? (
                        <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => openConfirm(t, 'block', 'Block Team', `Block ${t.name}?`)}>
                          Block
                        </button>
                      ) : (
                        <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" onClick={() => openConfirm(t, 'unblock', 'Unblock Team', `Unblock ${t.name}?`, 'primary')}>
                          Unblock
                        </button>
                      )}
                      <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => openConfirm(t, 'delete', 'Archive Team', `Archive ${t.name} while preserving historical matches?`)}>
                        Archive
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={loadTeams} />

      {createModal && (
        <div className="lc-modal-backdrop">
          <div className="lc-modal">
            <h3>Create Team (Admin)</h3>
            <form onSubmit={handleCreate}>
              <div className="lc-field"><label className="lc-label lc-required">Team Name</label><input className="lc-input" value={newTeam.name} onChange={(e) => setNewTeam({ ...newTeam, name: e.target.value })} required /></div>
              <div className="lc-grid-2">
                <div className="lc-field"><label className="lc-label lc-required">Short Code</label><input className="lc-input" maxLength={8} value={newTeam.shortName} onChange={(e) => setNewTeam({ ...newTeam, shortName: e.target.value })} required /></div>
                <div className="lc-field"><label className="lc-label">City</label><input className="lc-input" value={newTeam.city} onChange={(e) => setNewTeam({ ...newTeam, city: e.target.value })} /></div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setCreateModal(false)}>Cancel</button>
                <button type="submit" className="lc-btn lc-btn-primary">Create Team</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedTeam && (
        <div className="lc-modal-backdrop">
          <div className="lc-modal lc-modal-lg">
            <div className="lc-card-header">
              <h3>{selectedTeam.team.name} ({selectedTeam.team.teamCode})</h3>
              <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => setSelectedTeam(null)}>Close</button>
            </div>
            <div className="lc-grid-2" style={{ marginBottom: '1rem' }}>
              <form onSubmit={handleAddPlayer} style={{ display: 'flex', gap: '0.5rem' }}>
                <select className="lc-select" value={addPlayerId} onChange={(e) => setAddPlayerId(e.target.value)} required>
                  <option value="">Add Player to Team...</option>
                  {players.map((p) => (
                    <option key={p._id} value={p.user?._id || p.user}>{p.fullName} ({p.playerCode})</option>
                  ))}
                </select>
                <button type="submit" className="lc-btn lc-btn-primary lc-btn-sm">Add</button>
              </form>
              <form onSubmit={handleChangeCaptain} style={{ display: 'flex', gap: '0.5rem' }}>
                <select className="lc-select" value={newCaptainId} onChange={(e) => setNewCaptainId(e.target.value)} required>
                  <option value="">Assign Captain...</option>
                  {(selectedTeam.team.players || []).map((p) => (
                    <option key={p._id} value={p._id}>{p.fullName}</option>
                  ))}
                </select>
                <button type="submit" className="lc-btn lc-btn-amber lc-btn-sm">Set Captain</button>
              </form>
            </div>
            <h4>Roster ({selectedTeam.team.players?.length || 0})</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '1rem' }}>
              {(selectedTeam.team.players || []).map((p) => (
                <div key={p._id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0.6rem', border: '1px solid var(--border-color)', borderRadius: '6px' }}>
                  <span>{p.fullName} <StatusBadge status={p.verificationStatus} /></span>
                  <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => handleRemovePlayer(p._id)}>Remove</button>
                </div>
              ))}
            </div>
            <h4>Team Audit Activity</h4>
            {(selectedTeam.activityLogs || []).map((l) => (
              <div key={l._id} style={{ padding: '0.35rem 0', borderBottom: '1px solid var(--border-color)', fontSize: '0.82rem' }}>
                <strong>{l.action}</strong> — {l.reason} ({new Date(l.createdAt).toLocaleString()})
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmModal {...confirmState} onCancel={() => setConfirmState({ open: false })} />
    </div>
  );
}
