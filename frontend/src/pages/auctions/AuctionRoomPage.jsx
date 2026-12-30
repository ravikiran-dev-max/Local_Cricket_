import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Clock, Coins, Gavel, Play, Shuffle, Square, Trophy, Users } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import StatusBadge from '../../components/StatusBadge';
import { SkeletonTable } from '../../components/SkeletonLoader';
import { formatStartCountdown } from './AuctionsPage';

const BID_TIMER_PRESETS = [5, 10, 15, 20, 25, 30];

function getHammerLabel(timerSeconds, totalSeconds) {
  if (timerSeconds <= 0) return { text: 'HAMMER DOWN!', bg: '#991b1b', color: '#fff' };
  if (timerSeconds === 1) return { text: 'GOING TWICE... LAST CALL!', bg: '#ea580c', color: '#fff' };
  if (timerSeconds <= Math.min(3, Math.max(2, Math.floor((totalSeconds || 15) / 3)))) {
    return { text: 'GOING ONCE... HURRY!', bg: '#d97706', color: '#fff' };
  }
  return { text: 'BIDDING OPEN', bg: '#047857', color: '#fff' };
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'PL';
}

export default function AuctionRoomPage({ defaultTab = 'stage' }) {
  const { id } = useParams();
  const { user, hasRole } = useAuth();
  const { socket } = useSocket() || {};
  const { showToast } = useToast();

  const [auction, setAuction] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [myTeams, setMyTeams] = useState([]);
  const [allTeams, setAllTeams] = useState([]);
  const [allPlayers, setAllPlayers] = useState([]);
  const [tab, setTab] = useState(defaultTab);
  const [loading, setLoading] = useState(true);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());
  const [hammerFlash, setHammerFlash] = useState(null);

  const [bidTeamId, setBidTeamId] = useState('');
  const [bidAmount, setBidAmount] = useState('');
  const [addPlayerId, setAddPlayerId] = useState('');
  const [addPlayerPhone, setAddPlayerPhone] = useState('');
  const [addBasePrice, setAddBasePrice] = useState('');
  const [addTeamId, setAddTeamId] = useState('');
  const [addCustomPurse, setAddCustomPurse] = useState('');
  const [enrollMyTeamId, setEnrollMyTeamId] = useState('');
  const [timerEditSeconds, setTimerEditSeconds] = useState(15);
  const [autoAdvanceEdit, setAutoAdvanceEdit] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadAuction = async () => {
    try {
      const [aucRes, txRes] = await Promise.all([
        api.get(`/auctions/${id}`),
        api.get(`/auctions/${id}/transactions`)
      ]);
      const state = aucRes.data.auction;
      setAuction(state);
      setTransactions(txRes.data.transactions || []);
      setTimerSeconds(state.currentLot?.timerRemainingSeconds || 0);
      setTimerEditSeconds(state.countdownSeconds || 15);
      setAutoAdvanceEdit(Boolean(state.autoAdvanceLots));

      if (user) {
        api
          .get(`/auctions/${id}/my-purse`)
          .then((r) => {
            const owned = r.data.myTeams || [];
            setMyTeams(owned);
            const enrolledSet = new Set((state.teams || []).map((t) => String(t.team?._id || t.team)));
            const firstEnrolled = owned.find((mt) => enrolledSet.has(String(mt._id)));
            if (!bidTeamId && (firstEnrolled?._id || owned[0]?._id)) {
              setBidTeamId(firstEnrolled?._id || owned[0]._id);
            }
            const firstUnenrolled = owned.find((mt) => !enrolledSet.has(String(mt._id)));
            if (!enrollMyTeamId && firstUnenrolled?._id) {
              setEnrollMyTeamId(firstUnenrolled._id);
            }
          })
          .catch(() => {});
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAuction();
    api.get('/teams?limit=50').then((r) => setAllTeams(r.data.teams || [])).catch(() => {});
    api.get('/players?limit=50').then((r) => setAllPlayers(r.data.players || [])).catch(() => {});
  }, [id, user?._id]);

  // Local 1-second UI tick for both scheduled countdown & active lot timer smooth display
  useEffect(() => {
    const t = setInterval(() => {
      setNowMs(Date.now());
      setTimerSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!socket) return;
    socket.emit('auction:join', { auctionId: id });

    const refresh = () => loadAuction();
    const onTimer = (data) => {
      if (String(data.auctionId) === String(id)) {
        setTimerSeconds(data.remainingSeconds ?? 0);
      }
    };
    const onState = (state) => {
      if (String(state._id) === String(id)) {
        setAuction(state);
        setTimerSeconds(state.currentLot?.timerRemainingSeconds || 0);
      }
    };
    const onPlayerSold = (payload) => {
      if (String(payload.auctionId) === String(id)) {
        setHammerFlash({
          type: 'SOLD',
          message: `🔨 SOLD! ${payload.playerName} sold to ${payload.teamName} for ${Number(payload.soldPrice || 0).toLocaleString()} coins — added to ${payload.teamName}!`
        });
        setTimeout(() => setHammerFlash(null), 6500);
        loadAuction();
      }
    };
    const onPlayerUnsold = (payload) => {
      if (String(payload.auctionId) === String(id)) {
        setHammerFlash({
          type: 'UNSOLD',
          message: 'Player marked Unsold — moving to next draw.'
        });
        setTimeout(() => setHammerFlash(null), 4500);
        loadAuction();
      }
    };
    const onBidRejected = (data) => {
      showToast(data.reason || 'Bid rejected', 'warning');
    };

    socket.on('auction:state', onState);
    socket.on('auction:started', refresh);
    socket.on('auction:paused', refresh);
    socket.on('auction:resumed', refresh);
    socket.on('auction:ended', refresh);
    socket.on('auction:playerSelected', refresh);
    socket.on('auction:bidPlaced', refresh);
    socket.on('auction:playerSold', onPlayerSold);
    socket.on('auction:playerUnsold', onPlayerUnsold);
    socket.on('auction:purseUpdated', refresh);
    socket.on('auction:squadUpdated', refresh);
    socket.on('auction:timerUpdated', onTimer);
    socket.on('auction:bidRejected', onBidRejected);

    return () => {
      socket.emit('auction:leave', { auctionId: id });
      socket.off('auction:state', onState);
      socket.off('auction:started', refresh);
      socket.off('auction:paused', refresh);
      socket.off('auction:resumed', refresh);
      socket.off('auction:ended', refresh);
      socket.off('auction:playerSelected', refresh);
      socket.off('auction:bidPlaced', refresh);
      socket.off('auction:playerSold', onPlayerSold);
      socket.off('auction:playerUnsold', onPlayerUnsold);
      socket.off('auction:purseUpdated', refresh);
      socket.off('auction:squadUpdated', refresh);
      socket.off('auction:timerUpdated', onTimer);
      socket.off('auction:bidRejected', onBidRejected);
    };
  }, [socket, id]);

  const isOrganizerOrAdmin = useMemo(() => {
    if (!user || !auction) return false;
    return (
      String(auction.organizer?._id || auction.organizer) === String(user._id) ||
      hasRole('SUPER_ADMIN')
    );
  }, [user, auction, hasRole]);

  const enrolledOwnedTeams = useMemo(() => {
    if (!auction || myTeams.length === 0) return [];
    const registeredTeamIds = new Set((auction.teams || []).map((t) => String(t.team?._id || t.team)));
    return myTeams.filter((mt) => registeredTeamIds.has(String(mt._id)));
  }, [auction, myTeams]);

  const unenrolledOwnedTeams = useMemo(() => {
    if (!auction || myTeams.length === 0) return [];
    const registeredTeamIds = new Set((auction.teams || []).map((t) => String(t.team?._id || t.team)));
    return myTeams.filter((mt) => !registeredTeamIds.has(String(mt._id)));
  }, [auction, myTeams]);

  const canBid = useMemo(() => {
    if (!user || !auction) return false;
    if (!hasRole('TEAM_OWNER')) return false;
    return enrolledOwnedTeams.length > 0;
  }, [user, auction, enrolledOwnedTeams, hasRole]);

  const isRegisteredInPool = useMemo(() => {
    if (!user || !auction) return false;
    return (auction.playerPool || []).some((p) => String(p.player?._id || p.player) === String(user._id));
  }, [user, auction]);

  if (loading) return <SkeletonTable rows={6} />;
  if (!auction) return <div className="lc-card">Auction not found.</div>;

  const lot = auction.currentLot;
  const minInc = auction.minBidIncrement || 100;
  const minNextBid = lot?.highestBidTeam
    ? (lot.currentBid || 0) + minInc
    : lot?.basePrice || auction.minPlayerBasePrice;

  const activeBidTeamId = bidTeamId || enrolledOwnedTeams[0]?._id || '';
  const activeBidPurse = (auction.purses || []).find(
    (p) => String(p.team?._id || p.team) === String(activeBidTeamId)
  );
  const myTeamCurrentlyLeading =
    Boolean(lot?.highestBidTeam) &&
    String(lot.highestBidTeam?._id || lot.highestBidTeam) === String(activeBidTeamId);

  const scheduledCountdown = ['Draft', 'Registration Open', 'Ready'].includes(auction.status)
    ? formatStartCountdown(auction.scheduledStartTime, nowMs)
    : null;

  const hammerBadge = getHammerLabel(timerSeconds, auction.countdownSeconds);
  const timerPct = auction.countdownSeconds
    ? Math.max(0, Math.min(100, Math.round((timerSeconds / auction.countdownSeconds) * 100)))
    : 0;

  const handlePlaceBid = async (customAmt = null) => {
    if (!activeBidTeamId) {
      showToast('Select your registered team first.', 'warning');
      return;
    }
    const amount = customAmt !== null ? customAmt : Number(bidAmount || minNextBid);
    setBusy(true);
    try {
      const res = await api.post(`/auctions/${id}/bids`, { teamId: activeBidTeamId, amount });
      showToast(res.data.message);
      setBidAmount('');
      await loadAuction();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleOrganizerAction = async (endpoint, body = {}) => {
    setBusy(true);
    try {
      const payload =
        endpoint === 'start'
          ? { autoSelectFirst: true, autoAdvanceLots: Boolean(autoAdvanceEdit), ...body }
          : body;
      const res = await api.post(`/auctions/${id}/${endpoint}`, payload);
      showToast(res.data.message);
      if (endpoint === 'sell' && res.data.transaction) {
        setHammerFlash({
          type: 'SOLD',
          message: `🔨 SOLD for ${res.data.transaction.amount.toLocaleString()} coins — Player immediately added to winning Team squad!`
        });
        setTimeout(() => setHammerFlash(null), 6000);
      }
      await loadAuction();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTimerSettings = async (e) => {
    e.preventDefault();
    const secs = Number(timerEditSeconds);
    if (!Number.isFinite(secs) || secs < 5 || secs > 30) {
      showToast('Bidding countdown timer per player must be between 5 and 30 seconds.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.patch(`/auctions/${id}`, {
        countdownSeconds: Math.round(secs),
        autoAdvanceLots: Boolean(autoAdvanceEdit)
      });
      showToast(`Bidding timer updated to ${Math.round(secs)}s per player!`);
      setAuction(res.data.auction);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSelfRegisterPlayer = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/auctions/${id}/players`, {});
      showToast(res.data.message);
      await loadAuction();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterMyTeam = async (e) => {
    e.preventDefault();
    if (!enrollMyTeamId) return;
    setBusy(true);
    try {
      const res = await api.post(`/auctions/${id}/teams/register`, { teamId: enrollMyTeamId });
      showToast(res.data.message);
      await loadAuction();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddPoolPlayer = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      let targetPlayerId = addPlayerId;
      if (!targetPlayerId && addPlayerPhone.trim()) {
        const lookup = await api.get(`/players/lookup-phone?phone=${encodeURIComponent(addPlayerPhone.trim())}`);
        targetPlayerId = lookup.data.player.userId;
      }
      if (!targetPlayerId) {
        showToast('Select a player or enter a registered mobile number.', 'warning');
        setBusy(false);
        return;
      }
      const res = await api.post(`/auctions/${id}/players`, {
        playerId: targetPlayerId,
        basePrice: addBasePrice ? Number(addBasePrice) : auction.minPlayerBasePrice
      });
      showToast(res.data.message);
      setAddPlayerId('');
      setAddPlayerPhone('');
      setAddBasePrice('');
      await loadAuction();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddTeamToAuction = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post(`/auctions/${id}/teams`, {
        teamId: addTeamId,
        customPurse: addCustomPurse !== '' ? Number(addCustomPurse) : undefined
      });
      showToast(res.data.message);
      setAddTeamId('');
      setAddCustomPurse('');
      await loadAuction();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {/* Auction Header + Organizer Start / End Action Bar + Countdown Banner */}
      <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
        <div className="lc-card-header" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {auction.auctionCode} · {auction.ballType} · Bidding Timer: {auction.countdownSeconds}s/player · Virtual Coins Only
            </span>
            <h2 style={{ margin: '0.15rem 0' }}>{auction.name}</h2>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Squad Rules: {auction.minSquadSize}–{auction.maxSquadSize} players · Playing XI: {auction.playingXISize} · Min Increment: +{minInc.toLocaleString()} coins
            </div>
            {auction.randomCategoryOrder?.length > 0 && (
              <div style={{ fontSize: '0.78rem', color: '#047857', marginTop: '0.25rem', fontWeight: 600 }}>
                <Shuffle size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Random Round Order: {auction.randomCategoryOrder.slice(0, 3).join(' → ')} → Rest
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <StatusBadge status={auction.status} />
            {isOrganizerOrAdmin && ['Draft', 'Registration Open', 'Ready'].includes(auction.status) && (
              <button
                type="button"
                className="lc-btn lc-btn-primary lc-btn-sm"
                disabled={busy}
                onClick={() => handleOrganizerAction('start')}
              >
                <Play size={14} /> Start Auction
              </button>
            )}
            {isOrganizerOrAdmin && auction.status === 'Live' && (
              <button
                type="button"
                className="lc-btn lc-btn-amber lc-btn-sm"
                disabled={busy}
                onClick={() => handleOrganizerAction('pause')}
              >
                Pause
              </button>
            )}
            {isOrganizerOrAdmin && auction.status === 'Paused' && (
              <button
                type="button"
                className="lc-btn lc-btn-primary lc-btn-sm"
                disabled={busy}
                onClick={() => handleOrganizerAction('resume')}
              >
                Resume
              </button>
            )}
            {isOrganizerOrAdmin && !['Completed', 'Canceled'].includes(auction.status) && (
              <button
                type="button"
                className="lc-btn lc-btn-danger lc-btn-sm"
                disabled={busy}
                onClick={() => handleOrganizerAction('end')}
              >
                <Square size={14} /> End Auction
              </button>
            )}
            {user && !isRegisteredInPool && ['Draft', 'Registration Open', 'Ready'].includes(auction.status) && auction.participationRules?.allowSelfRegistration && (
              <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" disabled={busy} onClick={handleSelfRegisterPlayer}>
                Register Myself in Pool
              </button>
            )}
            {isRegisteredInPool && (
              <span className="lc-badge lc-badge-green">You Are In Pool</span>
            )}
          </div>
        </div>

        {/* Scheduled Start Countdown Banner for Registered Players & Teams */}
        {scheduledCountdown && (
          <div
            style={{
              marginTop: '0.75rem',
              padding: '0.75rem 1rem',
              borderRadius: '10px',
              background: scheduledCountdown.elapsed ? '#fffbeb' : '#eff6ff',
              border: `1px solid ${scheduledCountdown.elapsed ? '#fde68a' : '#bfdbfe'}`,
              color: scheduledCountdown.elapsed ? '#92400e' : '#1e3a8a',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
              fontWeight: 700,
              fontSize: '0.9rem'
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Clock size={17} /> {scheduledCountdown.label}
              {auction.scheduledStartTime && (
                <span style={{ fontWeight: 500, fontSize: '0.82rem' }}>
                  ({new Date(auction.scheduledStartTime).toLocaleString()})
                </span>
              )}
            </span>
            <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>
              {enrolledOwnedTeams.length > 0
                ? `Your Team Enrolled (${enrolledOwnedTeams.map((t) => t.shortName || t.name).join(', ')})`
                : isRegisteredInPool
                ? 'Registered Player Notice: Standby for Organizer Start'
                : 'Live Countdown to Auction Opening'}
            </span>
          </div>
        )}

        {/* Team Owner Quick Enroll Banner if they own a team not yet enrolled */}
        {hasRole('TEAM_OWNER') && unenrolledOwnedTeams.length > 0 && ['Draft', 'Registration Open', 'Ready'].includes(auction.status) && (
          <form
            onSubmit={handleRegisterMyTeam}
            style={{
              marginTop: '0.75rem',
              padding: '0.65rem 0.85rem',
              borderRadius: '8px',
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              flexWrap: 'wrap'
            }}
          >
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#065f46' }}>
              Register your team to unlock Team Bidding Desk & Purse ({auction.startingPursePerTeam.toLocaleString()} coins):
            </span>
            <div style={{ display: 'flex', gap: '0.45rem' }}>
              <select className="lc-select" value={enrollMyTeamId} onChange={(e) => setEnrollMyTeamId(e.target.value)} required>
                {unenrolledOwnedTeams.map((t) => (
                  <option key={t._id} value={t._id}>{t.name} ({t.shortName})</option>
                ))}
              </select>
              <button type="submit" className="lc-btn lc-btn-primary lc-btn-sm" disabled={busy}>
                Register My Team
              </button>
            </div>
          </form>
        )}

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.85rem' }}>
          {[
            { key: 'stage', label: 'Live Bidding Stage' },
            ...(hasRole('TEAM_OWNER') ? [{ key: 'desk', label: `Team Bidding Desk (${enrolledOwnedTeams.length})` }] : []),
            { key: 'purses', label: `Teams & Squads (${auction.purses?.length || 0})` },
            { key: 'pool', label: `Players Pool (${auction.playerPool?.length || 0})` },
            ...(hasRole('TEAM_OWNER') || isOrganizerOrAdmin
              ? [{ key: 'transactions', label: `Coin Transactions (${transactions.length})` }]
              : []),
            ...(isOrganizerOrAdmin ? [{ key: 'control', label: 'Organizer Control' }] : [])
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              className={`lc-btn lc-btn-sm ${tab === item.key ? 'lc-btn-primary' : 'lc-btn-secondary'}`}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Hammer Sold / Unsold Celebration Strip */}
      {hammerFlash && (
        <div
          className="lc-card"
          style={{
            marginBottom: '1rem',
            background: hammerFlash.type === 'SOLD' ? '#ecfdf5' : '#fef3c7',
            border: `2px solid ${hammerFlash.type === 'SOLD' ? '#10b981' : '#f59e0b'}`,
            color: hammerFlash.type === 'SOLD' ? '#065f46' : '#92400e',
            fontWeight: 800,
            fontSize: '1rem'
          }}
        >
          {hammerFlash.message}
        </div>
      )}

      {tab === 'stage' && (
        <div className="lc-grid-2">
          {/* Dramatic Stadium Auction Spotlight Card */}
          <div className="lc-card" style={{ padding: 0, overflow: 'hidden' }}>
            {lot?.status === 'Currently Bidding' && lot?.player ? (
              <div>
                <div
                  style={{
                    background: 'linear-gradient(135deg, #07192c 0%, #0f2942 65%, #064e3b 100%)',
                    color: '#fff',
                    padding: '1.25rem'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        padding: '0.28rem 0.7rem',
                        borderRadius: '999px',
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        background: hammerBadge.bg,
                        color: hammerBadge.color,
                        letterSpacing: '0.5px'
                      }}
                    >
                      🔨 {hammerBadge.text}
                    </span>
                    <div
                      style={{
                        padding: '0.45rem 0.9rem',
                        borderRadius: '10px',
                        background: timerSeconds <= 5 ? '#dc2626' : '#059669',
                        color: '#fff',
                        fontWeight: 800,
                        fontSize: '1.25rem'
                      }}
                    >
                      {timerSeconds}s / {auction.countdownSeconds}s
                    </div>
                  </div>

                  {/* Countdown progress bar */}
                  <div style={{ width: '100%', height: 6, background: 'rgba(255,255,255,0.16)', borderRadius: 99, overflow: 'hidden', marginBottom: '1rem' }}>
                    <div
                      style={{
                        width: `${timerPct}%`,
                        height: '100%',
                        background: timerSeconds <= 5 ? '#ef4444' : '#34d399',
                        transition: 'width 0.4s ease'
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
                    <div
                      style={{
                        width: 64,
                        height: 64,
                        borderRadius: '50%',
                        background: 'rgba(255,255,255,0.14)',
                        border: '2px solid #34d399',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1.3rem',
                        fontWeight: 800,
                        flexShrink: 0
                      }}
                    >
                      {getInitials(lot.player.fullName)}
                    </div>
                    <div>
                      <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className="lc-badge lc-badge-amber">{lot.category || lot.profile?.playingRole || 'Player'}</span>
                        {lot.profile?.playerCode && (
                          <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{lot.profile.playerCode}</span>
                        )}
                      </div>
                      <h2 style={{ margin: '0.2rem 0', color: '#fff' }}>{lot.player.fullName}</h2>
                      <div style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>
                        {lot.profile?.battingStyle || 'Batter'} · {lot.profile?.bowlingStyle || 'Bowler'} · {lot.profile?.location || 'Local'}
                      </div>
                    </div>
                  </div>

                  {/* Career Snapshot Bar */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.45rem', background: 'rgba(255,255,255,0.08)', padding: '0.65rem', borderRadius: '8px', marginBottom: '1rem', textAlign: 'center' }}>
                    <div><div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>MATCHES</div><strong>{lot.profile?.stats?.matches || 0}</strong></div>
                    <div><div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>RUNS (HS)</div><strong>{lot.profile?.stats?.runs || 0} ({lot.profile?.stats?.highScore || 0})</strong></div>
                    <div><div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>30s / 50s / 100s</div><strong>{lot.profile?.stats?.thirties || 0} / {lot.profile?.stats?.fifties || 0} / {lot.profile?.stats?.hundreds || 0}</strong></div>
                    <div><div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>WICKETS</div><strong>{lot.profile?.stats?.wickets || 0}</strong></div>
                    <div><div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>POTM / MVP</div><strong>{(lot.profile?.awards?.playerOfTheMatch || 0) + (lot.profile?.awards?.mvp || 0)}</strong></div>
                    <div><div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>APPRECIATIONS</div><strong>{lot.profile?.appreciations?.length || 0}</strong></div>
                  </div>

                  <div style={{ padding: '0.85rem 1rem', borderRadius: '10px', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(52, 211, 153, 0.35)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div>
                        <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                          {lot.highestBidTeam ? 'CURRENT HIGHEST BID' : `OPENING BASE PRICE`}
                        </div>
                        <div style={{ fontSize: '2rem', fontWeight: 800, color: '#fbbf24' }}>
                          {(lot.currentBid || 0).toLocaleString()} <span style={{ fontSize: '0.95rem', color: '#fff' }}>coins</span>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>LEADING FRANCHISE</div>
                        <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#34d399' }}>
                          {lot.highestBidTeam ? `${lot.highestBidTeam.name} (${lot.highestBidTeam.shortName})` : 'Open Floor — Waiting'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ padding: '1rem' }}>
                  {/* Team Owner Quick Bidding Desk on Stage */}
                  {canBid && auction.status === 'Live' && (
                    <div style={{ border: '2px solid #059669', borderRadius: '10px', padding: '0.95rem', background: '#f0fdf4', marginBottom: isOrganizerOrAdmin ? '0.9rem' : 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
                        <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#065f46' }}>
                          <Gavel size={16} /> Team Owner Bidding Desk
                        </strong>
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <span className="lc-badge lc-badge-amber">
                            Timer: {timerSeconds}s left
                          </span>
                          {activeBidPurse && (
                            <span className="lc-badge lc-badge-green">
                              Remaining Purse: {activeBidPurse.remainingCoins.toLocaleString()} coins · Squad: {activeBidPurse.playersBought?.length || 0}/{auction.maxSquadSize}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="lc-grid-2" style={{ marginBottom: '0.65rem', alignItems: 'end' }}>
                        <div className="lc-field" style={{ marginBottom: 0 }}>
                          <label className="lc-label">Your Team</label>
                          <select className="lc-select" value={activeBidTeamId} onChange={(e) => setBidTeamId(e.target.value)}>
                            {enrolledOwnedTeams.map((t) => (
                              <option key={t._id} value={t._id}>{t.name} ({t.shortName})</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          {myTeamCurrentlyLeading ? (
                            <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#047857', padding: '0.45rem 0' }}>
                              ✓ Leading Bid — Your team holds the top bid!
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="lc-btn lc-btn-primary"
                              style={{ width: '100%' }}
                              disabled={busy}
                              onClick={() => handlePlaceBid(minNextBid)}
                            >
                              <Gavel size={16} /> Place Bid ({minNextBid.toLocaleString()} coins)
                            </button>
                          )}
                        </div>
                      </div>

                      {activeBidPurse && (
                        <div style={{ paddingTop: '0.55rem', borderTop: '1px solid #bbf7d0', fontSize: '0.82rem', color: '#065f46' }}>
                          <strong>My Team Roster ({activeBidPurse.playersBought?.length || 0}):</strong>{' '}
                          {activeBidPurse.playersBought?.length
                            ? activeBidPurse.playersBought.map((b) => `${b.player?.fullName || 'Player'} (${b.price.toLocaleString()})`).join(', ')
                            : 'No players bought yet'}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Organizer Live Hammer Actions */}
                  {isOrganizerOrAdmin && auction.status === 'Live' && (
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" disabled={busy || !lot.highestBidTeam} onClick={() => handleOrganizerAction('sell')}>
                        🔨 Hammer Sold & Add to Team!
                      </button>
                      <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" disabled={busy} onClick={() => handleOrganizerAction('unsold')}>
                        Mark Unsold
                      </button>
                    </div>
                  )}

                  {!canBid && (
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', margin: '0.5rem 0 0' }}>
                      Spectator / Player view mode. Only authorized owners of enrolled teams may place bids from their Team Desk.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ padding: '1.5rem' }}>
                <h3>Auction Stage Ready</h3>
                <p style={{ color: 'var(--text-secondary)' }}>
                  {['Draft', 'Registration Open', 'Ready'].includes(auction.status)
                    ? 'Organizer can click "Start Auction" to launch live random player bidding (Batsman / All-Rounder / Bowler).'
                    : auction.status === 'Completed'
                    ? 'This auction has completed. Inspect team purses, acquired squads, and virtual coin transactions.'
                    : 'No player currently on the gavel stage. Draw the next random player from Batsman, All-Rounder & Bowler buckets!'}
                </p>

                {isOrganizerOrAdmin && ['Draft', 'Registration Open', 'Ready'].includes(auction.status) && (
                  <button
                    type="button"
                    className="lc-btn lc-btn-primary"
                    disabled={busy}
                    onClick={() => handleOrganizerAction('start')}
                  >
                    <Play size={16} /> Start Auction & Draw Random Player
                  </button>
                )}

                {isOrganizerOrAdmin && auction.status === 'Live' && (
                  <button
                    type="button"
                    className="lc-btn lc-btn-primary"
                    disabled={busy}
                    onClick={() => handleOrganizerAction('next-player')}
                  >
                    <Shuffle size={16} /> Draw Next Random Player (Batsman / All-Rounder / Bowler)
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right Side: Live Bids Feed & Live Franchise War-Room Purses */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="lc-card">
              <h3>Live Franchise War Rooms</h3>
              {(auction.purses || []).length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No teams enrolled yet.</p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.6rem' }}>
                  {auction.purses.map((p) => {
                    const isLeader =
                      lot?.highestBidTeam && String(lot.highestBidTeam._id || lot.highestBidTeam) === String(p.team?._id || p.team);
                    return (
                      <div
                        key={p._id}
                        style={{
                          padding: '0.65rem',
                          borderRadius: '10px',
                          border: `1.5px solid ${isLeader ? '#10b981' : 'var(--border-color)'}`,
                          background: isLeader ? '#ecfdf5' : '#fff'
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{p.team?.name}</div>
                        <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#047857' }}>
                          {p.remainingCoins.toLocaleString()} coins left
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          Squad Bought: {p.playersBought?.length || 0}/{auction.maxSquadSize}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lc-card">
              <h3>Recent Bids Feed</h3>
              {(auction.recentBids || []).length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No bids recorded yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {auction.recentBids.slice(0, 12).map((b, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '0.5rem 0.7rem',
                        borderRadius: '8px',
                        border: '1px solid var(--border-color)',
                        fontSize: '0.86rem'
                      }}
                    >
                      <span>
                        <strong>{b.team?.name || 'Team'}</strong> bid for {b.player?.fullName || 'Player'}
                      </span>
                      <strong style={{ color: 'var(--brand-primary)' }}>{b.amount.toLocaleString()} coins</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Team Owner Desk Tab */}
      {tab === 'desk' && hasRole('TEAM_OWNER') && (
        <div className="lc-grid-2">
          {enrolledOwnedTeams.length === 0 ? (
            <div className="lc-card">
              <h3>Your Team Desk</h3>
              <p style={{ color: 'var(--text-secondary)' }}>
                None of your teams are registered in this auction yet. Enroll a team above to start bidding and building your squad!
              </p>
            </div>
          ) : (
            enrolledOwnedTeams.map((tm) => {
              const purse = (auction.purses || []).find((p) => String(p.team?._id || p.team) === String(tm._id));
              return (
                <div key={tm._id} className="lc-card">
                  <div className="lc-card-header">
                    <div>
                      <h3>{tm.name} ({tm.shortName}) — Owner Desk</h3>
                      <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        Squad Capacity: {purse?.playersBought?.length || 0} / {auction.maxSquadSize}
                      </span>
                    </div>
                    <Link to={`/teams/${tm._id}`} className="lc-btn lc-btn-primary lc-btn-sm">
                      <Users size={14} /> Open Team Roster
                    </Link>
                  </div>

                  {purse && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.5rem', marginBottom: '1rem' }}>
                      <div style={{ padding: '0.65rem', background: '#ecfdf5', borderRadius: '8px' }}>
                        <div style={{ fontSize: '0.72rem', color: '#065f46' }}>REMAINING</div>
                        <strong style={{ fontSize: '1.1rem', color: '#047857' }}>{purse.remainingCoins.toLocaleString()}</strong>
                      </div>
                      <div style={{ padding: '0.65rem', background: '#f8fafc', borderRadius: '8px' }}>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>INITIAL</div>
                        <strong style={{ fontSize: '1.1rem' }}>{purse.initialCoins.toLocaleString()}</strong>
                      </div>
                      <div style={{ padding: '0.65rem', background: '#fffbeb', borderRadius: '8px' }}>
                        <div style={{ fontSize: '0.72rem', color: '#92400e' }}>SPENT</div>
                        <strong style={{ fontSize: '1.1rem', color: '#b45309' }}>{purse.totalSpent.toLocaleString()}</strong>
                      </div>
                    </div>
                  )}

                  {lot?.status === 'Currently Bidding' && auction.status === 'Live' ? (
                    <div style={{ padding: '0.85rem', borderRadius: '8px', background: '#eff6ff', border: '1px solid #bfdbfe', marginBottom: '1rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.45rem' }}>
                        <strong>
                          On Stage: {lot.player?.fullName} ({lot.category}) · Current Bid: {(lot.currentBid || 0).toLocaleString()} coins
                        </strong>
                        <span className="lc-badge lc-badge-amber">Timer: {timerSeconds}s left</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.35rem', background: '#fff', border: '1px solid var(--border-color)', borderRadius: 6, padding: '0.45rem', marginBottom: '0.6rem', fontSize: '0.78rem', textAlign: 'center' }}>
                        <div><span style={{ color: 'var(--text-muted)' }}>M</span> <strong>{lot.profile?.stats?.matches || 0}</strong></div>
                        <div><span style={{ color: 'var(--text-muted)' }}>Runs</span> <strong>{lot.profile?.stats?.runs || 0} (HS {lot.profile?.stats?.highScore || 0})</strong></div>
                        <div><span style={{ color: 'var(--text-muted)' }}>50s/100s</span> <strong>{lot.profile?.stats?.fifties || 0}/{lot.profile?.stats?.hundreds || 0}</strong></div>
                        <div><span style={{ color: 'var(--text-muted)' }}>Wkts</span> <strong>{lot.profile?.stats?.wickets || 0}</strong></div>
                      </div>
                      <button
                        type="button"
                        className="lc-btn lc-btn-primary lc-btn-sm"
                        disabled={busy || String(lot.highestBidTeam?._id || lot.highestBidTeam) === String(tm._id)}
                        onClick={async () => {
                          setBidTeamId(tm._id);
                          setBusy(true);
                          try {
                            const r = await api.post(`/auctions/${id}/bids`, { teamId: tm._id, amount: minNextBid });
                            showToast(r.data.message);
                            await loadAuction();
                          } catch (err) {
                            showToast(err.message, 'error');
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        <Coins size={14} /> Place Bid ({minNextBid.toLocaleString()} coins)
                      </button>
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
                      {auction.status === 'Live' ? 'Waiting for next player lot...' : `Auction Status: ${auction.status}`}
                    </div>
                  )}

                  <h4 style={{ fontSize: '0.9rem', marginBottom: '0.45rem' }}>
                    Acquired Players (Added Immediately to {tm.shortName})
                  </h4>
                  {(purse?.playersBought || []).length === 0 ? (
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No players bought yet in this auction.</p>
                  ) : (
                    <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.86rem' }}>
                      {purse.playersBought.map((b, idx) => (
                        <li key={idx}>
                          <strong>{b.player?.fullName || 'Player'}</strong> ({b.profile?.playingRole || 'Player'}) —{' '}
                          <span style={{ color: '#047857', fontWeight: 700 }}>{b.price.toLocaleString()} coins</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'purses' && (
        <div className="lc-grid-2">
          {(auction.purses || []).map((p) => (
            <div key={p._id} className="lc-card">
              <div className="lc-card-header">
                <div>
                  <strong>{p.team?.name} ({p.team?.shortName})</strong>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    Total Team Roster Members: {p.team?.players?.length || 0}
                  </div>
                </div>
                <span className="lc-badge lc-badge-green">{p.remainingCoins.toLocaleString()} coins left</span>
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
                Initial: {p.initialCoins.toLocaleString()} · Spent: {p.totalSpent.toLocaleString()} · Bought Here: {p.playersBought?.length || 0}/{auction.maxSquadSize}
              </div>
              {(p.playersBought || []).length === 0 ? (
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No players acquired yet.</div>
              ) : (
                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.86rem' }}>
                  {p.playersBought.map((b, idx) => (
                    <li key={idx}>
                      {b.player?.fullName || 'Player'} ({b.profile?.playingRole || 'Player'}) — <strong>{b.price.toLocaleString()} coins</strong>
                    </li>
                  ))}
                </ul>
              )}
              {p.team?._id && (
                <Link to={`/teams/${p.team._id}`} className="lc-btn lc-btn-secondary lc-btn-sm" style={{ marginTop: '0.75rem' }}>
                  View Live Team Roster →
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'pool' && (
        <div className="lc-card">
          <h3>Auction Player Pool ({auction.playerPool?.length || 0})</h3>
          <div className="lc-table-wrap">
            <table className="lc-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Category / Role</th>
                  <th>Career Stats</th>
                  <th>Base Price</th>
                  <th>Status</th>
                  <th>Sold To / Price</th>
                  {isOrganizerOrAdmin && <th>Organizer Action</th>}
                </tr>
              </thead>
              <tbody>
                {(auction.playerPool || []).map((entry, idx) => {
                  const pUid = entry.player?._id || entry.player;
                  const ps = entry.profile?.stats || {};
                  return (
                    <tr key={idx}>
                      <td><strong>{entry.player?.fullName || 'Player'}</strong></td>
                      <td>{entry.profile?.playingRole || entry.category}</td>
                      <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        M: {ps.matches || 0} · R: {ps.runs || 0} (HS {ps.highScore || 0}, 30s:{ps.thirties || 0}/50s:{ps.fifties || 0}/100s:{ps.hundreds || 0}) · W: {ps.wickets || 0}
                      </td>
                      <td>{entry.basePrice.toLocaleString()} coins</td>
                      <td><StatusBadge status={entry.status} /></td>
                      <td>
                        {entry.status === 'Sold'
                          ? `${entry.soldToTeam?.name || 'Team'} (${entry.soldPrice.toLocaleString()} coins)`
                          : '—'}
                      </td>
                      {isOrganizerOrAdmin && (
                        <td>
                          {['Registered', 'Available', 'Re-auction Eligible'].includes(entry.status) &&
                            auction.status === 'Live' && (
                              <button
                                type="button"
                                className="lc-btn lc-btn-primary lc-btn-sm"
                                disabled={busy}
                                onClick={() => handleOrganizerAction('select-player', { playerId: pUid })}
                              >
                                Bring to Stage
                              </button>
                            )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'transactions' && (
        <div className="lc-card">
          <h3>Virtual Coin Transaction Ledger</h3>
          <div className="lc-table-wrap">
            <table className="lc-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Team</th>
                  <th>Player</th>
                  <th>Amount</th>
                  <th>Balance Before → After</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr key={tx._id}>
                    <td>{new Date(tx.createdAt).toLocaleString()}</td>
                    <td><StatusBadge status={tx.transactionType} /></td>
                    <td><strong>{tx.team?.name}</strong></td>
                    <td>{tx.player?.fullName || '—'}</td>
                    <td><strong>{tx.amount.toLocaleString()}</strong></td>
                    <td>{tx.balanceBefore.toLocaleString()} → {tx.balanceAfter.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'control' && isOrganizerOrAdmin && (
        <div className="lc-grid-2">
          <div className="lc-card">
            <h3>Live Auction Controls</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
              {['Draft', 'Registration Open', 'Ready'].includes(auction.status) && (
                <button type="button" className="lc-btn lc-btn-primary" disabled={busy} onClick={() => handleOrganizerAction('start')}>
                  <Play size={15} /> Start Auction (Random Batsman / All-Rounder / Bowler)
                </button>
              )}
              {auction.status === 'Live' && (
                <>
                  {lot?.status !== 'Currently Bidding' && (
                    <button type="button" className="lc-btn lc-btn-primary" disabled={busy} onClick={() => handleOrganizerAction('next-player')}>
                      <Shuffle size={15} /> Next Random Player
                    </button>
                  )}
                  <button type="button" className="lc-btn lc-btn-amber" disabled={busy} onClick={() => handleOrganizerAction('pause')}>
                    Pause Auction
                  </button>
                </>
              )}
              {auction.status === 'Paused' && (
                <button type="button" className="lc-btn lc-btn-primary" disabled={busy} onClick={() => handleOrganizerAction('resume')}>
                  Resume Auction
                </button>
              )}
              {lot?.status === 'Currently Bidding' && (
                <>
                  <button type="button" className="lc-btn lc-btn-primary" disabled={busy || !lot.highestBidTeam} onClick={() => handleOrganizerAction('sell')}>
                    Confirm Sale (Hammer Sold!)
                  </button>
                  <button type="button" className="lc-btn lc-btn-danger" disabled={busy} onClick={() => handleOrganizerAction('unsold')}>
                    Mark Unsold
                  </button>
                </>
              )}
              {!['Completed', 'Canceled'].includes(auction.status) && (
                <button type="button" className="lc-btn lc-btn-danger" disabled={busy} onClick={() => handleOrganizerAction('end')}>
                  <Square size={15} /> End Auction
                </button>
              )}
            </div>

            {/* Organizer Player Bidding Timer Control (Min 5s - Max 30s) */}
            {!['Completed', 'Canceled'].includes(auction.status) && (
              <form onSubmit={handleSaveTimerSettings} style={{ padding: '0.85rem', background: '#f8fafc', borderRadius: '10px', marginBottom: '1rem' }}>
                <strong style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.9rem' }}>
                  Bidding Time per Player: {timerEditSeconds}s (Min 5s – Max 30s)
                </strong>
                <input
                  type="range"
                  min={5}
                  max={30}
                  value={timerEditSeconds}
                  onChange={(e) => setTimerEditSeconds(Number(e.target.value))}
                  style={{ width: '100%', marginBottom: '0.45rem' }}
                />
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.55rem' }}>
                  {BID_TIMER_PRESETS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`lc-btn lc-btn-sm ${Number(timerEditSeconds) === s ? 'lc-btn-primary' : 'lc-btn-secondary'}`}
                      onClick={() => setTimerEditSeconds(s)}
                    >
                      {s}s
                    </button>
                  ))}
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem', marginBottom: '0.5rem' }}>
                  <input type="checkbox" checked={autoAdvanceEdit} onChange={(e) => setAutoAdvanceEdit(e.target.checked)} />
                  Auto-advance to next random player when countdown hits 0s
                </label>
                <button type="submit" className="lc-btn lc-btn-secondary lc-btn-sm" disabled={busy}>
                  Update Timer Settings
                </button>
              </form>
            )}

            <h4>Add Team / Adjust Virtual Purse</h4>
            <form onSubmit={handleAddTeamToAuction} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <select className="lc-select" value={addTeamId} onChange={(e) => setAddTeamId(e.target.value)} required>
                <option value="">Select Team</option>
                {allTeams.map((tm) => (
                  <option key={tm._id} value={tm._id}>{tm.name}</option>
                ))}
              </select>
              <input
                type="number"
                className="lc-input"
                placeholder={`Purse (${auction.startingPursePerTeam})`}
                value={addCustomPurse}
                onChange={(e) => setAddCustomPurse(e.target.value)}
              />
              <button type="submit" className="lc-btn lc-btn-secondary" disabled={busy}>Assign Purse</button>
            </form>
          </div>

          <div className="lc-card">
            <h3>Add Player to Auction Pool</h3>
            <form onSubmit={handleAddPoolPlayer}>
              <div className="lc-field">
                <label className="lc-label">Select Registered Player</label>
                <select className="lc-select" value={addPlayerId} onChange={(e) => setAddPlayerId(e.target.value)}>
                  <option value="">Select Player from List...</option>
                  {allPlayers.map((p) => (
                    <option key={p._id} value={p.user}>{p.fullName} ({p.playingRole})</option>
                  ))}
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Or Add by Registered Mobile Number</label>
                <input
                  type="tel"
                  className="lc-input"
                  value={addPlayerPhone}
                  onChange={(e) => setAddPlayerPhone(e.target.value)}
                  placeholder="Enter player's registered phone"
                />
              </div>
              <div className="lc-field">
                <label className="lc-label">Base Price (min {auction.minPlayerBasePrice})</label>
                <input
                  type="number"
                  className="lc-input"
                  value={addBasePrice}
                  onChange={(e) => setAddBasePrice(e.target.value)}
                  placeholder={String(auction.minPlayerBasePrice)}
                />
              </div>
              <button type="submit" className="lc-btn lc-btn-primary" disabled={busy}>Add to Pool</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
