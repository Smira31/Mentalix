import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

const src = fs.readFileSync(new URL('../../src/screens/Onboarding.jsx', import.meta.url), 'utf8')

test('finish() guarded against double-submit', () => {
  assert.match(src, /function finish\(action\)\s*\{[\s\S]*if \(submitting\) return/)
  assert.match(src, /disabled=\{submitting\}/)
})

test('single-screen onboarding offers primary first step and browse option', () => {
  assert.match(src, /data-testid="onboarding-start"/)
  assert.match(src, /data-testid="onboarding-browse"/)
  assert.match(src, /18 лет/)
})

test('legacy mx-onboarding key is not written', () => {
  assert.doesNotMatch(src, /localStorage\.setItem\('mx-onboarding'/)
  assert.doesNotMatch(src, /mx-onboarding['"]\s*,\s*JSON\.stringify/)
})

test('uses Card System v2 spacing and radius tokens', () => {
  assert.match(src, /px-\[var\(--mx-screen-x\)\]/)
  assert.match(src, /rounded-\[var\(--mx-radius-card\)\]/)
})
