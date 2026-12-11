import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DAY_CARD_CATALOG,
  DAY_FRAMES,
  buildWeekSlots,
  composePublicDayCard,
  composeWeekSummary,
  getDefaultDayMode,
  resolveTargetDate,
} from '../../src/features/dayIn4Frames/engine.js'

test('getDefaultDayMode switches at 14:00 local time', () => {
  assert.equal(getDefaultDayMode(new Date(2026, 11, 11, 0, 0)), 'yesterday')
  assert.equal(getDefaultDayMode(new Date(2026, 11, 11, 13, 59)), 'yesterday')
  assert.equal(getDefaultDayMode(new Date(2026, 11, 11, 14, 0)), 'today')
  assert.equal(getDefaultDayMode(new Date(2026, 11, 11, 23, 59)), 'today')
})

test('resolveTargetDate pins concrete calendar date instead of relative label', () => {
  const now = new Date(2026, 11, 11, 10, 30)
  const yesterday = resolveTargetDate('yesterday', now)
  const today = resolveTargetDate('today', now)

  assert.equal(yesterday.dateKey, '2026-12-10')
  assert.equal(yesterday.shortDate, '10 ДЕК')
  assert.equal(today.dateKey, '2026-12-11')
  assert.equal(today.shortDate, '11 ДЕК')
})

test('answer #3 (voice) NEVER affects public card title, line, tone or tags', () => {
  const voiceFrame = DAY_FRAMES.find(f => f.id === 'voice')
  assert.equal(voiceFrame.privateOnly, true)

  const sampleCombos = [
    { plot: 'my_plans', attention: 'small_tasks', memory: 'calm_moment' },
    { plot: 'others_requests', attention: 'aimless_screen', memory: 'conversation' },
    { plot: 'circumstances', attention: 'people', memory: 'own_step' },
    { plot: 'own_rhythm', attention: 'rest', memory: 'nothing_yet' },
  ]

  for (const combo of sampleCombos) {
    const baseline = composePublicDayCard({
      ...combo,
      dateKey: '2026-12-11',
      shortDate: '11 ДЕК',
    })

    for (const voiceOption of voiceFrame.options) {
      const withVoice = composePublicDayCard({
        ...combo,
        voice: voiceOption.id,
        dateKey: '2026-12-11',
        shortDate: '11 ДЕК',
      })
      assert.deepEqual(withVoice, baseline)
      assert.equal(
        withVoice.publicTags.some(tag => tag.frame === '03'),
        false
      )
    }
  }
})

test('catalog contains 24-30 editorial titles, all 6 spec examples, and zero em-dashes', () => {
  assert.ok(DAY_CARD_CATALOG.length >= 24 && DAY_CARD_CATALOG.length <= 30)

  const titles = new Set(DAY_CARD_CATALOG.map(item => item.title))
  for (const required of [
    'Без остановки',
    'Без лишнего шума',
    'Ещё пять минут',
    'Не по моему сценарию',
    'Шаг вперёд',
    'Пока без названия',
  ]) {
    assert.ok(titles.has(required), `Missing required spec title: ${required}`)
  }

  for (const item of DAY_CARD_CATALOG) {
    assert.equal(item.title.includes('—'), false, `Em-dash in title: ${item.title}`)
    assert.equal(item.line.includes('—'), false, `Em-dash in line: ${item.line}`)
  }
})

test('buildWeekSlots keeps 7 slots without resetting streaks on skipped days', () => {
  const entries = {
    '2026-12-01': {
      dateKey: '2026-12-01',
      shortDate: '1 ДЕК',
      publicCard: { title: 'Шаг вперёд', tone: 'amber' },
    },
    '2026-12-04': {
      dateKey: '2026-12-04',
      shortDate: '4 ДЕК',
      publicCard: { title: 'Ещё пять минут', tone: 'azure' },
    },
  }

  const slots = buildWeekSlots(entries, '2026-12-04')
  assert.equal(slots.length, 7)
  assert.equal(slots[0].dateKey, '2026-12-01')
  assert.equal(slots[0].entry.publicCard.title, 'Шаг вперёд')
  assert.equal(slots[1].dateKey, '2026-12-04')
  assert.equal(slots[1].entry.publicCard.title, 'Ещё пять минут')
  assert.equal(slots[2].entry, null)

  const partialSummary = composeWeekSummary(entries)
  assert.equal(partialSummary.count, 2)
  assert.equal(partialSummary.isComplete, false)
})

test('composeWeekSummary marks week complete at 7 saved days', () => {
  const entries = {}
  for (let d = 1; d <= 7; d += 1) {
    const key = `2026-12-0${d}`
    entries[key] = {
      dateKey: key,
      shortDate: `${d} ДЕК`,
      publicCard: { title: `День ${d}`, tone: d % 2 === 0 ? 'azure' : 'amber' },
    }
  }
  const summary = composeWeekSummary(entries)
  assert.equal(summary.count, 7)
  assert.equal(summary.isComplete, true)
  assert.equal(summary.rangeLabel, '1 ДЕК - 7 ДЕК')
  assert.equal(summary.days.length, 7)
})
