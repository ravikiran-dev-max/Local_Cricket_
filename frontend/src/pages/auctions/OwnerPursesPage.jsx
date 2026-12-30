import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Coins } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import { SkeletonTable } from '../../components/SkeletonLoader';
import EmptyState from '../../components/EmptyState';
import { formatStartCountdown } from './AuctionsPage';

export default function OwnerPursesPage() {
  const { showToast } = useToast();
  const [auctions, setAuctions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    api
      .get('/auctions?limit=30')
      .then((res) => setAuctions(res.data.auctions || []))
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (loading) return <SkeletonTable rows={4} />;

  return (
    <div>
      <h2>Team Owner Auction Desks & Virtual Purses</h2>
      <p style={{ color: 'var(--text-secondary)' }}>
        Open your franchise bidding desk to bid live, view countdown timers, track remaining virtual coins, and manage newly acquired players added to your squad.
      </p>

      {auctions.length === 0 ? (
        <EmptyState icon={Coins} title="No auctions available" />
      ) : (
        <div className="lc-grid-2">
          {auctions.map((a) => {
            const cd = ['Draft', 'Registration Open', 'Ready'].includes(a.status)
              ? formatStartCountdown(a.scheduledStartTime, nowMs)
              : null;
            return (
              <div key={a._id} className="lc-card">
                <div className="lc-card-header" style={{ marginBottom: '0.5rem' }}>
                  <div>
                    <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      {a.auctionCode} · {a.countdownSeconds}s Timer · +{a.minBidIncrement} Inc
                    </span>
                    <div><strong>{a.name}</strong></div>
                  </div>
                  <StatusBadge status={a.status} />
                </div>

                {cd && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.3rem 0.6rem', borderRadius: '8px', background: '#eff6ff', color: '#1e3a8a', fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.65rem' }}>
                    <Clock size={13} /> {cd.label}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <Link to={`/owner/auctions/${a._id}/bid`} className="lc-btn lc-btn-amber lc-btn-sm">
                    Open Team Bidding Desk
                  </Link>
                  <Link to={`/owner/auctions/${a._id}/purse`} className="lc-btn lc-btn-primary lc-btn-sm">
                    My Virtual Purse & Squad
                  </Link>
                  <Link to={`/owner/auctions/${a._id}/transactions`} className="lc-btn lc-btn-secondary lc-btn-sm">
                    Transactions
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
