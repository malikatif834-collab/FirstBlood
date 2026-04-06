import { initCamera, setupCanvas } from './camera.js';
import { initPoseDetection, detectPose } from './pose.js';
import { GestureEngine } from './gesture.js';
import { InstrumentEngine } from './instruments.js';
import { Renderer } from './renderer.js';
import { ParticleSystem } from './particles.js';
import { UI } from './ui.js';
import { COLORS } from './constants.js';
import { initPrivacyEngine, privacyEngineFrame, getEngineState } from './privacy/privacyEngine.js';
import { drawPrivacyHUD } from './ui/privacyHUD.js';
import { initControlPanel, updateControlPanelState } from './ui/controlPanel.js';

// DOM elements
const video = document.getElementById('camera');
const canvas = document.getElementById('canvas');

// Engine instances
const gestureEngine = new GestureEngine();
const instrumentEngine = new InstrumentEngine();
const particles = new ParticleSystem();
const ui = new UI();

let renderer = null;
let running = false;
let lastFrameTime = 0;
let ctx = null;
let displayWidth = 0;
let displayHeight = 0;
let privacyMode = true;   // privacy mode active by default
let currentFps = 0;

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
    const canvasSetup = setupCanvas(canvas, width, height);
    ctx = canvasSetup.ctx;
    displayWidth  = canvasSetup.displayWidth;
    displayHeight = canvasSetup.displayHeight;
    renderer = new Renderer(ctx, displayWidth, displayHeight, particles);

    ui.startBtn.textContent = 'Loading AI models...';

    // Init pose detection
    await initPoseDetection();

    // Init audio (must be triggered by user gesture)
    await instrumentEngine.init();

    // Init privacy engine (async — face landmarker + voice load in background)
    initPrivacyEngine(canvas, {
      fps: 30,
      enableVoice: true,
      onStateChange: (state) => updateControlPanelState(state),
    });

    // Init control panel UI
    initControlPanel();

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

  // Track FPS
  currentFps = dt > 0 ? 1000 / dt : 0;
  ui.updateFPS(dt);

  // Detect pose
  const landmarks = detectPose(video, timestamp);

  // Update gesture engine
  gestureEngine.update(landmarks, timestamp);

  if (privacyMode) {
    // Privacy mode: clear canvas, draw video with face obfuscation, then overlays + HUD
    ctx.clearRect(0, 0, displayWidth, displayHeight);

    // Run privacy engine (draws video frame + obfuscation onto canvas)
    privacyEngineFrame(ctx, video, displayWidth, displayHeight, timestamp);

    // Draw semi-transparent zone grid on top
    renderer.drawZones(gestureEngine.getCurrentMode().id);

    // Draw gesture skeleton + hands as overlay
    renderer.drawSkeleton(landmarks.poseLandmarks);
    renderer.drawHands(landmarks.leftHand, landmarks.rightHand);
    renderer.drawParticles(dt);

    // Draw JARVIS HUD (topmost layer)
    const engineState = getEngineState();
    drawPrivacyHUD(ctx, engineState, displayWidth, displayHeight, currentFps);

  } else {
    // Standard gesture mode (no privacy)
    renderer.clear();
    renderer.drawZones(gestureEngine.getCurrentMode().id);

    const trails = [];
    const leftTrail  = gestureEngine.getTrail('left');
    const rightTrail = gestureEngine.getTrail('right');
    if (leftTrail.length > 1)  trails.push({ points: leftTrail,  color: COLORS.skeletonAlt });
    if (rightTrail.length > 1) trails.push({ points: rightTrail, color: COLORS.skeleton });
    renderer.drawTrails(trails);

    renderer.drawSkeleton(landmarks.poseLandmarks);
    renderer.drawHands(landmarks.leftHand, landmarks.rightHand);
    renderer.drawParticles(dt);
  }
}

// --- Handle resize ---

window.addEventListener('resize', () => {
  if (!renderer) return;
  const setup = setupCanvas(canvas, video.videoWidth, video.videoHeight);
  ctx = setup.ctx;
  displayWidth  = setup.displayWidth;
  displayHeight = setup.displayHeight;
  renderer.ctx = ctx;
  renderer.resize(displayWidth, displayHeight);
});
