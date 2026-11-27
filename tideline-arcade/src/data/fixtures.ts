import type { MatchRecord } from './contracts'

export const FIXTURES: MatchRecord[] = [
  { matchId: 'fixture-202', playerId: 'captain-river', playerName: 'River', playedAt: '2026-11-24T16:21:00.000Z', score: 16, durationSeconds: 120, reason: 'time', config: { durationSeconds: 120, spawnIntervalSeconds: 6 } },
  { matchId: 'fixture-201', playerId: 'captain-reef', playerName: 'Reef', playedAt: '2026-11-24T12:44:00.000Z', score: 13, durationSeconds: 112, reason: 'destroyed', config: { durationSeconds: 120, spawnIntervalSeconds: 6 } },
  { matchId: 'fixture-200', playerId: 'captain-moon', playerName: 'Moonwake', playedAt: '2026-11-23T09:30:00.000Z', score: 13, durationSeconds: 120, reason: 'time', config: { durationSeconds: 120, spawnIntervalSeconds: 6 } },
  { matchId: 'fixture-199', playerId: 'captain-cove', playerName: 'Cove', playedAt: '2026-11-22T21:08:00.000Z', score: 9, durationSeconds: 120, reason: 'time', config: { durationSeconds: 120, spawnIntervalSeconds: 6 } },
  { matchId: 'fixture-198', playerId: 'captain-river', playerName: 'River', playedAt: '2026-11-20T11:02:00.000Z', score: 7, durationSeconds: 57, reason: 'destroyed', config: { durationSeconds: 120, spawnIntervalSeconds: 6 } },
  { matchId: 'fixture-197', playerId: 'captain-bay', playerName: 'Bay', playedAt: '2026-11-18T18:35:00.000Z', score: 6, durationSeconds: 120, reason: 'time', config: { durationSeconds: 120, spawnIntervalSeconds: 6 } },
  { matchId: 'fixture-196', playerId: 'captain-reef', playerName: 'Reef', playedAt: '2026-11-17T07:50:00.000Z', score: 5, durationSeconds: 84, reason: 'destroyed', config: { durationSeconds: 120, spawnIntervalSeconds: 6 } },
  { matchId: 'fixture-short', playerId: 'captain-river', playerName: 'River', playedAt: '2026-11-25T18:21:00.000Z', score: 4, durationSeconds: 60, reason: 'time', config: { durationSeconds: 60, spawnIntervalSeconds: 3 } },
]
