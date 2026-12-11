import { useCallback, useMemo, useState } from 'react'
import { ArrowLeft, BookmarkCheck, CalendarDays, Download, Lock, Share2 } from 'lucide-react'

import {
  DAY_FRAMES,
  buildWeekSlots,
  composePublicDayCard,
  composeWeekSummary,
  getDefaultDayMode,
  getOptionLabel,
  resolveTargetDate,
} from './engine'
import { loadDayEntries, saveDayEntry } from './storage'
import {
  CARD_FORMATS,
  canvasToBlob,
  renderDayCardToCanvas,
  renderWeekCardToCanvas,
  shareOrDownloadPng,
} from './canvasCard'
import './DayIn4FramesScreen.css'

const BOT_USERNAME = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'Mentalix_club_bot'

export default function DayIn4FramesScreen() {
  const [entriesMap, setEntriesMap] = useState(() => loadDayEntries())
  const [dayMode, setDayMode] = useState(() => getDefaultDayMode(new Date()))
  const [view, setView] = useState('intro') // 'intro' | 'quiz' | 'result' | 'week'
  const [stepIndex, setStepIndex] = useState(0)
  const [answers, setAnswers] = useState({ plot: '', attention: '', voice: '', memory: '' })
  const [activeCard, setActiveCard] = useState(null)
  const [activePrivateVoice, setActivePrivateVoice] = useState('')
  const [activeDateKey, setActiveDateKey] = useState('')
  const [formatId, setFormatId] = useState('feed')
  const [exportBusy, setExportBusy] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [savedNotice, setSavedNotice] = useState(false)

  const yesterdayMeta = useMemo(() => resolveTargetDate('yesterday', new Date()), [])
  const todayMeta = useMemo(() => resolveTargetDate('today', new Date()), [])
  const selectedMeta = dayMode === 'yesterday' ? yesterdayMeta : todayMeta

  const savedCount = Object.keys(entriesMap).length
  const weekSlots = useMemo(
    () => buildWeekSlots(entriesMap, selectedMeta.dateKey),
    [entriesMap, selectedMeta.dateKey]
  )
  const weekSummary = useMemo(() => composeWeekSummary(entriesMap), [entriesMap])

  const startQuiz = useCallback(() => {
    setAnswers({ plot: '', attention: '', voice: '', memory: '' })
    setStepIndex(0)
    setStatusMessage('')
    setSavedNotice(false)
    setView('quiz')
  }, [])

  const handleSelectOption = useCallback(
    (frameId, optionId) => {
      const nextAnswers = { ...answers, [frameId]: optionId }
      setAnswers(nextAnswers)

      if (stepIndex < DAY_FRAMES.length - 1) {
        setStepIndex(stepIndex + 1)
        return
      }

      // Финал: ответ №3 («Голос») не передаётся в генератор публичной карточки.
      const card = composePublicDayCard({
        plot: nextAnswers.plot,
        attention: nextAnswers.attention,
        memory: nextAnswers.memory,
        dateKey: selectedMeta.dateKey,
        shortDate: selectedMeta.shortDate,
      })
      setActiveCard(card)
      setActivePrivateVoice(getOptionLabel('voice', nextAnswers.voice))
      setActiveDateKey(selectedMeta.dateKey)
      setSavedNotice(Boolean(entriesMap[selectedMeta.dateKey]))
      setStatusMessage('')
      setView('result')
    },
    [answers, entriesMap, selectedMeta.dateKey, selectedMeta.shortDate, stepIndex]
  )

  const handleStepBack = useCallback(() => {
    if (stepIndex > 0) {
      setStepIndex(stepIndex - 1)
    } else {
      setView('intro')
    }
  }, [stepIndex])

  const handleExportDayCard = useCallback(
    async preferShare => {
      if (!activeCard || exportBusy) return
      setExportBusy(true)
      setStatusMessage('')
      try {
        const canvas = await renderDayCardToCanvas(activeCard, formatId)
        const blob = await canvasToBlob(canvas)
        const suffix = formatId === 'story' ? '1080x1920' : '1080x1350'
        const filename = `mentalix-day-${activeCard.dateKey}-${suffix}.png`
        const result = await shareOrDownloadPng({
          blob,
          filename,
          title: `${activeCard.title} - Mentalix`,
          preferShare,
        })
        if (result.method === 'download') {
          setStatusMessage('Карточка PNG сохранена на устройство.')
        } else if (result.method === 'share') {
          setStatusMessage('Готово к отправке.')
        }
      } catch {
        setStatusMessage('Не удалось собрать PNG. Попробуй ещё раз.')
      } finally {
        setExportBusy(false)
      }
    },
    [activeCard, exportBusy, formatId]
  )

  const handleSaveToWeek = useCallback(() => {
    if (!activeCard) return
    const nextMap = saveDayEntry({
      dateKey: activeCard.dateKey,
      shortDate: activeCard.shortDate,
      answers,
      publicCard: activeCard,
    })
    setEntriesMap(nextMap)
    setSavedNotice(true)
    setStatusMessage('')
    setView('week')
  }, [activeCard, answers])

  const handleOpenSavedEntry = useCallback(entry => {
    if (!entry?.publicCard) return
    setActiveCard({
      ...entry.publicCard,
      dateKey: entry.dateKey,
      shortDate: entry.shortDate,
    })
    setActivePrivateVoice(getOptionLabel('voice', entry.answers?.voice))
    setActiveDateKey(entry.dateKey)
    setSavedNotice(true)
    setStatusMessage('')
    setView('result')
  }, [])

  const handleExportWeekCard = useCallback(async () => {
    if (!weekSummary || exportBusy) return
    setExportBusy(true)
    setStatusMessage('')
    try {
      const canvas = await renderWeekCardToCanvas(weekSummary, formatId)
      const blob = await canvasToBlob(canvas)
      const suffix = formatId === 'story' ? '1080x1920' : '1080x1350'
      const filename = `mentalix-week-${suffix}.png`
      const result = await shareOrDownloadPng({
        blob,
        filename,
        title: 'Моя живая неделя - Mentalix',
        preferShare: true,
      })
      if (result.method === 'download') {
        setStatusMessage('Карточка недели PNG сохранена.')
      }
    } catch {
      setStatusMessage('Не удалось собрать карточку недели.')
    } finally {
      setExportBusy(false)
    }
  }, [exportBusy, formatId, weekSummary])

  const currentFrame = DAY_FRAMES[stepIndex]
  const lastSavedEntry = useMemo(() => {
    const keys = Object.keys(entriesMap).sort()
    return keys.length > 0 ? entriesMap[keys[keys.length - 1]] : null
  }, [entriesMap])

  return (
    <div className="d4-page">
      <div className="d4-shell">
        <header className="d4-topbar">
          {view === 'intro' ? (
            <>
              <span className="d4-brand">MENTALIX</span>
              <span className="d4-date-badge">{selectedMeta.shortDate}</span>
            </>
          ) : (
            <>
              <button
                type="button"
                className="d4-icon-btn"
                onClick={() => {
                  if (view === 'quiz') handleStepBack()
                  else if (view === 'result') setView('intro')
                  else setView('intro')
                }}
                data-testid="d4-back-button"
              >
                <ArrowLeft size={15} />
                {view === 'quiz' ? 'Назад' : 'В начало'}
              </button>
              <span className="d4-date-badge">
                {view === 'result' && activeCard ? activeCard.shortDate : selectedMeta.shortDate}
              </span>
            </>
          )}
        </header>

        {view === 'intro' && (
          <main className="d4-intro">
            <div className="d4-plates" aria-hidden="true">
              {DAY_FRAMES.map((frame, idx) => (
                <div key={frame.id} className={`d4-plate${idx === 0 ? ' is-active' : ''}`}>
                  <span className="d4-plate__bar" />
                  <span className="d4-plate__num">{frame.number}</span>
                </div>
              ))}
            </div>

            <p className="d4-eyebrow">День в четырёх кадрах</p>
            <h1 className="d4-title">Как бы назывался фильм про твой день?</h1>
            <p className="d4-subtitle">4 ответа · 60 секунд · Без регистрации</p>

            <div className="d4-day-toggle" role="radiogroup" aria-label="Выбор дня">
              <button
                type="button"
                role="radio"
                aria-checked={dayMode === 'yesterday'}
                className={`d4-day-toggle__btn${dayMode === 'yesterday' ? ' is-selected' : ''}`}
                onClick={() => setDayMode('yesterday')}
                data-testid="d4-mode-yesterday"
              >
                <span className="d4-day-toggle__label">Вчера</span>
                <span className="d4-day-toggle__date">{yesterdayMeta.shortDate}</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={dayMode === 'today'}
                className={`d4-day-toggle__btn${dayMode === 'today' ? ' is-selected' : ''}`}
                onClick={() => setDayMode('today')}
                data-testid="d4-mode-today"
              >
                <span className="d4-day-toggle__label">Сегодня</span>
                <span className="d4-day-toggle__date">{todayMeta.shortDate}</span>
              </button>
            </div>

            <button
              type="button"
              className="d4-primary-btn"
              onClick={startQuiz}
              data-testid="d4-start-button"
            >
              Собрать {dayMode === 'yesterday' ? 'вчерашний день' : 'сегодняшний день'}
            </button>

            {savedCount > 0 && (
              <button
                type="button"
                className="d4-ghost-link"
                onClick={() => setView('week')}
                data-testid="d4-open-week-button"
              >
                <CalendarDays size={16} />
                Моя живая неделя ({Math.min(savedCount, 7)}/7)
              </button>
            )}

            <a className="d4-ghost-link" href="/">
              Открыть весь Mentalix
            </a>
          </main>
        )}

        {view === 'quiz' && currentFrame && (
          <main className="d4-quiz">
            <div className="d4-plates" aria-hidden="true">
              {DAY_FRAMES.map((frame, idx) => {
                const isDone = idx < stepIndex
                const isActive = idx === stepIndex
                const isPrivate = frame.privateOnly
                return (
                  <div
                    key={frame.id}
                    className={`d4-plate${isActive ? ' is-active' : ''}${isDone ? ' is-done' : ''}${isPrivate ? ' is-private' : ''}`}
                  >
                    <span className="d4-plate__bar" />
                    <span className="d4-plate__num">{frame.number}</span>
                  </div>
                )
              })}
            </div>

            <div className="d4-step-meta">
              <span className="d4-step-code">
                {currentFrame.number} · {currentFrame.label}
              </span>
              {currentFrame.privateOnly && (
                <span className="d4-privacy-pill" data-testid="d4-private-badge">
                  <Lock size={12} />
                  {currentFrame.privacyNote}
                </span>
              )}
            </div>

            <h2 className="d4-question">{currentFrame.question}</h2>

            <div className="d4-options">
              {currentFrame.options.map(option => {
                const selected = answers[currentFrame.id] === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    className={`d4-option${selected ? ' is-selected' : ''}`}
                    onClick={() => handleSelectOption(currentFrame.id, option.id)}
                    data-testid={`d4-option-${currentFrame.id}-${option.id}`}
                  >
                    <span>{option.label}</span>
                    <span className="d4-option__dot" aria-hidden="true" />
                  </button>
                )
              })}
            </div>
          </main>
        )}

        {view === 'result' && activeCard && (
          <main>
            <article
              className={`d4-card-preview${activeCard.tone === 'azure' ? ' is-azure' : ''}`}
              data-testid="d4-result-card"
            >
              <div className="d4-card-preview__head">
                <span className="d4-card-preview__kicker">ДЕНЬ В ЧЕТЫРЁХ КАДРАХ</span>
                <span className="d4-card-preview__date">{activeCard.shortDate}</span>
              </div>

              <div className="d4-card-preview__plates" aria-hidden="true">
                {['01', '02', '03', '04'].map((num, idx) => (
                  <div key={num} className={`d4-mini-plate${idx === 2 ? ' is-private' : ''}`}>
                    <span className="d4-mini-plate__line" />
                    <span className="d4-mini-plate__num">{num}</span>
                  </div>
                ))}
              </div>

              <h1 className="d4-card-preview__title" data-testid="d4-result-title">
                {activeCard.title}
              </h1>
              <p className="d4-card-preview__line" data-testid="d4-result-line">
                {activeCard.line}
              </p>

              {activeCard.publicTags?.length > 0 && (
                <div className="d4-card-preview__tags">
                  {activeCard.publicTags.map(tag => (
                    <span key={tag.frame} className="d4-tag">
                      {tag.frame} · {tag.label}
                    </span>
                  ))}
                </div>
              )}

              <div className="d4-card-preview__foot">
                <span className="d4-card-preview__prompt">А какой кадр у тебя?</span>
                <div className="d4-card-preview__brandrow">
                  <span className="d4-card-preview__brand">MENTALIX</span>
                  <span className="d4-card-preview__url">app.mentalix.space/day</span>
                </div>
              </div>
            </article>

            <div className="d4-format-row" role="radiogroup" aria-label="Формат карточки PNG">
              {Object.values(CARD_FORMATS).map(fmt => (
                <button
                  key={fmt.id}
                  type="button"
                  role="radio"
                  aria-checked={formatId === fmt.id}
                  className={`d4-format-btn${formatId === fmt.id ? ' is-selected' : ''}`}
                  onClick={() => setFormatId(fmt.id)}
                  data-testid={`d4-format-${fmt.id}`}
                >
                  <span>{fmt.label}</span>
                  <span className="d4-format-btn__sub">
                    {fmt.width}×{fmt.height}
                  </span>
                </button>
              ))}
            </div>

            {statusMessage && (
              <p className="d4-status-msg" role="status">
                {statusMessage}
              </p>
            )}

            <div className="d4-actions">
              <button
                type="button"
                className="d4-primary-btn"
                disabled={exportBusy}
                onClick={() => handleExportDayCard(true)}
                data-testid="d4-share-button"
              >
                <Share2 size={17} />
                {exportBusy ? 'Собираю PNG…' : 'Поделиться карточкой'}
              </button>

              <div className="d4-actions-row">
                <button
                  type="button"
                  className="d4-secondary-btn"
                  disabled={exportBusy}
                  onClick={() => handleExportDayCard(false)}
                  data-testid="d4-download-button"
                >
                  <Download size={16} />
                  Скачать PNG
                </button>

                <button
                  type="button"
                  className="d4-secondary-btn"
                  onClick={handleSaveToWeek}
                  data-testid="d4-save-week-button"
                >
                  <BookmarkCheck size={16} />
                  {savedNotice && entriesMap[activeDateKey] ? 'Моя неделя' : 'В мою неделю'}
                </button>
              </div>
            </div>

            {activePrivateVoice && (
              <section className="d4-private-box" aria-label="Приватная запись">
                <div className="d4-private-box__head">
                  <Lock size={13} />
                  <span>Кадр 03 · Только в твоём локальном архиве (на карточке его нет)</span>
                </div>
                <p className="d4-private-box__val">Внутренний голос: {activePrivateVoice}</p>
              </section>
            )}
          </main>
        )}

        {view === 'week' && (
          <main>
            <div className="d4-week-head">
              <p className="d4-eyebrow">Твоя живая неделя</p>
              <h1 className="d4-week-title">
                {weekSummary?.isComplete
                  ? 'Неделя собрана · 7 из 7'
                  : `${Math.min(savedCount, 7)} из 7 кадров`}
              </h1>
              <p className="d4-week-sub">
                Сохраняется локально в браузере без регистрации. Пропуски ничего не обнуляют.
              </p>
            </div>

            <div className="d4-week-grid" data-testid="d4-week-slots">
              {weekSlots.map(slot => {
                const filled = Boolean(slot.entry)
                const isAzure = slot.entry?.publicCard?.tone === 'azure'
                if (filled) {
                  return (
                    <button
                      key={slot.dateKey}
                      type="button"
                      className={`d4-week-slot is-filled${isAzure ? ' is-azure' : ''}`}
                      onClick={() => handleOpenSavedEntry(slot.entry)}
                    >
                      <div className="d4-week-slot__left">
                        <span className="d4-week-slot__date">{slot.shortDate}</span>
                        <span className="d4-week-slot__name">{slot.entry.publicCard.title}</span>
                      </div>
                      <span className="d4-week-slot__index">0{slot.slotIndex}</span>
                    </button>
                  )
                }
                return (
                  <div key={slot.dateKey} className="d4-week-slot">
                    <div className="d4-week-slot__left">
                      <span className="d4-week-slot__date">{slot.shortDate}</span>
                      <span className="d4-week-slot__empty">
                        {slot.weekdayShort} · свободная пластина
                      </span>
                    </div>
                    <span className="d4-week-slot__index">0{slot.slotIndex}</span>
                  </div>
                )
              })}
            </div>

            {statusMessage && (
              <p className="d4-status-msg" role="status">
                {statusMessage}
              </p>
            )}

            {weekSummary?.isComplete && (
              <div className="d4-actions">
                <button
                  type="button"
                  className="d4-primary-btn"
                  disabled={exportBusy}
                  onClick={handleExportWeekCard}
                  data-testid="d4-export-week-button"
                >
                  <Download size={17} />
                  {exportBusy ? 'Собираю PNG…' : 'Скачать карточку «Моя живая неделя»'}
                </button>
              </div>
            )}

            <section className="d4-remind-card">
              <h2 className="d4-remind-card__title">Не потерять завтрашний кадр</h2>
              <p className="d4-remind-card__text">
                {lastSavedEntry
                  ? `Последний кадр (${lastSavedEntry.shortDate}) - «${lastSavedEntry.publicCard.title}». В Telegram-боте можно включить тихое вечернее напоминание в 20:30, чтобы сравнить следующий день.`
                  : 'В Telegram-боте можно включить тихое вечернее напоминание в 20:30, чтобы собирать неделю без лишнего шума.'}
              </p>
              <div className="d4-actions-row">
                <a
                  className="d4-secondary-btn"
                  href={`https://t.me/${BOT_USERNAME}?start=src_day_week`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Telegram · 20:30
                </a>
                <a className="d4-secondary-btn" href="/">
                  Весь Mentalix
                </a>
              </div>
            </section>

            <button
              type="button"
              className="d4-ghost-link"
              style={{ width: '100%' }}
              onClick={() => setView('intro')}
            >
              Собрать ещё один день
            </button>
          </main>
        )}
      </div>
    </div>
  )
}
