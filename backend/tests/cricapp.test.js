const assert = require('node:assert/strict');
const { describe, it, before, after } = require('node:test');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const os = require('node:os');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { Server } = require('socket.io');

const LOCAL_MONGOD = 'C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe';
const UPLOAD_SUBDIRS = ['stats', 'verifications', 'complaints'];

function snapshotUploadFiles() {
  const baseline = new Map();
  const baseDir = path.join(__dirname, '..', 'uploads');
  for (const sub of UPLOAD_SUBDIRS) {
    const dir = path.join(baseDir, sub);
    if (fs.existsSync(dir)) {
      baseline.set(dir, new Set(fs.readdirSync(dir)));
    } else {
      baseline.set(dir, new Set());
    }
  }
  return baseline;
}

function cleanupAddedUploadFiles(baseline) {
  if (!baseline) return;
  for (const [dir, initialFiles] of baseline.entries()) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      if (file.startsWith('.')) continue;
      if (!initialFiles.has(file)) {
        try {
          fs.unlinkSync(path.join(dir, file));
        } catch {
          // Ignore locked temp upload cleanup
        }
      }
    }
  }
}

let uploadBaseline = null;
let mongodProc = null;
let tempDbDir = null;
let httpServer = null;
let ioServer = null;
let baseUrl = '';

async function startTempReplicaSetMongod() {
  if (!fs.existsSync(LOCAL_MONGOD)) {
    throw new Error('Local mongod.exe not found; set MONGO_TEST_URI or install MongoDB.');
  }

  // Find a free port
  const port = await new Promise((resolve, reject) => {
    const srv = require('node:net').createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port: p } = srv.address();
      srv.close(() => resolve(p));
    });
    srv.on('error', reject);
  });

  tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-test-mongo-'));
  mongodProc = spawn(
    LOCAL_MONGOD,
    ['--dbpath', tempDbDir, '--port', String(port), '--bind_ip', '127.0.0.1', '--replSet', 'rs0'],
    { stdio: 'ignore' }
  );

  const uri = `mongodb://127.0.0.1:${port}/local_cricket_test?directConnection=true`;

  // Wait for mongod to accept connections and initiate rs0
  for (let i = 0; i < 40; i++) {
    try {
      const client = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 500 }).asPromise();
      const admin = client.db.admin();
      try {
        await admin.command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } });
      } catch (e) {
        if (!String(e.message).includes('already initialized')) throw e;
      }

      // Wait until primary
      for (let j = 0; j < 40; j++) {
        const hello = await admin.command({ hello: 1 });
        if (hello.isWritablePrimary) {
          await client.close();
          return `mongodb://127.0.0.1:${port}/local_cricket_test?replicaSet=rs0`;
        }
        await new Promise((r) => setTimeout(r, 150));
      }
      await client.close();
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw new Error('Timed out waiting for temporary mongod replica set to become primary.');
}

