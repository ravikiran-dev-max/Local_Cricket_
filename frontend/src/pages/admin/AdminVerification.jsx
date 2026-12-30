import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import api, { resolveAssetUrl } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import Pagination from '../../components/Pagination';
import ConfirmModal from '../../components/ConfirmModal';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function AdminVerification() {
  const { showToast } = useToast();
  const [verifications, setVerifications] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [confirmState, setConfirmState] = useState({ open: false });

  const loadVerifications = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 15 });
      if (statusFilter) params.set('status', statusFilter);
      const res = await api.get(`/admin/verifications?${params.toString()}`);
      setVerifications(res.data.verifications || []);
      setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVerifications(1);
  }, []);

  const openDecision = (record, endpoint, title, variant) => {
    setConfirmState({
      open: true,
      title,
      message: `${title} for ${record.user?.fullName || 'Player'}?`,
      variant,
      requireReason: true,
      confirmLabel: title,
      onConfirm: async (reason) => {
        try {
          await api.patch(`/admin/verifications/${record._id}/${endpoint}`, { reason });
          showToast(`Verification decision (${endpoint}) saved and player notified.`);
          setConfirmState({ open: false });
          loadVerifications(pagination.page);
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });
  };

  return (
    <div>
      <h2>Player Verification Management</h2>
      <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
        Review phone verification and administrator identity requests. Every decision is logged and notifies the player.
      </p>

      <div className="lc-toolbar">
        <select className="lc-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option>Unverified</option>
          <option>Phone Verified</option>
          <option>Pending Admin Verification</option>
          <option>Verified</option>
          <option>Rejected</option>
          <option>Suspended</option>
        </select>
        <button type="button" className="lc-btn lc-btn-secondary" onClick={() => loadVerifications(1)}>Filter</button>
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : verifications.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="No verification records found" />
      ) : (
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Player</th>
                <th>Phone OTP</th>
                <th>Submitted Details</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {verifications.map((v) => (
                <tr key={v._id}>
                  <td>
                    <strong>{v.user?.fullName}</strong>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      {v.playerProfile?.playerCode} · {v.playerProfile?.phoneMasked}
                    </div>
                  </td>
                  <td>{v.phoneVerified ? 'Verified' : 'Unverified'}</td>
                  <td>
                    {v.submittedDetails?.documentType
                      ? `${v.submittedDetails.documentType} (${v.submittedDetails.city || 'Local'})`
                      : 'None submitted'}
                    {v.submittedDetails?.attachmentUrl && (
                      <div>
                        <a href={resolveAssetUrl(v.submittedDetails.attachmentUrl)} target="_blank" rel="noreferrer" style={{ color: 'var(--brand-primary)', fontSize: '0.8rem' }}>
                          View Document
                        </a>
                      </div>
                    )}
                  </td>
                  <td><StatusBadge status={v.adminVerificationStatus} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" onClick={() => openDecision(v, 'approve', 'Approve Verification', 'primary')}>
                        Approve
                      </button>
                      <button type="button" className="lc-btn lc-btn-amber lc-btn-sm" onClick={() => openDecision(v, 'request-details', 'Request Details', 'amber')}>
                        Request Details
                      </button>
                      <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => openDecision(v, 'reject', 'Reject Verification', 'danger')}>
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={loadVerifications} />
      <ConfirmModal {...confirmState} onCancel={() => setConfirmState({ open: false })} />
    </div>
  );
}
