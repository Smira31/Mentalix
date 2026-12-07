import { telegramAdapter, earlyInitTelegram } from './telegram.adapter'
import { maxAdapter, earlyInitMax } from './max.adapter'
import { webAdapter } from './web.adapter'
import { installZoomGuard } from './zoomGuard'

// Блокируем pinch-zoom на iOS при старте — до первого рендера.
installZoomGuard()

function detectPlatform() {
  if (typeof window === 'undefined') return 'web'

  const initData = window.Telegram?.WebApp?.initData
  const hashHasTelegramData = window.location?.hash?.includes('tgWebAppData=')
  const telegramBridge = typeof window.TelegramWebviewProxy !== 'undefined'
  const standaloneSafari =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true

  // iOS can preserve a Telegram hash when a Mini App is added to Home Screen.
  // Standalone Safari has no Telegram runtime, so it must use web auth.
  if (!standaloneSafari && (initData || hashHasTelegramData || telegramBridge)) {
    return 'telegram'
  }

  // MAX Mini App (https://st.max.ru/js/max-web-app.js -> window.WebApp)
  const maxInitData = window.WebApp?.initData
  const hashHasMaxData = window.location?.hash?.includes('WebAppData=')
  const searchHasMaxPlatform = window.location?.search?.includes('WebAppPlatform=')
  if (!standaloneSafari && (maxInitData || hashHasMaxData || searchHasMaxPlatform)) {
    return 'max'
  }

  return 'web'
}

const detected = detectPlatform()
export const platform =
  detected === 'telegram' ? telegramAdapter : detected === 'max' ? maxAdapter : webAdapter
export const platformName = platform.name
export const isMiniApp = platformName === 'telegram' || platformName === 'max'

// Telegram/MAX: ready/expand/цвета — синхронно, до первого рендера.
if (platformName === 'telegram') earlyInitTelegram()
if (platformName === 'max') earlyInitMax()
