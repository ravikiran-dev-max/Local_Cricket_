import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  Award,
  CheckCircle2,
  Phone,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import StatusBadge from '../components/StatusBadge';
import { SkeletonTable } from '../components/SkeletonLoader';

const MIN_TEAM_MEMBERS = 8;

function formatStrikeRate(runs, balls) {
  if (!balls) return '0.0';
  return ((runs / balls) * 100).toFixed(1);
}

function formatEconomy(runs, balls) {
  if (!balls) return '0.00';
  return (runs / (balls / 6)).toFixed(2);
}

function getBallPillClass(ball) {
  if (ball.isWicket) return 'wicket';
  if (ball.extraType && ball.extraType !== 'NONE') return 'extra';
  if (ball.runsScored === 6) return 'six';
  if (ball.runsScored === 4) return 'four';
  if (ball.runsScored > 0) return 'run';
  return '';
}

function getBallPillLabel(ball) {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'WIDE') return ball.extraRuns > 1 ? `WD+${ball.extraRuns - 1}` : 'WD';
  if (ball.extraType === 'NO_BALL') {
    const totalBat = (ball.runsScored || 0) + Math.max(0, (ball.extraRuns || 1) - 1);
    return totalBat > 0 ? `NB+${totalBat}` : 'NB';
  }
  if (ball.extraType === 'BYE') return `B${ball.extraRuns || ball.runsScored || 1}`;
  if (ball.extraType === 'LEG_BYE') return `LB${ball.extraRuns || ball.runsScored || 1}`;
  return String(ball.runsScored ?? 0);
}

function extractId(val) {
  if (!val) return '';
  return String(val._id || val);
}

