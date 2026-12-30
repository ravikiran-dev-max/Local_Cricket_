import React from 'react';

export default function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="lc-card lc-empty">
      {Icon && (
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: '12px',
            background: '#f1f5f9',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '0.75rem',
            color: '#64748b'
          }}
        >
          <Icon size={24} />
        </div>
      )}
      <h4 style={{ marginBottom: '0.35rem', color: 'var(--text-primary)' }}>{title}</h4>
      {description && (
        <p style={{ margin: '0 auto 1rem', maxWidth: 420, fontSize: '0.9rem' }}>{description}</p>
      )}
      {action}
    </div>
  );
}
