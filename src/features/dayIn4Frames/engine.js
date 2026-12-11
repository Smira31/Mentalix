// Детерминированный движок веб-витрины «День в четырёх кадрах» (V2).
// Правило приватности: ответ №3 («Голос») НИКОГДА не участвует в расчёте
// публичного названия, фразы или палитры карточки.

export const DAY_FRAMES = [
  {
    id: 'plot',
    number: '01',
    label: 'Сюжет',
    question: 'Что больше всего определяло ход дня?',
    privateOnly: false,
    options: [
      { id: 'my_plans', label: 'Мои планы' },
      { id: 'others_requests', label: 'Просьбы других' },
      { id: 'circumstances', label: 'Обстоятельства' },
      { id: 'own_rhythm', label: 'Мой собственный ритм' },
    ],
  },
  {
    id: 'attention',
    number: '02',
    label: 'Внимание',
    question: 'Куда чаще уходило внимание?',
    privateOnly: false,
    options: [
      { id: 'important_work', label: 'Важное дело' },
      { id: 'people', label: 'Люди' },
      { id: 'small_tasks', label: 'Мелкие задачи' },
      { id: 'aimless_screen', label: 'Экран без конкретной цели' },
      { id: 'rest', label: 'Отдых' },
      { id: 'unsure', label: 'Не могу выделить' },
    ],
  },
  {
    id: 'voice',
    number: '03',
    label: 'Голос',
    question: 'Какая фраза чаще звучала в голове?',
    privateOnly: true,
    privacyNote: 'Только для тебя - не попадёт на карточку',
    options: [
      { id: 'faster', label: '«Надо быстрее»' },
      { id: 'better', label: '«Мог бы лучше»' },
      { id: 'step_by_step', label: '«Шаг за шагом»' },
      { id: 'enough_today', label: '«На сегодня достаточно»' },
      { id: 'unnoticed', label: 'Не замечал' },
    ],
  },
  {
    id: 'memory',
    number: '04',
    label: 'Память',
    question: 'Что из этого дня хочется сохранить?',
    privateOnly: false,
    options: [
      { id: 'conversation', label: 'Разговор' },
      { id: 'own_step', label: 'Собственный шаг' },
      { id: 'calm_moment', label: 'Спокойный момент' },
      { id: 'surprise', label: 'Неожиданность' },
      { id: 'nothing_yet', label: 'Пока ничего' },
    ],
  },
]

const MONTHS_SHORT_UPPER = [
  'ЯНВ',
  'ФЕВ',
  'МАР',
  'АПР',
  'МАЙ',
  'ИЮН',
  'ИЮЛ',
  'АВГ',
  'СЕН',
  'ОКТ',
  'НОЯ',
  'ДЕК',
]

const MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
]

const WEEKDAYS_SHORT = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ']

// 00:00-13:59 -> по умолчанию «Вчера»; 14:00-23:59 -> «Сегодня».
export function getDefaultDayMode(now = new Date()) {
  return now.getHours() < 14 ? 'yesterday' : 'today'
}

export function formatDateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseDateKey(dateKey) {
  const [y, m, d] = String(dateKey || '')
    .split('-')
    .map(Number)
  if (!y || !m || !d) return new Date()
  return new Date(y, m - 1, d, 12, 0, 0, 0)
}

export function formatShortDate(date) {
  return `${date.getDate()} ${MONTHS_SHORT_UPPER[date.getMonth()]}`
}

export function formatFullDate(date) {
  return `${date.getDate()} ${MONTHS_GENITIVE[date.getMonth()]}`
}

export function formatWeekdayShort(date) {
  return WEEKDAYS_SHORT[date.getDay()]
}

export function resolveTargetDate(mode = 'today', now = new Date()) {
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0)
  if (mode === 'yesterday') {
    target.setDate(target.getDate() - 1)
  }
  return {
    mode: mode === 'yesterday' ? 'yesterday' : 'today',
    dateKey: formatDateKey(target),
    shortDate: formatShortDate(target),
    fullDate: formatFullDate(target),
    weekdayShort: formatWeekdayShort(target),
  }
}

