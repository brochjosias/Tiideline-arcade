export type SoundId =
  | 'cannon_fire_1' | 'cannon_fire_2' | 'cannon_broadside' | 'ship_wood_hit_1'
  | 'ship_explosion_1' | 'game_start' | 'game_pause' | 'game_resume'
  | 'game_complete' | 'game_over' | 'ui_click'

const STORAGE_KEY = 'tideline.audio-enabled.v1'

class GameAudio {
  private enabled = localStorage.getItem(STORAGE_KEY) !== 'false'
  private loops = new Map<string, HTMLAudioElement>()

  isEnabled(): boolean { return this.enabled }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
    localStorage.setItem(STORAGE_KEY, String(enabled))
    if (!enabled) this.stopLoops()
  }

  play(id: SoundId, volume = 0.48): void {
    if (!this.enabled) return
    const audio = new Audio(`/assets/sounds/${id}.wav`)
    audio.volume = volume
    void audio.play().catch(() => undefined)
  }

  startAmbience(): void {
    if (!this.enabled || this.loops.has('ocean_ambience_loop')) return
    const audio = new Audio('/assets/sounds/ocean_ambience_loop.wav')
    audio.loop = true
    audio.volume = 0.12
    this.loops.set('ocean_ambience_loop', audio)
    void audio.play().catch(() => undefined)
  }

  stopLoops(): void {
    for (const audio of this.loops.values()) {
      audio.pause()
      audio.currentTime = 0
    }
    this.loops.clear()
  }
}

export const gameAudio = new GameAudio()
