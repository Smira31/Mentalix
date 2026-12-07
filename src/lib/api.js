import { platform } from '../platform'
import { withQuery } from './apiQuery'
import { erasureDeliveryMethod, erasureRequestReason } from './erasureCode'
import { demoRequest, isPreviewDemoMode } from './demoMode'
import { isProMockMode, proMockRequest } from './proMock'
import { resetGuestState, dispatchGuestMerged } from './guestAuth'

const BASE = import.meta.env.VITE_API_BASE_URL || '/api'
const API_TIMEOUT_MS = 10_000
const API_MAX_RETRIES = 1
const RETRYABLE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const RETRYABLE_STATUS_CODES = new Set([408, 425, 429])
/*
 * AUD-013: диагностика API — только dev-сборка. Раньше ветка ?debug=api не
 * была ограничена DEV, и в production по простому параметру URL в консоль
 * попадало тело ответа API (до 500 символов: текст записи, значения чек-ина).
 */
const API_DIAGNOSTICS_ENABLED = import.meta.env.DEV
export const MAX_JOURNEY_TAGS_PER_ENTRY = 8

function emitApiDiagnostic(detail) {
  if (!API_DIAGNOSTICS_ENABLED || typeof window === 'undefined') return

  const sanitizedPath = String(detail.path || '').replace(/([?&]user_id=)[^&]*/g, '$1<redacted>')
  const payload = {
    ...detail,
    path: sanitizedPath,
    at: new Date().toISOString(),
  }

  console.error('[Mentalix API diagnostic]', payload)
  window.dispatchEvent(new CustomEvent('mentalix:api-diagnostic', { detail: payload }))
}

function normalizeJourneyTagIds(tagIds) {
  if (!Array.isArray(tagIds)) throw new TypeError('tagIds must be an array')
  const normalized = tagIds.map(Number)
  if (
    normalized.some(tagId => !Number.isInteger(tagId) || tagId <= 0) ||
    new Set(normalized).size !== normalized.length
  ) {
    throw new TypeError('tagIds must contain unique positive integers')
  }
  if (normalized.length > MAX_JOURNEY_TAGS_PER_ENTRY) {
    throw new RangeError(`A journal entry can have up to ${MAX_JOURNEY_TAGS_PER_ENTRY} tags`)
  }
  return normalized
}

export class ApiError extends Error {
  constructor(message, { path, status = null, kind = 'unknown', cause = null, body = null } = {}) {
    super(message, { cause })
    this.name = 'ApiError'
    this.body = body
    this.path = path
    this.status = status
    this.kind = kind
  }
}

function isRetryableStatus(status) {
  return RETRYABLE_STATUS_CODES.has(status) || status >= 500
}

function backoffMs(attempt) {
  return 150 * 2 ** attempt
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  const callerSignal = options.signal
  const abortFromCaller = () => controller.abort(callerSignal.reason)

  if (callerSignal) {
    if (callerSignal.aborted) abortFromCaller()
    else callerSignal.addEventListener('abort', abortFromCaller, { once: true })
  }

  let receivedHeaders = false
  try {
    const res = await fetch(url, { ...options, signal: controller.signal })
    receivedHeaders = true
    const raw = await res.text()
    return { res, raw }
  } catch (error) {
    if (controller.signal.aborted || error?.name === 'AbortError') {
      const abortedByCaller = callerSignal?.aborted
      throw new ApiError(
        abortedByCaller
          ? 'API request aborted by caller'
          : `API request timed out after ${timeoutMs}ms`,
        {
          path: url,
          kind: abortedByCaller ? 'aborted' : 'timeout',
          cause: error,
        }
      )
    }
    // Не меняем прежнюю обработку обычных ошибок чтения тела в request().
    if (receivedHeaders) throw error
    throw new ApiError('API network request failed', { path: url, kind: 'network', cause: error })
  } finally {
    clearTimeout(timeoutId)
    callerSignal?.removeEventListener('abort', abortFromCaller)
  }
}

/*
 * MXL-SECURITY-AUDIT-001: подписанный Telegram initData едет в стандартном
 * заголовке Authorization: tma <initData> (схема из документации Telegram
 * Mini Apps) на КАЖДЫЙ запрос — так бэкенду не нужно менять сигнатуры
 * отдельных эндпоинтов, когда появится проверка подписи. Backend её пока
 * не проверяет (см. TASKS.md/CHANGES.md) — заголовок сам по себе от подмены
 * user_id не защищает, это только фронтенд-часть контракта.
 * Для web-клиента дополнительно передаём web_user_id отдельным заголовком:
 * backend проверяет его server-side через WebUser.linked_telegram_id.
 */
