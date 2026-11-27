import { expect, test, type Page } from '@playwright/test'

declare global {
  interface Window {
    __TIDELINE_TEST__?: {
      advance(seconds: number): void
      inspect(): {
        score: number; health: number; remaining: number
        player: { x: number; y: number; angle: number }
        enemies: { kind: string; health: number; x: number; y: number }[]
        projectiles: number; blasts: number; shotsFired: { bow: number; broadside: number; enemy: number }; ended: boolean
      }
    }
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__tideline-test-clean__')) {
      localStorage.clear()
      sessionStorage.setItem('__tideline-test-clean__', 'true')
    }
  })
})

async function openMenu(page: Page): Promise<void> {
  await page.goto('/?e2e=1')
  await expect(page.getByRole('heading', { name: 'Rule the tide.' })).toBeVisible()
}

async function setOptions(page: Page, duration: number, spawn: number): Promise<void> {
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await page.getByLabel('Game session time').selectOption(`${duration}`)
  await page.getByLabel('Enemy spawn time').fill(`${spawn}`)
  await page.getByRole('button', { name: 'Save options' }).click()
  await expect(page.getByRole('heading', { name: 'Rule the tide.' })).toBeVisible()
}

async function launch(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Launch mission' }).click()
  await expect(page.getByLabel('Battle in progress')).toBeVisible({ timeout: 10_000 })
  await page.waitForFunction(() => Boolean(window.__TIDELINE_TEST__))
}

async function advance(page: Page, seconds: number): Promise<void> {
  await page.evaluate(value => window.__TIDELINE_TEST__?.advance(value), seconds)
}

async function inspect(page: Page) {
  return page.evaluate(() => window.__TIDELINE_TEST__!.inspect())
}

