// Color palette - dark/neon aesthetic
export const COLORS = {
  skeleton: '#00f0ff',
  skeletonAlt: '#ff00ff',
  background: '#0a0a0f',
  trail: ['#0066ff', '#ff4400'],
  zones: {
    hihat:    '#ffff00',
    crash:    '#ff6600',
    cymbal:   '#ff00ff',
    synthLow: '#00ff88',
    pad:      '#00f0ff',
    synthHigh:'#8800ff',
    kick:     '#ff0044',
    snare:    '#ffffff',
    tom:      '#ff8800',
  },
};

// Zone grid: 3x3 mapping of screen regions to instruments
// Coordinates are normalized 0-1 (mirrored X since camera is flipped)
export const ZONES = [
  { id: 'hihat',    name: 'Hi-Hat',    x: 0,      y: 0,      w: 0.333, h: 0.333, color: COLORS.zones.hihat },
  { id: 'crash',    name: 'Crash',     x: 0.333,  y: 0,      w: 0.334, h: 0.333, color: COLORS.zones.crash },
  { id: 'cymbal',   name: 'Cymbal',    x: 0.667,  y: 0,      w: 0.333, h: 0.333, color: COLORS.zones.cymbal },
  { id: 'synthLow', name: 'Synth Low', x: 0,      y: 0.333,  w: 0.333, h: 0.334, color: COLORS.zones.synthLow },
  { id: 'pad',      name: 'Pad',       x: 0.333,  y: 0.333,  w: 0.334, h: 0.334, color: COLORS.zones.pad },
  { id: 'synthHigh',name: 'Synth High',x: 0.667,  y: 0.333,  w: 0.333, h: 0.334, color: COLORS.zones.synthHigh },
  { id: 'kick',     name: 'Kick',      x: 0,      y: 0.667,  w: 0.333, h: 0.333, color: COLORS.zones.kick },
  { id: 'snare',    name: 'Snare',     x: 0.333,  y: 0.667,  w: 0.334, h: 0.333, color: COLORS.zones.snare },
  { id: 'tom',      name: 'Tom',       x: 0.667,  y: 0.667,  w: 0.333, h: 0.333, color: COLORS.zones.tom },
];

// Gesture thresholds
export const GESTURE = {
  STRIKE_VELOCITY: 0.018,      // min Y velocity for a strike (normalized/frame)
  STRIKE_COOLDOWN: 150,        // ms between strikes in same zone
  PINCH_THRESHOLD: 0.045,      // thumb-index distance for pinch
  PINCH_COOLDOWN: 800,         // ms between pinch toggles
  SPREAD_MIN: 0.05,            // min finger spread (normalized)
  SPREAD_MAX: 0.18,            // max finger spread
  VELOCITY_FRAMES: 3,          // frames to average velocity over
  TRAIL_LENGTH: 8,             // frames of motion trail
};

// Musical scales (semitone offsets from root)
export const SCALES = {
  major:      [0, 2, 4, 5, 7, 9, 11],
  minor:      [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9],
  blues:      [0, 3, 5, 6, 7, 10],
  dorian:     [0, 2, 3, 5, 7, 9, 10],
  chromatic:  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

export const SCALE_NAMES = Object.keys(SCALES);
export const ROOT_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Instrument modes
export const MODES = [
  { id: 'drums',      name: 'Drum Kit',    icon: '\u{1F941}' },
  { id: 'synth',      name: 'Synth Pad',   icon: '\u{1F3B9}' },
  { id: 'bells',      name: 'Bell Garden',  icon: '\u{1F514}' },
  { id: 'electronic', name: 'Electronic',   icon: '\u{26A1}' },
];

// MediaPipe pose landmark connections for skeleton drawing
export const POSE_CONNECTIONS = [
  // Torso
  [11, 12], [11, 23], [12, 24], [23, 24],
  // Left arm
  [11, 13], [13, 15],
  // Right arm
  [12, 14], [14, 16],
  // Left leg
  [23, 25], [25, 27],
  // Right leg
  [24, 26], [26, 28],
  // Face outline
  [0, 1], [1, 2], [2, 3], [3, 7],
  [0, 4], [4, 5], [5, 6], [6, 8],
  // Shoulders to ears
  [9, 10], [11, 12],
];

// Hand landmark connections
export const HAND_CONNECTIONS = [
  // Thumb
  [0, 1], [1, 2], [2, 3], [3, 4],
  // Index
  [0, 5], [5, 6], [6, 7], [7, 8],
  // Middle
  [0, 9], [9, 10], [10, 11], [11, 12],
  // Ring
  [0, 13], [13, 14], [14, 15], [15, 16],
  // Pinky
  [0, 17], [17, 18], [18, 19], [19, 20],
  // Palm
  [5, 9], [9, 13], [13, 17],
];
