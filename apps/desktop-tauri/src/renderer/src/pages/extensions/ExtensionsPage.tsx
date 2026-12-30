import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Package,
  Globe,
  Star,
  RefreshCw,
  Loader2,
  Check,
  ChevronDown,
  ShieldCheck,
  ShieldAlert,
  ArrowUpDown,
  X,
  Search as SearchIcon
} from 'lucide-react'
import GlobalSearch from '@renderer/widgets/global-search/GlobalSearch'
import { useExtensionStore, useSettingsStore, ExtensionMetadata } from '@renderer/shared/model'
import { DataService } from '@renderer/shared/api'
import { Button, Input, Card, Badge, MobilePage, Sheet, Checkbox } from '@renderer/shared/ui'
import { cn } from '@renderer/shared/lib/utils'
import { getFlagEmoji, LANGUAGE_NAMES, isAnimeExtension } from '@renderer/shared/lib/constants'
import { isMobile } from '@renderer/shared/platform'
import { motion, AnimatePresence } from 'framer-motion'
import {
  useExtensionsCatalog,
  useExtensionUpdates,
  useInstallExtension,
  useBulkUpdate
} from '@renderer/entities/extension/api/useExtensionQueries'
import { findInstalledMatch, resolveInstallPayload } from '@renderer/entities/extension/lib/updates'
import { extractBasePkg, getRepoMeta, normalizeRepoKey } from '@common/services/repoIdentity'
import { getExtensionStatus, isFullySupported } from '@renderer/shared/api/sources'

export interface ExtensionsPageProps {
  filterType?: 'manga' | 'anime'
  hideHeader?: boolean
  hideSubTabs?: boolean
  forcedSubTab?: 'catalog' | 'updates'
}

