import type { GameInput } from './simulation'

type Control = keyof GameInput
const KEY_MAP: Record<string, Control> = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'bow', KeyJ: 'broadsideLeft', KeyK: 'broadsideRight',
}

export class GameInputController {
  private held = new Set<Control>()
  private target: Window
  private onKeyDown = (event: KeyboardEvent) => {
    const control = KEY_MAP[event.code]
    if (!control) return
    event.preventDefault()
    this.held.add(control)
  }
  private onKeyUp = (event: KeyboardEvent) => {
    const control = KEY_MAP[event.code]
    if (control) { event.preventDefault(); this.held.delete(control) }
  }
  private onBlur = () => this.clear()

  constructor(target: Window = window) {
    this.target = target
    target.addEventListener('keydown', this.onKeyDown)
    target.addEventListener('keyup', this.onKeyUp)
    target.addEventListener('blur', this.onBlur)
  }

  set(control: Control, pressed: boolean): void {
    if (pressed) this.held.add(control)
    else this.held.delete(control)
  }

  read(): GameInput {
    return {
      forward: this.held.has('forward'), left: this.held.has('left'), right: this.held.has('right'),
      bow: this.held.has('bow'), broadsideLeft: this.held.has('broadsideLeft'), broadsideRight: this.held.has('broadsideRight'),
    }
  }

  clear(): void { this.held.clear() }
  destroy(): void {
    this.clear()
    this.target.removeEventListener('keydown', this.onKeyDown)
    this.target.removeEventListener('keyup', this.onKeyUp)
    this.target.removeEventListener('blur', this.onBlur)
  }
}