test('options validate, save and survive a refresh', async ({ page }) => {
  await openMenu(page)
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await expect(page.getByRole('heading', { name: 'Mission options' })).toBeVisible()
  await page.getByLabel('Game session time').selectOption('90')
  await page.getByLabel('Enemy spawn time').fill('31')
  await page.getByRole('button', { name: 'Save options' }).click()
  await expect(page.getByLabel('Enemy spawn time')).toHaveAttribute('max', '30')
  expect(await page.getByLabel('Enemy spawn time').evaluate(element => (element as HTMLInputElement).validity.rangeOverflow)).toBe(true)
  await page.getByLabel('Enemy spawn time').fill('5')
  await page.getByRole('button', { name: 'Save options' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await expect(page.getByLabel('Game session time')).toHaveValue('90')
  await expect(page.getByLabel('Enemy spawn time')).toHaveValue('5')
})

test('asset loading reports failure and can be retried', async ({ page }) => {
  await page.goto('/?e2e=1&asset-failure=once')
  await expect(page.getByRole('heading', { name: 'Rule the tide.' })).toBeVisible()
  await page.getByRole('button', { name: 'Launch mission' }).click()
  await expect(page.getByRole('heading', { name: 'Charts incomplete' })).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByLabel('Battle in progress')).toBeVisible({ timeout: 10_000 })
})

test('arena moves, rotates, respects the edge and stops at an island', async ({ page }) => {
  await openMenu(page)
  await setOptions(page, 120, 30)
  await launch(page)
  const before = await inspect(page)
  await page.keyboard.down('w')
  await advance(page, 1)
  await page.keyboard.up('w')
  const moved = await inspect(page)
  expect(moved.player.y).toBeLessThan(before.player.y - 100)
  await page.keyboard.down('d')
  await advance(page, 1)
  await page.keyboard.up('d')
  const rotated = await inspect(page)
  expect(rotated.player.angle).not.toBe(moved.player.angle)
  await page.keyboard.down('a')
  await advance(page, 0.125)
  await page.keyboard.up('a')
  await page.keyboard.down('w')
  await advance(page, 5)
  await page.keyboard.up('w')
  const atIsland = await inspect(page)
  expect(Math.hypot(atIsland.player.x - 1000, atIsland.player.y - 475)).toBeGreaterThanOrEqual(100)
  await page.getByRole('button', { name: 'Pause game' }).click()
  await page.getByRole('button', { name: 'Abandon mission' }).click()
  await launch(page)
  await page.keyboard.down('w')
  await advance(page, 20)
  await page.keyboard.up('w')
  expect((await inspect(page)).player.y).toBeGreaterThanOrEqual(21)
})

test('bow and broadside fire together and respect their separate cooldowns', async ({ page }) => {
  await openMenu(page)
  await setOptions(page, 120, 30)
  await launch(page)
  await page.keyboard.down('w')
  await page.keyboard.down('Space')
  await advance(page, 0.06)
  const first = await inspect(page)
  expect(first.shotsFired.bow).toBeGreaterThanOrEqual(1)
  await page.keyboard.down('j')
  await advance(page, 0.06)
  const volley = await inspect(page)
  expect(volley.shotsFired.broadside - first.shotsFired.broadside).toBe(3)
  await advance(page, 0.2)
  const cooling = await inspect(page)
  expect(cooling.shotsFired.broadside).toBe(volley.shotsFired.broadside)
  expect(cooling.player.y).toBeLessThan(first.player.y)
  await page.keyboard.up('w'); await page.keyboard.up('Space'); await page.keyboard.up('j')
  await page.getByRole('button', { name: 'Pause game' }).click()
  await page.getByRole('button', { name: 'Abandon mission' }).click()
})

test('both enemy types spawn on schedule and move under AI', async ({ page }) => {
  await openMenu(page)
  await setOptions(page, 120, 1)
  await launch(page)
  await advance(page, 1.2)
  expect((await inspect(page)).enemies.length).toBeGreaterThanOrEqual(1)
  await advance(page, 1.2)
  const state = await inspect(page)
  expect(state.enemies.some(enemy => enemy.kind === 'chaser')).toBeTruthy()
  expect(state.enemies.some(enemy => enemy.kind === 'shooter')).toBeTruthy()
  await advance(page, 3)
  expect((await inspect(page)).shotsFired.enemy).toBeGreaterThan(0)
  expect((await inspect(page)).health).toBeLessThanOrEqual(100)
})

test('enemy damage awards one point once per destroyed ship', async ({ page }) => {
  await openMenu(page)
  await setOptions(page, 120, 1)
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await page.getByLabel('Latency seed').fill('2')
  await page.getByRole('button', { name: '← Main menu' }).click()
  await launch(page)
  await advance(page, 1.2)
  const target = (await inspect(page)).enemies[0]
  expect(target).toBeTruthy()
  const ship = (await inspect(page)).player
  const desired = Math.atan2(target.y - ship.y, target.x - ship.x)
  const difference = Math.atan2(Math.sin(desired - ship.angle), Math.cos(desired - ship.angle))
  const turnKey = difference > 0 ? 'd' : 'a'
  await page.keyboard.down(turnKey)
  await advance(page, Math.abs(difference) / 2.65)
  await page.keyboard.up(turnKey)
  await page.keyboard.down('Space')
  await advance(page, 2.2)
  await page.keyboard.up('Space')
  const scored = await inspect(page)
  expect(scored.score).toBeGreaterThanOrEqual(1)
  await advance(page, 2)
  expect((await inspect(page)).score).toBe(scored.score)
})

test('time ending stops the simulation and result survives a refresh', async ({ page }) => {
  await openMenu(page)
  await setOptions(page, 60, 30)
  await launch(page)
  await advance(page, 60)
  await expect(page.getByRole('heading', { name: 'The passage is yours.' })).toBeVisible()
  await expect(page.getByText('Record confirmed')).toBeVisible({ timeout: 5_000 })
  const first = await page.evaluate(() => JSON.parse(localStorage.getItem('tideline.last-match.v1')!))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'The passage is yours.' })).toBeVisible()
  await expect(page.getByText('Record confirmed')).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tideline.last-match.v1')!).record.matchId)).toBe(first.record.matchId)
})

test('death ends the match and play again starts a clean session', async ({ page }) => {
  await openMenu(page)
  await setOptions(page, 60, 1)
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await page.getByLabel('Latency seed').fill('2')
  await page.getByRole('button', { name: '← Main menu' }).click()
  await launch(page)
  await advance(page, 60)
  await expect(page.getByRole('heading', { name: 'Your ship is lost.' })).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tideline.last-match.v1')!).record.reason)).toBe('destroyed')
  await page.getByRole('button', { name: 'Play again' }).click()
  await expect(page.getByLabel('Battle in progress')).toBeVisible()
  await page.waitForFunction(() => Boolean(window.__TIDELINE_TEST__))
  const fresh = await inspect(page)
  expect(fresh.health).toBe(100)
  expect(fresh.score).toBe(0)
  expect(fresh.remaining).toBe(60)
  expect(fresh.enemies).toHaveLength(0)
})

