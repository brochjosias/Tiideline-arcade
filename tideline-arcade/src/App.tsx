import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { GameInputController } from './game/input'
import type { GameTextures } from './game/assets'
import { createConfigSnapshot, OPTIONS_LIMITS, type GameConfig } from './game/config'
import { GameSimulation, type GameInput } from './game/simulation'
import { gameAudio } from './game/audio'
import { fetchHistory, fetchRanking, registerMatch } from './data/api'
import { PAGE_SIZE, PLAYER_ID, PLAYER_NAME, SCENARIOS, type ApiScenario, type MatchRecord, type PageResponse } from './data/contracts'
import { getLastMatch, getOptions, getPendingMatches, getScenario, resetNetworkRecords, resetLocalGameData, saveLastMatch, saveOptions, savePendingMatches, saveScenario, type PlayerOptions, type StoredLastMatch } from './data/storage'

type Screen = 'menu' | 'options' | 'loading' | 'game' | 'result'
type MenuTab = 'ranking' | 'history'
interface Hud { health: number; score: number; remaining: number }
type PointerHandlers = {
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void
  onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void
  onPointerCancel: () => void
  onLostPointerCapture: () => void
}

const PixiArena = lazy(() => import('./game/PixiArena').then(module => ({ default: module.PixiArena })))

declare global {
  interface Window {
    __TIDELINE_TEST__?: {
      advance: (seconds: number) => void
      inspect: () => { score: number; health: number; remaining: number; player: { x: number; y: number; angle: number }; enemies: { kind: string; health: number; x: number; y: number }[]; projectiles: number; blasts: number; shotsFired: { bow: number; broadside: number; enemy: number }; ended: boolean }
    }
  }
}

const initialLast = getLastMatch()

