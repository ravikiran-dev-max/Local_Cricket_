import React, { useEffect, useState } from 'react';
import { MessageSquareWarning } from 'lucide-react';
import api, { resolveAssetUrl } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import Pagination from '../../components/Pagination';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

const CATEGORIES = [
  'Match Scoring Issue',
  'Incorrect Player Statistics',
  'Team-Related Problem',
  'Tournament-Related Problem',
  'Auction-Related Problem',
  'Player Misconduct',
  'Account or Registration Problem',
  'Payment or Virtual Coin Issue',
  'Technical Problem',
  'Other'
];

export default function AdminComplaints() {
  const { showToast } = useToast();
  const [complaints, setComplaints] = useState([]);
  const [counts, setCounts] = useState({});
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState(null);
  const [noteText, setNoteText] = useState('');
  const [infoRequestText, setInfoRequestText] = useState('');
  const [newStatus, setNewStatus] = useState('Under Review');
  const [decisionReason, setDecisionReason] = useState('');
  const [resolutionMsg, setResolutionMsg] = useState('');

  const loadComplaints = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 12 });
      if (search) params.set('search', search);
      if (category) params.set('category', category);
      if (status) params.set('status', status);
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      const res = await api.get(`/admin/complaints?${params.toString()}`);
      setComplaints(res.data.complaints || []);
      setCounts(res.data.counts || {});
      setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadComplaints(1);
  }, []);

  const openDetails = async (id) => {
    try {
      const res = await api.get(`/admin/complaints/${id}`);
      setSelected(res.data.complaint);
      setNewStatus(res.data.complaint.status);
      setDecisionReason('');
      setResolutionMsg('');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/admin/complaints/${selected._id}/note`, { note: noteText });
      showToast('Internal admin note added (hidden from player).');
      setNoteText('');
      openDetails(selected._id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRequestInfo = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/admin/complaints/${selected._id}/request-info`, { message: infoRequestText });
      showToast('Requested additional information and notified player.');
      setInfoRequestText('');
      openDetails(selected._id);
      loadComplaints(pagination.page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleUpdateStatus = async (e) => {
    e.preventDefault();
    try {
      await api.patch(`/admin/complaints/${selected._id}/status`, {
        status: newStatus,
        reason: decisionReason,
        resolutionMessage: resolutionMsg
      });
      showToast(`Complaint updated to ${newStatus}.`);
      openDetails(selected._id);
      loadComplaints(pagination.page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <h2>Complaint & Support Management</h2>
      <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
        Review reported problems, manage internal admin notes, request additional player information, and record final resolutions.
      </p>

      <div className="lc-grid-cards" style={{ marginBottom: '1.25rem' }}>
        {[
          { label: 'Total Complaints', value: counts.total || 0 },
          { label: 'Pending', value: counts.Pending || 0 },
          { label: 'Under Review', value: counts['Under Review'] || 0 },
          { label: 'Waiting for Info', value: counts['Waiting for Information'] || 0 },
          { label: 'Resolved', value: counts.Resolved || 0 },
          { label: 'Rejected', value: counts.Rejected || 0 }
        ].map((card) => (
          <div key={card.label} className="lc-stat-card">
            <div>
              <div className="lc-stat-label">{card.label}</div>
              <div className="lc-stat-value">{card.value}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="lc-toolbar">
        <input className="lc-input" placeholder="Search ID, title, or player..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="lc-select" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All Categories</option>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="lc-select" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option>Pending</option><option>Under Review</option><option>Waiting for Information</option><option>Resolved</option><option>Rejected</option>
        </select>
        <input type="date" className="lc-input" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        <input type="date" className="lc-input" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        <button type="button" className="lc-btn lc-btn-secondary" onClick={() => loadComplaints(1)}>Filter</button>
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : complaints.length === 0 ? (
        <EmptyState icon={MessageSquareWarning} title="No complaints matching filters" />
      ) : (
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Complaint ID</th>
                <th>Title & Category</th>
                <th>Submitted By</th>
                <th>Status</th>
                <th>Created</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {complaints.map((c) => (
                <tr key={c._id}>
                  <td><strong>{c.complaintId}</strong></td>
                  <td>
                    <strong>{c.title}</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{c.category}</div>
                  </td>
                  <td>{c.submittedBy?.fullName}</td>
                  <td><StatusBadge status={c.status} /></td>
                  <td>{new Date(c.createdAt).toLocaleDateString()}</td>
                  <td>
                    <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" onClick={() => openDetails(c._id)}>
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={loadComplaints} />

      {selected && (
        <div className="lc-modal-backdrop">
          <div className="lc-modal lc-modal-lg">
            <div className="lc-card-header">
              <div>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{selected.complaintId} · {selected.category}</span>
                <h3 style={{ margin: 0 }}>{selected.title}</h3>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <StatusBadge status={selected.status} />
                <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => setSelected(null)}>Close</button>
              </div>
            </div>

            <p style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '8px' }}>{selected.description}</p>

            {selected.attachments?.length > 0 && (
              <div style={{ marginBottom: '1rem' }}>
                <strong>Attachments:</strong>{' '}
                {selected.attachments.map((att, idx) => (
                  <a key={idx} href={resolveAssetUrl(att.url)} target="_blank" rel="noreferrer" className="lc-btn lc-btn-secondary lc-btn-sm" style={{ marginRight: '0.4rem' }}>
                    Preview {att.originalName}
                  </a>
                ))}
              </div>
            )}

            <div className="lc-grid-2">
              <div>
                <h4>Update Status / Resolve / Reject</h4>
                <form onSubmit={handleUpdateStatus}>
                  <div className="lc-field">
                    <label className="lc-label">New Status</label>
                    <select className="lc-select" value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
                      <option>Pending</option><option>Under Review</option><option>Waiting for Information</option><option>Resolved</option><option>Rejected</option>
                    </select>
                  </div>
                  <div className="lc-field">
                    <label className="lc-label">Reason (Required for Resolve/Reject)</label>
                    <input className="lc-input" value={decisionReason} onChange={(e) => setDecisionReason(e.target.value)} />
                  </div>
                  <div className="lc-field">
                    <label className="lc-label">Player-Facing Message (Optional)</label>
                    <textarea className="lc-textarea" rows={2} value={resolutionMsg} onChange={(e) => setResolutionMsg(e.target.value)} />
                  </div>
                  <button type="submit" className="lc-btn lc-btn-primary lc-btn-sm">Save Status Decision</button>
                </form>

                <hr style={{ margin: '1rem 0', borderColor: 'var(--border-color)' }} />
                <h4>Request Additional Information</h4>
                <form onSubmit={handleRequestInfo}>
                  <textarea className="lc-textarea" rows={2} value={infoRequestText} onChange={(e) => setInfoRequestText(e.target.value)} placeholder="Ask player for missing match/screenshot details..." required />
                  <button type="submit" className="lc-btn lc-btn-amber lc-btn-sm" style={{ marginTop: '0.5rem' }}>Request Info</button>
                </form>
              </div>

              <div>
                <h4>Internal Admin Notes (Private)</h4>
                <form onSubmit={handleAddNote} style={{ marginBottom: '0.75rem' }}>
                  <textarea className="lc-textarea" rows={2} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Private internal investigation notes..." required />
                  <button type="submit" className="lc-btn lc-btn-secondary lc-btn-sm" style={{ marginTop: '0.5rem' }}>Add Internal Note</button>
                </form>
                {(selected.adminNotes || []).map((n, idx) => (
                  <div key={idx} style={{ padding: '0.5rem', background: '#fef3c7', borderRadius: '6px', marginBottom: '0.4rem', fontSize: '0.82rem' }}>
                    <strong>{n.author?.fullName || 'Admin'}:</strong> {n.note}
                  </div>
                ))}

                <h4 style={{ marginTop: '1rem' }}>Complaint History</h4>
                {(selected.statusHistory || []).map((h, idx) => (
                  <div key={idx} style={{ padding: '0.35rem 0', borderBottom: '1px solid var(--border-color)', fontSize: '0.8rem' }}>
                    <strong>{h.previousStatus} → {h.newStatus}</strong> · {h.reason}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
