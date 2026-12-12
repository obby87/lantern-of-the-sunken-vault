// Keyboard and mouse input for Lantern of the Sunken Vault.
//
// WASD and the arrow keys walk; a mouse click pathfinds to that tile and
// walks there (clicking again re-routes, any key press takes back control).
// Enter/Space confirms menus, P or Esc pauses, R restarts the level, M
// mutes. Input only records intent — game.js decides what it means.

const KEY_DIRECTIONS = {
  KeyW: { x: 0, y: -1 },
  ArrowUp: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

export class Input {
  /**
   * @param canvas the game canvas (mouse target)
   * @param handlers { onConfirm, onPause, onRestart, onMute, onClickTile, onAnyGesture }
   *   onClickTile receives canvas pixel coordinates; main.js converts them
   *   to a maze tile through the renderer's camera.
   */
  constructor(canvas, handlers) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.held = new Set();
    this.mouse = { x: -1, y: -1, inside: false };
    this.bind();
  }

  bind() {
    window.addEventListener('keydown', (event) => {
      if (KEY_DIRECTIONS[event.code] || event.code === 'Space') event.preventDefault();
      if (event.repeat) return;
      this.handlers.onAnyGesture?.();
      if (KEY_DIRECTIONS[event.code]) this.held.add(event.code);
      else if (event.code === 'Enter' || event.code === 'Space') this.handlers.onConfirm?.();
      else if (event.code === 'KeyP' || event.code === 'Escape') this.handlers.onPause?.();
      else if (event.code === 'KeyR') this.handlers.onRestart?.();
      else if (event.code === 'KeyM') this.handlers.onMute?.();
    });
    window.addEventListener('keyup', (event) => this.held.delete(event.code));
    window.addEventListener('blur', () => this.held.clear());

    const toCanvasPixels = (event) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / rect.width) * this.canvas.width,
        y: ((event.clientY - rect.top) / rect.height) * this.canvas.height,
      };
    };
    this.canvas.addEventListener('pointerdown', (event) => {
      this.handlers.onAnyGesture?.();
      const point = toCanvasPixels(event);
      this.handlers.onClickTile?.(point.x, point.y);
    });
    this.canvas.addEventListener('pointermove', (event) => {
      const point = toCanvasPixels(event);
      this.mouse = { ...point, inside: true };
    });
    this.canvas.addEventListener('pointerleave', () => {
      this.mouse.inside = false;
    });
  }

  /** Current keyboard direction, each axis in [-1, 1]. */
  direction() {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      x += KEY_DIRECTIONS[code].x;
      y += KEY_DIRECTIONS[code].y;
    }
    return { x: Math.sign(x), y: Math.sign(y) };
  }
}
