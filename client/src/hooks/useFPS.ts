import { useEffect, useRef, useState } from 'react'

export function useFPS(): number {
  const [fps, setFps] = useState<number>(60)
  const frameCountRef = useRef<number>(0)
  const lastTimeRef = useRef<number>(0)
  const animFrameIdRef = useRef<number | null>(null)

  useEffect(() => {
    lastTimeRef.current = performance.now()
    const loop = (now: number) => {
      frameCountRef.current += 1
      const delta = now - lastTimeRef.current

      // Update FPS calculation every 500ms
      if (delta >= 500) {
        const calculatedFps = Math.round((frameCountRef.current * 1000) / delta)
        setFps(calculatedFps)
        frameCountRef.current = 0
        lastTimeRef.current = now
      }

      animFrameIdRef.current = requestAnimationFrame(loop)
    }

    animFrameIdRef.current = requestAnimationFrame(loop)

    return () => {
      if (animFrameIdRef.current !== null) {
        cancelAnimationFrame(animFrameIdRef.current)
      }
    }
  }, [])

  return fps
}
