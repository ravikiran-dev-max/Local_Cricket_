import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import DashboardLayout from './components/DashboardLayout';
import ProtectedRoute from './components/ProtectedRoute';
import SplashIntro from './components/SplashIntro';

import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import MatchesPage from './pages/MatchesPage';
import MatchDetailsPage from './pages/MatchDetailsPage';
import TournamentsPage from './pages/TournamentsPage';
import TournamentDetailsPage from './pages/TournamentDetailsPage';
import TeamsPage from './pages/TeamsPage';
import TeamDetailsPage from './pages/TeamDetailsPage';
import PlayersPage from './pages/PlayersPage';
import PlayerProfilePage from './pages/PlayerProfilePage';
import NotificationsPage from './pages/NotificationsPage';

import PlayerVerification from './pages/player/PlayerVerification';
import MyComplaints from './pages/player/MyComplaints';
import CreateComplaint from './pages/player/CreateComplaint';
import ComplaintDetails from './pages/player/ComplaintDetails';
import MyMatchInvitations from './pages/player/MyMatchInvitations';

import MatchSquadManagement from './pages/captain/MatchSquadManagement';

import AuctionsPage from './pages/auctions/AuctionsPage';
import AuctionConfiguration from './pages/auctions/AuctionConfiguration';
import AuctionRoomPage from './pages/auctions/AuctionRoomPage';
import OwnerPursesPage from './pages/auctions/OwnerPursesPage';

