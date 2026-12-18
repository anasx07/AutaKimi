import { useState, useRef, useCallback, useEffect } from 'react'

export function useZenMode() {
  const [isZenMode, setIsZenMode] = useState(false)
  const [zenToast, setZenToast] = useState<string | null>(null)
  const [isTopHovered, setIsTopHovered] = useState(false)
  const topHoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const toggleZenMode = useCallback(() => {
    setIsZenMode((prev) => {
      const next = !prev
      if (next) {
        setZenToast('Zen Mode Active • Press H or Double-Click to exit')
        setTimeout(() => setZenToast(null), 3000)
      } else {
        setZenToast(null)
      }
      return next
    })
  }, [])

  useEffect(() => {
    if (!isZenMode) {
      setIsTopHovered(false)
      return
    }

    const handleMouseMove = (e: MouseEvent) => {
      if (e.clientY <= 30) {
        setIsTopHovered(true)
        if (topHoverTimeoutRef.current) {
          clearTimeout(topHoverTimeoutRef.current)
          topHoverTimeoutRef.current = null
        }
      } else if (e.clientY > 65) {
        if (!topHoverTimeoutRef.current) {
          topHoverTimeoutRef.current = setTimeout(() => {
            setIsTopHovered(false)
            topHoverTimeoutRef.current = null
          }, 600)
        }
      }
    }

    window.addEventListener('mousemove', handleMouseMove)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      if (topHoverTimeoutRef.current) {
        clearTimeout(topHoverTimeoutRef.current)
      }
    }
  }, [isZenMode])

  return {
    isZenMode,
    setIsZenMode,
    zenToast,
    isTopHovered,
    toggleZenMode
  }
}
