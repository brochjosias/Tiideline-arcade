export type EnemyKind = 'chaser' | 'shooter'

export interface GameConfig {
  durationSeconds: number
  spawnIntervalSeconds: number
  spawnMinDistance: number
  spawnAttempts: number
  player: { health: number; speed: number; turnSpeed: number; radius: number }
  chaser: { health: number; speed: number; turnSpeed: number; radius: number; contactDamage: number }
  shooter: { health: number; speed: number; turnSpeed: number; radius: number; range: number; damage: number; cooldown: number }
  weapons: {
    bow: { damage: number; speed: number; life: number; cooldown: number }
    broadside: { damage: number; speed: number; life: number; cooldown: number }
  }
}

export const DEFAULT_CONFIG: GameConfig = {
  durationSeconds: 120,
  spawnIntervalSeconds: 6,
  spawnMinDistance: 300,
  spawnAttempts: 32,
  player: { health: 100, speed: 235, turnSpeed: 2.65, radius: 21 },
  chaser: { health: 36, speed: 105, turnSpeed: 1.9, radius: 20, contactDamage: 24 },
  shooter: { health: 50, speed: 80, turnSpeed: 1.5, radius: 21, range: 430, damage: 12, cooldown: 1.8 },
  weapons: {
    bow: { damage: 20, speed: 660, life: 1.35, cooldown: 0.32 },
    broadside: { damage: 13, speed: 520, life: 0.9, cooldown: 0.85 },
  },
}

export const OPTIONS_LIMITS = {
  durationSeconds: { min: 60, max: 180, step: 15 },
  // A spawn interval of 1–30 seconds is supported. Values above 30 leave too few
  // encounters in a standard round; values below 1 overwhelm the arena.
  spawnIntervalSeconds: { min: 1, max: 30, step: 1 },
} as const

export const WORLD = { width: 1280, height: 720 }

export function createConfigSnapshot(options: Pick<GameConfig, 'durationSeconds' | 'spawnIntervalSeconds'>): GameConfig {
  return {
    ...DEFAULT_CONFIG,
    durationSeconds: options.durationSeconds,
    spawnIntervalSeconds: options.spawnIntervalSeconds,
    player: { ...DEFAULT_CONFIG.player },
    chaser: { ...DEFAULT_CONFIG.chaser },
    shooter: { ...DEFAULT_CONFIG.shooter },
    weapons: { bow: { ...DEFAULT_CONFIG.weapons.bow }, broadside: { ...DEFAULT_CONFIG.weapons.broadside } },
  }
}
