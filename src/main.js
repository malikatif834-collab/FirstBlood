import { initCamera, setupCanvas } from './camera.js';
import { initPoseDetection, detectPose } from './pose.js';
import { GestureEngine } from './gesture.js';
import { InstrumentEngine } from './instruments.js';
import { Renderer } from './renderer.js';
import { ParticleSystem } from './particles.js';
import { UI } from './ui.js';
import { COLORS } from './constants.js';
import { FaceEmotionEngine } from './emotion.js';
import { BodyLanguageEngine } from './bodylanguage.js';
import { SpeechEngine } from './speech.js';
import { RppgEngine } from './rppg.js';
import { Telemetry } from './telemetry.js';
import { TelemetryPanel } from './telemetry-panel.js';

// DOM elements
const video = document.getElementById('camera');
const canvas = document.getElementById('canvas');

// Engine instances
const gestureEngine = new GestureEngine();
const instrumentEngine = new InstrumentEngine();
const particles = new ParticleSystem();
const ui = new UI();

// Intent analysis engines
const emotionEngine = new FaceEmotionEngine();
const bodyLangEngine = new BodyLanguageEngine();
const speechEngine = new SpeechEngine();
const rppgEngine = new RppgEngine();
const telemetry = new Telemetry();
const telemetryPanel = new TelemetryPanel();

let renderer = null;
let running = false;
let lastFrameTime = 0;

// --- Event wiring ---

gestureEngine.on('gesture:strike', (event) => {
  instrumentEngine.onStrike(event);
  renderer?.flashZone(event.zone, event.velocity);

  // Spawn particles at strike position
  const px = event.x * renderer.w;
  const py = event.y * renderer.h;
  const count = Math.floor(15 + event.velocity * 25);
  particles.spawn(px, py, count, event.zone.color);
});

gestureEngine.on('gesture:spread', (event) => {
  instrumentEngine.setReverb(event.distance * 0.6);
});

gestureEngine.on('gesture:height', (event) => {
  instrumentEngine.onHeight(event.height);
});

gestureEngine.on('gesture:fingerSpread', (event) => {
  instrumentEngine.setModulation(event.spread);
});

gestureEngine.on('mode:change', (event) => {
  instrumentEngine.setMode(event.mode.id);
  ui.setMode(event.mode);
});

gestureEngine.on('gesture:scaleChange', (event) => {
  instrumentEngine.setScale(event.scale);
  ui.setTuning(event.root, event.scale);
});

// --- Start flow ---

ui.onStart(async () => {
  try {
    ui.startBtn.textContent = 'Starting camera...';

    // Init camera
    const { width, height } = await initCamera(video);

    // Setup canvas
    const { ctx, displayWidth, displayHeight } = setupCanvas(canvas, width, height);
    renderer = new Renderer(ctx, displayWidth, displayHeight, particles);

    ui.startBtn.textContent = 'Loading AI models...';

    // Init pose + face detection
    await initPoseDetection();

    // Init audio (must be triggered by user gesture)
    await instrumentEngine.init();

    // Init rPPG offscreen canvas
    rppgEngine.init();

    // Init telemetry panel DOM
    telemetryPanel.init();

    // Wire telemetry signal events
    emotionEngine.on('emotion:update', (e) => telemetry.onEmotion(e));
    bodyLangEngine.on('bodylanguage:update', (e) => telemetry.onBodyLanguage(e));
    speechEngine.on('speech:update', (e) => telemetry.onSpeech(e));
    rppgEngine.on('rppg:update', (e) => telemetry.onRppg(e));
    telemetry.on('telemetry:snapshot', (snap) => telemetryPanel.update(snap));

    // Request microphone separately — speech analysis is optional
    try {
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      await speechEngine.init(micStream);
    } catch (e) {
      console.warn('Microphone unavailable — speech analysis disabled');
    }

    // T key toggles telemetry panel
    window.addEventListener('keydown', (e) => {
      if (e.key === 't' || e.key === 'T') {
        if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
          telemetryPanel.toggle();
        }
      }
    });

    // Set initial UI state
    ui.setMode(gestureEngine.getCurrentMode());
    ui.setTuning(gestureEngine.getCurrentRoot(), gestureEngine.getCurrentScale());
    ui.hideSplash();

    // Start render loop
    running = true;
    lastFrameTime = performance.now();
    requestAnimationFrame(loop);
  } catch (err) {
    console.error('Init error:', err);
    ui.showError(err.message);
  }
});

// --- Main loop ---

function loop(timestamp) {
  if (!running) return;
  requestAnimationFrame(loop);

  const dt = timestamp - lastFrameTime;
  lastFrameTime = timestamp;

  // Skip frames if tab is hidden (dt > 200ms)
  if (dt > 200) return;

  // Update FPS
  ui.updateFPS(dt);

  // Detect pose
  const landmarks = detectPose(video, timestamp);

  // Update gesture engine
  gestureEngine.update(landmarks, timestamp);

  // Update intent analysis engines
  emotionEngine.update(landmarks.blendshapes, timestamp);
  bodyLangEngine.update(landmarks.poseLandmarks, timestamp);
  speechEngine.update(timestamp);
  rppgEngine.update(video, landmarks.faceLandmarks, timestamp);

  // Render
  renderer.clear();
  renderer.drawZones(gestureEngine.getCurrentMode().id);

  // Draw motion trails
  const trails = [];
  const leftTrail = gestureEngine.getTrail('left');
  const rightTrail = gestureEngine.getTrail('right');
  if (leftTrail.length > 1) trails.push({ points: leftTrail, color: COLORS.skeletonAlt });
  if (rightTrail.length > 1) trails.push({ points: rightTrail, color: COLORS.skeleton });
  renderer.drawTrails(trails);

  // Draw skeleton + hands
  renderer.drawSkeleton(landmarks.poseLandmarks);
  renderer.drawHands(landmarks.leftHand, landmarks.rightHand);

  // Draw particles
  renderer.drawParticles(dt);
}

// --- Handle resize ---

window.addEventListener('resize', () => {
  if (!renderer) return;
  const { ctx, displayWidth, displayHeight } = setupCanvas(canvas, video.videoWidth, video.videoHeight);
  renderer.ctx = ctx;
  renderer.resize(displayWidth, displayHeight);
});
