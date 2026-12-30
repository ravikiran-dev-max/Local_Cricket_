import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Lock, MapPin, Phone, ShieldCheck, User } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { COUNTRY_CODES } from '../utils/phone';

const ROLE_OPTIONS = [
  { value: 'PLAYER', label: 'Cricket Player' },
  { value: 'CAPTAIN', label: 'Team Captain' },
  { value: 'VC_CAPTAIN', label: 'Vice-Captain (VC)' },
  { value: 'UMPIRE', label: 'Match Umpire' },
  { value: 'TEAM_OWNER', label: 'Team Owner (Auctions)' },
  { value: 'SPECTATOR', label: 'Spectator' }
];

export default function RegisterPage() {
  const [step, setStep] = useState(1);
  const [otpProviderStatus, setOtpProviderStatus] = useState({
    twilioConfigured: false,
    fast2smsConfigured: false,
    devSandboxEnabled: false,
    otpDispatchAvailable: false,
    activeProviderName: ''
  });
  const [devOtpNotice, setDevOtpNotice] = useState('');
  const [form, setForm] = useState({
    fullName: '',
    countryCode: '+91',
    phone: '',
    email: '',
    password: '',
    location: '',
    playingRole: 'All-Rounder',
    battingStyle: 'Right-Handed',
    bowlingStyle: 'Right-Arm Medium',
    roles: ['PLAYER']
  });
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const { setSession } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    api
      .get('/auth/otp-status')
      .then((res) => setOtpProviderStatus(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const toggleRole = (roleValue) => {
    setForm((prev) => {
      const exists = prev.roles.includes(roleValue);
      const next = exists ? prev.roles.filter((r) => r !== roleValue) : [...prev.roles, roleValue];
      return { ...prev, roles: next.length ? next : ['PLAYER'] };
    });
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/auth/register', { ...form, sendOtp: true });
      setSession(res.data);

      const dispatch = res.data.otpDispatch;
      if (dispatch?.sent) {
        setCooldown(dispatch.cooldownSeconds || 30);
        if (dispatch.devOtp) {
          setDevOtpNotice(dispatch.devOtp);
          showToast(`Account created! Enter OTP ${dispatch.devOtp} to verify your mobile.`);
        } else {
          setDevOtpNotice('');
          showToast('Account created! Enter the SMS OTP sent to your mobile.');
        }
        setStep(2);
        return;
      }

      if (dispatch?.error) {
        setError(dispatch.error);
        showToast('Account created! Review the SMS notice below or verify in a moment.', 'error');
        setStep(2);
        return;
      }

      if (otpProviderStatus.otpDispatchAvailable || otpProviderStatus.twilioConfigured || otpProviderStatus.fast2smsConfigured) {
        try {
          const otpRes = await api.post('/auth/send-otp', {
            phone: form.phone,
            countryCode: form.countryCode
          });
          setCooldown(otpRes.data.cooldownSeconds || 30);
          if (otpRes.data.devOtp) {
            setDevOtpNotice(otpRes.data.devOtp);
            showToast(`Account created! Enter OTP ${otpRes.data.devOtp} to verify your mobile.`);
          } else {
            showToast('Account created! Enter the SMS OTP sent to your mobile.');
          }
          setStep(2);
          return;
        } catch (otpErr) {
          setError(otpErr.message);
          setStep(2);
          return;
        }
      }

      if (dispatch?.message) {
        setError(dispatch.message);
      }
      showToast('Account created! Use Resend OTP or verify your mobile number below.');
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/auth/resend-otp', {
        phone: form.phone,
        countryCode: form.countryCode
      });
      setCooldown(res.data.cooldownSeconds || 30);
      if (res.data.devOtp) setDevOtpNotice(res.data.devOtp);
      else setDevOtpNotice('');
      showToast(res.data.devOtp ? `Verification OTP: ${res.data.devOtp}` : 'Verification OTP resent via SMS.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/auth/verify-otp', {
        phone: form.phone,
        countryCode: form.countryCode,
        otp
      });
      setSession(res.data);
      showToast('Mobile number verified! Welcome to LOCAL CRICKET.');
      navigate('/profile');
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
            PLAYER & CLUB ONBOARDING
          </span>
          <h1 style={{ fontSize: '1.85rem', color: '#fff', lineHeight: 1.2, marginBottom: '0.75rem' }}>
            Build Your Verified Cricket Career.
          </h1>
          <p style={{ color: '#cbd5e1', fontSize: '0.92rem', marginBottom: '1.75rem' }}>
            Create one profile to play in local leagues, lead squads as captain, organize tournaments, or bid for players in virtual coin auctions.
          </p>

          <div className="lc-auth-feature">
            <span className="lc-auth-feature-dot"><ShieldCheck size={15} /></span>
            <span>Real-world verified mobile number protects match squads</span>
          </div>
          <div className="lc-auth-feature">
            <span className="lc-auth-feature-dot"><CheckCircle2 size={15} /></span>
            <span>Automatic career batting, bowling & fielding statistics</span>
          </div>
        </div>

        <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
          Already registered?{' '}
          <Link to="/login" style={{ color: '#34d399', fontWeight: 600 }}>
            Sign In here →
          </Link>
        </div>
      </div>

      <div className="lc-auth-form-pane">
        <h2 style={{ fontSize: '1.5rem', marginBottom: '0.25rem' }}>
          {step === 1 ? 'Create Account' : 'Verify Mobile Number'}
        </h2>
        <p style={{ color: 'var(--text-secondary)', marginTop: 0, marginBottom: '1.25rem', fontSize: '0.88rem' }}>
          {step === 1
            ? 'Fill in your cricket details below. Fields with * are required.'
            : `Enter the SMS verification code dispatched to ${form.phone}.`}
        </p>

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

        {step === 1 ? (
          <form onSubmit={handleRegister}>
            <div className="lc-grid-2">
              <div className="lc-field">
                <label className="lc-label lc-required">Full Name</label>
                <div className="lc-input-group">
                  <User size={15} className="lc-input-icon" />
                  <input
                    className="lc-input lc-input-with-icon"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Your full name"
                    required
                  />
                </div>
              </div>
              <div className="lc-field">
                <label className="lc-label lc-required">Mobile Number</label>
                <div className="lc-phone-row">
                  <select
                    className="lc-select lc-country-select"
                    aria-label="Country code"
                    value={form.countryCode}
                    onChange={(e) => setForm({ ...form, countryCode: e.target.value })}
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>{c.label}</option>
                    ))}
                  </select>
                  <div className="lc-input-group">
                    <Phone size={15} className="lc-input-icon" />
                    <input
                      type="tel"
                      className="lc-input lc-input-with-icon"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="10-digit mobile number"
                      required
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="lc-grid-2">
              <div className="lc-field">
                <label className="lc-label lc-required">Password (min 8 chars)</label>
                <div className="lc-input-group">
                  <Lock size={15} className="lc-input-icon" />
                  <input
                    type="password"
                    className="lc-input lc-input-with-icon"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    minLength={8}
                    placeholder="Minimum 8 characters"
                    required
                  />
                </div>
              </div>
              <div className="lc-field">
                <label className="lc-label">City / Ground Location</label>
                <div className="lc-input-group">
                  <MapPin size={15} className="lc-input-icon" />
                  <input
                    className="lc-input lc-input-with-icon"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="e.g. Hyderabad"
                  />
                </div>
              </div>
            </div>

            <div className="lc-grid-3">
              <div className="lc-field">
                <label className="lc-label">Playing Role</label>
                <select
                  className="lc-select"
                  value={form.playingRole}
                  onChange={(e) => setForm({ ...form, playingRole: e.target.value })}
                >
                  <option>Batsman</option>
                  <option>Bowler</option>
                  <option>All-Rounder</option>
                  <option>Wicket-Keeper</option>
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Batting Style</label>
                <select
                  className="lc-select"
                  value={form.battingStyle}
                  onChange={(e) => setForm({ ...form, battingStyle: e.target.value })}
                >
                  <option>Right-Handed</option>
                  <option>Left-Handed</option>
                  <option>Not Specified</option>
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Bowling Style</label>
                <select
                  className="lc-select"
                  value={form.bowlingStyle}
                  onChange={(e) => setForm({ ...form, bowlingStyle: e.target.value })}
                >
                  <option>Right-Arm Fast</option>
                  <option>Right-Arm Medium</option>
                  <option>Right-Arm Spin</option>
                  <option>Left-Arm Fast</option>
                  <option>Left-Arm Medium</option>
                  <option>Left-Arm Spin</option>
                  <option>None</option>
                  <option>Not Specified</option>
                </select>
              </div>
            </div>

            <div className="lc-field">
              <label className="lc-label">Participant Roles</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {ROLE_OPTIONS.map((opt) => {
                  const selected = form.roles.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      className={`lc-btn lc-btn-sm ${selected ? 'lc-btn-primary' : 'lc-btn-secondary'}`}
                      onClick={() => toggleRole(opt.value)}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              className="lc-btn lc-btn-primary"
              style={{ width: '100%', padding: '0.72rem 1rem' }}
              disabled={submitting}
            >
              {submitting ? 'Creating Account & Dispatching OTP...' : 'Create Account & Send OTP'}
              {!submitting && <ArrowRight size={16} />}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.4rem' }}>
              <span className="lc-badge lc-badge-green">
                {otpProviderStatus.realProviderConfigured
                  ? `SMS Gateway: ${otpProviderStatus.activeProviderName}`
                  : otpProviderStatus.devSandboxEnabled
                  ? 'Instant Verification Sandbox'
                  : 'OTP Verification'}
              </span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {form.countryCode} {form.phone}
              </span>
            </div>
            {devOtpNotice && (
              <div
                style={{
                  padding: '0.8rem',
                  borderRadius: '8px',
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  color: '#1e3a8a',
                  marginBottom: '0.9rem',
                  fontSize: '0.86rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.6rem',
                  flexWrap: 'wrap'
                }}
              >
                <span>
                  Verification Sandbox Code:{' '}
                  <strong style={{ fontSize: '1.05rem', letterSpacing: '1.5px' }}>{devOtpNotice}</strong>
                </span>
                <button
                  type="button"
                  className="lc-btn lc-btn-secondary lc-btn-xs"
                  onClick={() => setOtp(devOtpNotice)}
                >
                  Fill Code
                </button>
              </div>
            )}
            <div className="lc-field">
              <label className="lc-label lc-required">Mobile Verification OTP Code</label>
              <input
                className="lc-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="Enter 6-digit verification code"
                required
              />
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button type="submit" className="lc-btn lc-btn-primary" disabled={submitting}>
                {submitting ? 'Verifying...' : 'Verify Mobile OTP'}
              </button>
              <button
                type="button"
                className="lc-btn lc-btn-secondary"
                onClick={handleResendOtp}
                disabled={submitting || cooldown > 0}
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
              </button>
              <button
                type="button"
                className="lc-btn lc-btn-secondary"
                onClick={() => navigate('/player/verification')}
              >
                Verify Later
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
