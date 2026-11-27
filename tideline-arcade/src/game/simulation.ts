import { DEFAULT_CONFIG, WORLD, type EnemyKind, type GameConfig } from './config'

export interface Point { x: number; y: number }
export interface Ship {
  id: string
  kind: 'player' | EnemyKind
  x: number
  y: number
  angle: number
  health: number
  maxHealth: number
  radius: number
  cooldown: number
  fireCooldown: number
  alive: boolean
}
export interface Projectile { id: string; x: number; y: number; vx: number; vy: number; life: number; damage: number; owner: 'player' | 'enemy' }
export interface Blast { id: string; x: number; y: number; age: number }
export interface Island { x: number; y: number; radius: number; seed: number }
export interface GameInput { forward: boolean; left: boolean; right: boolean; bow: boolean; broadsideLeft: boolean; broadsideRight: boolean }
export interface MatchResult { score: number; durationSeconds: number; reason: 'time' | 'destroyed'; endedAt: string }

export const ISLANDS: Island[] = [
  { x: 270, y: 200, radius: 66, seed: 1 },
  { x: 1000, y: 475, radius: 88, seed: 2 },
  { x: 980, y: 160, radius: 48, seed: 3 },
  { x: 390, y: 560, radius: 45, seed: 4 },
]

function distance(a: Point, b: Point): number { return Math.hypot(a.x - b.x, a.y - b.y) }
function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, value)) }
function wrapAngle(angle: number): number { return Math.atan2(Math.sin(angle), Math.cos(angle)) }
function makeId(prefix: string, value: number): string { return `${prefix}-${value}` }

export class GameSimulation {
  readonly config: GameConfig
  readonly player: Ship
  readonly enemies: Ship[] = []
  readonly projectiles: Projectile[] = []
  readonly blasts: Blast[] = []
  readonly shotsFired = { bow: 0, broadside: 0, enemy: 0 }
  score = 0
  elapsedSeconds = 0
  remainingSeconds: number
  ended: MatchResult | null = null
  private spawnTimer = 0
  private idCounter = 0
  private nextEnemy: EnemyKind = 'chaser'
  private bowCooldown = 0
  private broadsideCooldown = 0
  private random: () => number
  private damageFlash = 0

  constructor(config: GameConfig = DEFAULT_CONFIG, seed = 41) {
    this.config = config
    this.remainingSeconds = config.durationSeconds
    this.random = this.seededRandom(seed)
    this.player = {
      id: 'player', kind: 'player', x: WORLD.width * 0.5, y: WORLD.height * 0.52,
      angle: -Math.PI / 2, health: config.player.health, maxHealth: config.player.health,
      radius: config.player.radius, cooldown: 0, fireCooldown: 0, alive: true,
    }
  }

  get playerDamageFlash(): number { return this.damageFlash }

  step(rawDt: number, input: GameInput): void {
    if (this.ended) return
    const dt = Math.min(Math.max(rawDt, 0), 0.05)
    if (dt === 0) return
    this.elapsedSeconds = Math.min(this.config.durationSeconds, this.elapsedSeconds + dt)
    this.remainingSeconds = Math.max(0, this.config.durationSeconds - this.elapsedSeconds)
    this.damageFlash = Math.max(0, this.damageFlash - dt)
    this.bowCooldown = Math.max(0, this.bowCooldown - dt)
    this.broadsideCooldown = Math.max(0, this.broadsideCooldown - dt)
    this.spawnTimer += dt

    this.movePlayer(dt, input)
    this.firePlayer(input)
    this.updateEnemies(dt)
    this.updateProjectiles(dt)
    this.updateBlasts(dt)

    if (this.remainingSeconds <= 0) this.finish('time')
    else if (this.player.health <= 0) this.finish('destroyed')
  }

  private movePlayer(dt: number, input: GameInput): void {
    const turn = Number(input.right) - Number(input.left)
    this.player.angle = wrapAngle(this.player.angle + turn * this.config.player.turnSpeed * dt)
    if (!input.forward) return
    const nx = this.player.x + Math.cos(this.player.angle) * this.config.player.speed * dt
    const ny = this.player.y + Math.sin(this.player.angle) * this.config.player.speed * dt
    if (this.isOpen(nx, this.player.y, this.player.radius)) this.player.x = nx
    if (this.isOpen(this.player.x, ny, this.player.radius)) this.player.y = ny
  }

