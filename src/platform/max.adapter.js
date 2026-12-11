/**
 * MAX Bridge SDK adapter (https://st.max.ru/js/max-web-app.js -> window.WebApp).
 *
 * Изолированный адаптер для нативной работы Mentalix внутри мессенджера MAX
 * (@se15295621_bot). Зеркалит контракт telegram.adapter.js, не затрагивая
 * Telegram Mini App и web-режим.
 */

// Точно совпадает с MAX_USER_ID_OFFSET в backend/max_auth.py (mentalix-bot).
export const MAX_USER_ID_OFFSET = 7_000_000_000_000_000
const MAX_RAW_USER_ID_LIMIT = 1_000_000_000_000_000
const DEFAULT_BG_HEX = '#050403'

function getMaxWebApp() {
  if (typeof window === 'undefined') return null
  return window.WebApp ?? null
}

function readAppBackground() {
  try {
    const channels = getComputedStyle(document.documentElement)
      .getPropertyValue('--c-bg')
      .trim()
      .split(/\s+/)
      .map(Number)
    if (channels.length === 3 && channels.every(c => Number.isFinite(c) && c >= 0 && c <= 255)) {
      return `#${channels.map(c => c.toString(16).padStart(2, '0')).join('')}`
    }
  } catch {
    // нет DOM/стилей — берём тёмный фон приложения по умолчанию
  }
  return DEFAULT_BG_HEX
}

function applyMaxChromeColors(webApp, bgHex) {
  if (!webApp || !bgHex) return
  const run = action => {
    try {
      action()
    } catch {
      // не все клиенты MAX поддерживают окраску шапки/фона — не критично
    }
  }
  run(() => webApp.setHeaderColor?.(bgHex))
  run(() => webApp.setBackgroundColor?.(bgHex))
  run(() => webApp.setBottomBarColor?.(bgHex))
}

function parseUserFromInitData(initData) {
  if (!initData || typeof initData !== 'string') return null
  try {
    const params = new URLSearchParams(initData)
    const rawUser = params.get('user')
    if (!rawUser) return null
    const parsed = JSON.parse(rawUser)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function toMaxAppUserId(rawMaxId) {
  const numeric = Number(rawMaxId)
  if (!Number.isSafeInteger(numeric) || numeric <= 0 || numeric >= MAX_RAW_USER_ID_LIMIT) {
    return null
  }
  return MAX_USER_ID_OFFSET + numeric
}

let earlyInitDone = false

export function earlyInitMax() {
  if (earlyInitDone) return
  earlyInitDone = true
  const webApp = getMaxWebApp()
  if (!webApp) return
  const bg = readAppBackground()
  const run = action => {
    try {
      action()
    } catch {
      // старые/веб клиенты MAX могут не поддерживать часть методов — не критично
    }
  }
  run(() => webApp.ready?.())
  run(() => webApp.expand?.())
  run(() => webApp.requestFullscreen?.())
  run(() => webApp.disableVerticalSwipes?.())
  applyMaxChromeColors(webApp, bg)
}

export const maxAdapter = {
  name: 'max',
  authScheme: 'max',

  init() {
    earlyInitMax()
  },

  setThemeColors(bgHex) {
    applyMaxChromeColors(getMaxWebApp(), bgHex || readAppBackground())
  },

  getUser() {
    const webApp = getMaxWebApp()
    const rawUser = webApp?.initDataUnsafe?.user || parseUserFromInitData(webApp?.initData || '')
    const appUserId = toMaxAppUserId(rawUser?.id)
    if (!appUserId) return null
    return {
      id: appUserId,
      raw_max_id: Number(rawUser.id),
      first_name: rawUser.first_name,
      last_name: rawUser.last_name,
      username: rawUser.username,
    }
  },

  getInitData() {
    return getMaxWebApp()?.initData || ''
  },

  getStartParam() {
    const webApp = getMaxWebApp()
    if (webApp?.initDataUnsafe?.start_param) {
      return String(webApp.initDataUnsafe.start_param)
    }
    const initData = webApp?.initData || ''
    if (initData) {
      try {
        const params = new URLSearchParams(initData)
        const fromInit = params.get('start_param') || params.get('WebAppStartParam')
        if (fromInit) return fromInit
      } catch {
        // ignore malformed initData
      }
    }
    if (typeof window !== 'undefined' && window.location?.search) {
      try {
        const searchParams = new URLSearchParams(window.location.search)
        return searchParams.get('WebAppStartParam') || searchParams.get('startapp') || ''
      } catch {
        return ''
      }
    }
    return ''
  },

  async requestAuth({ timeoutMs = 3000, intervalMs = 50 } = {}) {
    const deadline = Date.now() + timeoutMs
    let user = this.getUser()

    while ((!user || !this.getInitData()) && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, intervalMs))
      user = this.getUser()
    }

    return user && this.getInitData() ? user : null
  },

  haptic(style = 'light') {
    const hf = getMaxWebApp()?.HapticFeedback
    if (!hf) return
    try {
      if (style === 'success' || style === 'error' || style === 'warning') {
        hf.notificationOccurred?.(style)
      } else {
        hf.impactOccurred?.(style)
      }
    } catch {
      // ignore unsupported haptic
    }
  },

  close() {
    getMaxWebApp()?.close?.()
  },

  showSettingsButton() {
    // MAX Bridge SDK не использует Telegram SettingsButton
  },

  openInvoice() {
    // Оплата в РФ-контуре идёт через веб-ссылку / ЮKassa, не Telegram Invoice
  },

  openTelegramLink(url) {
    this.openLink(url)
  },

  openLink(url) {
    const webApp = getMaxWebApp()
    if (webApp?.openLink) {
      webApp.openLink(url)
    } else if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  },

  showConfirm(message) {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      return Promise.resolve(window.confirm(message))
    }
    return Promise.resolve(false)
  },
}
