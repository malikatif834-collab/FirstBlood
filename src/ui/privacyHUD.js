// JARVIS-Style Privacy HUD
// Drawn directly onto the canvas overlay each frame using Canvas 2D.
// Four corner panels + central face-ring indicator + confidence arc.

const FONT_MONO = "'Courier New', Courier, monospace";
const CYAN      = '#00E5FF';
const DIM_CYAN  = '#007BA0';
const DARK_BG   = 'rgba(0, 8, 20, 0.82)';
const PANEL_BG  = 'rgba(0, 20, 40, 0.75)';
const PANEL_BORDER = '#0A4060';

// Animated state
let scanAngle    = 0;
let pulseT       = 0;
let confidenceDisplay = 0;  // smoothly animated score

export function drawPrivacyHUD(ctx, engineState, displayW, displayH, fps) {
  if (!ctx || !engineState) return;

  pulseT += 0.04;
  scanAngle = (scanAngle + 0.018) % (Math.PI * 2);

  // Smoothly interpolate displayed confidence score
  confidenceDisplay += (engineState.confidenceScore - confidenceDisplay) * 0.05;

  const riskColor = engineState.riskColor ?? CYAN;
  const score     = Math.round(confidenceDisplay);

  // ── 1. Top-left: THREAT ANALYSIS ────────────────────────────────────────
  drawPanel(ctx, 16, 16, 300, 130, 'THREAT ANALYSIS');
  const pt = engineState.platformThreat;
  drawRow(ctx, 28, 52,  'PLATFORM',  (pt?.hostname ?? 'UNKNOWN').toUpperCase());
  drawRow(ctx, 28, 68,  'RISK LVL',  riskBadge(engineState.confidenceScore), riskColor);
  drawRow(ctx, 28, 84,  'ANALYSIS',  `${score}% ESTIMATED`, riskColor);
  drawRow(ctx, 28, 100, 'SOURCE',    detectionSource(engineState));
  drawRow(ctx, 28, 116, 'STATUS',    engineState.riskLabel, riskColor);

  // ── 2. Top-right: BIOMETRIC SHIELD ───────────────────────────────────────
  const px2 = displayW - 316;
  drawPanel(ctx, px2, 16, 300, 130, 'BIOMETRIC SHIELD');
  drawRow(ctx, px2 + 12, 52,  'FACE MODE', formatFaceMode(engineState.obfuscationMode), CYAN);
  drawRow(ctx, px2 + 12, 68,  'VOICE',     engineState.voiceReady
    ? `ACTIVE +${engineState.pitchSemitones}st` : 'INITIALIZING', CYAN);
  drawRow(ctx, px2 + 12, 84,  'JITTER',    'ENABLED');
  drawRow(ctx, px2 + 12, 100, 'STREAM',    engineState.virtualTrackMode ? 'VIRTUAL TRACK' : 'CANVAS CAPTURE');
  drawRow(ctx, px2 + 12, 116, 'SHIELD',    '●●●●●●●●●●  100%', CYAN);

  // ── 3. Bottom-left: NETWORK TELEMETRY ────────────────────────────────────
  const py3 = displayH - 148;
  const net  = engineState.networkStats;
  drawPanel(ctx, 16, py3, 300, 130, 'NETWORK TELEMETRY');
  drawRow(ctx, 28, py3 + 36, 'UPSTREAM',  `${net.upstreamKbps ?? 0} Kbps`);
  drawRow(ctx, 28, py3 + 52, 'BASELINE',  `${net.baselineKbps ?? 0} Kbps`);
  drawRow(ctx, 28, py3 + 68, 'ANOMALY',   net.isAnomaly
    ? `+${net.anomalyPercent}%  ⚠` : 'NOMINAL',
    net.isAnomaly ? '#FF9500' : CYAN);
  drawRow(ctx, 28, py3 + 84,  'DATA CH',  `${net.openDataChannels ?? 0} OPEN`);
  drawRow(ctx, 28, py3 + 100, 'INTERCEPT', 'MONITORING', DIM_CYAN);

  // ── 4. Bottom-right: SYSTEM STATUS ───────────────────────────────────────
  const px4 = displayW - 316;
  drawPanel(ctx, px4, py3, 300, 130, 'SYSTEM STATUS');
  const faceStatus = engineState.faceReady
    ? `468 PTS / ${Math.round(fps)} FPS` : 'LOADING...';
  drawRow(ctx, px4 + 12, py3 + 36, 'FACE LOCK',   faceStatus, engineState.faceReady ? CYAN : '#888');
  drawRow(ctx, px4 + 12, py3 + 52, 'VOICE PROC',
    engineState.voiceReady ? `${engineState.voiceLatencyMs ?? '?'}ms LATENCY` : 'OFFLINE', CYAN);
  drawRow(ctx, px4 + 12, py3 + 68, 'ENGINE',
    engineState.initialized ? 'ACTIVE' : 'STARTING', CYAN);
  drawRow(ctx, px4 + 12, py3 + 84, 'UPTIME', formatUptime(engineState.callStartTime));
  drawRow(ctx, px4 + 12, py3 + 100, 'MODE', 'PRIVACY SHIELD v1');

  // ── 5. Central face confidence ring ─────────────────────────────────────
  if (engineState.lastFaceData) {
    drawFaceRing(ctx, engineState.lastFaceData, displayW, displayH, riskColor, score);
  }

  // ── 6. Top-center: Large confidence readout ───────────────────────────────
  drawConfidenceReadout(ctx, displayW, score, riskColor, engineState.riskLabel);
}