export default function App() {
  const queryClient = useQueryClient()
  const [screen, setScreen] = useState<Screen>(initialLast ? 'result' : 'menu')
  const [menuTab, setMenuTab] = useState<MenuTab>('ranking')
  const [options, setOptions] = useState<PlayerOptions>(getOptions)
  const [soundEnabled, setSoundEnabled] = useState(() => gameAudio.isEnabled())
  const [scenario, setScenario] = useState(getScenario)
  const [sim, setSim] = useState<GameSimulation | null>(null)
  const [textures, setTextures] = useState<GameTextures | null>(null)
  const [loadProgress, setLoadProgress] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [hud, setHud] = useState<Hud>({ health: 100, score: 0, remaining: 120 })
  const [paused, setPaused] = useState(false)
  const [pauseReason, setPauseReason] = useState<'manual' | 'focus'>('manual')
  const [outcome, setOutcome] = useState<StoredLastMatch | null>(initialLast)
  const [pendingCount, setPendingCount] = useState(getPendingMatches().length)
  const [savedNotice, setSavedNotice] = useState('')
  const [optionsError, setOptionsError] = useState('')
  const [page, setPage] = useState(1)
  const [orientationWarning, setOrientationWarning] = useState(false)
  const deterministic = import.meta.env.DEV && new URLSearchParams(window.location.search).get('e2e') === '1'
  const profileMode = import.meta.env.MODE === 'profile' && new URLSearchParams(window.location.search).get('profile') === '1'
  const inputRef = useRef<GameInputController | null>(null)
  const activeSimRef = useRef<GameSimulation | null>(null)
  const sessionConfigRef = useRef<GameConfig | null>(null)
  const completedRef = useRef(false)
  const autoRetryRef = useRef(false)

  const matchMutation = useMutation({
    mutationFn: registerMatch,
    onSuccess: record => {
      const pending = getPendingMatches().filter(item => item.matchId !== record.matchId)
      savePendingMatches(pending)
      setPendingCount(pending.length)
      const current = getLastMatch()
      if (current?.record.matchId === record.matchId) {
        const registered: StoredLastMatch = { record, registration: 'registered' }
        saveLastMatch(registered)
        setOutcome(registered)
      }
      void queryClient.invalidateQueries({ queryKey: ['ranking'] })
      void queryClient.invalidateQueries({ queryKey: ['history'] })
      setSavedNotice('Match saved to ranking and history.')
    },
    onError: () => {
      setPendingCount(getPendingMatches().length)
      setSavedNotice('Match is saved locally and ready to retry.')
    },
  })
  const { mutate: registerMatchMutation } = matchMutation

  useEffect(() => {
    if (autoRetryRef.current) return
    autoRetryRef.current = true
    for (const record of getPendingMatches()) registerMatchMutation(record)
  }, [registerMatchMutation])

  const configKey = `${options.durationSeconds}:${options.spawnIntervalSeconds}`
  const ranking = useQuery({
    queryKey: ['ranking', page, configKey], queryFn: ({ signal }) => fetchRanking(page, configKey, signal),
    enabled: screen === 'menu' && menuTab === 'ranking', placeholderData: keepPreviousData,
  })
  const history = useQuery({
    queryKey: ['history', page], queryFn: ({ signal }) => fetchHistory(page, signal),
    enabled: screen === 'menu' && menuTab === 'history', placeholderData: keepPreviousData,
  })

  useEffect(() => {
    if (screen !== 'game') return
    const controller = new GameInputController()
    inputRef.current = controller
    const pauseForFocus = () => { controller.clear(); gameAudio.play('game_pause'); setPaused(true); setPauseReason('focus') }
    const onVisibility = () => { if (document.visibilityState === 'hidden') pauseForFocus() }
    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'Escape') { event.preventDefault(); controller.clear(); setPaused(value => { gameAudio.play(value ? 'game_resume' : 'game_pause'); return !value }); setPauseReason('manual') }
    }
    window.addEventListener('blur', pauseForFocus)
    window.addEventListener('keydown', onKey)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('blur', pauseForFocus)
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('visibilitychange', onVisibility)
      controller.destroy()
      if (inputRef.current === controller) inputRef.current = null
    }
  }, [screen])

  useEffect(() => {
    const update = () => setOrientationWarning(window.matchMedia('(orientation: portrait) and (pointer: coarse)').matches)
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  const finishGame = useCallback(() => {
    const current = activeSimRef.current
    const config = sessionConfigRef.current
    if (!current?.ended || !config || completedRef.current) return
    completedRef.current = true
    inputRef.current?.clear()
    const result = current.ended
    gameAudio.stopLoops()
    gameAudio.play(result.reason === 'time' ? 'game_complete' : 'game_over', 0.62)
    const record: MatchRecord = {
      matchId: crypto.randomUUID(), playerId: PLAYER_ID, playerName: PLAYER_NAME,
      playedAt: result.endedAt, score: result.score, durationSeconds: result.durationSeconds, reason: result.reason,
      config: { durationSeconds: config.durationSeconds, spawnIntervalSeconds: config.spawnIntervalSeconds },
    }
    const stored: StoredLastMatch = { record, registration: 'pending' }
    savePendingMatches([...getPendingMatches().filter(item => item.matchId !== record.matchId), record])
    saveLastMatch(stored)
    setPendingCount(getPendingMatches().length)
    setOutcome(stored)
    setSavedNotice('Sending match record…')
    setPaused(false)
    setScreen('result')
    registerMatchMutation(record)
  }, [registerMatchMutation])

  const updateHud = useCallback((next: Hud) => setHud(next), [])
  const handleRendererError = useCallback((error: unknown) => {
    setLoadError(error instanceof Error ? error.message : 'PixiJS could not initialize the battle renderer.')
    setScreen('loading')
  }, [])
  const startGame = useCallback(async () => {
    gameAudio.play('game_start', 0.55)
    gameAudio.startAmbience()
    setLoadError('')
    setLoadProgress(0)
    setScreen('loading')
    try {
      if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('asset-failure') === 'once' && sessionStorage.getItem('tideline.test.asset-failure') !== 'used') {
        sessionStorage.setItem('tideline.test.asset-failure', 'used')
        throw new Error('Simulated ship texture failure. Retry to load the fleet again.')
      }
      const loaded = textures ?? await import('./game/assets').then(module => module.loadGameTextures(setLoadProgress))
      setTextures(loaded)
      const snapshot = createConfigSnapshot(options)
      const fresh = new GameSimulation(snapshot, scenario.seed)
      if (profileMode) { fresh.player.health = 1_000_000; fresh.player.maxHealth = 1_000_000 }
      sessionConfigRef.current = snapshot
      activeSimRef.current = fresh
      completedRef.current = false
      setHud({ health: snapshot.player.health, score: 0, remaining: snapshot.durationSeconds })
      setPaused(false)
      setSim(fresh)
      setScreen('game')
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'A game texture could not be loaded.')
      setScreen('loading')
    }
  }, [options, profileMode, scenario.seed, textures])

  useEffect(() => {
    if (!sim || screen !== 'game' || !import.meta.env.DEV || !deterministic) return
    window.__TIDELINE_TEST__ = {
      advance: seconds => {
        let time = 0
        while (time < seconds && !sim.ended) {
          const slice = Math.min(0.05, seconds - time)
          if (!paused) sim.step(slice, inputRef.current?.read() ?? neutralInput())
          time += slice
        }
        if (sim.ended) finishGame()
      },
      inspect: () => ({
        score: sim.score, health: sim.player.health, remaining: sim.remainingSeconds,
        player: { x: sim.player.x, y: sim.player.y, angle: sim.player.angle },
        enemies: sim.enemies.map(enemy => ({ kind: enemy.kind, health: enemy.health, x: enemy.x, y: enemy.y })),
        projectiles: sim.projectiles.length, blasts: sim.blasts.length,
        shotsFired: { ...sim.shotsFired }, ended: Boolean(sim.ended),
      }),
    }
    return () => { delete window.__TIDELINE_TEST__ }
  }, [deterministic, finishGame, paused, screen, sim])

  const setControl = (control: keyof GameInput, pressed: boolean) => inputRef.current?.set(control, pressed)
  const holdHandlers = (control: keyof GameInput): PointerHandlers => ({
    onPointerDown: event => { event.preventDefault(); try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* Synthetic pointer events in automated runs have no native capture target. */ } setControl(control, true) },
    onPointerUp: event => { event.preventDefault(); setControl(control, false) },
    onPointerCancel: () => setControl(control, false),
    onLostPointerCapture: () => setControl(control, false),
  })
  const returnToMenu = () => { activeSimRef.current = null; gameAudio.stopLoops(); gameAudio.play('ui_click', 0.3); setPaused(false); setScreen('menu'); setPage(1) }
  const toggleSound = () => {
    const enabled = !soundEnabled
    setSoundEnabled(enabled)
    gameAudio.setEnabled(enabled)
    if (enabled) gameAudio.play('ui_click', 0.35)
  }
  const toggleMenuTab = (tab: MenuTab) => { setMenuTab(tab); setPage(1); void queryClient.invalidateQueries({ queryKey: [tab] }) }
  const changeScenario = (value: ApiScenario) => {
    const next = { ...scenario, scenario: value }
    setScenario(next); saveScenario(next)
    void queryClient.invalidateQueries({ queryKey: ['ranking'] })
    void queryClient.invalidateQueries({ queryKey: ['history'] })
  }
  const savePlayerOptions = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (options.durationSeconds < 60 || options.durationSeconds > 180 || options.durationSeconds % 15 !== 0) { setOptionsError('Choose a session time from 60 to 180 seconds in 15-second steps.'); return }
    if (options.spawnIntervalSeconds < 1 || options.spawnIntervalSeconds > 30) { setOptionsError('Spawn interval must be between 1 and 30 seconds.'); return }
    saveOptions(options); setOptionsError(''); setSavedNotice('Options saved for new matches.'); setScreen('menu')
  }
  const resetDemoState = () => {
    resetLocalGameData(); setOptions(getOptions()); setScenario(getScenario()); setOutcome(null); setPendingCount(0)
    setSavedNotice('Local options and demo records have been reset.'); void queryClient.invalidateQueries()
  }
  const restoreNetwork = () => {
    resetNetworkRecords(); setScenario(getScenario()); setPendingCount(0); setOutcome(null)
    setSavedNotice('Mock records reset to the initial dataset.'); void queryClient.invalidateQueries()
  }

  return <main className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={returnToMenu} aria-label="Tideline main menu"><span className="brand-mark" aria-hidden="true">✦</span><span><strong>TIDELINE</strong><small>ARCADE FLEET COMMAND</small></span></button>
      <div className="topbar-right"><span className="status-led" aria-hidden="true" />LOCAL FLEET ONLINE{pendingCount > 0 && <span className="pending-chip">{pendingCount} PENDING</span>}</div>
    </header>

    {screen === 'menu' && <section className="page menu-page" aria-labelledby="menu-title">
      <div className="menu-hero"><div className="hero-copy"><span className="eyebrow">ADVENTURE ON OPEN WATER</span><h1 id="menu-title">Rule the<br /><em>tide.</em></h1><p>Hold the channel. Break the blockade. Make every cannon count.</p><div className="hero-actions"><button className="primary-button" onClick={() => void startGame()}><span>Launch mission</span><span aria-hidden="true">↗</span></button><button className="quiet-button" onClick={() => setScreen('options')}>Mission settings</button></div></div>
        <div className="hero-art" aria-hidden="true"><div className="sun-halo" /><div className="hero-island"><span className="palm palm-one">♣</span><span className="palm palm-two">♣</span></div><img src="/assets/png/default/ships/ship_1.png" alt="" /><div className="art-coordinate">18° 22′ N&nbsp; / &nbsp;64° 09′ W</div><span className="art-label">THE WESTERN PASSAGE</span></div></div>
      <div className="control-strip" aria-label="Game controls"><span className="strip-label">COMMANDS</span><span><kbd>W</kbd> Sail</span><span><kbd>A</kbd><kbd>D</kbd> Turn</span><span><kbd>SPACE</kbd> Bow cannon</span><span><kbd>J</kbd><kbd>K</kbd> Broadside</span><span className="touch-note">Touch controls available in battle</span></div>
      <section className="records-panel" aria-labelledby="records-title"><div className="panel-heading"><div><span className="eyebrow">CAPTAIN'S LOG</span><h2 id="records-title">Fleet records</h2></div><div className="record-tabs" role="tablist" aria-label="Fleet records"><button role="tab" aria-selected={menuTab === 'ranking'} onClick={() => toggleMenuTab('ranking')}>Ranking</button><button role="tab" aria-selected={menuTab === 'history'} onClick={() => toggleMenuTab('history')}>Match history</button></div></div>
        <div role="tabpanel" aria-label={menuTab === 'ranking' ? 'Ranking' : 'Match history'}>{menuTab === 'ranking' ? <RecordsTable kind="ranking" query={ranking} options={options} page={page} onPage={setPage} /> : <RecordsTable kind="history" query={history} options={options} page={page} onPage={setPage} />}</div>
        {pendingCount > 0 && <div className="pending-banner"><span><strong>{pendingCount} match {pendingCount === 1 ? 'result is' : 'results are'} waiting to sync.</strong> You can play while a record is pending.</span><button onClick={() => getPendingMatches().forEach(record => registerMatchMutation(record))}>Retry pending</button></div>}
      </section>
      {savedNotice && <p className="notice" role="status">{savedNotice}</p>}
      <footer className="page-footer"><span>TIDELINE / 01</span><button onClick={() => setScreen('options')}>Options</button><span>BUILT FOR OPEN WATER</span></footer>
    </section>}

    {screen === 'options' && <section className="page narrow-page" aria-labelledby="options-title"><button className="back-link" onClick={returnToMenu}>← Main menu</button><span className="eyebrow">PREPARE YOUR VESSEL</span><h1 id="options-title">Mission options</h1><p className="page-intro">Changes are saved on this device and take effect when you launch your next mission.</p><button type="button" className="secondary-button" aria-label="Game sound" aria-pressed={soundEnabled} onClick={toggleSound}>Game sound: {soundEnabled ? 'On' : 'Off'}</button>
      <form className="options-card" onSubmit={savePlayerOptions}><label className="field-label" htmlFor="session-duration">Game session time <span>GAMEPLAY</span></label><div className="select-wrap"><select id="session-duration" value={options.durationSeconds} onChange={event => setOptions(prev => ({ ...prev, durationSeconds: Number(event.target.value) }))}>{[60, 90, 120, 150, 180].map(value => <option key={value} value={value}>{value} seconds</option>)}</select><span aria-hidden="true">⌄</span></div><p className="field-help">Active play time. Valid range: 60–180 seconds.</p>
        <label className="field-label" htmlFor="spawn-interval">Enemy spawn time <span>GAMEPLAY</span></label><div className="number-wrap"><input id="spawn-interval" type="number" min={OPTIONS_LIMITS.spawnIntervalSeconds.min} max={OPTIONS_LIMITS.spawnIntervalSeconds.max} step="1" value={options.spawnIntervalSeconds} onChange={event => setOptions(prev => ({ ...prev, spawnIntervalSeconds: Number(event.target.value) }))} /><span>seconds</span></div><p className="field-help">Delay between enemy waves. Supported limits: 1–30 seconds.</p>
        {optionsError && <p className="form-error" role="alert">{optionsError}</p>}<div className="form-actions"><button className="primary-button" type="submit">Save options <span aria-hidden="true">→</span></button><button type="button" className="quiet-button" onClick={() => { setOptions(getOptions()); setOptionsError('') }}>Discard changes</button></div>
      </form>
      <section className="options-card scenario-card" aria-labelledby="scenario-title"><span className="eyebrow">DEMO &amp; QA</span><h2 id="scenario-title">Network scenarios</h2><p>Ranking and history use local REST mocks. Choose a repeatable response pattern to explore loading, pagination and recovery.</p>
        <label className="field-label" htmlFor="network-scenario">Response scenario</label><div className="select-wrap"><select id="network-scenario" value={scenario.scenario} onChange={event => changeScenario(event.target.value as ApiScenario)}>{SCENARIOS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select><span aria-hidden="true">⌄</span></div><p className="field-help">{SCENARIOS.find(item => item.id === scenario.scenario)?.description}</p>
        <label className="field-label" htmlFor="scenario-seed">Latency seed</label><input className="seed-input" id="scenario-seed" type="number" value={scenario.seed} min="0" onChange={event => { const next = { ...scenario, seed: Number(event.target.value) || 0 }; setScenario(next); saveScenario(next); void queryClient.invalidateQueries({ queryKey: ['ranking'] }); void queryClient.invalidateQueries({ queryKey: ['history'] }) }} />
        <div className="form-actions scenario-actions"><button className="secondary-button" type="button" onClick={restoreNetwork}>Restore initial demo state</button><button className="quiet-button" type="button" onClick={resetDemoState}>Reset local game data</button></div>
      </section>{savedNotice && <p className="notice" role="status">{savedNotice}</p>}<footer className="page-footer"><span>TIDELINE / 02</span><span>OPTIONS APPLY TO NEW MISSIONS</span></footer>
    </section>}

    {screen === 'loading' && <section className="loading-screen" aria-live="polite"><div className="loading-icon">✦</div><span className="eyebrow">PREPARING THE FLEET</span><h1>{loadError ? 'Charts incomplete' : 'Loading game assets'}</h1>{loadError ? <><p className="load-error" role="alert">{loadError}</p><div className="hero-actions"><button className="primary-button" onClick={() => void startGame()}>Try again <span>↻</span></button><button className="quiet-button" onClick={returnToMenu}>Return to menu</button></div></> : <><p>Loading ship textures and battle effects… {loadProgress}%</p><div className="progress-track"><span style={{ width: `${loadProgress}%` }} /></div><button className="quiet-button" onClick={returnToMenu}>Cancel</button></>}</section>}

    {screen === 'game' && sim && textures && <section className="battle-page" aria-label="Battle in progress"><div className="battle-hud"><div className="hud-brand"><span className="brand-mark">✦</span><span><strong>WESTERN PASSAGE</strong><small>MISSION ACTIVE</small></span></div><div className="hud-stat health-stat"><span>HULL</span><strong>{hud.health}<small> / {sim.player.maxHealth}</small></strong><div className="hull-meter"><i style={{ width: `${Math.max(0, hud.health / sim.player.maxHealth * 100)}%` }} /></div></div><div className="hud-stat score-stat"><span>BOUNTY</span><strong>{hud.score.toString().padStart(2, '0')}</strong></div><div className="hud-stat time-stat"><span>TIME</span><strong>{formatTime(hud.remaining)}</strong></div><button className="pause-button" onClick={() => { inputRef.current?.clear(); gameAudio.play('game_pause'); setPaused(true); setPauseReason('manual') }} aria-label="Pause game">Ⅱ <span>Pause</span></button></div>
      <div className="arena-and-controls"><div className="arena-frame"><Suspense fallback={<span className="arena-loading">Preparing renderer…</span>}><PixiArena simulation={sim} textures={textures} input={inputRef} paused={paused} deterministic={deterministic} profileMode={profileMode} onHud={updateHud} onEnd={finishGame} onRendererError={handleRendererError} onSound={sound => gameAudio.play(sound)} /></Suspense><div className="arena-vignette" aria-hidden="true" />{orientationWarning && <div className="orientation-banner">↻ Rotate to landscape for full controls</div>}
        <div className="touch-controls" aria-label="Touch controls"><div className="steering-controls"><HoldButton label="Turn left" glyph="↶" className="touch-turn" handlers={holdHandlers('left')} /><HoldButton label="Sail forward" glyph="↑" className="touch-forward" handlers={holdHandlers('forward')} /><HoldButton label="Turn right" glyph="↷" className="touch-turn" handlers={holdHandlers('right')} /></div><div className="attack-controls"><HoldButton label="Fire left broadside" glyph="◀" className="touch-side" handlers={holdHandlers('broadsideLeft')} /><HoldButton label="Fire bow cannon" glyph="●" className="touch-bow" handlers={holdHandlers('bow')} /><HoldButton label="Fire right broadside" glyph="▶" className="touch-side" handlers={holdHandlers('broadsideRight')} /></div></div>
      </div><p className="battle-hint"><span>W / ↑ SAIL</span><span>A D / ← → TURN</span><span>SPACE BOW</span><span>J K BROADSIDE</span><span>ESC PAUSE</span></p></div><div className="sr-only">Score {hud.score}. Hull {hud.health}. {Math.ceil(hud.remaining)} seconds remaining. {paused ? 'Paused.' : 'In progress.'}</div>
      {paused && <div className="dialog-backdrop"><section className="pause-dialog" role="dialog" aria-modal="true" aria-labelledby="pause-title"><span className="eyebrow">TIME ASHORE</span><h2 id="pause-title">Mission paused</h2><p>{pauseReason === 'focus' ? 'The game paused when the window lost focus. Your ship and cooldowns are safe.' : 'Your ship is holding position. The clock and all cooldowns are stopped.'}</p><div className="dialog-actions"><button className="primary-button" autoFocus onClick={() => { inputRef.current?.clear(); gameAudio.play('game_resume'); setPaused(false) }}>Resume mission <span>→</span></button><button className="quiet-button" onClick={returnToMenu}>Abandon mission</button></div></section></div>}</section>}

    {screen === 'result' && <section className="page result-page" aria-labelledby="result-title"><div className="result-card"><span className="eyebrow">MISSION DEBRIEF</span><div className="result-emblem" aria-hidden="true">✦</div><h1 id="result-title">{outcome?.record.reason === 'time' ? 'The passage is yours.' : 'Your ship is lost.'}</h1><p className="result-subtitle">{outcome?.record.reason === 'time' ? 'You held the channel until the last bell.' : 'Your crew fought bravely in the western passage.'}</p>
      <div className="result-stats"><div><span>BOUNTY</span><strong>{outcome?.record.score ?? 0}</strong></div><div><span>TIME AT SEA</span><strong>{formatTime(outcome?.record.durationSeconds ?? 0)}</strong></div><div><span>HULL STATUS</span><strong>{outcome?.record.reason === 'destroyed' ? 'LOST' : 'SAFE'}</strong></div></div>
      <div className={`registration-state ${outcome?.registration === 'registered' ? 'is-registered' : 'is-pending'}`} role="status"><span aria-hidden="true">{outcome?.registration === 'registered' ? '✓' : '◷'}</span><div><strong>{outcome?.registration === 'registered' ? 'Record confirmed' : 'Record waiting to sync'}</strong><small>{outcome?.registration === 'registered' ? 'Added to the matching ranking and match history.' : 'Your score is safe on this device. Retry when the connection is ready.'}</small></div>{outcome?.registration === 'pending' && outcome.record && <button onClick={() => registerMatchMutation(outcome.record)} disabled={matchMutation.isPending}>{matchMutation.isPending ? 'Sending…' : 'Retry'}</button>}</div>
      <div className="result-actions"><button className="primary-button" onClick={() => void startGame()}>Play again <span>↗</span></button><button className="quiet-button" onClick={returnToMenu}>Main menu</button></div>{savedNotice && <p className="notice" role="status">{savedNotice}</p>}</div><footer className="page-footer"><span>TIDELINE / DEBRIEF</span><span>CONFIGURATION {outcome?.record.config.durationSeconds}s / {outcome?.record.config.spawnIntervalSeconds}s SPAWN</span></footer></section>}
  </main>
}

