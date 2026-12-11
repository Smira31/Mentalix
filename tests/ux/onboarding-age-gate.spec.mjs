import { expect, test } from '@playwright/test'

async function openOnboarding(page) {
  await page.addInitScript(() => {
    localStorage.setItem('mentalix_web_user', JSON.stringify({ id: 900001, first_name: 'Тест' }))
    localStorage.removeItem('mx-onboarded-v2')
    localStorage.removeItem('mx-onboarding-progress')
  })
  await page.goto('/')
  await expect(page.getByTestId('onboarding-start')).toBeVisible()
}

test('новый 1-экранный вход показывает канонический смысл, карточку первого шага и пометку 18+', async ({ page }) => {
  await openOnboarding(page)
  await expect(page.getByText('Тихое место, чтобы замечать свою жизнь, пока она идёт.')).toBeVisible()
  await expect(page.getByText('ПЕРВЫЙ ШАГ · 1 МИН')).toBeVisible()
  await expect(page.getByText(/18 лет/)).toBeVisible()
  await expect(page.getByTestId('onboarding-browse')).toBeVisible()
})

test('кнопка «Сначала осмотреться» завершает онбординг и открывает главный экран', async ({ page }) => {
  await openOnboarding(page)
  await page.getByTestId('onboarding-browse').click()
  await expect(page.getByTestId('onboarding-start')).toHaveCount(0)
})