// ─── Panel drawing ────────────────────────────────────────────────────────────

function drawPanel(ctx, x, y, w, h, title) {
  // Background
  ctx.fillStyle = PANEL_BG;
  ctx.fillRect(x, y, w, h);

  // Border — JARVIS angular style: cut corners
  ctx.strokeStyle = PANEL_BORDER;
  ctx.lineWidth = 1;
  const c = 8;  // corner cut size
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
  ctx.stroke();

  // Top accent line (bright)
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.stroke();

  // Title
  ctx.fillStyle = CYAN;
  ctx.font = `bold 10px ${FONT_MONO}`;
  ctx.letterSpacing = '2px';
  ctx.fillText(`═ ${title}`, x + 8, y + 14);
  ctx.letterSpacing = '0px';

  // Separator line under title
  ctx.strokeStyle = DIM_CYAN;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(x + 4, y + 20);
  ctx.lineTo(x + w - 4, y + 20);
  ctx.stroke();
}

function drawRow(ctx, x, y, label, value, valueColor = '#8ECFDB') {
  ctx.font = `9px ${FONT_MONO}`;
  ctx.fillStyle = DIM_CYAN;
  ctx.fillText(label.padEnd(10), x, y);
  ctx.fillStyle = valueColor;
  ctx.fillText(`: ${value}`, x + 82, y);
}

// ─── Face ring (JARVIS target reticle around face) ────────────────────────────

