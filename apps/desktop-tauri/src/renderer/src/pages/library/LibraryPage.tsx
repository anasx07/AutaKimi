import { Loader2, Trash2 } from 'lucide-react'
import { normalizeManga } from '@common/utils/mangaNormalizer'
import {
  MediaTabSwitcher,
  MediaGrid,
  MediaGridItem,
  EmptyState,
  MediaCardSkeleton,
  Button,
  Dialog,
  LayoutSwitcher,
  MediaList,
  MediaListItem,
  MobilePage
} from '@renderer/shared/ui'
import {
  useLibraryStore,
  useSettingsStore,
  useUIStore,
  useExtensionStore
} from '@renderer/shared/model'
import { useState } from 'react'
import { useInfiniteScroll } from '@renderer/shared/lib'
import { useQueryClient } from '@tanstack/react-query'
import { DataService } from '@renderer/shared/api'
import { resolveExtensionBadge } from '@common/services/repoIdentity'

import { useInfiniteLibraryItems, mediaKeys } from '@renderer/entities/media/api/useMediaQueries'
import { ContinueWatchingStrip } from './ContinueWatchingStrip'

export default function LibraryPage() {
  const { libraryMediaType: activeTab, setLibraryMediaType: setActiveTab } = useSettingsStore()
  const [isConfirmClearOpen, setIsConfirmClearOpen] = useState(false)
  const queryClient = useQueryClient()
  const { setSelectedManga } = useLibraryStore()
  const { installedExtensions } = useExtensionStore()
  const { viewMode } = useUIStore()
  const { data, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteLibraryItems(activeTab)

  const loadMoreRef = useInfiniteScroll({
    hasNextPage,
    isFetchingNextPage: !!isFetchingNextPage,
    fetchNextPage
  })

  const handleClearLibrary = async () => {
    try {
      await DataService.db.clearLibrary(activeTab)
      queryClient.invalidateQueries({ queryKey: mediaKeys.libraryInfinite(activeTab) })
      queryClient.invalidateQueries({ queryKey: mediaKeys.library(activeTab) })
      setIsConfirmClearOpen(false)
    } catch (error) {
      console.error('Failed to clear library:', error)
    }
  }

  const allManga = data?.pages?.flat() || []

  return (
    <MobilePage
      title="Library"
      subtitle={activeTab === 'anime' ? 'Saved Anime' : 'Saved Manga'}
      actions={
        allManga.length > 0 && (
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 text-muted-foreground hover:text-destructive transition-colors shrink-0"
            onClick={() => setIsConfirmClearOpen(true)}
          >
            <Trash2 className="h-4.5 w-4.5" />
          </Button>
        )
      }
      headerExtra={
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar py-1">
          <div className="flex-1 min-w-fit">
            <MediaTabSwitcher
              activeTab={activeTab === 'manga' ? 'manga' : 'anime'}
              onTabChange={(t) => setActiveTab(t as any)}
            />
          </div>
          <div className="shrink-0">
            <LayoutSwitcher />
          </div>
        </div>
      }
    >
      <div className="relative flex-1 flex flex-col">
        <div className="relative z-10">
          <ContinueWatchingStrip mediaType={activeTab === 'anime' ? 'anime' : 'manga'} />
        </div>
        {isLoading && allManga.length === 0 ? (
          <div className="flex-1 pb-6">
            <MediaGrid mediaType={activeTab}>
              {Array.from({ length: activeTab === 'anime' ? 9 : 15 }).map((_, i) => (
                <MediaCardSkeleton key={i} mediaType={activeTab} />
              ))}
            </MediaGrid>
          </div>
        ) : allManga.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 lg:absolute lg:inset-0 lg:pointer-events-none">
            <EmptyState
              className="lg:pointer-events-auto"
              mascot="searching"
              title={`No ${activeTab} saved`}
              description={`Your ${activeTab} library is empty. Browse sources to discover and add titles to your collection.`}
            />
          </div>
        ) : (
          <div className="pb-6 flex-1">
            {viewMode === 'grid' ? (
              <MediaGrid mediaType={activeTab}>
                {allManga.map((manga, idx) => {
                  const norm = normalizeManga(manga)
                  const src = resolveExtensionBadge(
                    (manga as { pkg?: string }).pkg || (norm as { pkg?: string }).pkg,
                    installedExtensions
                  )
                  return (
                    <MediaGridItem
                      key={norm.id}
                      title={norm.title}
                      coverUrl={norm.coverUrl}
                      mediaType={activeTab}
                      status={norm.status}
                      sourceName={src?.name}
                      sourceColor={src?.color}
                      index={idx}
                      onClick={() =>
                        setSelectedManga({
                          ...manga,
                          mediaType: manga.mediaType || activeTab
                        })
                      }
                    />
                  )
                })}
              </MediaGrid>
            ) : (
              <MediaList>
                {allManga.map((manga, idx) => {
                  const norm = normalizeManga(manga)
                  const src = resolveExtensionBadge(
                    (manga as { pkg?: string }).pkg || (norm as { pkg?: string }).pkg,
                    installedExtensions
                  )
                  return (
                    <MediaListItem
                      key={norm.id}
                      title={norm.title}
                      coverUrl={norm.coverUrl}
                      mediaType={activeTab}
                      status={norm.status}
                      sourceName={src?.name}
                      sourceColor={src?.color}
                      index={idx}
                      onClick={() =>
                        setSelectedManga({
                          ...manga,
                          mediaType: manga.mediaType || activeTab
                        })
                      }
                    />
                  )
                })}
              </MediaList>
            )}
            {/* Intersection Observer Anchor */}
            <div ref={loadMoreRef} className="h-20 flex items-center justify-center mt-6">
              {isFetchingNextPage && (
                <Loader2 className="h-6 w-6 animate-spin text-primary opacity-50" />
              )}
              {!hasNextPage && allManga.length > 0 && (
                <p className="text-xs text-muted-foreground opacity-50 italic">No more items</p>
              )}
            </div>
          </div>
        )}
      </div>

      <Dialog
        isOpen={isConfirmClearOpen}
        onClose={() => setIsConfirmClearOpen(false)}
        title={`Clear ${activeTab === 'anime' ? 'Anime' : 'Manga'} Library?`}
      >
        <div className="space-y-4">
          <p className="text-muted-foreground text-sm">
            Are you sure you want to clear your entire {activeTab} library? This action cannot be
            undone.
          </p>
          <div className="flex gap-3 justify-end w-full">
            <Button variant="outline" onClick={() => setIsConfirmClearOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleClearLibrary}>
              Clear All
            </Button>
          </div>
        </div>
      </Dialog>
    </MobilePage>
  )
}
