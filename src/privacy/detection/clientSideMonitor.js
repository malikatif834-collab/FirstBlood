// Client-Side API Monitor
// Intercepts calls to browser face detection APIs within the current page.
// Works when this app runs as a browser extension content script, or when
// the video call platform loads in the same browsing context.
//
// Detects: FaceDetector API, TensorFlow.js face model loads, MediaPipe face loads,
//          face-api.js, ml5.js

let detected = false;
let detectedSources = [];
let monitorActive = false;
let onDetectCallback = null;

export function startClientSideMonitor(onDetect) {
  if (monitorActive) return;
  monitorActive = true;
  onDetectCallback = onDetect;

  patchFaceDetectorAPI();
  monitorScriptLoads();
  monitorFetch();
}

export function isClientSideDetected() {
  return detected;
}

export function getDetectedSources() {
  return [...detectedSources];
}

// ─── FaceDetector API patch ───────────────────────────────────────────────────
// The browser's native FaceDetector API (Shape Detection) is patched to
// log when the host page instantiates it.

function patchFaceDetectorAPI() {
  if (typeof FaceDetector === 'undefined') return;

  const OriginalFaceDetector = window.FaceDetector;
  window.FaceDetector = function (...args) {
    flag('Native FaceDetector API');
    return new OriginalFaceDetector(...args);
  };
  window.FaceDetector.prototype = OriginalFaceDetector.prototype;
}

// ─── Script load monitoring ───────────────────────────────────────────────────
// Watch for known face recognition library URLs being inserted into the page.

const FACE_LIB_PATTERNS = [
  { pattern: /face-api\.js/i,           label: 'face-api.js' },
  { pattern: /ml5\.js/i,               label: 'ml5.js' },
  { pattern: /tensorflow.*facemesh/i,  label: 'TF.js FaceMesh' },
  { pattern: /mediapipe.*face/i,       label: 'MediaPipe Face' },
  { pattern: /azure.*face/i,           label: 'Azure Face API' },
  { pattern: /face[_-]?landmarker/i,   label: 'Face Landmarker model' },
  { pattern: /facenet/i,               label: 'FaceNet model' },
  { pattern: /face[_-]?recognition/i,  label: 'Face recognition lib' },
];

function monitorScriptLoads() {
  // MutationObserver watches for dynamically injected script tags
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.tagName === 'SCRIPT') {
          const src = node.src || '';
          for (const { pattern, label } of FACE_LIB_PATTERNS) {
            if (pattern.test(src)) {
              flag(label);
            }
          }
        }
      }
    }
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });
}

// ─── Fetch monitoring ─────────────────────────────────────────────────────────
// Intercept fetch() calls to known face recognition API endpoints.

const FACE_API_PATTERNS = [
  { pattern: /azure\.com\/face/i,          label: 'Azure Face API endpoint' },
  { pattern: /api\.kairos\.com/i,          label: 'Kairos Face API' },
  { pattern: /detect\.clarifai\.com/i,    label: 'Clarifai Face API' },
  { pattern: /face\.rekognition/i,         label: 'AWS Rekognition' },
  { pattern: /vision\.googleapis\.com/i,  label: 'Google Vision API' },
  { pattern: /emotionrecognition/i,        label: 'Emotion recognition endpoint' },
  { pattern: /facedetect/i,               label: 'Face detection endpoint' },
];

function monitorFetch() {
  const originalFetch = window.fetch;
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input?.url ?? '';
    for (const { pattern, label } of FACE_API_PATTERNS) {
      if (pattern.test(url)) {
        flag(label);
      }
    }
    return originalFetch.call(this, input, init);
  };

  // Also patch XMLHttpRequest
  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    if (typeof url === 'string') {
      for (const { pattern, label } of FACE_API_PATTERNS) {
        if (pattern.test(url)) {
          flag(label);
        }
      }
    }
    return originalOpen.call(this, method, url, ...rest);
  };
}

// ─── Flag helper ─────────────────────────────────────────────────────────────

function flag(source) {
  if (!detectedSources.includes(source)) {
    detectedSources.push(source);
    detected = true;
    if (onDetectCallback) onDetectCallback(source);
  }
}
