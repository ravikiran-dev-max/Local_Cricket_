import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';

const CATEGORIES = [
  'Match Scoring Issue',
  'Incorrect Player Statistics',
  'Team-Related Problem',
  'Tournament-Related Problem',
  'Auction-Related Problem',
  'Player Misconduct',
  'Account or Registration Problem',
  'Payment or Virtual Coin Issue',
  'Technical Problem',
  'Other'
];

export default function CreateComplaint() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    title: '',
    category: CATEGORIES[0],
    description: '',
    relatedMatch: '',
    relatedTournament: '',
    relatedTeam: ''
  });
  const [files, setFiles] = useState([]);
  const [matches, setMatches] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [teams, setTeams] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get('/matches?limit=50'),
      api.get('/tournaments?limit=50'),
      api.get('/teams?limit=50')
    ])
      .then(([mRes, trRes, tmRes]) => {
        setMatches(mRes.data.matches || []);
        setTournaments(trRes.data.tournaments || []);
        setTeams(tmRes.data.teams || []);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('title', form.title);
      fd.append('category', form.category);
      fd.append('description', form.description);
      if (form.relatedMatch) fd.append('relatedMatch', form.relatedMatch);
      if (form.relatedTournament) fd.append('relatedTournament', form.relatedTournament);
      if (form.relatedTeam) fd.append('relatedTeam', form.relatedTeam);
      for (const file of files) fd.append('attachments', file);

      const res = await api.post('/complaints', fd);
      showToast(res.data.message);
      navigate(`/player/complaints/${res.data.complaint._id}`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: 740, margin: '0 auto' }}>
      <div className="lc-card">
        <h2>Submit Complaint or Support Ticket</h2>
        <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
          Fields marked with * are required. Your complaint ID is generated automatically and tracked through resolution.
        </p>

        <form onSubmit={handleSubmit}>
          <div className="lc-field">
            <label className="lc-label lc-required">Complaint Title</label>
            <input
              className="lc-input"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              maxLength={200}
              placeholder="Concise summary of the issue"
              required
            />
          </div>

          <div className="lc-field">
            <label className="lc-label lc-required">Complaint Category</label>
            <select
              className="lc-select"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              required
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="lc-field">
            <label className="lc-label lc-required">Detailed Description</label>
            <textarea
              className="lc-textarea"
              rows={5}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Describe what happened, including match overs, player names, or auction lot details..."
              required
            />
          </div>

          <div className="lc-grid-3">
            <div className="lc-field">
              <label className="lc-label">Related Match (Optional)</label>
              <select
                className="lc-select"
                value={form.relatedMatch}
                onChange={(e) => setForm({ ...form, relatedMatch: e.target.value })}
              >
                <option value="">None</option>
                {matches.map((m) => (
                  <option key={m._id} value={m._id}>{m.matchCode} — {m.title}</option>
                ))}
              </select>
            </div>
            <div className="lc-field">
              <label className="lc-label">Related Tournament (Optional)</label>
              <select
                className="lc-select"
                value={form.relatedTournament}
                onChange={(e) => setForm({ ...form, relatedTournament: e.target.value })}
              >
                <option value="">None</option>
                {tournaments.map((t) => (
                  <option key={t._id} value={t._id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div className="lc-field">
              <label className="lc-label">Related Team (Optional)</label>
              <select
                className="lc-select"
                value={form.relatedTeam}
                onChange={(e) => setForm({ ...form, relatedTeam: e.target.value })}
              >
                <option value="">None</option>
                {teams.map((tm) => (
                  <option key={tm._id} value={tm._id}>{tm.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="lc-field">
            <label className="lc-label">Screenshot / Image Attachments (Optional, PNG/JPG/WEBP, max 5MB each)</label>
            <input
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp"
              className="lc-input"
              onChange={(e) => setFiles(Array.from(e.target.files || []))}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button type="button" className="lc-btn lc-btn-secondary" onClick={() => navigate('/player/complaints')}>
              Cancel
            </button>
            <button type="submit" className="lc-btn lc-btn-primary" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Complaint'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
