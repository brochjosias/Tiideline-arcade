import { useEffect, useRef, type MutableRefObject } from 'react'
import { Application, Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js'
import { WORLD } from './config'
import { type GameInput } from './simulation'
import { GameSimulation, ISLANDS } from './simulation'
import { type GameTextures } from './assets'
import { type SoundId } from './audio'

interface PixiArenaProps {
  simulation: GameSimulation
  textures: GameTextures
  input: MutableRefObject<{ read: () => GameInput } | null>
  paused: boolean
  deterministic: boolean
  profileMode?: boolean
  onHud: (value: { health: number; score: number; remaining: number }) => void
  onEnd: () => void
  onRendererError: (error: unknown) => void
  onSound: (sound: SoundId) => void
}

const shipHealthStyle = new TextStyle({ fontFamily: 'Arial, sans-serif', fontSize: 11, fontWeight: 'bold', fill: '#fff4cf', stroke: { color: '#12373b', width: 3 } })
interface ShipView { sprite: Sprite; hpBack: Graphics; hpFill: Graphics; label: Text; frame: number }
interface SpriteView { sprite: Sprite; frame: number }

export function PixiArena({ simulation, textures, input, paused, deterministic, profileMode = false, onHud, onEnd, onRendererError, onSound }: PixiArenaProps) {
  const mountRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  const onHudRef = useRef(onHud)
  const onEndRef = useRef(onEnd)
  const onRendererErrorRef = useRef(onRendererError)
  const onSoundRef = useRef(onSound)

  useEffect(() => {
    pausedRef.current = paused
    onHudRef.current = onHud
    onEndRef.current = onEnd
    onRendererErrorRef.current = onRendererError
    onSoundRef.current = onSound
  }, [onEnd, onHud, onRendererError, onSound, paused])

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return
    let disposed = false
    let hudTimer = 0
    let lastHudScore = -1
    let endNotified = false
    const app = new Application()
    const root = new Container()
    const ships = new Map<string, ShipView>()
    const shots = new Map<string, SpriteView>()
    const blasts = new Map<string, SpriteView>()
    let resizeObserver: ResizeObserver | undefined
    let initialized = false
    let frameNumber = 0
    let lastProfileUpdate = 0
    let previousBow = simulation.shotsFired.bow
    let previousBroadside = simulation.shotsFired.broadside
    let previousEnemyShots = simulation.shotsFired.enemy
    let previousHealth = simulation.player.health
    let previousBlastCount = simulation.blasts.length

    void app.init({ antialias: true, autoDensity: true, resolution: Math.min(window.devicePixelRatio || 1, 2), background: '#0b3842', preference: 'webgl' })
      .then(() => {
        if (disposed) { app.destroy(true, { children: true, texture: false, textureSource: false }); return }
        initialized = true
        app.canvas.setAttribute('aria-hidden', 'true')
        app.canvas.tabIndex = -1
        mount.appendChild(app.canvas)
        app.stage.addChild(root)
        const worldScale = new Container()
        root.addChild(worldScale)
        drawWater(worldScale)
        drawIslands(worldScale)
        app.ticker.maxFPS = 60
        const resize = () => {
          const width = Math.max(1, mount.clientWidth)
          const height = Math.max(1, mount.clientHeight)
          app.renderer.resize(width, height)
          const scale = Math.min(width / WORLD.width, height / WORLD.height)
          worldScale.scale.set(scale)
          worldScale.position.set((width - WORLD.width * scale) / 2, (height - WORLD.height * scale) / 2)
        }
        resizeObserver = new ResizeObserver(resize)
        resizeObserver.observe(mount)
        resize()
        // The water and islands are added to the fixed world layer, so camera scaling
        // preserves both pointer coordinates and collision boundaries on every device.
        const world = worldScale
        const removeStaleShips = () => {
          for (const [id, view] of ships) if (view.frame !== frameNumber) {
            view.sprite.destroy(); view.hpBack.destroy(); view.hpFill.destroy(); view.label.destroy()
            ships.delete(id)
          }
        }
        const removeStaleSprites = (map: Map<string, SpriteView>) => {
          for (const [id, view] of map) if (view.frame !== frameNumber) { view.sprite.destroy(); map.delete(id) }
        }
        const renderShip = (entity: GameSimulation['player'] | GameSimulation['enemies'][number]) => {
          let view = ships.get(entity.id)
          if (!view) {
            const texture = entity.kind === 'player' ? textures.player : entity.kind === 'chaser' ? textures.chaser : textures.shooter
            const width = entity.kind === 'player' ? 46 : 39
            const sprite = new Sprite(texture)
            sprite.anchor.set(0.5)
            sprite.width = entity.kind === 'player' ? 54 : 49
            sprite.height = entity.kind === 'player' ? 76 : 70
            const hpBack = new Graphics().roundRect(0, 0, width, 5, 2).fill({ color: '#172b2d', alpha: 0.9 })
            const hpFill = new Graphics().roundRect(0, 0, width, 5, 2).fill('#65d2a0')
            const label = new Text({ text: '', style: shipHealthStyle })
            label.anchor.set(0.5)
            world.addChild(sprite, hpBack, hpFill, label)
            view = { sprite, hpBack, hpFill, label, frame: frameNumber }
            ships.set(entity.id, view)
          }
          view.frame = frameNumber
          view.sprite.position.set(entity.x, entity.y)
          // The supplied top-down ship art points down; simulation headings point right.
          view.sprite.rotation = entity.angle - Math.PI / 2
          const healthRatio = Math.max(0, entity.health / entity.maxHealth)
          view.sprite.tint = healthRatio < 0.33 ? 0xff8b78 : healthRatio < 0.66 ? 0xffcb72 : 0xffffff
          view.sprite.alpha = entity.kind === 'player' && simulation.playerDamageFlash > 0 ? 0.55 : 1
          const width = entity.kind === 'player' ? 46 : 39
          const y = entity.y - entity.radius - 18
          view.hpBack.position.set(entity.x - width / 2, y)
          view.hpFill.position.set(entity.x - width / 2, y)
          view.hpFill.scale.x = healthRatio
          view.hpFill.tint = healthRatio < 0.34 ? 0xef7666 : 0xffffff
          view.label.text = `${Math.ceil(Math.max(entity.health, 0))}`
          view.label.position.set(entity.x, y - 8)
        }

        app.ticker.add(ticker => {
          if (disposed) return
          frameNumber += 1
          const profileNow = performance.now()
          if (profileMode && profileNow - lastProfileUpdate >= 1000) {
            lastProfileUpdate = profileNow
            mount.dataset.profileEntities = String(1 + simulation.enemies.length + simulation.projectiles.length + simulation.blasts.length)
          }
          if (!pausedRef.current && !deterministic) {
            let remaining = Math.min(ticker.deltaMS / 1000, 0.25)
            const controls = input.current?.read() ?? emptyInput()
            while (remaining > 0 && !simulation.ended) {
              const slice = Math.min(remaining, 0.05)
              simulation.step(slice, controls)
              remaining -= slice
            }
            const fired = simulation.shotsFired
            if (fired.bow > previousBow) onSoundRef.current('cannon_fire_1')
            if (fired.broadside > previousBroadside) onSoundRef.current('cannon_broadside')
            if (fired.enemy > previousEnemyShots) onSoundRef.current('cannon_fire_2')
            if (simulation.player.health < previousHealth) onSoundRef.current('ship_wood_hit_1')
            if (simulation.blasts.length > previousBlastCount) onSoundRef.current('ship_explosion_1')
            previousBow = fired.bow
            previousBroadside = fired.broadside
            previousEnemyShots = fired.enemy
            previousHealth = simulation.player.health
            previousBlastCount = simulation.blasts.length
          }
          renderShip(simulation.player)
          for (const enemy of simulation.enemies) renderShip(enemy)
          removeStaleShips()

          for (const shot of simulation.projectiles) {
            let view = shots.get(shot.id)
            if (!view) {
              const sprite = new Sprite(textures.cannonball)
              sprite.anchor.set(0.5)
              sprite.width = 12; sprite.height = 12
              world.addChild(sprite)
              view = { sprite, frame: frameNumber }
              shots.set(shot.id, view)
            }
            view.frame = frameNumber
            const sprite = view.sprite
            sprite.position.set(shot.x, shot.y)
            sprite.rotation = Math.atan2(shot.vy, shot.vx)
            sprite.tint = shot.owner === 'player' ? 0xffd27b : 0xff716a
          }
          removeStaleSprites(shots)

          for (const blast of simulation.blasts) {
            let view = blasts.get(blast.id)
            if (!view) {
              const sprite = new Sprite(textures.explosions[0])
              sprite.anchor.set(0.5)
              world.addChild(sprite)
              view = { sprite, frame: frameNumber }
              blasts.set(blast.id, view)
            }
            view.frame = frameNumber
            const sprite = view.sprite
            const frame = Math.min(2, Math.floor(blast.age / 0.14))
            sprite.texture = textures.explosions[frame]
            sprite.position.set(blast.x, blast.y)
            sprite.width = sprite.height = 44 + frame * 13
            sprite.alpha = Math.max(0, 1 - blast.age / 0.42)
          }
          removeStaleSprites(blasts)

          hudTimer += ticker.deltaMS
          if (hudTimer >= 160 || simulation.score !== lastHudScore) {
            hudTimer = 0
            lastHudScore = simulation.score
            onHudRef.current({ health: simulation.player.health, score: simulation.score, remaining: simulation.remainingSeconds })
          }
          if (simulation.ended && !endNotified) {
            endNotified = true
            onEndRef.current()
          }
        })
      })
      .catch(error => {
        if (!disposed) {
          try { app.destroy(true, { children: true, texture: false, textureSource: false }) } catch { /* The renderer may not have finished initializing. */ }
          onRendererErrorRef.current(error)
        }
      })

    return () => {
      disposed = true
      resizeObserver?.disconnect()
      if (initialized) {
        if (app.canvas.parentElement) app.canvas.remove()
        app.destroy(true, { children: true, texture: false, textureSource: false })
      }
    }
  }, [deterministic, input, profileMode, simulation, textures])

  return <div className="pixi-mount" ref={mountRef} aria-label="Naval battle arena" />
}

