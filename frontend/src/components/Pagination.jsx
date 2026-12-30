import React from 'react';

export default function Pagination({ page, pages, total, onPageChange }) {
  if (!pages || pages <= 1) return null;
  return (
    <div className="lc-pagination">
      <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
        Page {page} of {pages} ({total} total)
      </span>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button
          type="button"
          className="lc-btn lc-btn-secondary lc-btn-sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="lc-btn lc-btn-secondary lc-btn-sm"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
