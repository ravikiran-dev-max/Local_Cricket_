import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import { SkeletonTable } from '../../components/SkeletonLoader';
import { COUNTRY_CODES } from '../../utils/phone';

export default function PlayerVerification() {
  const { user, fetchMe, setSession } = useAuth();
  const { showToast } = useToast();
  const [verification, setVerification] = useState(null);
  const [otpStatus, setOtpStatus] = useState({
    twilioConfigured: false,
    fast2smsConfigured: false,
    firebaseConfigured: false,
    devSandboxEnabled: false,
    realProviderConfigured: false,
    otpDispatchAvailable: false,
    activeProviderName: ''
  });
  const [loading, setLoading] = useState(true);
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneInput, setPhoneInput] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devOtpNotice, setDevOtpNotice] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [docForm, setDocForm] = useState({
    documentType: 'Local Club ID',
    documentLast4: '',
    city: '',
    notes: ''
  });
  const [docFile, setDocFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const loadVerification = async () => {
    setLoading(true);
    try {
      const [verRes, statusRes] = await Promise.all([
        api.get('/verifications/me'),
        api.get('/auth/otp-status').catch(() => ({ data: { twilioConfigured: false, otpDispatchAvailable: false } }))
      ]);
      setVerification(verRes.data.verification);
      if (verRes.data.otpState?.otpPending) {
        setOtpSent(true);
        setCooldown(verRes.data.otpState.cooldownRemainingSeconds || 0);
      }
      if (statusRes?.data) setOtpStatus(statusRes.data);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVerification();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = phoneInput.trim() ? { phone: phoneInput.trim(), countryCode } : { countryCode };
      const res = await api.post('/auth/send-otp', payload);
      setOtpSent(true);
      setCooldown(res.data.cooldownSeconds || 30);
      if (res.data.devOtp) {
        setDevOtpNotice(res.data.devOtp);
        showToast(`OTP generated: ${res.data.devOtp}`);
      } else {
        setDevOtpNotice('');
        showToast('SMS OTP dispatched to your registered mobile number.');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = { otp, countryCode };
      if (phoneInput.trim()) payload.phone = phoneInput.trim();
      const res = await api.post('/auth/verify-otp', payload);
      setSession(res.data);
      setDevOtpNotice('');
      showToast('Mobile number verified successfully!');
      await fetchMe();
      await loadVerification();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestAdminVerification = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('documentType', docForm.documentType);
      fd.append('documentLast4', docForm.documentLast4);
      fd.append('city', docForm.city);
      fd.append('notes', docForm.notes);
      if (docFile) fd.append('document', docFile);

      await api.post('/verifications/request', fd);
      showToast('Verification request submitted for administrator review.');
      await fetchMe();
      await loadVerification();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <SkeletonTable rows={4} />;

  const canSendOtp = Boolean(otpStatus.otpDispatchAvailable || otpStatus.twilioConfigured || otpStatus.fast2smsConfigured);

  return (
    <div>
      <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
        <div className="lc-card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div className="lc-stat-icon"><ShieldCheck size={22} /></div>
            <div>
              <h2>Player Verification Center</h2>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                Verify your mobile number via OTP to unlock invitations, team creation & official squads.
              </p>
            </div>
          </div>
          <StatusBadge status={user?.verificationStatus} />
        </div>
      </div>

      <div className="lc-grid-2">
        <div className="lc-card">
          <h3>1. Mobile OTP Verification</h3>
          {user?.phoneVerified ? (
            <div style={{ padding: '0.85rem', borderRadius: '8px', background: '#ecfdf5', color: '#065f46', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <CheckCircle2 size={18} />
              <span>
                Mobile number <strong>{user.phoneMasked}</strong> is verified (
                {user.phoneVerifiedAt ? new Date(user.phoneVerifiedAt).toLocaleDateString() : 'Verified'}).
              </span>
            </div>
          ) : !canSendOtp ? (
            <div style={{ padding: '0.95rem', borderRadius: '10px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.88rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                <AlertCircle size={18} /> SMS Provider Setup Required on Production Server
              </div>
              Live SMS OTP requires valid <strong>Twilio Verify / Programmable SMS</strong> (<code>TWILIO_ACCOUNT_SID</code>, <code>TWILIO_AUTH_TOKEN</code>, <code>TWILIO_VERIFY_SERVICE_SID</code> or <code>TWILIO_FROM_NUMBER</code>), <strong>Fast2SMS</strong> (<code>FAST2SMS_API_KEY</code>), or <code>ALLOW_DEV_OTP=true</code> in <code>backend/.env</code>.
            </div>
          ) : (
            <form onSubmit={otpSent ? handleVerifyOtp : handleSendOtp}>
              <div style={{ marginBottom: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                <span className="lc-badge lc-badge-green">
                  {otpStatus.realProviderConfigured
                    ? `Live SMS: ${otpStatus.activeProviderName}`
                    : 'Verification Sandbox Active'}
                </span>
                {otpSent && !devOtpNotice && (
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    OTP pending — enter code or tap Resend
                  </span>
                )}
              </div>
              {devOtpNotice && (
                <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', marginBottom: '0.85rem', fontSize: '0.86rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span>
                    Verification Sandbox Code:{' '}
                    <strong style={{ fontSize: '1.05rem', letterSpacing: '1.5px' }}>{devOtpNotice}</strong>
                  </span>
                  <button
                    type="button"
                    className="lc-btn lc-btn-secondary lc-btn-xs"
                    onClick={() => setOtp(devOtpNotice)}
                  >
                    Fill OTP
                  </button>
                </div>
              )}
              <div className="lc-field">
                <label className="lc-label">
                  Registered Mobile Number ({user?.phoneMasked}) — leave blank to use your account mobile
                </label>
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
                  <input
                    type="tel"
                    className="lc-input"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder={`Default: ${user?.phoneMasked || 'registered mobile'}`}
                  />
                </div>
              </div>
              {otpSent && (
                <div className="lc-field">
                  <label className="lc-label lc-required">Enter 6-Digit OTP Code</label>
                  <input
                    className="lc-input"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="Enter OTP code"
                    required
                  />
                </div>
              )}
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="submit" className="lc-btn lc-btn-primary" disabled={submitting}>
                  {submitting ? 'Processing...' : otpSent ? 'Verify Mobile OTP' : 'Send OTP to Mobile'}
                </button>
                {otpSent && (
                  <button
                    type="button"
                    className="lc-btn lc-btn-secondary"
                    disabled={cooldown > 0 || submitting}
                    onClick={handleSendOtp}
                  >
                    {cooldown > 0 ? `Resend (${cooldown}s)` : 'Resend OTP'}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>

        <div className="lc-card">
          <h3>2. Optional Administrator Identity Verification</h3>
          {!user?.phoneVerified ? (
            <p style={{ color: 'var(--text-muted)' }}>Complete mobile OTP verification first.</p>
          ) : user?.verificationStatus === 'Verified' ? (
            <div style={{ padding: '0.85rem', borderRadius: '8px', background: '#ecfdf5', color: '#065f46' }}>
              Your player identity has been verified by the platform operations team.
            </div>
          ) : (
            <form onSubmit={handleRequestAdminVerification}>
              <div className="lc-grid-2">
                <div className="lc-field">
                  <label className="lc-label">Document / Club Type</label>
                  <input className="lc-input" value={docForm.documentType} onChange={(e) => setDocForm({ ...docForm, documentType: e.target.value })} />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Last 4 Digits (Optional)</label>
                  <input className="lc-input" maxLength={4} value={docForm.documentLast4} onChange={(e) => setDocForm({ ...docForm, documentLast4: e.target.value })} />
                </div>
              </div>
              <div className="lc-field">
                <label className="lc-label">City / Association</label>
                <input className="lc-input" value={docForm.city} onChange={(e) => setDocForm({ ...docForm, city: e.target.value })} />
              </div>
              <div className="lc-field">
                <label className="lc-label">Additional Details</label>
                <textarea className="lc-textarea" rows={2} value={docForm.notes} onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })} />
              </div>
              <div className="lc-field">
                <label className="lc-label">Supporting Document Image (Optional)</label>
                <input type="file" accept="image/png,image/jpeg,image/webp" className="lc-input" onChange={(e) => setDocFile(e.target.files?.[0] || null)} />
              </div>
              <button type="submit" className="lc-btn lc-btn-primary" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit for Review'}
              </button>
            </form>
          )}
        </div>
      </div>

      {verification?.verificationHistory?.length > 0 && (
        <div className="lc-card" style={{ marginTop: '1.25rem' }}>
          <h3>Verification History</h3>
          {verification.verificationHistory.map((h, i) => (
            <div key={i} style={{ padding: '0.6rem 0', borderBottom: '1px solid var(--border-color)', fontSize: '0.86rem' }}>
              <strong>{h.action}</strong> ({h.previousStatus} → {h.newStatus}) · {h.reason} ·{' '}
              <span style={{ color: 'var(--text-muted)' }}>{new Date(h.timestamp).toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
