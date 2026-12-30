import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { resolveAssetUrl } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import { SkeletonTable } from '../../components/SkeletonLoader';

export default function ComplaintDetails() {
  const { id } = useParams();
  const { showToast } = useToast();
  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [replyFiles, setReplyFiles] = useState([]);
  const [sending, setSending] = useState(false);

  const loadComplaint = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/complaints/${id}`);
      setComplaint(res.data.complaint);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadComplaint();
  }, [id]);

  const handleReply = async (e) => {
    e.preventDefault();
    setSending(true);
    try {
      const fd = new FormData();
      fd.append('message', replyText);
      for (const f of replyFiles) fd.append('attachments', f);
      await api.post(`/complaints/${id}/reply`, fd);
      showToast('Response submitted.');
      setReplyText('');
      setReplyFiles([]);
      loadComplaint();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  if (loading) return <SkeletonTable rows={5} />;
  if (!complaint) return <div className="lc-card">Complaint not found or inaccessible.</div>;

  return (
    <div>
      <div style={{ marginBottom: '1rem' }}>
        <Link to="/player/complaints" className="lc-btn lc-btn-secondary lc-btn-sm">
          ← Back to My Complaints
        </Link>
      </div>

      <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
        <div className="lc-card-header">
          <div>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              {complaint.complaintId} · {complaint.category} · {new Date(complaint.createdAt).toLocaleString()}
            </span>
            <h2>{complaint.title}</h2>
          </div>
          <StatusBadge status={complaint.status} />
        </div>
        <p style={{ whiteSpace: 'pre-wrap' }}>{complaint.description}</p>

        {complaint.resolution && (
          <div style={{ padding: '0.85rem', borderRadius: '8px', background: '#f8fafc', border: '1px solid var(--border-color)' }}>
            <strong>Resolution Decision:</strong> {complaint.resolution}
          </div>
        )}

        {complaint.attachments?.length > 0 && (
          <div style={{ marginTop: '1rem' }}>
            <strong style={{ fontSize: '0.85rem' }}>Attachments:</strong>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
              {complaint.attachments.map((att, idx) => (
                <a key={idx} href={resolveAssetUrl(att.url)} target="_blank" rel="noreferrer" className="lc-btn lc-btn-secondary lc-btn-sm">
                  View {att.originalName}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="lc-grid-2">
        <div className="lc-card">
          <h3>Communication & Responses</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1rem' }}>
            {(complaint.messages || []).map((m, idx) => (
              <div
                key={idx}
                style={{
                  padding: '0.75rem',
                  borderRadius: '8px',
                  background: m.senderRole === 'SUPER_ADMIN' ? '#eff6ff' : '#f8fafc',
                  border: '1px solid var(--border-color)'
                }}
              >
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {m.senderRole === 'SUPER_ADMIN' ? 'Support Administrator' : 'You'} ·{' '}
                  {new Date(m.createdAt).toLocaleString()}
                </div>
                <div style={{ marginTop: '0.25rem' }}>{m.message}</div>
              </div>
            ))}
          </div>

          {!['Resolved', 'Rejected'].includes(complaint.status) && (
            <form onSubmit={handleReply}>
              <div className="lc-field">
                <label className="lc-label">
                  {complaint.status === 'Waiting for Information'
                    ? 'Submit Requested Additional Information'
                    : 'Add Follow-up Message'}
                </label>
                <textarea
                  className="lc-textarea"
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Provide additional details..."
                />
              </div>
              <div className="lc-field">
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  className="lc-input"
                  onChange={(e) => setReplyFiles(Array.from(e.target.files || []))}
                />
              </div>
              <button type="submit" className="lc-btn lc-btn-primary" disabled={sending}>
                {sending ? 'Sending...' : 'Send Information'}
              </button>
            </form>
          )}
        </div>

        <div className="lc-card">
          <h3>Status Timeline</h3>
          {(complaint.statusHistory || []).map((st, idx) => (
            <div key={idx} style={{ padding: '0.6rem 0', borderBottom: '1px solid var(--border-color)', fontSize: '0.86rem' }}>
              <strong>{st.previousStatus} → {st.newStatus}</strong>
              {st.reason && <div style={{ color: 'var(--text-secondary)' }}>{st.reason}</div>}
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                {new Date(st.timestamp).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
