import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function MyMatchInvitations() {
  const { showToast } = useToast();
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState(null);

  const loadInvitations = async () => {
    setLoading(true);
    try {
      const res = await api.get('/invitations/my');
      setInvitations(res.data.invitations || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInvitations();
  }, []);

  const respond = async (id, action) => {
    setActingId(id);
    try {
      const res = await api.patch(`/invitations/${id}/${action}`);
      showToast(res.data.message);
      loadInvitations();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActingId(null);
    }
  };

  const pending = invitations.filter((i) => i.status === 'Pending');
  const past = invitations.filter((i) => i.status !== 'Pending');

  if (loading) return <SkeletonTable rows={5} />;

  return (
    <div>
      <div className="lc-card-header">
        <div>
          <h2>My Match Invitations</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Accept official invitations from team captains to join match squads.
          </p>
        </div>
      </div>

      {invitations.length === 0 ? (
        <EmptyState
          icon={UserPlus}
          title="No match invitations yet"
          description="When a captain invites your verified mobile number to a match, the invitation appears here."
        />
      ) : (
        <>
          {pending.length > 0 && (
            <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
              <h3>Pending Invitations ({pending.length})</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {pending.map((inv) => (
                  <div
                    key={inv._id}
                    style={{
                      border: '1px solid var(--border-color)',
                      borderRadius: '10px',
                      padding: '1rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '1rem'
                    }}
                  >
                    <div>
                      <strong>{inv.match?.title || 'Match'}</strong> ·{' '}
                      <span style={{ color: 'var(--brand-primary)', fontWeight: 600 }}>{inv.team?.name}</span>
                      <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                        Invited by: {inv.invitedBy?.fullName} · {inv.match?.venue} · {inv.match?.ballType}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        Invited on: {new Date(inv.createdAt).toLocaleString()} · Expires: {new Date(inv.expiresAt).toLocaleString()}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button
                        type="button"
                        className="lc-btn lc-btn-primary lc-btn-sm"
                        disabled={actingId === inv._id}
                        onClick={() => respond(inv._id, 'accept')}
                      >
                        Accept Invitation
                      </button>
                      <button
                        type="button"
                        className="lc-btn lc-btn-danger lc-btn-sm"
                        disabled={actingId === inv._id}
                        onClick={() => respond(inv._id, 'decline')}
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="lc-card">
            <h3>All & Past Invitations ({past.length})</h3>
            {past.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>No past invitations yet.</p>
            ) : (
              <div className="lc-table-wrap">
                <table className="lc-table">
                  <thead>
                    <tr>
                      <th>Match</th>
                      <th>Team</th>
                      <th>Invited By</th>
                      <th>Status</th>
                      <th>Squad Participation</th>
                      <th>Match Link</th>
                    </tr>
                  </thead>
                  <tbody>
                    {past.map((inv) => (
                      <tr key={inv._id}>
                        <td><strong>{inv.match?.title}</strong></td>
                        <td>{inv.team?.name}</td>
                        <td>{inv.invitedBy?.fullName}</td>
                        <td><StatusBadge status={inv.status} /></td>
                        <td>{inv.squadParticipationStatus}</td>
                        <td>
                          {inv.match?._id && (
                            <Link to={`/matches/${inv.match._id}`} className="lc-btn lc-btn-secondary lc-btn-sm">
                              View Match
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
