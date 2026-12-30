import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import { SkeletonTable } from '../../components/SkeletonLoader';

export default function MatchSquadManagement() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [matches, setMatches] = useState([]);
  const [match, setMatch] = useState(null);
  const [team, setTeam] = useState(null);
  const [invitations, setInvitations] = useState([]);
  const [squadIds, setSquadIds] = useState([]);
  const [playingXI, setPlayingXI] = useState([]);
  const [searchPhone, setSearchPhone] = useState('');
  const [foundPlayer, setFoundPlayer] = useState(null);
  const [inviteMessage, setInviteMessage] = useState('');
  const [loading, setLoading] = useState(true);

  const loadMatchesList = async () => {
    setLoading(true);
    try {
      const res = await api.get('/matches?limit=30');
      setMatches(res.data.matches || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadSquadData = async (matchId) => {
    setLoading(true);
    try {
      const [mRes, invRes] = await Promise.all([
        api.get(`/matches/${matchId}`),
        api.get(`/matches/${matchId}/invitations`)
      ]);
      setMatch(mRes.data.match);
      setTeam(invRes.data.team);
      setInvitations(invRes.data.invitations || []);
      setSquadIds((invRes.data.squad || []).map(String));
      setPlayingXI((invRes.data.playingXI || []).map(String));
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) loadSquadData(id);
    else loadMatchesList();
  }, [id]);

  const handleSearchPlayer = async (e) => {
    e.preventDefault();
    setFoundPlayer(null);
    try {
      const res = await api.get(
        `/matches/${id}/invitations/search-player?phone=${encodeURIComponent(searchPhone)}`
      );
      setFoundPlayer(res.data.player);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSendInvite = async () => {
    if (!foundPlayer || !team) return;
    try {
      const res = await api.post(`/matches/${id}/invitations`, {
        teamId: team._id,
        playerId: foundPlayer.userId,
        message: inviteMessage
      });
      showToast(res.data.message);
      setFoundPlayer(null);
      setSearchPhone('');
      setInviteMessage('');
      loadSquadData(id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleTogglePlayingXI = (playerId) => {
    setPlayingXI((prev) => {
      if (prev.includes(playerId)) return prev.filter((x) => x !== playerId);
      if (match && prev.length >= match.playingXISize) {
        showToast(`Maximum ${match.playingXISize} players allowed in Playing XI.`, 'warning');
        return prev;
      }
      return [...prev, playerId];
    });
  };

  const handleSavePlayingXI = async () => {
    try {
      const res = await api.put(`/matches/${id}/playing-xi`, {
        teamId: team._id,
        playerIds: playingXI
      });
      showToast(res.data.message);
      loadSquadData(id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRemoveSquadMember = async (playerId) => {
    try {
      await api.delete(`/matches/${id}/squad/${playerId}?teamId=${team._id}`);
      showToast('Player removed from match squad.');
      loadSquadData(id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  if (loading) return <SkeletonTable rows={5} />;

  if (!id) {
    return (
      <div>
        <h2>Captain Match Squad Management</h2>
        <p style={{ color: 'var(--text-secondary)' }}>Select an authorized match to invite registered players and select your Playing XI.</p>
        <div className="lc-grid-2">
          {matches.map((m) => (
            <div key={m._id} className="lc-card">
              <div className="lc-card-header">
                <strong>{m.title}</strong>
                <StatusBadge status={m.status} />
              </div>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
                {m.matchCode} · {m.teamA?.shortName} vs {m.teamB?.shortName} · XI Size: {m.playingXISize}
              </div>
              <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" onClick={() => navigate(`/captain/matches/${m._id}/squad`)}>
                Manage Squad & Invitations
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!match || !team) {
    return <div className="lc-card">You are not authorized to manage squads for this match.</div>;
  }

  const squadMembers = [
    ...(match.squads?.teamA || []),
    ...(match.squads?.teamB || [])
  ].filter((p) => squadIds.includes(String(p._id)));

  const pendingInvites = invitations.filter((i) => i.status === 'Pending');
  const declinedInvites = invitations.filter((i) => i.status === 'Declined');

  return (
    <div>
      <div className="lc-card-header">
        <div>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {match.matchCode} · Managing Team: {team.name}
          </span>
          <h2>Match Squad & Playing XI Management</h2>
        </div>
        <Link to={`/matches/${id}`} className="lc-btn lc-btn-secondary lc-btn-sm">
          View Scorecard
        </Link>
      </div>

      <div className="lc-grid-2" style={{ marginBottom: '1.25rem' }}>
        <div className="lc-card">
          <h3>Invite Registered Player by Mobile Number</h3>
          <form onSubmit={handleSearchPlayer} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
            <input
              type="tel"
              className="lc-input"
              placeholder="Enter registered mobile number..."
              value={searchPhone}
              onChange={(e) => setSearchPhone(e.target.value)}
              required
            />
            <button type="submit" className="lc-btn lc-btn-primary">Search</button>
          </form>

          {foundPlayer && (
            <div style={{ border: '1px solid var(--border-color)', borderRadius: '10px', padding: '1rem', background: '#f8fafc' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{foundPlayer.fullName}</strong> ({foundPlayer.playerCode})
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {foundPlayer.phoneMasked} · {foundPlayer.playingRole} · {foundPlayer.location || 'Local'}
                  </div>
                </div>
                <StatusBadge status={foundPlayer.verificationStatus} />
              </div>

              {foundPlayer.eligible ? (
                <div style={{ marginTop: '0.75rem' }}>
                  <input
                    className="lc-input"
                    placeholder="Optional invitation note..."
                    value={inviteMessage}
                    onChange={(e) => setInviteMessage(e.target.value)}
                    style={{ marginBottom: '0.5rem' }}
                  />
                  <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" onClick={handleSendInvite}>
                    Send Match Invitation
                  </button>
                </div>
              ) : (
                <div style={{ marginTop: '0.75rem', color: 'var(--brand-danger)', fontSize: '0.85rem', fontWeight: 600 }}>
                  Ineligible: {foundPlayer.eligibilityIssue}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lc-card">
          <div className="lc-card-header">
            <h3 style={{ margin: 0 }}>Playing XI Selection ({playingXI.length}/{match.playingXISize})</h3>
            <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" onClick={handleSavePlayingXI}>
              Save Playing XI
            </button>
          </div>

          {squadMembers.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>
              No players have accepted invitations into the match squad yet.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {squadMembers.map((p) => {
                const pid = String(p._id);
                const selected = playingXI.includes(pid);
                return (
                  <div
                    key={pid}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.6rem 0.75rem',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                      background: selected ? '#ecfdf5' : '#fff'
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => handleTogglePlayingXI(pid)}
                      />
                      <strong>{p.fullName}</strong>
                      <StatusBadge status={p.verificationStatus} />
                    </label>
                    <button
                      type="button"
                      className="lc-btn lc-btn-danger lc-btn-sm"
                      onClick={() => handleRemoveSquadMember(pid)}
                    >
                      Remove
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="lc-card">
        <h3>Invitation Status & History ({invitations.length})</h3>
        <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 0 }}>
          Pending: {pendingInvites.length} · Accepted Squad: {squadMembers.length} · Declined: {declinedInvites.length}
        </p>
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Player</th>
                <th>Mobile</th>
                <th>Role</th>
                <th>Status</th>
                <th>Invited At</th>
              </tr>
            </thead>
            <tbody>
              {invitations.map((inv) => (
                <tr key={inv._id}>
                  <td><strong>{inv.player?.fullName}</strong></td>
                  <td>{inv.playerProfile?.phoneMasked || '—'}</td>
                  <td>{inv.playerProfile?.playingRole || 'Player'}</td>
                  <td><StatusBadge status={inv.status} /></td>
                  <td>{new Date(inv.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