// 28 редакторских названий дней и финальных фраз в голосе Mentalix.
// Без оценок, без диагнозов, без длинных тире, без упоминания ответа №3.
export const DAY_CARD_CATALOG = [
  {
    id: 'nonstop',
    title: 'Без остановки',
    line: 'День собрался из мелочей. Запомнить хочется минуту тишины.',
    tone: 'amber',
    match: { attention: ['small_tasks'], memory: ['calm_moment'] },
  },
  {
    id: 'no_extra_noise',
    title: 'Без лишнего шума',
    line: 'Ничего грандиозного. Зато было время просто пожить.',
    tone: 'azure',
    match: { plot: ['own_rhythm'], attention: ['rest', 'unsure'], memory: ['calm_moment'] },
  },
  {
    id: 'five_more_minutes',
    title: 'Ещё пять минут',
    line: 'Внимание ушло в экран. А запомнился разговор.',
    tone: 'azure',
    match: { attention: ['aimless_screen'], memory: ['conversation'] },
  },
  {
    id: 'not_my_script',
    title: 'Не по моему сценарию',
    line: 'Много чужих дел. И один маленький шаг для себя.',
    tone: 'amber',
    match: { plot: ['others_requests', 'circumstances'], memory: ['own_step'] },
  },
  {
    id: 'step_forward',
    title: 'Шаг вперёд',
    line: 'Не всё сразу. Зато один шаг, который хочется запомнить.',
    tone: 'amber',
    match: { plot: ['my_plans', 'own_rhythm'], memory: ['own_step'] },
  },
  {
    id: 'untitled_yet',
    title: 'Пока без названия',
    line: 'День шёл своим чередом. Главный кадр пока не нашёлся.',
    tone: 'azure',
    match: { memory: ['nothing_yet'] },
  },
  {
    id: 'glowing_rectangle',
    title: 'Свет от экрана',
    line: 'Часы растворились в ленте. Иногда достаточно просто это заметить.',
    tone: 'azure',
    match: { attention: ['aimless_screen'], memory: ['nothing_yet'] },
  },
  {
    id: 'screen_and_step',
    title: 'Вышел из ленты',
    line: 'Экран тянул на себя. Но один собственный шаг всё-таки случился.',
    tone: 'amber',
    match: { attention: ['aimless_screen'], memory: ['own_step'] },
  },
  {
    id: 'screen_and_pause',
    title: 'Пауза между вкладками',
    line: 'Экран забрал много времени. Зато один тихий момент остался твоим.',
    tone: 'azure',
    match: { attention: ['aimless_screen'], memory: ['calm_moment'] },
  },
  {
    id: 'screen_and_spark',
    title: 'Сквозь шум',
    line: 'Казалось, день уйдёт в экран. А в кадр попала неожиданность.',
    tone: 'amber',
    match: { attention: ['aimless_screen'], memory: ['surprise'] },
  },
  {
    id: 'on_my_terms',
    title: 'По своему плану',
    line: 'День держал форму. Внимание осталось там, где и должно было быть.',
    tone: 'amber',
    match: {
      plot: ['my_plans'],
      attention: ['important_work'],
      memory: ['own_step', 'calm_moment'],
    },
  },
  {
    id: 'deep_focus_talk',
    title: 'Дело и разговор',
    line: 'Многое успелось по делу. А в памяти осталась живая беседа.',
    tone: 'amber',
    match: { attention: ['important_work'], memory: ['conversation'] },
  },
  {
    id: 'unexpected_turn',
    title: 'Неожиданный поворот',
    line: 'Обстоятельства сдвинули планы. Но именно в этом оказался живой кадр.',
    tone: 'amber',
    match: { plot: ['circumstances'], memory: ['surprise'] },
  },
  {
    id: 'someone_elses_queue',
    title: 'В чужой очереди',
    line: 'День разобрали просьбы других. Тихий момент оказался на вес золота.',
    tone: 'azure',
    match: { plot: ['others_requests'], memory: ['calm_moment'] },
  },
  {
    id: 'for_others_still_human',
    title: 'Между чужих дел',
    line: 'Многое решалось для других. Зато один разговор остался по-настоящему тёплым.',
    tone: 'amber',
    match: { plot: ['others_requests'], memory: ['conversation'] },
  },
  {
    id: 'people_day',
    title: 'День про людей',
    line: 'Внимание было рядом с людьми. Разговор стал главным кадром.',
    tone: 'amber',
    match: { attention: ['people'], memory: ['conversation'] },
  },
  {
    id: 'among_people_own_step',
    title: 'Среди голосов',
    line: 'Вокруг было много людей. И всё же нашлось место для своего шага.',
    tone: 'amber',
    match: { attention: ['people'], memory: ['own_step'] },
  },
  {
    id: 'quiet_after_people',
    title: 'Тишина после встреч',
    line: 'День прошёл с людьми. А сохранить захотелось спокойную паузу.',
    tone: 'azure',
    match: { attention: ['people'], memory: ['calm_moment'] },
  },
  {
    id: 'thousand_details',
    title: 'Тысяча мелочей',
    line: 'День рассыпался на мелкие задачи. Но один свой шаг всё собрал.',
    tone: 'amber',
    match: { attention: ['small_tasks'], memory: ['own_step'] },
  },
  {
    id: 'details_and_talk',
    title: 'За списком дел',
    line: 'Мелочи тянули время. А запомнился не список, а разговор.',
    tone: 'amber',
    match: { attention: ['small_tasks'], memory: ['conversation'] },
  },
  {
    id: 'details_and_surprise',
    title: 'Мелочи и искра',
    line: 'Всё выглядело обычной суетой. Пока не случилась неожиданность.',
    tone: 'amber',
    match: { attention: ['small_tasks'], memory: ['surprise'] },
  },
  {
    id: 'own_tempo',
    title: 'В своём темпе',
    line: 'Без спешки и чужой гонки. День совпал с собственным дыханием.',
    tone: 'azure',
    match: {
      plot: ['own_rhythm'],
      attention: ['rest', 'important_work'],
      memory: ['calm_moment', 'own_step'],
    },
  },
  {
    id: 'earned_pause',
    title: 'Время выдохнуть',
    line: 'Отдых занял своё законное место. Спокойный кадр на память.',
    tone: 'azure',
    match: { attention: ['rest'], memory: ['calm_moment', 'conversation'] },
  },
  {
    id: 'rest_and_surprise',
    title: 'Лёгкий день',
    line: 'Когда никуда не бежишь, замечаешь неожиданное.',
    tone: 'azure',
    match: { attention: ['rest'], memory: ['surprise', 'own_step'] },
  },
  {
    id: 'weather_change',
    title: 'По встречному ветру',
    line: 'День диктовали обстоятельства. Но спокойный момент всё равно нашёлся.',
    tone: 'azure',
    match: { plot: ['circumstances'], memory: ['calm_moment'] },
  },
  {
    id: 'circumstances_talk',
    title: 'Вопреки расписанию',
    line: 'Планы сбились. Зато разговор оказался точнее любого расписания.',
    tone: 'amber',
    match: { plot: ['circumstances'], memory: ['conversation'] },
  },
  {
    id: 'blurred_frame',
    title: 'Кадр в расфокусе',
    line: 'Внимание не собралось в одну точку. Но один живой момент всё же остался.',
    tone: 'azure',
    match: {
      attention: ['unsure'],
      memory: ['conversation', 'own_step', 'calm_moment', 'surprise'],
    },
  },
  {
    id: 'surprise_in_plans',
    title: 'План с сюрпризом',
    line: 'День начался по плану. А запомнилась именно неожиданность.',
    tone: 'amber',
    match: { plot: ['my_plans', 'own_rhythm'], memory: ['surprise'] },
  },
]

