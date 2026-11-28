import React, { useState, useMemo, useEffect } from 'react'
import { View, ScrollView, TouchableOpacity, Alert, Image } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Stack, router } from 'expo-router'
import { ArrowLeft, ExternalLink, Shield, Code, Heart, Info, GitBranch, RefreshCw, Sparkles, Star, Coffee } from 'lucide-react-native'
import { DataService } from '@renderer/shared/api'
import { getAllReleaseNotesForPlatform } from '@common/config/releaseNotes'
import { DEFAULT_APP_ICON_ID } from '@common/config/appIcons'
import { checkMobileReleaseUpdate } from '../src/mobile/updater.native'
import { getMobileAppIconAsset } from '../src/mobile/appIcon.native'
import { Typography, Card, CardContent, Button } from '../src/native/ui'
import { WhatsNewModal } from '../src/components/WhatsNewModal'
import { useColorScheme } from 'nativewind'

export default function AboutPage(): React.JSX.Element {
  const { colorScheme } = useColorScheme()
  const isDark = colorScheme === 'dark'
  const version = DataService.version
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [whatsNewVisible, setWhatsNewVisible] = useState(false)
  const [appIconId, setAppIconId] = useState<string>(DEFAULT_APP_ICON_ID)
  const mobileNotes = useMemo(() => getAllReleaseNotesForPlatform('mobile'), [])

  useEffect(() => {
    DataService.db
      .getSetting('app_icon')
      .then((val: string | null) => {
        if (val) setAppIconId(val)
      })
      .catch(() => {})
  }, [])

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true)
    try {
      const info = await checkMobileReleaseUpdate()
      if (info.updateAvailable) {
        Alert.alert(
          `Update Available (v${info.latestVersion})`,
          `New release available (current: v${info.currentVersion}).`,
          [
            { text: 'Later', style: 'cancel' },
            {
              text: info.apkDownloadUrl ? 'Download APK' : 'Open Release',
              onPress: () => DataService.openExternal(info.apkDownloadUrl || info.releaseUrl)
            }
          ]
        )
      } else {
        Alert.alert('Up to Date', `You are running the latest version (v${info.currentVersion}).`)
      }
    } catch (e: any) {
      Alert.alert('Update Check Failed', e?.message || 'Could not reach GitHub releases.')
    } finally {
      setCheckingUpdate(false)
    }
  }

  const features = [
    {
      title: 'Extension System',
      description: 'Flexible, sandboxed architecture supporting thousands of manga and anime sources.',
      icon: Code
    },
    {
      title: 'Premium Experience',
      description: 'Optimized image loading, smart infinite scroll, and immersive horizontal/paged modes.',
      icon: Heart
    },
    {
      title: 'Privacy First',
      description: 'No accounts, no tracking, and no telemetry. All your data stays locally on your device.',
      icon: Shield
    }
  ]

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View className="flex-row items-center justify-between px-4 py-3 border-b border-border/40 bg-background">
        <TouchableOpacity onPress={() => router.back()} className="p-2 -ml-2 rounded-xl" activeOpacity={0.7}>
          <ArrowLeft size={22} color={isDark ? '#f4f4f5' : '#09090b'} />
        </TouchableOpacity>
        <Typography variant="h3" className="font-bold text-lg">About</Typography>
        <View className="w-10" />
      </View>

      <ScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Hero */}
        <View className="items-center px-6 pt-10 pb-6">
          <Image
            source={getMobileAppIconAsset(appIconId)}
            style={{ width: 96, height: 96, borderRadius: 48, marginBottom: 24 }}
          />
          <Typography variant="h1" className="font-black text-4xl text-center mb-2">
            AutaKimi
          </Typography>
          <View className="flex-row gap-3 mb-4">
            <View className="bg-primary/20 px-4 py-1 rounded-full">
              <Typography variant="small" className="text-primary font-bold">v{version}</Typography>
            </View>
            <View className="bg-secondary px-4 py-1 rounded-full border border-border">
              <Typography variant="small" className="text-muted-foreground font-medium">Stable Build</Typography>
            </View>
          </View>
          <Typography variant="muted" className="text-center leading-relaxed max-w-sm">
            The ultimate open-source manga & anime experience for mobile. Built for speed, designed for stability, and powered by you.
          </Typography>

          <View className="flex-row flex-wrap justify-center gap-3 mt-6">
            <Button
              title={checkingUpdate ? 'Checking...' : 'Check Update'}
              variant="primary"
              size="sm"
              disabled={checkingUpdate}
              icon={<RefreshCw size={16} color="#fff" />}
              onPress={handleCheckUpdate}
            />
            <Button
              title="What's New"
              variant="outline"
              size="sm"
              icon={<Sparkles size={16} color="#e11d48" />}
              onPress={() => setWhatsNewVisible(true)}
            />
            <Button
              title="Star on GitHub"
              variant="outline"
              size="sm"
              icon={<Star size={16} color="#f59e0b" />}
              onPress={() => DataService.openExternal('https://github.com/anasx07/AutaKimi')}
            />
            <Button
              title="Support on Ko-fi"
              variant="outline"
              size="sm"
              icon={<Coffee size={16} color="#e11d48" />}
              onPress={() => DataService.openExternal('https://ko-fi.com/autakimi/goal?g=0')}
            />
            <Button
              title="GitHub"
              variant="outline"
              size="sm"
              icon={<GitBranch size={16} color="#e11d48" />}
              onPress={() => DataService.openExternal('https://github.com/anasx07/AutaKimi')}
            />
            <Button
              title="Discord"
              variant="outline"
              size="sm"
              icon={<ExternalLink size={16} color="#e11d48" />}
              onPress={() => DataService.openExternal('https://discord.gg/qRbpCusgan')}
            />
          </View>
        </View>

        {/* Features */}
        <View className="px-4 mb-2">
          <View className="flex-row items-center px-2 mb-2">
            <Info size={16} color="#71717a" />
            <Typography variant="small" className="ml-2 font-semibold text-muted-foreground uppercase text-xs tracking-wide">
              Features
            </Typography>
          </View>
          {features.map((feature, idx) => {
            const Icon = feature.icon
            return (
              <Card key={idx} className="mb-3">
                <CardContent className="flex-row items-center gap-4">
                  <View className="w-11 h-11 rounded-xl bg-secondary border border-border items-center justify-center">
                    <Icon size={20} color="#e11d48" />
                  </View>
                  <View className="flex-1">
                    <Typography className="font-semibold text-sm mb-0.5">{feature.title}</Typography>
                    <Typography variant="muted">{feature.description}</Typography>
                  </View>
                </CardContent>
              </Card>
            )
          })}
        </View>

        {/* Info & License */}
        <View className="px-4 mt-4">
          <View className="flex-row items-center px-2 mb-2">
            <Shield size={16} color="#71717a" />
            <Typography variant="small" className="ml-2 font-semibold text-muted-foreground uppercase text-xs tracking-wide">
              Project
            </Typography>
          </View>
          <Card className="mb-3">
            <CardContent>
              <Typography variant="muted" className="leading-relaxed mb-4">
                AutaKimi is a community-driven project dedicated to creating the most stable and performant platform for digital media consumption. We focus on lightweight architecture and extensible design.
              </Typography>
              <View className="flex-row justify-between items-center pt-3 border-t border-border">
                <Typography variant="small" className="text-muted-foreground">MIT LICENSE</Typography>
                <TouchableOpacity onPress={() => DataService.openExternal('https://github.com/anasx07/AutaKimi/blob/main/LICENSE')}>
                  <Typography variant="small" className="text-primary font-bold">Read Terms</Typography>
                </TouchableOpacity>
              </View>
            </CardContent>
          </Card>
          <Typography variant="small" className="text-center text-muted-foreground mt-6 opacity-50">
            Development Team — Codixy Contributors lead by @anasx07
          </Typography>
        </View>
      </ScrollView>

      <WhatsNewModal
        visible={whatsNewVisible}
        onClose={() => setWhatsNewVisible(false)}
        notes={mobileNotes}
        currentVersion={version}
        mode="history"
      />
    </SafeAreaView>
  )
}
