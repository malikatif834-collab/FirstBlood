export class UI {
  constructor() {
    this.splash = document.getElementById('splash');
    this.startBtn = document.getElementById('start-btn');
    this.modeIcon = document.getElementById('mode-icon');
    this.modeName = document.getElementById('mode-name');
    this.rootNote = document.getElementById('root-note');
    this.scaleName = document.getElementById('scale-name');
    this.fpsCounter = document.getElementById('fps-counter');
    this.gestureGuide = document.getElementById('gesture-guide');
    this.guideClose = document.getElementById('guide-close');
    this.helpBtn = document.getElementById('help-btn');

    this._onStart = null;
    this._fpsFrames = 0;
    this._fpsTime = 0;
    this._fpsDisplay = 0;

    this._setupListeners();
  }

  onStart(callback) {
    this._onStart = callback;
  }

  _setupListeners() {
    this.startBtn.addEventListener('click', () => {
      if (this._onStart) this._onStart();
    });

    // Touch support for start button
    this.startBtn.addEventListener('touchend', (e) => {
      e.preventDefault();
      if (this._onStart) this._onStart();
    });

    this.guideClose.addEventListener('click', () => this.hideGuide());
    this.helpBtn.addEventListener('click', () => this.toggleGuide());

    document.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.key === '?') {
        e.preventDefault();
        this.toggleGuide();
      }
    });
  }

  hideSplash() {
    this.splash.classList.add('fade-out');
    this.helpBtn.classList.remove('hidden');
    setTimeout(() => {
      this.splash.style.display = 'none';
    }, 500);
  }

  showError(message) {
    this.startBtn.textContent = message;
    this.startBtn.style.background = '#ff0044';
    this.startBtn.style.boxShadow = 'none';
    this.startBtn.disabled = true;
  }

  setMode(mode) {
    this.modeIcon.textContent = mode.icon;
    this.modeName.textContent = mode.name;

    // Brief flash effect on mode name
    this.modeName.style.color = '#00f0ff';
    setTimeout(() => {
      this.modeName.style.color = '';
    }, 300);
  }

  setTuning(root, scale) {
    this.rootNote.textContent = root;
    this.scaleName.textContent = scale.charAt(0).toUpperCase() + scale.slice(1);
  }

  updateFPS(dt) {
    this._fpsFrames++;
    this._fpsTime += dt;
    if (this._fpsTime >= 1000) {
      this._fpsDisplay = Math.round(this._fpsFrames * 1000 / this._fpsTime);
      this._fpsFrames = 0;
      this._fpsTime = 0;
      this.fpsCounter.textContent = `${this._fpsDisplay} FPS`;
    }
  }

  getFPS() {
    return this._fpsDisplay;
  }

  showGuide() {
    this.gestureGuide.classList.remove('hidden');
  }

  hideGuide() {
    this.gestureGuide.classList.add('hidden');
  }

  toggleGuide() {
    this.gestureGuide.classList.toggle('hidden');
  }
}
