import React, { useEffect, useState } from 'react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { SkeletonCards } from '../../components/SkeletonLoader';

export default function AdminStatistics() {
  const { showToast } = useToast();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/admin/statistics')
      .then((res) => setStats(res.data.statistics))
      .catch((err) => showToast(err.message, 'error'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <SkeletonCards count={4} />;
  if (!stats) return <div className="lc-card">Statistics unavailable.</div>;

  return (
    <div>
      <h2>Platform Analytics & Cricket Statistics</h2>
      <div className="lc-grid-cards" style={{ marginBottom: '1.25rem' }}>
        <div className="lc-stat-card">
          <div>
            <div className="lc-stat-label">Total Auction Sales</div>
            <div className="lc-stat-value">{stats.auctionSettlements?.totalSales || 0}</div>
          </div>
        </div>
        <div className="lc-stat-card">
          <div>
            <div className="lc-stat-label">Virtual Coin Volume</div>
            <div className="lc-stat-value">{(stats.auctionSettlements?.totalVolume || 0).toLocaleString()}</div>
          </div>
        </div>
      </div>

      <div className="lc-grid-2">
        <div className="lc-card">
          <h3>Top Run Scorers</h3>
          <div className="lc-table-wrap">
            <table className="lc-table">
              <thead><tr><th>Player</th><th>M</th><th>Runs</th><th>HS</th></tr></thead>
              <tbody>
                {(stats.topBatsmen || []).map((p) => (
                  <tr key={p._id}><td><strong>{p.fullName}</strong></td><td>{p.stats?.matches || 0}</td><td><strong>{p.stats?.runs || 0}</strong></td><td>{p.stats?.highScore || 0}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lc-card">
          <h3>Top Wicket Takers</h3>
          <div className="lc-table-wrap">
            <table className="lc-table">
              <thead><tr><th>Player</th><th>M</th><th>Wickets</th><th>Runs Conceded</th></tr></thead>
              <tbody>
                {(stats.topBowlers || []).map((p) => (
                  <tr key={p._id}><td><strong>{p.fullName}</strong></td><td>{p.stats?.matches || 0}</td><td><strong>{p.stats?.wickets || 0}</strong></td><td>{p.stats?.runsConceded || 0}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
