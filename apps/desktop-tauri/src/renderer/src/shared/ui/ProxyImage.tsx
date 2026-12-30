import { useEffect, useState, type ImgHTMLAttributes } from 'react'
import { buildTauriProxyUrl } from '@renderer/shared/platform/tauri-bridge'

export function resolveCoverProxyUrl(src: string, refererHint?: string | null): string | null {
  if (!src.startsWith('http://') && !src.startsWith('https://')) return null
  const candidate = refererHint || src
  let referer = candidate
  try {
    referer = `${new URL(candidate).origin}/`
  } catch {
    referer = candidate
  }
  return buildTauriProxyUrl('img', src, referer)
}

export interface ProxyImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null
  refererHint?: string | null
  onFinalError?: () => void
}

/**
 * Renders a remote image directly first (zero proxy overhead for normal hosts),
 * and automatically falls back once to the local Tauri image proxy (which replays
 * cached CF cookies, captured WebView2 User-Agent, and Referer) on error.
 */
export function ProxyImage({
  src,
  refererHint,
  onFinalError,
  onError,
  ...props
}: ProxyImageProps) {
  const [useProxy, setUseProxy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setUseProxy(false)
    setFailed(false)
  }, [src])

  if (!src || failed) return null

  const proxyUrl = useProxy ? resolveCoverProxyUrl(src, refererHint) : null
  const activeSrc = proxyUrl || src

  return (
    <img
      {...props}
      src={activeSrc}
      onError={(e) => {
        if (!useProxy && resolveCoverProxyUrl(src, refererHint)) {
          setUseProxy(true)
          return
        }
        setFailed(true)
        onError?.(e)
        onFinalError?.()
      }}
    />
  )
}
