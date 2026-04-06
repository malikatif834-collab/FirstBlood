// Privacy Engine — main coordinator / state machine
// Initializes all privacy modules and runs the per-frame processing pipeline.

import { initFaceLandmarker, detectFace } from './face/faceLandmarker.js';
import { applyFaceObfuscation, setObfuscationMode, setJitterEnabled,
         OBFUSCATION_MODES } from './face/faceObfuscator.js';
import { initVoiceProcessor, setPitchSemitones, setFormantRatio,
         setDisruptorEnabled, getVoiceLatencyMs, resumeAudioContext } from './voice/voiceProcessor.js';
import { initStreamManager, tickStreamFrame, getProtectedStream,
         isVirtualTrackMode } from './stream/streamManager.js';
import { getPlatformThreat, computeConfidenceScore,
         getRiskLabel, getRiskColor } from './detection/threatIntelligence.js';
import { startClientSideMonitor, isClientSideDetected } from './detection/clientSideMonitor.js';
import { startNetworkMonitor, getNetworkStats } from './detection/networkMonitor.js';

// ─── State ────────────────────────────────────────────────────────────────────

const state = {
  initialized: false,
  faceReady:   false,
  voiceReady:  false,

  // Detection
  platformThreat:    null,
  confidenceScore:   0,
  riskLabel:         'LOW RISK',
  riskColor:         '#00E5FF',
  callStartTime:     null,

  // Face
  lastFaceData:      null,
  obfuscationMode:   OBFUSCATION_MODES.BLUR,

  // Voice
  pitchSemitones:    3,
  formantRatio:      0.88,
  disruptorEnabled:  true,
  voiceLatencyMs:    0,

  // Stream
  protectedStream:   null,
  virtualTrackMode:  false,

  // Network stats (updated every 2s)
  networkStats: {
    upstreamKbps: 0, baselineKbps: 0,
    anomalyPercent: 0, openDataChannels: 0, isAnomaly: false,
  },
};

let scoreUpdateTimer = null;
let onStateChange = null;

// ─── Init ─────────────────────────────────────────────────────────────────────

export async function initPrivacyEngine(canvas, options = {}) {
  onStateChange = options.onStateChange ?? null;

  // 1. Platform threat check (synchronous)
  state.platformThreat = getPlatformThreat();
  state.callStartTime  = Date.now();
  updateScore();

  // 2. Client-side monitor
  startClientSideMonitor((source) => {
    console.warn('[PrivacyShield] Client-side face API detected:', source);
    updateScore();
    notify();
  });

  // 3. Network monitor
  startNetworkMonitor((netStats) => {
    state.networkStats = netStats;
    updateScore();
    notify();
  });

  // 4. Face landmarker (async, CDN load)
  initFaceLandmarker()
    .then(() => { state.faceReady = true; notify(); })
    .catch(e => console.warn('[PrivacyShield] Face landmarker failed:', e));

  // 5. Voice processor (async, needs user gesture — call resumeVoice() after click)
  if (options.enableVoice !== false) {
    initVoiceProcessor()
      .then((audioStream) => {
        state.voiceReady = true;
        state.protectedStream = initStreamManager(canvas, audioStream, options.fps ?? 30);
        state.virtualTrackMode = isVirtualTrackMode();
        notify();
      })
      .catch(e => console.warn('[PrivacyShield] Voice processor failed:', e));
  }

  // Score refresh every 2s
  scoreUpdateTimer = setInterval(() => { updateScore(); notify(); }, 2000);

  state.initialized = true;
  notify();
}

// ─── Per-frame update ─────────────────────────────────────────────────────────

/**
 * Call once per animation frame.
 * Runs face detection + obfuscation on the canvas.
 */
export function privacyEngineFrame(ctx, videoElement, displayW, displayH, timestamp) {
  if (!state.initialized) return;

  // Face detection
  if (state.faceReady) {
    state.lastFaceData = detectFace(videoElement, timestamp);
    applyFaceObfuscation(ctx, videoElement, state.lastFaceData, displayW, displayH);
  }

  // Tick the virtual track writer
  tickStreamFrame();
}

// ─── Control API ──────────────────────────────────────────────────────────────

export function setFaceMode(mode) {
  state.obfuscationMode = mode;
  setObfuscationMode(mode);
  notify();
}

export function setVoicePitch(semitones) {
  state.pitchSemitones = semitones;
  setPitchSemitones(semitones);
  notify();
}

export function setVoiceFormant(ratio) {
  state.formantRatio = ratio;
  setFormantRatio(ratio);
  notify();
}

export function setVoiceDisruptor(enabled) {
  state.disruptorEnabled = enabled;
  setDisruptorEnabled(enabled);
  notify();
}

export function setMannerismJitter(enabled) {
  setJitterEnabled(enabled);
}

export function resumeVoice() {
  return resumeAudioContext();
}

export function getProtectedMediaStream() {
  return getProtectedStream();
}

export function getEngineState() {
  return {
    ...state,
    voiceLatencyMs: getVoiceLatencyMs(),
  };
}

export { OBFUSCATION_MODES };

// ─── Internal helpers ─────────────────────────────────────────────────────────

function updateScore() {
  const callDurationSecs = state.callStartTime
    ? (Date.now() - state.callStartTime) / 1000
    : 0;

  state.confidenceScore = computeConfidenceScore({
    platformRiskScore:   state.platformThreat?.riskScore ?? 12,
    bwAnomalyPercent:    state.networkStats.anomalyPercent,
    clientSideDetected:  isClientSideDetected(),
    openDataChannels:    state.networkStats.openDataChannels,
    callDurationSecs,
  });

  state.riskLabel = getRiskLabel(state.confidenceScore);
  state.riskColor = getRiskColor(state.confidenceScore);
}

function notify() {
  if (onStateChange) onStateChange({ ...state });
}
