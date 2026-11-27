import { Assets, type Texture } from 'pixi.js'

export interface GameTextures {
  player: Texture
  chaser: Texture
  shooter: Texture
  cannonball: Texture
  explosions: Texture[]
}

const textureUrls = {
  player: '/assets/png/default/ships/ship_1.png',
  chaser: '/assets/png/default/ships/ship_8.png',
  shooter: '/assets/png/default/ships/ship_19.png',
  cannonball: '/assets/png/default/ship_parts/cannon_ball.png',
  explosions: [1, 2, 3].map(index => `/assets/png/default/effects/explosion_${index}.png`),
}

export async function loadGameTextures(onProgress: (progress: number) => void): Promise<GameTextures> {
  const urls = [textureUrls.player, textureUrls.chaser, textureUrls.shooter, textureUrls.cannonball, ...textureUrls.explosions]
  const loaded = new Map<string, Texture>()
  for (let index = 0; index < urls.length; index++) {
    const texture = await Assets.load<Texture>(urls[index])
    loaded.set(urls[index], texture)
    onProgress(Math.round(((index + 1) / urls.length) * 100))
  }
  return {
    player: loaded.get(textureUrls.player)!, chaser: loaded.get(textureUrls.chaser)!,
    shooter: loaded.get(textureUrls.shooter)!, cannonball: loaded.get(textureUrls.cannonball)!,
    explosions: textureUrls.explosions.map(url => loaded.get(url)! ),
  }
}
