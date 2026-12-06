import { useEffect, useState, useRef, useCallback } from 'react'
import { View, TouchableOpacity, Alert, NativeModules, Platform } from 'react-native'
import { Stack, router } from 'expo-router'
import { WebView } from 'react-native-webview'
import { CfBypassFlow, DEFAULT_MOBILE_USER_AGENT } from '../src/mobile/cf-cookies'
import { Typography, Button } from '@mobile/native/ui';
import { ArrowLeft, Shield, ShieldCheck, AlertTriangle } from 'lucide-react-native'

async function getNativeCookies(targetUrl: string): Promise<Record<string, any> | null> {
  const hasNativeModule =
    (Platform.OS === 'android' && Boolean(NativeModules.RNCookieManagerAndroid)) ||
    (Platform.OS === 'ios' && Boolean(NativeModules.RNCookieManagerIOS))
  if (!hasNativeModule) return null
  try {
    // Lazy require avoids crashing Expo Go when native @react-native-cookies module isn't linked
    const mod = require('@react-native-cookies/cookies')
    const CookieManager = mod?.default || mod
    if (CookieManager?.get) {
      return await CookieManager.get(targetUrl, true)
    }
  } catch {
    // Ignore and fall back to WebView document.cookie extraction
  }
  return null
}

const CF_CHECK_JS = `
  (function() {
    try {
      var cookies = document.cookie.split(';').map(c => c.trim());
      var cfCookie = cookies.find(c => c.startsWith('cf_clearance='));
      if (cfCookie) {
        var value = cfCookie.substring('cf_clearance='.length);
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'cf_cookie', value: value }));
      }
    } catch(e) {}
    setTimeout(function() {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ping' }));
    }, 2000);
  })();
`

function serializeCookies(cookies: Record<string, any>): string {
  const pairs: string[] = []
  for (const [key, entry] of Object.entries(cookies)) {
    const val = typeof entry === 'object' && entry !== null ? entry.value : entry
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      pairs.push(`${key}=${val}`)
    }
  }
  return pairs.join('; ')
}

