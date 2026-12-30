import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';

const BID_TIMER_PRESETS = [5, 10, 15, 20, 25, 30];

function toLocalDateTimeInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function AuctionConfiguration() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [tournaments, setTournaments] = useState([]);
  const [teams, setTeams] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    tournamentId: '',
    ballType: 'Tennis Ball',
    participatingTeamsCount: 4,
    playersPerTeam: 15,
    minSquadSize: 11,
    maxSquadSize: 15,
    playingXISize: 11,
    startingPursePerTeam: 10000,
    minPlayerBasePrice: 500,
    minBidIncrement: 100,
    countdownSeconds: 15,
    autoAdvanceLots: true,
    maxOverseasPlayers: 0,
    maxPoolSize: 150,
    registrationDeadline: '',
    scheduledStartTime: '',
    reAuctionAllowed: true,
    reAuctionMaxRounds: 1,
    reAuctionDiscount: 0,
    requireVerifiedPhone: false,
    requireAdminVerified: false,
    allowSelfRegistration: true,
    selectedTeams: {} // teamId -> customPurse
  });

  useEffect(() => {
    Promise.all([api.get('/tournaments?limit=50'), api.get('/teams?limit=50')])
      .then(([trRes, tmRes]) => {
        setTournaments(trRes.data.tournaments || []);
        setTeams(tmRes.data.teams || []);
      })
      .catch(() => {});
  }, []);

  const toggleTeam = (teamId) => {
    setForm((prev) => {
      const next = { ...prev.selectedTeams };
      if (next[teamId] !== undefined) {
        delete next[teamId];
      } else {
        next[teamId] = prev.startingPursePerTeam;
      }
      return { ...prev, selectedTeams: next };
    });
  };

  const setTeamCustomPurse = (teamId, value) => {
    setForm((prev) => ({
      ...prev,
      selectedTeams: { ...prev.selectedTeams, [teamId]: Number(value) }
    }));
  };

  const setScheduledOffsetMinutes = (minutesFromNow) => {
    const target = new Date(Date.now() + minutesFromNow * 60000);
    setForm((prev) => ({ ...prev, scheduledStartTime: toLocalDateTimeInputValue(target) }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.minSquadSize > form.maxSquadSize) {
      showToast('Minimum squad size cannot exceed maximum squad size.', 'error');
      return;
    }
    if (form.playingXISize > form.maxSquadSize) {
      showToast('Playing XI size cannot exceed maximum squad size.', 'error');
      return;
    }
    if (form.minBidIncrement <= 0) {
      showToast('Bid increment must be positive.', 'error');
      return;
    }
    const timerSecs = Number(form.countdownSeconds);
    if (!Number.isFinite(timerSecs) || timerSecs < 5 || timerSecs > 30) {
      showToast('Bidding countdown timer per player must be between 5 and 30 seconds.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const teamAllocations = Object.entries(form.selectedTeams).map(([team, customPurse]) => ({
        team,
        customPurse: Number(customPurse)
      }));

      const res = await api.post('/auctions', {
        name: form.name,
        tournamentId: form.tournamentId || null,
        ballType: form.ballType,
        participatingTeamsCount: Number(form.participatingTeamsCount),
        playersPerTeam: Number(form.playersPerTeam),
        minSquadSize: Number(form.minSquadSize),
        maxSquadSize: Number(form.maxSquadSize),
        playingXISize: Number(form.playingXISize),
        startingPursePerTeam: Number(form.startingPursePerTeam),
        minPlayerBasePrice: Number(form.minPlayerBasePrice),
        minBidIncrement: Number(form.minBidIncrement),
        countdownSeconds: Math.round(timerSecs),
        autoAdvanceLots: Boolean(form.autoAdvanceLots),
        maxOverseasPlayers: Number(form.maxOverseasPlayers),
        maxPoolSize: Number(form.maxPoolSize),
        registrationDeadline: form.registrationDeadline || undefined,
        scheduledStartTime: form.scheduledStartTime || undefined,
        reAuctionRules: {
          allowed: form.reAuctionAllowed,
          maxRounds: Number(form.reAuctionMaxRounds),
          basePriceDiscountPercent: Number(form.reAuctionDiscount)
        },
        participationRules: {
          requireVerifiedPhone: form.requireVerifiedPhone,
          requireAdminVerified: form.requireAdminVerified,
          allowSelfRegistration: form.allowSelfRegistration
        },
        teams: teamAllocations
      });

      showToast('Realistic virtual coin auction launched!');
      navigate(`/organizer/auctions/${res.data.auction._id}/control`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: 920, margin: '0 auto' }}>
      <div className="lc-card">
        <h2>Configure Virtual Coin Auction</h2>
        <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
          Customize every auction rule. Players are randomly drawn from Batsman, All-Rounder & Bowler categories with a 5s–30s hammer timer, and bought players join winning teams immediately.
        </p>

        <form onSubmit={handleSubmit}>
          <div className="lc-grid-3">
            <div className="lc-field">
              <label className="lc-label lc-required">Auction Name</label>
              <input className="lc-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="lc-field">
              <label className="lc-label">Tournament (Optional)</label>
              <select className="lc-select" value={form.tournamentId} onChange={(e) => setForm({ ...form, tournamentId: e.target.value })}>
                <option value="">Standalone Auction</option>
                {tournaments.map((t) => (
                  <option key={t._id} value={t._id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div className="lc-field">
              <label className="lc-label lc-required">Ball Type</label>
              <select className="lc-select" value={form.ballType} onChange={(e) => setForm({ ...form, ballType: e.target.value })}>
                <option>Tennis Ball</option>
                <option>Leather Ball</option>
              </select>
            </div>
          </div>

          <div className="lc-grid-3">
            <div className="lc-field">
              <label className="lc-label">Participating Teams Count</label>
              <input type="number" min={2} max={64} className="lc-input" value={form.participatingTeamsCount} onChange={(e) => setForm({ ...form, participatingTeamsCount: Number(e.target.value) })} />
            </div>
            <div className="lc-field">
              <label className="lc-label">Min Squad Size</label>
              <input type="number" min={1} max={40} className="lc-input" value={form.minSquadSize} onChange={(e) => setForm({ ...form, minSquadSize: Number(e.target.value) })} />
            </div>
            <div className="lc-field">
              <label className="lc-label">Max Squad Size</label>
              <input type="number" min={1} max={40} className="lc-input" value={form.maxSquadSize} onChange={(e) => setForm({ ...form, maxSquadSize: Number(e.target.value) })} />
            </div>
          </div>

          <div className="lc-grid-3">
            <div className="lc-field">
              <label className="lc-label">Playing XI Size</label>
              <input type="number" min={2} max={11} className="lc-input" value={form.playingXISize} onChange={(e) => setForm({ ...form, playingXISize: Number(e.target.value) })} />
            </div>
            <div className="lc-field">
              <label className="lc-label lc-required">Starting Purse (Virtual Coins)</label>
              <input type="number" min={0} className="lc-input" value={form.startingPursePerTeam} onChange={(e) => setForm({ ...form, startingPursePerTeam: Number(e.target.value) })} required />
            </div>
            <div className="lc-field">
              <label className="lc-label lc-required">Min Player Base Price (Coins)</label>
              <input type="number" min={0} className="lc-input" value={form.minPlayerBasePrice} onChange={(e) => setForm({ ...form, minPlayerBasePrice: Number(e.target.value) })} required />
            </div>
          </div>

          <div className="lc-grid-3">
            <div className="lc-field">
              <label className="lc-label lc-required">Min Bid Increment (Coins)</label>
              <input type="number" min={1} className="lc-input" value={form.minBidIncrement} onChange={(e) => setForm({ ...form, minBidIncrement: Number(e.target.value) })} required />
            </div>
            <div className="lc-field">
              <label className="lc-label lc-required">Bidding Time per Player (5s – 30s)</label>
              <input
                type="number"
                min={5}
                max={30}
                className="lc-input"
                value={form.countdownSeconds}
                onChange={(e) => setForm({ ...form, countdownSeconds: Number(e.target.value) })}
                required
              />
              <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginTop: '0.35rem' }}>
                {BID_TIMER_PRESETS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`lc-btn lc-btn-sm ${Number(form.countdownSeconds) === s ? 'lc-btn-primary' : 'lc-btn-secondary'}`}
                    style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                    onClick={() => setForm({ ...form, countdownSeconds: s })}
                  >
                    {s}s
                  </button>
                ))}
              </div>
            </div>
            <div className="lc-field">
              <label className="lc-label">Max Auction Pool Size</label>
              <input type="number" min={1} className="lc-input" value={form.maxPoolSize} onChange={(e) => setForm({ ...form, maxPoolSize: Number(e.target.value) })} />
            </div>
          </div>

          <div className="lc-grid-3">
            <div className="lc-field">
              <label className="lc-label">Registration Deadline</label>
              <input type="datetime-local" className="lc-input" value={form.registrationDeadline} onChange={(e) => setForm({ ...form, registrationDeadline: e.target.value })} />
            </div>
            <div className="lc-field">
              <label className="lc-label">Scheduled Start Countdown Time</label>
              <input type="datetime-local" className="lc-input" value={form.scheduledStartTime} onChange={(e) => setForm({ ...form, scheduledStartTime: e.target.value })} />
              <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginTop: '0.35rem' }}>
                {[
                  { label: '+15m', mins: 15 },
                  { label: '+30m', mins: 30 },
                  { label: '+1h', mins: 60 },
                  { label: '+2h', mins: 120 }
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    className="lc-btn lc-btn-secondary lc-btn-sm"
                    style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                    onClick={() => setScheduledOffsetMinutes(opt.mins)}
                  >
                    In {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="lc-field">
              <label className="lc-label">Max Overseas Players (0 = Unlimited)</label>
              <input type="number" min={0} className="lc-input" value={form.maxOverseasPlayers} onChange={(e) => setForm({ ...form, maxOverseasPlayers: Number(e.target.value) })} />
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.15rem', marginBottom: '1rem', padding: '0.75rem', background: '#f8fafc', borderRadius: '10px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <input type="checkbox" checked={form.autoAdvanceLots} onChange={(e) => setForm({ ...form, autoAdvanceLots: e.target.checked })} />
              Auto-advance next random Batsman / All-Rounder / Bowler when hammer falls
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <input type="checkbox" checked={form.reAuctionAllowed} onChange={(e) => setForm({ ...form, reAuctionAllowed: e.target.checked })} />
              Allow Re-auction of Unsold Players
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <input type="checkbox" checked={form.requireVerifiedPhone} onChange={(e) => setForm({ ...form, requireVerifiedPhone: e.target.checked })} />
              Require Phone-Verified Players & Bidders
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <input type="checkbox" checked={form.requireAdminVerified} onChange={(e) => setForm({ ...form, requireAdminVerified: e.target.checked })} />
              Require Admin-Verified Players
            </label>
          </div>

          <div className="lc-field">
            <label className="lc-label">Enroll Teams & Configure Custom Virtual Coin Purses</label>
            <div className="lc-grid-2">
              {teams.map((tm) => {
                const selected = form.selectedTeams[tm._id] !== undefined;
                return (
                  <div
                    key={tm._id}
                    style={{
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                      padding: '0.65rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      background: selected ? '#ecfdf5' : '#fff'
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer' }}>
                      <input type="checkbox" checked={selected} onChange={() => toggleTeam(tm._id)} />
                      <strong>{tm.name}</strong> ({tm.shortName})
                    </label>
                    {selected && (
                      <input
                        type="number"
                        min={0}
                        className="lc-input"
                        style={{ width: 130 }}
                        value={form.selectedTeams[tm._id]}
                        onChange={(e) => setTeamCustomPurse(tm._id, e.target.value)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button type="button" className="lc-btn lc-btn-secondary" onClick={() => navigate('/auctions')}>
              Cancel
            </button>
            <button type="submit" className="lc-btn lc-btn-primary" disabled={submitting}>
              {submitting ? 'Creating...' : 'Launch Auction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
