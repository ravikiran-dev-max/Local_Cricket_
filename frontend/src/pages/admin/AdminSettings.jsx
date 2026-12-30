import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export default function AdminSettings() {
  const { logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [settings, setSettings] = useState(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    api
      .get('/admin/settings')
      .then((res) => setSettings(res.data.settings))
      .catch((err) => showToast(err.message, 'error'));
  }, []);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      const res = await api.patch('/admin/settings', settings);
      setSettings(res.data.settings);
      showToast('Platform settings saved.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast('New passwords do not match.', 'error');
      return;
    }
    try {
      await api.post('/admin/change-password', { currentPassword, newPassword });
      showToast('Admin password changed and active sessions invalidated. Please sign in again.');
      await logout();
      navigate('/admin/login');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <h2>Platform Settings & Administrator Security</h2>
      <div className="lc-grid-2">
        <div className="lc-card">
          <h3>Platform Rules & Governance</h3>
          {settings && (
            <form onSubmit={handleSaveSettings}>
              <div className="lc-field">
                <label className="lc-label">Platform Name</label>
                <input className="lc-input" value={settings.platformName} onChange={(e) => setSettings({ ...settings, platformName: e.target.value })} />
              </div>
              <div className="lc-grid-2">
                <div className="lc-field">
                  <label className="lc-label">Default Playing XI Size</label>
                  <input type="number" min={2} max={11} className="lc-input" value={settings.defaultPlayingXISize} onChange={(e) => setSettings({ ...settings, defaultPlayingXISize: Number(e.target.value) })} />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Invitation Expiry (Hours)</label>
                  <input type="number" min={1} max={336} className="lc-input" value={settings.invitationExpiryHours} onChange={(e) => setSettings({ ...settings, invitationExpiryHours: Number(e.target.value) })} />
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <input type="checkbox" checked={settings.requireVerifiedPhoneForInvitations} onChange={(e) => setSettings({ ...settings, requireVerifiedPhoneForInvitations: e.target.checked })} />
                  Require Verified Phone for Match Invitations
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <input type="checkbox" checked={settings.allowPlayerSelfRegistration} onChange={(e) => setSettings({ ...settings, allowPlayerSelfRegistration: e.target.checked })} />
                  Allow Player Self-Registration
                </label>
              </div>
              <button type="submit" className="lc-btn lc-btn-primary">Save Settings</button>
            </form>
          )}
        </div>

        <div className="lc-card">
          <h3>Change Super-Admin Password</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
            Requires current password verification. Changing your administrator password immediately invalidates all active sessions.
          </p>
          <form onSubmit={handleChangePassword}>
            <div className="lc-field">
              <label className="lc-label lc-required">Current Password</label>
              <input type="password" className="lc-input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
            </div>
            <div className="lc-field">
              <label className="lc-label lc-required">New Password (min 8 chars)</label>
              <input type="password" minLength={8} className="lc-input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
            </div>
            <div className="lc-field">
              <label className="lc-label lc-required">Confirm New Password</label>
              <input type="password" minLength={8} className="lc-input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
            </div>
            <button type="submit" className="lc-btn lc-btn-danger">Rotate Password & Logout</button>
          </form>
        </div>
      </div>
    </div>
  );
}