test('pause, blur and resume keep active time frozen', async ({ page }) => {
  await openMenu(page)
  await setOptions(page, 120, 30)
  await launch(page)
  await advance(page, 2)
  await page.getByRole('button', { name: 'Pause game' }).click()
  const pausedAt = (await inspect(page)).remaining
  await advance(page, 12)
  expect((await inspect(page)).remaining).toBe(pausedAt)
  await page.getByRole('button', { name: 'Resume mission' }).click()
  const resumedAt = (await inspect(page)).remaining
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(page.getByRole('heading', { name: 'Mission paused' })).toBeVisible()
  expect((await inspect(page)).remaining).toBeGreaterThan(resumedAt - 0.15)
  await page.getByRole('button', { name: 'Resume mission' }).click()
  await advance(page, 0.5)
  expect((await inspect(page)).remaining).toBeLessThan(pausedAt)
})

test('abandoning never records a result; menu navigation and touch controls remain usable', async ({ page, isMobile }) => {
  await openMenu(page)
  await setOptions(page, 120, 30)
  await launch(page)
  await page.getByRole('button', { name: 'Pause game' }).click()
  await page.getByRole('button', { name: 'Abandon mission' }).click()
  await page.getByRole('tab', { name: 'Match history' }).click()
  await expect(page.getByText('No records yet')).toBeVisible()
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await page.getByRole('button', { name: '← Main menu' }).click()
  await launch(page)
  if (isMobile) {
    const forward = page.getByRole('button', { name: 'Sail forward' })
    await expect(forward).toBeVisible()
    await forward.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 })
    await advance(page, 0.5)
    await forward.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 })
    expect((await inspect(page)).player.y).toBeLessThan(374)
  }
})

test('ranking and history load, paginate, and show an accessible error state', async ({ page }) => {
  await openMenu(page)
  await expect(page.getByRole('table')).toBeVisible()
  await expect(page.getByRole('row')).toHaveCount(7)
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(page.getByText('PAGE 2 / 2')).toBeVisible()
  await page.getByRole('tab', { name: 'Match history' }).click()
  await expect(page.getByText('No records yet')).toBeVisible()
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await page.getByLabel('Response scenario').selectOption('ranking-error')
  await page.getByRole('button', { name: '← Main menu' }).click()
  await page.getByRole('tab', { name: 'Ranking' }).click()
  await expect(page.getByText('Records could not be loaded.')).toBeVisible({ timeout: 7_000 })
  await expect(page.getByRole('button', { name: 'Retry request' })).toBeVisible()
})

test('completed match appears in ranking and history exactly once', async ({ page }) => {
  await openMenu(page)
  await setOptions(page, 60, 30)
  await launch(page)
  await advance(page, 60)
  await expect(page.getByRole('heading', { name: 'The passage is yours.' })).toBeVisible()
  await expect(page.getByText('Record confirmed')).toBeVisible({ timeout: 5_000 })
  await page.getByRole('button', { name: 'Main menu', exact: true }).click()
  await page.getByRole('tab', { name: 'Ranking' }).click()
  await expect(page.getByRole('cell', { name: /You/ })).toBeVisible()
  await page.getByRole('tab', { name: 'Match history' }).click()
  await expect(page.getByRole('cell', { name: 'You' })).toHaveCount(1)
})

test('a timed-out post recovers idempotently after the scenario is restored', async ({ page }) => {
  await openMenu(page)
  await setOptions(page, 60, 30)
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await page.getByLabel('Response scenario').selectOption('post-timeout')
  await page.getByRole('button', { name: '← Main menu' }).click()
  await launch(page)
  await advance(page, 60)
  await expect(page.getByRole('heading', { name: 'The passage is yours.' })).toBeVisible()
  await expect(page.getByText('Record waiting to sync')).toBeVisible({ timeout: 5_000 })
  const matchId = await page.evaluate(() => JSON.parse(localStorage.getItem('tideline.pending-matches.v1')!)[0].matchId)
  await page.reload()
  await expect(page.getByText('Record waiting to sync')).toBeVisible({ timeout: 5_000 })
  await page.getByRole('button', { name: 'Main menu', exact: true }).click()
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await page.getByLabel('Response scenario').selectOption('success')
  await page.getByRole('button', { name: '← Main menu' }).click()
  await page.getByRole('button', { name: /Retry pending/ }).click()
  await expect(page.getByText('Match saved to ranking and history.')).toBeVisible({ timeout: 5_000 })
  await page.getByRole('tab', { name: 'Match history' }).click()
  await expect(page.getByRole('cell', { name: 'You' })).toHaveCount(1)
  expect(await page.evaluate(id => JSON.parse(localStorage.getItem('tideline.confirmed-matches.v1')!).filter((item: { matchId: string }) => item.matchId === id).length, matchId)).toBe(1)
})