describe('LOCAL CRICKET Full Backend Integration Suite (Tests 1-30)', { timeout: 360000 }, () => {
  let app;
  let connectDB;
  let bootstrapSuperAdmin;
  let otpService;
  let auctionEngine;
  let User;
  let Match;
  let AuctionPurse;
  let VirtualCoinTransaction;
  let AdminActivityLog;

  let adminToken = '';
  let adminUserId = '';
  let captainToken = '';
  let captainUserId = '';
  let player1Token = '';
  let player1UserId = '';
  let player2Token = '';
  let player2UserId = '';
  let unverifiedToken = '';
  let spectatorToken = '';
  let owner1Token = '';
  let owner2Token = '';

  let teamAId = '';
  let teamBId = '';
  let matchId = '';
  let tournamentId = '';
  let invitation1Id = '';
  let complaintId = '';
  let verificationId = '';
  let auctionId = '';

  const sentOtps = new Map();
  const testDoubleProvider = {
    name: 'test_double',
    async sendOtp(phoneE164) {
      const code = '482910';
      sentOtps.set(phoneE164, code);
      return { provider: 'test_double', reference: `TEST-${Date.now()}`, status: 'pending' };
    },
    async verifyOtp(phoneE164, code) {
      const expected = sentOtps.get(phoneE164);
      const valid = Boolean(expected && expected === String(code).trim());
      if (valid) sentOtps.delete(phoneE164);
      return { provider: 'test_double', valid, status: valid ? 'approved' : 'denied', reference: 'VER-TEST' };
    }
  };

  before(async () => {
    uploadBaseline = snapshotUploadFiles();
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test_super_secret_key_local_cricket_2026_!@#$';
    process.env.ADMIN_PHONE = '7893124358';
    process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash('SuperAdmin@2026!', 10);

    const mongoUri = process.env.MONGO_TEST_URI || (await startTempReplicaSetMongod());
    process.env.MONGO_URI = mongoUri;

    ({ connectDB } = require('../config/db'));
    ({ bootstrapSuperAdmin } = require('../services/bootstrapAdmin'));
    otpService = require('../services/otpService');
    auctionEngine = require('../services/auctionEngine');
    const { initSocketIO } = require('../socket/socketHandler');
    app = require('../app');

    User = require('../models/User');
    Match = require('../models/Match');
    AuctionPurse = require('../models/AuctionPurse');
    VirtualCoinTransaction = require('../models/VirtualCoinTransaction');
    AdminActivityLog = require('../models/AdminActivityLog');

    await connectDB(mongoUri);
    await mongoose.connection.db.dropDatabase();

    // Inject test double ONLY in automated test mode
    otpService.setOtpProviderForTests(testDoubleProvider);

    const boot = await bootstrapSuperAdmin();
    assert.equal(boot.status, 'CREATED');

    httpServer = http.createServer(app);
    ioServer = new Server(httpServer, { cors: { origin: '*' } });
    initSocketIO(ioServer);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
  });

  after(async () => {
    if (auctionEngine) auctionEngine.clearAllAuctionTimers();
    if (ioServer) ioServer.close();
    if (httpServer) httpServer.close();
    await mongoose.disconnect();
    if (mongodProc) {
      await new Promise((resolve) => {
        mongodProc.once('exit', resolve);
        mongodProc.kill();
        setTimeout(resolve, 2000);
      });
    }
    if (tempDbDir && fs.existsSync(tempDbDir)) {
      try {
        fs.rmSync(tempDbDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        // Ignore Windows temp lock
      }
    }
    cleanupAddedUploadFiles(uploadBaseline);
  });

  it('Bootstraps super-admin idempotently without overwriting password on restart', async () => {
    const secondBoot = await bootstrapSuperAdmin();
    assert.equal(secondBoot.status, 'ALREADY_EXISTS');

    const badLogin = await request(app)
      .post('/api/admin/login')
      .send({ phone: '7893124358', password: 'WrongPassword' });
    assert.equal(badLogin.status, 401);

    const adminLogin = await request(app)
      .post('/api/admin/login')
      .send({ phone: '7893124358', password: 'SuperAdmin@2026!' });
    assert.equal(adminLogin.status, 200);
    assert.ok(adminLogin.body.token);
    assert.ok(adminLogin.body.user.roles.includes('SUPER_ADMIN'));
    assert.ok(adminLogin.body.user.roles.includes('PLAYER'));
    assert.ok(adminLogin.body.user.roles.includes('ORGANIZER'));
    assert.equal(adminLogin.body.user.passwordHash, undefined);
    adminToken = adminLogin.body.token;
    adminUserId = adminLogin.body.user._id;
  });

  it('TEST 1 & 26: Player registers, verifies OTP, rejects unverified actions, prevents duplicate phone', async () => {
    // Unverified player cannot create team or receive/accept verified-only actions
    const unvReg = await request(app).post('/api/auth/register').send({
      fullName: 'Unverified Player',
      phone: '9000000099',
      password: 'Password@123',
      roles: ['PLAYER']
    });
    assert.equal(unvReg.status, 201);
    unverifiedToken = unvReg.body.token;

    const unvTeamFail = await request(app)
      .post('/api/teams')
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({ name: 'Blocked Team', shortName: 'BLK' });
    assert.equal(unvTeamFail.status, 403);

    // Register Player 1 & verify OTP
    const reg1 = await request(app).post('/api/auth/register').send({
      fullName: 'Virat Local',
      phone: '9876543210',
      password: 'Password@123',
      playingRole: 'Batsman',
      location: 'Hyderabad',
      roles: ['PLAYER']
    });
    assert.equal(reg1.status, 201);
    assert.equal(reg1.body.user.phoneVerified, false);
    player1UserId = reg1.body.user._id;
    player1Token = reg1.body.token;

    // Duplicate mobile registration prevented
    const dupReg = await request(app).post('/api/auth/register').send({
      fullName: 'Duplicate User',
      phone: '+919876543210',
      password: 'Password@123'
    });
    assert.equal(dupReg.status, 409);

    // Request OTP
    const sendOtpRes = await request(app)
      .post('/api/auth/send-otp')
      .send({ phone: '9876543210' });
    assert.equal(sendOtpRes.status, 200);
    assert.equal(sendOtpRes.body.otp, undefined);

    // Resend cooldown enforced
    const rapidResend = await request(app)
      .post('/api/auth/resend-otp')
      .send({ phone: '9876543210' });
    assert.equal(rapidResend.status, 429);

    // Wrong OTP rejected
    const badOtp = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: '9876543210', otp: '000000' });
    assert.equal(badOtp.status, 400);

    // Correct OTP succeeds
    const verifyRes = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: '9876543210', otp: '482910' });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.user.phoneVerified, true);
    assert.equal(verifyRes.body.user.verificationStatus, 'Phone Verified');
    player1Token = verifyRes.body.token;

    // OTP cannot be reused
    const reuseRes = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: '9876543210', otp: '482910' });
    assert.equal(reuseRes.status, 400);

    // Register & verify Captain, Player 2, Owner 1, Owner 2, Spectator
    const helpers = [
      { key: 'captain', fullName: 'MS Captain', phone: '9876543211', roles: ['PLAYER', 'CAPTAIN', 'TEAM_OWNER', 'ORGANIZER'] },
      { key: 'player2', fullName: 'Rohit Local', phone: '9876543212', roles: ['PLAYER'] },
      { key: 'owner1', fullName: 'Owner Alpha', phone: '9876543213', roles: ['PLAYER', 'TEAM_OWNER'] },
      { key: 'owner2', fullName: 'Owner Beta', phone: '9876543214', roles: ['PLAYER', 'TEAM_OWNER'] },
      { key: 'spectator', fullName: 'Spec Fan', phone: '9876543215', roles: ['SPECTATOR'] }
    ];

    for (const h of helpers) {
      const r = await request(app).post('/api/auth/register').send({
        fullName: h.fullName,
        phone: h.phone,
        password: 'Password@123',
        roles: h.roles
      });
      assert.equal(r.status, 201);
      await request(app).post('/api/auth/send-otp').send({ phone: h.phone });
      const v = await request(app).post('/api/auth/verify-otp').send({ phone: h.phone, otp: '482910' });
      assert.equal(v.status, 200);

      if (h.key === 'captain') {
        captainToken = v.body.token;
        captainUserId = v.body.user._id;
      } else if (h.key === 'player2') {
        player2Token = v.body.token;
        player2UserId = v.body.user._id;
      } else if (h.key === 'owner1') {
        owner1Token = v.body.token;
      } else if (h.key === 'owner2') {
        owner2Token = v.body.token;
      } else if (h.key === 'spectator') {
        spectatorToken = v.body.token;
      }
    }
  });

  it('TEST 27 & Admin Verification Workflow: Unauth rejected; Admin approves verification', async () => {
    const unauthAdmin = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${player1Token}`);
    assert.equal(unauthAdmin.status, 403);

    const reqVer = await request(app)
      .post('/api/verifications/request')
      .set('Authorization', `Bearer ${player1Token}`)
      .field('documentType', 'Local Club ID')
      .field('documentLast4', '4321')
      .field('city', 'Hyderabad');
    assert.equal(reqVer.status, 200);
    verificationId = reqVer.body.verification._id;

    const approveRes = await request(app)
      .patch(`/api/admin/verifications/${verificationId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Club identity verified cleanly' });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.verification.adminVerificationStatus, 'Verified');
  });

  it('TEST 14 & 15: Admin creates teams/match and participates as a registered player', async () => {
    const tA = await request(app)
      .post('/api/teams')
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ name: 'Hyderabad Strikers', shortName: 'HYDS', city: 'Hyderabad' });
    assert.equal(tA.status, 201);
    teamAId = tA.body.team._id;

    const tB = await request(app)
      .post('/api/teams')
      .set('Authorization', `Bearer ${owner2Token}`)
      .send({ name: 'Deccan Royals', shortName: 'DCR', city: 'Hyderabad' });
    assert.equal(tB.status, 201);
    teamBId = tB.body.team._id;

    // Admin joins Team B as a normal player (respecting normal rules)
    const adminJoin = await request(app)
      .post(`/api/teams/${teamBId}/join`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminJoin.status, 200);

    // Admin creates a match via admin endpoint (logged in AdminActivityLog)
    const mRes = await request(app)
      .post('/api/admin/matches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'HYDS vs DCR Premier Match',
        teamAId,
        teamBId,
        oversPerSide: 8,
        playingXISize: 3,
        ballType: 'Tennis Ball',
        venue: 'LB Stadium Local'
      });
    assert.equal(mRes.status, 201);
    matchId = mRes.body.match._id;
  });

  it('TEST 2, 3, 4, 5, 6: Captain searches by mobile, sends invite, player accepts, enters squad, Playing XI', async () => {
    // Search by phone
    const searchRes = await request(app)
      .get(`/api/matches/${matchId}/invitations/search-player?phone=9876543210`)
      .set('Authorization', `Bearer ${captainToken}`);
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.player.eligible, true);
    assert.ok(searchRes.body.player.phoneMasked.includes('*'));

    // Unverified player flagged ineligible
    const searchUnv = await request(app)
      .get(`/api/matches/${matchId}/invitations/search-player?phone=9000000099`)
      .set('Authorization', `Bearer ${captainToken}`);
    assert.equal(searchUnv.status, 200);
    assert.equal(searchUnv.body.player.eligible, false);

    // Send invitation to Player 1, Player 2, and Captain himself (or Super Admin as player!)
    const inv1 = await request(app)
      .post(`/api/matches/${matchId}/invitations`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ teamId: teamAId, phone: '9876543210' });
    assert.equal(inv1.status, 201);
    invitation1Id = inv1.body.invitation._id;

    // Duplicate invitation prevented
    const dupInv = await request(app)
      .post(`/api/matches/${matchId}/invitations`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ teamId: teamAId, phone: '9876543210' });
    assert.equal(dupInv.status, 409);

    // Conflicting team invitation for same player in same match prevented
    const conflictInv = await request(app)
      .post(`/api/matches/${matchId}/invitations`)
      .set('Authorization', `Bearer ${owner2Token}`)
      .send({ teamId: teamBId, phone: '9876543210' });
    assert.equal(conflictInv.status, 409);

    // Player 1 checks invitations and accepts
    const myInv = await request(app)
      .get('/api/invitations/my')
      .set('Authorization', `Bearer ${player1Token}`);
    assert.equal(myInv.status, 200);
    assert.equal(myInv.body.invitations.length, 1);

    const accRes = await request(app)
      .patch(`/api/invitations/${invitation1Id}/accept`)
      .set('Authorization', `Bearer ${player1Token}`);
    assert.equal(accRes.status, 200);

    // Invite & accept Player 2 + Admin (as Player!) for Team A
    const inv2 = await request(app)
      .post(`/api/matches/${matchId}/invitations`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ teamId: teamAId, phone: '9876543212' });
    assert.equal(inv2.status, 201);
    await request(app)
      .patch(`/api/invitations/${inv2.body.invitation._id}/accept`)
      .set('Authorization', `Bearer ${player2Token}`);

    const invAdmin = await request(app)
      .post(`/api/matches/${matchId}/invitations`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ teamId: teamAId, phone: '7893124358' });
    assert.equal(invAdmin.status, 201);
    const adminAcc = await request(app)
      .patch(`/api/invitations/${invAdmin.body.invitation._id}/accept`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminAcc.status, 200);

    // Playing XI validation: reject non-squad player or > playingXISize
    const invalidXI = await request(app)
      .put(`/api/matches/${matchId}/playing-xi`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ teamId: teamAId, playerIds: [player1UserId, captainUserId] }); // captain not in squad yet
    assert.equal(invalidXI.status, 400);

    // Valid Playing XI of 3 squad players (includes Admin participating as Player!)
    const validXI = await request(app)
      .put(`/api/matches/${matchId}/playing-xi`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ teamId: teamAId, playerIds: [player1UserId, player2UserId, adminUserId] });
    assert.equal(validXI.status, 200);
    assert.equal(validXI.body.playingXI.length, 3);
  });

  it('TEST 25 & 30: Enforce min 8 registered members, strict Captain/VC/Umpire scoring, bowler change after over, 50/100/150/200 shout-outs, auto-stop on win & stats update', async () => {
    // Unauthorized non-Captain/VC/Umpire (Spectator, regular Player, unassigned Admin) cannot start or score (403)
    for (const badToken of [spectatorToken, player1Token, adminToken]) {
      const deniedStart = await request(app)
        .post(`/api/matches/${matchId}/start`)
        .set('Authorization', `Bearer ${badToken}`)
        .send({ tossWinnerTeamId: teamAId, decision: 'Bat' });
      assert.equal(deniedStart.status, 403);
    }

    // Reject starting match when Team A or Team B has fewer than 8 registered members
    const tooFewStart = await request(app)
      .post(`/api/matches/${matchId}/start`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({
        tossWinnerTeamId: teamAId,
        decision: 'Bat',
        strikerId: player1UserId,
        nonStrikerId: player2UserId,
        bowlerId: adminUserId
      });
    assert.equal(tooFewStart.status, 400);
    assert.equal(tooFewStart.body.code, 'MIN_TEAM_MEMBERS_REQUIRED');

    // Add registered players by mobile number so both Team A and Team B reach >= 8 members
    const teamAExtraIds = [];
    const teamBExtraIds = [];
    for (let i = 1; i <= 14; i++) {
      const pReg = await request(app)
        .post('/api/admin/players')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: `Squad Member ${i}`,
          phone: `91111000${String(i).padStart(2, '0')}`,
          password: 'Password@123'
        });
      assert.equal(pReg.status, 201);
      if (i <= 7) teamAExtraIds.push({ user: pReg.body.player.user, phone: `91111000${String(i).padStart(2, '0')}` });
      else teamBExtraIds.push({ user: pReg.body.player.user, phone: `91111000${String(i).padStart(2, '0')}` });
    }

    // Lookup player by registered mobile number
    const phoneLookup = await request(app)
      .get('/api/players/lookup-phone?phone=9111100008')
      .set('Authorization', `Bearer ${captainToken}`);
    assert.equal(phoneLookup.status, 200);
    assert.equal(phoneLookup.body.player.fullName, 'Squad Member 8');

    for (const item of teamAExtraIds) {
      const addA = await request(app)
        .post(`/api/teams/${teamAId}/players`)
        .set('Authorization', `Bearer ${captainToken}`)
        .send({ phone: item.phone });
      assert.equal(addA.status, 200);
    }
    for (const item of teamBExtraIds) {
      const addB = await request(app)
        .post(`/api/teams/${teamBId}/players`)
        .set('Authorization', `Bearer ${owner2Token}`)
        .send({ phone: item.phone });
      assert.equal(addB.status, 200);
    }

    // Assign a Vice-Captain (VC) on Team A and Umpire on Match
    const assignVc = await request(app)
      .patch(`/api/teams/${teamAId}/vice-captain`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ viceCaptainId: player2UserId });
    assert.equal(assignVc.status, 200);

    const assignUmp = await request(app)
      .patch(`/api/matches/${matchId}/officials`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'UMPIRE', phone: '7893124358' });
    assert.equal(assignUmp.status, 200);

    // Captain starts match
    const startRes = await request(app)
      .post(`/api/matches/${matchId}/start`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({
        tossWinnerTeamId: teamAId,
        decision: 'Bat',
        strikerId: player1UserId,
        nonStrikerId: player2UserId,
        bowlerId: adminUserId
      });
    assert.equal(startRes.status, 200);

    // Assigned VC (player2) and Umpire (admin) can score; plain player1 STILL cannot score (403)
    const deniedBall = await request(app)
      .post(`/api/matches/${matchId}/ball`)
      .set('Authorization', `Bearer ${player1Token}`)
      .send({ runsScored: 1 });
    assert.equal(deniedBall.status, 403);

    // Strike rotation on single scored by VC (player2Token)
    const s1 = await request(app)
      .post(`/api/matches/${matchId}/ball`)
      .set('Authorization', `Bearer ${player2Token}`)
      .send({ runsScored: 1, extraType: 'NONE' });
    assert.equal(s1.status, 200);
    assert.equal(String(s1.body.match.innings[0].striker), String(player2UserId));
    assert.equal(String(s1.body.match.innings[0].nonStriker), String(player1UserId));

    // Assigned Umpire scores second single rotating strike back to player1
    const s2 = await request(app)
      .post(`/api/matches/${matchId}/ball`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsScored: 1, extraType: 'NONE' });
    assert.equal(s2.status, 200);
    assert.equal(String(s2.body.match.innings[0].striker), String(player1UserId));

    // No-ball + 1 run rotates strike to player2
    const nbSingle = await request(app)
      .post(`/api/matches/${matchId}/ball`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ runsScored: 1, extraType: 'NO_BALL', extraRuns: 1 });
    assert.equal(nbSingle.status, 200);
    assert.equal(String(nbSingle.body.match.innings[0].striker), String(player2UserId));

    // Bye 1 rotates strike back to player1
    const byeSingle = await request(app)
      .post(`/api/matches/${matchId}/ball`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ extraType: 'BYE', extraRuns: 1 });
    assert.equal(byeSingle.status, 200);
    assert.equal(String(byeSingle.body.match.innings[0].striker), String(player1UserId));

    // Explicit swap strike & undo check
    const swapRes = await request(app)
      .post(`/api/matches/${matchId}/swap-strike`)
      .set('Authorization', `Bearer ${captainToken}`);
    assert.equal(swapRes.status, 200);
    assert.equal(String(swapRes.body.match.innings[0].striker), String(player2UserId));

    const undoRes = await request(app)
      .post(`/api/matches/${matchId}/undo-ball`)
      .set('Authorization', `Bearer ${captainToken}`);
    assert.equal(undoRes.status, 200);
    assert.equal(undoRes.body.match.innings[0].totalRuns, 4); // 1 + 1 + 2(NB+1)

    // Score remaining legal balls in Over 1 and verify bowler change required after 6 balls!
    // Currently 2 legal balls bowled; put player1 on strike and score 3 dots + 1 dot = 6 balls
    await request(app)
      .post(`/api/matches/${matchId}/set-players`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ strikerId: player1UserId, nonStrikerId: player2UserId });

    for (let b = 0; b < 4; b++) {
      await request(app)
        .post(`/api/matches/${matchId}/ball`)
        .set('Authorization', `Bearer ${captainToken}`)
        .send({ runsScored: b < 3 ? 6 : 0, extraType: 'NONE' });
    }

    const afterOver1 = await request(app).get(`/api/matches/${matchId}`);
    assert.equal(afterOver1.body.match.innings[0].balls, 6);
    assert.equal(afterOver1.body.match.innings[0].needsBowlerChange, true);

    // Same bowler rejected for over 2
    const sameBowlerFail = await request(app)
      .post(`/api/matches/${matchId}/ball`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ runsScored: 6, bowlerId: adminUserId });
    assert.equal(sameBowlerFail.status, 400);
    assert.equal(sameBowlerFail.body.code, 'BOWLER_CHANGE_REQUIRED');

    // Change bowler to Team B's Squad Member 8 clears needsBowlerChange
    const bowler2Id = teamBExtraIds[0].user;
    const setBowler2 = await request(app)
      .post(`/api/matches/${matchId}/set-players`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ strikerId: player1UserId, nonStrikerId: player2UserId, bowlerId: bowler2Id });
    assert.equal(setBowler2.status, 200);
    assert.equal(setBowler2.body.match.innings[0].needsBowlerChange, false);

    // Drive player1 through 50, 100, 150, 200 milestones while rotating bowlers after each over!
    const teamBBowlers = [adminUserId, ...teamBExtraIds.map((x) => x.user)];
    let bowlerTurnIdx = 1;
    let currentBalls = 6;
    const milestonesObserved = new Set();
    while (milestonesObserved.size < 4 && currentBalls < 42) {
      const bRes = await request(app)
        .post(`/api/matches/${matchId}/ball`)
        .set('Authorization', `Bearer ${captainToken}`)
        .send({ runsScored: 6, extraType: 'NONE' });
      assert.equal(bRes.status, 200, `ball failed at ${currentBalls}: ${JSON.stringify(bRes.body)}`);
      currentBalls = bRes.body.match.innings[0].balls;
      for (const m of bRes.body.newMilestones || []) milestonesObserved.add(m.milestone);
      if (bRes.body.match.innings[0].needsBowlerChange) {
        bowlerTurnIdx = (bowlerTurnIdx + 1) % teamBBowlers.length;
        const chBowler = await request(app)
          .post(`/api/matches/${matchId}/set-players`)
          .set('Authorization', `Bearer ${captainToken}`)
          .send({ bowlerId: teamBBowlers[bowlerTurnIdx] });
        assert.equal(chBowler.status, 200, `set-players bowler failed: ${JSON.stringify(chBowler.body)}`);
      }
      // Keep player1 on strike at end of over if rotated
      if (currentBalls % 6 === 0) {
        const chStrike = await request(app)
          .post(`/api/matches/${matchId}/set-players`)
          .set('Authorization', `Bearer ${captainToken}`)
          .send({ strikerId: player1UserId, nonStrikerId: player2UserId });
        assert.equal(chStrike.status, 200, `set-players strike failed: ${JSON.stringify(chStrike.body)}`);
      }
    }
    assert.ok(milestonesObserved.has(50));
    assert.ok(milestonesObserved.has(100));
    assert.ok(milestonesObserved.has(150));
    assert.ok(milestonesObserved.has(200));

    // Admin monitors live matches & corrects 1st innings score audibly down to 10 so chase auto-completes easily
    const liveList = await request(app)
      .get('/api/admin/matches?status=Live')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(liveList.status, 200);
    assert.ok(liveList.body.matches.some((m) => String(m._id) === String(matchId)));

    const corrRes = await request(app)
      .patch(`/api/admin/matches/${matchId}/correct`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        reason: 'Boundary & scoring calibration check',
        summary: 'Set 1st innings total to 10 runs for chase verification',
        inningsUpdates: [{ inningsNumber: 1, totalRuns: 10 }]
      });
    assert.equal(corrRes.status, 200);

    // Start 2nd innings and chase target (11 runs -> 2 sixes = 12) -> match auto-stops upon win!
    await request(app)
      .post(`/api/matches/${matchId}/second-innings`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ strikerId: adminUserId, nonStrikerId: bowler2Id, bowlerId: player2UserId });
    await request(app)
      .post(`/api/matches/${matchId}/ball`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ runsScored: 6, extraType: 'NONE' });
    const winBall = await request(app)
      .post(`/api/matches/${matchId}/ball`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ runsScored: 6, extraType: 'NONE' });
    assert.equal(winBall.status, 200);
    assert.equal(winBall.body.match.status, 'Completed');
    assert.ok(winBall.body.match.result.summary.includes('Deccan Royals won'));

    // Live scoring must reject new deliveries once match is won/completed
    const postWinBall = await request(app)
      .post(`/api/matches/${matchId}/ball`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ runsScored: 1 });
    assert.equal(postWinBall.status, 400);

    // Verify stats updated automatically for EVERY match participant (including squad members who did not bat)
    const p1Prof = await request(app).get(`/api/players/${player1UserId}`);
    assert.ok(p1Prof.body.player.stats.matches >= 1);
    assert.ok(p1Prof.body.player.stats.doubleHundreds >= 1);

    const sqMemberProf = await request(app).get(`/api/players/${teamAExtraIds[2].user}`);
    assert.ok(sqMemberProf.body.player.stats.matches >= 1);
  });

  it('TEST 29: Canceled match rejects new invitations', async () => {
    const m2 = await request(app)
      .post('/api/admin/matches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Rain Washout Match', teamAId, teamBId, oversPerSide: 5, playingXISize: 3 });
    const m2Id = m2.body.match._id;

    const cancelRes = await request(app)
      .patch(`/api/admin/matches/${m2Id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Heavy rain on pitch' });
    assert.equal(cancelRes.status, 200);

    const invFail = await request(app)
      .post(`/api/matches/${m2Id}/invitations`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ teamId: teamAId, phone: '9876543210' });
    assert.equal(invFail.status, 400);
  });

  it('TEST 7, 8, 9, 10, 11: Complaint workflow, internal notes isolation, notifications', async () => {
    const createCmp = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${player1Token}`)
      .field('title', 'Scoring correction follow-up')
      .field('category', 'Match Scoring Issue')
      .field('description', 'Please verify my strike rate from the last match.')
      .field('relatedMatch', matchId);
    assert.equal(createCmp.status, 201);
    complaintId = createCmp.body.complaint._id;

    // Another player cannot access private complaint
    const otherAccess = await request(app)
      .get(`/api/complaints/${complaintId}`)
      .set('Authorization', `Bearer ${player2Token}`);
    assert.equal(otherAccess.status, 403);

    // Admin adds internal note (must stay hidden from player)
    const noteRes = await request(app)
      .post(`/api/admin/complaints/${complaintId}/note`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ note: 'Internal check: verified video replay.' });
    assert.equal(noteRes.status, 200);

    // Admin requests more info
    const reqInfo = await request(app)
      .post(`/api/admin/complaints/${complaintId}/request-info`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'Please confirm which over number you refer to.' });
    assert.equal(reqInfo.status, 200);
    assert.equal(reqInfo.body.complaint.status, 'Waiting for Information');

    // Player replies & cannot see adminNotes
    const playerView = await request(app)
      .get(`/api/complaints/${complaintId}`)
      .set('Authorization', `Bearer ${player1Token}`);
    assert.equal(playerView.status, 200);
    assert.equal(playerView.body.complaint.adminNotes, undefined);

    const replyRes = await request(app)
      .post(`/api/complaints/${complaintId}/reply`)
      .set('Authorization', `Bearer ${player1Token}`)
      .field('message', 'Over 1 ball 1 boundary check.');
    assert.equal(replyRes.status, 200);
    assert.equal(replyRes.body.complaint.status, 'Under Review');

    // Admin resolves complaint
    const resolveRes = await request(app)
      .patch(`/api/admin/complaints/${complaintId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'Resolved',
        reason: 'Scorecard confirmed accurate',
        resolutionMessage: 'Reviewed over 1 ball 1 and updated scorecard.'
      });
    assert.equal(resolveRes.status, 200);
    assert.equal(resolveRes.body.complaint.status, 'Resolved');

    // Player received complaint notifications
    const notifs = await request(app)
      .get('/api/notifications/my')
      .set('Authorization', `Bearer ${player1Token}`);
    assert.equal(notifs.status, 200);
    assert.ok(notifs.body.notifications.some((n) => n.type === 'COMPLAINT_RESOLVED'));
  });

  it('TEST 12 & 13: Admin blocks/unblocks player & team with audit log', async () => {
    const blkP = await request(app)
      .patch(`/api/admin/players/${player2UserId}/block`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Code of conduct violation' });
    assert.equal(blkP.status, 200);

    // Blocked player cannot call authenticated endpoints
    const blockedReq = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${player2Token}`);
    assert.equal(blockedReq.status, 401); // tokenVersion incremented + account blocked

    const unblkP = await request(app)
      .patch(`/api/admin/players/${player2UserId}/unblock`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Appeal approved' });
    assert.equal(unblkP.status, 200);

    const blkT = await request(app)
      .patch(`/api/admin/teams/${teamBId}/block`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Pending roster review' });
    assert.equal(blkT.status, 200);

    const unblkT = await request(app)
      .patch(`/api/admin/teams/${teamBId}/unblock`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Roster verified' });
    assert.equal(unblkT.status, 200);
  });

  it('TEST 16-24 & 28: Customizable auctions, virtual purses, atomic sales, concurrency, spectator denial', async () => {
    // Organizer creates tournament first
    const trRes = await request(app)
      .post('/api/tournaments')
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ name: 'Hyderabad Local Cup', ballType: 'Leather Ball', teamIds: [teamAId, teamBId] });
    assert.equal(trRes.status, 201);
    tournamentId = trRes.body.tournament._id;

    // Owner 1 creates a team for bidding
    const tC = await request(app)
      .post('/api/teams')
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({ name: 'Cyberabad Kings', shortName: 'CYK' });
    assert.equal(tC.status, 201);
    const teamCId = tC.body.team._id;

    // Organizer rejects invalid player bidding timer outside 5s - 30s
    const badTimerLow = await request(app)
      .post('/api/auctions')
      .set('Authorization', `Bearer ${captainToken}`)
      .send({
        name: 'Too Fast Auction',
        startingPursePerTeam: 5000,
        minPlayerBasePrice: 100,
        minBidIncrement: 50,
        countdownSeconds: 3
      });
    assert.equal(badTimerLow.status, 400);

    const badTimerHigh = await request(app)
      .post('/api/auctions')
      .set('Authorization', `Bearer ${captainToken}`)
      .send({
        name: 'Too Slow Auction',
        startingPursePerTeam: 5000,
        minPlayerBasePrice: 100,
        minBidIncrement: 50,
        countdownSeconds: 45
      });
    assert.equal(badTimerHigh.status, 400);

    // Organizer creates customizable auction with 5-30s timer & scheduled start countdown
    const aucRes = await request(app)
      .post('/api/auctions')
      .set('Authorization', `Bearer ${captainToken}`)
      .send({
        name: 'Hyderabad Premier Virtual Auction',
        tournamentId,
        ballType: 'Leather Ball',
        participatingTeamsCount: 4,
        playersPerTeam: 12,
        minSquadSize: 2,
        maxSquadSize: 5,
        playingXISize: 5,
        startingPursePerTeam: 10000,
        minPlayerBasePrice: 500,
        minBidIncrement: 200,
        countdownSeconds: 20,
        scheduledStartTime: new Date(Date.now() + 90 * 60 * 1000).toISOString(),
        teams: [{ team: teamBId, customPurse: 3000 }]
      });
    assert.equal(aucRes.status, 201);
    assert.equal(aucRes.body.auction.countdownSeconds, 20);
    assert.ok(aucRes.body.auction.randomCategoryOrder.includes('Batsman'));
    assert.ok(aucRes.body.auction.randomCategoryOrder.includes('All-Rounder'));
    assert.ok(aucRes.body.auction.randomCategoryOrder.includes('Bowler'));
    auctionId = aucRes.body.auction._id;

    // Team Owner self-registers team in auction before start & gets purse initialized
    const regTeamRes = await request(app)
      .post(`/api/auctions/${auctionId}/teams/register`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({ teamId: teamCId });
    assert.equal(regTeamRes.status, 201);

    // Add player1 & player2 to auction pool
    await request(app)
      .post(`/api/auctions/${auctionId}/players`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ playerId: player1UserId, basePrice: 1000, category: 'Batsman' });
    await request(app)
      .post(`/api/auctions/${auctionId}/players`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ playerId: player2UserId, basePrice: 500, category: 'Bowler' });

    // Start auction & select Player 1
    await request(app)
      .post(`/api/auctions/${auctionId}/start`)
      .set('Authorization', `Bearer ${captainToken}`);
    await request(app)
      .post(`/api/auctions/${auctionId}/select-player`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ playerId: player1UserId });

    // TEST 28: Spectator cannot bid
    const specBid = await request(app)
      .post(`/api/auctions/${auctionId}/bids`)
      .set('Authorization', `Bearer ${spectatorToken}`)
      .send({ teamId: teamCId, amount: 1000 });
    assert.equal(specBid.status, 403);

    // Owner cannot bid for unrelated team
    const crossBid = await request(app)
      .post(`/api/auctions/${auctionId}/bids`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({ teamId: teamBId, amount: 1000 });
    assert.equal(crossBid.status, 403);

    // TEST 18: Authorized team owner places valid bid
    const bid1 = await request(app)
      .post(`/api/auctions/${auctionId}/bids`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({ teamId: teamCId, amount: 1500 });
    assert.equal(bid1.status, 200);

    // TEST 19: Bid exceeding teamB's 3000 purse rejected
    const overPurseBid = await request(app)
      .post(`/api/auctions/${auctionId}/bids`)
      .set('Authorization', `Bearer ${owner2Token}`)
      .send({ teamId: teamBId, amount: 3500 });
    assert.equal(overPurseBid.status, 400);

    // TEST 23: Simultaneous competing bids from same level handled safely (only 1 wins that price, second gets increment/conflict rejection)
    const [simA, simB] = await Promise.all([
      request(app)
        .post(`/api/auctions/${auctionId}/bids`)
        .set('Authorization', `Bearer ${owner2Token}`)
        .send({ teamId: teamBId, amount: 2000 }),
      request(app)
        .post(`/api/auctions/${auctionId}/bids`)
        .set('Authorization', `Bearer ${owner2Token}`)
        .send({ teamId: teamBId, amount: 2000 })
    ]);
    const simStatuses = [simA.status, simB.status].sort();
    assert.deepEqual(simStatuses, [200, 400]);

    // Owner1 bids 2500
    const bid2 = await request(app)
      .post(`/api/auctions/${auctionId}/bids`)
      .set('Authorization', `Bearer ${owner1Token}`)
      .send({ teamId: teamCId, amount: 2500 });
    assert.equal(bid2.status, 200);

    // TEST 20 & 21: Successful sale deducts virtual coins, creates transaction & IMMEDIATELY adds bought player to winning Team roster
    const sellRes = await request(app)
      .post(`/api/auctions/${auctionId}/sell`)
      .set('Authorization', `Bearer ${captainToken}`);
    assert.equal(sellRes.status, 200);
    assert.equal(sellRes.body.purse.remainingCoins, 7500);
    assert.equal(sellRes.body.transaction.amount, 2500);
    assert.equal(sellRes.body.transaction.balanceBefore, 10000);
    assert.equal(sellRes.body.transaction.balanceAfter, 7500);

    const boughtTeamCheck = await request(app).get(`/api/teams/${teamCId}`);
    assert.equal(boughtTeamCheck.status, 200);
    assert.ok(boughtTeamCheck.body.team.players.some((p) => String(p._id || p) === String(player1UserId)));

    // Organizer draws next player randomly from remaining Batsman / All-Rounder / Bowler categories
    const nextRand = await request(app)
      .post(`/api/auctions/${auctionId}/next-player`)
      .set('Authorization', `Bearer ${captainToken}`);
    assert.equal(nextRand.status, 200);
    assert.equal(String(nextRand.body.auction.currentLot.player._id), String(player2UserId));

    // TEST 22: Duplicate player purchase prevented (cannot select already Sold player)
    const reselectSold = await request(app)
      .post(`/api/auctions/${auctionId}/select-player`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ playerId: player1UserId });
    assert.equal(reselectSold.status, 400);

    // End auction control tested AFTER socket test or keep auction live for socket test, then test end!
    const endCheckAuc = await request(app)
      .post('/api/auctions')
      .set('Authorization', `Bearer ${captainToken}`)
      .send({
        name: 'Quick Start-End Auction',
        startingPursePerTeam: 5000,
        minPlayerBasePrice: 100,
        minBidIncrement: 50,
        countdownSeconds: 10
      });
    assert.equal(endCheckAuc.status, 201);
    const endAucId = endCheckAuc.body.auction._id;
    await request(app)
      .post(`/api/auctions/${endAucId}/players`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ playerId: player1UserId, basePrice: 200, category: 'All-Rounder' });
    const startAutoRes = await request(app)
      .post(`/api/auctions/${endAucId}/start`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ autoSelectFirst: true });
    assert.equal(startAutoRes.status, 200);
    assert.equal(startAutoRes.body.auction.status, 'Live');
    assert.equal(startAutoRes.body.auction.currentLot.status, 'Currently Bidding');
    const endAucRes = await request(app)
      .post(`/api/auctions/${endAucId}/end`)
      .set('Authorization', `Bearer ${captainToken}`);
    assert.equal(endAucRes.status, 200);
    assert.equal(endAucRes.body.auction.status, 'Completed');

    // TEST 24: Admin monitors auctions & overview real MongoDB counts
    const adminAuc = await request(app)
      .get('/api/admin/auctions')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminAuc.status, 200);
    assert.ok(adminAuc.body.auctions.length >= 1);

    const overview = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(overview.status, 200);
    assert.ok(overview.body.cards.totalRegisteredPlayers >= 6);
    assert.ok(overview.body.cards.totalTeams >= 3);
    assert.ok(overview.body.cards.totalMatches >= 2);
  });

  it('Player uploads stats by image with review status and every player can start an individual match', async () => {
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde
    ]);

    const uploadRes = await request(app)
      .post('/api/players/me/stats-screenshot')
      .set('Authorization', `Bearer ${player1Token}`)
      .field('caption', 'District Cup Stats')
      .field('matches', '12')
      .field('runs', '410')
      .field('highScore', '88')
      .field('wickets', '7')
      .attach('screenshot', pngHeader, { filename: 'stats.png', contentType: 'image/png' });

    assert.equal(uploadRes.status, 201);
    assert.equal(uploadRes.body.statsImageStatus, 'Pending Review');
    assert.equal(uploadRes.body.screenshot.status, 'Pending Review');
    assert.equal(uploadRes.body.screenshot.claimedStats.runs, 410);

    const shotId = uploadRes.body.screenshot._id;
    const approveShot = await request(app)
      .patch(`/api/admin/players/${player1UserId}/stats-screenshots/${shotId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'Approved', reason: 'Verified tournament scorecard' });
    assert.equal(approveShot.status, 200);
    assert.equal(approveShot.body.player.statsImageStatus, 'Verified');
    assert.ok(approveShot.body.player.stats.runs >= 410);

    // Reject starting individual match with plain guest names or fewer than 8 registered players
    const unregFail = await request(app)
      .post('/api/matches/individual')
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({
        title: 'Invalid Guest Match',
        teamAName: 'Street Strikers',
        teamBName: 'Park Blazers',
        teamAPlayers: 'Guest1, Guest2',
        teamBPlayers: 'Guest3',
        autoStart: true
      });
    assert.equal(unregFail.status, 400);
    assert.equal(unregFail.body.code, 'REGISTERED_PLAYERS_ONLY');

    const tooFewIndividual = await request(app)
      .post('/api/matches/individual')
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({
        title: 'Gully Evening Match',
        teamAName: 'Street Strikers',
        teamBName: 'Park Blazers',
        oversPerSide: 2,
        playingXISize: 8,
        ballType: 'Tennis Ball',
        autoStart: true
      });
    assert.equal(tooFewIndividual.status, 400);
    assert.equal(tooFewIndividual.body.code, 'MIN_TEAM_MEMBERS_REQUIRED');

    // Create Individual Match with all 8+8 registered players added by their mobile numbers!
    // UnverifiedToken creates Side A (creator = auto included + 7 Squad Members 1..7), Side B = 8 registered phones (Squad Members 8..14 + owner2)
    const indMatchRes = await request(app)
      .post('/api/matches/individual')
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({
        title: 'Gully Evening Match',
        teamAName: 'Street Strikers',
        teamBName: 'Park Blazers',
        oversPerSide: 2,
        playingXISize: 8,
        ballType: 'Tennis Ball',
        teamAPhones: [
          '9111100001', '9111100002', '9111100003', '9111100004',
          '9111100005', '9111100006', '9111100007'
        ],
        teamBPhones: [
          '9111100008', '9111100009', '9111100010', '9111100011',
          '9111100012', '9111100013', '9111100014', '9876543214'
        ],
        autoStart: true,
        tossWinnerSide: 'teamA',
        tossDecision: 'Bat'
      });
    assert.equal(indMatchRes.status, 201);
    assert.equal(indMatchRes.body.match.isIndividual, true);
    assert.equal(indMatchRes.body.match.status, 'Live');

    const indMatchId = indMatchRes.body.match._id;

    // Unrelated player cannot score on this individual match
    const hijackRes = await request(app)
      .post(`/api/matches/${indMatchId}/ball`)
      .set('Authorization', `Bearer ${captainToken}`)
      .send({ runsScored: 4 });
    assert.equal(hijackRes.status, 403);

    // Creator (Side A Captain) scores a single and strike swaps from Unverified Player -> Squad Member 1
    const singleInd = await request(app)
      .post(`/api/matches/${indMatchId}/ball`)
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({ runsScored: 1, extraType: 'NONE' });
    assert.equal(singleInd.status, 200);
    assert.equal(singleInd.body.match.innings[0].strikerName, 'Squad Member 1');
    assert.equal(singleInd.body.match.innings[0].nonStrikerName, 'Unverified Player');

    // Finish over 1 -> must swap bowler to another Side B registered player before over 2
    for (let b = 0; b < 4; b++) {
      await request(app)
        .post(`/api/matches/${indMatchId}/ball`)
        .set('Authorization', `Bearer ${unverifiedToken}`)
        .send({ runsScored: 0, extraType: 'NONE' });
    }
    const ball6Single = await request(app)
      .post(`/api/matches/${indMatchId}/ball`)
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({ runsScored: 1, extraType: 'NONE' });
    assert.equal(ball6Single.status, 200);
    assert.equal(ball6Single.body.match.innings[0].balls, 6);
    assert.equal(ball6Single.body.match.innings[0].needsBowlerChange, true);

    const indBowler2 = indMatchRes.body.match.individualRoster.teamB[1];
    await request(app)
      .post(`/api/matches/${indMatchId}/set-players`)
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({ bowlerId: indBowler2.user, bowlerName: indBowler2.name });

    const ball1Over2 = await request(app)
      .post(`/api/matches/${indMatchId}/ball`)
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({ runsScored: 6, extraType: 'NONE' });
    assert.equal(ball1Over2.status, 200);
    assert.equal(ball1Over2.body.match.innings[0].totalRuns, 8);

    const secInn = await request(app)
      .post(`/api/matches/${indMatchId}/second-innings`)
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({});
    assert.equal(secInn.status, 200);

    await request(app)
      .post(`/api/matches/${indMatchId}/ball`)
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({ runsScored: 2, extraType: 'NONE' });

    const doneInd = await request(app)
      .post(`/api/matches/${indMatchId}/complete`)
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({});
    assert.equal(doneInd.status, 200);
    assert.equal(doneInd.body.match.status, 'Completed');
    assert.ok(doneInd.body.match.result.summary.includes('Street Strikers'));
  });

  it('Socket.IO authenticated real-time auction updates & CSRF cookie security work end-to-end', async () => {
    const { io: ioClient } = require('../../frontend/node_modules/socket.io-client');

    // Unauthenticated socket rejected
    await assert.rejects(
      () =>
        new Promise((resolve, reject) => {
          const badSock = ioClient(baseUrl, { transports: ['websocket'], reconnection: false });
          badSock.on('connect', () => {
            badSock.close();
            resolve('connected');
          });
          badSock.on('connect_error', (err) => {
            badSock.close();
            reject(err);
          });
        })
    );

    // Authenticated owner socket receives auction state and rejects spectator/unauthorized socket bids
    const specSocket = ioClient(baseUrl, {
      auth: { token: spectatorToken },
      transports: ['websocket'],
      reconnection: false
    });
    await new Promise((resolve) => specSocket.on('connect', resolve));

    const joinedState = await new Promise((resolve) => {
      specSocket.once('auction:state', resolve);
      specSocket.emit('auction:join', { auctionId });
    });
    assert.equal(joinedState._id, auctionId);

    const specAck = await new Promise((resolve) => {
      specSocket.emit('auction:placeBid', { auctionId, teamId: teamBId, amount: 600 }, resolve);
    });
    assert.equal(specAck.success, false);
    specSocket.close();

    // Cookie-authenticated request without CSRF header rejected; with CSRF header accepted
    const agent = request.agent(app);
    const loginRes = await agent.post('/api/auth/login').send({
      phone: '9876543210',
      password: 'Password@123'
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.csrfToken);

    const noCsrf = await agent.patch('/api/players/me').send({ location: 'Mumbai' });
    assert.equal(noCsrf.status, 403);

    const withCsrf = await agent
      .patch('/api/players/me')
      .set('X-CSRF-Token', loginRes.body.csrfToken)
      .send({ location: 'Bengaluru' });
    assert.equal(withCsrf.status, 200);
  });

  it('Admin password change invalidates prior sessions & audit log is append-only', async () => {
    const chPass = await request(app)
      .post('/api/admin/change-password')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ currentPassword: 'SuperAdmin@2026!', newPassword: 'NewStrongAdmin@2026!' });
    assert.equal(chPass.status, 200);
    assert.equal(chPass.body.requiresReauth, true);

    // Old adminToken must now be rejected
    const staleRes = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(staleRes.status, 401);

    // Login with new password succeeds
    const relogin = await request(app)
      .post('/api/admin/login')
      .send({ phone: '7893124358', password: 'NewStrongAdmin@2026!' });
    assert.equal(relogin.status, 200);
    adminToken = relogin.body.token;

    // Verify AdminActivityLog append-only protection
    await assert.rejects(() => AdminActivityLog.deleteMany({}), /append-only/);

    // Verify deployment health endpoint reports database connectivity
    const health = await request(app).get('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');
    assert.equal(health.body.database, 'connected');

    // Verify local development OTP sandbox hashes OTP safely while production still blocks simulated OTP
    const envCfg = require('../config/env');
    const prevEnv = envCfg.nodeEnv;
    const prevAllow = envCfg.allowDevOtp;
    try {
      envCfg.nodeEnv = 'development';
      envCfg.allowDevOtp = true;
      const devCaps = otpService.getOtpCapabilities();
      assert.equal(devCaps.devSandboxEnabled, true);
      assert.equal(devCaps.otpDispatchAvailable, true);

      const devSent = await otpService.sendVerificationOtp('+919999888877');
      assert.equal(devSent.provider, 'dev_sandbox');
      assert.ok(devSent.otpCodeHash);
      assert.ok(/^\d{6}$/.test(devSent.devOtpCode));

      const wrongDevCheck = await otpService.verifyVerificationOtp('+919999888877', '000000', {
        otpCodeHash: devSent.otpCodeHash
      });
      assert.equal(wrongDevCheck.valid, false);

      const okDevCheck = await otpService.verifyVerificationOtp('+919999888877', devSent.devOtpCode, {
        otpCodeHash: devSent.otpCodeHash
      });
      assert.equal(okDevCheck.valid, true);

      envCfg.nodeEnv = 'production';
      envCfg.allowDevOtp = false;
      await assert.rejects(() => otpService.sendVerificationOtp('+919999888877'), /not configured/);

      // Check CORS origin helper strips trailing slashes & allows Vercel origins when configured
      assert.equal(envCfg.normalizeOrigin('https://local-cricket.vercel.app/'), 'https://local-cricket.vercel.app');
      assert.equal(envCfg.isOriginAllowed('http://localhost:5173/'), true);
    } finally {
      envCfg.nodeEnv = prevEnv;
      envCfg.allowDevOtp = prevAllow;
    }
  });

  it('Career Stats (30s/50s/100s/HS/Teams), Award Tags, Milestone Appreciations, Password Change/Reset, Organizer Requests, Tournament Scheduling, Match Start Approval & Admin Delete', async () => {
    const Player = require('../models/Player');
    const envCfg = require('../config/env');

    // 1. Register player with sendOtp: true under dev sandbox & reset password via Mobile OTP
    const prevAllow = envCfg.allowDevOtp;
    envCfg.allowDevOtp = true;
    envCfg.nodeEnv = 'development';
    let flowToken = '';
    try {
      const regFlow = await request(app).post('/api/auth/register').send({
        fullName: 'Rahul Flow',
        phone: '9222200001',
        password: 'OldPass@123',
        playingRole: 'All-Rounder',
        sendOtp: true
      });
      assert.equal(regFlow.status, 201);
      assert.equal(regFlow.body.otpDispatch.sent, true);
      assert.ok(/^\d{6}$/.test(regFlow.body.otpDispatch.devOtp));
      flowToken = regFlow.body.token;

      const verFlow = await request(app)
        .post('/api/auth/verify-otp')
        .send({ phone: '9222200001', otp: regFlow.body.otpDispatch.devOtp });
      assert.equal(verFlow.status, 200);

      // Change password while logged in -> old password no longer works, new works
      const chPassRes = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${flowToken}`)
        .send({ currentPassword: 'OldPass@123', newPassword: 'MidPass@123' });
      assert.equal(chPassRes.status, 200);

      // Reset password via Forgot Password OTP flow
      const forgotOtp = await request(app)
        .post('/api/auth/forgot-password/send-otp')
        .send({ phone: '9222200001' });
      assert.equal(forgotOtp.status, 200);
      assert.ok(/^\d{6}$/.test(forgotOtp.body.devOtp));

      const resetDone = await request(app)
        .post('/api/auth/forgot-password/reset')
        .send({ phone: '9222200001', otp: forgotOtp.body.devOtp, newPassword: 'FinalPass@123' });
      assert.equal(resetDone.status, 200);

      const relogFlow = await request(app)
        .post('/api/auth/login')
        .send({ phone: '9222200001', password: 'FinalPass@123' });
      assert.equal(relogFlow.status, 200);
      flowToken = relogFlow.body.token;
    } finally {
      envCfg.nodeEnv = 'test';
      envCfg.allowDevOtp = prevAllow;
    }

    // 2. Player submits Organizer Request -> Admin approves -> Player now has ORGANIZER role
    const reqOrg = await request(app)
      .post('/api/auth/organizer-request')
      .set('Authorization', `Bearer ${flowToken}`)
      .send({ reason: 'Running weekend leather ball league in Secunderabad', city: 'Secunderabad' });
    assert.equal(reqOrg.status, 201);
    const orgReqId = reqOrg.body.request._id;

    const listOrgReqs = await request(app)
      .get('/api/admin/organizer-requests?status=Pending')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(listOrgReqs.status, 200);
    assert.ok(listOrgReqs.body.requests.some((r) => r._id === orgReqId));

    const approveOrg = await request(app)
      .patch(`/api/admin/organizer-requests/${orgReqId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Approved experienced club organizer' });
    assert.equal(approveOrg.status, 200);
    assert.ok(approveOrg.body.roles.includes('ORGANIZER'));

    // Also test direct "Make Organizer" by Admin on Owner 1
    const owner1Me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${owner1Token}`);
    const resolvedOwner1Id = owner1Me.body.user._id;
    const directPromote = await request(app)
      .patch(`/api/admin/players/${resolvedOwner1Id}/make-organizer`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Promoted Team Owner to Organizer' });
    assert.equal(directPromote.status, 200);
    assert.ok(directPromote.body.roles.includes('ORGANIZER'));

    // 3. Verify 30s, 50s, 100s, highScore & Milestone Appreciations (1000 runs, 100 wickets) + Match/Tournament Awards
    const shotApprove = await request(app)
      .patch(`/api/admin/players/${player1UserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ location: 'Hyderabad' });
    assert.equal(shotApprove.status, 200);

    await Player.updateOne(
      { user: player1UserId },
      {
        $set: {
          'stats.runs': 980,
          'stats.thirties': 4,
          'stats.fifties': 4,
          'stats.hundreds': 0,
          'stats.wickets': 99
        }
      }
    );

    // Approve a stats screenshot granting +40 runs, +1 thirty, +1 wicket -> crosses 1000 Runs & 100 Wickets & 5x 30s!
    const pngHdr = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde
    ]);
    const bigShot = await request(app)
      .post('/api/players/me/stats-screenshot')
      .set('Authorization', `Bearer ${player1Token}`)
      .field('caption', 'Career Milestone Card')
      .field('runs', '45')
      .field('thirties', '1')
      .field('wickets', '2')
      .field('highScore', '275')
      .attach('screenshot', pngHdr, { filename: 'milestone.png', contentType: 'image/png' });
    assert.equal(bigShot.status, 201);

    const approveMilestoneShot = await request(app)
      .patch(`/api/admin/players/${player1UserId}/stats-screenshots/${bigShot.body.screenshot._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'Approved', reason: 'Confirmed 1000 runs and 100 wickets' });
    assert.equal(approveMilestoneShot.status, 200);
    const updatedP1 = approveMilestoneShot.body.player;
    assert.ok(updatedP1.stats.runs >= 1000);
    assert.ok(updatedP1.stats.wickets >= 100);
    assert.ok(updatedP1.stats.thirties >= 5);
    assert.equal(updatedP1.stats.highScore, 275);
    assert.ok(updatedP1.appreciations.some((a) => a.code === 'RUNS_1000'));
    assert.ok(updatedP1.appreciations.some((a) => a.code === 'WICKETS_100'));
    assert.ok(updatedP1.appreciations.some((a) => a.code === 'THIRTIES_5'));

    // 4. Every active player (even unverified) can self-register into an auction without error
    const selfAuc = await request(app)
      .post('/api/auctions')
      .set('Authorization', `Bearer ${flowToken}`)
      .send({
        name: 'Open Community Player Auction',
        ballType: 'Tennis Ball',
        participatingTeamsCount: 4,
        playersPerTeam: 12,
        minSquadSize: 2,
        maxSquadSize: 8,
        playingXISize: 8,
        startingPursePerTeam: 8000,
        minPlayerBasePrice: 200,
        minBidIncrement: 100,
        countdownSeconds: 15,
        participationRules: {
          requireVerifiedPhone: false,
          requireAdminVerified: false,
          allowSelfRegistration: true
        }
      });
    assert.equal(selfAuc.status, 201);
    const openAucId = selfAuc.body.auction._id;

    const selfRegPool = await request(app)
      .post(`/api/auctions/${openAucId}/players`)
      .set('Authorization', `Bearer ${unverifiedToken}`)
      .send({});
    assert.equal(selfRegPool.status, 201);

    // 5. Organizer starts Tournament, schedules matches & Knockouts/Final, publishes Award tags
    const orgTrn = await request(app)
      .post('/api/tournaments')
      .set('Authorization', `Bearer ${flowToken}`)
      .send({ name: 'City Knockouts Trophy', ballType: 'Leather Ball', teamIds: [teamAId, teamBId] });
    assert.equal(orgTrn.status, 201);
    const orgTrnId = orgTrn.body.tournament._id;

    const trStart = await request(app)
      .post(`/api/tournaments/${orgTrnId}/start`)
      .set('Authorization', `Bearer ${flowToken}`)
      .send({});
    assert.equal(trStart.status, 200);
    assert.equal(trStart.body.tournament.status, 'Ongoing');

    const genSched = await request(app)
      .post(`/api/tournaments/${orgTrnId}/generate-schedule`)
      .set('Authorization', `Bearer ${flowToken}`)
      .send({
        teamIds: [teamAId, teamBId],
        totalMatches: 2,
        startDate: '2027-01-10',
        startTime: '17:00',
        venue: 'Gymkhana Ground',
        oversPerSide: 10,
        includeKnockouts: true
      });
    assert.equal(genSched.status, 201);
    assert.ok(genSched.body.createdCount >= 3);
    const scheduledFixtureId = genSched.body.matches[0]._id;

    const pubAwards = await request(app)
      .post(`/api/tournaments/${orgTrnId}/publish-results`)
      .set('Authorization', `Bearer ${flowToken}`)
      .send({
        winnerTeam: teamAId,
        playerOfTheTournament: player1UserId,
        bestPlayer: player1UserId,
        bestBowler: player2UserId,
        mvp: player1UserId,
        summary: 'Great tournament finale'
      });
    assert.equal(pubAwards.status, 200);

    const p1ProfileAfterAwards = await request(app).get(`/api/players/${player1UserId}`);
    assert.equal(p1ProfileAfterAwards.status, 200);
    assert.ok(p1ProfileAfterAwards.body.player.awards.mvp >= 1);
    assert.ok(p1ProfileAfterAwards.body.player.awards.bestPlayer >= 1);
    assert.ok(p1ProfileAfterAwards.body.player.awards.playerOfTheTournament >= 1);

    // 6. Match Start Approval Flow (Player/Organizer requests -> direct start blocked while Pending -> Admin approves -> Live)
    const teamAPhones = ['9111100001', '9111100002', '9111100003', '9111100004', '9111100005', '9111100006', '9111100007'];
    const teamBPhones = ['9111100008', '9111100009', '9111100010', '9111100011', '9111100012', '9111100013', '9111100014', '9876543214'];

    const reqMatchCreate = await request(app)
      .post('/api/matches/individual')
      .set('Authorization', `Bearer ${player1Token}`)
      .send({
        title: 'Admin Approval Derby',
        teamAName: 'Approval Lions',
        teamBName: 'Approval Tigers',
        oversPerSide: 4,
        playingXISize: 8,
        teamAPhones: teamAPhones,
        teamBPhones: teamBPhones,
        requestApproval: true
      });
    assert.equal(reqMatchCreate.status, 201);
    const reqMatchId = reqMatchCreate.body.match._id;
    assert.equal(reqMatchCreate.body.match.startApproval.status, 'Pending');
    assert.equal(reqMatchCreate.body.match.status, 'Scheduled');

    // Direct start before Admin approval is blocked with 403
    const blockedStart = await request(app)
      .post(`/api/matches/${reqMatchId}/start`)
      .set('Authorization', `Bearer ${player1Token}`)
      .send({ tossWinnerSide: 'teamA', decision: 'Bat' });
    assert.equal(blockedStart.status, 403);
    assert.equal(blockedStart.body.code, 'START_APPROVAL_REQUIRED');

    // Super Admin approves & match starts Live
    const adminApproveMatch = await request(app)
      .patch(`/api/admin/matches/${reqMatchId}/approve-start`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Approved for prime slot', autoStart: true });
    assert.equal(adminApproveMatch.status, 200);
    assert.equal(adminApproveMatch.body.match.status, 'Live');

    // Complete match & assign Best Player / POTM / MVP / Best Bowler tags on Individual Match
    const indComplete = await request(app)
      .post(`/api/matches/${reqMatchId}/complete`)
      .set('Authorization', `Bearer ${player1Token}`)
      .send({
        playerOfTheMatch: player1UserId,
        mvp: player1UserId,
        bestPlayer: player1UserId,
        bestBowler: player2UserId,
        summary: 'Approval Lions won comfortably'
      });
    assert.equal(indComplete.status, 200);

    // 7. Admin Deletes Match, Tournament, and Auction cleanly
    const delMatch = await request(app)
      .delete(`/api/admin/matches/${scheduledFixtureId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Duplicate fixture removed by admin' });
    assert.equal(delMatch.status, 200);

    const delTrn = await request(app)
      .delete(`/api/admin/tournaments/${orgTrnId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Test cleanup by admin' });
    assert.equal(delTrn.status, 200);

    const delAuc = await request(app)
      .delete(`/api/admin/auctions/${openAucId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Test auction cleanup by admin' });
    assert.equal(delAuc.status, 200);
  });

  it('Hardening: supports multi-country OTP recovery, CSRF-exempt password reset, Fast2SMS, and ReDoS-safe searches', async () => {
    // 1. ReDoS / malformed regex search strings across endpoints must return 200 cleanly
    const redosUrls = [
      ['/api/players?search=%5B((', player1Token],
      ['/api/teams?search=%5B((', player1Token],
      ['/api/matches?search=%5B((', player1Token],
      ['/api/tournaments?search=%5B((', player1Token],
      ['/api/auctions?search=%5B((', player1Token],
      ['/api/complaints/my?search=%5B((', player1Token],
      ['/api/admin/players?search=%5B((', adminToken]
    ];
    for (const [url, token] of redosUrls) {
      const searchRes = await request(app).get(url).set('Authorization', `Bearer ${token}`);
      assert.equal(searchRes.status, 200, `Expected 200 for ReDoS search ${url}`);
    }

    // 2. Register with countryCode + sendOtp: true -> otpState.otpPending should allow immediate OTP box without resend 429
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        fullName: 'Multi Country Player',
        countryCode: '+91',
        phone: '9876501122',
        password: 'Password@123',
        roles: ['PLAYER'],
        sendOtp: true
      });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.body.otpDispatch?.sent, true);
    assert.equal(regRes.body.otpDispatch?.cooldownSeconds, 30);
    const multiToken = regRes.body.token;

    const verMePending = await request(app)
      .get('/api/verifications/me')
      .set('Authorization', `Bearer ${multiToken}`);
    assert.equal(verMePending.status, 200);
    assert.equal(verMePending.body.otpState?.otpPending, true);
    assert.ok(verMePending.body.otpState?.cooldownRemainingSeconds > 0);

    const verConfirm = await request(app)
      .post('/api/auth/verify-otp')
      .send({ countryCode: '+91', phone: '9876501122', otp: '482910' });
    assert.equal(verConfirm.status, 200);
    assert.equal(verConfirm.body.user.phoneVerified, true);

    const verMeDone = await request(app)
      .get('/api/verifications/me')
      .set('Authorization', `Bearer ${multiToken}`);
    assert.equal(verMeDone.status, 200);
    assert.equal(verMeDone.body.otpState?.otpPending, false);

    // 3. Forgot password OTP endpoints succeed even when CSRF cookie is present without X-CSRF-Token header
    const forgotSend = await request(app)
      .post('/api/auth/forgot-password/send-otp')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', 'lc_csrf_token=csrf_cookie_present')
      .send({ countryCode: '+91', phone: '9876501122' });
    assert.equal(forgotSend.status, 200);

    const forgotReset = await request(app)
      .post('/api/auth/forgot-password/reset')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', 'lc_csrf_token=csrf_cookie_present')
      .send({
        countryCode: '+91',
        phone: '9876501122',
        otp: '482910',
        newPassword: 'NewStrongPass@123'
      });
    assert.equal(forgotReset.status, 200);

    const loginAfterReset = await request(app)
      .post('/api/auth/login')
      .send({ countryCode: '+91', phone: '9876501122', password: 'NewStrongPass@123' });
    assert.equal(loginAfterReset.status, 200);
    assert.ok(loginAfterReset.body.token);

    // 4. Fast2SMS provider HTTP dispatch + HMAC hash verification (mocked fetch double)
    const envConfig = require('../config/env');
    const origFastKey = envConfig.fast2smsApiKey;
    const origFastRoute = envConfig.fast2smsRoute;
    const origFetch = global.fetch;
    let fastPayload = null;
    try {
      otpService.setOtpProviderForTests(null);
      envConfig.fast2smsApiKey = 'test_fast2sms_api_key';
      envConfig.fast2smsRoute = 'q';
      global.fetch = async (url, opts) => {
        fastPayload = JSON.parse(opts.body);
        return new Response(JSON.stringify({ return: true, request_id: 'F2S-TEST-99' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };

      const sendFast = await otpService.sendVerificationOtp('+919876509988');
      assert.equal(sendFast.provider, 'fast2sms');
      assert.equal(fastPayload.numbers, '9876509988');
      const codeMatch = String(fastPayload.message).match(/\b(\d{6})\b/);
      assert.ok(codeMatch && codeMatch[1]);

      const verifyGood = await otpService.verifyVerificationOtp('+919876509988', codeMatch[1], {
        verificationProvider: 'fast2sms',
        otpCodeHash: sendFast.otpCodeHash,
        providerReference: sendFast.reference
      });
      assert.equal(verifyGood.valid, true);

      const wrongCode = codeMatch[1] === '000000' ? '111111' : '000000';
      const verifyBad = await otpService.verifyVerificationOtp('+919876509988', wrongCode, {
        verificationProvider: 'fast2sms',
        otpCodeHash: sendFast.otpCodeHash,
        providerReference: sendFast.reference
      });
      assert.equal(verifyBad.valid, false);
    } finally {
      global.fetch = origFetch;
      envConfig.fast2smsApiKey = origFastKey;
      envConfig.fast2smsRoute = origFastRoute;
      otpService.setOtpProviderForTests(testDoubleProvider);
    }
  });
});
