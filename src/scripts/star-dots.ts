/* The glowing dots of the universe map, all on one canvas. As CSS inside 26 moving buttons they cost
 * a compositor layer, a drop-shadow and a repaint each per frame, and halved the frame rate. The
 * buttons stay in the DOM for clicks, focus and labels; only the light is drawn here. */

const BOX = 64; // CSS px: the 28px dot plus room for its glow
const MAX_SCALE = 1.25;

export interface Dot {
  x: number;
  y: number;
  scale: number;
  color: string;
}

function sprite(color: string, dpr: number, glow: boolean): HTMLCanvasElement {
  const k = dpr * MAX_SCALE;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(BOX * k);
    return c;
  };
  const dot = make();
  const g = dot.getContext('2d')!;
  g.scale(dot.width / BOX, dot.width / BOX);
  const mid = BOX / 2;
  const alpha = (a: number) => color + Math.round(a * 255).toString(16).padStart(2, '0');
  const halo = g.createRadialGradient(mid, mid, 0, mid, mid, 12.3);
  halo.addColorStop(0, alpha(0.45));
  halo.addColorStop(1, alpha(0));
  g.fillStyle = halo;
  g.fillRect(0, 0, BOX, BOX);
  const core = g.createRadialGradient(mid, mid, 0, mid, mid, 4.5);
  core.addColorStop(0, '#ffffff');
  core.addColorStop(2 / 4.5, '#ffffff');
  core.addColorStop(2 / 4.5, alpha(0.7));
  core.addColorStop(4 / 4.5, alpha(0.7));
  core.addColorStop(1, alpha(0));
  g.fillStyle = core;
  g.fillRect(mid - 5, mid - 5, 10, 10);
  if (!glow) return dot;
  const lit = make();
  const l = lit.getContext('2d')!;
  l.shadowColor = color;
  l.shadowBlur = 8 * k;
  l.drawImage(dot, 0, 0);
  return lit;
}

/** Returns a painter that redraws every dot; pass them farthest first. Colours are #rrggbb. */
export function createStarDots(canvas: HTMLCanvasElement, glow: boolean) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let dpr = 0;
  let sprites = new Map<string, HTMLCanvasElement>();
  let painted: number[] = [];

  return (dots: Dot[], w: number, h: number) => {
    if (!ctx) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (w !== width || h !== height || ratio !== dpr) {
      if (ratio !== dpr) sprites = new Map();
      [width, height, dpr] = [w, h, ratio];
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      painted = [];
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let i = 0; i < painted.length; i += 3) ctx.clearRect(painted[i], painted[i + 1], painted[i + 2], painted[i + 2]);
    painted.length = 0;
    for (const d of dots) {
      let s = sprites.get(d.color);
      if (!s) sprites.set(d.color, (s = sprite(d.color, dpr, glow)));
      const size = BOX * d.scale;
      const left = d.x - size / 2;
      const top = d.y - size / 2;
      ctx.drawImage(s, left, top, size, size);
      painted.push(left - 1, top - 1, size + 2);
    }
  };
}
