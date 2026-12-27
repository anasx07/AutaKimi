import { useCallback, useEffect, useRef } from 'react'
import type { ServerItem } from '../components/ServerSelector'

export interface UseServerFailoverOptions {
  servers: ServerItem[]
  setServers: React.Dispatch<React.SetStateAction<ServerItem[]>>
  activeServerIdx: number
  setActiveServerIdx: React.Dispatch<React.SetStateAction<number>>
  autoSwitchServer: boolean
  setError: (err: string | null) => void
  setIsSwitchingServer: (switching: boolean) => void
  setSwitchingNotice: (notice: string | null) => void
}

export function useServerFailover({
  servers,
  setServers,
  activeServerIdx,
  setActiveServerIdx,
  autoSwitchServer,
  setError,
  setIsSwitchingServer,
  setSwitchingNotice
}: UseServerFailoverOptions) {
  const failoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (failoverTimerRef.current) {
        clearTimeout(failoverTimerRef.current)
        failoverTimerRef.current = null
      }
    }
  }, [])

  const failoverToNextServer = useCallback(
    (reason?: string) => {
      console.warn(`[AnimeViewer] Server failover triggered: ${reason || 'Unknown failure'}`)

      setServers((prevServers) => {
        if (!prevServers || prevServers.length === 0) {
          setError(reason || 'Failed to play video stream on this server.')
          return prevServers
        }

        // Mark current server as dead
        const updated = [...prevServers]
        if (updated[activeServerIdx]) {
          updated[activeServerIdx] = {
            ...updated[activeServerIdx],
            status: 'dead',
            error: reason
          }
        }

        if (!autoSwitchServer || updated.length <= 1) {
          setError(reason || `Server ${activeServerIdx + 1} failed to respond.`)
          return updated
        }

        // Priority 1: Next server that is known 'alive' AND direct stream
        let nextIdx = -1
        for (let step = 1; step < updated.length; step++) {
          const checkIdx = (activeServerIdx + step) % updated.length
          const srv = updated[checkIdx]
          if (srv?.status === 'alive' && (srv.type === 'hls' || srv.type === 'mp4')) {
            nextIdx = checkIdx
            break
          }
        }

        // Priority 2: Next server that is known 'alive' (any type)
        if (nextIdx === -1) {
          for (let step = 1; step < updated.length; step++) {
            const checkIdx = (activeServerIdx + step) % updated.length
            if (updated[checkIdx]?.status === 'alive') {
              nextIdx = checkIdx
              break
            }
          }
        }

        // Priority 3: Next server that is 'checking' or 'untested'
        if (nextIdx === -1) {
          for (let step = 1; step < updated.length; step++) {
            const checkIdx = (activeServerIdx + step) % updated.length
            if (updated[checkIdx]?.status !== 'dead') {
              nextIdx = checkIdx
              break
            }
          }
        }

        if (nextIdx !== -1) {
          const target = updated[nextIdx]
          const targetName = target.name || `Server ${nextIdx + 1}`
          setIsSwitchingServer(true)
          setSwitchingNotice(`Switching to ${targetName} (${nextIdx + 1}/${updated.length})`)

          if (failoverTimerRef.current) {
            clearTimeout(failoverTimerRef.current)
          }
          failoverTimerRef.current = setTimeout(() => {
            failoverTimerRef.current = null
            setActiveServerIdx(nextIdx)
            setIsSwitchingServer(false)
            setError(null)
          }, 350)
        } else {
          setError('All streaming servers for this episode were tested and unreachable.')
        }

        return updated
      })
    },
    [activeServerIdx, autoSwitchServer, setServers, setError, setIsSwitchingServer, setSwitchingNotice, setActiveServerIdx]
  )

  const handleManualSwitch = useCallback(() => {
    if (servers.length <= 1) return

    let nextIdx = (activeServerIdx + 1) % servers.length
    for (let step = 1; step < servers.length; step++) {
      const checkIdx = (activeServerIdx + step) % servers.length
      if (servers[checkIdx]?.status !== 'dead') {
        nextIdx = checkIdx
        break
      }
    }

    setActiveServerIdx(nextIdx)
    const targetServer = servers[nextIdx]
    const sName = typeof targetServer === 'object' ? targetServer.name : targetServer
    if (sName) {
      localStorage.setItem('autakimi-anime-preferred-server', sName)
    }
  }, [servers, activeServerIdx, setActiveServerIdx])

  return {
    failoverToNextServer,
    handleManualSwitch
  }
}
