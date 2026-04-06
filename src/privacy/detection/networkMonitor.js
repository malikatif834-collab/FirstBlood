// Network Monitor — RTCStats-based bandwidth anomaly detection
// Monitors WebRTC peer connections for unusual upstream data patterns
// that may indicate supplemental frame capture beyond normal video call usage.

const POLL_INTERVAL_MS = 2000;
const BASELINE_WINDOW  = 10;     // number of samples to establish baseline
const ANOMALY_THRESHOLD = 1.5;   // flag if bitrate > 1.5x baseline

let pollTimer = null;
let connections = new Set();       // watched RTCPeerConnections
let stats = {
  upstreamKbps:     0,
  baselineKbps:     0,
  anomalyPercent:   0,
  openDataChannels: 0,
  isAnomaly:        false,
};
let bitrateHistory = [];
let onUpdateCallback = null;

// ─── Public API ───────────────────────────────────────────────────────────────

export function startNetworkMonitor(onUpdate) {
  onUpdateCallback = onUpdate;
  patchRTCPeerConnection();
  startPolling();
}

export function stopNetworkMonitor() {
  stopPolling();
}

export function getNetworkStats() {
  return { ...stats };
}

// ─── RTCPeerConnection patching ───────────────────────────────────────────────
// Intercept new RTCPeerConnection instances to watch their stats.

function patchRTCPeerConnection() {
  const OriginalRTC = window.RTCPeerConnection;
  if (!OriginalRTC) return;

  window.RTCPeerConnection = function (...args) {
    const pc = new OriginalRTC(...args);
    connections.add(pc);
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'closed') connections.delete(pc);
    });
    return pc;
  };

  // Copy static members
  Object.assign(window.RTCPeerConnection, OriginalRTC);
  window.RTCPeerConnection.prototype = OriginalRTC.prototype;
}

// ─── Polling ──────────────────────────────────────────────────────────────────

function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(pollStats, POLL_INTERVAL_MS);
}

function stopPolling() {
  clearInterval(pollTimer);
  pollTimer = null;
}

let prevBytesSent = new Map();
let prevTimestamp  = new Map();

async function pollStats() {
  let totalKbps = 0;
  let dataChannelCount = 0;

  for (const pc of connections) {
    try {
      const report = await pc.getStats();

      // Count data channels
      for (const [, entry] of report) {
        if (entry.type === 'data-channel') dataChannelCount++;
      }

      // Compute upstream video bitrate
      for (const [, entry] of report) {
        if (entry.type === 'outbound-rtp' && entry.kind === 'video') {
          const id = entry.id;
          const prev = prevBytesSent.get(id) ?? entry.bytesSent;
          const prevTs = prevTimestamp.get(id) ?? entry.timestamp;
          const dt = (entry.timestamp - prevTs) / 1000;  // seconds
          if (dt > 0) {
            const bps = ((entry.bytesSent - prev) * 8) / dt;
            totalKbps += bps / 1000;
          }
          prevBytesSent.set(id, entry.bytesSent);
          prevTimestamp.set(id, entry.timestamp);
        }
      }
    } catch {
      // PC may be in bad state — remove it
      connections.delete(pc);
    }
  }

  bitrateHistory.push(totalKbps);
  if (bitrateHistory.length > BASELINE_WINDOW * 3) {
    bitrateHistory = bitrateHistory.slice(-BASELINE_WINDOW * 3);
  }

  // Baseline = median of oldest BASELINE_WINDOW samples
  const baselineSamples = bitrateHistory.slice(0, BASELINE_WINDOW);
  const sorted = [...baselineSamples].sort((a, b) => a - b);
  const baseline = sorted[Math.floor(sorted.length / 2)] || totalKbps;

  const anomalyPercent = baseline > 0
    ? Math.round(((totalKbps - baseline) / baseline) * 100)
    : 0;

  stats = {
    upstreamKbps:     Math.round(totalKbps),
    baselineKbps:     Math.round(baseline),
    anomalyPercent:   Math.max(0, anomalyPercent),
    openDataChannels: dataChannelCount,
    isAnomaly:        totalKbps > baseline * ANOMALY_THRESHOLD && bitrateHistory.length > BASELINE_WINDOW,
  };

  if (onUpdateCallback) onUpdateCallback(stats);
}
