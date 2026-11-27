import { DEFAULT_CONFIG } from '../game/config'
import type { ApiScenario, MatchRecord, ScenarioSettings } from './contracts'

const OPTIONS_KEY = 'tideline.options.v1'
const LAST_MATCH_KEY = 'tideline.last-match.v1'
const MATCHES_KEY = 'tideline.confirmed-matches.v1'
const PENDING_KEY = 'tideline.pending-matches.v1'
const SCENARIO_KEY = 'tideline.network-scenario.v1'
const DB_RESET_KEY = 'tideline.network-reset.v1'

export interface PlayerOptions { durationSeconds: number; spawnIntervalSeconds: number }
export interface StoredLastMatch { record: MatchRecord; registration: 'pending' | 'registered' }

function readJson<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) as T : fallback
  } catch { return fallback }
}

export function getOptions(): PlayerOptions {
  const value = readJson<Partial<PlayerOptions>>(OPTIONS_KEY, {})
  return {
    durationSeconds: clamp(Number(value.durationSeconds ?? DEFAULT_CONFIG.durationSeconds), 60, 180),
    spawnIntervalSeconds: clamp(Number(value.spawnIntervalSeconds ?? DEFAULT_CONFIG.spawnIntervalSeconds), 1, 30),
  }
}

export function saveOptions(options: PlayerOptions): void { localStorage.setItem(OPTIONS_KEY, JSON.stringify(options)) }
export function getLastMatch(): StoredLastMatch | null { return readJson<StoredLastMatch | null>(LAST_MATCH_KEY, null) }
export function saveLastMatch(value: StoredLastMatch): void { localStorage.setItem(LAST_MATCH_KEY, JSON.stringify(value)) }
export function getConfirmedMatches(): MatchRecord[] { return readJson(MATCHES_KEY, []) }
export function saveConfirmedMatches(value: MatchRecord[]): void { localStorage.setItem(MATCHES_KEY, JSON.stringify(value)) }
export function getPendingMatches(): MatchRecord[] { return readJson(PENDING_KEY, []) }
export function savePendingMatches(value: MatchRecord[]): void { localStorage.setItem(PENDING_KEY, JSON.stringify(value)) }
export function getScenario(): ScenarioSettings {
  const saved = readJson<Partial<ScenarioSettings>>(SCENARIO_KEY, {})
  const allowed: ApiScenario[] = ['success', 'empty', 'slow', 'variable-latency', 'out-of-order', 'timeout', 'offline', 'http-400', 'http-500', 'ranking-error', 'history-error', 'post-timeout', 'end-unavailable']
  return { scenario: allowed.includes(saved.scenario as ApiScenario) ? saved.scenario as ApiScenario : 'success', seed: Number.isFinite(saved.seed) ? Math.abs(Math.floor(saved.seed!)) : 41 }
}
export function saveScenario(value: ScenarioSettings): void { localStorage.setItem(SCENARIO_KEY, JSON.stringify(value)) }
export function getDatabaseEpoch(): number { return Number(localStorage.getItem(DB_RESET_KEY) ?? 0) }
export function resetLocalGameData(): void {
  localStorage.removeItem(OPTIONS_KEY)
  localStorage.removeItem(LAST_MATCH_KEY)
  localStorage.removeItem(MATCHES_KEY)
  localStorage.removeItem(PENDING_KEY)
  localStorage.removeItem(DB_RESET_KEY)
  saveScenario({ scenario: 'success', seed: 41 })
}
export function resetNetworkRecords(): void {
  localStorage.removeItem(MATCHES_KEY)
  localStorage.removeItem(PENDING_KEY)
  localStorage.setItem(DB_RESET_KEY, `${Date.now()}`)
  saveScenario({ scenario: 'success', seed: 41 })
}
function clamp(value: number, min: number, max: number): number { return Math.min(max, Math.max(min, Math.round(value))) }
