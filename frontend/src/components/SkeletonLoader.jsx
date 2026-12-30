import React from 'react';

export function SkeletonTable({ rows = 5 }) {
  return (
    <div className="lc-card">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="lc-skeleton"
          style={{ width: i % 2 === 0 ? '100%' : '86%', marginBottom: i === rows - 1 ? 0 : '0.75rem' }}
        />
      ))}
    </div>
  );
}

export function SkeletonCards({ count = 4 }) {
  return (
    <div className="lc-grid-cards">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="lc-card">
          <div className="lc-skeleton" style={{ width: '55%', marginBottom: '0.75rem' }} />
          <div className="lc-skeleton" style={{ width: '35%', height: '28px' }} />
        </div>
      ))}
    </div>
  );
}
