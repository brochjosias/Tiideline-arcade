export type EndReason = 'time' | 'destroyed'

export interface MatchConfig {
  durationSeconds: number
  spawnIntervalSeconds: number
}

export interface MatchRecord {
  matchId: string
  playerId: string
  playerName: string
  playedAt: string
  score: number
  durationSeconds: number
  reason: EndReason
  config: MatchConfig
}

export interface PageResponse<T> {
  items: T[]
  page: number
  pageSize: number
  total: number
}

export interface ScenarioSettings { scenario: ApiScenario; seed: number }

export type ApiScenario =
  | 'success' | 'empty' | 'slow' | 'variable-latency' | 'timeout' | 'offline'
  | 'http-400' | 'http-500' | 'ranking-error' | 'history-error' | 'post-timeout' | 'end-unavailable' | 'out-of-order'

export const PLAYER_ID = 'captain-local'
export const PLAYER_NAME = 'You'
export const PAGE_SIZE = 6

export const SCENARIOS: { id: ApiScenario; label: string; description: string }[] = [
  { id: 'success', label: 'Normal service', description: 'Fast successful responses and sample data.' },
  { id: 'empty', label: 'Empty lists', description: 'Ranking and history return no records.' },
  { id: 'slow', label: 'Slow service', description: 'Responses take 2 seconds.' },
  { id: 'variable-latency', label: 'Variable latency', description: 'Seeded, variable delays can return requests out of order.' },
  { id: 'out-of-order', label: 'Out-of-order responses', description: 'Ranking page 1 waits 1.4 seconds while later pages return in 80 ms.' },
  { id: 'timeout', label: 'Request timeout', description: 'List requests exceed the client timeout.' },
  { id: 'offline', label: 'Connection unavailable', description: 'Requests simulate a disconnected service.' },
  { id: 'http-400', label: 'HTTP 400', description: 'Requests return a client error.' },
  { id: 'http-500', label: 'HTTP 500', description: 'Requests return a server error.' },
  { id: 'ranking-error', label: 'Ranking error', description: 'Only ranking queries fail.' },
  { id: 'history-error', label: 'History error', description: 'Only history queries fail.' },
  { id: 'post-timeout', label: 'Post timeout after save', description: 'A match is saved before the response times out; retry is idempotent.' },
  { id: 'end-unavailable', label: 'Service unavailable', description: 'Match registration fails until the scenario is changed and retried.' },
]
