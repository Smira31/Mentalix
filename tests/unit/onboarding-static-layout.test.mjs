import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

const onboardingSource = fs.readFileSync(new URL('../../src/screens/Onboarding.jsx', import.meta.url), 'utf8')
const onboardingCss = fs.readFileSync(new URL('../../src/screens/Onboarding.css', import.meta.url), 'utf8')

test('welcome screen uses Card System v2 single-shell card and compact height media query', () => {
  assert.match(onboardingSource, /mx-onboarding-welcome/)
  assert.match(onboardingSource, /mx-onboarding-card/)
  assert.match(onboardingCss, /@media \(max-height: 640px\)/)
  assert.doesNotMatch(onboardingCss, /transition:\s*all/)
  assert.match(onboardingCss, /scale\(0\.97\)/)
})
