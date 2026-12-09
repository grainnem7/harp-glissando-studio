import { useState, useCallback, useRef, useEffect, RefObject } from 'react'
import type Webcam from 'react-webcam'
import type { Hand, HandDetector } from '@tensorflow-models/hand-pose-detection'

export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky'

export interface Fingertip {
  /** Viewport (client) coordinates, matching the mirrored video on screen. */
  x: number
  y: number
  finger: FingerName
  hand: 'left' | 'right'
  confidence: number
}

export type HandTrackingStatus = 'idle' | 'loading' | 'tracking' | 'error'

// MediaPipe hand landmark indices of the fingertips
const FINGERTIPS: Array<{ name: FingerName; index: number }> = [
  { name: 'index', index: 8 },
  { name: 'middle', index: 12 },
  { name: 'thumb', index: 4 },
  { name: 'ring', index: 16 },
  { name: 'pinky', index: 20 }
]

const DETECTION_INTERVAL = 33 // ~30 detections per second
const MIN_CONFIDENCE = 0.25

/**
 * Convert hand keypoints (video pixel coordinates) into fingertip positions on
 * screen. The video is shown mirrored and scaled with `object-fit: cover`.
 */
function toFingertips(hands: Hand[], video: HTMLVideoElement): Fingertip[] {
  const rect = video.getBoundingClientRect()
  if (!video.videoWidth || !video.videoHeight || !rect.width || !rect.height) return []

  const scale = Math.max(rect.width / video.videoWidth, rect.height / video.videoHeight)
  const offsetX = (rect.width - video.videoWidth * scale) / 2
  const offsetY = (rect.height - video.videoHeight * scale) / 2

  const fingertips: Fingertip[] = []
  hands.forEach((hand, handIndex) => {
    const handConfidence = hand.score ?? 1
    FINGERTIPS.forEach(({ name, index }) => {
      const keypoint = hand.keypoints[index]
      if (!keypoint) return
      const confidence = keypoint.score ?? handConfidence
      if (confidence < MIN_CONFIDENCE) return

      fingertips.push({
        x: rect.right - (keypoint.x * scale + offsetX), // mirrored
        y: rect.top + keypoint.y * scale + offsetY,
        finger: name,
        hand: hand.handedness ? (hand.handedness.toLowerCase() as 'left' | 'right') : handIndex === 0 ? 'left' : 'right',
        confidence
      })
    })
  })
  return fingertips
}

/**
 * Tracks fingertips from the webcam. TensorFlow.js and the hand model are
 * large, so they are only downloaded when tracking is first started.
 */
export function useHandDetection(webcamRef: RefObject<Webcam>) {
  const [fingertips, setFingertips] = useState<Fingertip[]>([])
  const [status, setStatus] = useState<HandTrackingStatus>('idle')
  const detectorRef = useRef<HandDetector | null>(null)
  const animationFrameRef = useRef<number>()
  const runningRef = useRef(false)
  const lastDetectionTimeRef = useRef(0)

  const detectLoop = useCallback(async () => {
    if (!runningRef.current) return

    const detector = detectorRef.current
    const video = webcamRef.current?.video
    const now = performance.now()

    if (detector && video && video.readyState === 4 && now - lastDetectionTimeRef.current >= DETECTION_INTERVAL) {
      lastDetectionTimeRef.current = now
      try {
        const hands = await detector.estimateHands(video)
        if (runningRef.current) {
          const next = toFingertips(hands, video)
          // Avoid re-rendering the app 30 times a second while no hands are visible
          setFingertips(prev => (prev.length === 0 && next.length === 0 ? prev : next))
        }
      } catch (error) {
        console.error('Hand detection error:', error)
      }
    }

    if (runningRef.current) {
      animationFrameRef.current = requestAnimationFrame(detectLoop)
    }
  }, [webcamRef])

  const startDetection = useCallback(async () => {
    if (runningRef.current) return
    runningRef.current = true
    setStatus('loading')

    try {
      if (!detectorRef.current) {
        const [tf, handPoseDetection] = await Promise.all([
          import('@tensorflow/tfjs'),
          import('@tensorflow-models/hand-pose-detection')
        ])
        await tf.setBackend('webgl')
        await tf.ready()
        detectorRef.current = await handPoseDetection.createDetector(
          handPoseDetection.SupportedModels.MediaPipeHands,
          { runtime: 'tfjs', maxHands: 2, modelType: 'lite' }
        )
      }
      // Tracking may have been switched off while the model was loading
      if (!runningRef.current) return
      setStatus('tracking')
      detectLoop()
    } catch (error) {
      console.error('Failed to start hand tracking:', error)
      runningRef.current = false
      setStatus('error')
    }
  }, [detectLoop])

  const stopDetection = useCallback(() => {
    runningRef.current = false
    if (animationFrameRef.current !== undefined) {
      cancelAnimationFrame(animationFrameRef.current)
    }
    setFingertips([])
    setStatus('idle')
  }, [])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      runningRef.current = false
      if (animationFrameRef.current !== undefined) {
        cancelAnimationFrame(animationFrameRef.current)
      }
      detectorRef.current?.dispose()
      detectorRef.current = null
    }
  }, [])

  return {
    fingertips,
    status,
    isDetecting: status === 'tracking',
    startDetection,
    stopDetection
  }
}
