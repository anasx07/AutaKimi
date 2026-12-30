import { DataService } from '@renderer/shared/api'
import { useState, useEffect } from 'react'
import { useExtensionStore } from '@renderer/shared/model'
import { sourceService } from '@common/services/source.service'

export interface ExtensionMetadata {
  name: string
  baseUrl: string
  icon?: string
}

export function useExtensionMetadata(pkg: string | null) {
  const [metadata, setMetadata] = useState<ExtensionMetadata | null>(null)
  const [loading, setLoading] = useState(false)
  const domainOverrides = useExtensionStore((s) => s.domainOverrides)

  useEffect(() => {
    let cancelled = false
    const fetchMetadata = async () => {
      if (!pkg) {
        setMetadata(null)
        return
      }
      setLoading(true)
      try {
        const fullPkg = pkg.startsWith('ma.autakimi.extension.')
          ? pkg
          : `ma.autakimi.extension.${pkg}`
        const cleanPkg = pkg.replace(/^ma\.autakimi\.extension\./, '')
        const res =
          (await DataService.db.getExtension(pkg)) ||
          (await DataService.db.getExtension(fullPkg)) ||
          (await DataService.db.getExtension(cleanPkg))
        const override =
          domainOverrides[fullPkg] || domainOverrides[cleanPkg] || domainOverrides[pkg]
        const catalogMeta =
          sourceService.getSource(fullPkg) || sourceService.getSource(cleanPkg)
        const catalogBaseUrl =
          catalogMeta?.baseUrl && /^https?:\/\//i.test(catalogMeta.baseUrl)
            ? catalogMeta.baseUrl
            : ''
        const resolvedBaseUrl = override || catalogBaseUrl || res?.baseUrl || ''

        if (!cancelled && (res || catalogMeta)) {
          setMetadata({
            name: res?.name || catalogMeta?.name || 'Unknown Source',
            baseUrl: resolvedBaseUrl,
            icon: res?.icon || catalogMeta?.icon
          })
        }
      } catch (err) {
        console.error(`[useExtensionMetadata] Failed to fetch for ${pkg}:`, err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchMetadata()
    return () => {
      cancelled = true
    }
  }, [pkg, domainOverrides])

  return { metadata, loading }
}
