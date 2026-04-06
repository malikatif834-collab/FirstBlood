// MediaPipe FaceLandmarker — 468-point face mesh detection
// Reuses the CDN loading pattern from src/pose.js

const CDN_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';

let faceLandmarker = null;

export async function initFaceLandmarker() {
  const visionModule = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest');
  const { FilesetResolver, FaceLandmarker } = visionModule;

  const filesetResolver = await FilesetResolver.forVisionTasks(CDN_BASE);

  faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
    baseOptions: {
      modelAssetPath: FACE_MODEL_URL,
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,  // blendshapes used for mannerism jitter
    outputFacialTransformationMatrixes: false,
  });

  return true;
}

/**
 * Detect face landmarks for the current video frame.
 * Returns { landmarks, blendshapes, boundingBox } or null if no face detected.
 */
export function detectFace(videoElement, timestamp) {
  if (!faceLandmarker) return null;

  try {
    const result = faceLandmarker.detectForVideo(videoElement, timestamp);
    if (!result.faceLandmarks || result.faceLandmarks.length === 0) return null;

    const landmarks = result.faceLandmarks[0];
    const blendshapes = result.faceBlendshapes?.[0]?.categories ?? [];

    // Compute tight bounding box from landmarks (normalized 0-1 coords)
    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    for (const lm of landmarks) {
      if (lm.x < minX) minX = lm.x;
      if (lm.y < minY) minY = lm.y;
      if (lm.x > maxX) maxX = lm.x;
      if (lm.y > maxY) maxY = lm.y;
    }

    // Add 15% padding around the bounding box
    const padX = (maxX - minX) * 0.15;
    const padY = (maxY - minY) * 0.15;

    return {
      landmarks,
      blendshapes,
      boundingBox: {
        x: Math.max(0, minX - padX),
        y: Math.max(0, minY - padY),
        width: Math.min(1, maxX + padX) - Math.max(0, minX - padX),
        height: Math.min(1, maxY + padY) - Math.max(0, minY - padY),
      },
    };
  } catch {
    return null;
  }
}

export function isFaceLandmarkerReady() {
  return faceLandmarker !== null;
}
