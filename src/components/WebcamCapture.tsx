import { forwardRef } from 'react'
import Webcam from 'react-webcam'
import './WebcamCapture.css'

interface WebcamCaptureProps {
  /** Called when the camera cannot be opened (permission denied, no camera, ...). */
  onError?: (message: string) => void
}

const videoConstraints = {
  width: 640,
  height: 480,
  facingMode: 'user'
}

const WebcamCapture = forwardRef<Webcam, WebcamCaptureProps>(({ onError }, ref) => {
  return (
    <div className="webcam-container">
      <Webcam
        ref={ref}
        audio={false}
        videoConstraints={videoConstraints}
        mirrored={true}
        className="webcam-video"
        onUserMediaError={(error) => {
          console.error('Webcam error:', error)
          const name = typeof error === 'string' ? error : error.name
          onError?.(
            name === 'NotAllowedError'
              ? 'Camera access was blocked. Allow camera access in your browser to use webcam mode.'
              : 'No camera could be opened. Check that a camera is connected and not in use by another app.'
          )
        }}
      />
    </div>
  )
})

WebcamCapture.displayName = 'WebcamCapture'

export default WebcamCapture