  private firePlayer(input: GameInput): void {
    if (input.bow && this.bowCooldown <= 0) {
      this.bowCooldown = this.config.weapons.bow.cooldown
      this.addProjectile(this.player, this.player.angle, 0, this.config.weapons.bow, undefined, 'bow')
    }
    const side = input.broadsideLeft ? -1 : input.broadsideRight ? 1 : 0
    if (side && this.broadsideCooldown <= 0) {
      this.broadsideCooldown = this.config.weapons.broadside.cooldown
      const sideAngle = this.player.angle + side * Math.PI / 2
      const forward = { x: Math.cos(this.player.angle), y: Math.sin(this.player.angle) }
      for (const lane of [-1, 0, 1]) {
        const offset = lane * 13
        this.addProjectile(this.player, sideAngle, offset, this.config.weapons.broadside, forward, 'broadside')
      }
    }
  }

  private updateEnemies(dt: number): void {
    this.spawnTimer += 0
    if (this.spawnTimer >= this.config.spawnIntervalSeconds) {
      this.spawnTimer %= this.config.spawnIntervalSeconds
      this.spawnEnemy()
    }
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue
      enemy.cooldown = Math.max(0, enemy.cooldown - dt)
      enemy.fireCooldown = Math.max(0, enemy.fireCooldown - dt)
      const dx = this.player.x - enemy.x
      const dy = this.player.y - enemy.y
      const target = Math.atan2(dy, dx)
      const turn = clamp(wrapAngle(target - enemy.angle), -enemyTurn(enemy, this.config) * dt, enemyTurn(enemy, this.config) * dt)
      enemy.angle = wrapAngle(enemy.angle + turn)
      const d = Math.hypot(dx, dy)
      if (enemy.kind === 'shooter' && d <= this.config.shooter.range) {
        if (enemy.fireCooldown <= 0) {
          enemy.fireCooldown = this.config.shooter.cooldown
          this.addEnemyProjectile(enemy)
        }
      } else {
        const speed = enemy.kind === 'chaser' ? this.config.chaser.speed : this.config.shooter.speed
        if (enemy.kind !== 'shooter' || d > this.config.shooter.range * 0.7) {
          const nx = enemy.x + Math.cos(enemy.angle) * speed * dt
          const ny = enemy.y + Math.sin(enemy.angle) * speed * dt
          if (this.isOpen(nx, enemy.y, enemy.radius)) enemy.x = nx
          if (this.isOpen(enemy.x, ny, enemy.radius)) enemy.y = ny
        }
      }
      if (enemy.kind === 'chaser' && distance(enemy, this.player) < enemy.radius + this.player.radius) {
        this.damagePlayer(this.config.chaser.contactDamage)
        this.blasts.push({ id: makeId('blast', ++this.idCounter), x: enemy.x, y: enemy.y, age: 0 })
        enemy.alive = false
      }
    }
    this.compactEnemies()
  }

  private updateProjectiles(dt: number): void {
    for (const bullet of this.projectiles) {
      bullet.life -= dt
      bullet.x += bullet.vx * dt
      bullet.y += bullet.vy * dt
      if (bullet.life <= 0 || bullet.x < 0 || bullet.x > WORLD.width || bullet.y < 0 || bullet.y > WORLD.height || this.islandAt(bullet.x, bullet.y, 2)) {
        bullet.life = 0
        continue
      }
      if (bullet.owner === 'player') {
        const target = this.enemies.find(enemy => enemy.alive && distance(bullet, enemy) < enemy.radius + 5)
        if (target) {
          target.health -= bullet.damage
          bullet.life = 0
          if (target.health <= 0) {
            target.alive = false
            this.score += 1
            this.blasts.push({ id: makeId('blast', ++this.idCounter), x: target.x, y: target.y, age: 0 })
          }
        }
      } else if (distance(bullet, this.player) < this.player.radius + 4) {
        this.damagePlayer(bullet.damage)
        bullet.life = 0
      }
    }
    this.projectiles.splice(0, this.projectiles.length, ...this.projectiles.filter(bullet => bullet.life > 0))
    this.compactEnemies()
  }

  private updateBlasts(dt: number): void {
    for (const blast of this.blasts) blast.age += dt
    this.blasts.splice(0, this.blasts.length, ...this.blasts.filter(blast => blast.age < 0.42))
  }

  private damagePlayer(amount: number): void {
    this.player.health = Math.max(0, this.player.health - amount)
    this.damageFlash = 0.22
  }

  private addProjectile(ship: Ship, angle: number, offset: number, weapon: GameConfig['weapons']['bow'], perpendicular?: Point, weaponKind: 'bow' | 'broadside' = 'bow'): void {
    const side = perpendicular ?? { x: -Math.sin(angle), y: Math.cos(angle) }
    const forward = { x: Math.cos(angle), y: Math.sin(angle) }
    this.projectiles.push({
      id: makeId('shot', ++this.idCounter),
      x: ship.x + forward.x * (ship.radius + 8) + side.x * offset,
      y: ship.y + forward.y * (ship.radius + 8) + side.y * offset,
      vx: Math.cos(angle) * weapon.speed, vy: Math.sin(angle) * weapon.speed,
      life: weapon.life, damage: weapon.damage, owner: 'player',
    })
    this.shotsFired[weaponKind] += 1
  }

  private addEnemyProjectile(enemy: Ship): void {
    const angle = Math.atan2(this.player.y - enemy.y, this.player.x - enemy.x)
    const weapon = { damage: this.config.shooter.damage, speed: 390, life: 1.8 }
    this.projectiles.push({
      id: makeId('shot', ++this.idCounter), x: enemy.x + Math.cos(angle) * enemy.radius,
      y: enemy.y + Math.sin(angle) * enemy.radius, vx: Math.cos(angle) * weapon.speed,
      vy: Math.sin(angle) * weapon.speed, life: weapon.life, damage: weapon.damage, owner: 'enemy',
    })
    this.shotsFired.enemy += 1
  }

  private spawnEnemy(): void {
    let point: Point | null = null
    for (let i = 0; i < this.config.spawnAttempts; i++) {
      const edge = Math.floor(this.random() * 4)
      const along = 50 + this.random() * 1180
      const candidate = edge === 0 ? { x: along, y: 52 } : edge === 1 ? { x: WORLD.width - 52, y: along * 0.55 }
        : edge === 2 ? { x: along, y: WORLD.height - 52 } : { x: 52, y: along * 0.55 }
      if (distance(candidate, this.player) >= this.config.spawnMinDistance && this.isOpen(candidate.x, candidate.y, 27)) { point = candidate; break }
    }
    if (!point) return
    const kind = this.nextEnemy
    this.nextEnemy = kind === 'chaser' ? 'shooter' : 'chaser'
    const values = kind === 'chaser' ? this.config.chaser : this.config.shooter
    this.enemies.push({
      id: makeId(kind, ++this.idCounter), kind, x: point.x, y: point.y,
      angle: Math.atan2(this.player.y - point.y, this.player.x - point.x), health: values.health,
      maxHealth: values.health, radius: values.radius, cooldown: 0, fireCooldown: 0.8, alive: true,
    })
  }

  private isOpen(x: number, y: number, radius: number): boolean {
    return x >= radius && y >= radius && x <= WORLD.width - radius && y <= WORLD.height - radius && !this.islandAt(x, y, radius)
  }

  private islandAt(x: number, y: number, radius: number): boolean {
    return ISLANDS.some(island => distance({ x, y }, island) < island.radius + radius - 5)
  }

  private compactEnemies(): void { this.enemies.splice(0, this.enemies.length, ...this.enemies.filter(enemy => enemy.alive)) }

  private finish(reason: MatchResult['reason']): void {
    if (this.ended) return
    this.ended = { score: this.score, durationSeconds: Math.floor(this.elapsedSeconds), reason, endedAt: new Date().toISOString() }
    this.projectiles.length = 0
  }

  private seededRandom(seed: number): () => number {
    let state = seed >>> 0
    return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296 }
  }
}

function enemyTurn(enemy: Ship, config: GameConfig): number {
  return enemy.kind === 'chaser' ? config.chaser.turnSpeed : config.shooter.turnSpeed
}