function scoreTemplate(template, publicAnswers) {
  const { match } = template
  let score = 0
  let specificMatches = 0

  if (match.plot) {
    if (!match.plot.includes(publicAnswers.plot)) return -1
    score += 3
    specificMatches += 1
  }
  if (match.attention) {
    if (!match.attention.includes(publicAnswers.attention)) return -1
    score += 4
    specificMatches += 1
  }
  if (match.memory) {
    if (!match.memory.includes(publicAnswers.memory)) return -1
    score += 4
    specificMatches += 1
  }

  return score * 10 + specificMatches
}

export function getOptionLabel(frameId, optionId) {
  const frame = DAY_FRAMES.find(item => item.id === frameId)
  if (!frame) return ''
  return frame.options.find(opt => opt.id === optionId)?.label || ''
}

/**
 * Генерирует публичную карточку дня.
 * Входной объект намеренно деструктурируется только до plot, attention, memory:
 * поле voice (ответ №3) не читается и не может повлиять на результат.
 */
export function composePublicDayCard({ plot, attention, memory, dateKey, shortDate }) {
  const publicAnswers = { plot, attention, memory }

  let best = null
  let bestScore = -1

  for (const template of DAY_CARD_CATALOG) {
    const score = scoreTemplate(template, publicAnswers)
    if (score > bestScore) {
      best = template
      bestScore = score
    }
  }

  const fallback = DAY_CARD_CATALOG.find(item => item.id === 'untitled_yet') || DAY_CARD_CATALOG[0]
  const chosen = best || fallback

  return {
    id: chosen.id,
    title: chosen.title,
    line: chosen.line,
    tone: chosen.tone,
    dateKey: dateKey || formatDateKey(new Date()),
    shortDate: shortDate || formatShortDate(parseDateKey(dateKey)),
    publicTags: [
      { frame: '01', label: getOptionLabel('plot', plot) },
      { frame: '02', label: getOptionLabel('attention', attention) },
      { frame: '04', label: getOptionLabel('memory', memory) },
    ].filter(item => Boolean(item.label)),
  }
}

