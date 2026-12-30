import React, { useEffect, useState } from 'react';

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  variant = 'danger',
  requireReason = false,
  reasonLabel = 'Reason for action',
  reasonPlaceholder = 'Enter documented reason...',
  loading = false,
  onConfirm,
  onCancel
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (requireReason && !reason.trim()) {
      setError('A documented reason is required.');
      return;
    }
    onConfirm(reason.trim());
  };

  const btnClass =
    variant === 'danger'
      ? 'lc-btn-danger'
      : variant === 'amber'
      ? 'lc-btn-amber'
      : 'lc-btn-primary';

  return (
    <div className="lc-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="lc-modal">
        <h3 id="confirm-title" style={{ marginBottom: '0.5rem' }}>{title}</h3>
        <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>{message}</p>
        <form onSubmit={handleSubmit}>
          {requireReason && (
            <div className="lc-field">
              <label className="lc-label lc-required">{reasonLabel}</label>
              <textarea
                className="lc-textarea"
                rows={3}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError('');
                }}
                placeholder={reasonPlaceholder}
                required
              />
              {error && (
                <div style={{ color: 'var(--brand-danger)', fontSize: '0.8rem', marginTop: '0.25rem' }}>
                  {error}
                </div>
              )}
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
            <button type="button" className="lc-btn lc-btn-secondary" onClick={onCancel} disabled={loading}>
              Cancel
            </button>
            <button type="submit" className={`lc-btn ${btnClass}`} disabled={loading}>
              {loading ? 'Processing...' : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
