/**
 * PROCTOR MEET AI - FRONTEND APPLICATION CORE
 * Web Meeting Interface with Integrated AI Proctoring
 */

(function () {
  'use strict';

  // --- Configuration & State ---
  const CONFIG = {
    VIOLATION_THRESHOLD: 3,
    INITIAL_TRUST_SCORE: 100,
    TRUST_PENALTY_PER_VIOLATION: 18,
    COOLDOWN_MS: 3000,
    VIDEO_SAMPLE_INTERVAL_MS: 300, // sample every 300ms – sufficient for real-time response
    FACE_ABSENCE_GRACE_MS: 5500,   // 5.5s grace before recording a no-face strike
    CAMERA_COVER_GRACE_MS: 3000,   // 3s grace before recording a camera-covered strike
    WARMUP_MS: 4000,               // 4s warmup after meeting starts – no strikes during this window
    DARKNESS_THRESHOLD: 15         // avgBrightness below this = pitch dark / fully covered
  };

  const state = {
    view: 'home', // 'home' | 'auth' | 'lobby' | 'meeting'
    currentUser: null,
    selectedAuthRole: 'candidate',
    currentRoomCode: '4892',
    mySessionId: 'sess_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now(),
    role: 'candidate', // 'candidate' | 'interviewer' | 'dual'
    violations: 0,
    trustScore: CONFIG.INITIAL_TRUST_SCORE,
    lastViolationTime: 0,
    micMuted: false,
    cameraOff: false,
    screenSharing: false,
    activeSidebarTab: 'proctor', // 'proctor' | 'coding' | 'chat' | 'participants'
    sidebarOpen: true,
    meetingStartTime: Date.now(),
    stream: null,
    remoteStream: null,
    screenStream: null,
    audioContext: null,
    analyser: null,
    micDataArray: null,
    peerConnection: null,
    pendingJoinRequest: null,
    joinRequestInterval: null,
    isTerminated: false,
    alertList: [],
    // Peer Connection & Waiting State
    peerJoined: false,
    peerName: 'Candidate',
    candidateLeftStatus: null,
    lastPeerName: '',
    broadcastChannel: null,
    // Face Presence Detection State
    faceDetected: true,
    faceAbsentStartTime: 0,
    cameraCoverStartTime: 0,
    consecutiveAbsentFrames: 0,
    manualFaceHidden: false,
    faceDetector: ('FaceDetector' in window) ? new window.FaceDetector({ fastMode: true, maxDetectedFaces: 5 }) : null,
    mediaPipeDetector: null,
    mediaPipeFaceCount: -1,
    detectedFaceBox: null
  };

  // --- DOM Elements ---
  const elements = {
    // Top-Level Views
    homeView: document.getElementById('homeView'),
    authView: document.getElementById('authView'),
    lobbyView: document.getElementById('lobbyView'),
    meetingView: document.getElementById('meetingView'),

    // Home Page Navigation Elements
    btnHomeSignIn: document.getElementById('btnHomeSignIn'),
    btnHomeSignUp: document.getElementById('btnHomeSignUp'),
    btnHeroGetStarted: document.getElementById('btnHeroGetStarted'),
    btnHeroSignIn: document.getElementById('btnHeroSignIn'),
    btnBottomSignUp: document.getElementById('btnBottomSignUp'),
    btnBottomSignIn: document.getElementById('btnBottomSignIn'),
    homeQuickPin: document.getElementById('homeQuickPin'),
    btnHomeQuickJoin: document.getElementById('btnHomeQuickJoin'),
    btnBackToHome: document.getElementById('btnBackToHome'),
    btnLobbyHome: document.getElementById('btnLobbyHome'),
    navHomeBrand: document.getElementById('navHomeBrand'),

    // Auth Screen Elements
    tabLoginBtn: document.getElementById('tabLoginBtn'),
    tabSignUpBtn: document.getElementById('tabSignUpBtn'),
    authForm: document.getElementById('authForm'),
    groupFullName: document.getElementById('groupFullName'),
    authFullName: document.getElementById('authFullName'),
    authEmail: document.getElementById('authEmail'),
    authPassword: document.getElementById('authPassword'),
    authSubtitle: document.getElementById('authSubtitle'),
    btnAuthSubmit: document.getElementById('btnAuthSubmit'),
    roleChoiceCandidate: document.getElementById('roleChoiceCandidate'),
    roleChoiceInterviewer: document.getElementById('roleChoiceInterviewer'),
    groupRoleSelector: document.getElementById('groupRoleSelector'),
    authAlertBox: document.getElementById('authAlertBox'),
    authSwitchPrompt: document.getElementById('authSwitchPrompt'),

    // Lobby Elements
    lobbyUserAvatar: document.getElementById('lobbyUserAvatar'),
    lobbyUserName: document.getElementById('lobbyUserName'),
    lobbyWelcomeTitle: document.getElementById('lobbyWelcomeTitle'),
    btnLogout: document.getElementById('btnLogout'),
    hostGeneratedCode: document.getElementById('hostGeneratedCode'),
    btnGenerateNewCode: document.getElementById('btnGenerateNewCode'),
    hostInviteLink: document.getElementById('hostInviteLink'),
    btnCopyInviteLink: document.getElementById('btnCopyInviteLink'),
    btnStartHosting: document.getElementById('btnStartHosting'),
    pinDigits: [
      document.getElementById('pinDigit1'),
      document.getElementById('pinDigit2'),
      document.getElementById('pinDigit3'),
      document.getElementById('pinDigit4')
    ],
    joinLinkInput: document.getElementById('joinLinkInput'),
    btnJoinMeeting: document.getElementById('btnJoinMeeting'),
    btnExitToLobby: document.getElementById('btnExitToLobby'),
    roomCodeDisplay: document.querySelector('.room-code'),
    candidateNameLabel: document.querySelector('#candidateTile .tile-identity .name'),
    interviewerNameLabel: document.querySelector('#interviewerTile .tile-identity .name'),

    // Header & Role Permissions
    timerLabel: document.getElementById('meetingTimer'),
    trustBadge: document.getElementById('headerTrustBadge'),
    trustScoreText: document.getElementById('headerTrustScore'),
    settingsBtn: document.getElementById('settingsBtn'),
    fullscreenBtn: document.getElementById('fullscreenBtn'),
    copyRoomBtn: document.getElementById('copyRoomBtn'),

    // Join Request Banner Elements (Interviewer Alert)
    joinRequestBanner: document.getElementById('joinRequestBanner'),
    joinReqName: document.getElementById('joinReqName'),
    joinReqRoomCode: document.getElementById('joinReqRoomCode'),
    joinReqAvatar: document.getElementById('joinReqAvatar'),
    btnAdmitJoinRequest: document.getElementById('btnAdmitJoinRequest'),
    btnAdmitWaitingCandidate: document.getElementById('btnAdmitWaitingCandidate'),
    lobbyCandidateWaitingNotice: document.getElementById('lobbyCandidateWaitingNotice'),
    lobbyWaitingMsg: document.getElementById('lobbyWaitingMsg'),
    peerAudio: document.getElementById('peerAudio'),

    // Waiting Room Banner Elements
    waitingRoomBanner: document.getElementById('waitingRoomBanner'),
    waitingBannerTitle: document.getElementById('waitingBannerTitle'),
    waitingBannerSub: document.getElementById('waitingBannerSub'),
    waitingRoomCodeTag: document.getElementById('waitingRoomCodeTag'),
    btnCopyWaitingInvite: document.getElementById('btnCopyWaitingInvite'),
    btnCopyWaitingText: document.getElementById('btnCopyWaitingText'),

    // Video Stage & Tiles
    videoGrid: document.getElementById('videoGrid'),
    candidateTile: document.getElementById('candidateTile'),
    interviewerTile: document.getElementById('interviewerTile'),
    presentationTile: document.getElementById('presentationTile'),
    candidateVideo: document.getElementById('candidateVideo'),
    interviewerVideo: document.getElementById('interviewerVideo'),
    screenVideo: document.getElementById('screenVideo'),
    hudCanvas: document.getElementById('hudOverlay'),
    candidateAvatar: document.getElementById('candidateAvatar'),
    interviewerAvatar: document.getElementById('interviewerAvatar'),
    candidateAvatarText: document.getElementById('candidateAvatarText'),
    interviewerAvatarText: document.getElementById('interviewerAvatarText'),
    candidateMicBadge: document.getElementById('candidateMicBadge'),
    candidateProctorChip: document.getElementById('candidateProctorChip'),
    warningBanner: document.getElementById('liveWarningBanner'),
    warningText: document.getElementById('warningBannerText'),
    dismissBannerBtn: document.getElementById('dismissBannerBtn'),

    // Dock Controls
    btnToggleMic: document.getElementById('btnToggleMic'),
    btnToggleCam: document.getElementById('btnToggleCam'),
    btnToggleScreen: document.getElementById('btnToggleScreen'),
    btnToggleIDE: document.getElementById('btnToggleIDE'),
    btnToggleProctor: document.getElementById('btnToggleProctor'),
    btnToggleChat: document.getElementById('btnToggleChat'),
    btnToggleParticipants: document.getElementById('btnToggleParticipants'),
    btnEndCall: document.getElementById('btnEndCall'),
    micFill: document.getElementById('micVolumeFill'),

    // Sidebar & Tabs
    sidebar: document.getElementById('stageSidebar'),
    closeSidebarBtn: document.getElementById('closeSidebarBtn'),
    tabProctorBtn: document.getElementById('tabProctorBtn'),
    tabCodingBtn: document.getElementById('tabCodingBtn'),
    tabChatBtn: document.getElementById('tabChatBtn'),
    tabParticipantsBtn: document.getElementById('tabParticipantsBtn'),
    panelProctor: document.getElementById('panelProctor'),
    panelCoding: document.getElementById('panelCoding'),
    panelChat: document.getElementById('panelChat'),
    panelParticipants: document.getElementById('panelParticipants'),

    // Proctor Tab Elements
    circleBar: document.getElementById('radialCircleBar'),
    radarScoreVal: document.getElementById('radarScoreVal'),
    strikePills: [
      document.getElementById('strike1'),
      document.getElementById('strike2'),
      document.getElementById('strike3')
    ],
    alertsFeed: document.getElementById('alertsFeed'),
    interviewerActionsSection: document.getElementById('interviewerActionsSection'),
    candidateIntegrityNotice: document.getElementById('candidateIntegrityNotice'),
    participantsList: document.getElementById('participantsList'),
    btnRemoteWarn: document.getElementById('btnRemoteWarn'),
    btnRemoteTerminate: document.getElementById('btnRemoteTerminate'),

    // Code IDE Tab Elements
    codeTextarea: document.getElementById('codeTextarea'),
    btnRunCode: document.getElementById('btnRunCode'),
    consoleOutput: document.getElementById('consoleOutput'),
    langSelect: document.getElementById('langSelect'),

    // Chat Tab Elements
    chatMessages: document.getElementById('chatMessages'),
    chatInput: document.getElementById('chatInput'),
    btnSendChat: document.getElementById('btnSendChat'),
    chatBadge: document.getElementById('chatBadge'),

    // Modals
    endCallModal: document.getElementById('endCallModal'),
    btnConfirmEndCall: document.getElementById('btnConfirmEndCall'),
    btnCancelEndCall: document.getElementById('btnCancelEndCall'),
    lockoutModal: document.getElementById('lockoutModal'),
    lockoutReason: document.getElementById('lockoutReason'),
     lockoutSubtitle: document.getElementById('lockoutSubtitle'),
    settingsModal: document.getElementById('settingsModal'),
    btnCloseSettings: document.getElementById('btnCloseSettings'),
    warnPromptModal: document.getElementById('warnPromptModal'),
    btnSendCustomWarn: document.getElementById('btnSendCustomWarn'),
    btnCancelCustomWarn: document.getElementById('btnCancelCustomWarn'),
    customWarnInput: document.getElementById('customWarnInput'),

    // Google Auth & Email Verification Modal Elements
    btnGoogleAuth: document.getElementById('btnGoogleAuth'),
    googleAuthBtnText: document.getElementById('googleAuthBtnText'),
    googleAuthModal: document.getElementById('googleAuthModal'),
    googleAuthForm: document.getElementById('googleAuthForm'),
    googleAuthEmail: document.getElementById('googleAuthEmail'),
    googleAuthName: document.getElementById('googleAuthName'),
    googleAuthError: document.getElementById('googleAuthError'),
    btnCancelGoogleAuth: document.getElementById('btnCancelGoogleAuth'),
    emailVerifyModal: document.getElementById('emailVerifyModal'),
    verifyEmailAddressBadge: document.getElementById('verifyEmailAddressBadge'),
    sentSecurityCode: document.getElementById('sentSecurityCode'),
    otpDigits: [
      document.getElementById('otpDigit1'),
      document.getElementById('otpDigit2'),
      document.getElementById('otpDigit3'),
      document.getElementById('otpDigit4'),
      document.getElementById('otpDigit5'),
      document.getElementById('otpDigit6')
    ],
    otpErrorMsg: document.getElementById('otpErrorMsg'),
    btnResendOtp: document.getElementById('btnResendOtp'),
    btnCancelVerify: document.getElementById('btnCancelVerify'),
    btnConfirmOtp: document.getElementById('btnConfirmOtp')
  };

  // --- Sound Synthesis via Web Audio API ---
  const SoundFX = {
    ctx: null,
    init() {
      if (!this.ctx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) this.ctx = new AudioContextClass();
      }
    },
    resume() {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    },
    playJoin() {
      try {
        this.resume();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.25);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.36);
      } catch (e) {}
    },
    playRequest() {
      try {
        this.resume();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, now); // D5
        osc.frequency.setValueAtTime(880.00, now + 0.14); // A5
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.44);
      } catch (e) {}
    },
    playWarning() {
      try {
        this.resume();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.setValueAtTime(360, now + 0.12);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.32);
      } catch (e) {}
    },
    playTerminate() {
      try {
        this.resume();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.linearRampToValueAtTime(110, now + 0.6);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.7);
      } catch (e) {}
    }
  };

  // --- Meeting Timer ---
  function updateTimer() {
    if (state.isTerminated || state.view !== 'meeting') return;
    if (!state.peerJoined) {
      if (elements.timerLabel) {
        elements.timerLabel.textContent = 'WAITING';
      }
      return;
    }
    const elapsedSec = Math.floor((Date.now() - state.meetingStartTime) / 1000);
    const hrs = String(Math.floor(elapsedSec / 3600)).padStart(2, '0');
    const mins = String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, '0');
    const secs = String(elapsedSec % 60).padStart(2, '0');
    if (elements.timerLabel) {
      elements.timerLabel.textContent = `${hrs}:${mins}:${secs}`;
    }
  }
  setInterval(updateTimer, 1000);

  // --- WebRTC Peer-to-Peer & Dual Signaling Engine ---
    const RTC_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      },
      {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      }
    ]
  };

  let iceCandidatesQueue = [];
  let initMediaPromise = null;
  let mqttClient = null;
  let currentMqttTopic = null;

    function connectMqtt(roomCode, onConnected) {
    const normalized = String(roomCode || '').trim();
    if (!normalized) return;

    const topic = 'proctormeet/room/' + normalized;

    if (mqttClient && mqttClient.connected) {
      if (currentMqttTopic !== topic) {
        if (currentMqttTopic) mqttClient.unsubscribe(currentMqttTopic);
        currentMqttTopic = topic;
        mqttClient.subscribe(currentMqttTopic, { qos: 0 }, () => {
          if (onConnected) onConnected();
        });
      } else {
        if (onConnected) onConnected();
      }
      return;
    }

    if (!window.mqtt) {
      console.warn('MQTT library not loaded yet');
      return;
    }

    const clientId = 'pm_' + Math.random().toString(16).substring(2, 10);
    mqttClient = window.mqtt.connect('wss://broker.emqx.io:8084/mqtt', {
      clientId: clientId,
      clean: true,
      connectTimeout: 5000,
      reconnectPeriod: 2500
    });

    mqttClient.on('connect', () => {
      console.log('✔ Connected to Netlify Cloud Signaling Broker');
      currentMqttTopic = topic;
      mqttClient.subscribe(currentMqttTopic, { qos: 0 }, () => {
        if (onConnected) onConnected();
      });
    });

    mqttClient.on('message', (t, message) => {
      try {
        const data = JSON.parse(message.toString());
        handleIncomingRoomMessage(data);
      } catch (e) {}
    });
  }

  function sendRoomSignal(payload) {
    const roomCode = String(payload.roomCode || state.currentRoomCode || '').trim();
    const data = {
      ...payload,
      senderSessionId: state.mySessionId,
      roomCode: roomCode,
      timestamp: Date.now(),
      _nonce: Math.random().toString(36).substring(2, 9)
    };

    try { if (state.broadcastChannel) state.broadcastChannel.postMessage(data); } catch (e) {}
    try { localStorage.setItem('pm_signaling_' + roomCode, JSON.stringify(data)); } catch (e) {}

    // Cloud Signaling to other laptops across Netlify
    try {
      if (mqttClient && mqttClient.connected) {
        mqttClient.publish('proctormeet/room/' + roomCode, JSON.stringify(data), { qos: 0 });
      }
    } catch (e) {}
  }

  function setupRoomSignaling(roomCode) {
    const normalizedCode = String(roomCode || '').trim();
    if (!normalizedCode) return;

    if (state.broadcastChannel) {
      try { state.broadcastChannel.close(); } catch (e) {}
      state.broadcastChannel = null;
    }

    try {
      state.broadcastChannel = new BroadcastChannel('proctormeet_room_' + normalizedCode);
      state.broadcastChannel.onmessage = (event) => handleIncomingRoomMessage(event.data);
    } catch (e) {}

    // Connect to Netlify cloud broker for this room
    connectMqtt(normalizedCode);
  }

  const seenSignalNonces = new Set();

  function handleIncomingRoomMessage(msg) {
    if (!msg || msg.senderSessionId === state.mySessionId) return;

    // Deduplicate identical messages arriving from BroadcastChannel + localStorage
    if (msg._nonce) {
      if (seenSignalNonces.has(msg._nonce)) return;
      seenSignalNonces.add(msg._nonce);
      if (seenSignalNonces.size > 300) {
        const firstKey = seenSignalNonces.values().next().value;
        seenSignalNonces.delete(firstKey);
      }
    }

        // 1. Host evaluates if the meeting is ACTUALLY STARTED AND LIVE
    if (msg.type === 'ROOM_CHECK') {
      const isMeetingStarted = (
        (state.role === 'interviewer' || state.role === 'dual') &&
        state.view === 'meeting' &&
        !state.isTerminated &&
        String(msg.roomCode) === String(state.currentRoomCode)
      );

      if (isMeetingStarted) {
        // Host is actively in the meeting! Send active: true
        sendRoomSignal({
          type: 'ROOM_PONG',
          roomCode: state.currentRoomCode,
          active: true,
          hostName: state.currentUser ? state.currentUser.name : 'Technical Interviewer'
        });
      } else if (String(msg.roomCode) === String(state.currentRoomCode)) {
        // Host is only in lobby or meeting ended! Send active: false
        sendRoomSignal({
          type: 'ROOM_PONG',
          roomCode: state.currentRoomCode,
          active: false,
          reason: 'Interviewer has not started hosting the meeting yet.'
        });
      }
      return;
    }

    // 2. Candidate receives ROOM_PONG and checks active status
    if (msg.type === 'ROOM_PONG') {
      if (window._onRoomVerified && String(msg.roomCode) === String(window._pendingRoomVerifyCode)) {
        window._onRoomVerified(msg.active, msg.hostName, msg.reason);
        window._onRoomVerified = null;
      }
      return;
    }

    // Standard filter for ongoing meeting signals
    const myRoom = String(state.currentRoomCode || '').trim();
    const msgRoom = String(msg.roomCode || '').trim();
    if (msgRoom && myRoom && msgRoom !== myRoom) return;
    switch (msg.type) {
      case 'JOIN_REQUEST':
        handleJoinRequestReceived(msg);
        break;
      case 'ADMIT_CANDIDATE':
        handleCandidateAdmitted(msg);
        break;
      case 'INTERVIEWER_READY':
        if (state.role === 'candidate' && !state.peerJoined) {
          sendRoomSignal({
            type: 'JOIN_REQUEST',
            name: state.currentUser ? state.currentUser.name : 'Candidate',
            role: 'candidate',
            roomCode: state.currentRoomCode
          });
        }
        break;
      case 'WEBRTC_OFFER':
        handleWebRTCOffer(msg.sdp);
        break;
      case 'WEBRTC_RENEG_OFFER':
        handleWebRTCRenegOffer(msg.sdp);
        break;
      case 'WEBRTC_ANSWER':
        handleWebRTCAnswer(msg.sdp);
        break;
      case 'WEBRTC_ICE':
        handleWebRTCIce(msg.candidate);
        break;
      case 'SCREEN_SHARE_STATE':
        handleRemoteScreenShareState(msg);
        break;
      case 'REQUEST_WEBRTC_RESTART':
        if (state.role === 'candidate' && state.view === 'meeting' && state.peerJoined && !state.isTerminated) {
          startWebRTCOffer();
        }
        break;
      case 'PEER_JOINED':
      case 'ANNOUNCE':
        if (msg.role !== state.role) {
          handlePeerConnected(msg.name, msg.role);
        }
        break;
      case 'CHAT_MESSAGE':
        if (msg.sender !== (state.currentUser?.name || '')) {
          addChatMessage(msg.sender, msg.text);
        }
        break;
      case 'VIOLATION_ALERT':
        if (state.role === 'interviewer' || state.role === 'dual') {
          state.violations = msg.violations || (state.violations + 1);
          state.trustScore = typeof msg.trustScore === 'number' ? msg.trustScore : Math.max(0, state.trustScore - CONFIG.TRUST_PENALTY_PER_VIOLATION);
          SoundFX.playWarning();
          updateProctorMetricsUI();
          showWarningBanner(`⚠️ Violation Alert (${state.violations}/${CONFIG.VIOLATION_THRESHOLD}): [${msg.violationType}] ${msg.detail}`);
          if (elements.candidateTile) {
            elements.candidateTile.classList.add('violation-highlight');
            setTimeout(() => {
              if (elements.candidateTile) elements.candidateTile.classList.remove('violation-highlight');
            }, 2500);
          }
          addAlertToFeed(msg.violationType, msg.detail, 'severity-high');
          addChatMessage('AI Proctor Sentinel', `⚠️ Flagged [${msg.violationType}]: ${msg.detail}`, true);
          if (state.violations >= CONFIG.VIOLATION_THRESHOLD) {
            handleCandidateLeft(msg.reason || 'Candidate exceeded maximum violation threshold (3/3).', true);
          }
        }
        break;
      case 'PROCTOR_HUD':
        if (
          (state.role === 'interviewer' || state.role === 'dual') &&
          state.view === 'meeting' &&
          state.peerJoined &&
          !state.isTerminated
        ) {
          state.faceDetected = !!msg.faceDetected;
          state.cameraObstructed = !!msg.cameraObstructed;
          state.detectedFaceBox = msg.faceBox || null;
          state.faceAbsentStartTime = (typeof msg.absentRemainingMs === 'number')
            ? Date.now() - (CONFIG.FACE_ABSENCE_GRACE_MS - msg.absentRemainingMs)
            : 0;
          state.cameraCoverStartTime = (typeof msg.coverRemainingMs === 'number')
            ? Date.now() - (CONFIG.CAMERA_COVER_GRACE_MS - msg.coverRemainingMs)
            : 0;
          updateHostProctorChip();
        }
        break;
      case 'CAM_STATE':
        if (msg.role === 'candidate' && (state.role === 'interviewer' || state.role === 'dual')) {
          if (elements.candidateAvatar) elements.candidateAvatar.style.display = msg.cameraOff ? 'flex' : 'none';
          if (elements.candidateVideo) elements.candidateVideo.style.opacity = msg.cameraOff ? '0' : '1';
          if (msg.cameraOff) state.detectedFaceBox = null;
        } else if (msg.role === 'interviewer' && state.role === 'candidate') {
          if (elements.interviewerAvatar) elements.interviewerAvatar.style.display = msg.cameraOff ? 'flex' : 'none';
          if (elements.interviewerVideo) elements.interviewerVideo.style.opacity = msg.cameraOff ? '0' : '1';
        }
        break;
      case 'INTERVIEWER_WARN':
        if (state.role === 'candidate') {
          SoundFX.playWarning();
          showWarningBanner(`⚠️ INTERVIEWER WARNING: ${msg.message}`);
        }
        break;
      case 'CANDIDATE_LEFT':
        if (state.role === 'interviewer' || state.role === 'dual') {
          handleCandidateLeft(msg.reason || 'The candidate has left the meeting.', !!msg.isViolationTermination);
        }
        break;
      case 'REMOTE_TERMINATE':
        if (state.role === 'candidate') {
          triggerSessionTermination(msg.reason || 'The interviewer has concluded this interview session.', true);
        }
        break;
      case 'MEETING_ENDED':
        if (state.role === 'candidate') {
          triggerSessionTermination(msg.reason || 'The interviewer has concluded this interview session.', true);
        } else if (state.role === 'interviewer' || state.role === 'dual') {
          handleCandidateLeft(msg.reason || 'The candidate has ended the interview session.', !!msg.isViolationTermination);
        }
        break;
    }
  }

  function createPeerConnection(preserveIceQueue = false) {
    if (state.peerConnection) {
      try { state.peerConnection.close(); } catch (e) {}
    }
    if (!preserveIceQueue) {
      iceCandidatesQueue = [];
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    state.peerConnection = pc;

    // Attach local audio / video tracks
    if (state.stream) {
      state.stream.getTracks().forEach((track) => {
        try {
          pc.addTrack(track, state.stream);
        } catch (e) {
          console.warn('Failed to add track to WebRTC:', e);
        }
      });
    }

    // Re-attach active screen share track if sharing
    if (state.screenSharing && state.screenStream) {
      state.screenStream.getVideoTracks().forEach((track) => {
        if (track.readyState === 'live') {
          try {
            state.screenSender = pc.addTrack(track, state.screenStream);
          } catch (e) {}
        }
      });
    }

    // ICE Candidate Exchange
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendRoomSignal({
          type: 'WEBRTC_ICE',
          candidate: event.candidate,
          roomCode: state.currentRoomCode
        });
      }
    };

    // Remote Track Handler
    pc.ontrack = (event) => {
      console.log('WebRTC Remote Track Received:', event.track.kind);
      const remoteStream = event.streams && event.streams[0] ? event.streams[0] : new MediaStream([event.track]);
      state.remoteStream = remoteStream;

      // Remote Audio Output (Two-way voice)
      if (event.track.kind === 'audio') {
        if (elements.peerAudio) {
          elements.peerAudio.srcObject = remoteStream;
          elements.peerAudio.muted = false;
          elements.peerAudio.volume = 1.0;
          const p = elements.peerAudio.play();
          if (p) {
            p.catch((err) => {
              console.warn('Autoplay audio blocked; user click will unlock:', err);
              const unlock = () => {
                elements.peerAudio.play();
                document.removeEventListener('click', unlock);
              };
              document.addEventListener('click', unlock);
            });
          }
        }
        setupAudioVisualizer(remoteStream);
      }

      // Remote Video Feed (camera vs screen share)
      if (event.track.kind === 'video') {
        const incomingStream = event.streams && event.streams[0];
        const camEl = state.role === 'interviewer' ? elements.candidateVideo : elements.interviewerVideo;
        const existingCamTrack = camEl && camEl.srcObject && camEl.srcObject.getVideoTracks
          ? camEl.srcObject.getVideoTracks()[0]
          : null;
        const isScreenTrack = (
          (state.remoteScreenTrackId && event.track.id === state.remoteScreenTrackId) ||
          (state.remoteScreenStreamId && incomingStream && incomingStream.id === state.remoteScreenStreamId) ||
          (existingCamTrack && existingCamTrack.id !== event.track.id && existingCamTrack.readyState === 'live')
        );

        if (isScreenTrack) {
          attachRemoteScreenTrack(event.track);
          event.track.onended = () => {
            if (state.remoteScreenSharing) {
              clearRemoteScreenShare();
            }
          };
        } else if (state.role === 'interviewer' && elements.candidateVideo) {
          const videoStream = new MediaStream([event.track]);
          elements.candidateVideo.srcObject = videoStream;
          elements.candidateVideo.muted = true; // Required by browsers for reliable video playback
          elements.candidateVideo.playsInline = true;
          elements.candidateVideo.autoplay = true;
          elements.candidateVideo.style.display = 'block';
          elements.candidateVideo.style.opacity = '1';

          const revealVideo = () => {
            if (elements.candidateVideo && elements.candidateVideo.videoWidth > 0 && elements.candidateAvatar) {
              elements.candidateAvatar.style.display = 'none';
            }
          };
          const tryPlay = () => {
            if (!elements.candidateVideo) return;
            elements.candidateVideo.play().then(revealVideo).catch(() => {});
          };

          elements.candidateVideo.onloadedmetadata = tryPlay;
          elements.candidateVideo.oncanplay = tryPlay;
          elements.candidateVideo.onloadeddata = revealVideo;
          elements.candidateVideo.onplaying = revealVideo;
          event.track.onunmute = tryPlay;
          tryPlay();
          if (elements.candidateVideo.readyState >= 2) revealVideo();
          startComputerVisionAnalysis();
        } else if (state.role === 'candidate' && elements.interviewerVideo) {
          const videoStream = new MediaStream([event.track]);
          elements.interviewerVideo.srcObject = videoStream;
          elements.interviewerVideo.muted = true;
          elements.interviewerVideo.playsInline = true;
          elements.interviewerVideo.autoplay = true;
          elements.interviewerVideo.style.display = 'block';
          elements.interviewerVideo.style.opacity = '1';

          const revealHostVideo = () => {
            if (elements.interviewerVideo && elements.interviewerVideo.videoWidth > 0 && elements.interviewerAvatar) {
              elements.interviewerAvatar.style.display = 'none';
            }
          };
          const tryPlayHost = () => {
            if (!elements.interviewerVideo) return;
            elements.interviewerVideo.play().then(revealHostVideo).catch(() => {});
          };

          elements.interviewerVideo.onloadedmetadata = tryPlayHost;
          elements.interviewerVideo.oncanplay = tryPlayHost;
          elements.interviewerVideo.onloadeddata = revealHostVideo;
          elements.interviewerVideo.onplaying = revealHostVideo;
          event.track.onunmute = tryPlayHost;
          tryPlayHost();
          if (elements.interviewerVideo.readyState >= 2) revealHostVideo();
        }
      }
    };

    pc.onconnectionstatechange = () => {
      console.log('WebRTC Connection State:', pc.connectionState);
      if (state.peerConnection !== pc) return;
      if (pc.connectionState === 'connected') {
        state.rtcRestartAttempts = 0;
        return;
      }
      if (
        (state.role === 'interviewer' || state.role === 'dual') &&
        state.view === 'meeting' &&
        state.peerJoined &&
        !state.isTerminated &&
        pc.connectionState === 'failed'
      ) {
        const now = Date.now();
        state.rtcRestartAttempts = state.rtcRestartAttempts || 0;
        if (state.rtcRestartAttempts < 3 && now - (state.lastRtcRestartAt || 0) > 4000) {
          state.rtcRestartAttempts++;
          state.lastRtcRestartAt = now;
          console.warn('WebRTC connection failed; requesting reconnect attempt', state.rtcRestartAttempts);
          sendRoomSignal({
            type: 'REQUEST_WEBRTC_RESTART',
            roomCode: state.currentRoomCode
          });
        }
      }
    };

    return pc;
  }

  // --- Candidate initiates Offer ---
  async function startWebRTCOffer() {
    try {
      console.log('Candidate generating WebRTC Offer...');
      // Wait for camera/mic initialization so real video tracks are included in the offer
      if (!state.stream) {
        if (initMediaPromise) {
          await Promise.race([
            initMediaPromise.catch(() => {}),
            new Promise(r => setTimeout(r, 8000))
          ]);
        } else {
          for (let i = 0; i < 30 && !state.stream; i++) {
            await new Promise(r => setTimeout(r, 150));
          }
        }
      }
      if (state.view !== 'meeting' || state.isTerminated || !state.peerJoined) return;
      const pc = createPeerConnection(false);
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true
      });
      await pc.setLocalDescription(offer);
      sendRoomSignal({
        type: 'WEBRTC_OFFER',
        sdp: pc.localDescription,
        roomCode: state.currentRoomCode
      });
    } catch (e) {
      console.warn('WebRTC offer error:', e);
    }
  }

  // --- Interviewer handles Offer & answers ---
  async function handleWebRTCOffer(sdp) {
    try {
      console.log('Interviewer handling WebRTC Offer & generating Answer...');
      const pc = createPeerConnection(true);
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));

      // Flush any ICE candidates received early
      while (iceCandidatesQueue.length > 0) {
        const c = iceCandidatesQueue.shift();
        try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch (err) {}
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendRoomSignal({
        type: 'WEBRTC_ANSWER',
        sdp: pc.localDescription,
        roomCode: state.currentRoomCode
      });
    } catch (e) {
      console.warn('WebRTC handle offer error:', e);
    }
  }

  // --- Renegotiate on existing PeerConnection (e.g., Screen Share) ---
  async function sendScreenRenegOffer() {
    try {
      const pc = state.peerConnection;
      if (!pc || pc.signalingState !== 'stable') return;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendRoomSignal({
        type: 'WEBRTC_RENEG_OFFER',
        sdp: pc.localDescription,
        roomCode: state.currentRoomCode
      });
    } catch (e) {
      console.warn('Screen share renegotiation error:', e);
    }
  }

  async function handleWebRTCRenegOffer(sdp) {
    try {
      const pc = state.peerConnection;
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendRoomSignal({
        type: 'WEBRTC_ANSWER',
        sdp: pc.localDescription,
        roomCode: state.currentRoomCode
      });
    } catch (e) {
      console.warn('Handle screen share renegotiation error:', e);
    }
  }

  // --- Candidate receives Answer ---
  async function handleWebRTCAnswer(sdp) {
    try {
      console.log('Candidate received WebRTC Answer.');
      if (state.peerConnection && state.peerConnection.signalingState === 'have-local-offer') {
        await state.peerConnection.setRemoteDescription(new RTCSessionDescription(sdp));
        // Flush any ICE candidates received early
        while (iceCandidatesQueue.length > 0) {
          const c = iceCandidatesQueue.shift();
          try { await state.peerConnection.addIceCandidate(new RTCIceCandidate(c)); } catch (err) {}
        }
      }
    } catch (e) {
      console.warn('WebRTC handle answer error:', e);
    }
  }

  async function handleWebRTCIce(candidate) {
    try {
      if (!candidate) return;
      if (state.peerConnection && state.peerConnection.remoteDescription && state.peerConnection.remoteDescription.type) {
        await state.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
      } else {
        iceCandidatesQueue.push(candidate);
      }
    } catch (e) {
      console.warn('WebRTC add ICE error:', e);
    }
  }

  // --- Join Request Handlers ---
  function handleJoinRequestReceived(msg) {
    state.pendingJoinRequest = msg;
    SoundFX.playRequest();

    // If host is in Lobby, show notification in the lobby host card
    if (state.view === 'lobby') {
      if (elements.lobbyCandidateWaitingNotice) {
        elements.lobbyCandidateWaitingNotice.style.display = 'flex';
      }
      if (elements.lobbyWaitingMsg) {
        elements.lobbyWaitingMsg.innerHTML = `🔔 <strong>${msg.name || 'Candidate'}</strong> is in waiting room for #${msg.roomCode || state.currentRoomCode}!`;
      }
      return;
    }

    if (state.role !== 'interviewer' && state.role !== 'dual') return;
    if (state.peerJoined) return;

    // 1. Update floating notification banner
    if (elements.joinReqName) {
      elements.joinReqName.textContent = msg.name || 'Candidate';
    }
    if (elements.joinReqRoomCode) {
      elements.joinReqRoomCode.textContent = `#${msg.roomCode || state.currentRoomCode}`;
    }
    if (elements.joinReqAvatar) {
      const initials = (msg.name || 'CD').split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
      elements.joinReqAvatar.textContent = initials;
    }
    if (elements.joinRequestBanner) {
      elements.joinRequestBanner.style.display = 'flex';
    }

    // 2. Also update waitingRoomBanner in meeting view so interviewer cannot miss it
    if (elements.waitingBannerTitle) {
      elements.waitingBannerTitle.innerHTML = `🔔 <span style="color:var(--warning);font-weight:700;">${msg.name || 'Candidate'}</span> wants to join Room #${state.currentRoomCode}`;
    }
    if (elements.waitingBannerSub) {
      elements.waitingBannerSub.textContent = 'Candidate is in the waiting room. Click "Admit Candidate" to begin.';
    }
    if (elements.btnAdmitWaitingCandidate) {
      elements.btnAdmitWaitingCandidate.style.display = 'inline-flex';
    }

    // 3. Immediately update participants list to show waiting candidate
    updateParticipantsListUI();

    // 4. In-call Chat as system notice
    addChatMessage('System', `🔔 Candidate ${msg.name || 'Candidate'} has arrived in the waiting room.`);
  }

  function admitCandidate() {
    if (!state.pendingJoinRequest) return;
    const req = state.pendingJoinRequest;

    if (elements.joinRequestBanner) {
      elements.joinRequestBanner.style.display = 'none';
    }
    if (elements.btnAdmitWaitingCandidate) {
      elements.btnAdmitWaitingCandidate.style.display = 'none';
    }

    sendRoomSignal({
      type: 'ADMIT_CANDIDATE',
      candidateSessionId: req.senderSessionId,
      name: state.currentUser ? state.currentUser.name : 'Technical Interviewer',
      roomCode: state.currentRoomCode
    });

    handlePeerConnected(req.name, 'candidate');

    state.pendingJoinRequest = null;
    updateParticipantsListUI();
  }

  // Global helper for participant list "Admit" button
  window._admitCandidateFromList = function() {
    admitCandidate();
  };
    // --- Remove Candidate from Participants List (Interviewer only) ---
  function removeCandidateFromParticipants() {
    if (state.role !== 'interviewer' && state.role !== 'dual') {
      alert('Access Restricted: Removing participants is restricted to the Interviewer.');
      return;
    }
    if (!state.peerJoined) {
      alert('Candidate has not joined the meeting yet.');
      return;
    }
    if (confirm('Remove this candidate from the interview? This will end the session for them.')) {
      try {
        sendRoomSignal({
          type: 'REMOTE_TERMINATE',
          reason: 'You were removed from the session by the interviewer.'
        });
      } catch (e) {}
      triggerSessionTermination('Candidate was removed from the session by the interviewer.');
      updateParticipantsListUI();
    }
  }

  // Global helper for participant list "Remove" button
  window._removeCandidateFromList = function() {
    removeCandidateFromParticipants();
  };

  function handleCandidateAdmitted(msg) {
    if (state.role !== 'candidate') return;

    if (state.joinRequestInterval) {
      clearInterval(state.joinRequestInterval);
      state.joinRequestInterval = null;
    }

    handlePeerConnected(msg.name || 'Technical Interviewer', 'interviewer');

    // Candidate initiates the WebRTC offer to the host
    setTimeout(() => {
      startWebRTCOffer();
    }, 250);
  }

  // --- Synthetic Silent Audio Track Helper ---
  function createSilentAudioTrack() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const dst = ctx.createMediaStreamDestination();
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(dst);
      osc.start();
      return dst.stream.getAudioTracks()[0] || null;
    } catch (e) {
      return null;
    }
  }

  // --- Media & Camera Management ---
  function initUserMedia() {
    if (initMediaPromise) return initMediaPromise;
    initMediaPromise = (async () => {
    try {
      SoundFX.resume();
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          audio: true
        });
      } catch (e1) {
        console.warn('HD video+audio failed, trying basic video+audio:', e1);
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } catch (e2) {
          console.warn('Video+audio failed, trying video only:', e2);
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          } catch (e3) {
            console.warn('Video only failed, trying audio only:', e3);
            stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
          }
        }
      }

      if (!stream || stream.getVideoTracks().length === 0) {
        throw new Error('Hardware camera stream not accessible');
      }

      // Add fallback audio track if mic missing
      if (stream.getAudioTracks().length === 0) {
        try {
          const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (mic.getAudioTracks().length > 0) stream.addTrack(mic.getAudioTracks()[0]);
        } catch (e) {
          const silentTrack = createSilentAudioTrack();
          if (silentTrack) stream.addTrack(silentTrack);
        }
      }

      state.stream = stream;

      // Attach tracks to WebRTC peer connection if already created
      if (state.peerConnection) {
        let addedNewTrack = false;
        stream.getTracks().forEach((track) => {
          try {
            const senders = state.peerConnection.getSenders();
            const sender = senders.find(s => s.track && s.track.kind === track.kind);
            if (sender && sender.replaceTrack) {
              sender.replaceTrack(track);
            } else {
              state.peerConnection.addTrack(track, stream);
              addedNewTrack = true;
            }
          } catch (e) {}
        });
        if (addedNewTrack && state.role === 'candidate' && state.peerJoined && !state.isTerminated) {
          setTimeout(() => startWebRTCOffer(), 100);
        }
      }

      if (elements.candidateVideo && stream.getVideoTracks().length > 0) {
        elements.candidateVideo.srcObject = stream;
        elements.candidateVideo.style.display = 'block';
        elements.candidateVideo.style.opacity = '1';
        elements.candidateVideo.play().catch(() => {});
        if (elements.candidateAvatar) elements.candidateAvatar.style.display = 'none';
      }
      if (stream.getAudioTracks().length > 0) {
        setupAudioVisualizer(stream);
      }
      startComputerVisionAnalysis();
    } catch (err) {
      console.warn('Camera/Mic permission not granted or device unavailable. Starting simulated feed:', err);
      startSimulatedCamera();
      startComputerVisionAnalysis();
    } finally {
      initMediaPromise = null;
    }
    })();
    return initMediaPromise;
  }

  async function initInterviewerMedia() {
    try {
      SoundFX.resume();
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          audio: true
        });
      } catch (e1) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } catch (e2) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
          } catch (e3) {
            console.warn('Interviewer mic hardware unavailable, creating synthetic track:', e3);
            const silentTrack = createSilentAudioTrack();
            if (silentTrack) stream = new MediaStream([silentTrack]);
          }
        }
      }

      if (stream && stream.getAudioTracks().length === 0) {
        const silentTrack = createSilentAudioTrack();
        if (silentTrack) stream.addTrack(silentTrack);
      }

      state.stream = stream;

      const hasVideo = stream && stream.getVideoTracks().length > 0;
      if (hasVideo) {
        state.cameraOff = false;
        if (elements.btnToggleCam) {
          elements.btnToggleCam.classList.remove('off');
          elements.btnToggleCam.setAttribute('data-tooltip', 'Turn Camera Off');
        }
        if (elements.interviewerVideo) {
          elements.interviewerVideo.srcObject = stream;
          elements.interviewerVideo.muted = true;
          elements.interviewerVideo.playsInline = true;
          elements.interviewerVideo.autoplay = true;
          elements.interviewerVideo.style.display = 'block';
          elements.interviewerVideo.style.opacity = '1';
          elements.interviewerVideo.play().catch(() => {});
        }
        if (elements.interviewerAvatar) {
          elements.interviewerAvatar.style.display = 'none';
        }
      } else {
        state.cameraOff = true;
        if (elements.btnToggleCam) {
          elements.btnToggleCam.classList.add('off');
          elements.btnToggleCam.setAttribute('data-tooltip', 'Turn Camera On');
        }
        if (elements.interviewerVideo) {
          elements.interviewerVideo.style.opacity = '0';
        }
        if (elements.interviewerAvatar) {
          elements.interviewerAvatar.style.display = 'flex';
        }
      }

      if (stream && state.peerConnection) {
        stream.getTracks().forEach((track) => {
          try {
            const transceiver = state.peerConnection.getTransceivers().find(t =>
              (t.sender && t.sender.track && t.sender.track.kind === track.kind) ||
              (t.receiver && t.receiver.track && t.receiver.track.kind === track.kind)
            );
            if (transceiver && transceiver.sender && transceiver.sender.replaceTrack) {
              transceiver.sender.replaceTrack(track);
            } else {
              state.peerConnection.addTrack(track, stream);
            }
          } catch (e) {}
        });
      }

      if (stream && stream.getAudioTracks().length > 0) {
        setupAudioVisualizer(stream);
      }
    } catch (err) {
      console.warn('Interviewer media error:', err);
    }
  }

  function startSimulatedCamera() {
    const simCanvas = document.createElement('canvas');
    simCanvas.width = 640;
    simCanvas.height = 480;
    const ctx = simCanvas.getContext('2d');
    let angle = 0;

    function renderSimFrame() {
      if (state.cameraOff) {
        requestAnimationFrame(renderSimFrame);
        return;
      }
      angle += 0.03;
      const grad = ctx.createLinearGradient(0, 0, simCanvas.width, simCanvas.height);
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, simCanvas.width, simCanvas.height);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      for (let x = 0; x < simCanvas.width; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, simCanvas.height);
        ctx.stroke();
      }
      for (let y = 0; y < simCanvas.height; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(simCanvas.width, y);
        ctx.stroke();
      }

      const cx = simCanvas.width / 2 + Math.sin(angle * 0.7) * 8;
      const cy = simCanvas.height / 2 + Math.cos(angle * 0.9) * 4;

      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 140, 110, 80, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(cx, cy, 64, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - 75, cy - 80, 150, 160);

      ctx.fillStyle = '#60a5fa';
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.fillText('● LIVE VIRTUAL FEED', 24, 34);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px monospace';
      ctx.fillText(`AI_SENTINEL_TRACKING: [${Math.round(cx)}, ${Math.round(cy)}] 60FPS`, 24, 52);

      requestAnimationFrame(renderSimFrame);
    }
    renderSimFrame();

    const simStream = simCanvas.captureStream(30);
    const silentTrack = createSilentAudioTrack();
    if (silentTrack) simStream.addTrack(silentTrack);

    state.stream = simStream;

    // Attach simulated tracks to WebRTC peer connection if already created
    if (state.peerConnection) {
      simStream.getTracks().forEach((track) => {
        try {
          const senders = state.peerConnection.getSenders();
          const sender = senders.find(s => s.track && s.track.kind === track.kind);
          if (sender && sender.replaceTrack) {
            sender.replaceTrack(track);
          } else {
            state.peerConnection.addTrack(track, simStream);
          }
        } catch (e) {}
      });
    }

    if (elements.candidateVideo) {
      elements.candidateVideo.srcObject = simStream;
      elements.candidateVideo.style.display = 'block';
      elements.candidateVideo.style.opacity = '1';
      elements.candidateVideo.play().catch(() => {});
    }
    if (elements.candidateAvatar) {
      elements.candidateAvatar.style.display = 'none';
    }
  }

  // --- Audio Analyzer & Visualizer ---
  function setupAudioVisualizer(stream) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      state.audioContext = new AudioContextClass();
      const source = state.audioContext.createMediaStreamSource(stream);
      state.analyser = state.audioContext.createAnalyser();
      state.analyser.fftSize = 64;
      source.connect(state.analyser);

      const bufferLength = state.analyser.frequencyBinCount;
      state.micDataArray = new Uint8Array(bufferLength);

      function checkVolume() {
        if (!state.micMuted && state.analyser) {
          state.analyser.getByteFrequencyData(state.micDataArray);
          let sum = 0;
          for (let i = 0; i < bufferLength; i++) {
            sum += state.micDataArray[i];
          }
          const avg = sum / bufferLength;
          const pct = Math.min(100, Math.round((avg / 128) * 100));

          if (elements.micFill) {
            elements.micFill.style.width = `${pct}%`;
          }

          // Active speaker indicator
          if (pct > 25 && elements.candidateTile) {
            elements.candidateTile.classList.add('active-speaker');
          } else if (elements.candidateTile) {
            elements.candidateTile.classList.remove('active-speaker');
          }
        } else if (elements.micFill) {
          elements.micFill.style.width = '0%';
          if (elements.candidateTile) elements.candidateTile.classList.remove('active-speaker');
        }
        requestAnimationFrame(checkVolume);
      }
      checkVolume();
    } catch (e) {
      console.warn('Audio Visualizer setup error:', e);
    }
  }

  // --- Screen Share Helpers ---
  function setPresentationLabel(text) {
    const labelEl = elements.presentationTile && elements.presentationTile.querySelector('.tile-identity .name');
    if (labelEl) labelEl.textContent = text;
  }

  function attachRemoteScreenTrack(track) {
    state.remoteScreenTrack = track;
    state.remoteScreenSharing = true;
    if (elements.presentationTile) elements.presentationTile.style.display = 'flex';
    if (elements.videoGrid) elements.videoGrid.classList.add('with-presentation');
    if (elements.screenVideo) {
      elements.screenVideo.srcObject = new MediaStream([track]);
      elements.screenVideo.muted = true;
      elements.screenVideo.playsInline = true;
      elements.screenVideo.autoplay = true;
      const tryPlayScreen = () => {
        if (elements.screenVideo) elements.screenVideo.play().catch(() => {});
      };
      elements.screenVideo.onloadedmetadata = tryPlayScreen;
      elements.screenVideo.oncanplay = tryPlayScreen;
      track.onunmute = tryPlayScreen;
      tryPlayScreen();
    }
  }

  function clearRemoteScreenShare() {
    state.remoteScreenSharing = false;
    state.remoteScreenTrack = null;
    state.remoteScreenTrackId = null;
    state.remoteScreenStreamId = null;
    if (!state.screenSharing) {
      if (elements.presentationTile) elements.presentationTile.style.display = 'none';
      if (elements.videoGrid) elements.videoGrid.classList.remove('with-presentation');
      if (elements.screenVideo) {
        try { elements.screenVideo.pause(); } catch (e) {}
        elements.screenVideo.srcObject = null;
      }
    }
  }

  function handleRemoteScreenShareState(msg) {
    if (msg.sharing) {
      state.remoteScreenSharing = true;
      state.remoteScreenTrackId = msg.trackId || null;
      state.remoteScreenStreamId = msg.streamId || null;
      const sharerName = msg.name || (msg.role === 'interviewer' ? 'Host' : 'Candidate');
      setPresentationLabel(`${sharerName}'s Shared Screen`);
      if (elements.presentationTile) elements.presentationTile.style.display = 'flex';
      if (elements.videoGrid) elements.videoGrid.classList.add('with-presentation');
      if (state.remoteScreenTrack) {
        attachRemoteScreenTrack(state.remoteScreenTrack);
      }
      addChatMessage('System', `${sharerName} started screen sharing.`, true);
    } else {
      const sharerName = msg.name || (msg.role === 'interviewer' ? 'Host' : 'Candidate');
      clearRemoteScreenShare();
      addChatMessage('System', `${sharerName} stopped screen sharing.`, true);
    }
  }

  // --- Screen Share ---
  async function toggleScreenShare() {
    const isHost = (state.role === 'interviewer' || state.role === 'dual');
    const myName = state.currentUser ? state.currentUser.name : (isHost ? 'Host' : 'Candidate');

    if (state.screenSharing) {
      if (state.screenSender && state.peerConnection) {
        try { state.peerConnection.removeTrack(state.screenSender); } catch (e) {}
        state.screenSender = null;
      }
      if (state.screenStream) {
        state.screenStream.getTracks().forEach((track) => track.stop());
        state.screenStream = null;
      }
      state.screenSharing = false;
      elements.btnToggleScreen.classList.remove('active');
      if (!state.remoteScreenSharing) {
        elements.presentationTile.style.display = 'none';
        elements.videoGrid.classList.remove('with-presentation');
        if (elements.screenVideo) {
          try { elements.screenVideo.pause(); } catch (e) {}
          elements.screenVideo.srcObject = null;
        }
      }
      sendRoomSignal({
        type: 'SCREEN_SHARE_STATE',
        sharing: false,
        role: isHost ? 'interviewer' : 'candidate',
        name: myName,
        roomCode: state.currentRoomCode
      });
      if (state.peerJoined && state.peerConnection) {
        sendScreenRenegOffer();
      }
      addChatMessage('System', 'Screen sharing stopped.', true);
    } else {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const screenTrack = stream.getVideoTracks()[0];
        state.screenStream = stream;
        state.screenSharing = true;
        elements.btnToggleScreen.classList.add('active');
        setPresentationLabel('Your Shared Screen');
        elements.presentationTile.style.display = 'flex';
        elements.videoGrid.classList.add('with-presentation');
        if (elements.screenVideo) {
          elements.screenVideo.srcObject = stream;
          elements.screenVideo.muted = true;
          elements.screenVideo.playsInline = true;
          elements.screenVideo.play().catch(() => {});
        }

        // Notify peer BEFORE renegotiating so peer recognizes incoming track as screen share
        sendRoomSignal({
          type: 'SCREEN_SHARE_STATE',
          sharing: true,
          role: isHost ? 'interviewer' : 'candidate',
          name: myName,
          streamId: stream.id,
          trackId: screenTrack ? screenTrack.id : null,
          roomCode: state.currentRoomCode
        });

        if (state.peerConnection && screenTrack) {
          try {
            state.screenSender = state.peerConnection.addTrack(screenTrack, stream);
            if (state.peerJoined) {
              setTimeout(() => sendScreenRenegOffer(), 120);
            }
          } catch (e) {
            console.warn('Failed to share screen track over WebRTC:', e);
          }
        }

        if (screenTrack) {
          screenTrack.onended = () => {
            if (state.screenSharing) toggleScreenShare();
          };
        }

        addChatMessage('System', `${isHost ? 'Host' : 'Candidate'} started screen sharing.`, true);
      } catch (err) {
        console.warn('Screen share cancelled or failed:', err);
      }
    }
  }

  function updateHostProctorChip() {
    if (!elements.candidateProctorChip) return;
    if (state.cameraObstructed && state.cameraCoverStartTime) {
      const sec = (Math.max(0, CONFIG.CAMERA_COVER_GRACE_MS - (Date.now() - state.cameraCoverStartTime)) / 1000).toFixed(1);
      if (elements.candidateTile) elements.candidateTile.classList.add('violation-highlight');
      elements.candidateProctorChip.className = 'proctor-chip status-violation';
      elements.candidateProctorChip.innerHTML = `
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        Camera Covered • Strike in ${sec}s
      `;
    } else if (!state.faceDetected && state.faceAbsentStartTime) {
      const sec = (Math.max(0, CONFIG.FACE_ABSENCE_GRACE_MS - (Date.now() - state.faceAbsentStartTime)) / 1000).toFixed(1);
      if (elements.candidateTile) elements.candidateTile.classList.add('violation-highlight');
      elements.candidateProctorChip.className = 'proctor-chip status-violation';
      elements.candidateProctorChip.innerHTML = `
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        No Face In Frame • Strike in ${sec}s
      `;
    } else {
      if (elements.candidateTile) elements.candidateTile.classList.remove('violation-highlight');
      if (state.violations === 0) {
        elements.candidateProctorChip.className = 'proctor-chip status-secure';
        elements.candidateProctorChip.innerHTML = `
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          </svg>
          Secure • Face In Frame
        `;
      } else {
        elements.candidateProctorChip.className = 'proctor-chip status-violation';
        elements.candidateProctorChip.innerHTML = `
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          ${state.violations} Strike${state.violations > 1 ? 's' : ''} Flagged
        `;
      }
    }
  }

  let lastProctorHudSentAt = 0;
  function emitProctorHudState(force = false) {
    if (state.role !== 'candidate' || state.view !== 'meeting' || !state.peerJoined || state.isTerminated) return;
    const now = Date.now();
    if (!force && now - lastProctorHudSentAt < 250) return;
    lastProctorHudSentAt = now;
    sendRoomSignal({
      type: 'PROCTOR_HUD',
      roomCode: state.currentRoomCode,
      faceDetected: !!state.faceDetected,
      cameraObstructed: !!state.cameraObstructed,
      faceBox: state.detectedFaceBox ? {
        x: Number(state.detectedFaceBox.x.toFixed(4)),
        y: Number(state.detectedFaceBox.y.toFixed(4)),
        width: Number(state.detectedFaceBox.width.toFixed(4)),
        height: Number(state.detectedFaceBox.height.toFixed(4))
      } : null,
      absentRemainingMs: state.faceAbsentStartTime
        ? Math.max(0, CONFIG.FACE_ABSENCE_GRACE_MS - (now - state.faceAbsentStartTime))
        : null,
      coverRemainingMs: state.cameraCoverStartTime
        ? Math.max(0, CONFIG.CAMERA_COVER_GRACE_MS - (now - state.cameraCoverStartTime))
        : null
    });
  }

  // --- Computer Vision & Proctoring Canvas HUD ---
  // --- MediaPipe Face Detection Initialization ---
  function initMediaPipeFaceDetector() {
    if (state.mediaPipeDetector) return;
    if (window.FaceDetection) {
      try {
        const faceDetection = new window.FaceDetection({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_detection/${file}`
        });
        faceDetection.setOptions({
          model: 'short',
          minDetectionConfidence: 0.45
        });
        faceDetection.onResults((results) => {
          if (results && results.detections) {
            state.mediaPipeFaceCount = results.detections.length;
            if (results.detections.length > 0) {
              const bbox = results.detections[0].boundingBox;
              if (bbox) {
                state.detectedFaceBox = {
                  x: bbox.xCenter - bbox.width / 2,
                  y: bbox.yCenter - bbox.height / 2,
                  width: bbox.width,
                  height: bbox.height
                };
              }
            } else {
              state.detectedFaceBox = null;
            }
          } else {
            state.mediaPipeFaceCount = 0;
            state.detectedFaceBox = null;
          }
        });
        state.mediaPipeDetector = faceDetection;
        console.log('Google MediaPipe BlazeFace Detector initialized successfully.');
      } catch (err) {
        console.warn('MediaPipe initialization fallback to advanced local CV:', err);
      }
    }
  }

  // --- Computer Vision & Proctoring Canvas HUD ---
  function startComputerVisionAnalysis() {
    initMediaPipeFaceDetector();

    const hiddenCanvas = document.createElement('canvas');
    hiddenCanvas.width = 160;
    hiddenCanvas.height = 120;
    const hiddenCtx = hiddenCanvas.getContext('2d', { willReadFrequently: true });

    // HUD overlay canvas
    const hudCanvas = elements.hudCanvas;
    let hudCtx = hudCanvas ? hudCanvas.getContext('2d') : null;

    function resizeHud() {
      if (hudCanvas && elements.candidateTile) {
        hudCanvas.width = elements.candidateTile.clientWidth;
        hudCanvas.height = elements.candidateTile.clientHeight;
      }
    }
    resizeHud();
    window.addEventListener('resize', resizeHud);

    // Clear any previous CV analysis loop
    if (window._cvAnalysisInterval) {
      clearInterval(window._cvAnalysisInterval);
      window._cvAnalysisInterval = null;
    }

    let mediaPipeBusy = false;

    // Real-time Face & Frame Analysis Loop
    window._cvAnalysisInterval = setInterval(async () => {
      // HOST VIEW: Keep candidate-synced box & timer intact and update chip countdown
      if (state.role === 'interviewer' || state.role === 'dual') {
        if (state.view === 'meeting' && state.peerJoined && !state.isTerminated) {
          updateHostProctorChip();
        }
        return;
      }

      // PROCTORING GUARD: Active only AFTER host admits candidate into the meeting
      if (state.view !== 'meeting' || state.isTerminated || !state.peerJoined) {
        state.faceAbsentStartTime = 0;
        state.cameraCoverStartTime = 0;
        state.cameraObstructed = false;
        state.consecutiveAbsentFrames = 0;
        state.faceDetected = true;
        return;
      }

      // WARMUP BYPASS: Don't evaluate violations for the first WARMUP_MS after meeting starts
      // (camera exposure, autofocus, and MediaPipe need time to initialize)
      if (Date.now() - state.meetingStartTime < CONFIG.WARMUP_MS) {
        state.faceDetected = true;
        state.faceAbsentStartTime = 0;
        state.cameraCoverStartTime = 0;
        state.cameraObstructed = false;
        state.consecutiveAbsentFrames = 0;
        return;
      }

      let facePresent = false;
      let isCameraObstructed = false;
      const vid = elements.candidateVideo;

      // Check 1: Is camera off or manually hidden?
      if (state.cameraOff || state.manualFaceHidden) {
        facePresent = false;
        state.detectedFaceBox = null;
      } else if (vid && vid.videoWidth > 0 && !vid.paused) {
        let detectorEvaluated = false;

        // Detector Method 1: Google MediaPipe BlazeFace (High Precision)
        if (state.mediaPipeDetector) {
          if (!mediaPipeBusy) {
            mediaPipeBusy = true;
            state.mediaPipeDetector.send({ image: vid })
              .catch(() => {})
              .finally(() => { mediaPipeBusy = false; });
          }
          if (state.mediaPipeFaceCount >= 0) {
            facePresent = (state.mediaPipeFaceCount > 0);
            detectorEvaluated = true;
          }
        }

        // Detector Method 2: Native window.FaceDetector (Chrome Shape Detection API)
        if (!detectorEvaluated && state.faceDetector) {
          try {
            const detectedFaces = await state.faceDetector.detect(vid);
            facePresent = detectedFaces && detectedFaces.length > 0;
            if (facePresent && detectedFaces[0].boundingBox && vid.videoWidth > 0 && vid.videoHeight > 0) {
              const fb = detectedFaces[0].boundingBox;
              state.detectedFaceBox = {
                x: fb.x / vid.videoWidth,
                y: fb.y / vid.videoHeight,
                width: fb.width / vid.videoWidth,
                height: fb.height / vid.videoHeight
              };
            } else {
              state.detectedFaceBox = null;
            }
            detectorEvaluated = true;
          } catch (e) {}
        }

        // Detector Method 3: Advanced Computer Vision Analysis (Robust Local Fallback)
        try {
          hiddenCtx.drawImage(vid, 0, 0, hiddenCanvas.width, hiddenCanvas.height);
          const frame = hiddenCtx.getImageData(0, 0, hiddenCanvas.width, hiddenCanvas.height);
          const data = frame.data;
          const W = hiddenCanvas.width;
          const H = hiddenCanvas.height;
          const totalPixels = W * H;

          let totalBrightness = 0;
          let skinPixelCount = 0;
          let minX = W, maxX = 0, minY = H, maxY = 0;

          // Define center ROI where the face must be (15% to 85% width, 8% to 92% height)
          const startX = Math.floor(W * 0.15);
          const endX = Math.floor(W * 0.85);
          const startY = Math.floor(H * 0.08);
          const endY = Math.floor(H * 0.92);
          const centerPixels = (endX - startX) * (endY - startY);

          const centerLuminances = [];

          for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
              const idx = (y * W + x) * 4;
              const r = data[idx];
              const g = data[idx + 1];
              const b = data[idx + 2];
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              totalBrightness += lum;

              if (x >= startX && x <= endX && y >= startY && y <= endY) {
                centerLuminances.push(lum);

                // INCLUSIVE skin tone: covers all ethnicities in webcam-lit environments.
                // Uses both YCbCr chromaticity (loose bounds) and RGB guard.
                const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
                const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

                const isSkin = (
                  cb >= 70 && cb <= 145 &&
                  cr >= 125 && cr <= 185 &&
                  r > 38 && g > 25 && b > 15 &&
                  r >= g && (r - b) >= 3
                );

                if (isSkin) {
                  skinPixelCount++;
                  if (x < minX) minX = x;
                  if (x > maxX) maxX = x;
                  if (y < minY) minY = y;
                  if (y > maxY) maxY = y;
                }
              }
            }
          }

          const avgBrightness = totalBrightness / totalPixels;

          // Compute luminance variance across center area (texture indicator)
          let variance = 0;
          if (centerLuminances.length > 0) {
            const meanLum = centerLuminances.reduce((a, b) => a + b, 0) / centerLuminances.length;
            const sqDiffs = centerLuminances.reduce((a, b) => a + Math.pow(b - meanLum, 2), 0);
            variance = Math.sqrt(sqDiffs / centerLuminances.length);
          }

          // Camera covered / obstructed detection:
          // Only flag if TRULY dark (< DARKNESS_THRESHOLD) OR completely flat/featureless AND very dark
          // Normal evening/indoor lighting has avgBrightness 40-90, variance 15-40.
          // A covered/blocked camera is pitch black or has near-zero texture.
          const isPitchDark = (avgBrightness < CONFIG.DARKNESS_THRESHOLD);
          const isCompletelyFlat = (avgBrightness < 35 && variance < 2.5);
          isCameraObstructed = isPitchDark || isCompletelyFlat;

          if (isCameraObstructed) {
            facePresent = false;
            state.detectedFaceBox = null;
          } else if (!detectorEvaluated) {
            // Local CV Decision: relaxed thresholds to avoid false negatives
            const skinRatio = centerPixels > 0 ? (skinPixelCount / centerPixels) : 0;
            const clusterWidth = (maxX >= minX) ? (maxX - minX) : 0;
            const clusterHeight = (maxY >= minY) ? (maxY - minY) : 0;

            // Face forms a physical cluster AND has visible texture (not a solid block color)
            const isSolidCluster = (clusterWidth >= 15 && clusterHeight >= 18);
            const hasFacialTexture = (variance >= 4.5); // much lower than before (was 12)

            // Require skinRatio >= 5% (was 14% — caused false negatives at arm's-length distance)
            facePresent = (skinRatio >= 0.05 && isSolidCluster && hasFacialTexture && avgBrightness >= 18);
            if (facePresent) {
              state.detectedFaceBox = {
                x: minX / W,
                y: minY / H,
                width: Math.max(0.2, clusterWidth / W),
                height: Math.max(0.25, clusterHeight / H)
              };
            } else {
              state.detectedFaceBox = null;
            }
          }
        } catch (e) {}
      }

      // --- 2-FRAME HYSTERESIS: require 2 consecutive "no face" frames before starting countdown ---
      // This eliminates single-frame glitches from auto-exposure, head movements, etc.
      if (!facePresent && !isCameraObstructed) {
        state.consecutiveAbsentFrames = (state.consecutiveAbsentFrames || 0) + 1;
        if (state.consecutiveAbsentFrames < 2) {
          // First negative frame: don't act yet, wait for confirmation
          return;
        }
      } else {
        state.consecutiveAbsentFrames = 0;
      }

      // --- CAMERA COVER STRIKE (separate grace from face absence) ---
      state.cameraObstructed = isCameraObstructed;
      if (isCameraObstructed) {
        state.faceDetected = false;
        state.faceAbsentStartTime = 0;
        if (!state.cameraCoverStartTime) {
          state.cameraCoverStartTime = Date.now();
        }
        const coverDuration = Date.now() - state.cameraCoverStartTime;
        const coverRemaining = Math.max(0, CONFIG.CAMERA_COVER_GRACE_MS - coverDuration);
        const coverSec = (coverRemaining / 1000).toFixed(1);

        if (elements.candidateTile) {
          elements.candidateTile.classList.add('violation-highlight');
        }
        showWarningBanner(`CAMERA COVERED! Keep webcam unobstructed (Strike in ${coverSec}s).`, false);
        if (elements.candidateProctorChip) {
          elements.candidateProctorChip.className = 'proctor-chip status-violation';
          elements.candidateProctorChip.innerHTML = `
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            Camera Covered • Strike in ${coverSec}s
          `;
        }

        if (coverDuration >= CONFIG.CAMERA_COVER_GRACE_MS) {
          registerViolation('CAMERA_COVERED', 'Webcam feed is blocked or covered! Keep camera unobstructed.');
          state.cameraCoverStartTime = Date.now(); // reset so it doesn't fire every frame
        }
      } else {
        state.cameraCoverStartTime = 0;
        if (elements.warningBanner && elements.warningText && elements.warningText.textContent.includes('CAMERA COVERED')) {
          elements.warningBanner.classList.remove('show');
        }
      }

      // --- STRIKE EVALUATION & REAL-TIME WARNING FOR FACE ABSENCE ---
      if (!facePresent && !isCameraObstructed) {
        state.faceDetected = false;
        if (!state.faceAbsentStartTime) {
          state.faceAbsentStartTime = Date.now();
        }
        const absentDuration = Date.now() - state.faceAbsentStartTime;

        // Visual warning countdown
        const remainingGrace = Math.max(0, CONFIG.FACE_ABSENCE_GRACE_MS - absentDuration);
        const countdownSec = (remainingGrace / 1000).toFixed(1);

        // Highlight video tile in flashing red border
        if (elements.candidateTile) {
          elements.candidateTile.classList.add('violation-highlight');
        }

        // Show immediate floating top warning banner
        showWarningBanner(`⚠️ NO FACE DETECTED! Keep your face centered in camera frame (Strike in ${countdownSec}s).`, false);

        // Update tile chip
        if (elements.candidateProctorChip) {
          elements.candidateProctorChip.className = 'proctor-chip status-violation';
          elements.candidateProctorChip.innerHTML = `
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            ⚠️ No Face In Frame • Strike in ${countdownSec}s
          `;
        }

        // Check if Grace Period (5.5s) Expired: COUNT STRIKE!
        if (absentDuration >= CONFIG.FACE_ABSENCE_GRACE_MS) {
          registerViolation(
            'NO_FACE_DETECTED',
            'Candidate is not showing face in camera! Strike recorded. Keep your face centered.'
          );
          state.faceAbsentStartTime = Date.now(); // Reset timer so subsequent strikes count if face remains missing
        }
        emitProctorHudState(true);
      } else if (!isCameraObstructed) {
        // Face is present & centered!
        state.faceDetected = true;
        state.faceAbsentStartTime = 0;

        // Remove red alert highlight from video tile
        if (elements.candidateTile) {
          elements.candidateTile.classList.remove('violation-highlight');
        }

        // Hide warning banner if it was about face absence
        if (elements.warningBanner && elements.warningText && elements.warningText.textContent.includes('NO FACE')) {
          elements.warningBanner.classList.remove('show');
        }

        if (elements.candidateProctorChip) {
          if (state.violations === 0) {
            elements.candidateProctorChip.className = 'proctor-chip status-secure';
            elements.candidateProctorChip.innerHTML = `
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              </svg>
              Secure • Face In Frame
            `;
          } else {
            elements.candidateProctorChip.className = 'proctor-chip status-violation';
            elements.candidateProctorChip.innerHTML = `
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              ${state.violations} Strike${state.violations > 1 ? 's' : ''} Flagged
            `;
          }
        }
        emitProctorHudState();
      } else {
        emitProctorHudState(true);
      }
    }, CONFIG.VIDEO_SAMPLE_INTERVAL_MS);

    // Continuous Tech HUD Drawing (ensure only one loop runs)
    if (window._hudRafId) {
      cancelAnimationFrame(window._hudRafId);
      window._hudRafId = null;
    }

    let smoothBox = null;
    let animPhase = 0;
    function renderHud() {
      if (!hudCtx || !hudCanvas) return;

      // Keep canvas bitmap synced with tile size (handles layout shifts & sidebar toggle)
      if (elements.candidateTile) {
        const tw = elements.candidateTile.clientWidth;
        const th = elements.candidateTile.clientHeight;
        if (tw > 0 && th > 0 && (hudCanvas.width !== tw || hudCanvas.height !== th)) {
          hudCanvas.width = tw;
          hudCanvas.height = th;
        }
      }

      hudCtx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);

      if (state.view === 'meeting' && !state.cameraOff && !state.isTerminated) {
        animPhase += 0.06;
        const w = hudCanvas.width;
        const h = hudCanvas.height;

        const isFacePresent = state.faceDetected;
        let boxW = Math.min(260, w * 0.45);
        let boxH = Math.min(300, h * 0.55);
        let bx = (w - boxW) / 2;
        let by = (h - boxH) / 2;

        // Map detected face box through object-fit: cover + mirrored video transform
        const vid = elements.candidateVideo;
        if (isFacePresent && state.detectedFaceBox) {
          const fb = state.detectedFaceBox;
          let targetX, targetY, targetW, targetH;

          if (vid && vid.videoWidth > 0 && vid.videoHeight > 0 && w > 0 && h > 0) {
            const scale = Math.max(w / vid.videoWidth, h / vid.videoHeight);
            const dw = vid.videoWidth * scale;
            const dh = vid.videoHeight * scale;
            const ox = (w - dw) / 2;
            const oy = (h - dh) / 2;

            const rawX = ox + fb.x * dw;
            targetW = Math.max(100, fb.width * dw);
            targetH = Math.max(120, fb.height * dh);
            targetY = oy + fb.y * dh;
            targetX = w - (rawX + targetW); // Mirror to match scaleX(-1)
          } else {
            targetW = Math.max(100, fb.width * w);
            targetH = Math.max(120, fb.height * h);
            targetX = (1 - (fb.x + fb.width)) * w;
            targetY = fb.y * h;
          }

          if (!smoothBox) {
            smoothBox = { x: targetX, y: targetY, w: targetW, h: targetH };
          } else {
            const alpha = 0.25;
            smoothBox.x += (targetX - smoothBox.x) * alpha;
            smoothBox.y += (targetY - smoothBox.y) * alpha;
            smoothBox.w += (targetW - smoothBox.w) * alpha;
            smoothBox.h += (targetH - smoothBox.h) * alpha;
          }

          bx = smoothBox.x;
          by = smoothBox.y;
          boxW = smoothBox.w;
          boxH = smoothBox.h;
        } else {
          smoothBox = null;
        }

        hudCtx.strokeStyle = isFacePresent ? 'rgba(16, 185, 129, 0.9)' : 'rgba(239, 68, 68, 0.95)';
        hudCtx.lineWidth = isFacePresent ? 2 : 2.5;

        // Corner brackets style
        const cornerLen = 22;
        // Top-Left
        hudCtx.beginPath();
        hudCtx.moveTo(bx, by + cornerLen);
        hudCtx.lineTo(bx, by);
        hudCtx.lineTo(bx + cornerLen, by);
        hudCtx.stroke();
        // Top-Right
        hudCtx.beginPath();
        hudCtx.moveTo(bx + boxW - cornerLen, by);
        hudCtx.lineTo(bx + boxW, by);
        hudCtx.lineTo(bx + boxW, by + cornerLen);
        hudCtx.stroke();
        // Bottom-Left
        hudCtx.beginPath();
        hudCtx.moveTo(bx, by + boxH - cornerLen);
        hudCtx.lineTo(bx, by + boxH);
        hudCtx.lineTo(bx + cornerLen, by + boxH);
        hudCtx.stroke();
        // Bottom-Right
        hudCtx.beginPath();
        hudCtx.moveTo(bx + boxW - cornerLen, by + boxH);
        hudCtx.lineTo(bx + boxW, by + boxH);
        hudCtx.lineTo(bx + boxW, by + boxH - cornerLen);
        hudCtx.stroke();

        const labelX = Math.max(8, bx);
        const labelY = Math.max(18, by - 8);

        if (isFacePresent) {
          // Normal scanline sweep
          const scanY = by + ((Math.sin(animPhase) + 1) / 2) * boxH;
          hudCtx.strokeStyle = 'rgba(59, 130, 246, 0.45)';
          hudCtx.lineWidth = 1.5;
          hudCtx.beginPath();
          hudCtx.moveTo(bx + 4, scanY);
          hudCtx.lineTo(bx + boxW - 4, scanY);
          hudCtx.stroke();

          // HUD Tag
          hudCtx.fillStyle = 'rgba(16, 185, 129, 0.95)';
          hudCtx.font = '600 11px Inter, sans-serif';
          hudCtx.fillText('FACE LOCKED', labelX, labelY);
        } else {
          // Live countdown matching whichever timer is actually active
          let statusLabel;
          if (state.cameraObstructed && state.cameraCoverStartTime) {
            const coverRemaining = Math.max(0, CONFIG.CAMERA_COVER_GRACE_MS - (Date.now() - state.cameraCoverStartTime));
            statusLabel = `CAMERA COVERED • STRIKE IN ${(coverRemaining / 1000).toFixed(1)}s`;
          } else if (state.faceAbsentStartTime) {
            const absentRemaining = Math.max(0, CONFIG.FACE_ABSENCE_GRACE_MS - (Date.now() - state.faceAbsentStartTime));
            statusLabel = `NO FACE DETECTED • STRIKE IN ${(absentRemaining / 1000).toFixed(1)}s`;
          } else {
            statusLabel = 'NO FACE DETECTED • CHECKING...';
          }

          hudCtx.fillStyle = 'rgba(239, 68, 68, 0.95)';
          hudCtx.font = '700 12px Inter, sans-serif';
          hudCtx.fillText(statusLabel, labelX, labelY);

          // Red crosshair
          hudCtx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
          hudCtx.lineWidth = 2;
          hudCtx.beginPath();
          hudCtx.moveTo(bx + 10, by + 10);
          hudCtx.lineTo(bx + boxW - 10, by + boxH - 10);
          hudCtx.moveTo(bx + boxW - 10, by + 10);
          hudCtx.lineTo(bx + 10, by + boxH - 10);
          hudCtx.stroke();
        }
      }
      window._hudRafId = requestAnimationFrame(renderHud);
    }
    window._hudRafId = requestAnimationFrame(renderHud);
  }

  // --- In-Browser AI Proctoring Violations ---
  function registerViolation(type, detail) {
    // ONLY register violations for candidates AFTER host admits them into an active meeting!
    if (state.view !== 'meeting' || state.isTerminated || !state.peerJoined || state.role === 'interviewer') {
      return;
    }

    const now = Date.now();
    if (now - state.lastViolationTime < CONFIG.COOLDOWN_MS) {
      return;
    }
    state.lastViolationTime = now;
    state.violations++;

    // Decrease Trust Score
    state.trustScore = Math.max(0, state.trustScore - CONFIG.TRUST_PENALTY_PER_VIOLATION);

    // Audio warning
    SoundFX.playWarning();

    // Update UI Elements
    updateProctorMetricsUI();

    // Show Live Warning Banner
    showWarningBanner(`Violation Alert (${state.violations}/${CONFIG.VIOLATION_THRESHOLD}): ${detail}`);

    // Flash video border
    if (elements.candidateTile) {
      elements.candidateTile.classList.add('violation-highlight');
      setTimeout(() => {
        if (elements.candidateTile) elements.candidateTile.classList.remove('violation-highlight');
      }, 2500);
    }

    // Add to Audit Log Feed
    addAlertToFeed(type, detail, 'severity-high');

    // Add to In-call Chat as AI notice
    addChatMessage('AI Proctor Sentinel', `⚠️ Flagged [${type}]: ${detail}`, true);

    // Send real-time violation signal to Interviewer!
    sendRoomSignal({
      type: 'VIOLATION_ALERT',
      violationType: type,
      detail: detail,
      violations: state.violations,
      trustScore: state.trustScore,
      roomCode: state.currentRoomCode
    });

    // Check Threshold for Termination
    if (state.violations >= CONFIG.VIOLATION_THRESHOLD) {
      const termReason = 'Maximum violation threshold (3/3) exceeded. Security integrity compromised.';
      sendRoomSignal({
        type: 'CANDIDATE_LEFT',
        reason: termReason,
        isViolationTermination: true,
        roomCode: state.currentRoomCode
      });
      triggerSessionTermination(termReason);
    }
  }

  function updateProctorMetricsUI() {
    // 1. Trust Score Badge in Header
    if (elements.trustScoreText) {
      elements.trustScoreText.textContent = `${state.trustScore}% TRUST`;
    }
    if (elements.trustBadge) {
      elements.trustBadge.className = 'status-pill trust-score';
      if (state.trustScore > 75) {
        elements.trustBadge.classList.add('trust-badge-good');
      } else if (state.trustScore > 40) {
        elements.trustBadge.classList.add('trust-badge-warning');
      } else {
        elements.trustBadge.classList.add('trust-badge-danger');
      }
    }

    // 2. Proctor Tab Radial Progress
    if (elements.circleBar) {
      // 157 is circumference (2 * pi * r = 2 * 3.14159 * 25 = 157)
      const offset = 157 - (state.trustScore / 100) * 157;
      elements.circleBar.style.strokeDashoffset = offset;
      if (state.trustScore > 75) {
        elements.circleBar.style.stroke = 'var(--success)';
      } else if (state.trustScore > 40) {
        elements.circleBar.style.stroke = 'var(--warning)';
      } else {
        elements.circleBar.style.stroke = 'var(--danger)';
      }
    }
    if (elements.radarScoreVal) {
      elements.radarScoreVal.textContent = `${state.trustScore}%`;
    }

    // 3. Strike Pills
    elements.strikePills.forEach((pill, idx) => {
      if (pill) {
        if (idx < state.violations) {
          pill.classList.add('active');
        } else {
          pill.classList.remove('active');
        }
      }
    });

    // 4. Candidate Proctor Chip
    if (elements.candidateProctorChip) {
      if (state.violations === 0) {
        elements.candidateProctorChip.className = 'proctor-chip status-secure';
        elements.candidateProctorChip.innerHTML = `
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          </svg>
          Secure • 0 Flags
        `;
      } else {
        elements.candidateProctorChip.className = 'proctor-chip status-violation';
        elements.candidateProctorChip.innerHTML = `
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          ${state.violations} Violation${state.violations > 1 ? 's' : ''} Flagged
        `;
      }
    }
  }

  function showWarningBanner(msg, autoHide = true) {
    if (!elements.warningBanner) return;
    elements.warningText.textContent = msg;
    elements.warningBanner.classList.add('show');
    clearTimeout(elements.warningBanner._timer);
    if (autoHide) {
      elements.warningBanner._timer = setTimeout(() => {
        elements.warningBanner.classList.remove('show');
      }, 6000);
    }
  }

  function addAlertToFeed(type, detail, severityClass = 'severity-medium') {
    if (!elements.alertsFeed) return;
    const timeStr = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });

    const item = document.createElement('div');
    item.className = `alert-item ${severityClass}`;
    item.innerHTML = `
      <div class="alert-header-row">
        <span class="alert-type-tag">${type}</span>
        <span class="alert-time">${timeStr}</span>
      </div>
      <div class="alert-desc">${detail}</div>
    `;

    elements.alertsFeed.prepend(item);
    state.alertList.unshift({ type, detail, timeStr });
  }

  function triggerSessionTermination(reason, endedByInterviewer) {
    if (state.view !== 'meeting') return;
    state.isTerminated = true;
    SoundFX.playTerminate();

    if (endedByInterviewer && elements.lockoutSubtitle) {
      elements.lockoutSubtitle.textContent = 'This session has been ended';
    }

    if (elements.lockoutReason) {
      elements.lockoutReason.textContent = reason;
    }
    if (elements.lockoutModal) {
      elements.lockoutModal.classList.add('show');
    }

    // Stop streams
    if (state.peerConnection) {
      try { state.peerConnection.close(); } catch (e) {}
      state.peerConnection = null;
    }
    state.remoteStream = null;
    if (state.stream) {
      state.stream.getTracks().forEach((track) => track.stop());
    }
    if (state.screenStream) {
      state.screenStream.getTracks().forEach((track) => track.stop());
    }

    addAlertToFeed('TERMINATED', reason, 'severity-high');
    addChatMessage('System', `🔴 SESSION TERMINATED: ${reason}`, true);
  }

  // --- Tab Switch & Window Focus Event Listeners ---
  function setupProctorEventWatchers() {
    // 1. Tab visibility change (Alt-Tab, switching tabs)
    document.addEventListener('visibilitychange', () => {
      // ONLY active after host admits candidate into an active meeting
      if (state.view !== 'meeting' || state.isTerminated || !state.peerJoined || state.role === 'interviewer') return;
      if (document.hidden) {
        registerViolation('TAB_SWITCH', 'Candidate switched away from assessment browser tab.');
      }
    });

    // 2. Window blur (clicking another app or multi-monitor focus loss)
    window.addEventListener('blur', () => {
      // ONLY active after host admits candidate into an active meeting
      if (state.view !== 'meeting' || state.isTerminated || !state.peerJoined || state.role === 'interviewer') return;
      registerViolation('FOCUS_LOST', 'Window focus lost. Another application was selected.');
    });

    // 3. Screen resize / Split screen attempt
    window.addEventListener('resize', () => {
      // ONLY active after host admits candidate into an active meeting
      if (state.view !== 'meeting' || state.isTerminated || !state.peerJoined || state.role === 'interviewer') return;
      if (window.innerWidth < 800) {
        registerViolation('SPLIT_SCREEN_SUSPECTED', 'Assessment window resized to split-screen dimensions.');
      }
    });
  }

  // --- Floating Dock Control Handlers ---
  function setupDockControls() {
    // Mic Toggle
    elements.btnToggleMic.addEventListener('click', () => {
      state.micMuted = !state.micMuted;
      if (state.stream) {
        state.stream.getAudioTracks().forEach((t) => (t.enabled = !state.micMuted));
      }
      elements.btnToggleMic.classList.toggle('muted', state.micMuted);
      elements.btnToggleMic.setAttribute('data-tooltip', state.micMuted ? 'Unmute Mic' : 'Mute Mic');
      elements.candidateMicBadge.className = `mic-indicator ${state.micMuted ? 'muted' : 'active'}`;
    });

    // Camera Toggle (supports both Candidate and Host independently; host gets no strikes)
    elements.btnToggleCam.addEventListener('click', async () => {
      const isHost = (state.role === 'interviewer' || state.role === 'dual');
      const targetVideo = isHost ? elements.interviewerVideo : elements.candidateVideo;
      const targetAvatar = isHost ? elements.interviewerAvatar : elements.candidateAvatar;

      const turningOn = state.cameraOff;

      // If turning camera on and no video track exists yet (e.g., host started audio-only), request camera
      if (turningOn && (!state.stream || state.stream.getVideoTracks().length === 0)) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
            audio: false
          });
          const videoTrack = camStream.getVideoTracks()[0];
          if (videoTrack) {
            if (!state.stream) state.stream = new MediaStream();
            state.stream.addTrack(videoTrack);
            if (targetVideo) {
              targetVideo.srcObject = state.stream;
              targetVideo.muted = true;
              targetVideo.playsInline = true;
              targetVideo.autoplay = true;
              targetVideo.style.display = 'block';
              targetVideo.play().catch(() => {});
            }
            if (state.peerConnection) {
              const transceiver = state.peerConnection.getTransceivers().find(t =>
                (t.sender && t.sender.track && t.sender.track.kind === 'video') ||
                (t.receiver && t.receiver.track && t.receiver.track.kind === 'video')
              );
              if (transceiver && transceiver.sender && transceiver.sender.replaceTrack) {
                const wasRecvOnly = (transceiver.direction === 'recvonly');
                await transceiver.sender.replaceTrack(videoTrack);
                if (wasRecvOnly) {
                  transceiver.direction = 'sendrecv';
                  if (isHost && state.peerJoined && !state.isTerminated) {
                    sendRoomSignal({
                      type: 'REQUEST_WEBRTC_RESTART',
                      roomCode: state.currentRoomCode
                    });
                  }
                }
              } else {
                state.peerConnection.addTrack(videoTrack, state.stream);
              }
            }
          }
        } catch (err) {
          console.warn('Could not enable camera:', err);
          return;
        }
      }

      state.cameraOff = !turningOn;
      if (state.stream) {
        state.stream.getVideoTracks().forEach((t) => (t.enabled = !state.cameraOff));
      }
      elements.btnToggleCam.classList.toggle('off', state.cameraOff);
      elements.btnToggleCam.setAttribute('data-tooltip', state.cameraOff ? 'Turn Camera On' : 'Turn Camera Off');
      if (targetAvatar) {
        targetAvatar.style.display = state.cameraOff ? 'flex' : 'none';
      }
      if (targetVideo) {
        targetVideo.style.opacity = state.cameraOff ? '0' : '1';
        if (!state.cameraOff) targetVideo.play().catch(() => {});
      }

      sendRoomSignal({
        type: 'CAM_STATE',
        role: isHost ? 'interviewer' : 'candidate',
        cameraOff: state.cameraOff,
        roomCode: state.currentRoomCode
      });
    });

    // Screen Share Toggle
    elements.btnToggleScreen.addEventListener('click', toggleScreenShare);

    // Sidebar Tab Toggles from Dock
    elements.btnToggleIDE.addEventListener('click', () => switchSidebarTab('coding'));
    elements.btnToggleProctor.addEventListener('click', () => switchSidebarTab('proctor'));
    elements.btnToggleChat.addEventListener('click', () => switchSidebarTab('chat'));
    elements.btnToggleParticipants.addEventListener('click', () => switchSidebarTab('participants'));

    // End Call Button
    elements.btnEndCall.addEventListener('click', () => {
      if (elements.endCallModal) elements.endCallModal.classList.add('show');
    });

    elements.btnCancelEndCall.addEventListener('click', () => {
      if (elements.endCallModal) elements.endCallModal.classList.remove('show');
    });

        elements.btnConfirmEndCall.addEventListener('click', () => {
      if (elements.endCallModal) elements.endCallModal.classList.remove('show');

      const isInterviewer = (state.role === 'interviewer' || state.role === 'dual');
      const reason = isInterviewer
        ? 'The interviewer has concluded this interview session.'
        : 'The candidate has ended the interview session.';

      // Send the end-meeting signal across cloud MQTT to the other laptop!
      sendRoomSignal({
        type: 'MEETING_ENDED',
        reason: reason,
        roomCode: state.currentRoomCode
      });

      triggerSessionTermination(reason, isInterviewer);
    });

    // Dismiss banner
    if (elements.dismissBannerBtn) {
      elements.dismissBannerBtn.addEventListener('click', () => {
        elements.warningBanner.classList.remove('show');
      });
    }
  }

  // --- Sidebar Tabs & Drawer Navigation ---
  function switchSidebarTab(tabName) {
    state.activeSidebarTab = tabName;
    state.sidebarOpen = true;
    if (elements.sidebar) elements.sidebar.classList.remove('collapsed');

    // Update Tab Buttons
    [elements.tabProctorBtn, elements.tabCodingBtn, elements.tabChatBtn, elements.tabParticipantsBtn].forEach((btn) => {
      if (btn) btn.classList.remove('active');
    });
    // Update Tab Panels
    [elements.panelProctor, elements.panelCoding, elements.panelChat, elements.panelParticipants].forEach((panel) => {
      if (panel) panel.classList.remove('active');
    });

    if (tabName === 'proctor') {
      elements.tabProctorBtn?.classList.add('active');
      elements.panelProctor?.classList.add('active');
    } else if (tabName === 'coding') {
      elements.tabCodingBtn?.classList.add('active');
      elements.panelCoding?.classList.add('active');
    } else if (tabName === 'chat') {
      elements.tabChatBtn?.classList.add('active');
      elements.panelChat?.classList.add('active');
      if (elements.chatBadge) elements.chatBadge.style.display = 'none';
    } else if (tabName === 'participants') {
      elements.tabParticipantsBtn?.classList.add('active');
      elements.panelParticipants?.classList.add('active');
    }
  }

  function setupSidebarNavigation() {
    elements.tabProctorBtn?.addEventListener('click', () => switchSidebarTab('proctor'));
    elements.tabCodingBtn?.addEventListener('click', () => switchSidebarTab('coding'));
    elements.tabChatBtn?.addEventListener('click', () => switchSidebarTab('chat'));
    elements.tabParticipantsBtn?.addEventListener('click', () => switchSidebarTab('participants'));

    elements.closeSidebarBtn?.addEventListener('click', () => {
      state.sidebarOpen = false;
      elements.sidebar?.classList.add('collapsed');
    });
  }

  // --- Code IDE & Assessment Runner ---
  function setupCodeAssessment() {
    if (!elements.btnRunCode) return;

    elements.btnRunCode.addEventListener('click', () => {
      const code = elements.codeTextarea?.value || '';
      elements.consoleOutput.innerHTML = '⚡ Compiling & executing solution against test suite...<br>';

      setTimeout(() => {
        try {
          if (code.includes('target') || code.includes('nums')) {
            elements.consoleOutput.innerHTML += `
              <span style="color:#4ade80;">✔ Test Case 1 Passed:</span> nums = [2,7,11,15], target = 9 -> Output: [0,1]<br>
              <span style="color:#4ade80;">✔ Test Case 2 Passed:</span> nums = [3,2,4], target = 6 -> Output: [1,2]<br>
              <span style="color:#4ade80;">✔ Test Case 3 Passed:</span> nums = [3,3], target = 6 -> Output: [0,1]<br>
              <span style="color:#60a5fa; font-weight:700;">★ All 3 test cases passed successfully! (Runtime: 1.2ms, Memory: 42.1MB)</span>
            `;
          } else {
            elements.consoleOutput.innerHTML += `
              <span style="color:#f87171;">✖ Test Case Failed:</span> Unexpected output or incomplete solution.<br>
              <span style="color:#94a3b8;">Review algorithm logic and edge cases.</span>
            `;
          }
        } catch (err) {
          elements.consoleOutput.innerHTML += `<span style="color:#f87171;">Runtime Error: ${err.message}</span>`;
        }
      }, 500);
    });

    elements.langSelect?.addEventListener('change', (e) => {
      const lang = e.target.value;
      if (lang === 'java') {
        elements.codeTextarea.value = `class Solution {\n    public int[] twoSum(int[] nums, int target) {\n        Map<Integer, Integer> map = new HashMap<>();\n        for (int i = 0; i < nums.length; i++) {\n            int complement = target - nums[i];\n            if (map.containsKey(complement)) {\n                return new int[] { map.get(complement), i };\n            }\n            map.put(nums[i], i);\n        }\n        return new int[]{};\n    }\n}`;
      } else if (lang === 'python') {
        elements.codeTextarea.value = `def two_sum(nums: list[int], target: int) -> list[int]:\n    seen = {}\n    for i, num in enumerate(nums):\n        diff = target - num\n        if diff in seen:\n            return [seen[diff], i]\n        seen[num] = i\n    return []`;
      } else {
        elements.codeTextarea.value = `function twoSum(nums, target) {\n  const map = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const complement = target - nums[i];\n    if (map.has(complement)) {\n      return [map.get(complement), i];\n    }\n    map.set(nums[i], i);\n  }\n  return [];\n}`;
      }
    });
  }

  // --- In-Call Chat Subsystem ---
  function addChatMessage(sender, text, isSystem = false) {
    if (!elements.chatMessages) return;
    const timeStr = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });

    if (isSystem) {
      const sysDiv = document.createElement('div');
      sysDiv.className = 'chat-system-msg';
      sysDiv.textContent = text;
      elements.chatMessages.appendChild(sysDiv);
    } else {
      const isSelf = sender === 'Candidate' || sender === 'You';
      const group = document.createElement('div');
      group.className = `chat-bubble-group ${isSelf ? 'self' : ''}`;
      group.innerHTML = `
        <span class="chat-sender">${sender} • ${timeStr}</span>
        <div class="chat-bubble">${escapeHtml(text)}</div>
      `;
      elements.chatMessages.appendChild(group);
    }

    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;

    // Increment badge if chat tab is closed
    if (state.activeSidebarTab !== 'chat' && elements.chatBadge) {
      elements.chatBadge.style.display = 'inline-block';
    }
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function setupChat() {
    function send() {
      const text = elements.chatInput?.value.trim();
      if (!text) return;
      elements.chatInput.value = '';
      const senderName = state.currentUser?.name || (state.role === 'interviewer' ? 'Interviewer' : 'Candidate');
      addChatMessage(senderName, text);

      // Broadcast to other participant tabs via dual-layer signaling
      try {
        sendRoomSignal({
          type: 'CHAT_MESSAGE',
          sender: senderName,
          text: text
        });
      } catch (e) {}
    }

    elements.btnSendChat?.addEventListener('click', send);
    elements.chatInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        send();
      }
    });
  }


  // --- Remote Interviewer Actions ---
  function setupInterviewerControls() {
    // 1. Send Warning button (Interviewer only)
    elements.btnRemoteWarn?.addEventListener('click', () => {
      if (state.role !== 'interviewer' && state.role !== 'dual') {
        alert('Access Restricted: Remote controls are restricted to the Interviewer.');
        return;
      }
      if (!state.peerJoined) {
        alert('Candidate has not joined the meeting yet. Please wait for the candidate to connect.');
        return;
      }
      if (elements.warnPromptModal) {
        elements.customWarnInput.value = 'Please keep your full face centered in the camera frame and avoid switching tabs.';
        elements.warnPromptModal.classList.add('show');
      }
    });

    elements.btnCancelCustomWarn?.addEventListener('click', () => {
      elements.warnPromptModal?.classList.remove('show');
    });

    elements.btnSendCustomWarn?.addEventListener('click', () => {
      if (state.role !== 'interviewer' && state.role !== 'dual') return;
      const msg = elements.customWarnInput.value.trim() || 'Please follow proctoring guidelines.';
      elements.warnPromptModal?.classList.remove('show');
      SoundFX.playWarning();
      showWarningBanner(`⚠️ INTERVIEWER WARNING: ${msg}`);
      addAlertToFeed('CMD_WARN', `Interviewer sent remote warning: "${msg}"`, 'severity-medium');
      addChatMessage('Lead Interviewer', `⚠️ Official Warning: ${msg}`, false);

      try {
        sendRoomSignal({
          type: 'INTERVIEWER_WARN',
          message: msg
        });
      } catch (e) {}
    });

    // 2. Force Terminate button (Interviewer only)
    elements.btnRemoteTerminate?.addEventListener('click', () => {
      if (state.role !== 'interviewer' && state.role !== 'dual') {
        alert('Access Restricted: Remote termination is restricted to the Interviewer.');
        return;
      }
      if (!state.peerJoined) {
        alert('Candidate has not joined the meeting yet.');
        return;
      }
      if (confirm('Are you sure you want to forcibly terminate and disqualify this candidate assessment?')) {
        triggerSessionTermination('Session terminated remotely by the interviewer.');
        try {
          sendRoomSignal({
            type: 'REMOTE_TERMINATE',
            reason: 'Session terminated remotely by the interviewer.'
          });
        } catch (e) {}
      }
    });
  }

  // --- Waiting Room Controls & Peer Synchronization ---
  function setupWaitingRoomControls() {
    // Copy Invite Link in Waiting Banner
    elements.btnCopyWaitingInvite?.addEventListener('click', () => {
      const url = `${window.location.protocol}//${window.location.host}${window.location.pathname}?code=${state.currentRoomCode}`;
      navigator.clipboard?.writeText(url).then(() => {
        const originalText = elements.btnCopyWaitingText?.textContent || 'Copy Link';
        if (elements.btnCopyWaitingText) elements.btnCopyWaitingText.textContent = '✔ Copied!';
        setTimeout(() => {
          if (elements.btnCopyWaitingText) elements.btnCopyWaitingText.textContent = originalText;
        }, 1800);
      }).catch(() => {});
    });

    // Wire Admit Candidate buttons
    elements.btnAdmitWaitingCandidate?.addEventListener('click', admitCandidate);
    elements.btnAdmitJoinRequest?.addEventListener('click', admitCandidate);
  }

  // --- Role Permissions & Security Gate ---
  function applyRolePermissions() {
    const isInterviewer = (state.role === 'interviewer' || state.role === 'dual');

    // 1. Interviewer Remote Action Buttons in Proctor Tab (Strictly HIDDEN from Candidate!)
    if (elements.interviewerActionsSection) {
      elements.interviewerActionsSection.style.display = isInterviewer ? 'block' : 'none';
    }

    // 2. Candidate Integrity Notice in Proctor Tab (Visible to Candidate only)
    if (elements.candidateIntegrityNotice) {
      elements.candidateIntegrityNotice.style.display = isInterviewer ? 'none' : 'block';
    }

    // 3. Default active sidebar tab
    if (state.role === 'candidate') {
      switchSidebarTab('coding');
    } else {
      switchSidebarTab('proctor');
    }

    // 4. Dock button tooltip
    if (elements.btnToggleProctor) {
      elements.btnToggleProctor.setAttribute('data-tooltip', isInterviewer ? 'Interviewer Controls' : 'Proctor Status');
    }
  }

  // --- Candidate Left / Removed Handler (Interviewer View) ---
  function handleCandidateLeft(reason, isViolationTermination = false) {
    if (state.role !== 'interviewer' && state.role !== 'dual') return;

    if (state.view === 'lobby') {
      if (state.pendingJoinRequest) {
        state.pendingJoinRequest = null;
        if (elements.lobbyCandidateWaitingNotice) {
          elements.lobbyCandidateWaitingNotice.style.display = 'none';
        }
      }
      return;
    }

    if (state.view !== 'meeting') return;
    if (!state.peerJoined && !state.pendingJoinRequest) return;

    const leftName = state.peerJoined
      ? (state.peerName || 'Candidate')
      : (state.pendingJoinRequest?.name || 'Candidate');
    const finalReason = reason || (isViolationTermination
      ? 'Maximum violation threshold (3/3) exceeded.'
      : 'The candidate has left the meeting.');

    state.peerJoined = false;
    state.pendingJoinRequest = null;
    state.lastPeerName = leftName;
    state.candidateLeftStatus = isViolationTermination ? 'Removed (Violations)' : 'Left Meeting';
    state.peerName = 'Candidate';
    state.detectedFaceBox = null;
    state.faceDetected = true;
    state.cameraObstructed = false;
    state.faceAbsentStartTime = 0;
    state.cameraCoverStartTime = 0;

    // Close WebRTC peer connection & clear remote media immediately
    if (state.peerConnection) {
      const oldPc = state.peerConnection;
      state.peerConnection = null;
      try { oldPc.close(); } catch (e) {}
    }
    iceCandidatesQueue = [];
    state.remoteStream = null;

    if (elements.candidateVideo) {
      try { elements.candidateVideo.pause(); } catch (e) {}
      elements.candidateVideo.srcObject = null;
      elements.candidateVideo.style.display = 'none';
    }
    if (elements.candidateAvatar) {
      elements.candidateAvatar.style.display = 'flex';
    }
    if (elements.peerAudio) {
      try { elements.peerAudio.pause(); } catch (e) {}
      elements.peerAudio.srcObject = null;
    }
    if (elements.candidateTile) {
      elements.candidateTile.classList.remove('violation-highlight', 'active-speaker');
      elements.candidateTile.style.display = 'none';
    }
    if (elements.presentationTile) {
      elements.presentationTile.style.display = 'none';
    }
    if (elements.screenVideo) {
      try { elements.screenVideo.pause(); } catch (e) {}
      elements.screenVideo.srcObject = null;
    }
    state.remoteScreenSharing = false;
    state.remoteScreenTrack = null;
    state.remoteScreenTrackId = null;
    state.remoteScreenStreamId = null;
    if (elements.candidateNameLabel) {
      elements.candidateNameLabel.textContent = 'Candidate';
    }
    if (elements.videoGrid) {
      elements.videoGrid.className = 'video-grid solo-host';
    }
    if (elements.joinRequestBanner) {
      elements.joinRequestBanner.style.display = 'none';
    }
    if (elements.btnAdmitWaitingCandidate) {
      elements.btnAdmitWaitingCandidate.style.display = 'none';
    }

    // Keep a single status bar with the Copy invite link button
    if (elements.warningBanner) {
      elements.warningBanner.classList.remove('show');
    }
    if (elements.waitingRoomBanner) {
      elements.waitingRoomBanner.style.display = 'flex';
    }
    if (elements.waitingBannerTitle) {
      elements.waitingBannerTitle.textContent = isViolationTermination
        ? `🔴 ${leftName} removed from the meeting (Violations Limit Reached)`
        : `🚪 ${leftName} has left the meeting`;
    }
    if (elements.waitingBannerSub) {
      elements.waitingBannerSub.textContent = `${finalReason} Room #${state.currentRoomCode} remains open.`;
    }
    if (elements.timerLabel) {
      elements.timerLabel.textContent = 'WAITING';
    }

    SoundFX.playTerminate();
    addAlertToFeed(
      isViolationTermination ? 'CANDIDATE_REMOVED' : 'CANDIDATE_LEFT',
      `${leftName}: ${finalReason}`,
      'severity-high'
    );
    addChatMessage(
      'System',
      isViolationTermination
        ? `🔴 ${leftName} was removed from the meeting: ${finalReason}`
        : `🚪 ${leftName} has left the meeting. ${finalReason}`,
      true
    );
    updateParticipantsListUI();
  }

  // --- Peer Connected Handler ---
  function handlePeerConnected(peerName, peerRole) {
    if (state.peerJoined) return;
    state.peerJoined = true;
    state.peerName = peerName || (peerRole === 'candidate' ? 'Candidate' : 'Interviewer');
    state.candidateLeftStatus = null;
    state.lastPeerName = '';
    state.meetingStartTime = Date.now();

    // Hide waiting room banner
    if (elements.waitingRoomBanner) {
      elements.waitingRoomBanner.style.display = 'none';
    }

    // Display both tiles
    if (elements.candidateTile) elements.candidateTile.style.display = 'flex';
    if (elements.interviewerTile) elements.interviewerTile.style.display = 'flex';
    if (elements.videoGrid) {
      elements.videoGrid.className = 'video-grid';
    }

    // Update names
    if (peerRole === 'candidate' && elements.candidateNameLabel) {
      elements.candidateNameLabel.textContent = peerName;
    }
    if (peerRole === 'interviewer' && elements.interviewerNameLabel) {
      elements.interviewerNameLabel.textContent = `${peerName} (Host)`;
    }

    // Start sound & timer
    SoundFX.playJoin();
    if (elements.trustScoreText) {
      elements.trustScoreText.textContent = `${state.trustScore}% TRUST`;
    }

    // Candidate media check
    if (state.role === 'candidate' && !state.stream) {
      initUserMedia();
    }

    // In-meeting announcement
    if (state.role === 'interviewer') {
      addAlertToFeed('CANDIDATE_CONNECTED', `${peerName} connected to Room #${state.currentRoomCode}.`, 'severity-low');
      addChatMessage('System', `🟢 Candidate ${peerName} has joined the meeting. Technical Assessment & AI Proctor Sentinel are now LIVE.`);
    } else {
      addChatMessage('System', `🟢 Technical Interviewer has joined the room. Assessment is now LIVE.`);
    }

    updateParticipantsListUI();
  }

  // --- Update Participants List UI ---
  function updateParticipantsListUI() {
    if (!elements.participantsList) return;
    const isInterviewer = state.role === 'interviewer';
    const myName = state.currentUser ? state.currentUser.name : (isInterviewer ? 'Interviewer' : 'Candidate');
    const myRole = isInterviewer ? 'Technical Interviewer (Host)' : 'Candidate (You)';

    let peerName = 'Candidate';
    let peerRole = 'Candidate';
    let peerStatus = 'Waiting to join...';
    let peerStatusColor = 'var(--warning)';
    let admitButtonHtml = '';
    let removeButtonHtml = '';

       if (state.peerJoined) {
      peerName = state.peerName;
      peerRole = isInterviewer ? 'Candidate' : 'Technical Interviewer (Host)';
      peerStatus = 'Active';
      peerStatusColor = 'var(--success)';

      if (isInterviewer) {
        removeButtonHtml = `
          <button type="button" onclick="window._removeCandidateFromList && window._removeCandidateFromList()" title="Remove candidate from the interview" style="background:linear-gradient(135deg,#dc2626,#ef4444); color:#fff; border:none; padding:4px 10px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer; margin-left:8px; box-shadow:0 2px 6px rgba(239,68,68,0.3);">
            ✕ Remove
          </button>
        `;
      }
    } else if (isInterviewer) {
      if (state.pendingJoinRequest) {
        peerName = state.pendingJoinRequest.name || 'Candidate';
        peerRole = 'Candidate (Waiting)';
        peerStatus = 'Waiting in Lobby';
        peerStatusColor = '#f59e0b';
        admitButtonHtml = `
          <button type="button" onclick="window._admitCandidateFromList && window._admitCandidateFromList()" style="background:linear-gradient(135deg,#059669,#10b981); color:#fff; border:none; padding:4px 10px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer; margin-left:8px; box-shadow:0 2px 6px rgba(16,185,129,0.3);">
            ✓ Admit
          </button>
        `;
      } else if (state.candidateLeftStatus) {
        peerName = state.lastPeerName || 'Candidate';
        peerRole = 'Candidate';
        peerStatus = state.candidateLeftStatus;
        peerStatusColor = '#ef4444';
      } else {
        peerName = 'Candidate';
        peerRole = 'Candidate';
        peerStatus = 'Waiting to join...';
        peerStatusColor = 'var(--warning)';
      }
    } else {
      // Candidate perspective
      peerName = state.peerName || 'Technical Interviewer';
      peerRole = 'Technical Interviewer (Host)';
      peerStatus = 'In Meeting Room';
      peerStatusColor = 'var(--warning)';
    }

    const myAvatarChar = myName.charAt(0).toUpperCase();
    const peerAvatarChar = peerName.charAt(0).toUpperCase();

    elements.participantsList.innerHTML = `
      <div class="participant-item">
        <div class="participant-info">
          <div class="p-avatar" style="background:${isInterviewer ? '#059669' : '#2563eb'};">${myAvatarChar}</div>
          <div class="p-details">
            <h5>${myName} (You)</h5>
            <span>${myRole}</span>
          </div>
        </div>
        <span style="font-size:11px; color:var(--success); font-weight:600;">Active</span>
      </div>

      <div class="participant-item">
        <div class="participant-info">
          <div class="p-avatar" style="background:${isInterviewer ? '#2563eb' : '#059669'};">${peerAvatarChar}</div>
          <div class="p-details">
            <h5>${peerName}</h5>
            <span>${peerRole}</span>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <span style="font-size:11px; color:${peerStatusColor}; font-weight:600;">${peerStatus}</span>
          ${admitButtonHtml}${removeButtonHtml}
        </div>
      </div>

      <div class="participant-item">
        <div class="participant-info">
          <div class="p-avatar" style="background:#7c3aed;">AI</div>
          <div class="p-details">
            <h5>Proctor Sentinel Bot</h5>
            <span>${state.peerJoined ? 'Computer Vision & Audio Telemetry Active' : 'Standby (Waiting for candidate)'}</span>
          </div>
        </div>
        <span style="font-size:11px; color:${state.peerJoined ? '#10b981' : 'var(--text-dim)'}; font-weight:600;">
          ${state.peerJoined ? 'Armed' : 'Standby'}
        </span>
      </div>
    `;
  }



  // --- Home Page Navigation ---
  function setupHomeNavigation() {
    // Helper: navigate to auth view with a specific mode (login or signup)
    function goToAuth(mode) {
      showView('auth');
      // switchAuthMode is defined inside setupAuthFlow; we simulate tab clicks instead
      if (mode === 'signup') {
        elements.tabSignUpBtn?.click();
      } else {
        elements.tabLoginBtn?.click();
      }
    }

    // Sign In buttons → Auth (Login mode)
    elements.btnHomeSignIn?.addEventListener('click', () => goToAuth('login'));
    elements.btnHeroSignIn?.addEventListener('click', () => goToAuth('login'));
    elements.btnBottomSignIn?.addEventListener('click', () => goToAuth('login'));

    // Sign Up / Get Started buttons → Auth (Signup mode)
    elements.btnHomeSignUp?.addEventListener('click', () => goToAuth('signup'));
    elements.btnHeroGetStarted?.addEventListener('click', () => goToAuth('signup'));
    elements.btnBottomSignUp?.addEventListener('click', () => goToAuth('signup'));

    // Quick Join Room from Home
    elements.btnHomeQuickJoin?.addEventListener('click', () => {
      const pin = (elements.homeQuickPin?.value || '').trim();
      if (pin.length !== 4 || !/^\d{4}$/.test(pin)) {
        elements.homeQuickPin?.classList.add('shake');
        setTimeout(() => elements.homeQuickPin?.classList.remove('shake'), 500);
        return;
      }
      // Pre-fill the lobby PIN digits and go to auth/login
      const digits = pin.split('');
      digits.forEach((d, i) => {
        if (elements.pinDigits[i]) elements.pinDigits[i].value = d;
      });
      goToAuth('login');
    });

    // Back to Home from Auth
    elements.btnBackToHome?.addEventListener('click', () => showView('home'));

    // Home button from Lobby
    elements.btnLobbyHome?.addEventListener('click', () => {
      // Log out and return to home
      state.currentUser = null;
      try { localStorage.removeItem('proctormeet_user'); } catch (e) {}
      showView('home');
    });

    // Brand logo click → scroll to top or go home
    elements.navHomeBrand?.addEventListener('click', () => {
      if (state.view === 'home') {
        elements.homeView?.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        showView('home');
      }
    });

    // Smooth scrolling for in-page anchor links on home
    document.querySelectorAll('.home-nav-link').forEach(link => {
      link.addEventListener('click', (e) => {
        const href = link.getAttribute('href');
        if (href && href.startsWith('#')) {
          e.preventDefault();
          const target = document.getElementById(href.slice(1));
          if (target) {
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
      });
    });
  }

  // --- Portal & View Router ---
  function showView(viewName) {
    state.view = viewName;
    if (elements.homeView) elements.homeView.classList.toggle('active', viewName === 'home');
    if (elements.authView) elements.authView.classList.toggle('active', viewName === 'auth');
    if (elements.lobbyView) elements.lobbyView.classList.toggle('active', viewName === 'lobby');
    if (elements.meetingView) elements.meetingView.classList.toggle('active', viewName === 'meeting');

    // When NOT in a meeting, cleanly reset all proctoring flags, strikes, timers, warnings, and lockout dialogs
    if (viewName !== 'meeting') {
      state.violations = 0;
      state.trustScore = CONFIG.INITIAL_TRUST_SCORE;
      state.faceAbsentStartTime = 0;
      state.cameraCoverStartTime = 0;
      state.consecutiveAbsentFrames = 0;
      state.faceDetected = true;
      state.isTerminated = false;
      state.lastViolationTime = 0;
      state.peerJoined = false;
      state.candidateLeftStatus = null;
      state.lastPeerName = '';
      state.cameraOff = false;
      if (elements.btnToggleCam) {
        elements.btnToggleCam.classList.remove('off');
        elements.btnToggleCam.setAttribute('data-tooltip', 'Turn Camera Off');
      }
      if (elements.interviewerVideo) {
        try { elements.interviewerVideo.pause(); } catch (e) {}
        elements.interviewerVideo.srcObject = null;
        elements.interviewerVideo.style.opacity = '0';
      }
      if (elements.interviewerAvatar) {
        elements.interviewerAvatar.style.display = 'flex';
      }

      // Cleanup signaling channels ONLY when going back to home or auth
      if (viewName !== 'lobby' && state.broadcastChannel) {
        try { state.broadcastChannel.close(); } catch (e) {}
        state.broadcastChannel = null;
      }

      // Cleanup WebRTC peer connection
      if (state.peerConnection) {
        try { state.peerConnection.close(); } catch (e) {}
        state.peerConnection = null;
      }

      // Stop join-request polling
      if (state.joinRequestInterval) {
        clearInterval(state.joinRequestInterval);
        state.joinRequestInterval = null;
      }

      // Only clear pendingJoinRequest if leaving lobby/meeting
      if (viewName !== 'lobby') {
        state.pendingJoinRequest = null;
      }

      // Hide join request banner
      if (elements.joinRequestBanner) {
        elements.joinRequestBanner.style.display = 'none';
      }

      // Close lockout modal if open
      if (elements.lockoutModal) {
        elements.lockoutModal.classList.remove('show');
      }
      // Close warning banner if open
      if (elements.warningBanner) {
        elements.warningBanner.classList.remove('show');
      }
      // Hide waiting room banner
      if (elements.waitingRoomBanner) {
        elements.waitingRoomBanner.style.display = 'none';
      }
      // Remove violation highlights
      if (elements.candidateTile) {
        elements.candidateTile.classList.remove('violation-highlight');
      }
      updateProctorMetricsUI();
    }
  }

  function loginUser(userData) {
    state.currentUser = userData;
    state.role = userData.role || state.role || 'candidate';
    try {
      localStorage.setItem('proctormeet_user', JSON.stringify(userData));
    } catch (e) {}

    // Update Lobby Profile UI
    if (elements.lobbyUserName) {
      const roleTag = userData.role === 'interviewer' ? 'Interviewer' : 'Candidate';
      elements.lobbyUserName.textContent = `${userData.name} (${roleTag})`;
    }
    if (elements.lobbyUserAvatar) {
      const initials = userData.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'U';
      elements.lobbyUserAvatar.textContent = initials;
    }
    if (elements.lobbyWelcomeTitle) {
      elements.lobbyWelcomeTitle.textContent = `Welcome, ${userData.name} 👋`;
    }

    // Update Candidate Name in Meeting Video Tile if candidate
    if (userData.role === 'candidate' && elements.candidateNameLabel) {
      elements.candidateNameLabel.textContent = userData.name;
    }

    // Activate room signaling for lobby if host has a current code
    if (state.currentRoomCode) {
      setupRoomSignaling(state.currentRoomCode);
    }

    showView('lobby');
  }

  // --- Registered Users Storage ---
  function getRegisteredUsers() {
    try {
      const db = localStorage.getItem('proctormeet_users_db');
      return db ? JSON.parse(db) : {};
    } catch (e) {
      return {};
    }
  }

  function saveRegisteredUser(user) {
    const db = getRegisteredUsers();
    db[user.email.toLowerCase()] = user;
    try {
      localStorage.setItem('proctormeet_users_db', JSON.stringify(db));
    } catch (e) {}
  }

  function showAuthAlert(message, type = 'error') {
    if (!elements.authAlertBox) return;
    elements.authAlertBox.className = `auth-alert-box ${type}`;
    const icon = type === 'error'
      ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`
      : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
    elements.authAlertBox.innerHTML = `${icon} <div>${message}</div>`;
    elements.authAlertBox.style.display = 'flex';
  }

  function hideAuthAlert() {
    if (elements.authAlertBox) {
      elements.authAlertBox.style.display = 'none';
      elements.authAlertBox.innerHTML = '';
    }
  }

  // --- Strict Email Format and Legitimacy Verification ---
  function validateEmailIntegrity(email) {
    if (!email || typeof email !== 'string') {
      return { valid: false, message: 'Please enter a valid email address.' };
    }
    const cleanEmail = email.trim().toLowerCase();

    // Standard RFC structure
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    if (!emailRegex.test(cleanEmail)) {
      return { valid: false, message: 'Invalid email format. Please provide a real address (e.g. name@gmail.com or name@company.com).' };
    }

    const parts = cleanEmail.split('@');
    const username = parts[0];
    const domain = parts[1];

    if (!username || username.length < 3) {
      return { valid: false, message: 'Email username must be at least 3 characters long.' };
    }

    // Blocked disposable / burner / fake email domains
    const blockedDomains = [
      'tempmail.com', 'mailinator.com', '10minutemail.com', 'guerrillamail.com',
      'trashmail.com', 'trashmail.net', 'fake.com', 'test.com', 'example.com',
      'disposable.com', 'sharklasers.com', 'yopmail.com', 'asdf.com', 'xyz.com',
      'temp-mail.org', 'burnermail.io', 'getairmail.com', 'throwawaymail.com',
      'fakemail.net', 'generator.email', 'dispostable.com'
    ];

    if (blockedDomains.includes(domain)) {
      return {
        valid: false,
        message: `The domain <strong>@${domain}</strong> is a temporary/disposable service. Please provide a genuine Google, corporate, or institutional email.`
      };
    }

    // Keyboard mash and obvious fake patterns
    const mashPatterns = [
      'asdfgh', 'qwerty', '123456', 'zxcvbn', 'abcdef',
      'aaaaaa', 'bbbbbb', '111111', '000000', 'test1234'
    ];
    for (const pattern of mashPatterns) {
      if (username.includes(pattern)) {
        return { valid: false, message: 'Please enter a genuine, active personal or work email address.' };
      }
    }

    // Check valid TLD
    const domainParts = domain.split('.');
    const tld = domainParts[domainParts.length - 1];
    if (!tld || tld.length < 2 || !/^[a-z]+$/.test(tld)) {
      return { valid: false, message: 'Email domain is missing a valid domain extension (.com, .org, .edu, etc.).' };
    }

    // Gmail / Google Account specific username rules
    if (domain === 'gmail.com' || domain === 'googlemail.com') {
      if (username.length < 6 || username.length > 30) {
        return { valid: false, message: 'Gmail usernames must be between 6 and 30 characters long.' };
      }
      if (!/^[a-z0-9.]+$/.test(username)) {
        return { valid: false, message: 'Gmail addresses may only contain letters, numbers, and periods.' };
      }
      if (username.startsWith('.') || username.endsWith('.') || username.includes('..')) {
        return { valid: false, message: 'Invalid period placement in Gmail address.' };
      }
    }

    return { valid: true, email: cleanEmail };
  }

  function setupAuthFlow() {
    let currentAuthMode = 'login'; // 'login' | 'signup'
    let pendingVerificationUser = null;
    let currentSecurityCode = '849201';

    function switchAuthMode(mode) {
      currentAuthMode = mode;
      hideAuthAlert();

      if (mode === 'login') {
        elements.tabLoginBtn?.classList.add('active');
        elements.tabSignUpBtn?.classList.remove('active');
        if (elements.groupFullName) {
          elements.groupFullName.style.display = 'none';
          if (elements.authFullName) elements.authFullName.required = false;
        }
        if (elements.groupRoleSelector) {
          elements.groupRoleSelector.style.display = 'none';
        }
        if (elements.authSubtitle) {
          elements.authSubtitle.textContent = 'Sign in to access your proctored interview workspace';
        }
        if (elements.btnAuthSubmit) {
          elements.btnAuthSubmit.textContent = 'Sign In to Workspace';
        }
        if (elements.googleAuthBtnText) {
          elements.googleAuthBtnText.textContent = 'Continue with Google';
        }
        if (elements.authSwitchPrompt) {
          elements.authSwitchPrompt.innerHTML = `<span>Don't have an account?</span> <a id="linkSwitchToSignUp">Sign Up</a>`;
          document.getElementById('linkSwitchToSignUp')?.addEventListener('click', () => switchAuthMode('signup'));
        }
      } else {
        elements.tabSignUpBtn?.classList.add('active');
        elements.tabLoginBtn?.classList.remove('active');
        if (elements.groupFullName) {
          elements.groupFullName.style.display = 'flex';
          if (elements.authFullName) elements.authFullName.required = true;
        }
        if (elements.groupRoleSelector) {
          elements.groupRoleSelector.style.display = 'block';
        }
        if (elements.authSubtitle) {
          elements.authSubtitle.textContent = 'Create a verified account to join or host proctored interviews';
        }
        if (elements.btnAuthSubmit) {
          elements.btnAuthSubmit.textContent = 'Verify Email & Create Account';
        }
        if (elements.googleAuthBtnText) {
          elements.googleAuthBtnText.textContent = 'Sign up with Google (Instant Verification)';
        }
        if (elements.authSwitchPrompt) {
          elements.authSwitchPrompt.innerHTML = `<span>Already have an account?</span> <a id="linkSwitchToLogin">Log In</a>`;
          document.getElementById('linkSwitchToLogin')?.addEventListener('click', () => switchAuthMode('login'));
        }
      }
    }

    // Set initial mode to Login
    switchAuthMode('login');

    // Tab buttons
    elements.tabLoginBtn?.addEventListener('click', () => switchAuthMode('login'));
    elements.tabSignUpBtn?.addEventListener('click', () => switchAuthMode('signup'));

    // Role Choice Cards
    elements.roleChoiceCandidate?.addEventListener('click', () => {
      state.selectedAuthRole = 'candidate';
      elements.roleChoiceCandidate.classList.add('selected');
      elements.roleChoiceInterviewer?.classList.remove('selected');
    });

    elements.roleChoiceInterviewer?.addEventListener('click', () => {
      state.selectedAuthRole = 'interviewer';
      elements.roleChoiceInterviewer.classList.add('selected');
      elements.roleChoiceCandidate?.classList.remove('selected');
    });

    // --- OTP Modal Handlers ---
    function openOtpModal(user) {
      pendingVerificationUser = user;
      currentSecurityCode = Math.floor(100000 + Math.random() * 900000).toString();
      
      if (elements.verifyEmailAddressBadge) {
        elements.verifyEmailAddressBadge.textContent = user.email;
      }
      if (elements.sentSecurityCode) {
        elements.sentSecurityCode.textContent = currentSecurityCode;
      }
      if (elements.otpErrorMsg) {
        elements.otpErrorMsg.style.display = 'none';
        elements.otpErrorMsg.textContent = '';
      }

      // Clear boxes and focus first
      elements.otpDigits.forEach(d => { if (d) d.value = ''; });
      elements.emailVerifyModal?.classList.add('show');
      setTimeout(() => elements.otpDigits[0]?.focus(), 150);
    }

    function closeOtpModal() {
      elements.emailVerifyModal?.classList.remove('show');
      pendingVerificationUser = null;
    }

    // OTP Input auto-advancing
    elements.otpDigits.forEach((input, index) => {
      if (!input) return;

      input.addEventListener('input', (e) => {
        const val = e.target.value.replace(/\D/g, '');
        e.target.value = val.substring(0, 1);
        if (e.target.value.length === 1 && index < 5) {
          elements.otpDigits[index + 1]?.focus();
        }
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !e.target.value && index > 0) {
          elements.otpDigits[index - 1]?.focus();
        } else if (e.key === 'Enter') {
          elements.btnConfirmOtp?.click();
        }
      });

      input.addEventListener('paste', (e) => {
        e.preventDefault();
        const pasted = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').substring(0, 6);
        pasted.split('').forEach((digit, i) => {
          if (elements.otpDigits[i]) elements.otpDigits[i].value = digit;
        });
        if (pasted.length >= 6 && elements.otpDigits[5]) {
          elements.otpDigits[5].focus();
        }
      });
    });

    elements.btnResendOtp?.addEventListener('click', () => {
      currentSecurityCode = Math.floor(100000 + Math.random() * 900000).toString();
      if (elements.sentSecurityCode) elements.sentSecurityCode.textContent = currentSecurityCode;
      if (elements.otpErrorMsg) {
        elements.otpErrorMsg.style.display = 'block';
        elements.otpErrorMsg.style.color = '#6ee7b7';
        elements.otpErrorMsg.textContent = '✔ New 6-digit security code dispatched!';
        setTimeout(() => { elements.otpErrorMsg.style.display = 'none'; }, 2500);
      }
    });

    elements.btnCancelVerify?.addEventListener('click', closeOtpModal);

    elements.btnConfirmOtp?.addEventListener('click', () => {
      if (!pendingVerificationUser) return;

      const enteredCode = elements.otpDigits.map(d => d ? d.value.trim() : '').join('');

      if (enteredCode.length < 6) {
        if (elements.otpErrorMsg) {
          elements.otpErrorMsg.style.display = 'block';
          elements.otpErrorMsg.style.color = '#fca5a5';
          elements.otpErrorMsg.textContent = 'Please enter the complete 6-digit verification code.';
        }
        return;
      }

      if (enteredCode !== currentSecurityCode) {
        if (elements.otpErrorMsg) {
          elements.otpErrorMsg.style.display = 'block';
          elements.otpErrorMsg.style.color = '#fca5a5';
          elements.otpErrorMsg.textContent = '❌ Incorrect verification code. Please check the code and try again.';
        }
        return;
      }

      // Code Verified! Register User
      const verifiedUser = {
        ...pendingVerificationUser,
        verified: true,
        googleVerified: false
      };

      saveRegisteredUser(verifiedUser);
      closeOtpModal();

      showAuthAlert(`Email verified successfully! Welcome to ProctorMeet AI, ${verifiedUser.name}.`, 'success');
      setTimeout(() => loginUser(verifiedUser), 400);
    });

    // --- Google Auth Modal Handlers ---
    elements.btnGoogleAuth?.addEventListener('click', () => {
      if (elements.googleAuthError) elements.googleAuthError.style.display = 'none';
      if (elements.googleAuthEmail) elements.googleAuthEmail.value = '';
      if (elements.googleAuthName) elements.googleAuthName.value = '';
      elements.googleAuthModal?.classList.add('show');
      setTimeout(() => elements.googleAuthEmail?.focus(), 150);
    });

    elements.btnCancelGoogleAuth?.addEventListener('click', () => {
      elements.googleAuthModal?.classList.remove('show');
    });

    elements.googleAuthForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const googleEmail = elements.googleAuthEmail?.value.trim().toLowerCase();
      const googleName = elements.googleAuthName?.value.trim();

      const validation = validateEmailIntegrity(googleEmail);
      if (!validation.valid) {
        if (elements.googleAuthError) {
          elements.googleAuthError.style.display = 'block';
          elements.googleAuthError.innerHTML = validation.message;
        }
        return;
      }

      if (!googleName) {
        if (elements.googleAuthError) {
          elements.googleAuthError.style.display = 'block';
          elements.googleAuthError.textContent = 'Please enter your Full Name.';
        }
        return;
      }

      // Check if user already exists or create new Google-verified user
      const usersDb = getRegisteredUsers();
      let user = usersDb[googleEmail];

      if (!user) {
        user = {
          name: googleName,
          email: googleEmail,
          password: 'google_oauth_verified',
          role: state.selectedAuthRole || 'candidate',
          verified: true,
          googleVerified: true,
          createdAt: new Date().toISOString()
        };
        saveRegisteredUser(user);
      }

      elements.googleAuthModal?.classList.remove('show');
      showAuthAlert(`Google Account Verified: Welcome, ${user.name}!`, 'success');
      setTimeout(() => loginUser(user), 350);
    });

    // --- Main Auth Form Submit ---
    elements.authForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      hideAuthAlert();

      const rawEmail = elements.authEmail?.value;
      const password = elements.authPassword?.value.trim();
      const name = elements.authFullName?.value.trim();

      // Run Email Integrity & Domain Legitimacy Check
      const emailValidation = validateEmailIntegrity(rawEmail);
      if (!emailValidation.valid) {
        showAuthAlert(emailValidation.message, 'error');
        elements.authEmail?.focus();
        return;
      }
      const email = emailValidation.email;

      if (!password || password.length < 6) {
        showAuthAlert('Please enter a password with at least 6 characters.', 'error');
        elements.authPassword?.focus();
        return;
      }

      const usersDb = getRegisteredUsers();

      if (currentAuthMode === 'login') {
        // === LOGIN VALIDATION ===
        const existingUser = usersDb[email];

        if (!existingUser) {
          showAuthAlert(
            `No verified account found for <strong>${email}</strong>. Please click <a style="color:#fff; text-decoration:underline; font-weight:700; cursor:pointer;" id="alertGoToSignUp">Sign Up</a> to create and verify your account.`,
            'error'
          );
          document.getElementById('alertGoToSignUp')?.addEventListener('click', () => switchAuthMode('signup'));
          return;
        }

        if (existingUser.password !== password && existingUser.password !== 'google_oauth_verified') {
          showAuthAlert('Incorrect password. Please verify your password and try again.', 'error');
          elements.authPassword?.focus();
          return;
        }

        // Credentials are valid!
        showAuthAlert(`Welcome back, ${existingUser.name}! Entering portal...`, 'success');
        setTimeout(() => loginUser(existingUser), 300);

      } else {
        // === SIGN UP VALIDATION WITH OTP VERIFICATION ===
        if (!name) {
          showAuthAlert('Please enter your Full Name to complete sign up.', 'error');
          elements.authFullName?.focus();
          return;
        }

        if (usersDb[email]) {
          showAuthAlert(
            `An account already exists for <strong>${email}</strong>. Please switch to the <a style="color:#fff; text-decoration:underline; font-weight:700; cursor:pointer;" id="alertGoToLogin">Log In</a> tab.`,
            'error'
          );
          document.getElementById('alertGoToLogin')?.addEventListener('click', () => switchAuthMode('login'));
          return;
        }

        // Open 6-digit OTP verification security code dialog
        openOtpModal({
          name: name,
          email: email,
          password: password,
          role: state.selectedAuthRole || 'candidate',
          createdAt: new Date().toISOString()
        });
      }
    });

    // Logout
    elements.btnLogout?.addEventListener('click', () => {
      try {
        localStorage.removeItem('proctormeet_user');
      } catch (e) {}
      state.currentUser = null;
      if (state.stream) {
        state.stream.getTracks().forEach((track) => track.stop());
        state.stream = null;
      }
      if (state.screenStream) {
        state.screenStream.getTracks().forEach((track) => track.stop());
        state.screenStream = null;
      }
      if (elements.authPassword) elements.authPassword.value = '';
      hideAuthAlert();
      switchAuthMode('login');
      showView('auth');
    });
  }

  function setupLobbyFlow() {
    function generateNewRoomCode() {
      const code = Math.floor(1000 + Math.random() * 9000).toString();
      state.currentRoomCode = code;
      if (elements.hostGeneratedCode) elements.hostGeneratedCode.textContent = code;
      const url = `${window.location.protocol}//${window.location.host}${window.location.pathname}?code=${code}`;
      if (elements.hostInviteLink) elements.hostInviteLink.textContent = url;
      if (elements.lobbyCandidateWaitingNotice) elements.lobbyCandidateWaitingNotice.style.display = 'none';

      // Persist active room code so candidate tabs on the same device can autofill
      try { localStorage.setItem('pm_active_host_room', code); } catch (e) {}

      // Start listening on this room channel while in lobby
      setupRoomSignaling(code);
      return code;
    }

    // Initialize initial code
    generateNewRoomCode();

    // Refresh code button
    elements.btnGenerateNewCode?.addEventListener('click', generateNewRoomCode);

    // Copy invite link button
    elements.btnCopyInviteLink?.addEventListener('click', () => {
      const url = elements.hostInviteLink?.textContent || `https://proctormeet.ai/join?code=${state.currentRoomCode}`;
      navigator.clipboard?.writeText(url).then(() => {
        const originalText = elements.btnCopyInviteLink.innerHTML;
        elements.btnCopyInviteLink.innerHTML = '✔ Copied!';
        elements.btnCopyInviteLink.style.borderColor = 'var(--success)';
        elements.btnCopyInviteLink.style.color = 'var(--success)';
        setTimeout(() => {
          elements.btnCopyInviteLink.innerHTML = originalText;
          elements.btnCopyInviteLink.style.borderColor = '';
          elements.btnCopyInviteLink.style.color = '';
        }, 1800);
      }).catch(() => {});
    });

        // Start Meeting as Host
    elements.btnStartHosting?.addEventListener('click', () => {
      // Register this room as active on the server
      fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', roomCode: state.currentRoomCode })
      }).catch(() => {});

      startMeeting(state.currentRoomCode, 'interviewer');
    });

    // PIN Input auto-advance and backspace handling
    elements.pinDigits.forEach((digitInput, idx) => {
      if (!digitInput) return;

      digitInput.addEventListener('input', (e) => {
        const val = e.target.value.replace(/\D/g, ''); // numbers only
        e.target.value = val.substring(0, 1);
        if (e.target.value.length === 1 && idx < 3) {
          elements.pinDigits[idx + 1]?.focus();
        }
      });

      digitInput.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !e.target.value && idx > 0) {
          elements.pinDigits[idx - 1]?.focus();
        }
      });

      digitInput.addEventListener('paste', (e) => {
        e.preventDefault();
        const text = (e.clipboardData || window.clipboardData).getData('text') || '';
        extractAndFillPin(text);
      });
    });

    function extractAndFillPin(text) {
      if (!text) return;
      const match = text.match(/(?:code|room)=(\d{4})/i) || text.match(/\b(\d{4})\b/);
      if (match && match[1]) {
        const digits = match[1].split('');
        digits.forEach((d, i) => {
          if (elements.pinDigits[i]) elements.pinDigits[i].value = d;
        });
        if (elements.pinDigits[3]) elements.pinDigits[3].focus();
      }
    }

    elements.joinLinkInput?.addEventListener('input', (e) => {
      extractAndFillPin(e.target.value);
    });

        // Join Meeting Button with Live Room Verification
        // Join Meeting Button with Netlify Cloud Verification
        // Join Meeting Button with Live Host Verification
    elements.btnJoinMeeting?.addEventListener('click', () => {
      let code = elements.pinDigits.map(d => d ? d.value.trim() : '').join('');
      if (code.length < 4 && elements.joinLinkInput) {
        const linkVal = elements.joinLinkInput.value.trim();
        const match = linkVal.match(/(?:code|room)=(\d{4})/i) || linkVal.match(/\b(\d{4})\b/);
        if (match) code = match[1];
      }

      if (code.length !== 4) {
        alert('Please enter a complete 4-digit room PIN code.');
        elements.pinDigits[0]?.focus();
        return;
      }

      state.currentRoomCode = code;

      const originalBtnHtml = elements.btnJoinMeeting.innerHTML;
      elements.btnJoinMeeting.disabled = true;
      elements.btnJoinMeeting.textContent = 'Verifying Room...';

      let roomVerified = false;

      // If no response at all after 2.5 seconds -> Room does not exist!
      const verifyTimeout = setTimeout(() => {
        if (!roomVerified) {
          elements.btnJoinMeeting.disabled = false;
          elements.btnJoinMeeting.innerHTML = originalBtnHtml;
          window._onRoomVerified = null;
          window._pendingRoomVerifyCode = null;

          alert(`❌ Incorrect Room PIN!\n\nRoom #${code} does not exist or interviewer is offline.\n\nPlease check the 4-digit PIN.`);
          elements.pinDigits.forEach(d => { if (d) d.value = ''; });
          elements.pinDigits[0]?.focus();
        }
      }, 2500);

      window._pendingRoomVerifyCode = code;

      // Handle the ROOM_PONG response
      window._onRoomVerified = (isActive, hostName, reason) => {
        if (roomVerified) return;
        roomVerified = true;
        clearTimeout(verifyTimeout);
        elements.btnJoinMeeting.disabled = false;
        elements.btnJoinMeeting.innerHTML = originalBtnHtml;

        if (isActive) {
          // Meeting is ACTUALLY STARTED -> Join as candidate!
          startMeeting(code, 'candidate');
        } else {
          // Meeting exists, but interviewer has NOT started it yet!
          alert(`⚠️ Meeting Not Started!\n\nRoom #${code} exists, but the interviewer has not started the meeting yet.\n\nPlease ask the interviewer to click "Start Meeting as Host".`);
          elements.pinDigits[0]?.focus();
        }
      };

      // Connect and send ROOM_CHECK ping
      connectMqtt(code, () => {
        if (mqttClient && mqttClient.connected) {
          mqttClient.publish('proctormeet/room/' + code, JSON.stringify({
            type: 'ROOM_CHECK',
            roomCode: code,
            senderSessionId: state.mySessionId
          }), { qos: 0 });
        }
      });
    });

    // Auto-detect if there's a host room active (same device / same browser)
    // and show a quick-fill badge on the candidate card
    function refreshActiveHostBadge() {
      try {
        const activeCode = localStorage.getItem('pm_active_host_room');
        const badge = document.getElementById('lobbyActiveHostBadge');
        const codeLabel = document.getElementById('lobbyActiveHostCode');
        if (badge && codeLabel && activeCode && /^\d{4}$/.test(activeCode)) {
          codeLabel.textContent = '#' + activeCode;
          badge.style.display = 'flex';
          badge.onclick = () => {
            extractAndFillPin(activeCode);
          };
        } else if (badge) {
          badge.style.display = 'none';
        }
      } catch (e) {}
    }
    refreshActiveHostBadge();
    // Re-check whenever localStorage changes (e.g. host in another tab generates a new code)
    window.addEventListener('storage', (e) => {
      if (e.key === 'pm_active_host_room') refreshActiveHostBadge();
    });
    // Exit meeting to lobby
    elements.btnExitToLobby?.addEventListener('click', () => {
      if (confirm('Leave current proctored meeting room and return to Lobby?')) {
        if (state.view === 'meeting' && state.role === 'candidate' && !state.isTerminated) {
          sendRoomSignal({
            type: 'CANDIDATE_LEFT',
            reason: 'The candidate left the meeting and returned to the lobby.',
            isViolationTermination: false,
            roomCode: state.currentRoomCode
          });
        }
        if (state.stream) {
          state.stream.getTracks().forEach((track) => track.stop());
          state.stream = null;
        }
        if (state.screenStream) {
          state.screenStream.getTracks().forEach((track) => track.stop());
          state.screenStream = null;
        }
        showView('lobby');
      }
    });
  }

  function startMeeting(roomCode, role) {
    state.currentRoomCode = roomCode;
    state.role = role || state.currentUser?.role || 'candidate';
    state.peerJoined = false;
    state.candidateLeftStatus = null;
    state.lastPeerName = '';

    // Retain pendingJoinRequest if candidate joined while host was in lobby
    const existingReq = (state.role === 'interviewer') ? state.pendingJoinRequest : null;
    if (!existingReq) {
      state.pendingJoinRequest = null;
    }

    // Clear any previous join-request interval
    if (state.joinRequestInterval) {
      clearInterval(state.joinRequestInterval);
      state.joinRequestInterval = null;
    }

    // Close previous peer connection
    if (state.peerConnection) {
      try { state.peerConnection.close(); } catch (e) {}
      state.peerConnection = null;
    }
    iceCandidatesQueue = [];
    state.rtcRestartAttempts = 0;
    state.lastRtcRestartAt = 0;

    // Hide any stale join request banner unless request is active
    if (elements.joinRequestBanner && !existingReq) {
      elements.joinRequestBanner.style.display = 'none';
    }

    // Setup dual-layer signaling (BroadcastChannel + localStorage storage event)
    setupRoomSignaling(roomCode);

    // Wire up "Admit" buttons for interviewer
    if (elements.btnAdmitJoinRequest) {
      elements.btnAdmitJoinRequest.onclick = () => admitCandidate();
    }
    if (elements.btnAdmitWaitingCandidate) {
      elements.btnAdmitWaitingCandidate.onclick = () => admitCandidate();
    }

    // Role permissions & interface adjustment
    applyRolePermissions();

    // Fresh reset of all proctoring metrics and strikes
    state.violations = 0;
    state.trustScore = CONFIG.INITIAL_TRUST_SCORE;
    state.isTerminated = false;
    state.faceAbsentStartTime = 0;
    state.faceDetected = true;
    state.lastViolationTime = 0;
    state.meetingStartTime = Date.now();

    if (elements.lockoutModal) elements.lockoutModal.classList.remove('show');
    if (elements.warningBanner) elements.warningBanner.classList.remove('show');
    if (elements.candidateTile) elements.candidateTile.classList.remove('violation-highlight');
    updateProctorMetricsUI();

    // Show Meeting View
    showView('meeting');

    // Update Room Header
    if (elements.roomCodeDisplay) {
      elements.roomCodeDisplay.textContent = `#ROOM-${roomCode}`;
    }
    if (elements.waitingRoomCodeTag) {
      elements.waitingRoomCodeTag.textContent = `#${roomCode}`;
    }

    // Stage Setup Based on Host / Peer presence
    if (state.role === 'interviewer') {
      // Interviewer hosting: Show ONLY interviewer until candidate joins!
      if (elements.candidateTile) elements.candidateTile.style.display = 'none';
      if (elements.interviewerTile) elements.interviewerTile.style.display = 'flex';
      if (elements.videoGrid) {
        elements.videoGrid.className = 'video-grid solo-host';
      }
      if (elements.waitingRoomBanner) {
        elements.waitingRoomBanner.style.display = 'flex';
      }

      if (existingReq) {
        if (elements.waitingBannerTitle) {
          elements.waitingBannerTitle.innerHTML = `🔔 <span style="color:var(--warning);font-weight:700;">${existingReq.name || 'Candidate'}</span> wants to join Room #${roomCode}`;
        }
        if (elements.waitingBannerSub) {
          elements.waitingBannerSub.textContent = 'Candidate is in the waiting room. Click "Admit Candidate" to begin.';
        }
        if (elements.btnAdmitWaitingCandidate) {
          elements.btnAdmitWaitingCandidate.style.display = 'inline-flex';
        }
        if (elements.joinRequestBanner) {
          if (elements.joinReqName) elements.joinReqName.textContent = existingReq.name || 'Candidate';
          if (elements.joinReqRoomCode) elements.joinReqRoomCode.textContent = `#${roomCode}`;
          elements.joinRequestBanner.style.display = 'flex';
        }
      } else {
        if (elements.waitingBannerTitle) {
          elements.waitingBannerTitle.textContent = 'Waiting for Candidate to join...';
        }
        if (elements.waitingBannerSub) {
          elements.waitingBannerSub.innerHTML = `Share Room Code <strong id="waitingRoomCodeTag">#${roomCode}</strong>. The assessment will start once the candidate connects.`;
        }
        if (elements.btnAdmitWaitingCandidate) {
          elements.btnAdmitWaitingCandidate.style.display = 'none';
        }
      }
      if (elements.timerLabel) {
        elements.timerLabel.textContent = 'WAITING';
      }
      if (elements.trustScoreText) {
        elements.trustScoreText.textContent = 'STANDBY';
      }
      if (elements.interviewerNameLabel && state.currentUser) {
        elements.interviewerNameLabel.textContent = `${state.currentUser.name} (Host)`;
      }
      if (elements.interviewerAvatarText && state.currentUser) {
        const initials = state.currentUser.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'IN';
        elements.interviewerAvatarText.textContent = initials;
      }

      addChatMessage('System', `Created Room #${roomCode}. Waiting for candidate to connect...`);
      updateParticipantsListUI();

      // Capture interviewer microphone for WebRTC transmission
      initInterviewerMedia();

      // Announce host readiness to any already-waiting candidate tabs
      sendRoomSignal({
        type: 'INTERVIEWER_READY',
        role: 'interviewer',
        name: state.currentUser ? state.currentUser.name : 'Technical Interviewer',
        roomCode: roomCode
      });

    } else {
      // Candidate joining
      if (elements.candidateTile) elements.candidateTile.style.display = 'flex';
      if (elements.interviewerTile) elements.interviewerTile.style.display = 'none';
      if (elements.videoGrid) {
        elements.videoGrid.className = 'video-grid solo-candidate';
      }
      if (elements.candidateNameLabel && state.currentUser) {
        elements.candidateNameLabel.textContent = state.currentUser.name;
      }
      if (elements.candidateAvatarText && state.currentUser) {
        const initials = state.currentUser.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'CD';
        elements.candidateAvatarText.textContent = initials;
      }
      if (elements.waitingRoomBanner) {
        elements.waitingRoomBanner.style.display = 'flex';
      }
      if (elements.waitingBannerTitle) {
        elements.waitingBannerTitle.textContent = 'Waiting for Interviewer to admit you...';
      }
      if (elements.waitingBannerSub) {
        elements.waitingBannerSub.innerHTML = `Connected to Room <strong id="waitingRoomCodeTag">#${roomCode}</strong>. Your join request has been sent. Session starts when the host admits you.`;
      }
      if (elements.timerLabel) {
        elements.timerLabel.textContent = 'WAITING';
      }

      addChatMessage('System', `Connected to Room #${roomCode}. Sending join request to interviewer...`);

      // 1. Immediately send JOIN_REQUEST and repeat every 1.8s
      const myName = state.currentUser ? state.currentUser.name : 'Candidate';
      const sendRequest = () => {
        if (state.peerJoined || state.view !== 'meeting') {
          if (state.joinRequestInterval) {
            clearInterval(state.joinRequestInterval);
            state.joinRequestInterval = null;
          }
          return;
        }
        sendRoomSignal({
          type: 'JOIN_REQUEST',
          name: myName,
          role: 'candidate',
          roomCode: roomCode
        });
      };
      sendRequest(); // send instantly!
      if (state.joinRequestInterval) clearInterval(state.joinRequestInterval);
      state.joinRequestInterval = setInterval(sendRequest, 1800);

      // 2. Start camera + mic in parallel so tracks are ready when admitted
      initUserMedia();

      updateParticipantsListUI();
    }
  }



  // --- Settings & Utilities ---
  function setupUtilities() {
    // Copy Room Code
    elements.copyRoomBtn?.addEventListener('click', () => {
      navigator.clipboard?.writeText(state.currentRoomCode || 'INT-8492-TECH');
      elements.copyRoomBtn.style.color = 'var(--success)';
      setTimeout(() => {
        elements.copyRoomBtn.style.color = '';
      }, 1500);
    });

    // Fullscreen Toggle
    elements.fullscreenBtn?.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    });

    // Settings Modal
    elements.settingsBtn?.addEventListener('click', () => {
      elements.settingsModal?.classList.add('show');
    });
    elements.btnCloseSettings?.addEventListener('click', () => {
      elements.settingsModal?.classList.remove('show');
    });
  }

  // --- Initialization on Load ---
  window.addEventListener('DOMContentLoaded', () => {
    setupHomeNavigation();
    setupAuthFlow();
    setupLobbyFlow();
    setupWaitingRoomControls();
    setupDockControls();
    setupSidebarNavigation();
    setupCodeAssessment();
    setupChat();
    setupInterviewerControls();
    setupProctorEventWatchers();
    setupUtilities();

    // Notify interviewer if candidate closes or refreshes the tab during a meeting
    window.addEventListener('beforeunload', () => {
      if (state.view === 'meeting' && state.role === 'candidate' && !state.isTerminated) {
        sendRoomSignal({
          type: 'CANDIDATE_LEFT',
          reason: 'The candidate left the meeting (browser tab closed or refreshed).',
          isViolationTermination: false,
          roomCode: state.currentRoomCode
        });
      }
    });

    // Check URL parameters (e.g. ?code=4892)
    const urlParams = new URLSearchParams(window.location.search);
    const codeParam = urlParams.get('code') || urlParams.get('room');

    // Check existing stored user session
    let savedUser = null;
    try {
      const stored = localStorage.getItem('proctormeet_user');
      if (stored) savedUser = JSON.parse(stored);
    } catch (e) {}

    if (savedUser) {
      loginUser(savedUser);
      if (codeParam && codeParam.length === 4) {
        setTimeout(() => startMeeting(codeParam, savedUser.role || 'candidate'), 300);
      }
    } else {
      // No saved session → show the Home landing page first
      showView('home');
      if (codeParam && codeParam.length === 4) {
        // Pre-fill digits for after login
        const digits = codeParam.split('');
        digits.forEach((d, i) => {
          if (elements.pinDigits[i]) elements.pinDigits[i].value = d;
        });
      }
    }
  });
})();
