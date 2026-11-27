import { delay, http, HttpResponse } from 'msw'
import { FIXTURES } from './fixtures'
import { PAGE_SIZE, PLAYER_ID, type MatchRecord, type PageResponse } from './contracts'
import { getConfirmedMatches, getDatabaseEpoch, getScenario, saveConfirmedMatches } from './storage'

let databaseEpoch = getDatabaseEpoch()
const requestCounts = new Map<string, number>()

function seededRandom(seed: number): () => number {
  let state = (seed || 41) >>> 0
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296 }
}

function readDatabase(): MatchRecord[] {
  const epoch = getDatabaseEpoch()
  if (epoch !== databaseEpoch) { databaseEpoch = epoch; requestCounts.clear() }
  return getConfirmedMatches()
}

function allRecords(): MatchRecord[] {
  const known = new Map<string, MatchRecord>()
  for (const item of [...FIXTURES, ...readDatabase()]) known.set(item.matchId, item)
  return [...known.values()]
}

function compareDate(left: MatchRecord, right: MatchRecord): number { return left.playedAt.localeCompare(right.playedAt) }
function compareRanking(left: MatchRecord, right: MatchRecord): number {
  return right.score - left.score || compareDate(left, right) || left.playerId.localeCompare(right.playerId) || left.matchId.localeCompare(right.matchId)
}
function page<T>(items: T[], requestedPage: number): PageResponse<T> {
  const pageNumber = Math.max(1, requestedPage)
  const start = (pageNumber - 1) * PAGE_SIZE
  return { items: items.slice(start, start + PAGE_SIZE), page: pageNumber, pageSize: PAGE_SIZE, total: items.length }
}

async function scenarioResponse(kind: 'ranking' | 'history' | 'register', requestedPage = 1): Promise<Response | null> {
  const { scenario, seed } = getScenario()
  const count = (requestCounts.get(kind) ?? 0) + 1
  requestCounts.set(kind, count)
  if (scenario === 'http-400') return HttpResponse.json({ message: 'The demo endpoint rejected this request.' }, { status: 400 })
  if (scenario === 'http-500' || (scenario === 'end-unavailable' && kind === 'register')) return HttpResponse.json({ message: 'The demo service is unavailable.' }, { status: 503 })
  if (scenario === 'ranking-error' && kind === 'ranking') return HttpResponse.json({ message: 'Ranking is temporarily unavailable.' }, { status: 503 })
  if (scenario === 'history-error' && kind === 'history') return HttpResponse.json({ message: 'Match history is temporarily unavailable.' }, { status: 503 })
  if (scenario === 'post-timeout' && kind === 'register') return null
  if (scenario === 'slow') await delay(900)
  if (scenario === 'out-of-order' && kind === 'ranking') await delay(requestedPage === 1 ? 1400 : 80)
  if (scenario === 'variable-latency') {
    const random = seededRandom(seed + count * 7919 + kind.length * 17)
    await delay(100 + Math.floor(random() * 1600))
  }
  if (scenario === 'timeout' || scenario === 'offline') await delay(6000)
  return null
}

export const handlers = [
  http.get('/api/ranking', async ({ request }) => {
    const url = new URL(request.url)
    const requestedPage = Number(url.searchParams.get('page') ?? 1)
    const failure = await scenarioResponse('ranking', requestedPage)
    if (failure) return failure
    const requestedConfig = url.searchParams.get('config') ?? ''
    const current = getScenario().scenario
    const matching = current === 'empty' ? [] : allRecords().filter(record => `${record.config.durationSeconds}:${record.config.spawnIntervalSeconds}` === requestedConfig).sort(compareRanking)
    return HttpResponse.json(page(matching, requestedPage))
  }),
  http.get('/api/history', async ({ request }) => {
    const failure = await scenarioResponse('history')
    if (failure) return failure
    const current = getScenario().scenario
    const matching = current === 'empty' ? [] : allRecords().filter(record => record.playerId === PLAYER_ID).sort((a, b) => compareDate(b, a) || a.matchId.localeCompare(b.matchId))
    return HttpResponse.json(page(matching, Number(new URL(request.url).searchParams.get('page') ?? 1)))
  }),
  http.post('/api/matches', async ({ request }) => {
    const incoming = await request.json() as MatchRecord
    const failure = await scenarioResponse('register')
    if (failure) return failure
    const records = readDatabase()
    const existing = records.find(record => record.matchId === incoming.matchId)
    const saved = existing ?? incoming
    if (!existing) saveConfirmedMatches([...records, saved])
    // The delayed acknowledgement models a server commit followed by a lost response.
    if (getScenario().scenario === 'post-timeout') await delay(2400)
    return HttpResponse.json(saved, { status: existing ? 200 : 201 })
  }),
]