/**
 * Строит 7 слотов «Твоей живой недели» без обнуления за пропуски.
 * Если сохранено <= 7 дней, первые заполненные слоты привязаны к их реальным датам,
 * а оставшиеся до 7 слотов показывают ближайшие будущие даты.
 */
export function buildWeekSlots(entriesMap = {}, anchorDateKey = null) {
  const savedKeys = Object.keys(entriesMap || {})
    .filter(Boolean)
    .sort()

  const recentSaved = savedKeys.slice(-7)
  const slots = recentSaved.map((dateKey, idx) => {
    const date = parseDateKey(dateKey)
    return {
      slotIndex: idx + 1,
      dateKey,
      shortDate: formatShortDate(date),
      weekdayShort: formatWeekdayShort(date),
      entry: entriesMap[dateKey],
    }
  })

  let cursorDate =
    recentSaved.length > 0
      ? parseDateKey(recentSaved[recentSaved.length - 1])
      : anchorDateKey
        ? parseDateKey(anchorDateKey)
        : new Date()

  if (recentSaved.length === 0) {
    cursorDate = new Date(
      cursorDate.getFullYear(),
      cursorDate.getMonth(),
      cursorDate.getDate() - 1,
      12,
      0,
      0,
      0
    )
  }

  while (slots.length < 7) {
    cursorDate = new Date(
      cursorDate.getFullYear(),
      cursorDate.getMonth(),
      cursorDate.getDate() + 1,
      12,
      0,
      0,
      0
    )
    const key = formatDateKey(cursorDate)
    slots.push({
      slotIndex: slots.length + 1,
      dateKey: key,
      shortDate: formatShortDate(cursorDate),
      weekdayShort: formatWeekdayShort(cursorDate),
      entry: null,
    })
  }

  return slots
}

export function composeWeekSummary(entriesMap = {}) {
  const sortedEntries = Object.keys(entriesMap || {})
    .filter(Boolean)
    .sort()
    .slice(-7)
    .map(key => entriesMap[key])
    .filter(Boolean)

  if (sortedEntries.length === 0) return null

  const first = sortedEntries[0]
  const last = sortedEntries[sortedEntries.length - 1]
  const rangeLabel =
    first.shortDate === last.shortDate ? first.shortDate : `${first.shortDate} - ${last.shortDate}`

  return {
    count: sortedEntries.length,
    isComplete: sortedEntries.length >= 7,
    rangeLabel,
    days: sortedEntries.map(entry => ({
      dateKey: entry.dateKey,
      shortDate: entry.shortDate,
      title: entry.publicCard?.title || 'Пока без названия',
      tone: entry.publicCard?.tone || 'amber',
    })),
  }
}