export default function CfBypassScreen() {
  const webViewRef = useRef<any>(null)
  const [status, setStatus] = useState<'loading' | 'waiting' | 'solved' | 'error'>('loading')
  const [url, setUrl] = useState('')

  useEffect(() => {
    if (CfBypassFlow.pendingUrl) {
      setUrl(CfBypassFlow.pendingUrl)
      setStatus('loading')
    } else {
      setStatus('error')
    }

    return () => {
      // If screen is dismissed without solving, cancel pending flow
      CfBypassFlow.cancel()
    }
  }, [])

  useEffect(() => {
    if (!url || status !== 'loading') return
    const timer = setTimeout(() => setStatus('waiting'), 3000)
    return () => clearTimeout(timer)
  }, [url, status])

  const checkCookies = useCallback(async () => {
    if (!url || status === 'solved') return false
    try {
      const cookies = await getNativeCookies(url)
      if (cookies) {
        const cfEntry = cookies['cf_clearance']
        const cfValue = typeof cfEntry === 'object' && cfEntry !== null ? cfEntry?.value : cfEntry
        if (cfValue) {
          const cookieJar = serializeCookies(cookies) || `cf_clearance=${cfValue}`
          console.log('[CfBypass] Resolved full cookie jar via native CookieManager:', cookieJar.slice(0, 30) + '...')
          setStatus('solved')
          CfBypassFlow.complete(cookieJar, url)
          setTimeout(() => {
            if (router.canGoBack()) router.back()
          }, 1500)
          return true
        }
      }
    } catch (e) {
      console.warn('[CfBypass] getNativeCookies error:', e)
    }
    return false
  }, [url, status])

  useEffect(() => {
    if (!url || status === 'solved' || status === 'error') return
    const interval = setInterval(async () => {
      const solved = await checkCookies()
      if (solved) {
        clearInterval(interval)
      }
    }, 1200)

    return () => clearInterval(interval)
  }, [url, status, checkCookies])

  const handleMessage = async (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data)
      if (data.type === 'cf_cookie' && data.value && status !== 'solved') {
        let cookieJar = `cf_clearance=${data.value}`
        try {
          const cookies = await getNativeCookies(url)
          if (cookies) {
            const serialized = serializeCookies(cookies)
            if (serialized) {
              cookieJar = serialized
            }
          }
        } catch (_) {}

        setStatus('solved')
        CfBypassFlow.complete(cookieJar, url)
        setTimeout(() => {
          if (router.canGoBack()) router.back()
        }, 1500)
      }
    } catch {}
  }

  const injectCheck = () => {
    webViewRef.current?.injectJavaScript(CF_CHECK_JS)
  }

  const handleCancel = () => {
    CfBypassFlow.cancel()
    if (router.canGoBack()) router.back()
  }

  const handleOpenBrowser = () => {
    Alert.alert(
      'Open in Browser',
      'Would you like to open this page in your device browser instead?',
      [
        { text: 'Stay Here', style: 'cancel' },
        {
          text: 'Open Browser',
          onPress: () => {
            CfBypassFlow.cancel()
            if (router.canGoBack()) router.back()
          }
        }
      ]
    )
  }

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View className="pt-12 pb-2 px-4 border-b border-border bg-background">
        <View className="flex-row items-center justify-between">
          <TouchableOpacity onPress={handleCancel} className="p-2 -ml-2">
            <ArrowLeft size={22} color="#fff" />
          </TouchableOpacity>
          <View className="flex-1 ml-3">
            <Typography className="font-semibold text-base">Cloudflare Bypass</Typography>
            <Typography className="text-xs text-muted-foreground" numberOfLines={1}>
              {(() => {
                if (!url) return ''
                try {
                  return new URL(url).hostname
                } catch {
                  return url
                }
              })()}
            </Typography>
          </View>
        </View>
      </View>

      {/* Status Banner */}
      <View className={`px-4 py-3 flex-row items-center ${status === 'solved' ? 'bg-green-900/30' : status === 'error' ? 'bg-red-900/30' : 'bg-primary/10'}`}>
        {status === 'solved' ? (
          <ShieldCheck size={18} color="#22c55e" />
        ) : status === 'error' ? (
          <AlertTriangle size={18} color="#ef4444" />
        ) : (
          <Shield size={18} color="#e11d48" />
        )}
        <Typography className={`ml-2 text-sm flex-1 ${status === 'solved' ? 'text-green-400' : status === 'error' ? 'text-red-400' : ''}`}>
          {status === 'loading' ? 'Loading challenge...' :
           status === 'waiting' ? 'Solve the challenge below to continue' :
           status === 'solved' ? 'Challenge solved! Redirecting...' :
           'Something went wrong'}
        </Typography>
      </View>

      {/* WebView */}
      <View className="flex-1">
        {url ? (
          <WebView
            ref={webViewRef}
            source={{ uri: url }}
            className="flex-1"
            originWhitelist={['https://*', 'http://*', 'about:*']}
            allowFileAccess={false}
            allowUniversalAccessFromFileURLs={false}
            onShouldStartLoadWithRequest={(req) => {
              const reqUrl = (req.url || '').toLowerCase()
              return (
                reqUrl.startsWith('https://') ||
                reqUrl.startsWith('http://') ||
                reqUrl.startsWith('about:')
              )
            }}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            onMessage={handleMessage}
            onLoad={() => {
              injectCheck()
              checkCookies()
            }}
            onLoadEnd={() => {
              injectCheck()
              checkCookies()
            }}
            onNavigationStateChange={() => {
              checkCookies()
            }}
            onError={() => setStatus('error')}
            sharedCookiesEnabled={true}
            thirdPartyCookiesEnabled={true}
            userAgent={DEFAULT_MOBILE_USER_AGENT}
          />
        ) : (
          <View className="flex-1 items-center justify-center px-8">
            <AlertTriangle size={48} color="#ef4444" />
            <Typography className="text-lg font-semibold mt-4 text-center text-destructive">
              No URL provided
            </Typography>
            <Button title="Go Back" variant="outline" className="mt-4" onPress={handleCancel} />
          </View>
        )}
      </View>

      {/* Bottom info */}
      <View className="px-4 py-4 bg-background border-t border-border">
        <Typography className="text-xs text-muted-foreground text-center">
          Complete the security check above. Once verified, you'll be redirected automatically.
        </Typography>
      </View>
    </View>
  )
}