function authHeader() {
  const initData = platform.getInitData?.()
  if (initData) {
    const scheme = platform.authScheme || 'tma'
    return { Authorization: `${scheme} ${initData}` }
  }

  const webUserId = platform.getUser?.()?.web_user_id
  const token = platform.getSessionToken?.()
  return {
    ...(webUserId ? { 'X-Web-User-ID': String(webUserId) } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}

const EXPORT_DOWNLOAD_TIMEOUT_MS = 30_000

async function download(path, filename) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), EXPORT_DOWNLOAD_TIMEOUT_MS)
  let response
  let blob
  try {
    response = await fetch(`${BASE}${path}`, {
      credentials: 'include',
      headers: authHeader(),
      signal: controller.signal,
    })
    if (response.status === 401) platform.clearSessionToken?.()
    if (!response.ok) throw new Error(`Export ${path} failed: ${response.status}`)
    blob = await response.blob()
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new ApiError(`Export ${path} timed out after ${EXPORT_DOWNLOAD_TIMEOUT_MS}ms`, {
        path,
        kind: 'timeout',
        cause: error,
      })
    }
    throw error
  } finally {
    clearTimeout(timeoutId)
  }
  const href = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = href
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(href)
}

// Только подтверждённые записи активности: сигнал не зависит от конкретного экрана.
const ACTIVITY_WRITE = [
  /^\/checkin(?:\/today)?$/,
  /^\/(?:rituals|ascezas)\/\d+\/log$/,
  /^\/mood-practices$/,
  /^\/journal\/templates\/sessions\/complete$/,
  /^\/journey\/entries(?:\/[^/]+)?$/,
  /^\/daily-journal\/entries$/,
  /^\/quotes$/,
  /^\/themes\/\d+\/reflect$/,
  // Даймон: бросок кубика и ответ на клетке — тоже активность дня.
  /^\/daimon\/roll$/,
  /^\/daimon\/insight$/,
  /^\/daimon\/chat$/,
  // «Диалог»: реплика пользователя — тоже активность дня для огонька.
  /^\/mentalix\/messages$/,
]

function notifyActivity(path, options) {
  const method = (options.method || 'GET').toUpperCase()
  if (
    !['POST', 'PUT', 'PATCH'].includes(method) ||
    !ACTIVITY_WRITE.some(pattern => pattern.test(path))
  )
    return

  let body = {}
  try {
    body = JSON.parse(options.body || '{}')
  } catch {
    /* empty or non-JSON body */
  }

  // Пустые реплики активностью дня не считаются.
  if (path === '/daimon/chat' && !body.message?.trim()) return
  if (path === '/mentalix/messages' && !body.content?.trim()) return

  window.dispatchEvent(
    new CustomEvent('mentalix:activity-saved', { detail: { userId: body.user_id ?? null } })
  )
}

async function request(path, options = {}) {
  // Dev-only mock Mentalix Pro (?proMock=…): перехватывает только свои пути
  // (/pro/* и /mentalix/consent) и существует лишь в dev-сборке — см. proMock.js.
  if (isProMockMode()) {
    const mocked = await proMockRequest(path, options)
    if (mocked !== undefined) {
      notifyActivity(path, options)
      return mocked
    }
  }

  if (isPreviewDemoMode()) {
    const result = await demoRequest(path, options)
    notifyActivity(path, options)
    return result
  }

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData
  const method = (options.method || 'GET').toUpperCase()
  const canRetry = RETRYABLE_METHODS.has(method)
  const timeoutMs = options.timeoutMs || API_TIMEOUT_MS
  const fetchOptions = { ...options }
  delete fetchOptions.timeoutMs
  delete fetchOptions.silentDiagnostics
  const silentDiagnostics = options.silentDiagnostics === true

  for (let attempt = 0; ; attempt += 1) {
    try {
      const { res, raw } = await fetchWithTimeout(
        `${BASE}${path}`,
        {
          ...fetchOptions,
          credentials: 'include',
          headers: {
            ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
            ...authHeader(),
            ...options.headers,
          },
        },
        timeoutMs
      )

      if (!res.ok) {
        if (res.status === 401) platform.clearSessionToken?.()
        // 401 guest_merged: гостевая cookie устарела после переноса записей.
        // Сбрасываем гостевое состояние и показываем экран входа.
        if (res.status === 401 && raw.includes('guest_merged')) {
          resetGuestState()
          dispatchGuestMerged()
        }
        if (!silentDiagnostics) {
          emitApiDiagnostic({
            path,
            status: res.status,
            body: raw.slice(0, 500),
            kind: 'http',
          })
        }
        let errorBody = null
        try {
          errorBody = JSON.parse(raw)
        } catch {
          /* не JSON */
        }
        const error = new ApiError(`API ${path} failed: ${res.status}`, {
          path,
          status: res.status,
          kind: 'http',
          body: errorBody,
        })
        if (canRetry && attempt < API_MAX_RETRIES && isRetryableStatus(res.status)) {
          await new Promise(resolve => setTimeout(resolve, backoffMs(attempt)))
          continue
        }
        error.message += `. Ответ: ${raw.slice(0, 300)}`
        throw error
      }

      if (!raw) {
        throw new ApiError(`API ${path} вернул пустой ответ при статусе ${res.status}`, {
          path,
          status: res.status,
          kind: 'protocol',
        })
      }

      try {
        const result = JSON.parse(raw)
        if (
          [
            '/auth/guest',
            '/auth/guest/merge',
            '/auth/email/verify',
            '/auth/telegram/login',
          ].includes(path) &&
          result?.session_token
        ) {
          platform.setSessionToken?.(result.session_token)
        }
        notifyActivity(path, options)
        return result
      } catch (error) {
        throw new ApiError(`API ${path} вернул не JSON`, {
          path,
          status: res.status,
          kind: 'protocol',
          cause: error,
        })
      }
    } catch (error) {
      const normalized =
        error instanceof ApiError
          ? error
          : new ApiError(`API ${path} request failed`, { path, kind: 'unknown', cause: error })

      if (normalized.kind !== 'http' && !silentDiagnostics) {
        emitApiDiagnostic({
          path,
          status: normalized.status,
          body: normalized.message,
          kind: normalized.kind,
        })
      }
      if (
        canRetry &&
        attempt < API_MAX_RETRIES &&
        (normalized.kind === 'network' || normalized.kind === 'timeout')
      ) {
        await new Promise(resolve => setTimeout(resolve, backoffMs(attempt)))
        continue
      }
      throw normalized
    }
  }
}

