import { useState, useCallback, useRef, useEffect } from 'react'
import * as poseDetection from '@tensorflow-models/pose-detection'
import * as tf from '@tensorflow/tfjs'
import '@tensorflow/tfjs-backend-webgl'

export function usePoseDetection(webcamRef: React.RefObject<any>) {
  const [poses, setPoses] = useState<poseDetection.Pose[] | null>(null)
  const [isDetecting, setIsDetecting] = useState(false)
  const detectorRef = useRef<poseDetection.PoseDetector | null>(null)
  const animationFrameRef = useRef<number>()

  // Initialize detector with improved settings
  const initializeDetector = useCallback(async () => {
    if (detectorRef.current) return

    try {
      console.log('Initializing pose detector...')

      // Check if mobile device
      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
        (window.innerWidth <= 768)

      console.log('Detected platform:', isMobile ? 'mobile' : 'desktop')

      // Force webgl backend to avoid webgpu issues
      await tf.setBackend('webgl')
      await tf.ready()
      console.log('TensorFlow backend set to:', tf.getBackend())

      const detector = await poseDetection.createDetector(
        poseDetection.SupportedModels.MoveNet,
        {
          modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING,
          enableSmoothing: true,           // Enable smoothing for better tracking
          minPoseScore: isMobile ? 0.15 : 0.2, // Lower threshold for mobile
          multiPoseMaxDimension: isMobile ? 256 : 512, // Smaller size for mobile processing
        }
      )
      detectorRef.current = detector
      console.log('Pose detector initialized successfully with enhanced settings')
    } catch (error) {
      console.error('Failed to initialize pose detector:', error)
      // Don't throw error to prevent app crash
    }
  }, [])

  // Detect poses from webcam
  const detectPoses = useCallback(async () => {
    if (!detectorRef.current || !webcamRef.current?.video || !isDetecting) {
      return
    }

    const video = webcamRef.current.video
    if (video.readyState === 4) {
      try {
        const poses = await detectorRef.current.estimatePoses(video)
        setPoses(poses)
      } catch (error) {
        console.error('Pose detection error:', error)
      }
    }

    animationFrameRef.current = requestAnimationFrame(detectPoses)
  }, [webcamRef, isDetecting])

  // Start detection
  const startDetection = useCallback(async () => {
    await initializeDetector()
    setIsDetecting(true)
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
      detectPoses()
    }
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [isDetecting, detectPoses])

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

  // Get wrist positions from poses with improved accuracy
  const getWristPositions = useCallback(() => {
    if (!poses || poses.length === 0) return null

    const pose = poses[0]
    const wrists = []

    // Use higher confidence threshold for more accurate detection
    const minConfidence = 0.4

    const leftWrist = pose.keypoints.find(kp => kp.name === 'left_wrist')
    const rightWrist = pose.keypoints.find(kp => kp.name === 'right_wrist')

    if (leftWrist && (leftWrist.score || 0) > minConfidence) {
      wrists.push({
        x: leftWrist.x,
        y: leftWrist.y,
        hand: 'left' as const,
        confidence: leftWrist.score || 0
      })
    }

    if (rightWrist && (rightWrist.score || 0) > minConfidence) {
      wrists.push({
        x: rightWrist.x,
        y: rightWrist.y,
        hand: 'right' as const,
        confidence: rightWrist.score || 0
      })
    }

    return wrists.length > 0 ? wrists : null
  }, [poses])

  return {
    poses,
    isDetecting,
    startDetection,
    stopDetection,
    getWristPositions
  }
}