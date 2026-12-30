import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import api from '../services/api';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { SkeletonTable } from '../components/SkeletonLoader';
import EmptyState from '../components/EmptyState';

export default function NotificationsPage() {
  const { setUnreadCount } = useSocket();
  const { showToast } = useToast();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const res = await api.get('/notifications/my?limit=30');
      setNotifications(res.data.notifications || []);
      setUnreadCount(res.data.unreadCount || 0);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const markRead = async (id) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      loadNotifications();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const markAllRead = async () => {
    try {
      await api.patch('/notifications/read-all');
      showToast('All notifications marked read.');
      loadNotifications();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="lc-card-header">
        <h2>My Notifications</h2>
        <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={markAllRead}>
          Mark All Read
        </button>
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : notifications.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications yet" description="Match invitations, complaint updates, verification alerts, and auction news will appear here." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {notifications.map((n) => (
            <div
              key={n._id}
              className="lc-card"
              style={{
                borderLeft: n.isRead ? '1px solid var(--border-color)' : '4px solid var(--brand-primary)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <div>
                  <strong>{n.title}</strong>
                  <p style={{ margin: '0.25rem 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                    {n.message}
                  </p>
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {new Date(n.createdAt).toLocaleString()}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  {n.actionUrl && (
                    <Link to={n.actionUrl} className="lc-btn lc-btn-primary lc-btn-sm">
                      Open
                    </Link>
                  )}
                  {!n.isRead && (
                    <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => markRead(n._id)}>
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