/*
 * PRO-002b/c: бюджет запроса на сборку разбора и плана недели.
 *
 * Генерацию делает бэкенд вызовом модели, и после неудачи он делает повтор —
 * то есть до ДВУХ вызовов модели на один запрос. Прежние 60 с равнялись
 * бюджету одного вызова: запрос обрывался в тот момент, когда бэкенд ещё
 * работал (а при повторе — гарантированно раньше), и пользователь видел
 * ошибку вместо разбора. Клиент обязан ждать оба вызова и сохранение
 * результата: 2 × 60 с + запас 30 с.
 *
 * Окно опроса GET в src/lib/proGenerationPolling.js покрывает тот же бюджет
 * (PRO_POLL_*), поэтому после 409 generation_in_progress ожидание согласовано
 * с ожиданием ответа POST.
 */
const PRO_GENERATE_TIMEOUT_MS = 150_000

export const api = {
  auth: {
    requestEmailCode: email =>
      request('/auth/email/request-code', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    verifyEmailCode: (email, code) =>
      request('/auth/email/verify', {
        method: 'POST',
        body: JSON.stringify({ email, code }),
      }),
    telegramLogin: payload =>
      request('/auth/telegram/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    logout: async () => {
      try {
        return await request('/auth/logout', { method: 'POST' })
      } finally {
        platform.clearSessionToken?.()
      }
    },
    requestCode: email =>
      request('/auth/email/request-code', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    verify: (email, code) =>
      request('/auth/email/verify', {
        method: 'POST',
        body: JSON.stringify({ email, code }),
      }),
    confirmLink: (webUserId, code) =>
      request('/auth/link/confirm', {
        method: 'POST',
        body: JSON.stringify({ web_user_id: webUserId, code }),
      }),
    guest: () =>
      request('/auth/guest', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    guestMerge: mergeToken =>
      request('/auth/guest/merge', {
        method: 'POST',
        body: JSON.stringify({ merge_token: mergeToken }),
      }),
    /*
     * Issue #1189: «Почта для входа» — привязка почты к Telegram-аккаунту.
     * Заголовок Authorization: tma <initData> тот же, что у остальных
     * запросов (authHeader в request): cookie веба, Bearer веба и гость
     * получают от бэкенда 401. Неверный код приходит не HTTP-ошибкой, а
     * ответом 200 { ok: false, error: 'invalid_or_expired_code' }.
     */
    emailLink: {
      get: () => request('/auth/email-link'),

      requestCode: email =>
        request('/auth/email-link/request-code', {
          method: 'POST',
          body: JSON.stringify({ email }),
        }),

      verify: (email, code) =>
        request('/auth/email-link/verify', {
          method: 'POST',
          body: JSON.stringify({ email, code }),
        }),

      remove: () => request('/auth/email-link', { method: 'DELETE' }),
    },
  },
  habits: {
    list: userId => request(withQuery('/habits', { user_id: userId })),

    create: (userId, habit) =>
      request('/habits', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          ...habit,
        }),
      }),

    log: (habitId, userId, level) =>
      request(`/habits/${habitId}/log`, {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          level,
        }),
      }),

    assignGoal: (habitId, userId, goalId) =>
      request(`/habits/${habitId}/goal`, {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          goal_id: goalId,
        }),
      }),

    remove: habitId =>
      request(`/habits/${habitId}`, {
        method: 'DELETE',
      }),
  },

  rituals: {
    list: userId => request(withQuery('/rituals', { user_id: userId })),

    create: (userId, ritual) =>
      request('/rituals', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          ...ritual,
        }),
      }),

    log: (ritualId, userId, level, restoreDaysAgo = null) =>
      request(`/rituals/${ritualId}/log`, {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          level,
          ...(restoreDaysAgo === null ? {} : { restore_days_ago: restoreDaysAgo }),
        }),
      }),

    update: (ritualId, userId, patch) =>
      request(`/rituals/${ritualId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          user_id: userId,
          ...patch,
        }),
      }),

    remove: ritualId =>
      request(`/rituals/${ritualId}`, {
        method: 'DELETE',
      }),

    reorder: (userId, order) =>
      request('/rituals/reorder', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          order,
        }),
      }),
  },

  ascezas: {
    list: userId => request(withQuery('/ascezas', { user_id: userId })),

    create: (userId, asceza) =>
      request('/ascezas', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          ...asceza,
        }),
      }),

    log: (ascezaId, userId, status, breakTrigger = null, breakNote = null, restoreDaysAgo = null) =>
      request(`/ascezas/${ascezaId}/log`, {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          status,
          break_trigger: breakTrigger,
          break_note: breakNote,
          ...(restoreDaysAgo === null ? {} : { restore_days_ago: restoreDaysAgo }),
        }),
      }),

    update: (ascezaId, userId, patch) =>
      request(`/ascezas/${ascezaId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          user_id: userId,
          ...patch,
        }),
      }),

    remove: ascezaId =>
      request(`/ascezas/${ascezaId}`, {
        method: 'DELETE',
      }),

    reorder: (userId, order) =>
      request('/ascezas/reorder', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          order,
        }),
      }),
  },

  pinnedPractices: {
    list: userId => request(withQuery('/pinned-practices', { user_id: userId })),

    add: (userId, practiceId) =>
      request('/pinned-practices', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, practice_id: practiceId }),
      }),

    remove: (userId, practiceId) =>
      request(
        withQuery(`/pinned-practices/${encodeURIComponent(practiceId)}`, { user_id: userId }),
        {
          method: 'DELETE',
        }
      ),
  },

  moodPractices: {
    list: (userId, { from, to } = {}) =>
      request(withQuery('/mood-practices', { user_id: userId, from, to }), {
        silentDiagnostics: true,
      }),

    create: ({ mood, emotion, context, note, breathing_completed }) =>
      request('/mood-practices', {
        method: 'POST',
        body: JSON.stringify({ mood, emotion, context, note, breathing_completed }),
      }),
  },

  /*
   * Дни с отметками практик (ритуалы, аскезы) за период — для серии.
   * Бэкенд-эндпоинт ещё в разработке: при 404/ошибке тихо возвращаем [].
   */
  practiceDays: {
    list: async (userId, { from, to } = {}) => {
      try {
        const res = await request(withQuery('/practice-days', { user_id: userId, from, to }), {
          silentDiagnostics: true,
        })
        return Array.isArray(res?.days) ? res.days : []
      } catch {
        return []
      }
    },
  },

  streak: userId =>
    request(withQuery('/streak', { user_id: userId }), {
      silentDiagnostics: true,
    }),

  checkin: {
    today: userId => request(withQuery('/checkin/today', { user_id: userId })),

    recovery: async userId => {
      try {
        return await request(withQuery('/streak/recovery', { user_id: userId }), {
          silentDiagnostics: true,
        })
      } catch (error) {
        if (error.status === 404) return null
        throw error
      }
    },

    saveYesterday: (userId, payload) =>
      request('/checkin/yesterday', {
        method: 'PUT',
        body: JSON.stringify({ user_id: userId, ...payload, review_completed: true }),
      }),

    history: (userId, days = 14) =>
      request(withQuery('/checkin/history', { user_id: userId, days })),

    save: (
      userId,
      {
        mood,
        energy,
        anxiety,
        focus,
        note,
        emotion,
        lessons,
        wins,
        review_completed,
        sleep_quality,
        day_focus,
      }
    ) =>
      request('/checkin', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          mood,
          energy,
          anxiety,
          focus,
          note,
          emotion,
          lessons,
          wins,
          ...(typeof review_completed === 'boolean' ? { review_completed } : {}),
          sleep_quality,
          day_focus,
        }),
      }),

    /*
     * Атомарная замена сегодняшнего чек-ина (idempotent PUT).
     * Бэкенд заменяет запись за текущий день целиком, сохраняя
     * серию и streak — см. спецификацию PUT /api/checkin/today.
     */
    redo: (
      userId,
      {
        mood,
        energy,
        anxiety,
        focus,
        note,
        emotion,
        lessons,
        wins,
        review_completed,
        sleep_quality,
        day_focus,
      }
    ) =>
      request('/checkin/today', {
        method: 'PUT',
        body: JSON.stringify({
          user_id: userId,
          mood,
          energy,
          anxiety,
          focus,
          note,
          emotion,
          lessons,
          wins,
          ...(typeof review_completed === 'boolean' ? { review_completed } : {}),
          sleep_quality,
          day_focus,
        }),
      }),

    /*
     * Обратная связь с экрана завершения чек-ина (утро и разбор). Необязательная:
     * экран закрывается независимо от ответа, ошибка сети не блокирует выход.
     * Контракт: POST /api/checkins/{id}/feedback { value: 'no' | 'some' | 'yes' }.
     */
    feedback: (checkinId, value) =>
      request(`/checkins/${checkinId}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ value }),
      }),
  },

  journalTemplates: {
    list: (userId, { q, category } = {}) =>
      request(withQuery('/journal/templates', { user_id: userId, q, category })),
    get: (templateId, userId) =>
      request(withQuery(`/journal/templates/${templateId}`, { user_id: userId })),
    create: (userId, template) =>
      request('/journal/templates', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, ...template }),
      }),
    update: (templateId, userId, template) =>
      request(`/journal/templates/${templateId}`, {
        method: 'PATCH',
        body: JSON.stringify({ user_id: userId, ...template }),
      }),
    remove: (templateId, userId) =>
      request(withQuery(`/journal/templates/${templateId}`, { user_id: userId }), {
        method: 'DELETE',
      }),
    startOrResume: (templateId, userId) =>
      request(withQuery(`/journal/templates/${templateId}/sessions`, { user_id: userId }), {
        method: 'POST',
      }),
    updateSession: (sessionId, userId, answers, complete = false) =>
      request(`/journal/templates/sessions/${sessionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ user_id: userId, answers, complete }),
      }),
    sessions: (userId, status) =>
      request(withQuery('/journal/templates/sessions/mine', { user_id: userId, status })),
    completeSession: (userId, templateId, answers, idempotencyKey) =>
      request('/journal/templates/sessions/complete', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          template_id: templateId,
          answers,
          idempotency_key: idempotencyKey,
        }),
      }),
  },

  journey: {
    tags: userId => request(withQuery('/journey/tags', { user_id: userId })),
    createTag: (userId, tag) =>
      request('/journey/tags', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, ...tag }),
      }),
    updateTag: (tagId, userId, tag) =>
      request(`/journey/tags/${tagId}`, {
        method: 'PATCH',
        body: JSON.stringify({ user_id: userId, ...tag }),
      }),
    removeTag: (tagId, userId) =>
      request(withQuery(`/journey/tags/${tagId}`, { user_id: userId }), { method: 'DELETE' }),
    entries: (userId, filters = {}) =>
      request(withQuery('/journey/entries', { user_id: userId, ...filters })),
    entry: (userId, date) => request(withQuery(`/journey/entries/${date}`, { user_id: userId })),
    replaceTags: (userId, date, tagIds) =>
      request(`/journey/entries/${date}/tags`, {
        method: 'PUT',
        body: JSON.stringify({ user_id: userId, tag_ids: normalizeJourneyTagIds(tagIds) }),
      }),
  },

  dailyJournal: {
    getSetup: userId => request(withQuery('/daily-journal/setup', { user_id: userId })),

    saveSetup: (userId, { goals, reminders, vision, prompts, reminder }) =>
      request('/daily-journal/setup', {
        method: 'PUT',
        body: JSON.stringify({ user_id: userId, goals, reminders, vision, prompts, reminder }),
      }),

    createEntry: (userId, { date, stream_text, prompt_text, prompt_answer, helpful }) =>
      request('/daily-journal/entries', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          date,
          stream_text,
          prompt_text,
          prompt_answer,
          helpful,
        }),
      }),

    updateEntry: (entryId, userId, helpful) =>
      request(`/daily-journal/entries/${entryId}`, {
        method: 'PATCH',
        body: JSON.stringify({ user_id: userId, helpful }),
      }),

    entries: (userId, { limit, before } = {}) =>
      request(withQuery('/daily-journal/entries', { user_id: userId, limit, before })),

    getEntry: (entryId, userId) =>
      request(withQuery(`/daily-journal/entries/${entryId}`, { user_id: userId })),
  },

  goals: {
    list: userId => request(withQuery('/goals', { user_id: userId })),

    create: (userId, goal) =>
      request('/goals', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          ...goal,
        }),
      }),

    remove: goalId =>
      request(`/goals/${goalId}`, {
        method: 'DELETE',
      }),
  },

  analytics: {
    get: (userId, days = 14) => request(withQuery('/analytics', { user_id: userId, days })),

    influences: (userId, period, offset = 0) =>
      request(withQuery('/analytics/influences', { user_id: userId, period, offset }), {
        silentDiagnostics: true,
      }),
  },

  mentalix: {
    dailyTask: date =>
      request(withQuery('/mentalix/daily-task', { date }), { silentDiagnostics: true }),

    answerDailyTask: (date, taskId, status) =>
      request('/mentalix/daily-task', {
        method: 'POST',
        body: JSON.stringify({ date, task_id: taskId, status }),
      }),

    history: (userId, persona = 'mayak', conversationId = null) =>
      request(
        withQuery('/mentalix/messages', {
          user_id: userId,
          persona,
          ...(conversationId ? { conversation_id: conversationId } : {}),
        })
      ),

    /*
     * Отдельные разговоры (prefix /api/mentalix):
     *   GET  /conversations?user_id=&limit=5&persona= → список разговоров
     *   POST /conversations {"user_id","persona"} → новый разговор
     *   GET  /conversations/{id}/messages?user_id= → сообщения разговора
     * POST /messages принимает необязательный conversation_id; в ответе —
     * доп. поле conversationId. Без conversation_id — в последний разговор роли.
     */
    listConversations: (userId, { limit = 5, persona = null } = {}) =>
      request(
        withQuery('/mentalix/conversations', {
          user_id: userId,
          limit,
          ...(persona ? { persona } : {}),
        }),
        { silentDiagnostics: true }
      ),

    // timeoutMs — чтобы «Новый разговор» на медленной сети не висел вечно:
    // по таймауту чат показывает ошибку с «Повторить», не размонтируясь.
    createConversation: (userId, persona, { timeoutMs } = {}) =>
      request('/mentalix/conversations', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, persona }),
        ...(timeoutMs ? { timeoutMs } : {}),
      }),

    conversationMessages: (conversationId, userId) =>
      request(
        withQuery(`/mentalix/conversations/${conversationId}/messages`, { user_id: userId }),
        { silentDiagnostics: true }
      ),

    send: (userId, content, persona = 'mayak', handoff = null, conversationId = null) =>
      request('/mentalix/messages', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          content,
          persona,
          ...(handoff ? { handoff } : {}),
          ...(conversationId ? { conversation_id: conversationId } : {}),
        }),
      }),

    contextConsent: userId => request(withQuery('/mentalix/consent', { user_id: userId })),

    setContextConsent: (userId, enabled) =>
      request('/mentalix/consent', {
        method: 'PUT',
        body: JSON.stringify({ user_id: userId, enabled }),
      }),

    setCheckinContext: (userId, checkinId, enabled) =>
      request(`/mentalix/context/checkins/${checkinId}`, {
        method: 'PUT',
        body: JSON.stringify({ user_id: userId, enabled }),
      }),

    feedback: (userId, rating, messageId, note) =>
      request('/mentalix/feedback', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, rating, message_id: messageId, note }),
      }),

    deleteData: userId =>
      request(withQuery('/mentalix/data', { user_id: userId }), { method: 'DELETE' }),

    transcribe: (userId, audio) => {
      const form = new FormData()

      form.append('user_id', String(userId))
      form.append('audio', audio, audio.type.includes('mp4') ? 'voice.mp4' : 'voice.webm')

      return request('/mentalix/transcribe', {
        method: 'POST',
        body: form,
      })
    },
  },

  privacy: {
    downloadExport: async (userId, { format = 'json', dateFrom, dateTo } = {}) => {
      const extension = format === 'markdown' ? 'md' : format
      const prefix =
        format === 'csv'
          ? 'mentalix-metrics'
          : format === 'markdown'
            ? 'mentalix-journal'
            : 'mentalix-export'
      const filename = `${prefix}-${new Date().toISOString().slice(0, 10)}.${extension}`

      if (isPreviewDemoMode()) {
        const [profile, checkins] = await Promise.all([
          demoRequest(withQuery('/profile', { user_id: userId })),
          demoRequest(withQuery('/checkin/history', { user_id: userId, days: 90 })),
        ])
        let content
        if (format === 'json') {
          content = JSON.stringify(
            { profile, checkins: checkins || [], exported_at: new Date().toISOString() },
            null,
            2
          )
        } else if (format === 'csv') {
          const rows = ['date,mood,energy,note']
          for (const c of checkins || []) {
            const note = (c.note || '').replace(/"/g, '""')
            rows.push(`${c.date ?? ''},${c.mood ?? ''},${c.energy ?? ''},"${note}"`)
          }
          content = rows.join('\n')
        } else {
          const lines = ['# Mentalix Journal Export']
          for (const c of checkins || []) {
            lines.push(
              `\n## ${c.date ?? ''}`,
              `Mood: ${c.mood ?? '—'}, Energy: ${c.energy ?? '—'}`,
              c.note || ''
            )
          }
          content = lines.join('\n')
        }
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
        const href = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = href
        anchor.download = filename
        document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
        URL.revokeObjectURL(href)
        return
      }

      return download(
        withQuery('/privacy/export', {
          user_id: userId,
          export_format: format,
          date_from: dateFrom,
          date_to: dateTo,
        }),
        filename
      )
    },

    deleteCheckin: (userId, checkinId) =>
      request(withQuery(`/privacy/checkins/${checkinId}`, { user_id: userId, confirmed: true }), {
        method: 'DELETE',
      }),

    // Бот присылает файл экспорта в личный чат (только Telegram; в вебе — обычное
    // скачивание). Авторизация как у /privacy/export. Результат:
    //   {ok:true} | {ok:false, reason: 'bot_blocked'|'rate_limited'|'identity_required'|'failed'}
    // 200 {ok:true}; 403 {ok:false,reason:'bot_blocked'}; 403 detail
    // verified_telegram_identity_required; 429 export_send_rate_limited;
    // 502 telegram_send_failed, 404 user_not_found, сеть/таймаут — 'failed'.
    sendExportToTelegram: async userId => {
      try {
        const result = await request('/privacy/export/send-to-telegram', {
          method: 'POST',
          body: JSON.stringify({ user_id: userId }),
          timeoutMs: 30_000,
        })
        return result?.ok === true ? { ok: true } : { ok: false, reason: 'failed' }
      } catch (error) {
        const body = error?.body
        const detail = body?.detail
        if (error?.status === 403) {
          if (body?.reason === 'bot_blocked') return { ok: false, reason: 'bot_blocked' }
          if (detail === 'verified_telegram_identity_required') {
            return { ok: false, reason: 'identity_required' }
          }
        }
        if (error?.status === 429 && detail === 'export_send_rate_limited') {
          return { ok: false, reason: 'rate_limited' }
        }
        return { ok: false, reason: 'failed' }
      }
    },

    // Одноразовый код удаления аккаунта. Бэкенд отправляет его на email, а
    // веб-пользователю, вошедшему через Telegram (email у такого аккаунта нет),
    // — сообщением бота. Результат:
    //   { ok: true, delivery: 'email'|'telegram'|null }
    //   { ok: false, reason: 'rate_limited'|'telegram_send_failed'
    //                        |'telegram_delivery_not_configured'
    //                        |'no_delivery_channel'|'init_data_sufficient'|'failed' }
    // Разбор кодов ответа — src/lib/erasureCode.js. Ошибку не бросаем наружу:
    // экран показывает причину понятным текстом.
    requestErasureCode: async userId => {
      try {
        const result = await request('/privacy/account-erasure/request-code', {
          method: 'POST',
          body: JSON.stringify({ user_id: userId }),
        })
        return { ok: true, delivery: erasureDeliveryMethod(result) }
      } catch (error) {
        return { ok: false, reason: erasureRequestReason(error) }
      }
    },

    eraseAccount: (userId, otpCode) =>
      request('/privacy/account-erasure', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          confirmation: 'DELETE_MY_DATA',
          otp_code: otpCode,
        }),
      }),
  },

  profile: {
    // Второй аргумент — те же опции request() (signal, silentDiagnostics):
    // проверка знакомого в web/PWA (#1154) должна быть тихой и с своим бюджетом.
    get: (userId, options = {}) =>
      request(withQuery('/profile', { user_id: userId }), options),

    getSettings: userId => request(withQuery('/profile/settings', { user_id: userId })),

    writingGoalProgress: userId =>
      request(withQuery('/profile/writing-goal/progress', { user_id: userId })),

    saveSettings: (userId, settings) =>
      request('/profile/settings', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, ...settings }),
      }),

    snoozeReminders: (userId, hours = 2) =>
      request('/profile/settings/snooze', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, hours }),
      }),

    clearReminderSettings: userId =>
      request(withQuery('/profile/settings', { user_id: userId }), { method: 'DELETE' }),
  },

  pulse: {
    today: () => request('/analytics/pulse'),
  },

  articles: {
    list: () => request('/articles'),
  },

  content: {
    heroJourney: () => request('/content/hero-journey'),
    library: () => request('/content/library'),
    libraryArticle: id => request(`/content/library/${id}`),
  },

  themes: {
    list: userId => request(withQuery('/themes', { user_id: userId })),

    get: (themeId, userId) => request(withQuery(`/themes/${themeId}`, { user_id: userId })),

    reflect: (themeId, userId, day, text) =>
      request(`/themes/${themeId}/reflect`, {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          day,
          text,
        }),
      }),
  },

  quotes: {
    list: userId => request(withQuery('/quotes', { user_id: userId })),

    create: (userId, text, tag) =>
      request('/quotes', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          text,
          tag,
        }),
      }),

    remove: quoteId =>
      request(`/quotes/${quoteId}`, {
        method: 'DELETE',
      }),

    today: userId => request(withQuery('/quotes/today', { user_id: userId })),
  },

  courses: {
    list: userId => request(withQuery('/courses', { user_id: userId })),

    create: (userId, course) =>
      request('/courses', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          ...course,
        }),
      }),

    updateStatus: (courseId, status) =>
      request(`/courses/${courseId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
        }),
      }),

    notes: courseId => request(`/courses/${courseId}/notes`),

    addNote: (courseId, text) =>
      request(`/courses/${courseId}/notes`, {
        method: 'POST',
        body: JSON.stringify({
          text,
        }),
      }),

    remove: courseId =>
      request(`/courses/${courseId}`, {
        method: 'DELETE',
      }),
  },

  focus: {
    progress: userId => request(withQuery('/focus/progress', { user_id: userId })),

    logSession: (userId, durationMin) =>
      request('/focus', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          duration_min: durationMin,
        }),
      }),
  },

  brain: {
    summary: userId => request(withQuery('/brain/summary', { user_id: userId })),

    logSession: (userId, exerciseType, score, durationSec) =>
      request('/brain/sessions', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          exercise_type: exerciseType,
          score,
          duration_sec: durationSec,
        }),
      }),
  },

  subscription: {
    get: userId => request(withQuery('/subscription', { user_id: userId })),

    donate: (userId, amount, currency = 'RUB') =>
      request('/subscription/donate', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          amount,
          currency,
        }),
      }),
  },

  /*
   * PAY-UI-001 (веб): оплата Pro через ЮKassa.
   * POST /api/payments/yookassa/create — без тела; user_id не передаём,
   * авторизация сессией веб-пользователя (cookie или Authorization: Bearer).
   * 200 → { confirmation_url } — редирект в текущей вкладке;
   * 401 (unauthorized | verified_identity_required) — нужен вход;
   * 403 guest_payment_forbidden — гость;
   * 503 (yookassa_disabled | yookassa_not_configured) — оплата недоступна;
   * 502 yookassa_create_failed — сбой, можно повторить.
   * Состояния по ответу выбирает src/lib/yookassaCheckout.js.
   */
  payments: {
    yookassa: {
      create: () => request('/payments/yookassa/create', { method: 'POST' }),
    },
  },

  /*
   * Донат («Поддержать проект») через ЮKassa.
   * POST /api/donations — Authorization: Bearer <session_token>, тело
   * { amount } — рубли, целое, 50…50000.
   * 200 → { confirmation_url, payment_id } — открыть confirmation_url;
   * 401 (unauthorized | verified_identity_required) — нужен вход;
   * 403 guest_payment_forbidden — гость;
   * 400 donation_amount_below_min / donation_amount_above_max — сумма;
   * 422 — сумма не целое; 503 yookassa_disabled / yookassa_not_configured;
   * 500 / 502 yookassa_create_failed — сбой, можно повторить.
   * Донат НЕ даёт Pro. Тексты ошибок — src/lib/donation.js.
   */
  donations: {
    create: amount => request('/donations', { method: 'POST', body: JSON.stringify({ amount }) }),
  },

  /*
   * Mentalix Pro (PRO-002b/c): разбор недели, план на 7 дней, прогресс.
   * Контракт — backend/pro/router.py. Ошибки двух видов:
   *   HTTPException → body.detail ('pro_required', 'pro_report_disabled',
   *     'pro_plan_disabled', 'invalid_week_start', 'version_conflict', …);
   *   JSONResponse → body.code ('consent_required', 'insufficient_data',
   *     'generation_in_progress', 'report_required', 'rebuild_conflict', …).
   * У GET отчёта/плана нет признака generation_in_progress и нет ETag/версии:
   * после POST-ответа 409 generation_in_progress выполняется ограниченный
   * опрос GET до ready (proGenerationPolling), повторная POST-генерация
   * не отправляется. week_start не передаётся — backend берёт последнюю
   * завершённую неделю; неделю разбора и неделю действий разделяет
   * plan_week_start.
   */
  pro: {
    getReport: weekStart =>
      request(withQuery('/pro/report', weekStart ? { week_start: weekStart } : {})),

    createReport: weekStart =>
      request('/pro/report', {
        method: 'POST',
        timeoutMs: PRO_GENERATE_TIMEOUT_MS,
        body: JSON.stringify(weekStart ? { week_start: weekStart } : {}),
      }),

    getPlan: weekStart =>
      request(withQuery('/pro/plan', weekStart ? { week_start: weekStart } : {})),

    createPlan: (weekStart, rebuild = false) =>
      request('/pro/plan', {
        method: 'POST',
        timeoutMs: PRO_GENERATE_TIMEOUT_MS,
        body: JSON.stringify({
          ...(weekStart ? { week_start: weekStart } : {}),
          ...(rebuild ? { rebuild: true } : {}),
        }),
      }),

    patchPlanItem: (itemId, patch) =>
      request(`/pro/plan/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),

    setPlanItemStatus: (itemId, status) =>
      request(`/pro/plan/${itemId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      }),

    getProgress: weekStart =>
      request(withQuery('/pro/progress', weekStart ? { week_start: weekStart } : {})),
  },

  // MXL-EVENTS: только факт действия (event_type/entity_type/entity_id) —
  // без текстов рефлексии, ответов чек-ина или содержимого чата.
  // Контракт POST /api/events (#1161): entity_id — целое число или null,
  // иначе сервер отвечает 422 и событие теряется.
  events: {
    log: (userId, eventType, entityType = null, entityId = null) =>
      request('/events', {
        silentDiagnostics: true,
        method: 'POST',
        body: JSON.stringify({
          user_id: userId,
          event_type: eventType,
          entity_type: entityType,
          entity_id: Number.isInteger(entityId) ? entityId : null,
        }),
      }),
  },

  returnFlow: {
    log: (event, idempotencyKey, occurredAt = new Date().toISOString(), flow = 'morning_v1') =>
      request('/return-flow/events', {
        silentDiagnostics: true,
        method: 'POST',
        body: JSON.stringify({
          flow,
          event,
          idempotency_key: idempotencyKey,
          occurred_at: occurredAt,
        }),
      }),
  },

  daimon: {
    board: () => request('/daimon/board'),
    state: userId => request(withQuery('/daimon/state', { user_id: userId })),
    createGame: (userId, gameRequest) =>
      request('/daimon/games', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, request: gameRequest }),
      }),
    roll: userId =>
      request('/daimon/roll', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId }),
      }),
    chat: (userId, message) =>
      request('/daimon/chat', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, message }),
      }),
    // Разговор клетки: сервер хранит реплики Даймона с move_id.
    history: (userId, moveId) =>
      request(
        withQuery('/mentalix/messages', {
          user_id: userId,
          persona: 'daimon',
          ...(moveId ? { move_id: moveId } : {}),
        })
      ),
    insight: (userId, text, skip = false) =>
      request('/daimon/insight', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, text, skip }),
      }),
    summary: (userId, gameId) =>
      request('/daimon/summary', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId, game_id: gameId }),
      }),
    games: userId => request(withQuery('/daimon/games', { user_id: userId })),
  },

  health: {
    check: () => request('/health', { silentDiagnostics: true }),
  },
}