export default function MatchDetailsPage() {
  const { id } = useParams();
  const { user, hasRole } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();

  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('live');
  const [busy, setBusy] = useState(false);
  const [liveShoutout, setLiveShoutout] = useState(null);

  // Toss & initial opening players
  const [tossSide, setTossSide] = useState('teamA');
  const [tossDecision, setTossDecision] = useState('Bat');
  const [strikerId, setStrikerId] = useState('');
  const [nonStrikerId, setNonStrikerId] = useState('');
  const [bowlerId, setBowlerId] = useState('');

  // Registered mobile quick-add & officials assignment
  const [rosterSide, setRosterSide] = useState('teamA');
  const [rosterPhone, setRosterPhone] = useState('');
  const [rosterRoleTag, setRosterRoleTag] = useState('PLAYER');
  const [lookupPreview, setLookupPreview] = useState(null);

  const [officialForm, setOfficialForm] = useState({
    role: 'UMPIRE',
    side: 'teamA',
    phone: ''
  });

  // Modals for Change Crease Players, Bowler Over Change & Wicket
  const [showPlayersModal, setShowPlayersModal] = useState(false);
  const [creaseForm, setCreaseForm] = useState({
    strikerId: '',
    nonStrikerId: '',
    bowlerId: '',
    strikerName: '',
    nonStrikerName: '',
    bowlerName: ''
  });
  const [nextBowlerSelectId, setNextBowlerSelectId] = useState('');
  const [showWicketModal, setShowWicketModal] = useState(false);
  const [wicketForm, setWicketForm] = useState({
    wicketType: 'Caught',
    dismissedSide: 'striker',
    nextBatsmanId: '',
    nextBatsmanName: ''
  });

  // 2nd innings starter selectors
  const [inn2Form, setInn2Form] = useState({
    strikerId: '',
    nonStrikerId: '',
    bowlerId: ''
  });

  // Match Post-Completion Award Tags
  const [awardsForm, setAwardsForm] = useState({
    playerOfTheMatch: '',
    bestPlayer: '',
    bestBowler: '',
    bestBatsman: '',
    mvp: ''
  });

  const loadMatch = async () => {
    try {
      const res = await api.get(`/matches/${id}`);
      const m = res.data.match;
      setMatch(m);
      if (m?.awards) {
        setAwardsForm({
          playerOfTheMatch: extractId(m.awards.playerOfTheMatch),
          bestPlayer: extractId(m.awards.bestPlayer),
          bestBowler: extractId(m.awards.bestBowler),
          bestBatsman: extractId(m.awards.bestBatsman),
          mvp: extractId(m.awards.mvp)
        });
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatch();
  }, [id]);

  useEffect(() => {
    if (!socket) return;
    socket.emit('match:join', { matchId: id });
    const onMatchUpdate = (updated) => {
      if (String(updated._id) === String(id)) {
        loadMatch();
      }
    };
    const onMilestone = (payload) => {
      if (String(payload.matchId) === String(id)) {
        setLiveShoutout(payload);
        setTimeout(() => setLiveShoutout(null), 9000);
      }
    };
    socket.on('match:updated', onMatchUpdate);
    socket.on('match:milestoneShoutout', onMilestone);
    return () => {
      socket.emit('match:leave', { matchId: id });
      socket.off('match:updated', onMatchUpdate);
      socket.off('match:milestoneShoutout', onMilestone);
    };
  }, [socket, id]);

  if (loading) return <SkeletonTable rows={6} />;
  if (!match) return <div className="lc-card">Match not found.</div>;

  const uid = extractId(user?._id);

  // Strictly ONLY Match Captain, Vice-Captain (VC), or assigned Umpire can score
  const authorizedScorerIds = new Set(
    [
      extractId(match.captains?.teamA),
      extractId(match.captains?.teamB),
      extractId(match.viceCaptains?.teamA),
      extractId(match.viceCaptains?.teamB),
      extractId(match.teamA?.captain),
      extractId(match.teamB?.captain),
      extractId(match.teamA?.viceCaptain),
      extractId(match.teamB?.viceCaptain),
      ...(match.umpires || []).map(extractId)
    ].filter(Boolean)
  );
  const canScoreMatch = Boolean(uid && authorizedScorerIds.has(uid));

  const canManageRosterOrOfficials =
    canScoreMatch ||
    Boolean(
      user &&
        (extractId(match.organizer) === uid ||
          extractId(match.teamA?.owner) === uid ||
          extractId(match.teamB?.owner) === uid ||
          hasRole('SUPER_ADMIN'))
    );

  const teamALabel = match.teamA?.name || match.teamAName || 'Side A';
  const teamBLabel = match.teamB?.name || match.teamBName || 'Side B';

  // Unique registered options per side
  const dedupePlayers = (list) => {
    const map = new Map();
    for (const item of list) {
      if (item.id && !map.has(String(item.id))) {
        map.set(String(item.id), item);
      }
    }
    return [...map.values()];
  };

  const sideAOptions = dedupePlayers(
    match.isIndividual
      ? [
          ...(match.individualRoster?.teamA || [])
            .filter((p) => p.user)
            .map((p) => ({
              id: extractId(p.user),
              name: p.user?.fullName || p.name
            })),
          ...(match.squads?.teamA || []).map((p) => ({ id: extractId(p), name: p.fullName }))
        ]
      : [
          ...(match.squads?.teamA || []).map((p) => ({ id: extractId(p), name: p.fullName })),
          ...(match.teamA?.players || []).map((p) => ({ id: extractId(p), name: p.fullName }))
        ]
  );

  const sideBOptions = dedupePlayers(
    match.isIndividual
      ? [
          ...(match.individualRoster?.teamB || [])
            .filter((p) => p.user)
            .map((p) => ({
              id: extractId(p.user),
              name: p.user?.fullName || p.name
            })),
          ...(match.squads?.teamB || []).map((p) => ({ id: extractId(p), name: p.fullName }))
        ]
      : [
          ...(match.squads?.teamB || []).map((p) => ({ id: extractId(p), name: p.fullName })),
          ...(match.teamB?.players || []).map((p) => ({ id: extractId(p), name: p.fullName }))
        ]
  );

  const teamAMemberCount = sideAOptions.length;
  const teamBMemberCount = sideBOptions.length;
  const meetsMinMembers = teamAMemberCount >= MIN_TEAM_MEMBERS && teamBMemberCount >= MIN_TEAM_MEMBERS;

  // Pre-match toss derived batting/bowling sides
  const preMatchBatSide =
    tossDecision === 'Bat' ? tossSide : tossSide === 'teamA' ? 'teamB' : 'teamA';
  const preMatchBattingOptions = preMatchBatSide === 'teamA' ? sideAOptions : sideBOptions;
  const preMatchBowlingOptions = preMatchBatSide === 'teamA' ? sideBOptions : sideAOptions;

  const currentInningsObj =
    match.innings?.find((i) => i.inningsNumber === match.currentInnings) ||
    match.innings?.[match.innings.length - 1] ||
    null;

  // Strictly scope batting vs bowling options to current innings sides
  const battingOptions =
    currentInningsObj?.battingSide === 'teamB'
      ? sideBOptions
      : currentInningsObj?.battingSide === 'teamA'
      ? sideAOptions
      : preMatchBattingOptions;
  const bowlingOptions =
    currentInningsObj?.battingSide === 'teamB'
      ? sideAOptions
      : currentInningsObj?.battingSide === 'teamA'
      ? sideBOptions
      : preMatchBowlingOptions;

  // Filter 2nd innings batting/bowling options
  const inn1BatSide = match.innings?.[0]?.battingSide || 'teamA';
  const inn2BatOptions = inn1BatSide === 'teamA' ? sideBOptions : sideAOptions;
  const inn2BowlOptions = inn1BatSide === 'teamA' ? sideAOptions : sideBOptions;

  const needsBowlerChange = Boolean(
    match.status === 'Live' && currentInningsObj && currentInningsObj.needsBowlerChange
  );
  const lastOverBowlerId = extractId(currentInningsObj?.lastOverBowler);

  const activeStrikerDisplay =
    currentInningsObj?.striker?.fullName || currentInningsObj?.strikerName || 'Select Striker';
  const activeNonStrikerDisplay =
    currentInningsObj?.nonStriker?.fullName || currentInningsObj?.nonStrikerName || 'Select Non-Striker';
  const activeBowlerDisplay =
    currentInningsObj?.currentBowler?.fullName || currentInningsObj?.currentBowlerName || 'Select Bowler';

  const findBatStat = (playerId, playerName) => {
    if (!currentInningsObj?.battingStats) return null;
    return currentInningsObj.battingStats.find(
      (b) =>
        (playerId && (b.player?._id || b.player) && String(b.player?._id || b.player) === String(playerId)) ||
        (playerName && b.playerName && b.playerName.toLowerCase() === playerName.toLowerCase())
    );
  };

  const findBowlStat = (playerId, playerName) => {
    if (!currentInningsObj?.bowlingStats) return null;
    return currentInningsObj.bowlingStats.find(
      (b) =>
        (playerId && (b.player?._id || b.player) && String(b.player?._id || b.player) === String(playerId)) ||
        (playerName && b.playerName && b.playerName.toLowerCase() === playerName.toLowerCase())
    );
  };

  const strikerStat = findBatStat(extractId(currentInningsObj?.striker), currentInningsObj?.strikerName);
  const nonStrikerStat = findBatStat(extractId(currentInningsObj?.nonStriker), currentInningsObj?.nonStrikerName);
  const bowlerStat = findBowlStat(extractId(currentInningsObj?.currentBowler), currentInningsObj?.currentBowlerName);

  const crr =
    currentInningsObj && currentInningsObj.balls > 0
      ? (currentInningsObj.totalRuns / (currentInningsObj.balls / 6)).toFixed(2)
      : '0.00';

  let chaseInfo = null;
  if (match.currentInnings === 2 && match.innings?.length >= 2) {
    const target = match.innings[0].totalRuns + 1;
    const runsNeeded = Math.max(0, target - match.innings[1].totalRuns);
    const ballsRemaining = Math.max(0, match.oversPerSide * 6 - match.innings[1].balls);
    const rrr = ballsRemaining > 0 ? (runsNeeded / (ballsRemaining / 6)).toFixed(2) : '—';
    chaseInfo = { target, runsNeeded, ballsRemaining, rrr };
  }

  const handleLookupPhone = async () => {
    if (!rosterPhone.trim()) return;
    try {
      const res = await api.get(`/players/lookup-phone?phone=${encodeURIComponent(rosterPhone.trim())}`);
      setLookupPreview(res.data.player);
    } catch (err) {
      setLookupPreview(null);
      showToast(err.message, 'error');
    }
  };

  const handleAddPlayerByPhone = async (e) => {
    e.preventDefault();
    if (!rosterPhone.trim()) return;
    setBusy(true);
    try {
      const res = await api.post(`/matches/${id}/roster`, {
        side: rosterSide,
        phone: rosterPhone.trim(),
        roleTag: rosterRoleTag
      });
      showToast(res.data.message);
      setRosterPhone('');
      setLookupPreview(null);
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignOfficial = async (e) => {
    e.preventDefault();
    if (!officialForm.phone.trim()) return;
    setBusy(true);
    try {
      const res = await api.patch(`/matches/${id}/officials`, officialForm);
      showToast(res.data.message);
      setOfficialForm((f) => ({ ...f, phone: '' }));
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStartMatch = async (e) => {
    e.preventDefault();
    if (!meetsMinMembers) {
      showToast(
        `Minimum ${MIN_TEAM_MEMBERS} registered players required per team before starting.`,
        'error'
      );
      return;
    }
    setBusy(true);
    try {
      const chosenStriker = preMatchBattingOptions.find((p) => p.id === strikerId);
      const chosenNonStriker = preMatchBattingOptions.find((p) => p.id === nonStrikerId);
      const chosenBowler = preMatchBowlingOptions.find((p) => p.id === bowlerId);
      await api.post(`/matches/${id}/start`, {
        tossWinnerSide: tossSide,
        tossWinnerTeamId: tossSide === 'teamA' ? match.teamA?._id : match.teamB?._id,
        decision: tossDecision,
        strikerId: strikerId || undefined,
        nonStrikerId: nonStrikerId || undefined,
        bowlerId: bowlerId || undefined,
        strikerName: chosenStriker?.name,
        nonStrikerName: chosenNonStriker?.name,
        bowlerName: chosenBowler?.name
      });
      showToast('Match is now Live!');
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleScoreBall = async ({
    runsScored = 0,
    extraType = 'NONE',
    extraRuns = 0,
    isWicket = false,
    wicketType = '',
    dismissedPlayerId = undefined,
    dismissedPlayerName = undefined,
    nextBatsmanId = undefined,
    nextBatsmanName = undefined
  }) => {
    if (needsBowlerChange) {
      showToast('1 over completed! Select a new bowler from the bowling team first.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post(`/matches/${id}/ball`, {
        runsScored,
        extraType,
        extraRuns,
        isWicket,
        wicketType,
        dismissedPlayerId,
        dismissedPlayerName,
        nextBatsmanId,
        nextBatsmanName
      });
      if (res.data.newMilestones?.length > 0) {
        const ms = res.data.newMilestones[res.data.newMilestones.length - 1];
        setLiveShoutout(ms);
        showToast(`🔥 SHOUT-OUT: ${ms.label}`);
      }
      if (res.data.match?.status === 'Completed') {
        showToast(`🏆 MATCH WON! ${res.data.match.result?.summary || 'Live stopped.'}`);
      }
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyNewBowler = async (e) => {
    e.preventDefault();
    const chosen = bowlingOptions.find((p) => p.id === nextBowlerSelectId);
    if (!chosen) return;
    setBusy(true);
    try {
      await api.post(`/matches/${id}/set-players`, {
        bowlerId: chosen.id,
        bowlerName: chosen.name
      });
      showToast(`New bowler set: ${chosen.name}`);
      setNextBowlerSelectId('');
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSwapStrike = async () => {
    setBusy(true);
    try {
      await api.post(`/matches/${id}/swap-strike`);
      showToast('Strike swapped!');
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUndoBall = async () => {
    setBusy(true);
    try {
      await api.post(`/matches/${id}/undo-ball`);
      showToast('Last delivery reverted.');
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const openPlayersModal = () => {
    setCreaseForm({
      strikerId: extractId(currentInningsObj?.striker),
      nonStrikerId: extractId(currentInningsObj?.nonStriker),
      bowlerId: extractId(currentInningsObj?.currentBowler),
      strikerName: currentInningsObj?.striker?.fullName || currentInningsObj?.strikerName || '',
      nonStrikerName: currentInningsObj?.nonStriker?.fullName || currentInningsObj?.nonStrikerName || '',
      bowlerName: currentInningsObj?.currentBowler?.fullName || currentInningsObj?.currentBowlerName || ''
    });
    setShowPlayersModal(true);
  };

  const handleSaveCreasePlayers = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const sObj = battingOptions.find((p) => p.id === creaseForm.strikerId);
      const nsObj = battingOptions.find((p) => p.id === creaseForm.nonStrikerId);
      const bObj = bowlingOptions.find((p) => p.id === creaseForm.bowlerId);
      await api.post(`/matches/${id}/set-players`, {
        strikerId: creaseForm.strikerId || null,
        strikerName: sObj?.name || creaseForm.strikerName,
        nonStrikerId: creaseForm.nonStrikerId || null,
        nonStrikerName: nsObj?.name || creaseForm.nonStrikerName,
        bowlerId: creaseForm.bowlerId || null,
        bowlerName: bObj?.name || creaseForm.bowlerName
      });
      showToast('Batting & bowling players updated.');
      setShowPlayersModal(false);
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitWicket = async (e) => {
    e.preventDefault();
    const isStrikerOut = wicketForm.dismissedSide === 'striker';
    const outId = isStrikerOut
      ? extractId(currentInningsObj?.striker)
      : extractId(currentInningsObj?.nonStriker);
    const outName = isStrikerOut ? activeStrikerDisplay : activeNonStrikerDisplay;
    const nextBatter = battingOptions.find((p) => p.id === wicketForm.nextBatsmanId);

    await handleScoreBall({
      runsScored: 0,
      extraType: 'NONE',
      isWicket: true,
      wicketType: wicketForm.wicketType,
      dismissedPlayerId: outId || undefined,
      dismissedPlayerName: outName || undefined,
      nextBatsmanId: wicketForm.nextBatsmanId || undefined,
      nextBatsmanName: nextBatter?.name || undefined
    });
    setShowWicketModal(false);
    setWicketForm({ wicketType: 'Caught', dismissedSide: 'striker', nextBatsmanId: '', nextBatsmanName: '' });
  };

  const handleStartSecondInnings = async () => {
    setBusy(true);
    try {
      const sObj = inn2BatOptions.find((p) => p.id === inn2Form.strikerId) || inn2BatOptions[0];
      const nsObj = inn2BatOptions.find((p) => p.id === inn2Form.nonStrikerId) || inn2BatOptions[1];
      const bObj = inn2BowlOptions.find((p) => p.id === inn2Form.bowlerId) || inn2BowlOptions[0];
      await api.post(`/matches/${id}/second-innings`, {
        strikerId: sObj?.id || undefined,
        nonStrikerId: nsObj?.id || undefined,
        bowlerId: bObj?.id || undefined,
        strikerName: sObj?.name || 'Batter 1',
        nonStrikerName: nsObj?.name || 'Batter 2',
        bowlerName: bObj?.name || 'Bowler 1'
      });
      showToast('2nd Innings started!');
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteMatch = async () => {
    setBusy(true);
    try {
      await api.post(`/matches/${id}/complete`, {});
      showToast('Match completed & all player stats updated!');
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestStartApproval = async () => {
    if (!meetsMinMembers) {
      showToast(`Add at least ${MIN_TEAM_MEMBERS} registered players per team before requesting start approval.`, 'error');
      return;
    }
    setBusy(true);
    try {
      const chosenStriker = preMatchBattingOptions.find((p) => p.id === strikerId);
      const chosenNonStriker = preMatchBattingOptions.find((p) => p.id === nonStrikerId);
      const chosenBowler = preMatchBowlingOptions.find((p) => p.id === bowlerId);
      const res = await api.post(`/matches/${id}/request-start`, {
        tossWinnerSide: tossSide,
        tossWinnerTeamId: tossSide === 'teamA' ? match.teamA?._id : match.teamB?._id,
        decision: tossDecision,
        strikerId: strikerId || undefined,
        nonStrikerId: nonStrikerId || undefined,
        bowlerId: bowlerId || undefined,
        strikerName: chosenStriker?.name,
        nonStrikerName: chosenNonStriker?.name,
        bowlerName: chosenBowler?.name
      });
      showToast(res.data.message);
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMatchAwards = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post(`/matches/${id}/awards`, {
        playerOfTheMatch: awardsForm.playerOfTheMatch || undefined,
        bestPlayer: awardsForm.bestPlayer || undefined,
        bestBowler: awardsForm.bestBowler || undefined,
        bestBatsman: awardsForm.bestBatsman || undefined,
        mvp: awardsForm.mvp || undefined
      });
      showToast(res.data.message);
      await loadMatch();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {/* Hero Banner */}
      <div className="lc-match-hero">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
              <span className={`lc-badge ${match.status === 'Completed' ? 'lc-badge-blue' : 'lc-badge-green'}`}>
                {match.status === 'Live' && <span className="lc-live-dot" />}
                {match.status}
              </span>
              <span style={{ fontSize: '0.78rem', color: '#cbd5e1' }}>
                {match.matchCode} · {match.ballType} · {match.oversPerSide} Overs · {match.venue}
              </span>
            </div>
            <h2 style={{ color: '#fff', margin: 0 }}>{match.title}</h2>
            {match.toss?.winnerName && (
              <div style={{ fontSize: '0.82rem', color: '#94a3b8', marginTop: '0.25rem' }}>
                Toss: {match.toss.winnerName} won and elected to {match.toss.decision}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {!match.isIndividual && match.teamA && match.teamB && (
              <Link to={`/captain/matches/${id}/squad`} className="lc-btn lc-btn-secondary lc-btn-sm">
                <Users size={15} /> Squad & XI
              </Link>
            )}
          </div>
        </div>

        {currentInningsObj && (
          <div style={{ marginTop: '1.1rem', paddingTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.12)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <div style={{ fontSize: '0.8rem', color: '#34d399', fontWeight: 700, textTransform: 'uppercase' }}>
                {currentInningsObj.battingTeam?.name || currentInningsObj.battingTeamName || 'Batting'} · Innings {currentInningsObj.inningsNumber}
              </div>
              <div className="lc-match-score-big">
                {currentInningsObj.totalRuns}/{currentInningsObj.wickets}{' '}
                <span style={{ fontSize: '1.1rem', fontWeight: 600, color: '#cbd5e1' }}>
                  ({currentInningsObj.oversText}/{match.oversPerSide} ov)
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', fontSize: '0.86rem' }}>
              <div>
                <div style={{ color: '#94a3b8', fontSize: '0.72rem' }}>CRR</div>
                <strong>{crr}</strong>
              </div>
              {chaseInfo && match.status !== 'Completed' && (
                <>
                  <div>
                    <div style={{ color: '#94a3b8', fontSize: '0.72rem' }}>TARGET</div>
                    <strong>{chaseInfo.target}</strong>
                  </div>
                  <div>
                    <div style={{ color: '#94a3b8', fontSize: '0.72rem' }}>RRR</div>
                    <strong>{chaseInfo.rrr}</strong>
                  </div>
                  <div>
                    <div style={{ color: '#94a3b8', fontSize: '0.72rem' }}>EQUATION</div>
                    <strong style={{ color: '#fbbf24' }}>
                      Need {chaseInfo.runsNeeded} off {chaseInfo.ballsRemaining}b
                    </strong>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {match.status === 'Completed' && (
          <div style={{ marginTop: '0.9rem', padding: '0.75rem 1rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.22)', border: '1px solid rgba(52, 211, 153, 0.5)', color: '#ecfdf5', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <CheckCircle2 size={19} />
            <span>
              🏆 {match.result?.summary || 'Match Completed'} — Live scoring stopped automatically & all player career stats updated!
            </span>
          </div>
        )}
      </div>

      {/* Match Honours & Award Tags */}
      {match.status === 'Completed' && (
        <div className="lc-card" style={{ marginBottom: '1rem' }}>
          <div className="lc-card-header" style={{ marginBottom: '0.5rem' }}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Award size={18} /> Official Match Tags & Awards
            </h3>
            <span className="lc-badge lc-badge-blue">{match.isIndividual ? 'Individual Match' : 'Tournament / Match'}</span>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: canManageRosterOrOfficials ? '0.85rem' : 0 }}>
            {match.awards?.playerOfTheMatch && <span className="lc-badge lc-badge-green">🌟 Player of the Match: {match.awards.playerOfTheMatch.fullName}</span>}
            {match.awards?.mvp && <span className="lc-badge lc-badge-amber">💎 MVP: {match.awards.mvp.fullName}</span>}
            {match.awards?.bestPlayer && <span className="lc-badge lc-badge-blue">🏆 Best Player: {match.awards.bestPlayer.fullName}</span>}
            {match.awards?.bestBowler && <span className="lc-badge lc-badge-blue">🎯 Best Bowler: {match.awards.bestBowler.fullName}</span>}
            {match.awards?.bestBatsman && <span className="lc-badge lc-badge-blue">🏏 Best Batsman: {match.awards.bestBatsman.fullName}</span>}
            {!match.awards?.playerOfTheMatch && !match.awards?.mvp && !match.awards?.bestPlayer && !match.awards?.bestBowler && !match.awards?.bestBatsman && (
              <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No match tags assigned yet.</span>
            )}
          </div>
          {canManageRosterOrOfficials && (
            <form onSubmit={handleSaveMatchAwards} className="lc-grid-3" style={{ gap: '0.55rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-color)' }}>
              {[
                { key: 'playerOfTheMatch', label: 'Player of the Match' },
                { key: 'mvp', label: 'MVP' },
                { key: 'bestPlayer', label: 'Best Player' },
                { key: 'bestBowler', label: 'Best Bowler' },
                { key: 'bestBatsman', label: 'Best Batsman' }
              ].map((fld) => (
                <div key={fld.key} className="lc-field" style={{ marginBottom: 0 }}>
                  <label className="lc-label">{fld.label}</label>
                  <select className="lc-select" value={awardsForm[fld.key]} onChange={(e) => setAwardsForm({ ...awardsForm, [fld.key]: e.target.value })}>
                    <option value="">Select Player...</option>
                    {[...sideAOptions, ...sideBOptions].map((p) => (
                      <option key={`${fld.key}-${p.id}`} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              ))}
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button type="submit" className="lc-btn lc-btn-primary lc-btn-sm" disabled={busy}>
                  Assign Match Tags
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Live Milestone Shout-Out Celebration Banner */}
      {(liveShoutout || (match.milestones && match.milestones.length > 0)) && (
        <div
          className="lc-card"
          style={{
            marginBottom: '1rem',
            background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
            border: '1px solid #f59e0b'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 800, color: '#92400e', marginBottom: '0.35rem' }}>
            <Award size={19} />
            <span>Batsman Milestone Shout-Outs (50 / 100 / 150 / 200)</span>
          </div>
          {liveShoutout && (
            <div style={{ fontSize: '1.02rem', fontWeight: 800, color: '#b45309', marginBottom: '0.35rem' }}>
              🔥 SHOUT-OUT: {liveShoutout.label || liveShoutout.message} ({liveShoutout.runs ?? liveShoutout.runsAtMilestone} runs off {liveShoutout.balls ?? liveShoutout.ballsFaced} balls)
            </div>
          )}
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {(match.milestones || []).map((ms, idx) => (
              <span key={idx} className="lc-badge lc-badge-amber">
                🏅 {ms.player?.fullName || ms.playerName} — {ms.milestone} Runs ({ms.runs ?? ms.runsAtMilestone}*)
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="lc-tabs" role="tablist">
        {[
          { key: 'live', label: match.status === 'Completed' ? 'Summary & Scorecard' : 'Live & Scoring' },
          { key: 'scorecard', label: 'Full Scorecard' },
          { key: 'balls', label: 'Ball-by-Ball' },
          { key: 'squads', label: 'Teams, Officials & Audit' }
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            className={`lc-tab-btn ${activeTab === t.key ? 'active' : ''}`}
            onClick={() => setActiveTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'live' && (
        <>
          {/* Pre-match readiness & Toss */}
          {match.status === 'Scheduled' && (
            <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
              <h3>Pre-Match Registered Player Readiness (Minimum {MIN_TEAM_MEMBERS} Members Per Team)</h3>
              <div className="lc-grid-2" style={{ marginBottom: '1rem' }}>
                <div style={{ border: '1px solid var(--border-color)', borderRadius: '10px', padding: '0.9rem', background: teamAMemberCount >= MIN_TEAM_MEMBERS ? '#ecfdf5' : '#fffbeb' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{teamALabel}</strong>
                    <StatusBadge status={teamAMemberCount >= MIN_TEAM_MEMBERS ? 'Verified' : 'Pending'} />
                  </div>
                  <div style={{ fontSize: '0.88rem', marginTop: '0.35rem' }}>
                    Registered players added: <strong>{teamAMemberCount}</strong> / {MIN_TEAM_MEMBERS} minimum
                  </div>
                </div>

                <div style={{ border: '1px solid var(--border-color)', borderRadius: '10px', padding: '0.9rem', background: teamBMemberCount >= MIN_TEAM_MEMBERS ? '#ecfdf5' : '#fffbeb' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{teamBLabel}</strong>
                    <StatusBadge status={teamBMemberCount >= MIN_TEAM_MEMBERS ? 'Verified' : 'Pending'} />
                  </div>
                  <div style={{ fontSize: '0.88rem', marginTop: '0.35rem' }}>
                    Registered players added: <strong>{teamBMemberCount}</strong> / {MIN_TEAM_MEMBERS} minimum
                  </div>
                </div>
              </div>

              {canManageRosterOrOfficials && (
                <div style={{ padding: '0.85rem', background: '#f8fafc', borderRadius: '10px', marginBottom: '1rem' }}>
                  <strong style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>
                    Add Registered Player by Mobile Number
                  </strong>
                  <form onSubmit={handleAddPlayerByPhone} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <select className="lc-select" style={{ width: 'auto' }} value={rosterSide} onChange={(e) => setRosterSide(e.target.value)}>
                      <option value="teamA">{teamALabel}</option>
                      <option value="teamB">{teamBLabel}</option>
                    </select>
                    <select className="lc-select" style={{ width: 'auto' }} value={rosterRoleTag} onChange={(e) => setRosterRoleTag(e.target.value)}>
                      <option value="PLAYER">Player</option>
                      <option value="VC_CAPTAIN">Vice-Captain (VC)</option>
                      <option value="CAPTAIN">Captain</option>
                      <option value="UMPIRE">Match Umpire</option>
                    </select>
                    <input
                      type="tel"
                      className="lc-input"
                      style={{ flex: 1, minWidth: 200 }}
                      value={rosterPhone}
                      onChange={(e) => setRosterPhone(e.target.value)}
                      placeholder="Enter player's registered mobile number..."
                      required
                    />
                    <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" onClick={handleLookupPhone}>
                      <Phone size={14} /> Check
                    </button>
                    <button type="submit" className="lc-btn lc-btn-primary lc-btn-sm" disabled={busy}>
                      <UserPlus size={14} /> Add by Phone
                    </button>
                  </form>
                  {lookupPreview && (
                    <div style={{ marginTop: '0.45rem', fontSize: '0.82rem', color: '#065f46' }}>
                      Verified match player: <strong>{lookupPreview.fullName}</strong> ({lookupPreview.playingRole} · {lookupPreview.phoneMasked})
                    </div>
                  )}
                </div>
              )}

              {!meetsMinMembers && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem', borderRadius: '8px', background: '#fef3c7', color: '#92400e', fontSize: '0.86rem', marginBottom: '1rem' }}>
                  <ShieldAlert size={18} />
                  A match starts only after adding at least {MIN_TEAM_MEMBERS} registered players by mobile number to both {teamALabel} and {teamBLabel}.
                </div>
              )}

              {match.startApproval?.status && match.startApproval.status !== 'Not Required' && (
                <div
                  style={{
                    padding: '0.75rem 0.9rem',
                    borderRadius: '8px',
                    marginBottom: '1rem',
                    fontSize: '0.86rem',
                    background:
                      match.startApproval.status === 'Approved'
                        ? '#ecfdf5'
                        : match.startApproval.status === 'Rejected'
                        ? '#fee2e2'
                        : '#eff6ff',
                    border:
                      match.startApproval.status === 'Approved'
                        ? '1px solid #a7f3d0'
                        : match.startApproval.status === 'Rejected'
                        ? '1px solid #fecaca'
                        : '1px solid #bfdbfe'
                  }}
                >
                  <strong>Admin Start Approval:</strong> <StatusBadge status={match.startApproval.status} />
                  {match.startApproval.status === 'Pending' && ' — Waiting for Super Admin to approve starting this match.'}
                  {match.startApproval.rejectionReason && ` — Reason: ${match.startApproval.rejectionReason}`}
                </div>
              )}

              {canScoreMatch || canManageRosterOrOfficials ? (
                <form onSubmit={handleStartMatch} className="lc-grid-3">
                  <div className="lc-field">
                    <label className="lc-label">Toss Winner</label>
                    <select className="lc-select" value={tossSide} onChange={(e) => { setTossSide(e.target.value); setStrikerId(''); setNonStrikerId(''); setBowlerId(''); }}>
                      <option value="teamA">{teamALabel}</option>
                      <option value="teamB">{teamBLabel}</option>
                    </select>
                  </div>
                  <div className="lc-field">
                    <label className="lc-label">Decision</label>
                    <select className="lc-select" value={tossDecision} onChange={(e) => { setTossDecision(e.target.value); setStrikerId(''); setNonStrikerId(''); setBowlerId(''); }}>
                      <option value="Bat">Bat</option>
                      <option value="Bowl">Bowl</option>
                    </select>
                  </div>
                  <div className="lc-field">
                    <label className="lc-label">Opening Striker ({preMatchBatSide === 'teamA' ? teamALabel : teamBLabel})</label>
                    <select className="lc-select" value={strikerId} onChange={(e) => setStrikerId(e.target.value)}>
                      <option value="">Auto-select from batting side</option>
                      {preMatchBattingOptions.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="lc-field">
                    <label className="lc-label">Opening Non-Striker ({preMatchBatSide === 'teamA' ? teamALabel : teamBLabel})</label>
                    <select className="lc-select" value={nonStrikerId} onChange={(e) => setNonStrikerId(e.target.value)}>
                      <option value="">Auto-select from batting side</option>
                      {preMatchBattingOptions.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="lc-field">
                    <label className="lc-label">Opening Bowler ({preMatchBatSide === 'teamA' ? teamBLabel : teamALabel})</label>
                    <select className="lc-select" value={bowlerId} onChange={(e) => setBowlerId(e.target.value)}>
                      <option value="">Auto-select from bowling side</option>
                      {preMatchBowlingOptions.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.5rem', flexWrap: 'wrap', paddingBottom: '1rem' }}>
                    {hasRole('SUPER_ADMIN') ? (
                      <button type="submit" className="lc-btn lc-btn-primary" disabled={!meetsMinMembers || busy}>
                        Approve & Start Match Live
                      </button>
                    ) : match.startApproval?.status === 'Approved' && canScoreMatch ? (
                      <button type="submit" className="lc-btn lc-btn-primary" disabled={!meetsMinMembers || busy}>
                        Start Live Match
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="lc-btn lc-btn-primary"
                        disabled={!meetsMinMembers || busy || match.startApproval?.status === 'Pending'}
                        onClick={handleRequestStartApproval}
                      >
                        {match.startApproval?.status === 'Pending'
                          ? 'Awaiting Admin Approval'
                          : 'Request Admin Approval to Start'}
                      </button>
                    )}
                  </div>
                </form>
              ) : (
                <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#f1f5f9', color: '#334155', fontSize: '0.86rem' }}>
                  <ShieldCheck size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  Match starting & live scoring is strictly permitted only for Team Captains, Vice-Captains (VC), or assigned Umpires.
                </div>
              )}
            </div>
          )}

          {/* Live Crease & Recent Balls */}
          {currentInningsObj && (
            <>
              <div className="lc-crease-grid">
                <div className="lc-crease-card on-strike">
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#047857', textTransform: 'uppercase' }}>
                    On Strike *
                  </div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 700, marginTop: '0.15rem' }}>
                    {activeStrikerDisplay} *
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                    <strong>{strikerStat?.runs || 0}</strong> ({strikerStat?.balls || 0}) · 4s: {strikerStat?.fours || 0} · 6s: {strikerStat?.sixes || 0} · SR {formatStrikeRate(strikerStat?.runs || 0, strikerStat?.balls || 0)}
                  </div>
                </div>

                <div className="lc-crease-card">
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Non-Striker
                  </div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 700, marginTop: '0.15rem' }}>
                    {activeNonStrikerDisplay}
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                    <strong>{nonStrikerStat?.runs || 0}</strong> ({nonStrikerStat?.balls || 0}) · 4s: {nonStrikerStat?.fours || 0} · 6s: {nonStrikerStat?.sixes || 0} · SR {formatStrikeRate(nonStrikerStat?.runs || 0, nonStrikerStat?.balls || 0)}
                  </div>
                </div>

                <div className="lc-crease-card">
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Current Bowler
                  </div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 700, marginTop: '0.15rem' }}>
                    {activeBowlerDisplay}
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                    {Math.floor((bowlerStat?.balls || 0) / 6)}.{(bowlerStat?.balls || 0) % 6} ov · {bowlerStat?.runsConceded || 0} R · <strong>{bowlerStat?.wickets || 0} W</strong> · Econ {formatEconomy(bowlerStat?.runsConceded || 0, bowlerStat?.balls || 0)}
                  </div>
                </div>
              </div>

              <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
                <div className="lc-card-header" style={{ marginBottom: '0.6rem' }}>
                  <strong style={{ fontSize: '0.86rem' }}>Recent Deliveries (Auto-rotates strike on every single)</strong>
                </div>
                <div className="lc-ball-strip">
                  {(currentInningsObj.recentBalls || []).slice(-18).map((b, idx) => (
                    <span key={idx} className={`lc-ball-pill ${getBallPillClass(b)}`} title={b.commentary || ''}>
                      {getBallPillLabel(b)}
                    </span>
                  ))}
                  {(!currentInningsObj.recentBalls || currentInningsObj.recentBalls.length === 0) && (
                    <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Waiting for first delivery...</span>
                  )}
                </div>
              </div>
            </>
          )}

          {/* Read-only notice if viewer is NOT Captain / VC / Umpire */}
          {!canScoreMatch && ['Live', 'Innings Break'].includes(match.status) && (
            <div className="lc-card" style={{ marginBottom: '1.25rem', background: '#f8fafc', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              <ShieldCheck size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Live View Mode — Only authorized Team Captains, Vice-Captains (VC), and Match Umpires have live scoring access.
            </div>
          )}

          {/* Live Scorer Pad (strictly Captain / VC / Umpire only; stops immediately on Completed) */}
          {canScoreMatch && ['Live', 'Innings Break'].includes(match.status) && (
            <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
              <div className="lc-card-header">
                <h3 style={{ margin: 0 }}>CricHeroes Live Scorer Pad</h3>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" disabled={busy} onClick={handleSwapStrike}>
                    <ArrowLeftRight size={15} /> Swap Strike
                  </button>
                  <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" disabled={busy} onClick={openPlayersModal}>
                    Select Batsman / Bowler
                  </button>
                  <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" disabled={busy} onClick={handleUndoBall}>
                    <RotateCcw size={15} /> Undo Ball
                  </button>
                  <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" disabled={busy} onClick={handleCompleteMatch}>
                    End Match
                  </button>
                </div>
              </div>

              {/* Start 2nd Innings selectors when 1st innings complete or break */}
              {match.currentInnings === 1 && (match.status === 'Innings Break' || currentInningsObj?.isCompleted) && (
                <div style={{ padding: '0.9rem', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', marginBottom: '1rem' }}>
                  <strong style={{ display: 'block', marginBottom: '0.5rem', color: '#1e3a8a' }}>
                    1st Innings Completed — Select Openers & Bowler for 2nd Innings
                  </strong>
                  <div className="lc-grid-3">
                    <select className="lc-select" value={inn2Form.strikerId} onChange={(e) => setInn2Form({ ...inn2Form, strikerId: e.target.value })}>
                      <option value="">2nd Inn Striker (Auto)</option>
                      {inn2BatOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <select className="lc-select" value={inn2Form.nonStrikerId} onChange={(e) => setInn2Form({ ...inn2Form, nonStrikerId: e.target.value })}>
                      <option value="">2nd Inn Non-Striker (Auto)</option>
                      {inn2BatOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <select className="lc-select" value={inn2Form.bowlerId} onChange={(e) => setInn2Form({ ...inn2Form, bowlerId: e.target.value })}>
                      <option value="">2nd Inn Opening Bowler (Auto)</option>
                      {inn2BowlOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                  <button type="button" className="lc-btn lc-btn-primary lc-btn-sm" style={{ marginTop: '0.65rem' }} disabled={busy} onClick={handleStartSecondInnings}>
                    Start 2nd Innings
                  </button>
                </div>
              )}

              {/* Mandatory Over Complete Bowler Change Prompt */}
              {needsBowlerChange && (
                <form
                  onSubmit={handleApplyNewBowler}
                  style={{
                    padding: '0.9rem',
                    borderRadius: '10px',
                    background: '#fffbeb',
                    border: '2px solid #f59e0b',
                    marginBottom: '1rem'
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#92400e', marginBottom: '0.45rem' }}>
                    ⚾ Over Complete! Select New Bowler from {currentInningsObj?.bowlingTeamName || 'Bowling Team'}
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <select
                      className="lc-select"
                      style={{ flex: 1, minWidth: 220 }}
                      value={nextBowlerSelectId}
                      onChange={(e) => setNextBowlerSelectId(e.target.value)}
                      required
                    >
                      <option value="">Choose next bowler from bowling team...</option>
                      {bowlingOptions.map((p) => (
                        <option
                          key={p.id}
                          value={p.id}
                          disabled={bowlingOptions.length >= 2 && p.id === lastOverBowlerId}
                        >
                          {p.name}
                          {p.id === lastOverBowlerId ? ' (Bowled previous over)' : ''}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className="lc-btn lc-btn-primary lc-btn-sm" disabled={busy}>
                      Confirm Bowler & Resume Over
                    </button>
                  </div>
                </form>
              )}

              {match.status === 'Live' && (
                <>
                  <div className="lc-scoring-pad" style={{ marginBottom: '0.75rem' }}>
                    <button type="button" className="lc-score-key" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ runsScored: 0 })}>
                      0 <span className="sub">Dot</span>
                    </button>
                    <button type="button" className="lc-score-key single" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ runsScored: 1 })}>
                      1 <span className="sub">Single ⇄</span>
                    </button>
                    <button type="button" className="lc-score-key" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ runsScored: 2 })}>
                      2 <span className="sub">Runs</span>
                    </button>
                    <button type="button" className="lc-score-key single" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ runsScored: 3 })}>
                      3 <span className="sub">Runs ⇄</span>
                    </button>
                    <button type="button" className="lc-score-key boundary" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ runsScored: 4 })}>
                      4 <span className="sub">Four</span>
                    </button>
                    <button type="button" className="lc-score-key six" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ runsScored: 6 })}>
                      6 <span className="sub">Six</span>
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ extraType: 'WIDE', extraRuns: 1 })}>
                      Wide (+1)
                    </button>
                    <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ extraType: 'WIDE', extraRuns: 2 })}>
                      Wide + 1 Bye ⇄
                    </button>
                    <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ extraType: 'NO_BALL', extraRuns: 1 })}>
                      No Ball (+1)
                    </button>
                    <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ runsScored: 1, extraType: 'NO_BALL', extraRuns: 1 })}>
                      NB + 1 Run ⇄
                    </button>
                    <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ extraType: 'BYE', extraRuns: 1 })}>
                      Bye 1 ⇄
                    </button>
                    <button type="button" className="lc-btn lc-btn-secondary lc-btn-sm" disabled={busy || needsBowlerChange} onClick={() => handleScoreBall({ extraType: 'LEG_BYE', extraRuns: 1 })}>
                      Leg Bye 1 ⇄
                    </button>
                    <button type="button" className="lc-btn lc-btn-danger lc-btn-sm" disabled={busy || needsBowlerChange} onClick={() => setShowWicketModal(true)}>
                      OUT / Wicket!
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}

      {(activeTab === 'scorecard' || activeTab === 'live') &&
        match.innings?.map((inn) => (
          <div key={inn.inningsNumber} className="lc-card" style={{ marginBottom: '1.25rem' }}>
            <div className="lc-card-header">
              <h3 style={{ margin: 0 }}>
                Innings {inn.inningsNumber}: {inn.battingTeam?.name || inn.battingTeamName || 'Batting Side'}
              </h3>
              <strong style={{ fontSize: '1.2rem', color: 'var(--brand-primary)' }}>
                {inn.totalRuns}/{inn.wickets} ({inn.oversText} ov)
              </strong>
            </div>

            <div className="lc-grid-2">
              <div>
                <h4 style={{ fontSize: '0.9rem' }}>Batting</h4>
                <div className="lc-table-wrap">
                  <table className="lc-table">
                    <thead>
                      <tr>
                        <th>Batter</th>
                        <th>R</th>
                        <th>B</th>
                        <th>4s</th>
                        <th>6s</th>
                        <th>SR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(inn.battingStats || []).map((b, idx) => {
                        const isStriker =
                          extractId(inn.striker) && extractId(b.player) && extractId(inn.striker) === extractId(b.player);
                        return (
                          <tr key={idx}>
                            <td>
                              <strong>
                                {b.player?.fullName || b.playerName || 'Batter'}
                                {isStriker && !b.isOut ? ' *' : ''}
                              </strong>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                {b.isOut ? b.dismissalText : 'not out'}
                              </div>
                            </td>
                            <td><strong>{b.runs}</strong></td>
                            <td>{b.balls}</td>
                            <td>{b.fours}</td>
                            <td>{b.sixes}</td>
                            <td>{formatStrikeRate(b.runs, b.balls)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 style={{ fontSize: '0.9rem' }}>Bowling</h4>
                <div className="lc-table-wrap">
                  <table className="lc-table">
                    <thead>
                      <tr>
                        <th>Bowler</th>
                        <th>O</th>
                        <th>R</th>
                        <th>W</th>
                        <th>Econ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(inn.bowlingStats || []).map((bw, idx) => (
                        <tr key={idx}>
                          <td><strong>{bw.player?.fullName || bw.playerName || 'Bowler'}</strong></td>
                          <td>{Math.floor(bw.balls / 6)}.{bw.balls % 6}</td>
                          <td>{bw.runsConceded}</td>
                          <td><strong>{bw.wickets}</strong></td>
                          <td>{formatEconomy(bw.runsConceded, bw.balls)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        ))}

      {activeTab === 'balls' && (
        <div className="lc-card">
          <h3>Ball-by-Ball Commentary Feed</h3>
          {(match.innings || []).map((inn) => (
            <div key={inn.inningsNumber} style={{ marginBottom: '1.25rem' }}>
              <h4>Innings {inn.inningsNumber}: {inn.battingTeam?.name || inn.battingTeamName}</h4>
              {(inn.recentBalls || []).length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No deliveries recorded yet.</p>
              ) : (
                inn.recentBalls
                  .slice()
                  .reverse()
                  .map((b, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.55rem 0', borderBottom: '1px solid var(--border-color)' }}>
                      <span className={`lc-ball-pill ${getBallPillClass(b)}`}>{getBallPillLabel(b)}</span>
                      <div style={{ fontSize: '0.86rem' }}>
                        <strong>{b.over}.{b.ballInOver}</strong> · {b.bowlerName || 'Bowler'} to {b.strikerName || 'Striker'}
                        {b.milestoneReached && (
                          <span className="lc-badge lc-badge-amber" style={{ marginLeft: '0.45rem' }}>
                            🏅 {b.milestoneReached} Shout-Out!
                          </span>
                        )}
                        {b.strikeRotated && <span style={{ marginLeft: '0.45rem', color: 'var(--brand-primary)', fontSize: '0.75rem' }}>(Strike rotated ⇄)</span>}
                        {b.commentary && <div style={{ color: 'var(--text-secondary)' }}>{b.commentary}</div>}
                      </div>
                    </div>
                  ))
              )}
            </div>
          ))}
        </div>
      )}

      {activeTab === 'squads' && (
        <div>
          <div className="lc-card" style={{ marginBottom: '1.25rem' }}>
            <h3>Match Scoring Officials (Captain, VC Captain & Umpire)</h3>
            <p style={{ marginTop: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              <strong>{teamALabel} Captain:</strong> {match.captains?.teamA?.fullName || match.teamA?.captain?.fullName || 'Unassigned'} ·{' '}
              <strong>VC:</strong> {match.viceCaptains?.teamA?.fullName || match.teamA?.viceCaptain?.fullName || 'Unassigned'}
              <br />
              <strong>{teamBLabel} Captain:</strong> {match.captains?.teamB?.fullName || match.teamB?.captain?.fullName || 'Unassigned'} ·{' '}
              <strong>VC:</strong> {match.viceCaptains?.teamB?.fullName || match.teamB?.viceCaptain?.fullName || 'Unassigned'}
              <br />
              <strong>Umpires:</strong> {(match.umpires || []).map((u) => u.fullName).join(', ') || 'None assigned'}
            </p>
            {canManageRosterOrOfficials && (
              <form onSubmit={handleAssignOfficial} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <select className="lc-select" style={{ width: 'auto' }} value={officialForm.role} onChange={(e) => setOfficialForm({ ...officialForm, role: e.target.value })}>
                  <option value="UMPIRE">Assign Umpire</option>
                  <option value="VC_CAPTAIN">Assign Vice-Captain (VC)</option>
                  <option value="CAPTAIN">Assign Captain</option>
                </select>
                {officialForm.role !== 'UMPIRE' && (
                  <select className="lc-select" style={{ width: 'auto' }} value={officialForm.side} onChange={(e) => setOfficialForm({ ...officialForm, side: e.target.value })}>
                    <option value="teamA">{teamALabel}</option>
                    <option value="teamB">{teamBLabel}</option>
                  </select>
                )}
                <input
                  type="tel"
                  className="lc-input"
                  style={{ flex: 1, minWidth: 200 }}
                  value={officialForm.phone}
                  onChange={(e) => setOfficialForm({ ...officialForm, phone: e.target.value })}
                  placeholder="Registered mobile number..."
                  required
                />
                <button type="submit" className="lc-btn lc-btn-primary lc-btn-sm" disabled={busy}>
                  Assign Official
                </button>
              </form>
            )}
          </div>

          <div className="lc-grid-2">
            <div className="lc-card">
              <h3>{teamALabel} ({teamAMemberCount} registered)</h3>
              <ul style={{ margin: 0, paddingLeft: '1.15rem' }}>
                {sideAOptions.map((p) => <li key={p.id}>{p.name}</li>)}
              </ul>
            </div>
            <div className="lc-card">
              <h3>{teamBLabel} ({teamBMemberCount} registered)</h3>
              <ul style={{ margin: 0, paddingLeft: '1.15rem' }}>
                {sideBOptions.map((p) => <li key={p.id}>{p.name}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}

      {match.correctionHistory?.length > 0 && (
        <div className="lc-card" style={{ marginTop: '1.25rem' }}>
          <h3>Match Record Correction History (Audit Trail)</h3>
          {match.correctionHistory.map((c, idx) => (
            <div key={idx} style={{ padding: '0.6rem 0', borderBottom: '1px solid var(--border-color)', fontSize: '0.86rem' }}>
              <strong>{c.summary}</strong> — Reason: {c.reason} ({new Date(c.timestamp).toLocaleString()})
            </div>
          ))}
        </div>
      )}

      {/* Select Batsman (Batting Team Only) & Bowler (Bowling Team Only) Modal */}
      {showPlayersModal && (
        <div className="lc-modal-backdrop" role="dialog" aria-modal="true">
          <div className="lc-modal">
            <h3>Select Batsman & Bowler</h3>
            <p style={{ marginTop: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Batsmen list is filtered strictly to <strong>{currentInningsObj?.battingTeamName || 'Batting Team'}</strong>, and bowlers list strictly to <strong>{currentInningsObj?.bowlingTeamName || 'Bowling Team'}</strong>.
            </p>
            <form onSubmit={handleSaveCreasePlayers}>
              <div className="lc-field">
                <label className="lc-label">Striker (* Batting Team)</label>
                <select className="lc-select" value={creaseForm.strikerId} onChange={(e) => setCreaseForm({ ...creaseForm, strikerId: e.target.value })}>
                  <option value="">Select Striker from Batting Team</option>
                  {battingOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Non-Striker (Batting Team)</label>
                <select className="lc-select" value={creaseForm.nonStrikerId} onChange={(e) => setCreaseForm({ ...creaseForm, nonStrikerId: e.target.value })}>
                  <option value="">Select Non-Striker from Batting Team</option>
                  {battingOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Bowler (Bowling Team)</label>
                <select className="lc-select" value={creaseForm.bowlerId} onChange={(e) => setCreaseForm({ ...creaseForm, bowlerId: e.target.value })}>
                  <option value="">Select Bowler from Bowling Team</option>
                  {bowlingOptions.map((p) => (
                    <option
                      key={p.id}
                      value={p.id}
                      disabled={needsBowlerChange && bowlingOptions.length >= 2 && p.id === lastOverBowlerId}
                    >
                      {p.name}
                      {needsBowlerChange && p.id === lastOverBowlerId ? ' (Bowled previous over)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setShowPlayersModal(false)}>Cancel</button>
                <button type="submit" className="lc-btn lc-btn-primary" disabled={busy}>Apply Players</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Wicket Modal (Team-Scoped Incoming Batter) */}
      {showWicketModal && (
        <div className="lc-modal-backdrop" role="dialog" aria-modal="true">
          <div className="lc-modal">
            <h3>Record Wicket</h3>
            <form onSubmit={handleSubmitWicket}>
              <div className="lc-field">
                <label className="lc-label">Dismissal Type</label>
                <select className="lc-select" value={wicketForm.wicketType} onChange={(e) => setWicketForm({ ...wicketForm, wicketType: e.target.value })}>
                  <option>Caught</option>
                  <option>Bowled</option>
                  <option>LBW</option>
                  <option>Run Out</option>
                  <option>Stumped</option>
                  <option>Hit Wicket</option>
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Who is Out?</label>
                <select className="lc-select" value={wicketForm.dismissedSide} onChange={(e) => setWicketForm({ ...wicketForm, dismissedSide: e.target.value })}>
                  <option value="striker">Striker ({activeStrikerDisplay})</option>
                  <option value="nonStriker">Non-Striker ({activeNonStrikerDisplay})</option>
                </select>
              </div>
              <div className="lc-field">
                <label className="lc-label">Next Incoming Batter ({currentInningsObj?.battingTeamName || 'Batting Team'})</label>
                <select className="lc-select" value={wicketForm.nextBatsmanId} onChange={(e) => setWicketForm({ ...wicketForm, nextBatsmanId: e.target.value })}>
                  <option value="">Select Incoming Batter</option>
                  {battingOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="lc-btn lc-btn-secondary" onClick={() => setShowWicketModal(false)}>Cancel</button>
                <button type="submit" className="lc-btn lc-btn-danger" disabled={busy}>Confirm Wicket</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
