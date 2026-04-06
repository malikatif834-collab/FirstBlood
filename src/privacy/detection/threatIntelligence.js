// Threat Intelligence — platform risk database + confidence score computation
//
// IMPORTANT: This module estimates the LIKELIHOOD that a platform performs
// facial/voice analysis. It cannot detect server-side analysis in real time.
// The confidence score is a risk estimate, NOT a detection event.

const PLATFORM_DB = {
  // ── High risk ──────────────────────────────────────────────────────────────
  'zoom.us': {
    risk: 'high',
    riskScore: 40,
    features: ['attention tracking', 'face detection (JS)', 'sentiment analysis (partner app)'],
    notes: 'Attention tracking used FaceDetector API until 2020; endpoint still active. Partner apps (Zoom IQ) perform sentiment analysis.',
  },
  'app.zoom.us': {
    risk: 'high', riskScore: 40,
    features: ['attention tracking', 'face detection'],
    notes: 'Same as zoom.us',
  },
  'teams.microsoft.com': {
    risk: 'high',
    riskScore: 38,
    features: ['face recognition (Azure Cognitive)', 'emotion API', 'speaker identification'],
    notes: 'Microsoft Azure Cognitive Services face/emotion APIs integrated in enterprise tier. Speaker recognition in Copilot recordings.',
  },
  'teams.live.com': {
    risk: 'high', riskScore: 38,
    features: ['face recognition', 'speaker identification'],
    notes: 'Same as teams.microsoft.com',
  },
  'webex.com': {
    risk: 'high',
    riskScore: 35,
    features: ['people insights', 'face recognition (enterprise)', 'gestures'],
    notes: 'Cisco Webex People Insights and gesture recognition documented in enterprise tier.',
  },

  // ── Medium risk ────────────────────────────────────────────────────────────
  'whereby.com': {
    risk: 'medium',
    riskScore: 18,
    features: ['third-party integrations'],
    notes: 'No first-party facial recognition; third-party integrations (like Miro) may add analysis.',
  },
  'discord.com': {
    risk: 'medium',
    riskScore: 15,
    features: ['avatar generation (opt-in)'],
    notes: 'Avatar generation from face photo is opt-in and static. No live recognition documented.',
  },
  'skype.com': {
    risk: 'medium',
    riskScore: 20,
    features: ['background blur (face detection)', 'speaker recognition (Teams backend)'],
    notes: 'Face detection used for background blur. Skype backend uses Azure; same infrastructure as Teams.',
  },
  'live.com': {
    risk: 'medium', riskScore: 20,
    features: ['background blur'],
    notes: 'Microsoft Live — Teams infrastructure.',
  },

  // ── Low risk ───────────────────────────────────────────────────────────────
  'meet.google.com': {
    risk: 'low',
    riskScore: 8,
    features: ['background blur (on-device)'],
    notes: 'Background segmentation runs on-device (MediaPipe). Google privacy policy prohibits selling video data.',
  },
  'facetime.apple.com': {
    risk: 'low',
    riskScore: 5,
    features: ['portrait mode (on-device)'],
    notes: 'Apple processes everything on-device. End-to-end encrypted.',
  },
  'signal.org': {
    risk: 'low',
    riskScore: 3,
    features: [],
    notes: 'End-to-end encrypted. Open source. No server-side analysis documented.',
  },
  'jitsi.org': {
    risk: 'low',
    riskScore: 5,
    features: [],
    notes: 'Open source. Self-hosted option available. No documented facial analysis.',
  },
  'meet.jit.si': {
    risk: 'low', riskScore: 5,
    features: [],
    notes: 'Hosted Jitsi — same policy.',
  },
};

const DEFAULT_UNKNOWN = { risk: 'unknown', riskScore: 12, features: [], notes: 'Platform not in threat database.' };

/**
 * Look up the current page's hostname in the threat database.
 * Also checks if we're embedded in an iframe from a known platform.
 */
export function getPlatformThreat() {
  const hostname = getEffectiveHostname();
  return lookupHostname(hostname);
}

function getEffectiveHostname() {
  let hostname = window.location.hostname;

  // Check if embedded in a cross-origin iframe (parent may be the video platform)
  try {
    if (window.parent && window.parent !== window) {
      const parentOrigin = document.referrer ? new URL(document.referrer).hostname : '';
      if (parentOrigin) hostname = parentOrigin;
    }
  } catch {
    // Cross-origin — referrer check is our best signal
    const ref = document.referrer;
    if (ref) {
      try { hostname = new URL(ref).hostname; } catch { /* ignore */ }
    }
  }

  return hostname;
}

function lookupHostname(hostname) {
  if (PLATFORM_DB[hostname]) return { hostname, ...PLATFORM_DB[hostname] };

  // Try stripping subdomains progressively
  const parts = hostname.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    const candidate = parts.slice(i).join('.');
    if (PLATFORM_DB[candidate]) return { hostname, ...PLATFORM_DB[candidate] };
  }

  return { hostname, ...DEFAULT_UNKNOWN };
}

// ─── Confidence Score Computation ────────────────────────────────────────────
//
// Weighted composite from five signals (0–100%):
//
//  1. Platform DB match        40%  (platformRiskScore / 40 * 40)
//  2. Upstream BW anomaly      25%  (% above baseline, clamped)
//  3. Client-side API detected 20%  (boolean from clientSideMonitor)
//  4. Open data channels       10%  (count of unexpected data channels)
//  5. Time on call              5%  (longer = more likely passive capture)

export function computeConfidenceScore({
  platformRiskScore = 12,
  bwAnomalyPercent  = 0,    // % above baseline, e.g. 50 = 50% above
  clientSideDetected = false,
  openDataChannels  = 0,
  callDurationSecs  = 0,
} = {}) {
  const w1 = Math.min(40, (platformRiskScore / 40) * 40);
  const w2 = Math.min(25, (bwAnomalyPercent / 200) * 25);
  const w3 = clientSideDetected ? 20 : 0;
  const w4 = Math.min(10, openDataChannels * 3);
  const w5 = Math.min(5,  (callDurationSecs / 1800) * 5);   // 30 min = max

  return Math.round(w1 + w2 + w3 + w4 + w5);
}

export function getRiskLabel(score) {
  if (score >= 70) return 'ACTIVE ANALYSIS';
  if (score >= 50) return 'LIKELY MONITORED';
  if (score >= 30) return 'ELEVATED';
  return 'LOW RISK';
}

export function getRiskColor(score) {
  if (score >= 70) return '#FF3B30';  // red
  if (score >= 50) return '#FF9500';  // orange
  if (score >= 30) return '#FFCC00';  // yellow
  return '#00E5FF';                   // cyan (JARVIS blue)
}
