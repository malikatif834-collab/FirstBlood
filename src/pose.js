// MediaPipe Pose + Hand detection via @mediapipe/tasks-vision (loaded from CDN)

let poseLandmarker = null;
let handLandmarker = null;
let faceLandmarker = null;
let vision = null;

const CDN_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm';

export async function initPoseDetection() {
  // Dynamically import from CDN
  const visionModule = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest');
  const { FilesetResolver, PoseLandmarker, HandLandmarker, FaceLandmarker } = visionModule;

  vision = visionModule;

  const filesetResolver = await FilesetResolver.forVisionTasks(CDN_BASE);

  // Initialize pose landmarker
  poseLandmarker = await PoseLandmarker.createFromOptions(filesetResolver, {
    baseOptions: {
      modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numPoses: 1,
  });

  // Initialize hand landmarker
  handLandmarker = await HandLandmarker.createFromOptions(filesetResolver, {
    baseOptions: {
      modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numHands: 2,
  });

  // Initialize face landmarker (for expression / emotion analysis)
  faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
    baseOptions: {
      modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task',
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: false,
    numFaces: 1,
  });

  return true;
}

export function detectPose(videoElement, timestamp) {
  const result = {
    poseLandmarks: null,
    leftHand: null,
    rightHand: null,
    faceLandmarks: null,
    blendshapes: null,
  };

  if (!poseLandmarker || !handLandmarker) return result;

  try {
    // Pose detection
    const poseResult = poseLandmarker.detectForVideo(videoElement, timestamp);
    if (poseResult.landmarks && poseResult.landmarks.length > 0) {
      result.poseLandmarks = poseResult.landmarks[0];
    }

    // Hand detection
    const handResult = handLandmarker.detectForVideo(videoElement, timestamp);
    if (handResult.landmarks && handResult.landmarks.length > 0) {
      // MediaPipe returns hands as detected, we need to figure out left/right
      // Handedness is in handResult.handednesses
      for (let i = 0; i < handResult.landmarks.length; i++) {
        const handedness = handResult.handednesses[i]?.[0]?.categoryName;
        // Note: MediaPipe labels from camera's perspective, but we mirror the video
        // So "Left" from MediaPipe = user's right hand (mirrored)
        if (handedness === 'Left') {
          result.rightHand = handResult.landmarks[i];
        } else if (handedness === 'Right') {
          result.leftHand = handResult.landmarks[i];
        }
      }
    }
    // Face detection (blendshapes for emotion analysis)
    if (faceLandmarker) {
      const faceResult = faceLandmarker.detectForVideo(videoElement, timestamp);
      if (faceResult.faceLandmarks?.length > 0) {
        result.faceLandmarks = faceResult.faceLandmarks[0];
        result.blendshapes = faceResult.faceBlendshapes?.[0]?.categories ?? null;
      }
    }
  } catch (e) {
    // Silently handle detection errors (can happen on frame timing issues)
  }

  return result;
}
