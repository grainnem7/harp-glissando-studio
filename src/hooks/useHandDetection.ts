import { useState, useCallback, useRef, useEffect } from 'react'
import * as handPoseDetection from '@tensorflow-models/hand-pose-detection'
import * as tf from '@tensorflow/tfjs'

export function useHandDetection(webcamRef: React.RefObject<any>) {
  const [hands, setHands] = useState<handPoseDetection.Hand[] | null>(null)
  const [isDetecting, setIsDetecting] = useState(false)
  const detectorRef = useRef<handPoseDetection.HandDetector | null>(null)
  const animationFrameRef = useRef<number>()
  const lastDetectionTimeRef = useRef<number>(0)

  // Throttle detection for better performance
  const DETECTION_INTERVAL = 33 // 30 FPS for better responsiveness

  // Initialize hand detector
  const initializeDetector = useCallback(async () => {
    if (detectorRef.current) return

    try {
      console.log('Initializing hand detector...')

      // Ensure TensorFlow is ready
      await tf.setBackend('webgl')
      await tf.ready()
      console.log('TensorFlow backend set for hands:', tf.getBackend())

      const detector = await handPoseDetection.createDetector(
        handPoseDetection.SupportedModels.MediaPipeHands,
        {
          runtime: 'tfjs',
          maxHands: 2,
          modelType: 'lite', // Use lite model for better performance
          detectorModelUrl: undefined, // Use default
          solutionPath: 'https://cdn.jsdelivr.net/npm/@mediapipe/hands',
        }
      )
      detectorRef.current = detector
      console.log('Hand detector initialized successfully')
    } catch (error) {
      console.error('Failed to initialize hand detector:', error)
    }
  }, [])

  // Detect hands from webcam with throttling
  const detectHands = useCallback(async () => {
    if (!detectorRef.current || !webcamRef.current?.video || !isDetecting) {
      if (isDetecting) {
        animationFrameRef.current = requestAnimationFrame(detectHands)
      }
      return
    }

    const now = performance.now()
    if (now - lastDetectionTimeRef.current < DETECTION_INTERVAL) {
      animationFrameRef.current = requestAnimationFrame(detectHands)
      return
    }

    const video = webcamRef.current.video
    if (video.readyState === 4) {
      try {
        const hands = await detectorRef.current.estimateHands(video)
        if (hands.length > 0) {
          console.log('Hands detected:', hands.length)
        }
        setHands(hands)
        lastDetectionTimeRef.current = now
      } catch (error) {
        console.error('Hand detection error:', error)
      }
    }

    animationFrameRef.current = requestAnimationFrame(detectHands)
  }, [webcamRef, isDetecting])

  // Start detection
  const startDetection = useCallback(async () => {
    console.log('Starting hand detection...')
    await initializeDetector()
    setIsDetecting(true)
    console.log('Hand detection started, isDetecting:', true)
  }, [initializeDetector])

  // Stop detection
  const stopDetection = useCallback(() => {
    setIsDetecting(false)
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current)
    }
  }, [])

  // Effect to manage detection loop
  useEffect(() => {
    if (isDetecting && detectorRef.current) {
      console.log('Starting detection loop, webcam available:', !!webcamRef.current)
      detectHands()
    }
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [isDetecting, detectHands])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopDetection()
      if (detectorRef.current) {
        detectorRef.current.dispose()
        detectorRef.current = null
      }
    }
  }, [stopDetection])

  // Get fingertip positions from hands
  const getFingertipPositions = useCallback(() => {
    if (!hands || hands.length === 0) return null

    const fingertips = []
    const minConfidence = 0.25 // Even lower confidence for maximum responsiveness

    hands.forEach((hand, handIndex) => {
      // MediaPipe hand landmarks - get fingertips (prioritize index and middle for better tracking)
      const fingerTips = [
        { name: 'index', index: 8 },   // Most reliable
        { name: 'middle', index: 12 }, // Second most reliable
        { name: 'thumb', index: 4 },
        { name: 'ring', index: 16 },
        { name: 'pinky', index: 20 }
      ]

      fingerTips.forEach(finger => {
        const keypoint = hand.keypoints[finger.index]
        if (keypoint && (keypoint.score || 0) > minConfidence) {
          fingertips.push({
            x: keypoint.x,
            y: keypoint.y,
            finger: finger.name,
            hand: hand.handedness || (handIndex === 0 ? 'left' : 'right'),
            confidence: keypoint.score || 0
          })
        }
      })
    })

    return fingertips.length > 0 ? fingertips : null
  }, [hands])

  return {
    hands,
    isDetecting,
    startDetection,
    stopDetection,
    getFingertipPositions
  }
}