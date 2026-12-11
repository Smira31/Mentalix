// Локальное хранилище «Твоей живой недели» (1..7 дней) без обязательной регистрации.
// Все данные (включая приватный ответ №3 «Голос») остаются только в браузере пользователя.

const STORAGE_KEY = 'mx-day-in-4-frames-v2'

let memoryFallback = {}

function safeGetStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    return null
  }
}

export function loadDayEntries() {
  const storage = safeGetStorage()
  if (!storage) return { ...memoryFallback }

  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || typeof parsed.entriesByDate !== 'object') {
      return {}
    }
    return { ...parsed.entriesByDate }
  } catch {
    return {}
  }
}

export function saveDayEntry(entry) {
  if (!entry?.dateKey) return loadDayEntries()

  const existing = loadDayEntries()
  const nowIso = new Date().toISOString()
  const prev = existing[entry.dateKey]

  const next = {
    ...existing,
    [entry.dateKey]: {
      dateKey: entry.dateKey,
      shortDate: entry.shortDate,
      createdAt: prev?.createdAt || nowIso,
      updatedAt: nowIso,
      answers: {
        plot: entry.answers?.plot || '',
        attention: entry.answers?.attention || '',
        voice: entry.answers?.voice || '',
        memory: entry.answers?.memory || '',
      },
      publicCard: {
        id: entry.publicCard?.id || '',
        title: entry.publicCard?.title || '',
        line: entry.publicCard?.line || '',
        tone: entry.publicCard?.tone || 'amber',
        publicTags: Array.isArray(entry.publicCard?.publicTags) ? entry.publicCard.publicTags : [],
      },
    },
  }

  memoryFallback = next
  const storage = safeGetStorage()
  if (storage) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, entriesByDate: next }))
    } catch {
      // Переполнение квоты или приватный режим - держим копию в памяти.
    }
  }

  return next
}

export function clearDayEntries() {
  memoryFallback = {}
  const storage = safeGetStorage()
  if (storage) {
    try {
      storage.removeItem(STORAGE_KEY)
    } catch {
      // ignore
    }
  }
}
