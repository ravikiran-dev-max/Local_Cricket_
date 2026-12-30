import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Gavel } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import Pagination from '../../components/Pagination';
import ConfirmModal from '../../components/ConfirmModal';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function AdminAuctions() {
  const { showToast } = useToast();
  const [auctions, setAuctions] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [confirmState, setConfirmState] = useState({ open: false });

  const loadAuctions = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 12 });
      if (search) params.set('search', search);
      if (status) params.set('status', status);
      const res = await api.get(`/admin/auctions?${params.toString()}`);
      setAuctions(res.data.auctions || []);
      setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAuctions(1);
  }, []);

  const openConfirm = (auction, action, title, message) => {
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
            await api.delete(`/admin/auctions/${auction._id}`, { data: { reason } });
          } else {
            await api.patch(`/admin/auctions/${auction._id}/${action}`, { reason });
          }
          showToast(`Auction action (${action}) completed.`);
          setConfirmState({ open: false });
          loadAuctions(pagination.page);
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
          <h2>Auction Governance & Monitoring</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Monitor live bidding, inspect team virtual coin purses & transaction history, or suspend/cancel auctions.
          </p>
        </div>
        <Link to="/organizer/auctions/new" className="lc-btn lc-btn-primary">Create Auction</Link>
      </div>

      <div className="lc-toolbar">
        <input className="lc-input" placeholder="Search auction name or code..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="lc-select" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option>Registration Open</option><option>Live</option><option>Paused</option><option>Completed</option><option>Suspended</option><option>Canceled</option>
        </select>
        <button type="button" className="lc-btn lc-btn-secondary" onClick={() => loadAuctions(1)}>Filter</button>
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : auctions.length === 0 ? (
        <EmptyState icon={Gavel} title="No auctions found" />
      ) : (
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Auction</th>
                <th>Organizer</th>
                <th>Configuration</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {auctions.map((a) => (
                <tr key={a._id}>
                  <td>
                    <strong>{a.name}</strong>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{a.auctionCode} · {a.ballType}</div>
                  </td>
                  <td>{a.organizer?.fullName || '—'}</td>
                  <td>
                    Purse: {a.startingPursePerTeam.toLocaleString()} coins · Teams: {a.teams?.length || 0} · Pool: {a.playerPool?.length || 0}
                  </td>
                  <td><StatusBadge status={a.status} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <Link to={`/auctions/${a._id}`} className="lc-btn lc-btn-primary lc-btn-sm">Monitor Live</Link>
                      {!['Completed', 'Canceled', 'Suspended'].includes(a.status) && (
                        <>
                          <button type="button" className="lc-btn lc-btn-amber lc-btn-sm" onClick={() => openConfirm(a, 'suspend', 'Suspend Auction', `Suspend ${a.name}?`)}>
                            Suspend
                          </button>
                          <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => openConfirm(a, 'cancel', 'Cancel Auction', `Permanently cancel ${a.name}?`)}>
                            Cancel
                          </button>
                        </>
                      )}
                      <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" onClick={() => openConfirm(a, 'delete', 'Delete Auction', `Delete auction ${a.name}?`)}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={loadAuctions} />
      <ConfirmModal {...confirmState} onCancel={() => setConfirmState({ open: false })} />
    </div>
  );
}