function drawFaceRing(ctx, faceData, displayW, displayH, riskColor, score) {
  const bb  = faceData.boundingBox;
  const cx  = (1 - bb.x - bb.width / 2)  * displayW;
  const cy  = (bb.y + bb.height / 2)      * displayH;
  const r   = Math.max(bb.width, bb.height) * displayW * 0.6;

  const pulse = 0.7 + 0.3 * Math.sin(pulseT * 2);
  const alpha = 0.5 + 0.35 * Math.sin(pulseT);

  // Outer scanning arc
  ctx.save();
  ctx.strokeStyle = riskColor;
  ctx.globalAlpha = alpha * 0.6;
  ctx.lineWidth   = 1.5;
  ctx.setLineDash([8, 4]);
  ctx.beginPath();
  ctx.arc(cx, cy, r + 6, scanAngle, scanAngle + Math.PI * 1.4);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Inner ring
  ctx.save();
  ctx.strokeStyle = riskColor;
  ctx.globalAlpha = alpha * 0.8;
  ctx.lineWidth   = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Corner bracket markers (JARVIS-style angled brackets)
  const angles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  ctx.save();
  ctx.strokeStyle = riskColor;
  ctx.globalAlpha = pulse;
  ctx.lineWidth = 2;
  for (const a of angles) {
    const bx = cx + r * Math.cos(a);
    const by = cy + r * Math.sin(a);
    const len = 12;
    ctx.beginPath();
    ctx.moveTo(bx + len * Math.cos(a - 0.4), by + len * Math.sin(a - 0.4));
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + len * Math.cos(a + 0.4), by + len * Math.sin(a + 0.4));
    ctx.stroke();
  }
  ctx.restore();

  // Center crosshair
  ctx.save();
  ctx.strokeStyle = riskColor;
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 0.75;
  const ch = 8;
  ctx.beginPath();
  ctx.moveTo(cx - ch, cy); ctx.lineTo(cx + ch, cy);
  ctx.moveTo(cx, cy - ch); ctx.lineTo(cx, cy + ch);
  ctx.stroke();
  ctx.restore();

  // Label below ring
  ctx.save();
  ctx.fillStyle = riskColor;
  ctx.globalAlpha = alpha;
  ctx.font = `bold 9px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText('FACE LOCKED', cx, cy + r + 18);
  ctx.restore();
}

// ─── Top-center confidence readout ───────────────────────────────────────────

function drawConfidenceReadout(ctx, displayW, score, riskColor, riskLabel) {
  const cx = displayW / 2;
  const cy = 70;
  const R  = 38;

  // Arc background
  ctx.save();
  ctx.strokeStyle = PANEL_BORDER;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, R, -Math.PI * 0.75, Math.PI * 0.75);
  ctx.stroke();

  // Arc fill (proportional to score)
  const fillAngle = -Math.PI * 0.75 + (score / 100) * Math.PI * 1.5;
  ctx.strokeStyle = riskColor;
  ctx.lineWidth = 5;
  ctx.shadowColor = riskColor;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, R, -Math.PI * 0.75, fillAngle);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.restore();

  // Score number
  ctx.save();
  ctx.fillStyle = riskColor;
  ctx.font = `bold 20px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${score}%`, cx, cy);
  ctx.restore();

  // Label above arc
  ctx.save();
  ctx.fillStyle = CYAN;
  ctx.font = `bold 9px ${FONT_MONO}`;
  ctx.letterSpacing = '1px';
  ctx.textAlign = 'center';
  ctx.fillText('ANALYSIS RISK', cx, cy - R - 10);
  ctx.letterSpacing = '0px';
  ctx.restore();

  // Risk label below arc
  ctx.save();
  ctx.fillStyle = riskColor;
  ctx.font = `bold 10px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(riskLabel, cx, cy + R + 14);
  ctx.restore();
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function riskBadge(score) {
  const filled = Math.round((score / 100) * 10);
  const empty  = 10 - filled;
  return '█'.repeat(filled) + '░'.repeat(empty);
}

function detectionSource(state) {
  const sources = [];
  if (state.platformThreat?.risk !== 'unknown') sources.push('THREAT DB');
  if (state.networkStats?.isAnomaly) sources.push('TRAFFIC');
  return sources.length ? sources.join(' + ') : 'PASSIVE';
}

function formatFaceMode(mode) {
  const map = {
    off:         'OFF',
    blur:        'BLUR',
    pixel:       'PIXELATE',
    avatar:      'AVATAR',
    adversarial: 'ADVERSARIAL',
  };
  return map[mode] ?? mode.toUpperCase();
}

function formatUptime(startTime) {
  if (!startTime) return '00:00:00';
  const s = Math.floor((Date.now() - startTime) / 1000);
  const h = String(Math.floor(s / 3600)).padStart(2, '0');
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const sec = String(s % 60).padStart(2, '0');
  return `${h}:${m}:${sec}`;
}
