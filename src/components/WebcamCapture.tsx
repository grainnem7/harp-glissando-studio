import { forwardRef, useRef, useEffect } from 'react'
import Webcam from 'react-webcam'
import { PedalPositions } from '../types'
import './WebcamCapture.css'

interface WebcamCaptureProps {
  poses?: any[]
  pedalPositions: PedalPositions
  onStringPlay: (note: string, octave: number) => void
  fingertipPositions?: Array<{ x: number; y: number }>
  currentRange: 'upper' | 'middle' | 'lower' | 'full'
}

const WebcamCapture = forwardRef<Webcam, WebcamCaptureProps>(({
  poses
}, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const videoConstraints = {
    width: 640,
    height: 480,
    facingMode: "user"
  }

  // Draw wrist positions on canvas
  useEffect(() => {
    if (canvasRef.current && poses && poses.length > 0) {
      const canvas = canvasRef.current
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      ctx.clearRect(0, 0, canvas.width, canvas.height)

      const pose = poses[0]

      // Draw wrists
      const wrists = ['left_wrist', 'right_wrist']
      wrists.forEach(wristName => {
        const wrist = pose.keypoints.find((kp: any) => kp.name === wristName)
        if (wrist && wrist.score > 0.3) {
          const x = (1 - wrist.x) * canvas.width  // Mirror X coordinate
          const y = wrist.y * canvas.height

          // Draw wrist point
          ctx.fillStyle = '#00ff00'
          ctx.beginPath()
          ctx.arc(x, y, 8, 0, 2 * Math.PI)
          ctx.fill()

          // Draw label
          ctx.fillStyle = '#ffffff'
          ctx.font = '12px Arial'
          ctx.fillText(wristName.replace('_', ' '), x + 10, y - 10)
        }
      })
    }
  }, [poses])

  return (
    <div className="webcam-container">
      <Webcam
        ref={ref}
        audio={false}
        screenshotFormat="image/jpeg"
        videoConstraints={videoConstraints}
        mirrored={true}
        className="webcam-video"
      />
      <canvas
        ref={canvasRef}
        width={640}
        height={480}
        className="webcam-canvas"
      />
    </div>
  )
})

WebcamCapture.displayName = 'WebcamCapture'

export default WebcamCapture