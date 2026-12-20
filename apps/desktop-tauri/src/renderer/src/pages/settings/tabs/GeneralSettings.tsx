import { useState, useEffect, useCallback } from 'react'
import {
  Palette,
  Monitor,
  Sparkles,
  Gamepad2,
  ExternalLink,
  RefreshCw
} from 'lucide-react'
import { useSettingsStore } from '@renderer/shared/model'
import { DataService } from '@renderer/shared/api'
import type { DiscordRpcStatus } from '@common/utils/discordPresence'
import { cn } from '@renderer/shared/lib/utils'
import {
  Badge,
  Button,
  Card,
  Input,
  Switch,
  Select,
  SettingsRow,
  SectionHeader
} from '@renderer/shared/ui'
import { PREMIUM_THEMES, ThemeOption } from '@renderer/shared/config/themes'
import {
  STUDIO_PALETTES,
  findMatchingStudioPalette,
  type StudioPalettePreset
} from '@renderer/shared/config/studioPalettes'
import { ThemeCard } from '../components/ThemeCard'
import { PaletteStudioDrawer } from '../components/PaletteStudioDrawer'

interface GeneralSettingsProps {
  onThemeSelect: (opt: ThemeOption) => void
}

export function GeneralSettings({ onThemeSelect }: GeneralSettingsProps): React.JSX.Element {
  const [isStudioOpen, setIsStudioOpen] = useState(false)
  const {
    theme,
    colorTheme,
    customThemeConfig,
    setTheme,
    setColorTheme,
    setCustomThemeConfig,
    displayMode,
    setDisplayMode,
    showNsfw,
    setShowNsfw,
    lockMediaTabs,
    setLockMediaTabs,
    discordRpcEnabled,
    setDiscordRpcEnabled,
    discordRpcClientId,
    setDiscordRpcClientId
  } = useSettingsStore()

  const [rpcClientDraft, setRpcClientDraft] = useState(discordRpcClientId || '')
  const [rpcStatus, setRpcStatus] = useState<DiscordRpcStatus | null>(null)

  useEffect(() => {
    setRpcClientDraft(discordRpcClientId || '')
  }, [discordRpcClientId])

  const refreshRpcStatus = useCallback(async () => {
    try {
      const status = await DataService.discord.getStatus()
      setRpcStatus(status)
    } catch {
      setRpcStatus(null)
    }
  }, [])

  useEffect(() => {
    void refreshRpcStatus()
  }, [discordRpcEnabled, discordRpcClientId, refreshRpcStatus])

  const handleSelect = (opt: ThemeOption) => {
    onThemeSelect(opt)
    if (opt.colorTheme === 'custom') {
      setIsStudioOpen(true)
    }
  }

  const activeStudioPalette =
    colorTheme === 'custom' ? findMatchingStudioPalette(customThemeConfig) : undefined

  const handleSelectStudioPalette = async (preset: StudioPalettePreset): Promise<void> => {
    if (colorTheme !== 'custom') {
      await setColorTheme('custom')
    }
    await setCustomThemeConfig({
      background: preset.background,
      surface: preset.surface,
      foreground: preset.foreground,
      accent: preset.accent
    })
  }

  return (
    <div className="space-y-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <section className="space-y-6">
        <SectionHeader title="Appearance & Theme" icon={Palette}>
          <Button
            variant={theme === 'system' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setTheme('system')}
            className="gap-2 h-8 text-xs font-semibold border-border bg-secondary/50 text-foreground"
          >
            <Monitor className="h-3.5 w-3.5" /> System Sync
          </Button>
        </SectionHeader>

        {/* Studio Palettes Quick Dual-Tone Swatch Strip + Palette Studio Drawer Trigger */}
        <Card className="border-border bg-card divide-y divide-border overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <div className="text-sm font-medium text-foreground">Studio Palettes</div>
              <p className="text-xs text-muted-foreground">
                Curated dark &amp; editorial light palettes with harmonious surfaces.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {STUDIO_PALETTES.map((preset) => {
                const isSelected = activeStudioPalette?.id === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void handleSelectStudioPalette(preset)}
                    title={`${preset.name} — ${preset.subtitle}`}
                    aria-label={`Select ${preset.name} palette`}
                    className={cn(
                      'group relative w-9 h-7 rounded-lg overflow-hidden flex border transition-all duration-150 cursor-pointer',
                      isSelected
                        ? 'ring-2 ring-primary ring-offset-2 ring-offset-card border-white/40 scale-105'
                        : 'border-white/15 opacity-80 hover:opacity-100 hover:scale-105'
                    )}
                  >
                    <span className="w-1/2 h-full" style={{ backgroundColor: preset.background }} />
                    <span className="w-1/2 h-full" style={{ backgroundColor: preset.accent }} />
                  </button>
                )
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsStudioOpen(true)}
            className="w-full flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-secondary/35 transition-colors text-left cursor-pointer"
          >
            <div>
              <div className="text-sm font-medium text-foreground">Palette Studio</div>
              <p className="text-xs text-muted-foreground">
                Live slide-over editor for Base, Surface, Text, Accent &amp; Typography.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border bg-secondary/50 text-xs font-medium text-foreground shrink-0">
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/20"
                  style={{
                    backgroundColor:
                      colorTheme === 'custom'
                        ? customThemeConfig?.background || '#0E0B0D'
                        : '#09090B'
                  }}
                />
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/20"
                  style={{
                    backgroundColor:
                      colorTheme === 'custom'
                        ? customThemeConfig?.surface || '#1B1519'
                        : '#18181B'
                  }}
                />
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/20"
                  style={{
                    backgroundColor:
                      colorTheme === 'custom'
                        ? customThemeConfig?.accent || '#E11D48'
                        : 'hsl(var(--primary))'
                  }}
                />
              </span>
              <span>
                {colorTheme === 'custom'
                  ? activeStudioPalette?.name || 'Custom'
                  : 'Customize'}
              </span>
            </div>
          </button>
        </Card>

        {/* Live Slide-Over Palette Studio Drawer */}
        <PaletteStudioDrawer isOpen={isStudioOpen} onClose={() => setIsStudioOpen(false)} />

        <div className="space-y-4 pt-2">
          <h3 className="text-xs font-semibold flex items-center gap-2 uppercase tracking-[0.14em] text-muted-foreground pl-0.5">
            <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Anime Premium Themes
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {PREMIUM_THEMES.map((opt) => (
              <ThemeCard
                key={opt.id}
                opt={opt}
                isPremium
                isActive={
                  colorTheme !== 'custom' && theme === opt.theme && colorTheme === opt.colorTheme
                }
                onSelect={handleSelect}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="space-y-6">
        <SectionHeader title="Interface & Behavior" icon={Monitor} />
        <Card className="border-border bg-card divide-y divide-border overflow-hidden">
          <SettingsRow
            title="Browse Display Mode"
            description="Default layout for catalog browsing."
          >
            <div className="w-40">
              <Select
                value={displayMode}
                onValueChange={(val) => setDisplayMode(val as 'grid' | 'list')}
                options={[
                  { value: 'grid', label: 'Grid' },
                  { value: 'list', label: 'List' }
                ]}
              />
            </div>
          </SettingsRow>
          <SettingsRow title="Show NSFW Sources" description="Display 18+ extensions and content.">
            <Switch checked={showNsfw} onCheckedChange={setShowNsfw} />
          </SettingsRow>
          <SettingsRow
            title="Lock Media Tabs"
            description="Sync Manga/Anime tab selection across Browse, Library, Downloads, and History."
          >
            <Switch checked={lockMediaTabs} onCheckedChange={setLockMediaTabs} />
          </SettingsRow>
        </Card>
      </section>

      <section className="space-y-6">
        <SectionHeader title="Discord Rich Presence" icon={Gamepad2}>
          <div className="flex items-center gap-2">
            {discordRpcEnabled ? (
              rpcStatus?.connected ? (
                <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 text-[10px]">
                  Connected
                </Badge>
              ) : (
                <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/30 text-[10px]">
                  {rpcStatus?.hasClientId ? 'Waiting for Discord' : 'Client ID Needed'}
                </Badge>
              )
            ) : (
              <Badge variant="secondary" className="text-[10px]">
                Disabled
              </Badge>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void refreshRpcStatus()}
              className="h-8 w-8"
              title="Refresh Discord connection status"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </SectionHeader>
        <Card className="border-border bg-card divide-y divide-border overflow-hidden">
          <SettingsRow
            title="Enable Discord Rich Presence"
            description='Show what you are watching or reading (e.g. "Watching Solo Leveling • Ep 4" or "Reading Vagabond • Ch 120") on your Discord profile.'
          >
            <Switch
              checked={discordRpcEnabled}
              onCheckedChange={async (checked) => {
                await setDiscordRpcEnabled(checked)
                await refreshRpcStatus()
              }}
            />
          </SettingsRow>

          {discordRpcEnabled && (
            <div className="p-6 space-y-4 bg-muted/10">
              <div className="flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
                <div className="flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <label className="text-sm font-bold">Discord Application Client ID</label>
                    <button
                      type="button"
                      onClick={() =>
                        DataService.openExternal('https://discord.com/developers/applications')
                      }
                      className="text-[11px] font-semibold text-primary hover:underline inline-flex items-center gap-1"
                    >
                      Developer Portal <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Create a Discord Application and paste its Application ID here to broadcast live
                    watching &amp; reading activity via Discord Desktop IPC.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={rpcClientDraft}
                    onChange={(e) => setRpcClientDraft(e.target.value)}
                    placeholder="e.g. 1234567890123456789"
                    className="w-56 font-mono text-xs"
                  />
                  <Button
                    size="sm"
                    onClick={async () => {
                      await setDiscordRpcClientId(rpcClientDraft)
                      await refreshRpcStatus()
                    }}
                  >
                    Save
                  </Button>
                </div>
              </div>

              {rpcStatus?.lastError && !rpcStatus.connected && (
                <p className="text-xs text-amber-400 font-medium">{rpcStatus.lastError}</p>
              )}

              <div className="rounded-xl border border-border/70 bg-background/60 px-4 py-3 text-xs text-muted-foreground flex flex-wrap items-center gap-2">
                <span className="font-bold text-foreground">Preview:</span>
                <span className="px-2 py-0.5 rounded bg-secondary font-mono text-[11px] text-foreground">
                  Watching Solo Leveling • Ep 4
                </span>
                <span>or</span>
                <span className="px-2 py-0.5 rounded bg-secondary font-mono text-[11px] text-foreground">
                  Reading Vagabond • Ch 120
                </span>
              </div>
            </div>
          )}
        </Card>
      </section>
    </div>
  )
}