interface RecordsTableProps {
  kind: MenuTab
  query: { data?: PageResponse<MatchRecord>; isPending: boolean; isFetching: boolean; isError: boolean; error: Error | null; refetch: () => Promise<unknown> }
  options: PlayerOptions
  page: number
  onPage: (page: number) => void
}

function RecordsTable({ kind, query, options, page, onPage }: RecordsTableProps) {
  if (query.isPending) return <div className="records-state"><span className="loader-dot" /> Loading {kind === 'ranking' ? 'ranking' : 'match history'}…</div>
  if (query.isError) return <div className="records-state error-state"><strong>Records could not be loaded.</strong><span>{query.error?.message ?? 'Check the selected network scenario.'}</span><button className="secondary-button" onClick={() => void query.refetch()}>Retry request</button></div>
  const data = query.data
  if (!data || data.items.length === 0) return <div className="records-state empty-state"><span aria-hidden="true">⌁</span><strong>No records yet</strong><span>{kind === 'ranking' ? 'Complete a match to start the fleet ranking.' : 'Your completed matches will appear here.'}</span></div>
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE))
  return <div className={`records-content ${query.isFetching ? 'is-refreshing' : ''}`}><div className="records-context">{kind === 'ranking' ? `CONFIGURATION · ${options.durationSeconds}s MISSION / ${options.spawnIntervalSeconds}s SPAWN` : `${data.total} RECORDED ${data.total === 1 ? 'MATCH' : 'MATCHES'}`}{query.isFetching && <span>Updating…</span>}</div>
    <div className="table-scroll"><table><thead><tr>{kind === 'ranking' && <th scope="col">RANK</th>}<th scope="col">CAPTAIN</th><th scope="col">BOUNTY</th><th scope="col">TIME AT SEA</th><th scope="col">OUTCOME</th><th scope="col">DATE</th></tr></thead><tbody>{data.items.map((record, index) => { const rank = (page - 1) * PAGE_SIZE + index + 1; return <tr key={record.matchId}>{kind === 'ranking' && <td className="rank-cell">{rank <= 3 ? ['I', 'II', 'III'][rank - 1] : `#${rank}`}</td>}<td><span className="captain-cell"><span className="captain-avatar">{record.playerName.slice(0, 1)}</span>{record.playerName}</span></td><td className="score-cell">{record.score.toString().padStart(2, '0')}</td><td>{formatTime(record.durationSeconds)}</td><td><span className={`outcome-pill ${record.reason}`}>{record.reason === 'time' ? 'Survived' : 'Lost at sea'}</span></td><td>{formatDate(record.playedAt)}</td></tr> })}</tbody></table></div>
    <div className="pagination"><span>Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, data.total)} of {data.total}</span><div><button onClick={() => onPage(Math.max(1, page - 1))} disabled={page <= 1} aria-label="Previous page">←</button><span>PAGE {page} / {pages}</span><button onClick={() => onPage(Math.min(pages, page + 1))} disabled={page >= pages} aria-label="Next page">→</button></div></div>
  </div>
}

function HoldButton({ label, glyph, className, handlers }: { label: string; glyph: string; className: string; handlers: PointerHandlers }) { return <button type="button" className={`touch-button ${className}`} aria-label={label} {...handlers}>{glyph}</button> }
function neutralInput(): GameInput { return { forward: false, left: false, right: false, bow: false, broadsideLeft: false, broadsideRight: false } }
function formatTime(value: number): string { const seconds = Math.max(0, Math.floor(value)); return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}` }
function formatDate(value: string): string { return new Intl.DateTimeFormat('en', { month: 'short', day: '2-digit' }).format(new Date(value)) }