import AdminLogin from './pages/admin/AdminLogin';
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminPlayers from './pages/admin/AdminPlayers';
import AdminTeams from './pages/admin/AdminTeams';
import AdminMatches from './pages/admin/AdminMatches';
import AdminLiveMatches from './pages/admin/AdminLiveMatches';
import AdminTournaments from './pages/admin/AdminTournaments';
import AdminAuctions from './pages/admin/AdminAuctions';
import AdminComplaints from './pages/admin/AdminComplaints';
import AdminStatistics from './pages/admin/AdminStatistics';
import AdminNotifications from './pages/admin/AdminNotifications';
import AdminVerification from './pages/admin/AdminVerification';
import AdminSettings from './pages/admin/AdminSettings';
import AdminActivityLogs from './pages/admin/AdminActivityLogs';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/admin/login" element={<AdminLogin />} />

      {/* Super Admin Control Panel Routes */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute requireAdmin>
            <DashboardLayout adminMode />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="players" element={<AdminPlayers />} />
        <Route path="teams" element={<AdminTeams />} />
        <Route path="matches" element={<AdminMatches />} />
        <Route path="live-matches" element={<AdminLiveMatches />} />
        <Route path="tournaments" element={<AdminTournaments />} />
        <Route path="auctions" element={<AdminAuctions />} />
        <Route path="complaints" element={<AdminComplaints />} />
        <Route path="statistics" element={<AdminStatistics />} />
        <Route path="notifications" element={<AdminNotifications />} />
        <Route path="verification" element={<AdminVerification />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="activity-logs" element={<AdminActivityLogs />} />
      </Route>

      {/* Main Player / Captain / Organizer / Team Owner / Spectator Layout */}
      <Route path="/" element={<DashboardLayout />}>
        <Route index element={<HomePage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="matches" element={<MatchesPage />} />
        <Route path="matches/:id" element={<MatchDetailsPage />} />
        <Route path="tournaments" element={<TournamentsPage />} />
        <Route path="tournaments/:id" element={<TournamentDetailsPage />} />
        <Route path="teams" element={<TeamsPage />} />
        <Route path="teams/:id" element={<TeamDetailsPage />} />
        <Route path="players" element={<PlayersPage />} />
        <Route path="auctions" element={<AuctionsPage />} />
        <Route path="auctions/:id" element={<AuctionRoomPage />} />

        {/* Authenticated Player & Participant Portals */}
        <Route
          path="profile"
          element={
            <ProtectedRoute>
              <PlayerProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="notifications"
          element={
            <ProtectedRoute>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="player/verification"
          element={
            <ProtectedRoute>
              <PlayerVerification />
            </ProtectedRoute>
          }
        />
        <Route
          path="player/complaints"
          element={
            <ProtectedRoute>
              <MyComplaints />
            </ProtectedRoute>
          }
        />
        <Route
          path="player/complaints/new"
          element={
            <ProtectedRoute>
              <CreateComplaint />
            </ProtectedRoute>
          }
        />
        <Route
          path="player/complaints/:id"
          element={
            <ProtectedRoute>
              <ComplaintDetails />
            </ProtectedRoute>
          }
        />
        <Route
          path="player/invitations"
          element={
            <ProtectedRoute>
              <MyMatchInvitations />
            </ProtectedRoute>
          }
        />

        {/* Captain Routes */}
        <Route
          path="captain/squads"
          element={
            <ProtectedRoute roles={['CAPTAIN', 'ORGANIZER', 'SUPER_ADMIN']}>
              <MatchSquadManagement />
            </ProtectedRoute>
          }
        />
        <Route
          path="captain/matches/:id/squad"
          element={
            <ProtectedRoute roles={['CAPTAIN', 'ORGANIZER', 'SUPER_ADMIN']}>
              <MatchSquadManagement />
            </ProtectedRoute>
          }
        />
        <Route
          path="captain/matches/:id/invite"
          element={
            <ProtectedRoute roles={['CAPTAIN', 'ORGANIZER', 'SUPER_ADMIN']}>
              <MatchSquadManagement />
            </ProtectedRoute>
          }
        />
        <Route
          path="captain/matches/:id/playing-xi"
          element={
            <ProtectedRoute roles={['CAPTAIN', 'ORGANIZER', 'SUPER_ADMIN']}>
              <MatchSquadManagement />
            </ProtectedRoute>
          }
        />

        {/* Organizer Auction Routes */}
        <Route
          path="organizer/auctions"
          element={
            <ProtectedRoute roles={['ORGANIZER', 'SUPER_ADMIN']}>
              <AuctionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="organizer/auctions/new"
          element={
            <ProtectedRoute roles={['ORGANIZER', 'SUPER_ADMIN']}>
              <AuctionConfiguration />
            </ProtectedRoute>
          }
        />
        <Route
          path="organizer/auctions/:id/participants"
          element={
            <ProtectedRoute roles={['ORGANIZER', 'SUPER_ADMIN']}>
              <AuctionRoomPage defaultTab="pool" />
            </ProtectedRoute>
          }
        />
        <Route
          path="organizer/auctions/:id/control"
          element={
            <ProtectedRoute roles={['ORGANIZER', 'SUPER_ADMIN']}>
              <AuctionRoomPage defaultTab="control" />
            </ProtectedRoute>
          }
        />

        {/* Team Owner Auction Routes */}
        <Route
          path="owner/purses"
          element={
            <ProtectedRoute roles={['TEAM_OWNER', 'SUPER_ADMIN']}>
              <OwnerPursesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="owner/auctions/:id/purse"
          element={
            <ProtectedRoute roles={['TEAM_OWNER', 'SUPER_ADMIN']}>
              <AuctionRoomPage defaultTab="purses" />
            </ProtectedRoute>
          }
        />
        <Route
          path="owner/auctions/:id/bid"
          element={
            <ProtectedRoute roles={['TEAM_OWNER', 'SUPER_ADMIN']}>
              <AuctionRoomPage defaultTab="stage" />
            </ProtectedRoute>
          }
        />
        <Route
          path="owner/auctions/:id/squad"
          element={
            <ProtectedRoute roles={['TEAM_OWNER', 'SUPER_ADMIN']}>
              <AuctionRoomPage defaultTab="purses" />
            </ProtectedRoute>
          }
        />
        <Route
          path="owner/auctions/:id/transactions"
          element={
            <ProtectedRoute roles={['TEAM_OWNER', 'SUPER_ADMIN']}>
              <AuctionRoomPage defaultTab="transactions" />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <SocketProvider>
          <SplashIntro />
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </SocketProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
