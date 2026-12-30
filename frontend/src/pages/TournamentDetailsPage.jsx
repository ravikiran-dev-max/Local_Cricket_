import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Calendar, Play, Plus, Shuffle, Trophy } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import StatusBadge from '../components/StatusBadge';
import { SkeletonTable } from '../components/SkeletonLoader';

export default function TournamentDetailsPage() {
  const { id } = useParams();
  const { user, hasRole } = useAuth();
  const { showToast } = useToast();
  const [tournament, setTournament] = useState(null);
  const [allTeams, setAllTeams] = useState([]);
  const [allPlayers, setAllPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [fixtureForm, setFixtureForm] = useState({
    teamAId: '',
    teamBId: '',
    stage: 'Tournament',
    oversPerSide: 10,
    venue: '',
    scheduledAt: ''
  });

  const [autoForm, setAutoForm] = useState({
    totalMatches: 4,
    startDate: '',
    startTime: '16:00',
    matchesPerDay: 2,
    venue: '',
    oversPerSide: 10,
    includeKnockouts: true
  });

  const [publishForm, setPublishForm] = useState({
    winnerTeam: '',
    runnerUpTeam: '',
    playerOfTheTournament: '',
    bestPlayer: '',
    bestBowler: '',
    bestBatsman: '',
    mvp: '',
    summary: ''
  });

  const loadTournament = async () => {
    try {
      const res = await api.get(`/tournaments/${id}`);
      setTournament(res.data.tournament);
      setFixtureForm((f) => ({ ...f, venue: res.data.tournament?.venue || f.venue }));
      setAutoForm((f) => ({ ...f, venue: res.data.tournament?.venue || f.venue }));
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTournament();
    api.get('/teams?limit=50').then((r) => setAllTeams(r.data.teams || [])).catch(() => {});
    api.get('/players?limit=50').then((r) => setAllPlayers(r.data.players || [])).catch(() => {});
  }, [id]);

  if (loading) return <SkeletonTable rows={5} />;
  if (!tournament) return <div className="lc-card">Tournament not found.</div>;

  const canOrganize = Boolean(
    user &&
      (hasRole('SUPER_ADMIN') ||
        (hasRole('ORGANIZER') && String(tournament.organizer?._id || tournament.organizer) === String(user._id)))
  );

  const participatingTeams = tournament.teams || [];

  const handleStartTournament = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/tournaments/${id}/start`, {});
      showToast(res.data.message);
      await loadTournament();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddTeam = async (teamId) => {
    if (!teamId) return;
    setBusy(true);
    try {
      const res = await api.post(`/tournaments/${id}/teams`, { teamId });
      showToast(res.data.message);
      await loadTournament();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleScheduleMatch = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post(`/tournaments/${id}/schedule-match`, fixtureForm);
      showToast(res.data.message);
      setFixtureForm((f) => ({ ...f, teamAId: '', teamBId: '' }));
      await loadTournament();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSchedule = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post(`/tournaments/${id}/generate-schedule`, {
        ...autoForm,
        teamIds: participatingTeams.map((t) => t._id)
      });
      showToast(res.data.message);
      await loadTournament();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishAwards = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post(`/tournaments/${id}/publish-results`, publishForm);
      showToast(res.data.message);
      await loadTournament();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
        <div className="lc-card-header" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {tournament.tournamentCode} · Season {tournament.season}
            </span>
            <h2 style={{ margin: '0.15rem 0' }}>{tournament.name}</h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              {tournament.format} · {tournament.ballType} · Venue: {tournament.venue || 'TBD'} · {participatingTeams.length} Teams
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <StatusBadge status={tournament.status} />
            {canOrganize && ['Upcoming', 'Registration Open'].includes(tournament.status) && (
              <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" disabled={busy} onClick={handleStartTournament}>
                <Play size={14} /> Start Tournament
              </button>
            )}
          </div>
        </div>

        {tournament.publishedResults?.isPublished && (
          <div style={{ padding: '0.9rem', borderRadius: '10px', background: '#ecfdf5', color: '#065f46', marginTop: '0.75rem' }}>
            <strong>Official Published Results:</strong>{' '}
            {tournament.publishedResults.winnerTeam?.name ? `🏆 Champion: ${tournament.publishedResults.winnerTeam.name}. ` : ''}
            {tournament.publishedResults.summary}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.45rem' }}>
              {tournament.publishedResults.playerOfTheTournament && <span className="lc-badge lc-badge-green">POTT: {tournament.publishedResults.playerOfTheTournament.fullName}</span>}
              {tournament.publishedResults.mvp && <span className="lc-badge lc-badge-amber">MVP: {tournament.publishedResults.mvp.fullName}</span>}
              {tournament.publishedResults.bestPlayer && <span className="lc-badge lc-badge-blue">Best Player: {tournament.publishedResults.bestPlayer.fullName}</span>}
              {tournament.publishedResults.bestBowler && <span className="lc-badge lc-badge-blue">Best Bowler: {tournament.publishedResults.bestBowler.fullName}</span>}
              {tournament.publishedResults.bestBatsman && <span className="lc-badge lc-badge-blue">Best Batsman: {tournament.publishedResults.bestBatsman.fullName}</span>}
            </div>
          </div>
        )}
      </div>

      {canOrganize && (
        <div className="lc-grid-2" style={{ marginBottom: '1.25rem' }}>
          <div className="lc-card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Calendar size={18} /> Organizer Match Scheduler
            </h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 0 }}>
              Schedule individual matches (League, Semi-Final, or Final) or enroll additional teams.
            </p>
            <div className="lc-field">
              <label className="lc-label">Enroll Registered Team into Tournament</label>
              <select
                className="lc-select"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) handleAddTeam(e.target.value);
                  e.target.value = '';
                }}
              >
                <option value="">+ Add Registered Team...</option>
                {allTeams
                  .filter((tm) => !participatingTeams.some((pt) => String(pt._id) === String(tm._id)))
                  .map((tm) => (
                    <option key={tm._id} value={tm._id}>{tm.name} ({tm.shortName})</option>
                  ))}
              </select>
            </div>

            <form onSubmit={handleScheduleMatch}>
              <div className="lc-grid-2">
                <div className="lc-field">
                  <label className="lc-label lc-required">Team A</label>
                  <select className="lc-select" value={fixtureForm.teamAId} onChange={(e) => setFixtureForm({ ...fixtureForm, teamAId: e.target.value })} required>
                    <option value="">Select Team A</option>
                    {(participatingTeams.length ? participatingTeams : allTeams).map((tm) => (
                      <option key={tm._id} value={tm._id}>{tm.name}</option>
                    ))}
                  </select>
                </div>
                <div className="lc-field">
                  <label className="lc-label lc-required">Team B</label>
                  <select className="lc-select" value={fixtureForm.teamBId} onChange={(e) => setFixtureForm({ ...fixtureForm, teamBId: e.target.value })} required>
                    <option value="">Select Team B</option>
                    {(participatingTeams.length ? participatingTeams : allTeams).map((tm) => (
                      <option key={tm._id} value={tm._id}>{tm.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="lc-grid-3">
                <div className="lc-field">
                  <label className="lc-label">Stage</label>
                  <select className="lc-select" value={fixtureForm.stage} onChange={(e) => setFixtureForm({ ...fixtureForm, stage: e.target.value })}>
                    <option value="Tournament">League Match</option>
                    <option value="Quarter-Final">Quarter-Final</option>
                    <option value="Semi-Final">Semi-Final</option>
                    <option value="Final">Final</option>
                  </select>
                </div>
                <div className="lc-field">
                  <label className="lc-label">Overs</label>
                  <input type="number" min={1} max={50} className="lc-input" value={fixtureForm.oversPerSide} onChange={(e) => setFixtureForm({ ...fixtureForm, oversPerSide: Number(e.target.value) })} />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Venue</label>
                  <input className="lc-input" value={fixtureForm.venue} onChange={(e) => setFixtureForm({ ...fixtureForm, venue: e.target.value })} placeholder="Stadium / Ground" />
                </div>
              </div>
              <div className="lc-field">
                <label className="lc-label">Date & Match Time</label>
                <input type="datetime-local" className="lc-input" value={fixtureForm.scheduledAt} onChange={(e) => setFixtureForm({ ...fixtureForm, scheduledAt: e.target.value })} />
              </div>
              <button type="submit" className="lc-btn lc-btn-primary lc-btn-sm" disabled={busy}>
                <Plus size={14} /> Schedule Match
              </button>
            </form>
          </div>

          <div className="lc-card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Shuffle size={18} /> Auto-Generate Schedule & Final
            </h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 0 }}>
              Automatically schedule round-robin fixtures across enrolled teams with dates, timings, venue & Final.
            </p>
            <form onSubmit={handleGenerateSchedule}>
              <div className="lc-grid-3">
                <div className="lc-field">
                  <label className="lc-label">No. of League Matches</label>
                  <input type="number" min={1} max={50} className="lc-input" value={autoForm.totalMatches} onChange={(e) => setAutoForm({ ...autoForm, totalMatches: Number(e.target.value) })} />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Matches / Day</label>
                  <input type="number" min={1} max={6} className="lc-input" value={autoForm.matchesPerDay} onChange={(e) => setAutoForm({ ...autoForm, matchesPerDay: Number(e.target.value) })} />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Overs / Side</label>
                  <input type="number" min={1} max={50} className="lc-input" value={autoForm.oversPerSide} onChange={(e) => setAutoForm({ ...autoForm, oversPerSide: Number(e.target.value) })} />
                </div>
              </div>
              <div className="lc-grid-3">
                <div className="lc-field">
                  <label className="lc-label">Start Date</label>
                  <input type="date" className="lc-input" value={autoForm.startDate} onChange={(e) => setAutoForm({ ...autoForm, startDate: e.target.value })} />
                </div>
                <div className="lc-field">
                  <label className="lc-label">First Match Time</label>
                  <input type="time" className="lc-input" value={autoForm.startTime} onChange={(e) => setAutoForm({ ...autoForm, startTime: e.target.value })} />
                </div>
                <div className="lc-field">
                  <label className="lc-label">Venue</label>
                  <input className="lc-input" value={autoForm.venue} onChange={(e) => setAutoForm({ ...autoForm, venue: e.target.value })} />
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.85rem', fontSize: '0.86rem' }}>
                <input type="checkbox" checked={autoForm.includeKnockouts} onChange={(e) => setAutoForm({ ...autoForm, includeKnockouts: e.target.checked })} />
                Include Knockout Semi-Finals & Championship Final
              </label>
              <button type="submit" className="lc-btn lc-btn-primary lc-btn-sm" disabled={busy || participatingTeams.length < 2}>
                Generate Full Fixture Schedule
              </button>
            </form>
          </div>
        </div>
      )}

      <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
        <h3>Standings</h3>
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Team</th>
                <th>P</th>
                <th>W</th>
                <th>L</th>
                <th>T</th>
                <th>NRR</th>
                <th>Pts</th>
              </tr>
            </thead>
            <tbody>
              {(tournament.standings || []).map((s, idx) => (
                <tr key={idx}>
                  <td><strong>{s.team?.name || 'Team'}</strong></td>
                  <td>{s.played}</td>
                  <td>{s.won}</td>
                  <td>{s.lost}</td>
                  <td>{s.tied}</td>
                  <td>{s.netRunRate}</td>
                  <td><strong>{s.points}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="lc-card" style={{ marginBottom: canOrganize ? '1.25rem' : 0 }}>
        <h3>Fixtures & Knockouts ({tournament.matches?.length || 0})</h3>
        {(tournament.matches || []).length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No matches scheduled yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {tournament.matches.map((m) => (
              <Link
                key={m._id}
                to={`/matches/${m._id}`}
                style={{
                  border: m.tournamentStage === 'Final' ? '2px solid #f59e0b' : '1px solid var(--border-color)',
                  padding: '0.75rem',
                  borderRadius: '8px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  background: m.tournamentStage === 'Final' ? '#fffbeb' : '#fff'
                }}
              >
                <div>
                  <strong>{m.title}</strong> ({m.teamA?.shortName || m.teamAName} vs {m.teamB?.shortName || m.teamBName})
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {m.tournamentStage || m.matchType} · {m.venue} · {m.scheduledAt ? new Date(m.scheduledAt).toLocaleString() : 'TBD'}
                  </div>
                </div>
                <StatusBadge status={m.status} />
              </Link>
            ))}
          </div>
        )}
      </div>

      {canOrganize && (
        <div className="lc-card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Trophy size={18} /> Publish Tournament Results & Award Tags
          </h3>
          <form onSubmit={handlePublishAwards}>
            <div className="lc-grid-3">
              <div className="lc-field">
                <label className="lc-label">Champion Team</label>
                <select className="lc-select" value={publishForm.winnerTeam} onChange={(e) => setPublishForm({ ...publishForm, winnerTeam: e.target.value })}>
                  <option value="">Select Champion</option>
                  {participatingTeams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Runner-Up Team</label>
                <select className="lc-select" value={publishForm.runnerUpTeam} onChange={(e) => setPublishForm({ ...publishForm, runnerUpTeam: e.target.value })}>
                  <option value="">Select Runner-Up</option>
                  {participatingTeams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Player of the Tournament</label>
                <select className="lc-select" value={publishForm.playerOfTheTournament} onChange={(e) => setPublishForm({ ...publishForm, playerOfTheTournament: e.target.value })}>
                  <option value="">Select Player...</option>
                  {allPlayers.map((p) => <option key={p._id} value={p.user}>{p.fullName}</option>)}
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">MVP</label>
                <select className="lc-select" value={publishForm.mvp} onChange={(e) => setPublishForm({ ...publishForm, mvp: e.target.value })}>
                  <option value="">Select MVP...</option>
                  {allPlayers.map((p) => <option key={p._id} value={p.user}>{p.fullName}</option>)}
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Best Player</label>
                <select className="lc-select" value={publishForm.bestPlayer} onChange={(e) => setPublishForm({ ...publishForm, bestPlayer: e.target.value })}>
                  <option value="">Select Best Player...</option>
                  {allPlayers.map((p) => <option key={p._id} value={p.user}>{p.fullName}</option>)}
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Best Bowler</label>
                <select className="lc-select" value={publishForm.bestBowler} onChange={(e) => setPublishForm({ ...publishForm, bestBowler: e.target.value })}>
                  <option value="">Select Best Bowler...</option>
                  {allPlayers.map((p) => <option key={p._id} value={p.user}>{p.fullName}</option>)}
                </select>
              </div>
            </div>
            <div className="lc-field">
              <label className="lc-label lc-required">Results Summary</label>
              <textarea className="lc-textarea" rows={2} value={publishForm.summary} onChange={(e) => setPublishForm({ ...publishForm, summary: e.target.value })} placeholder="Official tournament closing summary..." required />
            </div>
            <button type="submit" className="lc-btn lc-btn-primary lc-btn-sm" disabled={busy}>
              Publish Results & Credit Player Tags
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
