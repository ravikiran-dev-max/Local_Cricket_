import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Eye, EyeOff, Lock, Phone, Radio, ShieldCheck, Trophy } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { COUNTRY_CODES } from '../utils/phone';

export default function LoginPage() {
  const [countryCode, setCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [resetMode, setResetMode] = useState(false);
  const [resetStep, setResetStep] = useState(1);
  const [resetCountryCode, setResetCountryCode] = useState('+91');
  const [resetPhone, setResetPhone] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetDevOtp, setResetDevOtp] = useState('');

  const { setSession } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/auth/login', { phone, countryCode, password });
      setSession(res.data);
      showToast('Welcome back to LOCAL CRICKET!');
      const nextPath = location.state?.from?.pathname || '/';
      navigate(nextPath, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendResetOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/auth/forgot-password/send-otp', {
        phone: resetPhone,
        countryCode: resetCountryCode
      });
      if (res.data.devOtp) setResetDevOtp(res.data.devOtp);
      else setResetDevOtp('');
      setResetStep(2);
      showToast(res.data.devOtp ? `Reset OTP: ${res.data.devOtp}` : 'Password reset OTP sent via SMS!');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReset = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/auth/forgot-password/reset', {
        phone: resetPhone,
        countryCode: resetCountryCode,
        otp: resetOtp,
        newPassword
      });
      showToast(res.data.message);
      setPhone(resetPhone);
      setCountryCode(resetCountryCode);
      setPassword('');
      setResetMode(false);
      setResetStep(1);
      setResetOtp('');
      setNewPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="lc-auth-wrapper">
      <div className="lc-auth-showcase">
        <div>
          <span className="lc-badge lc-badge-green" style={{ marginBottom: '1rem' }}>
            LOCAL CRICKET ARENA
          </span>
          <h1 style={{ fontSize: '1.85rem', color: '#fff', lineHeight: 1.2, marginBottom: '0.75rem' }}>
            Your Matchday, Squads & Auctions in One Place.
          </h1>
          <p style={{ color: '#cbd5e1', fontSize: '0.92rem', marginBottom: '1.75rem' }}>
            Sign in with your registered mobile number to manage squads, accept match invitations, follow live scorecards, or bid in virtual coin auctions.
          </p>

          <div className="lc-auth-feature">
            <span className="lc-auth-feature-dot"><Radio size={15} /></span>
            <span>Real-time ball-by-ball scorecards and tournament standings</span>
          </div>
          <div className="lc-auth-feature">
            <span className="lc-auth-feature-dot"><ShieldCheck size={15} /></span>
            <span>Verified player rosters, captain invitations & Playing XI locks</span>
          </div>
          <div className="lc-auth-feature">
            <span className="lc-auth-feature-dot"><Trophy size={15} /></span>
            <span>Customizable Tennis & Leather ball virtual coin player auctions</span>
          </div>
        </div>

        <div style={{ fontSize: '0.78rem', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '1.5rem' }}>
          <CheckCircle2 size={14} color="#34d399" />
          Protected with encrypted sessions & verified player controls
        </div>
      </div>

      <div className="lc-auth-form-pane">
        <h2 style={{ fontSize: '1.55rem', marginBottom: '0.25rem' }}>
          {resetMode ? 'Reset Password via OTP' : 'Sign In'}
        </h2>
        <p style={{ color: 'var(--text-secondary)', marginTop: 0, marginBottom: '1.5rem', fontSize: '0.9rem' }}>
          {resetMode
            ? 'Verify your registered mobile number with an OTP to set a new password.'
            : 'Enter your registered mobile number and password to continue.'}
        </p>

        {error && (
          <div
            style={{
              background: '#fee2e2',
              color: '#991b1b',
              padding: '0.75rem 0.9rem',
              borderRadius: '8px',
              marginBottom: '1.1rem',
              fontSize: '0.86rem',
              border: '1px solid #fecaca'
            }}
          >
            {error}
          </div>
        )}

        {!resetMode ? (
          <form onSubmit={handleSubmit}>
            <div className="lc-field">
              <label className="lc-label lc-required">Mobile Number</label>
              <div className="lc-phone-row">
                <select
                  className="lc-select lc-country-select"
                  aria-label="Country code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>{c.label}</option>
                  ))}
                </select>
                <div className="lc-input-group">
                  <Phone size={16} className="lc-input-icon" />
                  <input
                    type="tel"
                    className="lc-input lc-input-with-icon"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile or +91..."
                    required
                  />
                </div>
              </div>
            </div>

            <div className="lc-field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="lc-label lc-required">Password</label>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setResetPhone(phone);
                    setResetCountryCode(countryCode);
                    setResetMode(true);
                    setResetStep(1);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent-primary)',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0
                  }}
                >
                  Forgot Password?
                </button>
              </div>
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
              style={{ width: '100%', padding: '0.72rem 1rem', marginTop: '0.35rem' }}
              disabled={submitting}
            >
              {submitting ? 'Signing In...' : 'Sign In to LOCAL CRICKET'}
              {!submitting && <ArrowRight size={16} />}
            </button>
          </form>
        ) : resetStep === 1 ? (
          <form onSubmit={handleSendResetOtp}>
            <div className="lc-field">
              <label className="lc-label lc-required">Registered Mobile Number</label>
              <div className="lc-phone-row">
                <select
                  className="lc-select lc-country-select"
                  aria-label="Reset country code"
                  value={resetCountryCode}
                  onChange={(e) => setResetCountryCode(e.target.value)}
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>{c.label}</option>
                  ))}
                </select>
                <div className="lc-input-group">
                  <Phone size={16} className="lc-input-icon" />
                  <input
                    type="tel"
                    className="lc-input lc-input-with-icon"
                    value={resetPhone}
                    onChange={(e) => setResetPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    required
                  />
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button type="submit" className="lc-btn lc-btn-primary" style={{ flex: 1 }} disabled={submitting}>
                {submitting ? 'Sending OTP...' : 'Send Reset OTP'}
              </button>
              <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setResetMode(false)}>
                Back to Sign In
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleConfirmReset}>
            {resetDevOtp && (
              <div style={{ background: '#fef3c7', border: '1px solid #f59e0b', padding: '0.65rem', borderRadius: 8, marginBottom: '0.85rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span>Sandbox Reset OTP Code: <strong>{resetDevOtp}</strong></span>
                <button
                  type="button"
                  className="lc-btn lc-btn-secondary lc-btn-xs"
                  onClick={() => setResetOtp(resetDevOtp)}
                >
                  Fill Reset OTP
                </button>
              </div>
            )}
            <div className="lc-field">
              <label className="lc-label lc-required">Verification OTP</label>
              <input
                className="lc-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={resetOtp}
                onChange={(e) => setResetOtp(e.target.value)}
                placeholder="Enter 6-digit OTP"
                required
              />
            </div>
            <div className="lc-field">
              <label className="lc-label lc-required">New Password (min 8 chars)</label>
              <input
                type="password"
                minLength={8}
                className="lc-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new strong password"
                required
              />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button type="submit" className="lc-btn lc-btn-primary" style={{ flex: 1 }} disabled={submitting}>
                {submitting ? 'Resetting...' : 'Reset Password'}
              </button>
              <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setResetMode(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <div
          style={{
            marginTop: '1.5rem',
            paddingTop: '1.15rem',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
            fontSize: '0.88rem'
          }}
        >
          <span style={{ color: 'var(--text-secondary)' }}>New to LOCAL CRICKET?</span>
          <Link to="/register" className="lc-btn lc-btn-secondary lc-btn-sm">
            Create Player Account
          </Link>
        </div>
      </div>
    </div>
  );
}
