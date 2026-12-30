import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Phone, ShieldCheck, UserPlus } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import StatusBadge from '../components/StatusBadge';
import { SkeletonTable } from '../components/SkeletonLoader';

const MIN_TEAM_MEMBERS = 8;

export default function TeamDetailsPage() {
  const { id } = useParams();
  const { user, hasRole } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();
  const [team, setTeam] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [allPlayers, setAllPlayers] = useState([]);
  const [selectedPlayerId, setSelectedPlayerId] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [captainIdInput, setCaptainIdInput] = useState('');
  const [vcIdInput, setVcIdInput] = useState('');
  const [loading, setLoading] = useState(true);

  const loadTeam = async () => {
    try {
      const res = await api.get(`/teams/${id}`);
      setTeam(res.data.team);
      setProfiles(res.data.playerProfiles || []);
      setCaptainIdInput(res.data.team?.captain?._id || res.data.team?.captain || '');
      setVcIdInput(res.data.team?.viceCaptain?._id || res.data.team?.viceCaptain || '');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeam();
    api.get('/players?limit=50').then((r) => setAllPlayers(r.data.players || [])).catch(() => {});
  }, [id]);

  useEffect(() => {
    if (!socket) return;
    const onSold = (payload) => {
      if (String(payload.teamId) === String(id)) {
        loadTeam();
      }
    };
    socket.on('auction:playerSold', onSold);
    return () => socket.off('auction:playerSold', onSold);
  }, [socket, id]);

  if (loading) return <SkeletonTable rows={5} />;
  if (!team) return <div className="lc-card">Team not found.</div>;

  const isOwnerOrAdmin =
    user &&
    (String(team.owner?._id || team.owner) === String(user._id) || hasRole('SUPER_ADMIN'));

  const canManage =
    isOwnerOrAdmin ||
    hasRole('ORGANIZER') ||
    (user &&
      (String(team.captain?._id || team.captain) === String(user._id) ||
        String(team.viceCaptain?._id || team.viceCaptain) === String(user._id)));

  const memberCount = team.players?.length || profiles.length || 0;
  const pct = Math.min(100, Math.round((memberCount / MIN_TEAM_MEMBERS) * 100));

  const handleLookupPhone = async () => {
    if (!phoneInput.trim()) return;
    try {
      const res = await api.get(`/players/lookup-phone?phone=${encodeURIComponent(phoneInput.trim())}`);
      setLookupResult(res.data.player);
    } catch (err) {
      setLookupResult(null);
      showToast(err.message, 'error');
    }
  };

  const handleAddByPhone = async (e) => {
    e.preventDefault();
    if (!phoneInput.trim()) return;
    try {
      const res = await api.post(`/teams/${id}/players`, { phone: phoneInput.trim() });
      showToast(res.data.message);
      setPhoneInput('');
      setLookupResult(null);
      loadTeam();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAddBySelect = async (e) => {
    e.preventDefault();
    if (!selectedPlayerId) return;
    try {
      const res = await api.post(`/teams/${id}/players`, { playerId: selectedPlayerId });
      showToast(res.data.message);
      setSelectedPlayerId('');
      loadTeam();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAssignCaptain = async (e) => {
    e.preventDefault();
    if (!captainIdInput) return;
    try {
      const res = await api.patch(`/teams/${id}/captain`, { captainId: captainIdInput });
      showToast(res.data.message);
      loadTeam();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAssignVC = async (e) => {
    e.preventDefault();
    if (!vcIdInput) return;
    try {
      const res = await api.patch(`/teams/${id}/vice-captain`, { viceCaptainId: vcIdInput });
      showToast(res.data.message);
      loadTeam();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRemove = async (playerUserId) => {
    try {
      await api.delete(`/teams/${id}/players/${playerUserId}`);
      showToast('Player removed from team.');
      loadTeam();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
        <div className="lc-card-header">
          <div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{team.teamCode}</span>
            <h2>{team.name} ({team.shortName})</h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              City: {team.city || 'Local'} · Owner: {team.owner?.fullName} ·{' '}
              Captain: <strong>{team.captain?.fullName || 'Not set'}</strong> ·{' '}
              Vice-Captain (VC): <strong>{team.viceCaptain?.fullName || 'Not assigned'}</strong>
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <StatusBadge status={team.verificationStatus} />
            <StatusBadge status={team.accountStatus} />
          </div>
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
            <span>Match Readiness Roster</span>
            <strong>
              {memberCount} / {MIN_TEAM_MEMBERS} minimum members {memberCount >= MIN_TEAM_MEMBERS ? '✓ Ready' : ''}
            </strong>
          </div>
          <div className="lc-progress-track">
            <div className="lc-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      {canManage && (
        <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
          <h3>Add Registered Players ({memberCount} / {MIN_TEAM_MEMBERS} min to start matches)</h3>
          <div className="lc-grid-2">
            <div>
              <form onSubmit={handleAddByPhone} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <input
                  type="tel"
                  className="lc-input"
                  style={{ flex: 1, minWidth: 180 }}
                  placeholder="Enter player's registered mobile number"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  required
                />
                <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={handleLookupPhone}>
                  <Phone size={14} /> Find
                </button>
                <button type="submit" className="lc-btn lc-btn-primary lc-btn-sm">
                  <UserPlus size={14} /> Add by Phone
                </button>
              </form>
              {lookupResult && (
                <div style={{ marginTop: '0.45rem', padding: '0.5rem 0.7rem', background: '#ecfdf5', borderRadius: '8px', fontSize: '0.82rem', color: '#065f46' }}>
                  Found: <strong>{lookupResult.fullName}</strong> ({lookupResult.playingRole} · {lookupResult.phoneMasked})
                </div>
              )}
            </div>

            <form onSubmit={handleAddBySelect} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
              <select className="lc-select" value={selectedPlayerId} onChange={(e) => setSelectedPlayerId(e.target.value)} required>
                <option value="">Or select registered player...</option>
                {allPlayers.map((p) => (
                  <option key={p._id} value={p.user}>{p.fullName} ({p.playingRole})</option>
                ))}
              </select>
              <button type="submit" className="lc-btn lc-btn-secondary lc-btn-sm">
                <UserPlus size={15} /> Add
              </button>
            </form>
          </div>

          {isOwnerOrAdmin && profiles.length > 0 && (
            <div className="lc-grid-2" style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
              <form onSubmit={handleAssignCaptain} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <select className="lc-select" value={captainIdInput} onChange={(e) => setCaptainIdInput(e.target.value)} required>
                  <option value="">Select Captain...</option>
                  {profiles.map((p) => (
                    <option key={p.user} value={p.user}>{p.fullName} (Captain Candidate)</option>
                  ))}
                </select>
                <button type="submit" className="lc-btn lc-btn-secondary lc-btn-sm">
                  <ShieldCheck size={14} /> Set Captain
                </button>
              </form>

              <form onSubmit={handleAssignVC} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <select className="lc-select" value={vcIdInput} onChange={(e) => setVcIdInput(e.target.value)} required>
                  <option value="">Select Vice-Captain (VC)...</option>
                  {profiles.map((p) => (
                    <option key={p.user} value={p.user}>{p.fullName} (VC Candidate)</option>
                  ))}
                </select>
                <button type="submit" className="lc-btn lc-btn-secondary lc-btn-sm">
                  <ShieldCheck size={14} /> Set VC
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      <div className="lc-card">
        <h3>Squad Roster ({profiles.length})</h3>
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Player ID</th>
                <th>Name</th>
                <th>Role</th>
                <th>Mobile</th>
                <th>Verification</th>
                {canManage && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {profiles.map((p) => {
                const isCap = String(team.captain?._id || team.captain) === String(p.user);
                const isVC = String(team.viceCaptain?._id || team.viceCaptain) === String(p.user);
                return (
                  <tr key={p._id}>
                    <td>{p.playerCode}</td>
                    <td>
                      <strong>{p.fullName}</strong>{' '}
                      {isCap && <span className="lc-badge lc-badge-green">C</span>}{' '}
                      {isVC && <span className="lc-badge lc-badge-blue">VC</span>}
                    </td>
                    <td>{p.playingRole}</td>
                    <td>{p.phoneMasked}</td>
                    <td><StatusBadge status={p.verificationStatus} /></td>
                    {canManage && (
                      <td>
                        <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => handleRemove(p.user)}>
                          Remove
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
