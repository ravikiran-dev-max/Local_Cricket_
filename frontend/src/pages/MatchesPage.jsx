import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Calendar, Phone, Play, Plus, Users, X } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import StatusBadge from '../components/StatusBadge';
import Pagination from '../components/Pagination';
import { SkeletonTable } from '../components/SkeletonLoader';
import EmptyState from '../components/EmptyState';

const MIN_TEAM_MEMBERS = 8;

export default function MatchesPage() {
  const { user, hasAnyRole } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [matches, setMatches] = useState([]);
  const [teams, setTeams] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    title: '',
    teamAId: '',
    teamBId: '',
    oversPerSide: 10,
    playingXISize: 11,
    ballType: 'Tennis Ball',
    venue: 'Local Ground',
    umpirePhones: ''
  });

  const [showIndividual, setShowIndividual] = useState(false);
  const [indForm, setIndForm] = useState({
    title: '',
    teamAName: '',
    teamBName: 'Challengers XI',
    oversPerSide: 6,
    playingXISize: 8,
    ballType: 'Tennis Ball',
    venue: 'Local Ground',
    umpirePhone: '',
    vcCaptainAPhone: '',
    autoStart: false,
    requestApproval: true,
    tossWinnerSide: 'teamA',
    tossDecision: 'Bat'
  });

  // Registered players added by mobile number for Individual Match
  const [phoneDraftA, setPhoneDraftA] = useState('');
  const [phoneDraftB, setPhoneDraftB] = useState('');
  const [rosterAList, setRosterAList] = useState([]); // excludes creator who is auto-added
  const [rosterBList, setRosterBList] = useState([]);

  const loadMatches = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 12 });
      if (status) params.set('status', status);
      if (search) params.set('search', search);
      const res = await api.get(`/matches?${params.toString()}`);
      setMatches(res.data.matches || []);
      setPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatches(1);
    api.get('/teams?limit=50').then((r) => setTeams(r.data.teams || [])).catch(() => {});
  }, []);

  const lookupAndAddToSide = async (side) => {
    const raw = side === 'teamA' ? phoneDraftA.trim() : phoneDraftB.trim();
    if (!raw) return;
    try {
      const res = await api.get(`/players/lookup-phone?phone=${encodeURIComponent(raw)}`);
      const p = res.data.player;
      if (String(p.userId) === String(user?._id) && side === 'teamB') {
        showToast('You are already on Side A.', 'warning');
        return;
      }
      if (String(p.userId) === String(user?._id) && side === 'teamA') {
        showToast('You are already included on Side A.', 'warning');
        setPhoneDraftA('');
        return;
      }
      const inA = rosterAList.some((x) => String(x.userId) === String(p.userId));
      const inB = rosterBList.some((x) => String(x.userId) === String(p.userId));
      if (inA || inB) {
        showToast(`${p.fullName} is already added to a team.`, 'warning');
        return;
      }
      if (side === 'teamA') {
        setRosterAList((prev) => [...prev, { ...p, rawPhone: raw }]);
        setPhoneDraftA('');
      } else {
        setRosterBList((prev) => [...prev, { ...p, rawPhone: raw }]);
        setPhoneDraftB('');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateMatch = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/matches', createForm);
      showToast('Official match created! Add min 8 registered players per team to start.');
      setShowCreate(false);
      if (res.data.match?._id) {
        navigate(`/matches/${res.data.match._id}`);
      } else {
        loadMatches(1);
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const sideACount = 1 + rosterAList.length; // Creator + added registered players
  const sideBCount = rosterBList.length;
  const canAutoStart = sideACount >= MIN_TEAM_MEMBERS && sideBCount >= MIN_TEAM_MEMBERS;

  const handleCreateIndividualMatch = async (e) => {
    e.preventDefault();
    if ((indForm.requestApproval || indForm.autoStart) && !canAutoStart) {
      showToast(
        `Add minimum ${MIN_TEAM_MEMBERS} registered players by mobile number in both sides before requesting to start.`,
        'warning'
      );
      return;
    }

    try {
      const payload = {
        ...indForm,
        teamAName: indForm.teamAName || (user ? `${user.fullName}'s XI` : 'Team A'),
        teamAPhones: rosterAList.map((p) => p.rawPhone),
        teamBPhones: rosterBList.map((p) => p.rawPhone)
      };
      if (payload.requestApproval) payload.autoStart = false;
      const res = await api.post('/matches/individual', payload);
      showToast(res.data.message);
      setShowIndividual(false);
      setRosterAList([]);
      setRosterBList([]);
      if (res.data.match?._id) {
        navigate(`/matches/${res.data.match._id}`);
      } else {
        loadMatches(1);
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="lc-card-header">
        <div>
          <h2>Matches & Live Scorecards</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Add every registered player by mobile number (min {MIN_TEAM_MEMBERS} per team). Live scoring restricted to Captain, VC & Umpire.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {user && (
            <button
              type="button"
              className="lc-btn lc-btn-primary"
              onClick={() => {
                setIndForm((f) => ({
                  ...f,
                  teamAName: f.teamAName || `${user.fullName}'s XI`
                }));
                setShowIndividual(true);
              }}
            >
              <Play size={16} /> Start Individual Match
            </button>
          )}
          {hasAnyRole(['ORGANIZER', 'SUPER_ADMIN']) && (
            <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setShowCreate(true)}>
              <Plus size={16} /> Official Team Match
            </button>
          )}
        </div>
      </div>

      <div className="lc-tabs" style={{ borderBottom: 'none', paddingBottom: 0 }}>
        {['', 'Live', 'Scheduled', 'Completed'].map((st) => (
          <button
            key={st || 'all'}
            type="button"
            className={`lc-tab-btn ${status === st ? 'active' : ''}`}
            onClick={() => {
              setStatus(st);
              setTimeout(() => loadMatches(1), 0);
            }}
          >
            {st || 'All Matches'}
          </button>
        ))}
      </div>

      <div className="lc-toolbar">
        <input
          className="lc-input"
          placeholder="Search match title, code, venue..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button type="button" className="lc-btn lc-btn-secondary" onClick={() => loadMatches(1)}>
          Search
        </button>
      </div>

      {loading ? (
        <SkeletonTable rows={6} />
      ) : matches.length === 0 ? (
        <EmptyState
          icon={Calendar}
          title="No matches found"
          description="Any player can start a new individual match right away or search existing fixtures."
        />
      ) : (
        <div className="lc-grid-2">
          {matches.map((m) => (
            <div key={m._id} className="lc-card lc-card-interactive">
              <div className="lc-card-header" style={{ marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {m.matchCode} · {m.oversPerSide} Overs · {m.ballType}
                </span>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  {m.isIndividual && <StatusBadge status="Individual" />}
                  <StatusBadge status={m.status} />
                </div>
              </div>

              <h3 style={{ marginBottom: '0.35rem' }}>{m.title}</h3>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: '0.65rem' }}>
                <strong>{m.teamA?.shortName || m.teamAName || 'Side A'}</strong> vs{' '}
                <strong>{m.teamB?.shortName || m.teamBName || 'Side B'}</strong> · {m.venue}
              </div>

              {m.innings?.length > 0 && (
                <div style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: '#ecfdf5', color: '#065f46', fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.75rem' }}>
                  {m.innings.map((inn) => `${inn.totalRuns}/${inn.wickets} (${inn.oversText})`).join(' | ')}
                </div>
              )}

              {m.result?.summary && (
                <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--brand-primary)', marginBottom: '0.75rem' }}>
                  🏆 {m.result.summary}
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <Link to={`/matches/${m._id}`} className="lc-btn lc-btn-primary lc-btn-sm">
                  {m.status === 'Live' ? 'Match Center / Live' : 'Open Match Center'}
                </Link>
                {!m.isIndividual && m.teamA && m.teamB && hasAnyRole(['CAPTAIN', 'ORGANIZER', 'SUPER_ADMIN']) && (
                  <Link to={`/captain/matches/${m._id}/squad`} className="lc-btn lc-btn-secondary lc-btn-sm">
                    <Users size={14} /> Squad & XI
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Pagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={loadMatches} />

      {showIndividual && (
        <div className="lc-modal-backdrop" role="dialog" aria-modal="true">
          <div className="lc-modal lc-modal-lg">
            <h3>Start Individual Match</h3>
            <p style={{ color: 'var(--text-secondary)', marginTop: 0, fontSize: '0.88rem' }}>
              Add every registered player using their mobile number (minimum <strong>{MIN_TEAM_MEMBERS}</strong> registered players per team to start). You can also add remaining players on the Match Center page before toss.
            </p>
            <form onSubmit={handleCreateIndividualMatch}>
              <div className="lc-field">
                <label className="lc-label">Match Title</label>
                <input
                  className="lc-input"
                  value={indForm.title}
                  onChange={(e) => setIndForm({ ...indForm, title: e.target.value })}
                  placeholder="e.g. Sunday Morning Box Cricket"
                />
              </div>

              <div className="lc-grid-2">
                <div className="lc-field">
                  <label className="lc-label lc-required">Side A Name</label>
                  <input
                    className="lc-input"
                    value={indForm.teamAName}
                    onChange={(e) => setIndForm({ ...indForm, teamAName: e.target.value })}
                    required
                  />
                </div>
                <div className="lc-field">
                  <label className="lc-label lc-required">Side B Name</label>
                  <input
                    className="lc-input"
                    value={indForm.teamBName}
                    onChange={(e) => setIndForm({ ...indForm, teamBName: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="lc-grid-3">
                <div className="lc-field">
                  <label className="lc-label">Overs per Side</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    className="lc-input"
                    value={indForm.oversPerSide}
                    onChange={(e) => setIndForm({ ...indForm, oversPerSide: Number(e.target.value) })}
                  />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Players per Side (8–11)</label>
                  <input
                    type="number"
                    min={8}
                    max={11}
                    className="lc-input"
                    value={indForm.playingXISize}
                    onChange={(e) => setIndForm({ ...indForm, playingXISize: Number(e.target.value) })}
                  />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Ball Type</label>
                  <select
                    className="lc-select"
                    value={indForm.ballType}
                    onChange={(e) => setIndForm({ ...indForm, ballType: e.target.value })}
                  >
                    <option>Tennis Ball</option>
                    <option>Leather Ball</option>
                  </select>
                </div>
              </div>

              <div className="lc-grid-2">
                <div className="lc-field">
                  <label className="lc-label">
                    Side A Registered Players ({sideACount}/{MIN_TEAM_MEMBERS} min · includes you)
                  </label>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <input
                      type="tel"
                      className="lc-input"
                      value={phoneDraftA}
                      onChange={(e) => setPhoneDraftA(e.target.value)}
                      placeholder="Registered mobile number..."
                    />
                    <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => lookupAndAddToSide('teamA')}>
                      <Phone size={14} /> Add
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.45rem' }}>
                    <span className="lc-badge lc-badge-green">{user?.fullName} (Captain)</span>
                    {rosterAList.map((p) => (
                      <span key={p.userId} className="lc-badge lc-badge-gray" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        {p.fullName}
                        <X size={12} style={{ cursor: 'pointer' }} onClick={() => setRosterAList((list) => list.filter((x) => x.userId !== p.userId))} />
                      </span>
                    ))}
                  </div>
                </div>

                <div className="lc-field">
                  <label className="lc-label">
                    Side B Registered Players ({sideBCount}/{MIN_TEAM_MEMBERS} min)
                  </label>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <input
                      type="tel"
                      className="lc-input"
                      value={phoneDraftB}
                      onChange={(e) => setPhoneDraftB(e.target.value)}
                      placeholder="Registered mobile number..."
                    />
                    <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={() => lookupAndAddToSide('teamB')}>
                      <Phone size={14} /> Add
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.45rem' }}>
                    {rosterBList.map((p) => (
                      <span key={p.userId} className="lc-badge lc-badge-gray" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        {p.fullName}
                        <X size={12} style={{ cursor: 'pointer' }} onClick={() => setRosterBList((list) => list.filter((x) => x.userId !== p.userId))} />
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="lc-grid-3">
                <div className="lc-field">
                  <label className="lc-label">Ground / Venue</label>
                  <input
                    className="lc-input"
                    value={indForm.venue}
                    onChange={(e) => setIndForm({ ...indForm, venue: e.target.value })}
                  />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Side A VC Mobile (Optional)</label>
                  <input
                    type="tel"
                    className="lc-input"
                    value={indForm.vcCaptainAPhone}
                    onChange={(e) => setIndForm({ ...indForm, vcCaptainAPhone: e.target.value })}
                    placeholder="Registered mobile"
                  />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Match Umpire Mobile (Optional)</label>
                  <input
                    type="tel"
                    className="lc-input"
                    value={indForm.umpirePhone}
                    onChange={(e) => setIndForm({ ...indForm, umpirePhone: e.target.value })}
                    placeholder="Registered mobile"
                  />
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={indForm.requestApproval}
                  onChange={(e) => setIndForm({ ...indForm, requestApproval: e.target.checked, autoStart: false })}
                />
                Send Start Request to Super Admin for Approval (once both teams have {MIN_TEAM_MEMBERS}+ registered players)
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setShowIndividual(false)}>
                  Cancel
                </button>
                <button type="submit" className="lc-btn lc-btn-primary">
                  {indForm.requestApproval ? 'Create & Request Admin Approval' : 'Create & Add Players by Mobile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="lc-modal-backdrop" role="dialog" aria-modal="true">
          <div className="lc-modal">
            <h3>Create Official Team Match</h3>
            <form onSubmit={handleCreateMatch}>
              <div className="lc-field">
                <label className="lc-label">Match Title</label>
                <input
                  className="lc-input"
                  value={createForm.title}
                  onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                  placeholder="Optional (auto-generated from teams)"
                />
              </div>
              <div className="lc-grid-2">
                <div className="lc-field">
                  <label className="lc-label lc-required">Team A</label>
                  <select
                    className="lc-select"
                    value={createForm.teamAId}
                    onChange={(e) => setCreateForm({ ...createForm, teamAId: e.target.value })}
                    required
                  >
                    <option value="">Select Team A</option>
                    {teams.map((t) => (
                      <option key={t._id} value={t._id}>{t.name} ({t.players?.length || 0} members)</option>
                    ))}
                  </select>
                </div>
                <div className="lc-field">
                  <label className="lc-label lc-required">Team B</label>
                  <select
                    className="lc-select"
                    value={createForm.teamBId}
                    onChange={(e) => setCreateForm({ ...createForm, teamBId: e.target.value })}
                    required
                  >
                    <option value="">Select Team B</option>
                    {teams.map((t) => (
                      <option key={t._id} value={t._id}>{t.name} ({t.players?.length || 0} members)</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="lc-grid-3">
                <div className="lc-field">
                  <label className="lc-label">Overs</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    className="lc-input"
                    value={createForm.oversPerSide}
                    onChange={(e) => setCreateForm({ ...createForm, oversPerSide: Number(e.target.value) })}
                  />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Playing XI Size</label>
                  <input
                    type="number"
                    min={8}
                    max={11}
                    className="lc-input"
                    value={createForm.playingXISize}
                    onChange={(e) => setCreateForm({ ...createForm, playingXISize: Number(e.target.value) })}
                  />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Ball Type</label>
                  <select
                    className="lc-select"
                    value={createForm.ballType}
                    onChange={(e) => setCreateForm({ ...createForm, ballType: e.target.value })}
                  >
                    <option>Tennis Ball</option>
                    <option>Leather Ball</option>
                  </select>
                </div>
              </div>
              <div className="lc-grid-2">
                <div className="lc-field">
                  <label className="lc-label">Venue</label>
                  <input
                    className="lc-input"
                    value={createForm.venue}
                    onChange={(e) => setCreateForm({ ...createForm, venue: e.target.value })}
                  />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Umpire Mobile(s) (Optional)</label>
                  <input
                    className="lc-input"
                    value={createForm.umpirePhones}
                    onChange={(e) => setCreateForm({ ...createForm, umpirePhones: e.target.value })}
                    placeholder="Comma-separated mobile numbers"
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <button type="submit" className="lc-btn lc-btn-primary">
                  Create Match
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
