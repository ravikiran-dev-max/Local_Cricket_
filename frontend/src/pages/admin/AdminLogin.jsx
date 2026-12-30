import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, Phone, Shield } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export default function AdminLogin() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const { setSession } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/admin/login', { phone, password });
      setSession(res.data);
      showToast('Signed in to Operations Console.');
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background:
          'radial-gradient(circle at top right, rgba(16, 185, 129, 0.2), transparent 45%), linear-gradient(135deg, #071220 0%, #0f2942 100%)',
        padding: '1.25rem'
      }}
    >
      <div className="lc-card" style={{ maxWidth: 440, width: '100%', padding: '2.25rem', boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginBottom: '1.25rem' }}>
          <div className="lc-brand-badge"><Shield size={20} /></div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.35rem' }}>Operations Console</h2>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              LOCAL CRICKET Governance Sign In
            </span>
          </div>
        </div>

        {error && (
          <div
            style={{
              background: '#fee2e2',
              color: '#991b1b',
              padding: '0.75rem',
              borderRadius: '8px',
              marginBottom: '1rem',
              fontSize: '0.86rem',
              border: '1px solid #fecaca'
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="lc-field">
            <label className="lc-label lc-required">Mobile Number</label>
            <div className="lc-input-group">
              <Phone size={16} className="lc-input-icon" />
              <input
                type="tel"
                className="lc-input lc-input-with-icon"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Enter authorized mobile number"
                required
              />
            </div>
          </div>
          <div className="lc-field">
            <label className="lc-label lc-required">Password</label>
            <div className="lc-input-group">
              <Lock size={16} className="lc-input-icon" />
              <input
                type={showPassword ? 'text' : 'password'}
                className="lc-input lc-input-with-icon"
                style={{ paddingRight: '2.5rem' }}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
              />
              <button
                type="button"
                className="lc-input-action"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
          <button
            type="submit"
            className="lc-btn lc-btn-primary"
            style={{ width: '100%', padding: '0.7rem 1rem' }}
            disabled={submitting}
          >
            {submitting ? 'Authenticating...' : 'Sign In to Console'}
            {!submitting && <ArrowRight size={16} />}
          </button>
        </form>

        <div style={{ marginTop: '1.25rem', textAlign: 'center', fontSize: '0.85rem' }}>
          <Link to="/" style={{ color: 'var(--brand-primary)', fontWeight: 600 }}>
            ← Return to LOCAL CRICKET Arena
          </Link>
        </div>
      </div>
    </div>
  );
}
