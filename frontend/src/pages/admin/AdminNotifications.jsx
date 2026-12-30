import React, { useEffect, useState } from 'react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Pagination from '../../components/Pagination';
import { SkeletonTable } from '../../components/SkeletonLoader';

export default function AdminNotifications() {
  const { showToast } = useToast();
  const [notifications, setNotifications] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');

  const loadNotifications = async (page = 1) => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/notifications?page=${page}&limit=15`);
      setNotifications(res.data.notifications || []);
      setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications(1);
  }, []);

  const handleBroadcast = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/admin/notifications', { title, message });
      showToast(res.data.message);
      setTitle('');
      setMessage('');
      loadNotifications(1);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <h2>Platform Notifications Console</h2>
      <div className="lc-grid-2">
        <div className="lc-card">
          <h3>Broadcast Announcement</h3>
          <form onSubmit={handleBroadcast}>
            <div className="lc-field"><label className="lc-label lc-required">Title</label><input className="lc-input" value={title} onChange={(e) => setTitle(e.target.value)} required /></div>
            <div className="lc-field"><label className="lc-label lc-required">Message</label><textarea className="lc-textarea" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} required /></div>
            <button type="submit" className="lc-btn lc-btn-primary">Send to Active Users</button>
          </form>
        </div>

        <div className="lc-card">
          <h3>Recent Platform Notifications</h3>
          {loading ? (
            <SkeletonTable rows={4} />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {notifications.map((n) => (
                <div key={n._id} style={{ padding: '0.5rem 0', borderBottom: '1px solid var(--border-color)', fontSize: '0.84rem' }}>
                  <strong>{n.title}</strong> → {n.recipient?.fullName || 'User'}
                  <div style={{ color: 'var(--text-secondary)' }}>{n.message}</div>
                </div>
              ))}
            </div>
          )}
          <Pagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={loadNotifications} />
        </div>
      </div>
    </div>
  );
}
