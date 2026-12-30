import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Plus } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import Pagination from '../../components/Pagination';
import ConfirmModal from '../../components/ConfirmModal';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function AdminMatches({ liveOnly = false }) {
  const { showToast } = useToast();
  const [matches, setMatches] = useState([]);
  const [pendingApprovalMatches, setPendingApprovalMatches] = useState([]);
  const [teams, setTeams] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [status, setStatus] = useState(liveOnly ? 'Live' : '');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [createModal, setCreateModal] = useState(false);
  const [form, setForm] = useState({ title: '', teamAId: '', teamBId: '', oversPerSide: 10, playingXISize: 11, ballType: 'Tennis Ball', venue: 'Local Ground' });
  const [correctModal, setCorrectModal] = useState(null);
  const [confirmState, setConfirmState] = useState({ open: false });

  const loadMatches = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 12 });
      const effectiveStatus = liveOnly ? 'Live' : status;
      if (effectiveStatus) params.set('status', effectiveStatus);
      if (search) params.set('search', search);
      const [res, pendRes] = await Promise.all([
        api.get(`/admin/matches?${params.toString()}`),
        !liveOnly
          ? api.get('/admin/matches?approvalStatus=Pending&limit=20').catch(() => ({ data: { matches: [] } }))
          : Promise.resolve({ data: { matches: [] } })
      ]);
      setMatches(res.data.matches || []);
      setPendingApprovalMatches(pendRes.data.matches || []);
      setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatches(1);
    api.get('/admin/teams?limit=50').then((r) => setTeams(r.data.teams || [])).catch(() => {});
  }, [liveOnly]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/matches', form);
      showToast('Match created and logged.');
      setCreateModal(false);
      loadMatches(1);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCorrection = async (e) => {
    e.preventDefault();
    try {
      await api.patch(`/admin/matches/${correctModal._id}/correct`, {
        reason: correctModal.reason,
        summary: correctModal.summary,
        resultSummary: correctModal.resultSummary,
        inningsUpdates: correctModal.innings1Runs !== '' ? [{ inningsNumber: 1, totalRuns: Number(correctModal.innings1Runs) }] : undefined
      });
      showToast('Match record corrected with audit history.');
      setCorrectModal(null);
      loadMatches(pagination.page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const openConfirm = (match, action, title, message) => {
    setConfirmState({
      open: true,
      title,
      message,
      variant: 'danger',
      requireReason: true,
      confirmLabel: title,
      onConfirm: async (reason) => {
        try {
          if (action === 'delete') {
            await api.delete(`/admin/matches/${match._id}`, { data: { reason } });
          } else if (action === 'reject-start') {
            await api.patch(`/admin/matches/${match._id}/reject-start`, { reason });
          } else if (action === 'approve-start') {
            await api.patch(`/admin/matches/${match._id}/approve-start`, { reason, autoStart: true });
          } else {
            await api.patch(`/admin/matches/${match._id}/${action}`, { reason });
          }
          showToast(`Action completed for ${match.title}.`);
          setConfirmState({ open: false });
          loadMatches(pagination.page);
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
          <h2>{liveOnly ? 'Live Match Monitor' : 'Match Management'}</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            {liveOnly
              ? 'Monitor ongoing local matches, inspect live scorecards, or intervene when needed.'
              : 'Schedule matches, monitor live scoring, perform auditable score corrections, and manage match status.'}
          </p>
        </div>
        {!liveOnly && (
          <button type="button" className="lc-btn lc-btn-primary" onClick={() => setCreateModal(true)}>
            <Plus size={16} /> Create Match
          </button>
        )}
      </div>

      {!liveOnly && pendingApprovalMatches.length > 0 && (
        <div className="lc-card" style={{ marginBottom: '1.1rem', border: '1px solid #bfdbfe', background: '#eff6ff' }}>
          <h3 style={{ marginTop: 0, color: '#1e3a8a' }}>
            Match Start Requests Awaiting Super Admin Approval ({pendingApprovalMatches.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            {pendingApprovalMatches.map((pm) => (
              <div
                key={pm._id}
                style={{
                  background: '#fff',
                  borderRadius: 8,
                  border: '1px solid var(--border-color)',
                  padding: '0.65rem 0.85rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem'
                }}
              >
                <div>
                  <strong>{pm.title}</strong> ({pm.matchCode}) · {pm.teamA?.shortName || pm.teamAName} vs {pm.teamB?.shortName || pm.teamBName}
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Requested by: {pm.startApproval?.requestedBy?.fullName || pm.organizer?.fullName || 'Participant'} · {pm.startApproval?.requestNote || 'Ready to start'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="lc-btn lc-btn-primary lc-btn-sm"
                    onClick={async () => {
                      try {
                        await api.patch(`/admin/matches/${pm._id}/approve-start`, {
                          reason: 'Approved by Super Admin',
                          autoStart: true
                        });
                        showToast(`${pm.title} approved and started Live!`);
                        loadMatches(pagination.page);
                      } catch (err) {
                        showToast(err.message, 'error');
                      }
                    }}
                  >
                    Approve & Start Live
                  </button>
                  <button
                    type="button"
                    className="lc-btn lc-btn-danger lc-btn-sm"
                    onClick={() => openConfirm(pm, 'reject-start', 'Reject Start Request', `Reject start request for ${pm.title}?`)}
                  >
                    Reject Start
                  </button>
                  <Link to={`/matches/${pm._id}`} className="lc-btn lc-btn-secondary lc-btn-sm">
                    Inspect
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!liveOnly && (
        <div className="lc-toolbar">
          <input className="lc-input" placeholder="Search match title, code, venue..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="lc-select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All Statuses</option>
            <option>Scheduled</option><option>Live</option><option>Completed</option><option>Canceled</option><option>Suspended</option>
          </select>
          <button type="button" className="lc-btn lc-btn-secondary" onClick={() => loadMatches(1)}>Filter</button>
        </div>
      )}

      {loading ? (
        <SkeletonTable rows={5} />
      ) : matches.length === 0 ? (
        <EmptyState icon={Calendar} title={liveOnly ? 'No live matches currently active' : 'No matches found'} />
      ) : (
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Match</th>
                <th>Teams</th>
                <th>Score</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((m) => (
                <tr key={m._id}>
                  <td>
                    <strong>{m.title}</strong>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{m.matchCode} · {m.venue}</div>
                  </td>
                  <td>{m.teamA?.shortName} vs {m.teamB?.shortName}</td>
                  <td>{m.innings?.length ? m.innings.map((inn) => `${inn.totalRuns}/${inn.wickets} (${inn.oversText})`).join(' | ') : 'Not started'}</td>
                  <td><StatusBadge status={m.status} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <Link to={`/matches/${m._id}`} className="lc-btn lc-btn-secondary lc-btn-sm">Scorecard</Link>
                      <button
                        type="button"
                        className="lc-btn lc-btn-amber lc-btn-sm"
                        onClick={() =>
                          setCorrectModal({
                            _id: m._id,
                            title: m.title,
                            summary: '',
                            reason: '',
                            resultSummary: m.result?.summary || '',
                            innings1Runs: m.innings?.[0]?.totalRuns ?? ''
                          })
                        }
                      >
                        Correct Record
                      </button>
                      {m.startApproval?.status === 'Pending' && (
                        <button
                          type="button"
                          className="lc-btn lc-btn-primary lc-btn-sm"
                          onClick={async () => {
                            try {
                              await api.patch(`/admin/matches/${m._id}/approve-start`, { reason: 'Approved by Super Admin', autoStart: true });
                              showToast(`${m.title} approved & started!`);
                              loadMatches(pagination.page);
                            } catch (err) {
                              showToast(err.message, 'error');
                            }
                          }}
                        >
                          Approve Start
                        </button>
                      )}
                      {!['Canceled', 'Completed'].includes(m.status) && (
                        <>
                          <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => openConfirm(m, 'cancel', 'Cancel Match', `Cancel ${m.title}? Pending invitations will be canceled.`)}>Cancel</button>
                          <button type="button" className="lc-btn lc-btn-amber lc-btn-sm" onClick={() => openConfirm(m, 'suspend', 'Suspend Match', `Suspend ${m.title}?`)}>Suspend</button>
                        </>
                      )}
                      <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => openConfirm(m, 'delete', 'Delete Match', `Delete/archive ${m.title}? Historical audit records remain logged.`)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={loadMatches} />

      {createModal && (
        <div className="lc-modal-backdrop">
          <div className="lc-modal">
            <h3>Create Match (Admin)</h3>
            <form onSubmit={handleCreate}>
              <div className="lc-field"><label className="lc-label">Title</label><input className="lc-input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div className="lc-grid-2">
                <div className="lc-field">
                  <label className="lc-label lc-required">Team A</label>
                  <select className="lc-select" value={form.teamAId} onChange={(e) => setForm({ ...form, teamAId: e.target.value })} required>
                    <option value="">Select Team A</option>
                    {teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                  </select>
                </div>
                <div className="lc-field">
                  <label className="lc-label lc-required">Team B</label>
                  <select className="lc-select" value={form.teamBId} onChange={(e) => setForm({ ...form, teamBId: e.target.value })} required>
                    <option value="">Select Team B</option>
                    {teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="lc-grid-3">
                <div className="lc-field"><label className="lc-label">Overs</label><input type="number" className="lc-input" value={form.oversPerSide} onChange={(e) => setForm({ ...form, oversPerSide: Number(e.target.value) })} /></div>
                <div className="lc-field"><label className="lc-label">Playing XI</label><input type="number" className="lc-input" value={form.playingXISize} onChange={(e) => setForm({ ...form, playingXISize: Number(e.target.value) })} /></div>
                <div className="lc-field"><label className="lc-label">Ball Type</label><select className="lc-select" value={form.ballType} onChange={(e) => setForm({ ...form, ballType: e.target.value })}><option>Tennis Ball</option><option>Leather Ball</option></select></div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setCreateModal(false)}>Cancel</button>
                <button type="submit" className="lc-btn lc-btn-primary">Create Match</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {correctModal && (
        <div className="lc-modal-backdrop">
          <div className="lc-modal">
            <h3>Auditable Match Correction: {correctModal.title}</h3>
            <form onSubmit={handleCorrection}>
              <div className="lc-field"><label className="lc-label">1st Innings Runs (if applicable)</label><input type="number" className="lc-input" value={correctModal.innings1Runs} onChange={(e) => setCorrectModal({ ...correctModal, innings1Runs: e.target.value })} /></div>
              <div className="lc-field"><label className="lc-label">Result Summary</label><input className="lc-input" value={correctModal.resultSummary} onChange={(e) => setCorrectModal({ ...correctModal, resultSummary: e.target.value })} /></div>
              <div className="lc-field"><label className="lc-label lc-required">Correction Summary</label><input className="lc-input" value={correctModal.summary} onChange={(e) => setCorrectModal({ ...correctModal, summary: e.target.value })} required /></div>
              <div className="lc-field"><label className="lc-label lc-required">Documented Reason</label><textarea className="lc-textarea" rows={3} value={correctModal.reason} onChange={(e) => setCorrectModal({ ...correctModal, reason: e.target.value })} required /></div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setCorrectModal(null)}>Cancel</button>
                <button type="submit" className="lc-btn lc-btn-amber">Commit Correction</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal {...confirmState} onCancel={() => setConfirmState({ open: false })} />
    </div>
  );
}
