import React, { useEffect, useState } from 'react';
import { Plus, ShieldCheck, Users } from 'lucide-react';
import api, { resolveAssetUrl } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import Pagination from '../../components/Pagination';
import ConfirmModal from '../../components/ConfirmModal';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function AdminPlayers() {
  const { showToast } = useToast();
  const [players, setPlayers] = useState([]);
  const [organizerRequests, setOrganizerRequests] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [verificationStatus, setVerificationStatus] = useState('');
  const [accountStatus, setAccountStatus] = useState('');
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState(null); // { player, verification, activityLogs }
  const [editModal, setEditModal] = useState(null);
  const [createModal, setCreateModal] = useState(false);
  const [newPlayer, setNewPlayer] = useState({ fullName: '', phone: '', password: '', location: '', playingRole: 'All-Rounder' });
  const [confirmState, setConfirmState] = useState({ open: false });

  const loadPlayers = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 12 });
      if (search) params.set('search', search);
      if (verificationStatus) params.set('verificationStatus', verificationStatus);
      if (accountStatus) params.set('accountStatus', accountStatus);
      const [res, orgRes] = await Promise.all([
        api.get(`/admin/players?${params.toString()}`),
        api.get('/admin/organizer-requests?status=Pending').catch(() => ({ data: { requests: [] } }))
      ]);
      setPlayers(res.data.players || []);
      setOrganizerRequests(orgRes.data.requests || []);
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

  const openDetails = async (playerId) => {
    try {
      const res = await api.get(`/admin/players/${playerId}`);
      setSelected(res.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/players', newPlayer);
      showToast('Player registered by Super Admin.');
      setCreateModal(false);
      setNewPlayer({ fullName: '', phone: '', password: '', location: '', playingRole: 'All-Rounder' });
      loadPlayers(1);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleEditSave = async (e) => {
    e.preventDefault();
    try {
      await api.patch(`/admin/players/${editModal._id}`, {
        fullName: editModal.fullName,
        location: editModal.location,
        playingRole: editModal.playingRole,
        battingStyle: editModal.battingStyle,
        bowlingStyle: editModal.bowlingStyle,
        reason: editModal.reason || 'Admin edited player profile'
      });
      showToast('Player details updated.');
      setEditModal(null);
      loadPlayers(pagination.page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const openActionConfirm = (player, actionType, title, message, variant = 'danger') => {
    setConfirmState({
      open: true,
      title,
      message,
      variant,
      requireReason: true,
      confirmLabel: title,
      onConfirm: async (reason) => {
        try {
          if (actionType === 'delete') {
            await api.delete(`/admin/players/${player._id}`, { data: { reason } });
          } else if (actionType === 'verify') {
            await api.patch(`/admin/verifications/${player.user?._id || player._id}/approve`, { reason });
          } else if (actionType === 'rejectVerify') {
            await api.patch(`/admin/verifications/${player.user?._id || player._id}/reject`, { reason });
          } else if (actionType === 'makeOrganizer') {
            await api.patch(`/admin/players/${player._id}/make-organizer`, { reason });
          } else if (actionType === 'revokeOrganizer') {
            await api.patch(`/admin/players/${player._id}/revoke-organizer`, { reason });
          } else {
            await api.patch(`/admin/players/${player._id}/${actionType}`, { reason });
          }
          showToast(`Action completed for ${player.fullName}.`);
          setConfirmState({ open: false });
          loadPlayers(pagination.page);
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
          <h2>Player Management & Organizer Promotions</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Manage registered players, approve organizer applications, promote players/team owners to Organizer, and review stats screenshots.
          </p>
        </div>
        <button type="button" className="lc-btn lc-btn-primary" onClick={() => setCreateModal(true)}>
          <Plus size={16} /> Register Player
        </button>
      </div>

      {organizerRequests.length > 0 && (
        <div className="lc-card" style={{ marginBottom: '1.1rem', border: '1px solid #bfdbfe', background: '#eff6ff' }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.45rem', color: '#1e3a8a' }}>
            <ShieldCheck size={18} /> Pending Organizer Role Requests ({organizerRequests.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            {organizerRequests.map((reqItem) => (
              <div
                key={reqItem._id}
                style={{
                  background: '#fff',
                  border: '1px solid var(--border-color)',
                  borderRadius: 8,
                  padding: '0.65rem 0.85rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem'
                }}
              >
                <div>
                  <strong>{reqItem.user?.fullName}</strong> ({reqItem.user?.phoneMasked}) · Roles: {(reqItem.user?.roles || []).join(', ')}
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Reason: {reqItem.reason} {reqItem.city ? `· ${reqItem.city}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button
                    type="button"
                    className="lc-btn lc-btn-primary lc-btn-sm"
                    onClick={async () => {
                      try {
                        await api.patch(`/admin/organizer-requests/${reqItem._id}/approve`, { reason: 'Approved organizer request' });
                        showToast(`${reqItem.user?.fullName} is now an Organizer!`);
                        loadPlayers(pagination.page);
                      } catch (err) {
                        showToast(err.message, 'error');
                      }
                    }}
                  >
                    Approve Organizer
                  </button>
                  <button
                    type="button"
                    className="lc-btn lc-btn-danger lc-btn-sm"
                    onClick={async () => {
                      try {
                        await api.patch(`/admin/organizer-requests/${reqItem._id}/reject`, { reason: 'Request did not meet criteria' });
                        showToast('Organizer request rejected.');
                        loadPlayers(pagination.page);
                      } catch (err) {
                        showToast(err.message, 'error');
                      }
                    }}
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="lc-toolbar">
        <input className="lc-input" placeholder="Search name, ID, location..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="lc-select" value={verificationStatus} onChange={(e) => setVerificationStatus(e.target.value)}>
          <option value="">All Verification States</option>
          <option>Unverified</option>
          <option>Phone Verified</option>
          <option>Pending Admin Verification</option>
          <option>Verified</option>
          <option>Rejected</option>
          <option>Suspended</option>
        </select>
        <select className="lc-select" value={accountStatus} onChange={(e) => setAccountStatus(e.target.value)}>
          <option value="">All Account States</option>
          <option>Active</option>
          <option>Blocked</option>
          <option>Suspended</option>
        </select>
        <button type="button" className="lc-btn lc-btn-secondary" onClick={() => loadPlayers(1)}>Filter</button>
      </div>

      {loading ? (
        <SkeletonTable rows={6} />
      ) : players.length === 0 ? (
        <EmptyState icon={Users} title="No players match your filter" />
      ) : (
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Player</th>
                <th>Mobile</th>
                <th>Role / Location</th>
                <th>Teams</th>
                <th>Verification</th>
                <th>Account</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {players.map((p) => (
                <tr key={p._id}>
                  <td>
                    <strong>{p.fullName}</strong>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      {p.playerCode} · {new Date(p.createdAt).toLocaleDateString()}
                    </div>
                  </td>
                  <td>{p.phoneMasked}</td>
                  <td>{p.playingRole} · {p.location || '—'}</td>
                  <td>{(p.teams || []).map((t) => t.shortName).join(', ') || 'Free Agent'}</td>
                  <td><StatusBadge status={p.verificationStatus} /></td>
                  <td><StatusBadge status={p.accountStatus} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => openDetails(p._id)}>View</button>
                      <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => setEditModal({ ...p, reason: '' })}>Edit</button>
                      {p.verificationStatus !== 'Verified' && (
                        <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" onClick={() => openActionConfirm(p, 'verify', 'Verify Player', `Approve verification for ${p.fullName}?`, 'primary')}>
                          Verify
                        </button>
                      )}
                      {p.verificationStatus !== 'Rejected' && (
                        <button type="button" className="lc-btn lc-btn-amber lc-btn-sm" onClick={() => openActionConfirm(p, 'rejectVerify', 'Reject Verification', `Reject verification for ${p.fullName}?`, 'amber')}>
                          Reject
                        </button>
                      )}
                      {!(p.user?.roles || []).includes('ORGANIZER') ? (
                        <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => openActionConfirm(p, 'makeOrganizer', 'Make Organizer', `Grant Organizer role to ${p.fullName}?`, 'primary')}>
                          Make Organizer
                        </button>
                      ) : (
                        <button type="button" className="lc-btn lc-btn-amber lc-btn-sm" onClick={() => openActionConfirm(p, 'revokeOrganizer', 'Revoke Organizer', `Remove Organizer privileges from ${p.fullName}?`, 'amber')}>
                          Revoke Organizer
                        </button>
                      )}
                      {p.accountStatus === 'Active' ? (
                        <>
                          <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => openActionConfirm(p, 'block', 'Block Player', `Block ${p.fullName}? Their active sessions will be revoked.`)}>
                            Block
                          </button>
                          <button type="button" className="lc-btn lc-btn-amber lc-btn-sm" onClick={() => openActionConfirm(p, 'suspend', 'Suspend Player', `Suspend ${p.fullName}?`, 'amber')}>
                            Suspend
                          </button>
                        </>
                      ) : (
                        <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" onClick={() => openActionConfirm(p, p.accountStatus === 'Blocked' ? 'unblock' : 'reactivate', 'Reactivate Player', `Restore ${p.fullName} to Active status?`, 'primary')}>
                          Unblock
                        </button>
                      )}
                      <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => openActionConfirm(p, 'delete', 'Archive Player', `Archive ${p.fullName} while preserving match history?`)}>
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

      <Pagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={loadPlayers} />

      {createModal && (
        <div className="lc-modal-backdrop">
          <div className="lc-modal">
            <h3>Register New Player (Admin)</h3>
            <form onSubmit={handleCreate}>
              <div className="lc-field"><label className="lc-label lc-required">Full Name</label><input className="lc-input" value={newPlayer.fullName} onChange={(e) => setNewPlayer({ ...newPlayer, fullName: e.target.value })} required /></div>
              <div className="lc-field"><label className="lc-label lc-required">Mobile Number</label><input className="lc-input" value={newPlayer.phone} onChange={(e) => setNewPlayer({ ...newPlayer, phone: e.target.value })} required /></div>
              <div className="lc-field"><label className="lc-label lc-required">Initial Password (min 8 chars)</label><input type="password" minLength={8} className="lc-input" value={newPlayer.password} onChange={(e) => setNewPlayer({ ...newPlayer, password: e.target.value })} required /></div>
              <div className="lc-grid-2">
                <div className="lc-field"><label className="lc-label">Location</label><input className="lc-input" value={newPlayer.location} onChange={(e) => setNewPlayer({ ...newPlayer, location: e.target.value })} /></div>
                <div className="lc-field">
                  <label className="lc-label">Playing Role</label>
                  <select className="lc-select" value={newPlayer.playingRole} onChange={(e) => setNewPlayer({ ...newPlayer, playingRole: e.target.value })}>
                    <option>Batsman</option><option>Bowler</option><option>All-Rounder</option><option>Wicket-Keeper</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setCreateModal(false)}>Cancel</button>
                <button type="submit" className="lc-btn lc-btn-primary">Register Player</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editModal && (
        <div className="lc-modal-backdrop">
          <div className="lc-modal">
            <h3>Edit Player: {editModal.fullName}</h3>
            <form onSubmit={handleEditSave}>
              <div className="lc-field"><label className="lc-label">Full Name</label><input className="lc-input" value={editModal.fullName} onChange={(e) => setEditModal({ ...editModal, fullName: e.target.value })} required /></div>
              <div className="lc-grid-2">
                <div className="lc-field"><label className="lc-label">Location</label><input className="lc-input" value={editModal.location || ''} onChange={(e) => setEditModal({ ...editModal, location: e.target.value })} /></div>
                <div className="lc-field">
                  <label className="lc-label">Playing Role</label>
                  <select className="lc-select" value={editModal.playingRole} onChange={(e) => setEditModal({ ...editModal, playingRole: e.target.value })}>
                    <option>Batsman</option><option>Bowler</option><option>All-Rounder</option><option>Wicket-Keeper</option>
                  </select>
                </div>
              </div>
              <div className="lc-field"><label className="lc-label">Audit Reason</label><input className="lc-input" value={editModal.reason} onChange={(e) => setEditModal({ ...editModal, reason: e.target.value })} placeholder="Reason for profile edit" /></div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setEditModal(null)}>Cancel</button>
                <button type="submit" className="lc-btn lc-btn-primary">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selected && (
        <div className="lc-modal-backdrop">
          <div className="lc-modal lc-modal-lg">
            <div className="lc-card-header">
              <div>
                <h3 style={{ margin: 0 }}>{selected.player.fullName} ({selected.player.playerCode})</h3>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Mobile: {selected.player.phoneMasked} · Role: {selected.player.playingRole} · Stats Status:{' '}
                  <StatusBadge status={selected.player.statsImageStatus || 'Not Submitted'} />
                </span>
              </div>
              <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => setSelected(null)}>Close</button>
            </div>

            <h4>Uploaded Stats Screenshots ({selected.player.statsScreenshots?.length || 0})</h4>
            {(selected.player.statsScreenshots || []).length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>No stats screenshots uploaded yet.</p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
                {selected.player.statsScreenshots.map((shot, idx) => (
                  <div key={shot._id || idx} style={{ border: '1px solid var(--border-color)', borderRadius: '10px', padding: '0.65rem', background: '#f8fafc' }}>
                    <a href={resolveAssetUrl(shot.url)} target="_blank" rel="noreferrer">
                      <img src={resolveAssetUrl(shot.url)} alt={shot.caption || 'Stats'} style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: '6px' }} />
                    </a>
                    <div style={{ marginTop: '0.4rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: '0.8rem' }}>{shot.caption || shot.originalName}</strong>
                      <StatusBadge status={shot.status || 'Pending Review'} />
                    </div>
                    {shot.claimedStats && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                        Claimed: M {shot.claimedStats.matches || 0}, R {shot.claimedStats.runs || 0}, W {shot.claimedStats.wickets || 0}, HS {shot.claimedStats.highScore || 0}
                      </div>
                    )}
                    {shot._id && shot.status === 'Pending Review' && (
                      <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.5rem' }}>
                        <button
                          type="button"
                          className="lc-btn lc-btn-primary lc-btn-sm"
                          onClick={async () => {
                            try {
                              await api.patch(`/admin/players/${selected.player._id}/stats-screenshots/${shot._id}`, {
                                status: 'Approved',
                                reason: 'Stats verified against uploaded screenshot'
                              });
                              showToast('Stats screenshot approved & applied.');
                              openDetails(selected.player._id);
                              loadPlayers(pagination.page);
                            } catch (err) {
                              showToast(err.message, 'error');
                            }
                          }}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="lc-btn lc-btn-danger lc-btn-sm"
                          onClick={async () => {
                            try {
                              await api.patch(`/admin/players/${selected.player._id}/stats-screenshots/${shot._id}`, {
                                status: 'Rejected',
                                reason: 'Screenshot unclear or stats mismatch'
                              });
                              showToast('Stats screenshot rejected.');
                              openDetails(selected.player._id);
                              loadPlayers(pagination.page);
                            } catch (err) {
                              showToast(err.message, 'error');
                            }
                          }}
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <h4>Admin Activity History</h4>
            {(selected.activityLogs || []).length === 0 ? <p style={{ color: 'var(--text-muted)' }}>No admin actions logged yet.</p> : (
              selected.activityLogs.map((l) => (
                <div key={l._id} style={{ padding: '0.45rem 0', borderBottom: '1px solid var(--border-color)', fontSize: '0.84rem' }}>
                  <strong>{l.action}</strong> — {l.reason} ({new Date(l.createdAt).toLocaleString()})
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <ConfirmModal {...confirmState} onCancel={() => setConfirmState({ open: false })} />
    </div>
  );
}
