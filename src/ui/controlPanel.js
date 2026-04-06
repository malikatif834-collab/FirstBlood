// Control Panel — user-facing controls for the privacy shield
// Manages the HTML control panel DOM and dispatches changes to privacyEngine.

import { setFaceMode, setVoicePitch, setVoiceFormant, setVoiceDisruptor,
         setMannerismJitter, resumeVoice, getProtectedMediaStream,
         OBFUSCATION_MODES } from '../privacy/privacyEngine.js';

export function initControlPanel() {
  const panel = document.getElementById('privacy-panel');
  if (!panel) return;

  // Face mode buttons
  document.querySelectorAll('[data-face-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.faceMode;
      setFaceMode(mode);
      document.querySelectorAll('[data-face-mode]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // Voice pitch slider
  const pitchSlider = document.getElementById('pitch-slider');
  const pitchLabel  = document.getElementById('pitch-label');
  pitchSlider?.addEventListener('input', () => {
    const val = parseInt(pitchSlider.value, 10);
    setVoicePitch(val);
    pitchLabel.textContent = `${val > 0 ? '+' : ''}${val} st`;
  });

  // Formant slider
  const formantSlider = document.getElementById('formant-slider');
  const formantLabel  = document.getElementById('formant-label');
  formantSlider?.addEventListener('input', () => {
    const val = parseFloat(formantSlider.value);
    setVoiceFormant(val);
    formantLabel.textContent = val.toFixed(2);
  });

  // Disruptor toggle
  const disruptorToggle = document.getElementById('disruptor-toggle');
  disruptorToggle?.addEventListener('change', () => {
    setVoiceDisruptor(disruptorToggle.checked);
  });

  // Jitter toggle
  const jitterToggle = document.getElementById('jitter-toggle');
  jitterToggle?.addEventListener('change', () => {
    setMannerismJitter(jitterToggle.checked);
  });

  // Share stream button — copies the protected stream into a new tab's video element
  const shareBtn = document.getElementById('share-stream-btn');
  shareBtn?.addEventListener('click', () => {
    resumeVoice();
    const stream = getProtectedMediaStream();
    if (!stream) {
      alert('Protected stream not ready yet. Wait for initialization to complete.');
      return;
    }
    showStreamModal(stream);
  });

  // Panel toggle button
  const toggleBtn = document.getElementById('privacy-panel-toggle');
  toggleBtn?.addEventListener('click', () => {
    panel.classList.toggle('collapsed');
    toggleBtn.textContent = panel.classList.contains('collapsed') ? '◀' : '▶';
  });
}

export function updateControlPanelState(engineState) {
  // Update status indicators
  const faceStatus  = document.getElementById('face-status');
  const voiceStatus = document.getElementById('voice-status');
  const scoreEl     = document.getElementById('panel-score');

  if (faceStatus) {
    faceStatus.textContent = engineState.faceReady ? 'ACTIVE' : 'LOADING';
    faceStatus.style.color = engineState.faceReady ? '#00E5FF' : '#888';
  }

  if (voiceStatus) {
    voiceStatus.textContent = engineState.voiceReady ? 'ACTIVE' : 'OFFLINE';
    voiceStatus.style.color = engineState.voiceReady ? '#00E5FF' : '#888';
  }

  if (scoreEl) {
    scoreEl.textContent = `${engineState.confidenceScore}%`;
    scoreEl.style.color = engineState.riskColor;
  }
}

// ─── Stream share modal ───────────────────────────────────────────────────────
// Opens a fullscreen modal with the protected stream so users can screen-share
// the window in video call platforms.

function showStreamModal(stream) {
  const existing = document.getElementById('stream-modal');
  if (existing) { existing.remove(); return; }

  const modal = document.createElement('div');
  modal.id = 'stream-modal';
  modal.innerHTML = `
    <div id="stream-modal-inner">
      <div id="stream-modal-header">
        <span>PROTECTED STREAM — Share this window in your video call</span>
        <button id="stream-modal-close">✕</button>
      </div>
      <video id="stream-preview" autoplay muted playsinline></video>
      <div id="stream-modal-info">
        Stream mode: ${stream.getVideoTracks().length > 0 ? 'VIDEO + ' : ''}AUDIO
        &bull; Screen-share this window or use "Share Tab" in your browser
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const video = document.getElementById('stream-preview');
  video.srcObject = stream;

  document.getElementById('stream-modal-close')?.addEventListener('click', () => modal.remove());
}
