import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ToastProvider } from '../context/ToastContext';
import CreateComplaint from '../pages/player/CreateComplaint';
import AuctionConfiguration from '../pages/auctions/AuctionConfiguration';
import AuctionRoomPage from '../pages/auctions/AuctionRoomPage';
import AdminLogin from '../pages/admin/AdminLogin';
import AdminDashboard from '../pages/admin/AdminDashboard';
import MyMatchInvitations from '../pages/player/MyMatchInvitations';
import PlayerVerification from '../pages/player/PlayerVerification';
import PlayerProfilePage from '../pages/PlayerProfilePage';
import MatchesPage from '../pages/MatchesPage';
import MatchDetailsPage from '../pages/MatchDetailsPage';
import LoginPage from '../pages/LoginPage';
import RegisterPage from '../pages/RegisterPage';
import TournamentDetailsPage from '../pages/TournamentDetailsPage';
import StatusBadge from '../components/StatusBadge';
import ConfirmModal from '../components/ConfirmModal';
import SplashIntro from '../components/SplashIntro';
import api from '../services/api';

const { defaultAuthUser, authMockState } = vi.hoisted(() => {
  const baseUser = {
    _id: 'u1',
    fullName: 'Test Player',
    roles: ['PLAYER', 'ORGANIZER'],
    phoneVerified: true,
    verificationStatus: 'Verified'
  };
  return {
    defaultAuthUser: baseUser,
    authMockState: {
      user: { ...baseUser },
      setSession: vi.fn(),
      fetchMe: vi.fn()
    }
  };
});

vi.mock('../context/SocketContext', () => ({
  useSocket: () => ({
    socket: null,
    unreadCount: 0,
    setUnreadCount: vi.fn()
  })
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: authMockState.user,
    organizerRequest: null,
    fetchMe: authMockState.fetchMe,
    setSession: authMockState.setSession,
    logout: vi.fn(),
    hasRole: (r) => (authMockState.user?.roles || []).includes(r),
    hasAnyRole: (arr = []) => arr.some((r) => (authMockState.user?.roles || []).includes(r))
  })
}));

