import React, { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Pagination from '../../components/Pagination';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function AdminActivityLogs() {
  const { showToast } = useToast();
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');
  const [loading, setLoading] = useState(true);

  const loadLogs = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 20 });
      if (search) params.set('search', search);
      if (entityType) params.set('entityType', entityType);
      const res = await api.get(`/admin/activity-logs?${params.toString()}`);
      setLogs(res.data.logs || []);
      setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs(1);
  }, []);

  return (
    <div>
      <h2>Immutable Admin Audit Trail</h2>
      <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
        Append-only security and administrative log recording every sensitive mutation, verification, and disciplinary action.
      </p>

      <div className="lc-toolbar">
        <input className="lc-input" placeholder="Search action, entity ID, reason..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="lc-select" value={entityType} onChange={(e) => setEntityType(e.target.value)}>
          <option value="">All Entities</option>
          <option>Player</option><option>Team</option><option>Match</option><option>Tournament</option><option>Auction</option><option>Complaint</option><option>AccountVerification</option><option>User</option>
        </select>
        <button type="button" className="lc-btn lc-btn-secondary" onClick={() => loadLogs(1)}>Filter</button>
      </div>

      {loading ? (
        <SkeletonTable rows={6} />
      ) : logs.length === 0 ? (
        <EmptyState icon={Activity} title="No audit logs found" />
      ) : (
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Admin</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Reason</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l._id}>
                  <td>{new Date(l.createdAt).toLocaleString()}</td>
                  <td>{l.admin?.fullName || 'Admin'}</td>
                  <td><strong>{l.action}</strong></td>
                  <td>{l.entityType} {l.entityId ? `(${l.entityId})` : ''}</td>
                  <td>{l.reason || '—'}</td>
                  <td><strong>{l.result}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={loadLogs} />
    </div>
  );
}