export default function ExtensionsPage({
  filterType,
  hideHeader = false,
  hideSubTabs = false,
  forcedSubTab
}: ExtensionsPageProps = {}): React.JSX.Element {
  const navigate = useNavigate()
  const mobile = isMobile()
  const {
    installedExtensions,
    pinnedExtensions,
    togglePin,
    uninstallExtension,
    extensionSortBy,
    extensionSortOrder,
    setExtensionSortOrder,
    installingPkgs
  } = useExtensionStore()

  // --- React Query Data ---
  const {
    data: catalog = [],
    isLoading: catalogLoading,
    refetch: refreshCatalog,
    isRefetching
  } = useExtensionsCatalog()
  const { data: updates = [] } = useExtensionUpdates()
  const installMutation = useInstallExtension()
  const bulkUpdateMutation = useBulkUpdate()

  // --- UI State & Persistent Settings ---
  const [internalSubTab, setActiveSubTab] = useState<'catalog' | 'updates' | 'global'>('catalog')
  const activeSubTab = forcedSubTab ?? internalSubTab
  const {
    showNsfw,
    setShowNsfw,
    selectedLangs = ['all'],
    setSelectedLangs,
    setBrowseSection
  } = useSettingsStore()
  const [isLangModalOpen, setIsLangModalOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false)
  const [updateCheckMessage, setUpdateCheckMessage] = useState<string | null>(null)

  const handleCheckForUpdates = async (): Promise<void> => {
    if (isCheckingUpdates) return
    setIsCheckingUpdates(true)
    setUpdateCheckMessage(null)
    try {
      try {
        await DataService.sources.refreshAll()
      } catch {}
      await refreshCatalog()
      setUpdateCheckMessage('Catalog refreshed just now.')
    } finally {
      setIsCheckingUpdates(false)
    }
  }

  const toggleLang = (lang: string): void => {
    if (lang === 'all') {
      setSelectedLangs(['all'])
    } else {
      const current =
        Array.isArray(selectedLangs) && selectedLangs.length > 0 ? selectedLangs : ['all']
      const next = current.includes('all')
        ? [lang]
        : current.includes(lang)
          ? current.filter((l) => l !== lang)
          : [...current, lang]
      setSelectedLangs(next.length === 0 ? ['all'] : next)
    }
  }

  // --- Filtering Logic ---
  const baseFiltered = useMemo(() => {
    let sourceSet: ExtensionMetadata[] = []
    if (activeSubTab === 'catalog') sourceSet = catalog || []
    else if (activeSubTab === 'updates') sourceSet = updates || []

    let filtered = (sourceSet || [])
      .filter((ext) => ext && ext.pkg)
      .filter((ext) => {
        if (!filterType) return true
        const isAnime = isAnimeExtension(ext)
        return filterType === 'anime' ? isAnime : !isAnime
      })
      .filter((ext) => {
        if (!searchQuery) return true
        const lowQuery = searchQuery.toLowerCase()
        const nameMatch = ext.name ? ext.name.toLowerCase().includes(lowQuery) : false
        const pkgMatch = ext.pkg ? ext.pkg.toLowerCase().includes(lowQuery) : false
        return nameMatch || pkgMatch
      })
      .filter((ext) => showNsfw || !ext.nsfw)

    const activeLangs =
      Array.isArray(selectedLangs) && selectedLangs.length > 0 ? selectedLangs : ['all']
    if (!activeLangs.includes('all')) {
      const normalizedLangs = activeLangs.map((l) => l.toLowerCase())
      filtered = filtered.filter(
        (ext) => ext && ext.lang && normalizedLangs.includes(ext.lang.toLowerCase())
      )
    }

    return filtered
  }, [
    activeSubTab,
    catalog,
    updates,
    searchQuery,
    showNsfw,
    selectedLangs,
    filterType
  ])

  const filteredData = useMemo(() => {
    return [...(baseFiltered || [])].sort((a, b) => {
      if (!a || !b) return 0

      if (extensionSortBy === 'supported') {
        const aSupp = isFullySupported(a) ? 1 : 0
        const bSupp = isFullySupported(b) ? 1 : 0
        if (aSupp !== bSupp) return extensionSortOrder === 'asc' ? bSupp - aSupp : aSupp - bSupp
      }

      if (extensionSortBy === 'installed') {
        const aInst = (installedExtensions || []).some((i) => i && i.pkg === a.pkg) ? 1 : 0
        const bInst = (installedExtensions || []).some((i) => i && i.pkg === b.pkg) ? 1 : 0
        if (aInst !== bInst) return extensionSortOrder === 'asc' ? bInst - aInst : aInst - bInst
      }

      const aName = a.name || ''
      const bName = b.name || ''
      return extensionSortOrder === 'asc' ? aName.localeCompare(bName) : bName.localeCompare(aName)
    })
  }, [
    baseFiltered,
    extensionSortBy,
    extensionSortOrder,
    installedExtensions
  ])

  // --- Components ---
  const LanguageFilter = (): React.JSX.Element => {
    const langs = Object.keys(LANGUAGE_NAMES)
    const activeLangs =
      Array.isArray(selectedLangs) && selectedLangs.length > 0 ? selectedLangs : ['all']

    const triggerLabel = activeLangs.includes('all')
      ? 'All Languages'
      : activeLangs.length === 1
        ? LANGUAGE_NAMES[activeLangs[0]] || activeLangs[0]
        : `Languages (${activeLangs.length})`

    if (!mobile) {
      return (
        <div className="relative group min-w-[200px]">
          <div
            className={cn(
              'flex h-11 w-full items-center justify-between rounded-xl border border-border/40 bg-card/40 px-3 py-2 text-sm cursor-pointer hover:bg-accent/50 transition-all',
              !activeLangs.includes('all') && 'border-primary/50 ring-2 ring-primary/5'
            )}
            onClick={() => setIsLangModalOpen(!isLangModalOpen)}
          >
            <div className="flex items-center gap-2 truncate">
              <Globe
                className={cn(
                  'h-4 w-4 shrink-0',
                  !activeLangs.includes('all') ? 'text-primary' : 'text-muted-foreground'
                )}
              />
              <span className="truncate font-semibold text-xs tracking-wide">{triggerLabel}</span>
            </div>
            <ChevronDown
              className={cn(
                'h-4 w-4 opacity-50 transition-transform duration-200',
                isLangModalOpen && 'rotate-180'
              )}
            />
          </div>

          {isLangModalOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setIsLangModalOpen(false)} />
              <div
                className="absolute top-full z-50 mt-1 w-full max-h-[300px] overflow-y-auto rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl animate-in fade-in slide-in-from-top-1 duration-150 p-2 custom-scrollbar"
                onClick={(e) => e.stopPropagation()}
              >
                {langs.map((lang) => {
                  const isSelected = activeLangs.includes(lang)
                  return (
                    <div
                      key={lang}
                      className={cn(
                        'flex items-center justify-between w-full px-2 py-2 rounded-lg text-sm cursor-pointer hover:bg-accent hover:text-accent-foreground transition-colors mb-0.5',
                        isSelected && 'bg-primary/10 text-primary font-medium'
                      )}
                      onClick={() => toggleLang(lang)}
                    >
                      <div className="flex items-center gap-2 overflow-hidden">
                        <span className="shrink-0">{getFlagEmoji(lang)}</span>
                        <span className="truncate">{LANGUAGE_NAMES[lang]}</span>
                      </div>
                      {isSelected && <Check className="h-4 w-4" />}
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )
    }

    return (
      <>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setIsLangModalOpen(true)}
          className={cn(
            'h-11 rounded-xl border-border/40 whitespace-nowrap gap-2 bg-card/40 px-4',
            !activeLangs.includes('all') && 'border-primary/50 bg-primary/5 text-primary'
          )}
        >
          <Globe className="h-4 w-4" />
          <span className="text-[10px] font-bold uppercase tracking-wider">{triggerLabel}</span>
        </Button>

        <Sheet
          isOpen={isLangModalOpen}
          onClose={() => setIsLangModalOpen(false)}
          title="Select Languages"
          className="max-w-xs"
        >
          <div className="space-y-1 pb-10">
            {langs.map((lang) => (
              <div
                key={lang}
                className={cn(
                  'flex items-center justify-between p-3 rounded-xl transition-all cursor-pointer border border-transparent',
                  activeLangs.includes(lang)
                    ? 'bg-primary/10 border-primary/20'
                    : 'hover:bg-secondary/50'
                )}
                onClick={() => toggleLang(lang)}
              >
                <div className="flex items-center gap-3">
                  <span className="text-xl">{getFlagEmoji(lang)}</span>
                  <div>
                    <div className="text-sm font-semibold">{LANGUAGE_NAMES[lang]}</div>
                    <div className="text-[10px] uppercase tracking-wider opacity-60 font-bold">
                      {lang}
                    </div>
                  </div>
                </div>
                <Checkbox
                  checked={activeLangs.includes(lang)}
                  onCheckedChange={() => toggleLang(lang)}
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            ))}
          </div>
        </Sheet>
      </>
    )
  }

  const updatesCount = useMemo(() => {
    return (updates || []).filter((ext) =>
      filterType === 'anime'
        ? isAnimeExtension(ext)
        : filterType === 'manga'
          ? !isAnimeExtension(ext)
          : true
    ).length
  }, [updates, filterType])

  const availableCount = useMemo(() => {
    return (catalog || []).filter((ext) =>
      filterType === 'anime'
        ? isAnimeExtension(ext)
        : filterType === 'manga'
          ? !isAnimeExtension(ext)
          : true
    ).length
  }, [catalog, filterType])

  const ExtensionCard = ({ ext }: { ext: ExtensionMetadata }): React.JSX.Element => {
    const [imgFailed, setImgFailed] = useState(false)
    if (!ext) return <div />
    const installedMatch = findInstalledMatch(ext, installedExtensions || [])
    const isInstalled = !!installedMatch
    const actionPkg = installedMatch?.pkg || ext.pkg
    const plannedInstall = resolveInstallPayload(ext, installedExtensions || [])
    const isPinned = (pinnedExtensions || []).includes(actionPkg)
    const isInstalling =
      installingPkgs?.has?.(actionPkg) || installingPkgs?.has?.(plannedInstall.pkg) || false
    const extRepoKey = normalizeRepoKey(ext.repoUrl)
    const updateAvailable = (updates || []).some(
      (u) =>
        u &&
        (installedMatch
          ? u.pkg === installedMatch.pkg
          : extractBasePkg(u.pkg) === extractBasePkg(ext.pkg) &&
            (!extRepoKey || normalizeRepoKey(u.repoUrl) === extRepoKey))
    )
    const hasRepo = !!ext.repoUrl && ext.repoUrl !== 'remote' && ext.repoUrl !== 'local'
    const repoMeta = hasRepo ? getRepoMeta(ext.repoUrl, ext.repoName) : null
    const repoColor = ext.repoColor || repoMeta?.repoColor
    const repoName = ext.repoName || repoMeta?.repoName
    const iconUrl =
      typeof ext.icon === 'string' && ext.icon.startsWith('http')
        ? ext.icon
        : DataService.getExtensionIcon(extractBasePkg(ext.pkg || ''))

    const handleBrowse = (): void => {
      navigate(`/browse/${actionPkg}`)
    }

    return (
      <div className="p-2">
        <Card
          onClick={() => isInstalled && !isInstalling && handleBrowse()}
          style={repoColor ? { borderLeftWidth: 3, borderLeftColor: repoColor } : undefined}
          className={cn(
            'group relative flex flex-col h-full bg-card border-border hover:border-primary/40 transition-colors duration-150 rounded-xl overflow-hidden',
            isInstalled && !isInstalling && 'cursor-pointer hover:bg-secondary/20',
            isPinned && 'ring-1 ring-primary/30'
          )}
        >
          <div className="p-4 flex gap-3.5 items-start">
            <div className="relative shrink-0">
              <div className="w-12 h-12 rounded-xl bg-secondary/50 border border-border overflow-hidden flex items-center justify-center p-1.5">
                {imgFailed ? (
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground select-none">
                    {(ext.name || '?').slice(0, 2)}
                  </span>
                ) : (
                  <img
                    src={iconUrl}
                    alt={ext.name}
                    className="w-full h-full object-contain"
                    onError={() => setImgFailed(true)}
                  />
                )}
              </div>
              {isInstalled && (
                <div className="absolute -bottom-1 -right-1 bg-emerald-500 text-white rounded-full p-0.5 border-2 border-card">
                  <ShieldCheck className="w-3 h-3" />
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-1">
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3 className="font-semibold text-sm truncate group-hover:text-primary transition-colors">
                      {ext.name}
                    </h3>
                    {(() => {
                      const st = getExtensionStatus(ext)
                      if (st === 'supported') {
                        return (
                          <Badge
                            variant="secondary"
                            className="text-[10px] px-1.5 h-4 bg-emerald-500/10 text-emerald-500 border-emerald-500/20 font-medium shrink-0"
                          >
                            Supported
                          </Badge>
                        )
                      }
                      if (st === 'broken') {
                        return (
                          <Badge
                            variant="secondary"
                            className="text-[10px] px-1.5 h-4 bg-rose-500/10 text-rose-500 border-rose-500/20 font-medium shrink-0"
                          >
                            Broken
                          </Badge>
                        )
                      }
                      return (
                        <Badge
                          variant="secondary"
                          className="text-[10px] px-1.5 h-4 bg-amber-500/10 text-amber-500 border-amber-500/20 font-medium shrink-0"
                        >
                          Partial
                        </Badge>
                      )
                    })()}
                    {Boolean((ext as { recommended?: boolean }).recommended) && (
                      <Badge
                        variant="default"
                        className="bg-primary text-[10px] h-4 px-1.5 font-medium shrink-0"
                      >
                        Recommended
                      </Badge>
                    )}
                  </div>
                </div>
                {Boolean(ext.nsfw) && (
                  <Badge
                    variant="outline"
                    className="bg-destructive/10 text-destructive border-destructive/20 text-[8px] h-4 px-1 uppercase font-black shrink-0"
                  >
                    NSFW
                  </Badge>
                )}
              </div>

              <div className="flex items-center flex-wrap gap-1.5 mt-1">
                <Badge
                  variant="secondary"
                  className="text-[9px] h-4 px-1.5 font-bold uppercase tracking-wider bg-secondary/50"
                >
                  {ext.lang}
                </Badge>
                {repoName && repoColor && (
                  <Badge
                    variant="outline"
                    style={{
                      backgroundColor: `${repoColor}1a`,
                      color: repoColor,
                      borderColor: `${repoColor}40`
                    }}
                    className="text-[9px] h-4 px-1.5 font-bold tracking-tight"
                  >
                    {repoName}
                  </Badge>
                )}
                <span className="text-[10px] text-muted-foreground font-medium opacity-70">
                  {updateAvailable && installedMatch?.version
                    ? `v${installedMatch.version} → v${ext.version}`
                    : installedMatch?.version
                      ? `v${installedMatch.version}`
                      : `v${ext.version}`}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-auto px-4 pb-4 pt-2 border-t border-border/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {isInstalled && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    togglePin(actionPkg)
                  }}
                  className={cn(
                    'h-8 w-8 p-0 rounded-xl transition-all',
                    isPinned
                      ? 'text-primary bg-primary/10'
                      : 'text-muted-foreground hover:bg-secondary'
                  )}
                >
                  <Star className={cn('h-4 w-4', isPinned && 'fill-current')} />
                </Button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {(!isInstalled || updateAvailable) && (
                <Button
                  size="sm"
                  disabled={isInstalling}
                  variant="primary"
                  onClick={(e) => {
                    e.stopPropagation()
                    installMutation.mutate(ext)
                  }}
                  className={cn(
                    'h-8 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all duration-200',
                    updateAvailable
                      ? 'bg-primary shadow-lg shadow-primary/20 animate-pulse hover:animate-none hover:brightness-110 hover:scale-[1.04] hover:shadow-xl hover:shadow-primary/35 active:scale-[0.97]'
                      : 'hover:brightness-110 hover:scale-[1.03] active:scale-[0.97]'
                  )}
                >
                  {isInstalling ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : updateAvailable ? (
                    'Update'
                  ) : (
                    'Install'
                  )}
                </Button>
              )}
              {isInstalled && (
                <Button
                  size="sm"
                  disabled={isInstalling}
                  variant="secondary"
                  onClick={(e) => {
                    e.stopPropagation()
                    uninstallExtension(actionPkg)
                  }}
                  className="h-8 px-4 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:bg-destructive/10 hover:text-destructive hover:border-destructive/20"
                >
                  Uninstall
                </Button>
              )}
            </div>
          </div>
        </Card>
      </div>
    )
  }

  const headerExtraContent = (
    <div className="space-y-4">
      {/* Main Tabs (hidden when BrowseIndexPage renders the unified flat tab bar) */}
      {!hideSubTabs && (
        <div className="flex bg-secondary/30 p-1 rounded-2xl border border-border/40 overflow-x-auto no-scrollbar relative w-fit">
          {[
            {
              id: 'catalog',
              label: 'Available',
              icon: Globe,
              count: availableCount
            },
            {
              id: 'updates',
              label: 'Updates',
              icon: RefreshCw,
              count: updatesCount,
              highlight: updatesCount > 0
            }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id as any)}
              className={cn(
                'flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold transition-all min-w-fit relative z-10',
                activeSubTab === tab.id
                  ? 'text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {activeSubTab === tab.id && (
                <motion.div
                  layoutId="activeTab"
                  className="absolute inset-0 bg-background shadow-md ring-1 ring-border/20 rounded-xl z-[-1]"
                  transition={{ type: 'spring', bounce: 0.2, duration: 0.6 }}
                />
              )}
              <tab.icon
                className={cn('h-3.5 w-3.5', tab.highlight && 'text-primary animate-pulse')}
              />
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <Badge
                  variant={tab.highlight ? 'default' : 'secondary'}
                  className="h-4 min-w-[18px] px-1 text-[9px]"
                >
                  {tab.count}
                </Badge>
              )}
            </button>
          ))}
        </div>
      )}

      {activeSubTab !== 'global' && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col md:flex-row gap-3"
        >
          <div className="relative flex-1 group">
            <SearchIcon className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
            <Input
              className="pl-9 pr-4 h-11 bg-card/40 border-border/40 focus:border-primary/50 focus:ring-4 focus:ring-primary/5 transition-all rounded-xl text-sm"
              placeholder={
                activeSubTab === 'catalog' ? 'Search available extensions...' : 'Search updates...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-3 p-1 hover:bg-secondary rounded-md text-muted-foreground hover:text-foreground transition-all animate-in zoom-in duration-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <LanguageFilter />

            <Button
              variant={showNsfw ? 'secondary' : 'outline'}
              onClick={() => setShowNsfw(!showNsfw)}
              className={cn(
                'h-11 px-4 rounded-xl border-border/40 transition-all font-bold text-[10px] uppercase tracking-wider bg-card/40',
                showNsfw && 'bg-destructive/10 text-destructive border-destructive/20'
              )}
            >
              {showNsfw ? (
                <ShieldAlert className="w-4 h-4 mr-2" />
              ) : (
                <ShieldCheck className="w-4 h-4 mr-2" />
              )}
              18+
            </Button>

            <Button
              variant={extensionSortBy !== 'name' ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setExtensionSortOrder(extensionSortOrder === 'asc' ? 'desc' : 'asc')}
              className={cn(
                'h-11 px-4 rounded-xl border-border/40 transition-all flex items-center gap-2 bg-card/40',
                extensionSortBy !== 'name' && 'border-primary/50 bg-primary/5'
              )}
            >
              <ArrowUpDown
                className={cn(
                  'w-4 h-4 transition-transform',
                  extensionSortOrder === 'desc' && 'rotate-180'
                )}
              />
              <span className="font-semibold text-xs transition-all uppercase tracking-wider">
                {mobile ? '' : 'Sort'}
              </span>
            </Button>
          </div>
        </motion.div>
      )}

      {activeSubTab === 'updates' && (
        <div className="flex flex-col sm:flex-row gap-2.5">
          {updatesCount > 0 && (
            <Button
              size="sm"
              onClick={() =>
                bulkUpdateMutation.mutate(
                  (updates || []).filter(
                    (u) => ((u as { type?: string })?.type || 'manga') === filterType
                  )
                )
              }
              disabled={bulkUpdateMutation.isPending}
              className="flex-1 h-11 rounded-xl bg-primary shadow-lg shadow-primary/20 text-[10px] font-black uppercase tracking-widest gap-2"
            >
              {bulkUpdateMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              Update All {updatesCount} extensions
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleCheckForUpdates()}
            disabled={isCheckingUpdates || isRefetching}
            className={cn(
              'h-11 rounded-xl text-[10px] font-black uppercase tracking-widest gap-2 border-border bg-card/50 hover:bg-secondary/60',
              updatesCount === 0 && 'w-full'
            )}
          >
            <RefreshCw
              className={cn('w-4 h-4', (isCheckingUpdates || isRefetching) && 'animate-spin')}
            />
            {isCheckingUpdates || isRefetching ? 'Checking for updates...' : 'Check for Updates'}
          </Button>
        </div>
      )}
    </div>
  )

  const bodyContent = (
    <div
      className={cn(
        'flex-1 min-h-0 flex flex-col -mb-4',
        activeSubTab === 'global' && 'overflow-y-auto custom-scrollbar'
      )}
    >
      {activeSubTab === 'global' ? (
        <GlobalSearch />
      ) : catalogLoading || (isRefetching && (!catalog || catalog.length === 0)) ? (
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 9 }).map((_, i) => (
            <div
              key={i}
              className="animate-in fade-in duration-500"
              style={{ animationDelay: `${i * 100}ms` }}
            >
              <Card className="h-40 bg-card/40 border-border/40 flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-primary/30" />
              </Card>
            </div>
          ))}
        </div>
      ) : (filteredData || []).length === 0 ? (
        (catalog || []).length === 0 && !searchQuery ? (
          <div className="flex flex-col items-center justify-center py-20 text-center space-y-4 animate-in fade-in duration-500">
            <div className="w-20 h-20 rounded-3xl bg-primary/10 flex items-center justify-center ring-2 ring-primary/20">
              <Globe className="h-10 w-10 text-primary" />
            </div>
            <div className="space-y-1.5 max-w-sm">
              <h3 className="text-xl font-bold tracking-tight">No Repositories Configured</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Add an extension repository to automatically discover and install thousands of manga
                and anime sources.
              </p>
            </div>
            <Button
              className="rounded-xl px-6 bg-primary font-bold gap-2 shadow-lg shadow-primary/20"
              onClick={() => setBrowseSection('repositories')}
            >
              <Globe className="h-4 w-4" />
              Configure Repositories
            </Button>
          </div>
        ) : activeSubTab === 'updates' && !searchQuery ? (
          <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
            <div className="w-20 h-20 rounded-3xl bg-emerald-500/10 flex items-center justify-center ring-2 ring-emerald-500/20">
              <Check className="h-10 w-10 text-emerald-500" />
            </div>
            <div className="space-y-1">
              <h3 className="text-xl font-bold tracking-tight">All Extensions Are Up To Date</h3>
              <p className="text-sm text-muted-foreground max-w-xs">
                {updateCheckMessage ||
                  'Updates are checked automatically on launch. Click below to check again anytime.'}
              </p>
            </div>
            <Button
              variant="outline"
              className="rounded-xl px-6 gap-2"
              disabled={isCheckingUpdates || isRefetching}
              onClick={() => void handleCheckForUpdates()}
            >
              <RefreshCw
                className={cn('h-4 w-4', (isCheckingUpdates || isRefetching) && 'animate-spin')}
              />
              {isCheckingUpdates || isRefetching ? 'Checking...' : 'Check for Updates'}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
            <div className="w-20 h-20 rounded-3xl bg-secondary/30 flex items-center justify-center ring-2 ring-border/10">
              <Package className="h-10 w-10 text-muted-foreground/40" />
            </div>
            <div className="space-y-1">
              <h3 className="text-xl font-bold tracking-tight">No Extensions Found</h3>
              <p className="text-sm text-muted-foreground max-w-xs">
                {searchQuery
                  ? `No results match "${searchQuery}"`
                  : 'Try changing your filters or checking your connection.'}
              </p>
            </div>
            <Button
              variant="outline"
              className="rounded-xl px-8"
              onClick={() => {
                setSearchQuery('')
                setSelectedLangs(['all'])
              }}
            >
              Clear All Filters
            </Button>
          </div>
        )
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 py-4">
            {(filteredData || []).map((ext) =>
              ext && ext.pkg ? (
                <ExtensionCard
                  key={ext.catalogKey || `${ext.repoUrl || 'default'}::${ext.pkg}`}
                  ext={ext}
                />
              ) : null
            )}
          </div>
          <div className="h-24" />
        </div>
      )}
    </div>
  )

  if (hideHeader) {
    return (
      <div className="flex-1 min-h-0 flex flex-col space-y-4">
        {headerExtraContent}
        {bodyContent}
      </div>
    )
  }

  return (
    <AnimatePresence>
      <MobilePage
        scrollable={false}
        title="Extensions"
        subtitle={`${(catalog || []).length} Sources Available`}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={isRefetching}
              onClick={async () => {
                try {
                  await DataService.sources.refreshAll()
                } catch {}
                refreshCatalog()
              }}
              className="h-10 w-10 p-0 rounded-xl hover:bg-secondary transition-all"
            >
              <RefreshCw
                className={cn('h-4 w-4 text-muted-foreground', isRefetching && 'animate-spin')}
              />
            </Button>
            <Button
              variant={activeSubTab === 'global' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setActiveSubTab(activeSubTab === 'global' ? 'catalog' : 'global')}
              className={cn(
                'h-10 w-10 p-0 rounded-xl transition-all relative group',
                activeSubTab === 'global' && 'bg-primary/10 text-primary'
              )}
              title="Global Search"
            >
              <div className="relative flex items-center justify-center">
                <Globe
                  className={cn(
                    'h-4 w-4 transition-all',
                    activeSubTab === 'global' ? 'text-primary' : 'text-muted-foreground'
                  )}
                />
                <div
                  className={cn(
                    'absolute -bottom-1 -right-1 p-0.5 rounded-full transition-all border-2 border-background',
                    activeSubTab === 'global'
                      ? 'bg-primary text-white'
                      : 'bg-secondary text-muted-foreground'
                  )}
                >
                  <SearchIcon className="h-2 w-2" strokeWidth={3} />
                </div>
              </div>
            </Button>
          </div>
        }
        headerExtra={headerExtraContent}
      >
        {bodyContent}
      </MobilePage>
    </AnimatePresence>
  )
}