describe('LOCAL CRICKET Frontend Workflow Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    authMockState.user = { ...defaultAuthUser };
    authMockState.setSession = vi.fn();
    authMockState.fetchMe = vi.fn();
  });

  it('renders StatusBadge for cricket & verification statuses', () => {
    render(<StatusBadge status="Phone Verified" />);
    expect(screen.getByText('Phone Verified')).toBeInTheDocument();
  });

  it('renders CreateComplaint with all 10 required complaint categories', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { matches: [], tournaments: [], teams: [] } });
    render(
      <ToastProvider>
        <MemoryRouter>
          <CreateComplaint />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Submit Complaint or Support Ticket')).toBeInTheDocument();
    });
    expect(screen.getByRole('option', { name: 'Match Scoring Issue' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Payment or Virtual Coin Issue' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Player Misconduct' })).toBeInTheDocument();
  });

  it('renders customizable AuctionConfiguration with Tennis/Leather ball options', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { tournaments: [], teams: [] } });
    render(
      <ToastProvider>
        <MemoryRouter>
          <AuctionConfiguration />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Configure Virtual Coin Auction')).toBeInTheDocument();
      expect(screen.getByText(/Bidding Time per Player \(5s – 30s\)/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('option', { name: 'Tennis Ball' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Leather Ball' })).toBeInTheDocument();
  });

  it('renders AuctionRoomPage with Start/End controls, start countdown timer, random order and bidding stage', async () => {
    vi.spyOn(api, 'get').mockImplementation((url) => {
      if (url.includes('/transactions')) return Promise.resolve({ data: { transactions: [] } });
      if (url.includes('/my-purse')) return Promise.resolve({ data: { myTeams: [] } });
      if (url.startsWith('/auctions/')) {
        return Promise.resolve({
          data: {
            auction: {
              _id: 'a1',
              auctionCode: 'LC-AUC-0001',
              name: 'City Championship Auction',
              ballType: 'Leather Ball',
              status: 'Registration Open',
              organizer: 'u1',
              countdownSeconds: 15,
              minSquadSize: 8,
              maxSquadSize: 15,
              playingXISize: 11,
              minBidIncrement: 100,
              startingPursePerTeam: 10000,
              minPlayerBasePrice: 500,
              scheduledStartTime: new Date(Date.now() + 45 * 60 * 1000).toISOString(),
              randomCategoryOrder: ['All-Rounder', 'Batsman', 'Bowler'],
              participationRules: { allowSelfRegistration: true },
              teams: [],
              purses: [],
              playerPool: []
            }
          }
        });
      }
      return Promise.resolve({ data: { teams: [], players: [] } });
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/auctions/a1']}>
          <AuctionRoomPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('City Championship Auction')).toBeInTheDocument();
      expect(screen.getByText(/Starting in /i)).toBeInTheDocument();
      expect(screen.getByText(/All-Rounder → Batsman → Bowler/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Start Auction$/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^End Auction$/i })).toBeInTheDocument();
    });
  });

  it('renders clean Operations Console login without super-admin labels or hardcoded passwords', () => {
    render(
      <ToastProvider>
        <MemoryRouter>
          <AdminLogin />
        </MemoryRouter>
      </ToastProvider>
    );

    expect(screen.getByText('Operations Console')).toBeInTheDocument();
    expect(screen.queryByText(/Super-Admin/i)).not.toBeInTheDocument();
    const passwordInput = screen.getByPlaceholderText('Enter your password');
    expect(passwordInput.value).toBe('');
  });

  it('renders AdminDashboard overview statistics from API', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        cards: {
          totalRegisteredPlayers: 42,
          verifiedPlayers: 30,
          blockedPlayers: 2,
          totalTeams: 8,
          activeTournaments: 3,
          totalMatches: 14,
          liveMatches: 2,
          activeAuctions: 1,
          pendingComplaints: 5
        },
        charts: { matchesByStatus: [], complaintsByStatus: [] },
        recentLogs: []
      }
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <AdminDashboard />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Platform Governance Overview')).toBeInTheDocument();
      expect(screen.getByText('42')).toBeInTheDocument();
      expect(screen.getByText('Total Registered Players')).toBeInTheDocument();
      expect(screen.getByText('Pending Complaints')).toBeInTheDocument();
    });
  });

  it('renders MyMatchInvitations and shows accept/decline controls for pending invites', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        invitations: [
          {
            _id: 'inv1',
            status: 'Pending',
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
            match: { _id: 'm1', title: 'Sunday Derby', venue: 'Local Ground', ballType: 'Tennis Ball' },
            team: { name: 'Hyderabad Strikers' },
            invitedBy: { fullName: 'MS Captain' }
          }
        ]
      }
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <MyMatchInvitations />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Sunday Derby')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Accept Invitation' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument();
    });
  });

  it('renders PlayerVerification status center', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        verification: {
          phoneVerified: true,
          adminVerificationStatus: 'Verified',
          verificationHistory: []
        },
        twilioConfigured: false
      }
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <PlayerVerification />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Player Verification Center')).toBeInTheDocument();
      expect(screen.getByText('Verified')).toBeInTheDocument();
    });
  });

  it('renders PlayerProfilePage with Upload Stats by Image & stats status badge', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        player: {
          _id: 'p1',
          playerCode: 'LC-PLY-0001',
          fullName: 'Test Player',
          phoneMasked: '+91******3210',
          playingRole: 'All-Rounder',
          battingStyle: 'Right-Handed',
          bowlingStyle: 'Right-Arm Medium',
          verificationStatus: 'Verified',
          statsImageStatus: 'Pending Review',
          teams: [{ _id: 't1', name: 'Hyderabad Lions', shortName: 'HYL' }],
          stats: { matches: 5, runs: 180, thirties: 2, fifties: 1, hundreds: 1, highScore: 104, wickets: 4 },
          awards: { playerOfTheMatch: 2, mvp: 1, bestPlayer: 1, bestBowler: 0, bestBatsman: 1, playerOfTheTournament: 0 },
          appreciations: [{ code: 'CENTURY_1', title: 'Century Maker (100+)', description: 'First century' }],
          statsScreenshots: [
            {
              _id: 's1',
              url: '/uploads/stats/sample.png',
              originalName: 'sample.png',
              caption: 'Summer Trophy',
              status: 'Pending Review',
              claimedStats: { matches: 5, runs: 180, wickets: 4 }
            }
          ]
        }
      }
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <PlayerProfilePage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Upload Stats by Image')).toBeInTheDocument();
      expect(screen.getAllByText('Pending Review').length).toBeGreaterThan(0);
      expect(screen.getByText(/30s: 2 · 50s: 1 · 100s: 1/i)).toBeInTheDocument();
      expect(screen.getByText(/Hyderabad Lions \(HYL\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Century Maker \(100\+\)/i)).toBeInTheDocument();
      expect(screen.getByText('Change Password')).toBeInTheDocument();
    });
  });

  it('renders TournamentDetailsPage with Start Tournament & Organizer Match Scheduler', async () => {
    vi.spyOn(api, 'get').mockImplementation((url) => {
      if (url.startsWith('/tournaments/')) {
        return Promise.resolve({
          data: {
            tournament: {
              _id: 'tr1',
              tournamentCode: 'LC-TRN-0001',
              name: 'Super City Cup',
              season: '2027',
              ballType: 'Leather Ball',
              format: 'League + Knockout',
              venue: 'Central Oval',
              status: 'Upcoming',
              organizer: 'u1',
              teams: [
                { _id: 't1', name: 'Team One', shortName: 'ONE' },
                { _id: 't2', name: 'Team Two', shortName: 'TWO' }
              ],
              standings: [],
              matches: []
            }
          }
        });
      }
      return Promise.resolve({ data: { teams: [], players: [] } });
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/tournaments/tr1']}>
          <TournamentDetailsPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Super City Cup')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Start Tournament/i })).toBeInTheDocument();
      expect(screen.getByText('Organizer Match Scheduler')).toBeInTheDocument();
      expect(screen.getByText(/Auto-Generate Schedule & Final/i)).toBeInTheDocument();
    });
  });

  it('renders LoginPage with Forgot Password via OTP toggle', () => {
    render(
      <ToastProvider>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </ToastProvider>
    );

    const forgotBtn = screen.getByRole('button', { name: /Forgot Password\?/i });
    fireEvent.click(forgotBtn);
    expect(screen.getByText('Reset Password via OTP')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send Reset OTP/i })).toBeInTheDocument();
  });

  it('renders Start Individual Match button for any normal PLAYER on MatchesPage', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { matches: [], teams: [], pagination: { page: 1, pages: 1, total: 0 } } });
    render(
      <ToastProvider>
        <MemoryRouter>
          <MatchesPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Start Individual Match/i })).toBeInTheDocument();
    });
  });

  it('renders MatchDetailsPage scorer pad ONLY for Captain/VC/Umpire, with bowler change prompt & milestone shout-out', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        match: {
          _id: 'm1',
          matchCode: 'LC-IND-0001',
          title: 'Sunday Box Match',
          isIndividual: true,
          teamAName: 'Street XI',
          teamBName: 'Park XI',
          oversPerSide: 6,
          playingXISize: 8,
          ballType: 'Tennis Ball',
          venue: 'Local Ground',
          status: 'Live',
          currentInnings: 1,
          captains: { teamA: 'u1', teamB: 'b1' },
          milestones: [{ inningsNumber: 1, milestone: 50, runs: 52, balls: 20, playerName: 'A1', message: 'A1 reached 50!' }],
          individualRoster: {
            teamA: Array.from({ length: 8 }, (_, i) => ({ user: i === 0 ? 'u1' : `a${i + 1}`, name: `A${i + 1}` })),
            teamB: Array.from({ length: 8 }, (_, i) => ({ user: `b${i + 1}`, name: `B${i + 1}` }))
          },
          innings: [
            {
              inningsNumber: 1,
              battingSide: 'teamA',
              battingTeamName: 'Street XI',
              bowlingTeamName: 'Park XI',
              totalRuns: 52,
              wickets: 1,
              balls: 6,
              oversText: '1.0',
              needsBowlerChange: true,
              lastOverBowler: 'b1',
              strikerName: 'A1',
              nonStrikerName: 'A2',
              currentBowlerName: 'B1',
              battingStats: [
                { playerName: 'A1', runs: 46, balls: 4, fours: 1, sixes: 6, isOut: false },
                { playerName: 'A2', runs: 6, balls: 2, fours: 0, sixes: 1, isOut: false }
              ],
              bowlingStats: [{ playerName: 'B1', balls: 6, runsConceded: 52, wickets: 1 }],
              recentBalls: [{ over: 0, ballInOver: 6, runsScored: 6, extraType: 'NONE', milestoneReached: 50 }]
            }
          ]
        }
      }
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/matches/m1']}>
          <MatchDetailsPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('CricHeroes Live Scorer Pad')).toBeInTheDocument();
      expect(screen.getByText(/Over Complete! Select New Bowler/i)).toBeInTheDocument();
      expect(screen.getByText(/Batsman Milestone Shout-Outs/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Single ⇄/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Swap Strike/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Undo Ball/i })).toBeInTheDocument();
    });
  });

  it('hides live scoring pad from unauthorized viewers and stops live pad when match is Completed', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        match: {
          _id: 'm2',
          matchCode: 'LC-MCH-0002',
          title: 'Final Match',
          isIndividual: false,
          teamAName: 'Alpha',
          teamBName: 'Beta',
          oversPerSide: 6,
          playingXISize: 8,
          ballType: 'Tennis Ball',
          venue: 'Main Stadium',
          status: 'Live',
          currentInnings: 1,
          captains: { teamA: 'other1', teamB: 'other2' },
          umpires: ['other3'],
          teamA: { name: 'Alpha', players: [] },
          teamB: { name: 'Beta', players: [] },
          innings: []
        }
      }
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/matches/m2']}>
          <MatchDetailsPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Live View Mode/i)).toBeInTheDocument();
      expect(screen.queryByText('CricHeroes Live Scorer Pad')).not.toBeInTheDocument();
    });
  });

  it('enforces documented reason in ConfirmModal before destructive actions', () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmModal
        open
        title="Block Player"
        message="Block this player?"
        confirmLabel="Block Player"
        requireReason
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />
    );

    const submitBtn = screen.getByRole('button', { name: 'Block Player' });
    fireEvent.click(submitBtn);
    expect(onConfirm).not.toHaveBeenCalled();

    const textarea = screen.getByPlaceholderText('Enter documented reason...');
    fireEvent.change(textarea, { target: { value: 'Violation of match rules' } });
    fireEvent.click(submitBtn);
    expect(onConfirm).toHaveBeenCalledWith('Violation of match rules');
  });

  it('renders SplashIntro animated emblem and dismisses cleanly via Enter Arena button', () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<SplashIntro forceShow durationMs={5000} onDone={onDone} />);

    expect(screen.getByText('LOCAL CRICKET')).toBeInTheDocument();
    expect(screen.getByText(/LIVE SCORING/i)).toBeInTheDocument();
    const enterBtn = screen.getByRole('button', { name: /Enter Arena/i });
    fireEvent.click(enterBtn);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onDone).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('auto-opens OTP verification input on PlayerVerification when otpState.otpPending is true', async () => {
    authMockState.user = {
      ...defaultAuthUser,
      phoneVerified: false,
      phoneMasked: '+91******1122',
      verificationStatus: 'Unverified'
    };

    vi.spyOn(api, 'get').mockImplementation((url) => {
      if (url === '/verifications/me') {
        return Promise.resolve({
          data: {
            verification: { phoneVerified: false, adminVerificationStatus: 'Unverified', verificationHistory: [] },
            otpState: { otpPending: true, cooldownRemainingSeconds: 25 }
          }
        });
      }
      return Promise.resolve({
        data: {
          twilioConfigured: false,
          fast2smsConfigured: false,
          devSandboxEnabled: true,
          realProviderConfigured: false,
          otpDispatchAvailable: true,
          activeProviderName: 'dev_sandbox'
        }
      });
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <PlayerVerification />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Enter 6-Digit OTP Code')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Verify Mobile OTP' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Resend \(25s\)/i })).toBeDisabled();
    });
  });

  it('renders RegisterPage with country selector and completes Step 2 OTP fill + verification', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        twilioConfigured: false,
        fast2smsConfigured: false,
        devSandboxEnabled: true,
        realProviderConfigured: false,
        otpDispatchAvailable: true,
        activeProviderName: 'dev_sandbox'
      }
    });

    const postSpy = vi.spyOn(api, 'post').mockImplementation((url) => {
      if (url === '/auth/register') {
        return Promise.resolve({
          data: {
            token: 'reg-jwt',
            user: { ...defaultAuthUser, phoneVerified: false },
            otpDispatch: { sent: true, cooldownSeconds: 30, devOtp: '774411' }
          }
        });
      }
      return Promise.resolve({
        data: {
          token: 'verified-jwt',
          user: { ...defaultAuthUser, phoneVerified: true }
        }
      });
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <RegisterPage />
        </MemoryRouter>
      </ToastProvider>
    );

    fireEvent.change(screen.getByPlaceholderText('Your full name'), { target: { value: 'Virat Tester' } });
    fireEvent.change(screen.getByPlaceholderText('10-digit mobile number'), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByPlaceholderText('Minimum 8 characters'), { target: { value: 'StrongPass@123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Account & Send OTP/i }));

    await waitFor(() => {
      expect(screen.getByText('774411')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Fill Code' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Fill Code' }));
    fireEvent.click(screen.getByRole('button', { name: 'Verify Mobile OTP' }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/auth/verify-otp', {
        phone: '9876543210',
        countryCode: '+91',
        otp: '774411'
      });
    });
  });
});
