// Telemetry Panel — DOM controller for the intent/emotion analysis overlay.
// Subscribes to telemetry:snapshot events and updates all readouts.
// Toggle with T key or the 📊 button.

const EMOTION_CONFIG = [
  { key: 'happiness', label: 'Happy',    color: '#ffd700' },
  { key: 'sadness',   label: 'Sad',      color: '#4488ff' },
  { key: 'surprise',  label: 'Surprise', color: '#ff8800' },
  { key: 'anger',     label: 'Anger',    color: '#ff2244' },
  { key: 'disgust',   label: 'Disgust',  color: '#44cc44' },
  { key: 'fear',      label: 'Fear',     color: '#aa44ff' },
];

export class TelemetryPanel {
  constructor() {
    this._visible = false;
    this._pinned = false;
    this._panel = null;
    this._sparkCanvas = null;
    this._sparkCtx = null;
    this._sparkData = [];
    this._emotionBars = {};
  }

  init() {
    this._panel = document.getElementById('telemetry-panel');
    this._sparkCanvas = document.getElementById('tp-rppg-spark');
    if (this._sparkCanvas) {
      this._sparkCtx = this._sparkCanvas.getContext('2d');
    }

    // Build emotion bars
    const barsContainer = document.getElementById('tp-emotion-bars');
    if (barsContainer) {
      EMOTION_CONFIG.forEach(({ key, label, color }) => {
        const row = document.createElement('div');
        row.className = 'tp-emotion-row';

        const lbl = document.createElement('span');
        lbl.className = 'tp-emotion-label';
        lbl.textContent = label;

        const track = document.createElement('div');
        track.className = 'tp-bar-track';

        const fill = document.createElement('div');
        fill.className = 'tp-bar-fill';
        fill.style.background = color;
        fill.style.width = '0%';

        const pct = document.createElement('span');
        pct.className = 'tp-emotion-pct';
        pct.textContent = '0%';

        track.appendChild(fill);
        row.appendChild(lbl);
        row.appendChild(track);
        row.appendChild(pct);
        barsContainer.appendChild(row);

        this._emotionBars[key] = { fill, pct, row };
      });
    }

    // Wire close button
    document.getElementById('tp-close')?.addEventListener('click', () => this.hide());

    // Wire pin button
    const pinBtn = document.getElementById('tp-pin');
    if (pinBtn) {
      pinBtn.addEventListener('click', () => {
        this._pinned = !this._pinned;
        pinBtn.classList.toggle('active', this._pinned);
        this._panel?.classList.toggle('pinned', this._pinned);
      });
    }

    // Wire telemetry toggle button
    document.getElementById('telemetry-btn')?.addEventListener('click', () => this.toggle());
  }

  toggle() {
    this._visible ? this.hide() : this.show();
  }

  show() {
    this._visible = true;
    this._panel?.classList.remove('hidden');
    document.getElementById('telemetry-btn')?.classList.add('hidden');
  }

  hide() {
    if (this._pinned) return;
    this._visible = false;
    this._panel?.classList.add('hidden');
    document.getElementById('telemetry-btn')?.classList.remove('hidden');
  }

  // Called by Telemetry on each snapshot
  update(snapshot) {
    if (!this._visible) return;

    if (snapshot.emotion) this._updateEmotion(snapshot.emotion);
    if (snapshot.speech)  this._updateSpeech(snapshot.speech);
    if (snapshot.bodyLanguage) this._updateBody(snapshot.bodyLanguage);
    if (snapshot.heartRate) this._updateRppg(snapshot.heartRate);
  }

  _updateEmotion(data) {
    EMOTION_CONFIG.forEach(({ key }) => {
      const bar = this._emotionBars[key];
      if (!bar) return;
      const score = data.scores?.[key] ?? 0;
      const pct = Math.round(score * 100);
      bar.fill.style.width = `${pct}%`;
      bar.pct.textContent = `${pct}%`;
      bar.row.classList.toggle('dominant', data.dominant === key && data.confidence > 0.35);
    });

    const domLabel = document.getElementById('tp-dominant-emotion');
    if (domLabel && data.dominant) {
      const cfg = EMOTION_CONFIG.find(e => e.key === data.dominant);
      domLabel.textContent = cfg ? cfg.label.toUpperCase() : data.dominant.toUpperCase();
      domLabel.style.color = cfg?.color ?? '#fff';
    }
  }

  _updateSpeech(data) {
    const volFill = document.getElementById('tp-vol-fill');
    if (volFill) volFill.style.width = `${Math.round(data.volume * 100)}%`;

    const pitchVal = document.getElementById('tp-pitch-val');
    if (pitchVal) {
      pitchVal.textContent = data.pitch > 0 ? `${data.pitch} Hz` : '-- Hz';
    }

    const rateVal = document.getElementById('tp-rate-val');
    if (rateVal) rateVal.textContent = `${data.wordRate} w/s`;

    const transcript = document.getElementById('tp-transcript');
    if (transcript && data.transcript) {
      transcript.textContent = `"${data.transcript}"`;
    }
  }

  _updateBody(data) {
    this._setMeter('tp-openness-fill',    data.openness);
    this._setMeter('tp-slouch-fill',      data.slouch);

    // Forward lean: bidirectional (-1 to +1), center = 0
    const leanFill = document.getElementById('tp-lean-fill');
    if (leanFill) {
      const pct = Math.round((data.forwardLean + 1) / 2 * 100);
      leanFill.style.left = data.forwardLean >= 0
        ? '50%' : `${pct}%`;
      leanFill.style.width = `${Math.abs(data.forwardLean) * 50}%`;
      leanFill.style.background = data.forwardLean > 0.2 ? '#00f0ff' :
                                   data.forwardLean < -0.2 ? '#ff8800' : '#888';
    }

    const tiltVal = document.getElementById('tp-tilt-val');
    if (tiltVal) {
      const deg = Math.round(data.headTilt);
      tiltVal.textContent = `${deg > 0 ? '+' : ''}${deg}°`;
    }

    const opennessLabel = document.getElementById('tp-openness-label');
    if (opennessLabel) {
      opennessLabel.textContent = data.openness > 0.65 ? 'OPEN'
        : data.openness < 0.35 ? 'CLOSED' : 'NEUTRAL';
    }
  }

  _updateRppg(data) {
    const bpmVal = document.getElementById('tp-bpm-val');
    if (bpmVal) {
      bpmVal.textContent = data.bpm !== null ? `${data.bpm}` : '--';
    }

    const confBadge = document.getElementById('tp-rppg-conf');
    if (confBadge) {
      confBadge.textContent = data.confidence;
      confBadge.className = `tp-conf-badge tp-conf-${data.confidence}`;
    }

    // Draw sparkline
    if (data.signal && this._sparkCtx) {
      const arr = data.signal;
      if (arr.length < 2) return;

      // Append to rolling sparkline data (keep last 90 points)
      this._sparkData.push(...arr);
      if (this._sparkData.length > 90) {
        this._sparkData = this._sparkData.slice(-90);
      }
      this._drawSparkline(this._sparkData);
    }
  }

  _drawSparkline(data) {
    const ctx = this._sparkCtx;
    const w = this._sparkCanvas.width;
    const h = this._sparkCanvas.height;
    ctx.clearRect(0, 0, w, h);

    if (data.length < 2) return;

    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = (max - min) || 1;

    ctx.beginPath();
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 1.5;

    for (let i = 0; i < data.length; i++) {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((data[i] - min) / range) * (h - 4) - 2;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  _setMeter(id, value) {
    const el = document.getElementById(id);
    if (el) el.style.width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
  }
}
