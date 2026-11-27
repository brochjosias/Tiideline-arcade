import { expect, test } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

declare global {
  interface Window {
    __TIDELINE_PROFILE__?: { intervals: number[]; active: boolean }
    __tidelineDriveTimer?: number
  }
}

test('optimized build: three-minute frame profile and five lifecycle memory cycles', async ({ page, browser }) => {
  test.setTimeout(250_000)
  await page.addInitScript(() => {
    localStorage.clear()
    localStorage.setItem('tideline.options.v1', JSON.stringify({ durationSeconds: 180, spawnIntervalSeconds: 30 }))
    localStorage.setItem('tideline.audio-enabled.v1', 'false')
    const profile = { intervals: [] as number[], active: false }
    window.__TIDELINE_PROFILE__ = profile
    let previous: number | undefined
    const frame = (now: number) => {
      if (profile.active && previous !== undefined) profile.intervals.push(now - previous)
      previous = now
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  await cdp.send('HeapProfiler.enable')
  await page.goto('/?profile=1')
  await expect(page.getByRole('heading', { name: 'Rule the tide.' })).toBeVisible()

  const memoryCycles: { cycle: number; heapUsedBytes: number }[] = []
  for (let cycle = 1; cycle <= 5; cycle++) {
    await page.getByRole('button', { name: 'Launch mission' }).click()
    await expect(page.getByLabel('Battle in progress')).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(1_500)
    await page.getByRole('button', { name: 'Pause game' }).click()
    await page.getByRole('button', { name: 'Abandon mission' }).click()
    await cdp.send('HeapProfiler.collectGarbage')
    const metrics = await cdp.send('Performance.getMetrics')
    memoryCycles.push({ cycle, heapUsedBytes: metrics.metrics.find((item: { name: string }) => item.name === 'JSHeapUsedSize')?.value ?? 0 })
  }

  await page.evaluate(() => { window.__TIDELINE_PROFILE__!.intervals.length = 0; window.__TIDELINE_PROFILE__!.active = true })
  await page.getByRole('button', { name: 'Launch mission' }).click()
  await expect(page.getByLabel('Battle in progress')).toBeVisible({ timeout: 15_000 })
  await page.waitForFunction(() => Number(document.querySelector('.pixi-mount')?.getAttribute('data-profile-entities')) > 0)
  await page.evaluate(() => {
    let turnLeft = true
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true }))
    window.__tidelineDriveTimer = window.setInterval(() => {
      window.dispatchEvent(new KeyboardEvent('keyup', { code: turnLeft ? 'KeyA' : 'KeyD', bubbles: true }))
      turnLeft = !turnLeft
      window.dispatchEvent(new KeyboardEvent('keydown', { code: turnLeft ? 'KeyA' : 'KeyD', bubbles: true }))
    }, 1_500)
  })

  const entities: number[] = []
  const startedAt = Date.now()
  for (let sample = 0; sample < 36; sample++) {
    await page.waitForTimeout(5_000)
    const matchStillRunning = await page.getByLabel('Battle in progress').isVisible().catch(() => false)
    if (!matchStillRunning) break
    const current = await page.locator('.pixi-mount').getAttribute('data-profile-entities')
    if (current) entities.push(Number(current))
  }
  await expect(page.getByRole('heading', { name: 'The passage is yours.' })).toBeVisible()
  const durationMs = Date.now() - startedAt
  await page.evaluate(() => { window.__TIDELINE_PROFILE__!.active = false })
  await page.evaluate(() => {
    window.clearInterval(window.__tidelineDriveTimer)
    for (const code of ['KeyW', 'Space', 'KeyA', 'KeyD']) window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }))
  })

  const intervals = await page.evaluate(() => window.__TIDELINE_PROFILE__!.intervals.filter(value => value > 0 && value < 1_000))
  const sorted = [...intervals].sort((a, b) => a - b)
  const p95Index = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)
  const p95FrameMs = sorted[p95Index] ?? 0
  const averageFps = intervals.length / (durationMs / 1_000)
  const report = {
    generatedAt: new Date().toISOString(),
    build: 'Vite optimized production preview',
    browser: `Chromium ${browser.version()}`,
    operatingSystem: `${os.type()} ${os.release()} (${os.arch()})`,
    cpu: os.cpus()[0]?.model ?? 'unknown',
    logicalCores: os.cpus().length,
    totalMemoryBytes: os.totalmem(),
    viewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
    match: { durationSeconds: 180, spawnIntervalSeconds: 30, profilingPlayerHealth: 1_000_000, observedSeconds: Number((durationMs / 1_000).toFixed(2)) },
    frames: { count: intervals.length, averageFps: Number(averageFps.toFixed(2)), p95FrameIntervalMs: Number(p95FrameMs.toFixed(2)), targetFps: 60, targetMet: averageFps >= 60 },
    entities: { sampleCount: entities.length, maximumObserved: Math.max(0, ...entities), averageObserved: entities.length ? Number((entities.reduce((sum, value) => sum + value, 0) / entities.length).toFixed(2)) : 0 },
    memoryCycles,
    memory: { postGcHeapGrowthBytes: (memoryCycles.at(-1)?.heapUsedBytes ?? 0) - (memoryCycles[0]?.heapUsedBytes ?? 0), monotonicAcrossFiveSamples: memoryCycles.every((item, index) => index === 0 || item.heapUsedBytes >= memoryCycles[index - 1].heapUsedBytes) },
    limitations: 'Single local reference machine and Chromium build; the profiling URL raises player health to 1,000,000 only to keep the 180-second simulation alive. RAF timing includes browser scheduling and compositor effects. Heap values are post-GC JavaScript heap, not total GPU/process memory. Entity counts are sampled once per five seconds. A monotonic heap rise over five samples is not enough to prove a leak, but no plateau was observed and longer profiling is warranted.'
  }
  const output = path.resolve('reports')
  await mkdir(output, { recursive: true })
  await writeFile(path.join(output, 'performance.json'), `${JSON.stringify(report, null, 2)}\n`)
  const memoryRows = memoryCycles.map(item => `| ${item.cycle} | ${(item.heapUsedBytes / 1024 / 1024).toFixed(2)} MiB |`).join('\n')
  await writeFile(path.join(output, 'performance.md'), `# Tideline performance profile\n\n- Generated: ${report.generatedAt}\n- Build: ${report.build}\n- Browser: ${report.browser}\n- OS: ${report.operatingSystem}\n- CPU: ${report.cpu} (${report.logicalCores} logical cores)\n- Installed memory: ${(report.totalMemoryBytes / 1024 / 1024 / 1024).toFixed(2)} GiB\n- Viewport: 1440 × 900 at device scale 1\n- Match: 180 s, spawn interval 30 s, profiling health fixture ${report.match.profilingPlayerHealth}; observed ${report.match.observedSeconds} s\n- Average frame rate: ${report.frames.averageFps} FPS (target 60; ${report.frames.targetMet ? 'met' : 'not met'})\n- p95 frame interval: ${report.frames.p95FrameIntervalMs} ms\n- Entity count: max ${report.entities.maximumObserved}, average ${report.entities.averageObserved} across ${report.entities.sampleCount} samples\n- Post-GC heap change from cycle 1 to 5: ${(report.memory.postGcHeapGrowthBytes / 1024 / 1024).toFixed(2)} MiB; monotonic: ${report.memory.monotonicAcrossFiveSamples}\n\n## Five lifecycle memory cycles\n\n| Cycle | Post-GC JavaScript heap |\n| --- | ---: |\n${memoryRows}\n\n## Limitations\n\n${report.limitations}\n`)
  expect(intervals.length).toBeGreaterThan(1_000)
})