function emptyInput(): GameInput { return { forward: false, left: false, right: false, bow: false, broadsideLeft: false, broadsideRight: false } }

function drawWater(root: Container): void {
  const background = new Graphics().rect(0, 0, WORLD.width, WORLD.height).fill('#0a3d49')
  root.addChild(background)
  const lines = new Graphics()
  for (let row = 0; row < 20; row++) {
    for (let column = 0; column < 15; column++) {
      const x = column * 94 + (row % 2) * 37
      const y = row * 42 + 15
      lines.moveTo(x, y).quadraticCurveTo(x + 18, y - 6, x + 35, y)
    }
  }
  lines.stroke({ color: '#4a94a0', alpha: 0.15, width: 1.5 })
  root.addChild(lines)
  const grid = new Graphics().rect(0, 0, WORLD.width, WORLD.height).stroke({ color: '#b6d2be', alpha: 0.1, width: 2 })
  root.addChild(grid)
}

function drawIslands(root: Container): void {
  for (const island of ISLANDS) {
    const shadow = new Graphics().circle(island.x + 4, island.y + 8, island.radius + 8).fill({ color: '#062d32', alpha: 0.44 })
    const coast = new Graphics().circle(island.x, island.y, island.radius + 7).fill('#b29a68')
    const sand = new Graphics().circle(island.x, island.y, island.radius).fill('#cdb980')
    const land = new Graphics().circle(island.x - 1, island.y - 2, island.radius * 0.82).fill('#63865d')
    root.addChild(shadow, coast, sand, land)
    for (let tree = 0; tree < 5; tree++) {
      const angle = (tree + island.seed) * 2.4
      const radius = island.radius * (0.22 + ((tree * 7 + island.seed) % 5) * 0.1)
      const x = island.x + Math.cos(angle) * radius
      const y = island.y + Math.sin(angle) * radius
      root.addChild(new Graphics().circle(x + 3, y + 4, 13).fill({ color: '#243e37', alpha: 0.45 }))
      root.addChild(new Graphics().circle(x, y, 13).fill(tree % 2 ? '#315f4c' : '#477650'))
      root.addChild(new Graphics().circle(x - 3, y - 4, 4).fill({ color: '#83a767', alpha: 0.6 }))
    }
  }
}
