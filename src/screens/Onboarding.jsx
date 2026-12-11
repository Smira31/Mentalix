import { useState } from 'react'
import { platform } from '../platform'
import OwlMark from '../components/OwlMark'
import { DEFAULT_REVIEW_HOUR } from '../lib/todayCardState'
import { now as clockNow } from '../lib/clock'
import {
  useFullscreenSurface,
  FULLSCREEN_SHELL_CLASS,
  FULLSCREEN_SCROLL_CLASS,
} from '../lib/fullscreenSurface'
import './Onboarding.css'

// ── Онбординг v2: 1 спокойный экран входа → сразу первый шаг (MPTV) ──

function onboardingGreeting(hour) {
  if (hour >= 5 && hour <= 11) return 'доброе утро.'
  if (hour >= 12 && hour <= 17) return 'добрый день.'
  if (hour >= 18 && hour <= 22) return 'добрый вечер.'
  return 'тихой ночи.'
}

function clearLegacyProgress() {
  try {
    localStorage.removeItem('mx-onboarding-progress')
  } catch {
    // приватный режим/квота — не критично
  }
}

export default function Onboarding({ onFinish }) {
  const [submitting, setSubmitting] = useState(false)
  const { style: surfaceStyle } = useFullscreenSurface()

  const hour = clockNow().getHours()
  const isEvening = hour >= DEFAULT_REVIEW_HOUR
  const greeting = onboardingGreeting(hour)

  const firstStepKind = isEvening ? 'evening' : 'checkin'
  const firstStepTitle = isEvening ? 'Короткий разбор дня' : 'Отметь, как ты сейчас'
  const firstStepDesc = isEvening
    ? 'Без оценок и «надо» - просто спокойный итог дня за пару минут.'
    : 'Без советов и оценок - просто честный снимок этого момента.'

  function finish(action) {
    if (submitting) return
    setSubmitting(true)
    platform.haptic(action === 'browse' ? 'light' : 'medium')
    clearLegacyProgress()
    onFinish(action)
  }

  return (
    <div className={FULLSCREEN_SHELL_CLASS} style={surfaceStyle}>
      <div className={FULLSCREEN_SCROLL_CLASS}>
        <div className="mx-onboarding-step mx-onboarding-welcome w-full max-w-md flex-1 flex flex-col justify-between px-[var(--mx-screen-x)]">
          <div className="mx-onboarding-hero">
            <OwlMark size={88} className="mx-onboarding-owl text-cream" />
            <span className="mx-onboarding-eyebrow">MENTALIX</span>
            <h1 className="mx-onboarding-greeting font-display text-cream">{greeting}</h1>
            <p className="mx-onboarding-lead text-muted">
              Тихое место, чтобы замечать свою жизнь, пока она идёт.
            </p>
          </div>

          <section
            className="mx-onboarding-card rounded-[var(--mx-radius-card)]"
            aria-label="Первый шаг"
          >
            <div className="mx-onboarding-card__meta">
              <span className="mx-onboarding-card__dot" aria-hidden="true" />
              <span>ПЕРВЫЙ ШАГ · 1 МИН</span>
            </div>
            <h2 className="mx-onboarding-card__title font-display text-cream">
              {firstStepTitle}
            </h2>
            <p className="mx-onboarding-card__desc text-muted">{firstStepDesc}</p>
          </section>

          <div className="mx-onboarding-actions">
            <button
              type="button"
              onClick={() => finish(firstStepKind)}
              disabled={submitting}
              data-testid="onboarding-start"
              className="cta-pill mx-onboarding-primary"
            >
              Начать первый шаг
            </button>

            <button
              type="button"
              onClick={() => finish('browse')}
              disabled={submitting}
              data-testid="onboarding-browse"
              className="mx-onboarding-secondary"
            >
              Сначала осмотреться
            </button>

            <p className="mx-onboarding-legal">
              Продолжая, подтверждаешь, что тебе есть 18 лет. Личные записи видны только тебе.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
