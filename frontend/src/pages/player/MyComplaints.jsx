import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquareWarning, Plus } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import Pagination from '../../components/Pagination';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';

export default function MyComplaints() {
  const { showToast } = useToast();
  const [complaints, setComplaints] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const loadComplaints = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 10 });
      if (search) params.set('search', search);
      if (status) params.set('status', status);
      const res = await api.get(`/complaints/my?${params.toString()}`);
      setComplaints(res.data.complaints || []);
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

  return (
    <div>
      <div className="lc-card-header">
        <div>
          <h2>My Complaints & Support</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Track complaint progress, view administrator responses, and submit requested information.
          </p>
        </div>
        <Link to="/player/complaints/new" className="lc-btn lc-btn-primary">
          <Plus size={16} /> New Complaint
        </Link>
      </div>

      <div className="lc-toolbar">
        <input
          className="lc-input"
          placeholder="Search complaint ID or title..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="lc-select" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option>Pending</option>
          <option>Under Review</option>
          <option>Waiting for Information</option>
          <option>Resolved</option>
          <option>Rejected</option>
        </select>
        <button type="button" className="lc-btn lc-btn-secondary" onClick={() => loadComplaints(1)}>
          Search
        </button>
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : complaints.length === 0 ? (
        <EmptyState
          icon={MessageSquareWarning}
          title="No complaints submitted"
          description="Need help with a match score, player stats, team, or virtual coin auction? Submit a complaint."
          action={<Link to="/player/complaints/new" className="lc-btn lc-btn-primary">Submit Complaint</Link>}
        />
      ) : (
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Complaint ID</th>
                <th>Title</th>
                <th>Category</th>
                <th>Status</th>
                <th>Submitted</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {complaints.map((c) => (
                <tr key={c._id}>
                  <td><strong>{c.complaintId}</strong></td>
                  <td>{c.title}</td>
                  <td>{c.category}</td>
                  <td><StatusBadge status={c.status} /></td>
                  <td>{new Date(c.createdAt).toLocaleDateString()}</td>
                  <td>
                    <Link to={`/player/complaints/${c._id}`} className="lc-btn lc-btn-secondary lc-btn-sm">
                      View Details
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={loadComplaints} />
    </div>
  );
}
