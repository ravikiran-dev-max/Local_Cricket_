import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, ImagePlus, KeyRound, ShieldCheck, Trash2, Trophy } from 'lucide-react';
import api, { resolveAssetUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import StatusBadge from '../components/StatusBadge';
import { SkeletonTable } from '../components/SkeletonLoader';

export default function PlayerProfilePage() {
  const { user, organizerRequest, fetchMe, logout, hasRole } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [orgForm, setOrgForm] = useState({ reason: '', experience: '', city: '' });
  const [submittingOrg, setSubmittingOrg] = useState(false);

  const [caption, setCaption] = useState('');
  const [claimed, setClaimed] = useState({
    matches: '',
    innings: '',
    runs: '',
    highScore: '',
    thirties: '',
    fifties: '',
    hundreds: '',
    wickets: '',
    catches: ''
  });
  const [screenshotFile, setScreenshotFile] = useState(null);

  const loadProfile = async () => {
    try {
      const res = await api.get('/players/me');
      setProfile(res.data.player);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch('/players/me', {
        fullName: profile.fullName,
        age: profile.age,
        location: profile.location,
        playingRole: profile.playingRole,
        battingStyle: profile.battingStyle,
        bowlingStyle: profile.bowlingStyle
      });
      await fetchMe();
      showToast('Player profile updated!');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadStats = async (e) => {
    e.preventDefault();
    if (!screenshotFile) return;
    setUploading(true);
    const fd = new FormData();
    fd.append('screenshot', screenshotFile);
    fd.append('caption', caption);
    if (claimed.matches !== '') fd.append('matches', claimed.matches);
    if (claimed.innings !== '') fd.append('innings', claimed.innings);
    if (claimed.runs !== '') fd.append('runs', claimed.runs);
    if (claimed.highScore !== '') fd.append('highScore', claimed.highScore);
    if (claimed.thirties !== '') fd.append('thirties', claimed.thirties);
    if (claimed.fifties !== '') fd.append('fifties', claimed.fifties);
    if (claimed.hundreds !== '') fd.append('hundreds', claimed.hundreds);
    if (claimed.wickets !== '') fd.append('wickets', claimed.wickets);
    if (claimed.catches !== '') fd.append('catches', claimed.catches);

    try {
      const res = await api.post('/players/me/stats-screenshot', fd);
      showToast(res.data.message);
      setCaption('');
      setClaimed({
        matches: '',
        innings: '',
        runs: '',
        highScore: '',
        thirties: '',
        fifties: '',
        hundreds: '',
        wickets: '',
        catches: ''
      });
      setScreenshotFile(null);
      loadProfile();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      showToast('New password and confirmation do not match.', 'error');
      return;
    }
    setChangingPwd(true);
    try {
      const res = await api.post('/auth/change-password', {
        currentPassword: pwdForm.currentPassword,
        newPassword: pwdForm.newPassword
      });
      showToast(res.data.message);
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      await logout();
      navigate('/login');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setChangingPwd(false);
    }
  };

  const handleRequestOrganizer = async (e) => {
    e.preventDefault();
    setSubmittingOrg(true);
    try {
      const res = await api.post('/auth/organizer-request', orgForm);
      showToast(res.data.message);
      setOrgForm({ reason: '', experience: '', city: '' });
      await fetchMe();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmittingOrg(false);
    }
  };

  const handleDeleteShot = async (screenshotId) => {
    try {
      const res = await api.delete(`/players/me/stats-screenshot/${screenshotId}`);
      showToast(res.data.message);
      loadProfile();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  if (loading) return <SkeletonTable rows={5} />;
  if (!profile) return <div className="lc-card">Player profile unavailable.</div>;

  const statsImageStatus = profile.statsImageStatus || 'Not Submitted';
  const s = profile.stats || {};
  const dismissals = Math.max(0, (s.innings || 0) - (s.notOuts || 0));
  const batAvg = dismissals > 0 ? (s.runs / dismissals).toFixed(2) : (s.runs || 0).toFixed(2);
  const strikeRate = s.ballsFaced > 0 ? ((s.runs / s.ballsFaced) * 100).toFixed(1) : '0.0';
  const bowlOvers = `${Math.floor((s.ballsBowled || 0) / 6)}.${(s.ballsBowled || 0) % 6}`;
  const economy = s.ballsBowled > 0 ? (s.runsConceded / (s.ballsBowled / 6)).toFixed(2) : '0.00';

  return (
    <div>
      <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
        <div className="lc-card-header">
          <div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {profile.playerCode} · {profile.phoneMasked}
            </span>
            <h2>{profile.fullName}</h2>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              {profile.playingRole} · {profile.battingStyle} · {profile.bowlingStyle}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Account:</span>
            <StatusBadge status={profile.verificationStatus} />
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Stats Image:</span>
            <StatusBadge status={statsImageStatus} />
            <Link to="/player/verification" className="lc-btn lc-btn-primary lc-btn-sm">
              Verification Center
            </Link>
          </div>
        </div>

        <div className="lc-grid-cards" style={{ marginTop: '0.75rem' }}>
          <div className="lc-stat-card"><div><div className="lc-stat-label">Matches / Inns</div><div className="lc-stat-value">{s.matches || 0} / {s.innings || 0}</div></div></div>
          <div className="lc-stat-card"><div><div className="lc-stat-label">Runs (Avg / SR)</div><div className="lc-stat-value">{s.runs || 0}</div><div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Avg {batAvg} · SR {strikeRate}</div></div></div>
          <div className="lc-stat-card">
            <div>
              <div className="lc-stat-label">High Score & 30s / 50s / 100s</div>
              <div className="lc-stat-value">{s.highScore || 0}</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                30s: {s.thirties || 0} · 50s: {s.fifties || 0} · 100s: {s.hundreds || 0} · 150s: {s.oneFifties || 0}
              </div>
            </div>
          </div>
          <div className="lc-stat-card"><div><div className="lc-stat-label">Wickets (Overs / Econ)</div><div className="lc-stat-value">{s.wickets || 0}</div><div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{bowlOvers} ov · Econ {economy}</div></div></div>
        </div>

        <div style={{ marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border-color)', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <strong style={{ fontSize: '0.84rem' }}>Teams Played:</strong>
          {(profile.teams || []).length > 0 ? (
            profile.teams.map((t) => (
              <Link key={t._id} to={`/teams/${t._id}`} className="lc-badge lc-badge-green" style={{ textDecoration: 'none' }}>
                {t.name} ({t.shortName})
              </Link>
            ))
          ) : (
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>No teams added yet</span>
          )}
        </div>
      </div>

      <div className="lc-grid-2" style={{ marginBottom: '1.25rem' }}>
        <div className="lc-card">
          <div className="lc-card-header" style={{ marginBottom: '0.65rem' }}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Trophy size={18} /> Award Tags & Honours
            </h3>
          </div>
          <div className="lc-grid-3" style={{ gap: '0.5rem' }}>
            <div style={{ padding: '0.55rem', background: '#f8fafc', borderRadius: 8, border: '1px solid var(--border-color)' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Player of Match</div>
              <strong style={{ fontSize: '1.1rem' }}>{profile.awards?.playerOfTheMatch || 0}</strong>
            </div>
            <div style={{ padding: '0.55rem', background: '#f8fafc', borderRadius: 8, border: '1px solid var(--border-color)' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>MVP</div>
              <strong style={{ fontSize: '1.1rem' }}>{profile.awards?.mvp || 0}</strong>
            </div>
            <div style={{ padding: '0.55rem', background: '#f8fafc', borderRadius: 8, border: '1px solid var(--border-color)' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Best Player</div>
              <strong style={{ fontSize: '1.1rem' }}>{profile.awards?.bestPlayer || 0}</strong>
            </div>
            <div style={{ padding: '0.55rem', background: '#f8fafc', borderRadius: 8, border: '1px solid var(--border-color)' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Best Bowler</div>
              <strong style={{ fontSize: '1.1rem' }}>{profile.awards?.bestBowler || 0}</strong>
            </div>
            <div style={{ padding: '0.55rem', background: '#f8fafc', borderRadius: 8, border: '1px solid var(--border-color)' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Best Batsman</div>
              <strong style={{ fontSize: '1.1rem' }}>{profile.awards?.bestBatsman || 0}</strong>
            </div>
            <div style={{ padding: '0.55rem', background: '#f8fafc', borderRadius: 8, border: '1px solid var(--border-color)' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Tournament MVP</div>
              <strong style={{ fontSize: '1.1rem' }}>{profile.awards?.playerOfTheTournament || 0}</strong>
            </div>
          </div>
          {(profile.awardRecords || []).length > 0 && (
            <div style={{ marginTop: '0.75rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              {profile.awardRecords.slice(-4).reverse().map((r, idx) => (
                <div key={idx} style={{ padding: '0.2rem 0' }}>
                  • <strong>{r.tag}</strong> — {r.title || r.scope}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lc-card">
          <div className="lc-card-header" style={{ marginBottom: '0.65rem' }}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Award size={18} /> Career Milestone Appreciations
            </h3>
          </div>
          {(profile.appreciations || []).length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {profile.appreciations.map((ap, i) => (
                <div
                  key={ap.code || i}
                  style={{
                    padding: '0.5rem 0.7rem',
                    borderRadius: 8,
                    background: '#fefce8',
                    border: '1px solid #fde047',
                    fontSize: '0.82rem'
                  }}
                >
                  <strong>🏅 {ap.title}</strong>
                  <div style={{ fontSize: '0.74rem', color: '#713f12' }}>{ap.description}</div>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Reach milestones like 250 / 500 / 1,000 Runs, 25 / 50 / 100 Wickets, 5x 30s, 5x 50s, Century Maker, or 3+ Awards to unlock permanent appreciations!
            </p>
          )}
        </div>
      </div>

      <div className="lc-grid-2">
        <div className="lc-card">
          <h3>Edit Player Profile</h3>
          <form onSubmit={handleSave}>
            <div className="lc-field">
              <label className="lc-label">Full Name</label>
              <input className="lc-input" value={profile.fullName || ''} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} required />
            </div>
            <div className="lc-grid-2">
              <div className="lc-field">
                <label className="lc-label">Age</label>
                <input type="number" min={10} max={80} className="lc-input" value={profile.age || ''} onChange={(e) => setProfile({ ...profile, age: Number(e.target.value) })} />
              </div>
              <div className="lc-field">
                <label className="lc-label">Location</label>
                <input className="lc-input" value={profile.location || ''} onChange={(e) => setProfile({ ...profile, location: e.target.value })} />
              </div>
            </div>
            <div className="lc-grid-3">
              <div className="lc-field">
                <label className="lc-label">Playing Role</label>
                <select className="lc-select" value={profile.playingRole} onChange={(e) => setProfile({ ...profile, playingRole: e.target.value })}>
                  <option>Batsman</option>
                  <option>Bowler</option>
                  <option>All-Rounder</option>
                  <option>Wicket-Keeper</option>
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Batting Style</label>
                <select className="lc-select" value={profile.battingStyle} onChange={(e) => setProfile({ ...profile, battingStyle: e.target.value })}>
                  <option>Right-Handed</option>
                  <option>Left-Handed</option>
                  <option>Not Specified</option>
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Bowling Style</label>
                <select className="lc-select" value={profile.bowlingStyle} onChange={(e) => setProfile({ ...profile, bowlingStyle: e.target.value })}>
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
            <button type="submit" className="lc-btn lc-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </div>

        <div className="lc-card">
          <div className="lc-card-header" style={{ marginBottom: '0.5rem' }}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <ImagePlus size={18} /> Upload Stats by Image
            </h3>
            <StatusBadge status={statsImageStatus} />
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginTop: 0 }}>
            Upload a scorecard or career stats screenshot. Approved stats are added to your verified profile.
          </p>

          <form onSubmit={handleUploadStats} style={{ marginBottom: '1.1rem' }}>
            <div className="lc-field">
              <label className="lc-label lc-required">Stats Screenshot Image (PNG/JPG/WEBP)</label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="lc-input"
                onChange={(e) => setScreenshotFile(e.target.files?.[0] || null)}
                required
              />
            </div>
            <div className="lc-field">
              <label className="lc-label">Caption / Tournament Name</label>
              <input
                className="lc-input"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="e.g. Weekend Cup Batting Summary"
              />
            </div>

            <div className="lc-grid-3">
              <div className="lc-field">
                <label className="lc-label">Matches</label>
                <input type="number" min={0} className="lc-input" value={claimed.matches} onChange={(e) => setClaimed({ ...claimed, matches: e.target.value })} placeholder="0" />
              </div>
              <div className="lc-field">
                <label className="lc-label">Runs</label>
                <input type="number" min={0} className="lc-input" value={claimed.runs} onChange={(e) => setClaimed({ ...claimed, runs: e.target.value })} placeholder="0" />
              </div>
              <div className="lc-field">
                <label className="lc-label">High Score</label>
                <input type="number" min={0} className="lc-input" value={claimed.highScore} onChange={(e) => setClaimed({ ...claimed, highScore: e.target.value })} placeholder="0" />
              </div>
              <div className="lc-field">
                <label className="lc-label">Wickets</label>
                <input type="number" min={0} className="lc-input" value={claimed.wickets} onChange={(e) => setClaimed({ ...claimed, wickets: e.target.value })} placeholder="0" />
              </div>
              <div className="lc-field">
                <label className="lc-label">Innings</label>
                <input type="number" min={0} className="lc-input" value={claimed.innings} onChange={(e) => setClaimed({ ...claimed, innings: e.target.value })} placeholder="0" />
              </div>
              <div className="lc-field">
                <label className="lc-label">Thirties (30-49)</label>
                <input type="number" min={0} className="lc-input" value={claimed.thirties} onChange={(e) => setClaimed({ ...claimed, thirties: e.target.value })} placeholder="0" />
              </div>
              <div className="lc-field">
                <label className="lc-label">Half-Centuries (50s)</label>
                <input type="number" min={0} className="lc-input" value={claimed.fifties} onChange={(e) => setClaimed({ ...claimed, fifties: e.target.value })} placeholder="0" />
              </div>
              <div className="lc-field">
                <label className="lc-label">Centuries (100s)</label>
                <input type="number" min={0} className="lc-input" value={claimed.hundreds} onChange={(e) => setClaimed({ ...claimed, hundreds: e.target.value })} placeholder="0" />
              </div>
              <div className="lc-field">
                <label className="lc-label">Catches</label>
                <input type="number" min={0} className="lc-input" value={claimed.catches} onChange={(e) => setClaimed({ ...claimed, catches: e.target.value })} placeholder="0" />
              </div>
            </div>

            <button type="submit" className="lc-btn lc-btn-primary" disabled={uploading}>
              {uploading ? 'Uploading...' : 'Submit Stats Image'}
            </button>
          </form>

          {(profile.statsScreenshots || []).length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: '0.75rem' }}>
              {profile.statsScreenshots.map((s, idx) => (
                <div key={s._id || idx} style={{ border: '1px solid var(--border-color)', borderRadius: '10px', padding: '0.6rem', background: '#f8fafc' }}>
                  <a href={resolveAssetUrl(s.url)} target="_blank" rel="noreferrer">
                    <img src={resolveAssetUrl(s.url)} alt={s.caption || 'Stats'} style={{ width: '100%', height: 105, objectFit: 'cover', borderRadius: '6px' }} />
                  </a>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.45rem', gap: '0.3rem' }}>
                    <StatusBadge status={s.status || 'Pending Review'} />
                    {s.status !== 'Approved' && s._id && (
                      <button
                        type="button"
                        className="lc-btn lc-btn-danger lc-btn-sm"
                        style={{ padding: '0.2rem 0.45rem' }}
                        onClick={() => handleDeleteShot(s._id)}
                        aria-label="Delete screenshot"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 600, marginTop: '0.3rem' }}>
                    {s.caption || s.originalName}
                  </div>
                  {s.claimedStats && (s.claimedStats.matches > 0 || s.claimedStats.runs > 0 || s.claimedStats.wickets > 0) && (
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      M: {s.claimedStats.matches} · R: {s.claimedStats.runs} · W: {s.claimedStats.wickets}
                    </div>
                  )}
                  {s.reviewNote && (
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                      Note: {s.reviewNote}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="lc-grid-2" style={{ marginTop: '1.25rem' }}>
        <div className="lc-card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <KeyRound size={18} /> Change Password
          </h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 0 }}>
            Updating your password invalidates active sessions on all devices.
          </p>
          <form onSubmit={handleChangePassword}>
            <div className="lc-field">
              <label className="lc-label lc-required">Current Password</label>
              <input
                type="password"
                className="lc-input"
                value={pwdForm.currentPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                required
              />
            </div>
            <div className="lc-grid-2">
              <div className="lc-field">
                <label className="lc-label lc-required">New Password (min 8 chars)</label>
                <input
                  type="password"
                  minLength={8}
                  className="lc-input"
                  value={pwdForm.newPassword}
                  onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                  required
                />
              </div>
              <div className="lc-field">
                <label className="lc-label lc-required">Confirm New Password</label>
                <input
                  type="password"
                  minLength={8}
                  className="lc-input"
                  value={pwdForm.confirmPassword}
                  onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
                  required
                />
              </div>
            </div>
            <button type="submit" className="lc-btn lc-btn-primary" disabled={changingPwd}>
              {changingPwd ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>

        <div className="lc-card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <ShieldCheck size={18} /> Become a Tournament & Auction Organizer
          </h3>
          {hasRole('ORGANIZER') || hasRole('SUPER_ADMIN') ? (
            <div style={{ padding: '0.85rem', borderRadius: 8, background: '#ecfdf5', border: '1px solid #a7f3d0', fontSize: '0.88rem' }}>
              <strong>Organizer Privileges Active!</strong> You can start tournaments, schedule fixtures, manage teams, and conduct virtual auctions.
            </div>
          ) : organizerRequest?.status === 'Pending' ? (
            <div style={{ padding: '0.85rem', borderRadius: 8, background: '#fef3c7', border: '1px solid #fde68a', fontSize: '0.88rem' }}>
              <strong>Request Pending Super Admin Approval</strong>
              <div style={{ marginTop: '0.3rem', color: 'var(--text-secondary)' }}>
                Reason: {organizerRequest.reason}
              </div>
            </div>
          ) : (
            <form onSubmit={handleRequestOrganizer}>
              {organizerRequest?.status === 'Rejected' && (
                <div style={{ marginBottom: '0.75rem', padding: '0.65rem', borderRadius: 8, background: '#fee2e2', fontSize: '0.83rem' }}>
                  Previous request declined: {organizerRequest.reviewNote}
                </div>
              )}
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 0 }}>
                Submit an application to Super Admin to unlock Organizer controls for tournaments & auctions.
              </p>
              <div className="lc-field">
                <label className="lc-label lc-required">Why do you want Organizer access?</label>
                <textarea
                  className="lc-textarea"
                  rows={2}
                  value={orgForm.reason}
                  onChange={(e) => setOrgForm({ ...orgForm, reason: e.target.value })}
                  placeholder="Describe the leagues, weekend matches, or auctions you organize..."
                  required
                />
              </div>
              <div className="lc-grid-2">
                <div className="lc-field">
                  <label className="lc-label">Experience / Club Name</label>
                  <input
                    className="lc-input"
                    value={orgForm.experience}
                    onChange={(e) => setOrgForm({ ...orgForm, experience: e.target.value })}
                    placeholder="e.g. Hyderabad Premier League"
                  />
                </div>
                <div className="lc-field">
                  <label className="lc-label">City</label>
                  <input
                    className="lc-input"
                    value={orgForm.city}
                    onChange={(e) => setOrgForm({ ...orgForm, city: e.target.value })}
                    placeholder="City / Ground"
                  />
                </div>
              </div>
              <button type="submit" className="lc-btn lc-btn-primary" disabled={submittingOrg}>
                {submittingOrg ? 'Submitting Request...' : 'Request Organizer Access'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