test('out-of-order ranking responses cannot replace the newer page', async ({ page }) => {
  await openMenu(page)
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await page.getByLabel('Response scenario').selectOption('out-of-order')
  await page.getByRole('button', { name: '← Main menu' }).click()
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(page.getByText('PAGE 2 / 2')).toBeVisible({ timeout: 5_000 })
  await page.waitForTimeout(1_600)
  await expect(page.getByText('PAGE 2 / 2')).toBeVisible()
  await expect(page.getByRole('row')).toHaveCount(2)
})

test('sound preference persists and unavailable registration recovers after refresh', async ({ page }) => {
  await openMenu(page)
  await page.getByRole('button', { name: 'Mission settings' }).click()
  const sound = page.getByRole('button', { name: 'Game sound' })
  await sound.click()
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  await page.reload()
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await expect(page.getByRole('button', { name: 'Game sound' })).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Game sound' }).click()
  await page.getByLabel('Response scenario').selectOption('end-unavailable')
  await page.getByRole('button', { name: '← Main menu' }).click()
  await page.evaluate(() => {
    ;(window as Window & { __soundSources?: string[] }).__soundSources = []
    HTMLMediaElement.prototype.play = function () {
      ;(window as Window & { __soundSources?: string[] }).__soundSources!.push(this.currentSrc || this.src)
      return Promise.resolve()
    }
  })
  await page.getByRole('button', { name: 'Launch mission' }).click()
  await expect(page.getByLabel('Battle in progress')).toBeVisible({ timeout: 10_000 })
  await expect.poll(() => page.evaluate(() => (window as Window & { __soundSources?: string[] }).__soundSources!.some(src => src.endsWith('/game_start.wav')))).toBe(true)
  await expect.poll(() => page.evaluate(() => (window as Window & { __soundSources?: string[] }).__soundSources!.some(src => src.endsWith('/ocean_ambience_loop.wav')))).toBe(true)
  await page.waitForFunction(() => Boolean(window.__TIDELINE_TEST__))
  await advance(page, 60)
  await expect(page.getByText('Record waiting to sync')).toBeVisible({ timeout: 5_000 })
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem('tideline.pending-matches.v1')!)[0].matchId)
  await page.reload()
  await expect(page.getByText('Record waiting to sync')).toBeVisible({ timeout: 5_000 })
  await page.getByRole('button', { name: 'Main menu', exact: true }).click()
  await page.getByRole('button', { name: 'Mission settings' }).click()
  await page.getByLabel('Response scenario').selectOption('success')
  await page.getByRole('button', { name: '← Main menu' }).click()
  await page.getByRole('button', { name: /Retry pending/ }).click()
  await expect(page.getByText('Match saved to ranking and history.')).toBeVisible({ timeout: 7_000 })
  await page.getByRole('tab', { name: 'Match history' }).click()
  await expect(page.getByRole('cell', { name: 'You' })).toHaveCount(1)
  expect(await page.evaluate(matchId => JSON.parse(localStorage.getItem('tideline.confirmed-matches.v1')!).filter((item: { matchId: string }) => item.matchId === matchId).length, id)).toBe(1)
})

test('desktop menu, stable arena, and result match the visual baselines', async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, 'The golden screenshots use the documented desktop layout.')
  await openMenu(page)
  await expect(page).toHaveScreenshot('menu.png', { fullPage: true })
  await setOptions(page, 120, 30)
  await launch(page)
  await advance(page, 0.2)
  await expect(page.locator('.battle-page')).toHaveScreenshot('arena.png')
  await page.getByRole('button', { name: 'Pause game' }).click()
  await page.getByRole('button', { name: 'Abandon mission' }).click()
  await setOptions(page, 60, 30)
  await launch(page)
  await advance(page, 60)
  await expect(page.locator('.result-card')).toHaveScreenshot('result.png')
  testInfo.annotations.push({ type: 'visual-baseline', description: 'Versioned Playwright snapshots for the menu, quiet arena and result panel.' })
})
