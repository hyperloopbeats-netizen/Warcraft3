export type WorkerSpriteState = 'WALK' | 'CHOP' | 'CARRY_GOLD' | 'CARRY_WOOD';
export type CombatSpriteRole =
  | 'human_knight'
  | 'human_footman'
  | 'human_shield'
  | 'orc_berserk'
  | 'orc_grunt'
  | 'human_hero'
  | 'orc_leader'
  | 'orc_ogre'
  | 'orc_death_knight'
  | 'human_catapult'
  | 'human_gryphon'
  | 'dragon_boss';
export type CombatSpriteState = 'IDLE' | 'WALK' | 'ATTACK';
type AtlasKey = 'human' | 'orc' | CombatSpriteRole;

export interface SpriteBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FRAME_SIZE = 44;
const WORKER_STATES: WorkerSpriteState[] = ['WALK', 'CHOP', 'CARRY_GOLD', 'CARRY_WOOD'];
const COMBAT_STATES: CombatSpriteState[] = ['IDLE', 'WALK', 'ATTACK'];
const DIRS = 5; // 0: N, 1: NE, 2: E, 3: SE, 4: S (W/NW/SW mirror E/NE/SE)

const LIQUIFY_WORKER_CODE = `
self.onmessage = function(e) {
  const { jobId, bufA, bufB, size } = e.data;
  const a = new Uint8ClampedArray(bufA);
  const b = new Uint8ClampedArray(bufB);
  const out1 = morphFrame(a, b, size, 1 / 3);
  const out2 = morphFrame(a, b, size, 2 / 3);
  self.postMessage(
    { jobId, buf1: out1.buffer, buf2: out2.buffer },
    [out1.buffer, out2.buffer]
  );
};

function morphFrame(a, b, size, t) {
  const block = 4;
  const search = 3;
  const out = new Uint8ClampedArray(size * size * 4);
  const invT = 1 - t;

  for (let by = 0; by < size; by += block) {
    for (let bx = 0; bx < size; bx += block) {
      let massA = 0, massB = 0;
      for (let py = by; py < Math.min(size, by + block); py++) {
        for (let px = bx; px < Math.min(size, bx + block); px++) {
          const i = (py * size + px) * 4;
          if (a[i + 3] > 32) massA++;
          if (b[i + 3] > 32) massB++;
        }
      }

      let bestDx = 0, bestDy = 0;
      if (massA > 0) {
        let bestErr = 1e9;
        for (let dy = -search; dy <= search; dy++) {
          for (let dx = -search; dx <= search; dx++) {
            let err = (Math.abs(dx) + Math.abs(dy)) * 18;
            for (let py = by; py < Math.min(size, by + block); py++) {
              const qy = py + dy;
              for (let px = bx; px < Math.min(size, bx + block); px++) {
                const qx = px + dx;
                const ia = (py * size + px) * 4;
                if (qx < 0 || qx >= size || qy < 0 || qy >= size) {
                  err += a[ia + 3] > 32 ? 400 : 0;
                  continue;
                }
                const ib = (qy * size + qx) * 4;
                err +=
                  Math.abs(a[ia] - b[ib]) +
                  Math.abs(a[ia + 1] - b[ib + 1]) +
                  Math.abs(a[ia + 2] - b[ib + 2]) +
                  Math.abs(a[ia + 3] - b[ib + 3]) * 1.6;
              }
            }
            if (err < bestErr) {
              bestErr = err;
              bestDx = dx;
              bestDy = dy;
            }
          }
        }
      }

      const fwdX = Math.round(bestDx * t);
      const fwdY = Math.round(bestDy * t);
      const bwdX = Math.round(-bestDx * invT);
      const bwdY = Math.round(-bestDy * invT);

      for (let py = by; py < Math.min(size, by + block); py++) {
        for (let px = bx; px < Math.min(size, bx + block); px++) {
          const sxA = Math.max(0, Math.min(size - 1, px - fwdX));
          const syA = Math.max(0, Math.min(size - 1, py - fwdY));
          const sxB = Math.max(0, Math.min(size - 1, px - bwdX));
          const syB = Math.max(0, Math.min(size - 1, py - bwdY));

          const ia = (syA * size + sxA) * 4;
          const ib = (syB * size + sxB) * 4;
          const io = (py * size + px) * 4;

          const aA = a[ia + 3];
          const aB = b[ib + 3];
          const alpha = aA * invT + aB * t;
          if (alpha < 108) {
            out[io + 3] = 0;
            continue;
          }
          const wA = aA * invT;
          const wB = aB * t;
          const wSum = Math.max(1, wA + wB);
          out[io] = Math.round((a[ia] * wA + b[ib] * wB) / wSum);
          out[io + 1] = Math.round((a[ia + 1] * wA + b[ib + 1] * wB) / wSum);
          out[io + 2] = Math.round((a[ia + 2] * wA + b[ib + 2] * wB) / wSum);
          out[io + 3] = alpha > 142 ? 255 : Math.round(alpha);
        }
      }
    }
  }
  return out;
}
`;

function inlineMorphFrame(
  a: Uint8ClampedArray,
  b: Uint8ClampedArray,
  size: number,
  t: number
): Uint8ClampedArray {
  const block = 4;
  const search = 3;
  const out = new Uint8ClampedArray(size * size * 4);
  const invT = 1 - t;

  for (let by = 0; by < size; by += block) {
    for (let bx = 0; bx < size; bx += block) {
      let massA = 0;
      for (let py = by; py < Math.min(size, by + block); py++) {
        for (let px = bx; px < Math.min(size, bx + block); px++) {
          if (a[(py * size + px) * 4 + 3] > 32) massA++;
        }
      }

      let bestDx = 0;
      let bestDy = 0;
      if (massA > 0) {
        let bestErr = 1e9;
        for (let dy = -search; dy <= search; dy++) {
          for (let dx = -search; dx <= search; dx++) {
            let err = (Math.abs(dx) + Math.abs(dy)) * 18;
            for (let py = by; py < Math.min(size, by + block); py++) {
              const qy = py + dy;
              for (let px = bx; px < Math.min(size, bx + block); px++) {
                const qx = px + dx;
                const ia = (py * size + px) * 4;
                if (qx < 0 || qx >= size || qy < 0 || qy >= size) {
                  err += a[ia + 3] > 32 ? 400 : 0;
                  continue;
                }
                const ib = (qy * size + qx) * 4;
                err +=
                  Math.abs(a[ia] - b[ib]) +
                  Math.abs(a[ia + 1] - b[ib + 1]) +
                  Math.abs(a[ia + 2] - b[ib + 2]) +
                  Math.abs(a[ia + 3] - b[ib + 3]) * 1.6;
              }
            }
            if (err < bestErr) {
              bestErr = err;
              bestDx = dx;
              bestDy = dy;
            }
          }
        }
      }

      const fwdX = Math.round(bestDx * t);
      const fwdY = Math.round(bestDy * t);
      const bwdX = Math.round(-bestDx * invT);
      const bwdY = Math.round(-bestDy * invT);

      for (let py = by; py < Math.min(size, by + block); py++) {
        for (let px = bx; px < Math.min(size, bx + block); px++) {
          const sxA = Math.max(0, Math.min(size - 1, px - fwdX));
          const syA = Math.max(0, Math.min(size - 1, py - fwdY));
          const sxB = Math.max(0, Math.min(size - 1, px - bwdX));
          const syB = Math.max(0, Math.min(size - 1, py - bwdY));

          const ia = (syA * size + sxA) * 4;
          const ib = (syB * size + sxB) * 4;
          const io = (py * size + px) * 4;

          const aA = a[ia + 3];
          const aB = b[ib + 3];
          const alpha = aA * invT + aB * t;
          if (alpha < 108) {
            out[io + 3] = 0;
            continue;
          }
          const wA = aA * invT;
          const wB = aB * t;
          const wSum = Math.max(1, wA + wB);
          out[io] = Math.round((a[ia] * wA + b[ib] * wB) / wSum);
          out[io + 1] = Math.round((a[ia + 1] * wA + b[ib + 1] * wB) / wSum);
          out[io + 2] = Math.round((a[ia + 2] * wA + b[ib + 2] * wB) / wSum);
          out[io + 3] = alpha > 142 ? 255 : Math.round(alpha);
        }
      }
    }
  }
  return out;
}

interface PendingJob {
  atlasKey: AtlasKey;
  state: string;
  dir: number;
  kfIndex: number;
  bufA: Uint8ClampedArray;
  bufB: Uint8ClampedArray;
  kind: 'WALK' | 'WORK';
}

interface ReadyPromoteJob {
  atlasKey: AtlasKey;
  state: string;
  dir: number;
  kfIndex: number;
  buf1: Uint8ClampedArray;
  buf2: Uint8ClampedArray;
}

type FrameBank = Record<string, (HTMLCanvasElement | null)[][]>;

function createEmptyBank(states: string[]): FrameBank {
  const bank: FrameBank = {};
  for (const s of states) {
    bank[s] = Array.from({ length: DIRS }, () => new Array(15).fill(null));
  }
  return bank;
}

export class SpriteLiquifier {
  private humanBank: FrameBank = createEmptyBank(WORKER_STATES);
  private orcBank: FrameBank = createEmptyBank(WORKER_STATES);
  private combatBanks: Record<CombatSpriteRole, FrameBank> = {
    human_knight: createEmptyBank(COMBAT_STATES),
    human_footman: createEmptyBank(COMBAT_STATES),
    human_shield: createEmptyBank(COMBAT_STATES),
    orc_berserk: createEmptyBank(COMBAT_STATES),
    orc_grunt: createEmptyBank(COMBAT_STATES),
    human_hero: createEmptyBank(COMBAT_STATES),
    orc_leader: createEmptyBank(COMBAT_STATES),
    orc_ogre: createEmptyBank(COMBAT_STATES),
    orc_death_knight: createEmptyBank(COMBAT_STATES),
    human_catapult: createEmptyBank(COMBAT_STATES),
    human_gryphon: createEmptyBank(COMBAT_STATES),
    dragon_boss: createEmptyBank(COMBAT_STATES),
  };

  private walkQueue: PendingJob[] = [];
  private workQueue: PendingJob[] = [];
  private promoteQueue: ReadyPromoteJob[] = [];
  private inFlight = 0;
  private worker: Worker | null = null;
  private jobIdCounter = 1;
  private jobMeta = new Map<number, PendingJob>();
  private initialized = false;
  private atlasReady: Record<AtlasKey, boolean> = {
    human: false,
    orc: false,
    human_knight: false,
    human_footman: false,
    human_shield: false,
    orc_berserk: false,
    orc_grunt: false,
    human_hero: false,
    orc_leader: false,
    orc_ogre: false,
    orc_death_knight: false,
    human_catapult: false,
    human_gryphon: false,
    dragon_boss: false,
  };

  init() {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    try {
      if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
        const blob = new Blob([LIQUIFY_WORKER_CODE], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        this.worker = new Worker(url);
        this.worker.onmessage = (ev) => {
          const { jobId, buf1, buf2 } = ev.data;
          const meta = this.jobMeta.get(jobId);
          this.jobMeta.delete(jobId);
          this.inFlight = Math.max(0, this.inFlight - 1);
          if (meta) {
            this.promoteQueue.push({
              atlasKey: meta.atlasKey,
              state: meta.state,
              dir: meta.dir,
              kfIndex: meta.kfIndex,
              buf1: new Uint8ClampedArray(buf1),
              buf2: new Uint8ClampedArray(buf2),
            });
          }
        };
      }
    } catch {
      this.worker = null;
    }

    this.loadWorkerSheet('/assets/aistudio/IMG_5592_4cdcb073.png', 'human');
    this.loadWorkerSheet('/assets/aistudio/IMG_5591_4096d99d.png', 'orc');

    this.loadCombatSheet('/assets/aistudio/IMG_5601_9c7fa1a8.jpeg', 'human_knight', true);
    this.loadCombatSheet('/assets/aistudio/IMG_5596_0d4bcbb6.png', 'orc_berserk', false);
    this.loadCombatSheet('/assets/aistudio/IMG_5595_ec80f52e.png', 'orc_leader', false);
    this.loadCombatSheet('/assets/aistudio/IMG_5671_07c7e9ed.jpeg', 'orc_ogre', true);
    this.loadCombatSheet('/assets/aistudio/IMG_5672_2cc951f4.jpeg', 'orc_death_knight', true);
    this.loadCompositeSnowSprites('/assets/aistudio/IMG_5674_b1a80a74.png');
    this.loadHeroStripSheet('/assets/aistudio/IMG_5600_b7e768cc.jpeg', 'human_hero');
  }

  private getBank(key: AtlasKey): FrameBank {
    if (key === 'human') return this.humanBank;
    if (key === 'orc') return this.orcBank;
    return this.combatBanks[key];
  }

  private rgbaToCanvas(rgba: Uint8ClampedArray): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = FRAME_SIZE;
    c.height = FRAME_SIZE;
    const ctx = c.getContext('2d');
    if (ctx) {
      const crisp = new Uint8ClampedArray(rgba);
      // Clean faint alpha halo specks and boost crisp sprite silhouette contrast
      for (let i = 0; i < crisp.length; i += 4) {
        const a = crisp[i + 3];
        if (a < 96) {
          crisp[i + 3] = 0;
        } else {
          crisp[i + 3] = 255;
        }
      }
      const imgData = new ImageData(crisp, FRAME_SIZE, FRAME_SIZE);
      ctx.putImageData(imgData, 0, 0);
    }
    return c;
  }

  private prepareSheetImage(
    img: HTMLImageElement,
    isJpeg: boolean
  ): { px: Uint8ClampedArray; w: number; h: number } | null {
    const w = img.width;
    const h = img.height;
    if (!w || !h) return null;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, w, h);
    const px = imgData.data;

    // 1. Border flood-fill background removal (JPEG-tolerant low-chroma white keying)
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const isBgColor = (idx: number) => {
      const o = idx * 4;
      const r = px[o];
      const g = px[o + 1];
      const b = px[o + 2];
      if (!isJpeg) {
        return r >= 238 && g >= 238 && b >= 238;
      }
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      return r >= 216 && g >= 216 && b >= 216 && maxC - minC <= 28;
    };

    for (let x = 0; x < w; x++) {
      if (isBgColor(x)) {
        visited[x] = 1;
        queue[tail++] = x;
      }
      const bot = (h - 1) * w + x;
      if (!visited[bot] && isBgColor(bot)) {
        visited[bot] = 1;
        queue[tail++] = bot;
      }
    }
    for (let y = 0; y < h; y++) {
      const l = y * w;
      if (!visited[l] && isBgColor(l)) {
        visited[l] = 1;
        queue[tail++] = l;
      }
      const r = y * w + (w - 1);
      if (!visited[r] && isBgColor(r)) {
        visited[r] = 1;
        queue[tail++] = r;
      }
    }

    while (head < tail) {
      const idx = queue[head++];
      px[idx * 4 + 3] = 0;
      const x = idx % w;
      const y = Math.floor(idx / w);
      if (x > 0 && !visited[idx - 1] && isBgColor(idx - 1)) {
        visited[idx - 1] = 1;
        queue[tail++] = idx - 1;
      }
      if (x < w - 1 && !visited[idx + 1] && isBgColor(idx + 1)) {
        visited[idx + 1] = 1;
        queue[tail++] = idx + 1;
      }
      if (y > 0 && !visited[idx - w] && isBgColor(idx - w)) {
        visited[idx - w] = 1;
        queue[tail++] = idx - w;
      }
      if (y < h - 1 && !visited[idx + w] && isBgColor(idx + w)) {
        visited[idx + w] = 1;
        queue[tail++] = idx + w;
      }
    }

    // 2. 1px JPEG halo feathering on exterior border pixels only
    if (isJpeg) {
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const idx = y * w + x;
          const o = idx * 4;
          if (px[o + 3] === 0) continue;
          const r = px[o];
          const g = px[o + 1];
          const b = px[o + 2];
          if (r >= 194 && g >= 194 && b >= 194 && Math.max(r, g, b) - Math.min(r, g, b) <= 24) {
            if (
              visited[idx - 1] ||
              visited[idx + 1] ||
              visited[idx - w] ||
              visited[idx + w]
            ) {
              px[o + 3] = 0;
            }
          }
        }
      }
    }

    return { px, w, h };
  }

  private detectBandsAndCols(
    px: Uint8ClampedArray,
    w: number,
    h: number,
    expectedBandHeight: number = 38
  ): SpriteBox[][] {
    const rowHasPixel = new Uint8Array(h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (px[(y * w + x) * 4 + 3] > 20) {
          rowHasPixel[y] = 1;
          break;
        }
      }
    }

    const rawBands: { y0: number; y1: number }[] = [];
    let inBand = false;
    let startY = 0;
    for (let y = 0; y < h; y++) {
      if (rowHasPixel[y] && !inBand) {
        startY = y;
        inBand = true;
      } else if (!rowHasPixel[y] && inBand) {
        rawBands.push({ y0: startY, y1: y - 1 });
        inBand = false;
      }
    }
    if (inBand) rawBands.push({ y0: startY, y1: h - 1 });

    const bands: { y0: number; y1: number }[] = [];
    for (const b of rawBands) {
      const bh = b.y1 - b.y0 + 1;
      if (bh > expectedBandHeight * 1.65) {
        const slices = Math.max(2, Math.round(bh / expectedBandHeight));
        const step = bh / slices;
        for (let s = 0; s < slices; s++) {
          bands.push({
            y0: Math.round(b.y0 + s * step),
            y1: Math.round(b.y0 + (s + 1) * step) - 1,
          });
        }
      } else if (bh >= 12) {
        bands.push(b);
      }
    }

    return bands.map((b) => {
      const colHas = new Uint8Array(w);
      for (let x = 0; x < w; x++) {
        for (let y = b.y0; y <= b.y1; y++) {
          if (px[(y * w + x) * 4 + 3] > 20) {
            colHas[x] = 1;
            break;
          }
        }
      }
      const cols: SpriteBox[] = [];
      let inCol = false;
      let startX = 0;
      for (let x = 0; x < w; x++) {
        if (colHas[x] && !inCol) {
          startX = x;
          inCol = true;
        } else if (!colHas[x] && inCol) {
          if (x - startX >= 8) {
            cols.push({ x: startX, y: b.y0, w: x - startX, h: b.y1 - b.y0 + 1 });
          }
          inCol = false;
        }
      }
      if (inCol && w - startX >= 8) {
        cols.push({ x: startX, y: b.y0, w: w - startX, h: b.y1 - b.y0 + 1 });
      }
      return cols;
    });
  }

  private extractBox(px: Uint8ClampedArray, w: number, h: number, box: SpriteBox): Uint8ClampedArray {
    // Tighten vertical bounds of the box to eliminate top/bottom empty padding
    let minY = box.y;
    let maxY = box.y + box.h - 1;
    while (minY < maxY) {
      let has = false;
      for (let x = box.x; x < box.x + box.w; x++) {
        if (px[(minY * w + x) * 4 + 3] > 20) {
          has = true;
          break;
        }
      }
      if (has) break;
      minY++;
    }
    while (maxY > minY) {
      let has = false;
      for (let x = box.x; x < box.x + box.w; x++) {
        if (px[(maxY * w + x) * 4 + 3] > 20) {
          has = true;
          break;
        }
      }
      if (has) break;
      maxY--;
    }

    const tightH = Math.max(1, maxY - minY + 1);
    const buf = new Uint8ClampedArray(FRAME_SIZE * FRAME_SIZE * 4);
    const scale = Math.min(1.15, (FRAME_SIZE - 4) / Math.max(box.w, tightH));
    const dw = Math.max(1, Math.round(box.w * scale));
    const dh = Math.max(1, Math.round(tightH * scale));
    const ox = Math.floor((FRAME_SIZE - dw) / 2);
    const oy = Math.floor((FRAME_SIZE - dh) / 2);

    for (let dy = 0; dy < dh; dy++) {
      const sy = Math.min(h - 1, minY + Math.floor(dy / scale));
      for (let dx = 0; dx < dw; dx++) {
        const sx = Math.min(w - 1, box.x + Math.floor(dx / scale));
        const si = (sy * w + sx) * 4;
        const di = ((oy + dy) * FRAME_SIZE + (ox + dx)) * 4;
        buf[di] = px[si];
        buf[di + 1] = px[si + 1];
        buf[di + 2] = px[si + 2];
        buf[di + 3] = px[si + 3];
      }
    }
    return buf;
  }

  private populateAndQueue(
    atlasKey: AtlasKey,
    states: string[],
    keyframes: Record<string, Uint8ClampedArray[][]>
  ) {
    const bank = this.getBank(atlasKey);
    for (const state of states) {
      for (let dir = 0; dir < DIRS; dir++) {
        for (let k = 0; k < 5; k++) {
          const raw = keyframes[state][dir][k];
          if (raw) {
            bank[state][dir][k * 3] = this.rgbaToCanvas(raw);
          }
        }
      }
    }

    for (const state of states) {
      const kind: 'WALK' | 'WORK' = state === 'WALK' ? 'WALK' : 'WORK';
      const q = kind === 'WALK' ? this.walkQueue : this.workQueue;
      for (let dir = 0; dir < DIRS; dir++) {
        for (let k = 0; k < 5; k++) {
          const a = keyframes[state][dir][k];
          const b = keyframes[state][dir][(k + 1) % 5];
          if (a && b) {
            q.push({ atlasKey, state, dir, kfIndex: k, bufA: a, bufB: b, kind });
          }
        }
      }
    }
    this.atlasReady[atlasKey] = true;
  }

  private loadWorkerSheet(src: string, faction: 'human' | 'orc') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const prep = this.prepareSheetImage(img, false);
      if (!prep) return;
      const { px, w, h } = prep;
      const rowBoxes = this.detectBandsAndCols(px, w, h, 38);

      const cleanRows: SpriteBox[][] = [];
      let deathRowIdx = -1;
      for (let i = 0; i < rowBoxes.length; i++) {
        const cols = rowBoxes[i];
        if (cols.length === 1 && cols[0].w > w * 0.45) continue;
        if (cols.length >= 1 && cols.length <= 3 && i > 6 && deathRowIdx === -1) {
          deathRowIdx = i;
        }
      }
      for (let i = 0; i < rowBoxes.length; i++) {
        const cols = rowBoxes[i];
        if (cols.length === 1 && cols[0].w > w * 0.45) continue;
        if (deathRowIdx !== -1 && (i === deathRowIdx || i === deathRowIdx - 1)) continue;
        if (cols.length >= 4) cleanRows.push(cols);
      }

      const result: Record<string, Uint8ClampedArray[][]> = {
        WALK: Array.from({ length: DIRS }, () => []),
        CHOP: Array.from({ length: DIRS }, () => []),
        CARRY_GOLD: Array.from({ length: DIRS }, () => []),
        CARRY_WOOD: Array.from({ length: DIRS }, () => []),
      };

      const assignGroup = (state: WorkerSpriteState, groupOffset: number) => {
        for (let k = 0; k < 5; k++) {
          const row = cleanRows[groupOffset + k];
          for (let dir = 0; dir < DIRS; dir++) {
            const box = row?.[dir] || row?.[row.length - 1];
            if (box) result[state][dir].push(this.extractBox(px, w, h, box));
          }
        }
      };

      if (cleanRows.length >= 20) {
        assignGroup('WALK', 0);
        assignGroup('CHOP', 5);
        assignGroup('CARRY_GOLD', 10);
        assignGroup('CARRY_WOOD', 15);
      } else {
        const groupCount = Math.max(1, Math.floor(cleanRows.length / 5));
        assignGroup('WALK', 0);
        assignGroup('CHOP', Math.min(Math.max(0, cleanRows.length - 5), groupCount > 1 ? 5 : 0));
        assignGroup('CARRY_GOLD', Math.min(Math.max(0, cleanRows.length - 5), groupCount > 2 ? 10 : 0));
        assignGroup('CARRY_WOOD', Math.min(Math.max(0, cleanRows.length - 5), groupCount > 3 ? 15 : 0));
      }

      this.populateAndQueue(faction, WORKER_STATES, result);
    };
    img.src = src;
  }

  /**
   * Parses 5-column Warcraft-style combat sprite sheets:
   * Rows 0..4: Walk (5 frames x 5 dirs)
   * Rows 5..8: Attack (4 frames x 5 dirs)
   * Rows 9..10: Death + Fallen sprite + "ripped by Maxim" watermark (excluded)
   */
  private loadCombatSheet(src: string, role: CombatSpriteRole, isJpeg: boolean) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const prep = this.prepareSheetImage(img, isJpeg);
      if (!prep) return;
      const { px, w, h } = prep;

      const rowBoxes = this.detectBandsAndCols(px, w, h, Math.max(42, Math.round(h / 11.2)));
      // Keep only rows that have 5 clean sprite columns (discard death rows / watermark banner row)
      const cleanRows = rowBoxes.filter(
        (cols) =>
          cols.length >= 5 &&
          cols.every((c) => c.w < w * 0.36) &&
          !(cols[cols.length - 1].y > h * 0.86 && cols.length <= 2)
      );

      // If death row #9 also had 5 sprites, the last clean row is death -> drop it if >= 10 clean rows
      const usableRows = cleanRows.length >= 10 ? cleanRows.slice(0, 9) : cleanRows;

      const result: Record<string, Uint8ClampedArray[][]> = {
        IDLE: Array.from({ length: DIRS }, () => []),
        WALK: Array.from({ length: DIRS }, () => []),
        ATTACK: Array.from({ length: DIRS }, () => []),
      };

      const walkCount = Math.min(5, usableRows.length);
      for (let k = 0; k < 5; k++) {
        const row = usableRows[Math.min(walkCount - 1, k)];
        for (let dir = 0; dir < DIRS; dir++) {
          const box = row?.[dir] || row?.[row.length - 1];
          if (box) result.WALK[dir].push(this.extractBox(px, w, h, box));
        }
      }

      // IDLE: 5 subtle breathing frames built from neutral walk stance & slight ready sway
      const idleSeq = [0, 0, 1, 0, Math.max(0, walkCount - 1)];
      for (let k = 0; k < 5; k++) {
        const row = usableRows[idleSeq[k] % Math.max(1, walkCount)];
        for (let dir = 0; dir < DIRS; dir++) {
          const box = row?.[dir] || row?.[row.length - 1];
          if (box) result.IDLE[dir].push(this.extractBox(px, w, h, box));
        }
      }

      // ATTACK: rows 5..8 (4 attack frames -> expand to 5 keyframes cleanly: 0,1,2,3,1)
      const attackRows = usableRows.length > 5 ? usableRows.slice(5) : usableRows;
      const atkIndices =
        attackRows.length >= 4
          ? [0, 1, 2, 3, 1]
          : [0, Math.min(1, attackRows.length - 1), Math.max(0, attackRows.length - 1), 0, 0];
      for (let k = 0; k < 5; k++) {
        const row = attackRows[atkIndices[k] % attackRows.length];
        for (let dir = 0; dir < DIRS; dir++) {
          const box = row?.[dir] || row?.[row.length - 1];
          if (box) result.ATTACK[dir].push(this.extractBox(px, w, h, box));
        }
      }

      this.populateAndQueue(role, COMBAT_STATES, result);

      // Derive compact Orc Grunt infantry bank from Orc Berserker sheet (iron/green Horde armor tint)
      if (role === 'orc_berserk') {
        const recolorGrunt = (buf: Uint8ClampedArray): Uint8ClampedArray => {
          const out = new Uint8ClampedArray(buf);
          for (let i = 0; i < out.length; i += 4) {
            if (out[i + 3] === 0) continue;
            const r = out[i];
            const g = out[i + 1];
            const b = out[i + 2];
            if (r > g + 35 && r > b + 35) {
              // Shift bright crimson mohawk/war-paint toward dark Horde iron/umber
              out[i] = Math.max(40, Math.round(r * 0.55));
              out[i + 1] = Math.round(g * 0.85 + 16);
              out[i + 2] = Math.round(b * 0.85 + 14);
            }
          }
          return out;
        };
        const gruntResult: Record<string, Uint8ClampedArray[][]> = {
          IDLE: result.IDLE.map((dirFrames) => dirFrames.map(recolorGrunt)),
          WALK: result.WALK.map((dirFrames) => dirFrames.map(recolorGrunt)),
          ATTACK: result.ATTACK.map((dirFrames) => dirFrames.map(recolorGrunt)),
        };
        this.populateAndQueue('orc_grunt', COMBAT_STATES, gruntResult);
      }
    };
    img.src = src;
  }

  /**
   * Parses the HoMM2 Swordsman Hero sprite sheet (IMG_5600_b7e768cc.jpeg):
   * - Row 0 (top): 7 idle stance frames (ignores top-right text label)
   * - Row 1: 11 walk stride frames
   * - Row 2: Hit/Death row (skipped)
   * - Rows 5-6 (lower full-scale slash): slash frames (ignores bottom-left credit block & tiny minimap rows)
   */
  private loadHeroStripSheet(src: string, role: CombatSpriteRole) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const prep = this.prepareSheetImage(img, true);
      if (!prep) return;
      const { px, w, h } = prep;

      // Clear top-right header text & bottom-left "Ripped by Cyrus Annihilator" block before band detection
      for (let y = 0; y < Math.round(h * 0.14); y++) {
        for (let x = Math.round(w * 0.6); x < w; x++) {
          px[(y * w + x) * 4 + 3] = 0;
        }
      }
      for (let y = Math.round(h * 0.78); y < h; y++) {
        for (let x = 0; x < Math.round(w * 0.34); x++) {
          px[(y * w + x) * 4 + 3] = 0;
        }
      }

      // Strip pale grey cast shadows baked under HoMM2 Swordsman sprites
      for (let i = 0; i < w * h; i++) {
        const o = i * 4;
        if (px[o + 3] === 0) continue;
        const r = px[o];
        const g = px[o + 1];
        const b = px[o + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        if (r >= 186 && g >= 186 && b >= 186 && maxC - minC <= 12) {
          px[o + 3] = 0;
        }
      }

      const rowBoxes = this.detectBandsAndCols(px, w, h, 48);
      // Filter to full-scale hero sprite rows (height >= 34px, >= 5 sprites)
      const fullRows = rowBoxes
        .map((cols) => cols.filter((b) => b.h >= 34 && b.w >= 20 && b.w <= w * 0.25))
        .filter((cols) => cols.length >= 5);

      const sample5 = (row: SpriteBox[]): Uint8ClampedArray[] => {
        const out: Uint8ClampedArray[] = [];
        for (let k = 0; k < 5; k++) {
          const idx = Math.min(row.length - 1, Math.round((k / 4) * (row.length - 1)));
          out.push(this.extractBox(px, w, h, row[idx]));
        }
        return out;
      };

      const idleRow = fullRows[0] || rowBoxes[0] || [];
      const walkRow = fullRows[1] || idleRow;
      // Explicitly pick a lower slash row (y > 45% height) so Hit/Death row 2 is never used for Attack
      const lowerSlashRows = fullRows.filter((cols) => cols[0] && cols[0].y > h * 0.45);
      const attackRow =
        lowerSlashRows.length >= 2
          ? lowerSlashRows[lowerSlashRows.length - 2]
          : lowerSlashRows[0] || walkRow;

      const idleFrames = idleRow.length > 0 ? sample5(idleRow) : [];
      const walkFrames = walkRow.length > 0 ? sample5(walkRow) : idleFrames;
      const atkFrames = attackRow.length > 0 ? sample5(attackRow) : walkFrames;

      if (idleFrames.length === 0) return;

      const result: Record<string, Uint8ClampedArray[][]> = {
        IDLE: Array.from({ length: DIRS }, () => [...idleFrames]),
        WALK: Array.from({ length: DIRS }, () => [...walkFrames]),
        ATTACK: Array.from({ length: DIRS }, () => [...atkFrames]),
      };

      this.populateAndQueue(role, COMBAT_STATES, result);

      // Create Cobalt Alliance Footman & Royal Shield Guard sprite banks from the Swordsman sheet
      const recolorAlliance = (
        buf: Uint8ClampedArray,
        goldTrim: boolean
      ): Uint8ClampedArray => {
        const out = new Uint8ClampedArray(buf);
        for (let i = 0; i < out.length; i += 4) {
          if (out[i + 3] === 0) continue;
          const r = out[i];
          const g = out[i + 1];
          const b = out[i + 2];
          // Recolor crimson shield face into royal cobalt blue (preserving shading)
          if (r > 95 && r > g + 35 && r > b + 35) {
            out[i] = Math.round(b * 0.8 + 20);
            out[i + 1] = Math.round(g * 0.9 + 55);
            out[i + 2] = Math.min(255, Math.round(r * 0.95 + 35));
          } else if (goldTrim && r > 135 && g > 105 && b < 90) {
            out[i] = Math.min(255, r + 24);
            out[i + 1] = Math.min(255, g + 18);
          }
        }
        return out;
      };

      this.populateAndQueue('human_footman', COMBAT_STATES, {
        IDLE: Array.from({ length: DIRS }, () => idleFrames.map((f) => recolorAlliance(f, false))),
        WALK: Array.from({ length: DIRS }, () => walkFrames.map((f) => recolorAlliance(f, false))),
        ATTACK: Array.from({ length: DIRS }, () => atkFrames.map((f) => recolorAlliance(f, false))),
      });
      this.populateAndQueue('human_shield', COMBAT_STATES, {
        IDLE: Array.from({ length: DIRS }, () => idleFrames.map((f) => recolorAlliance(f, true))),
        WALK: Array.from({ length: DIRS }, () => walkFrames.map((f) => recolorAlliance(f, true))),
        ATTACK: Array.from({ length: DIRS }, () => atkFrames.map((f) => recolorAlliance(f, true))),
      });
    };
    img.src = src;
  }

  /**
   * Extracts isolated Warcraft II sprites (Ballista, Gryphon Rider, and Dragon)
   * from the snow-tile composite grid of IMG_5674_b1a80a74.png.
   */
  private loadCompositeSnowSprites(src: string) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.width;
      const h = img.height;
      if (!w || !h) return;

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);

      const extractSnowCell = (
        x0Pct: number,
        x1Pct: number,
        y0Pct: number,
        y1Pct: number,
        yShift: number = 0,
        stripShoreline: boolean = false
      ): Uint8ClampedArray => {
        const rx0 = Math.floor(w * x0Pct);
        const rx1 = Math.ceil(w * x1Pct);
        const ry0 = Math.floor(h * y0Pct);
        const ry1 = Math.ceil(h * y1Pct);
        const cw = Math.max(1, rx1 - rx0);
        const ch = Math.max(1, ry1 - ry0);
        const data = ctx.getImageData(rx0, ry0, cw, ch).data;

        const isSnow = (idx: number) => {
          const o = idx * 4;
          const r = data[o];
          const g = data[o + 1];
          const b = data[o + 2];
          const minC = Math.min(r, g, b);
          const maxC = Math.max(r, g, b);
          const snow = r >= 132 && g >= 134 && b >= 142 && maxC - minC <= 26 && b >= r - 4;
          if (snow) return true;
          if (stripShoreline) {
            const water = b > 82 && b > r + 32 && g < 138;
            if (water) return true;
          }
          return false;
        };

        const visited = new Uint8Array(cw * ch);
        const q = new Int32Array(cw * ch);
        let head = 0;
        let tail = 0;
        for (let x = 0; x < cw; x++) {
          if (isSnow(x)) {
            visited[x] = 1;
            q[tail++] = x;
          }
          const b = (ch - 1) * cw + x;
          if (!visited[b] && isSnow(b)) {
            visited[b] = 1;
            q[tail++] = b;
          }
        }
        for (let y = 0; y < ch; y++) {
          const l = y * cw;
          if (!visited[l] && isSnow(l)) {
            visited[l] = 1;
            q[tail++] = l;
          }
          const r = y * cw + (cw - 1);
          if (!visited[r] && isSnow(r)) {
            visited[r] = 1;
            q[tail++] = r;
          }
        }
        while (head < tail) {
          const idx = q[head++];
          data[idx * 4 + 3] = 0;
          const x = idx % cw;
          const y = Math.floor(idx / cw);
          if (x > 0 && !visited[idx - 1] && isSnow(idx - 1)) {
            visited[idx - 1] = 1;
            q[tail++] = idx - 1;
          }
          if (x < cw - 1 && !visited[idx + 1] && isSnow(idx + 1)) {
            visited[idx + 1] = 1;
            q[tail++] = idx + 1;
          }
          if (y > 0 && !visited[idx - cw] && isSnow(idx - cw)) {
            visited[idx - cw] = 1;
            q[tail++] = idx - cw;
          }
          if (y < ch - 1 && !visited[idx + cw] && isSnow(idx + cw)) {
            visited[idx + cw] = 1;
            q[tail++] = idx + cw;
          }
        }

        let minX = cw;
        let maxX = -1;
        let minY = ch;
        let maxY = -1;
        for (let y = 0; y < ch; y++) {
          for (let x = 0; x < cw; x++) {
            if (data[(y * cw + x) * 4 + 3] > 20) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        const out = new Uint8ClampedArray(FRAME_SIZE * FRAME_SIZE * 4);
        if (maxX < minX || maxY < minY) return out;
        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        const scale = Math.min(1.15, (FRAME_SIZE - 4) / Math.max(bw, bh));
        const dw = Math.max(1, Math.round(bw * scale));
        const dh = Math.max(1, Math.round(bh * scale));
        const ox = Math.floor((FRAME_SIZE - dw) / 2);
        const oy = Math.max(0, Math.min(FRAME_SIZE - dh, Math.floor((FRAME_SIZE - dh) / 2) + yShift));

        for (let dy = 0; dy < dh; dy++) {
          const sy = Math.min(ch - 1, minY + Math.floor(dy / scale));
          for (let dx = 0; dx < dw; dx++) {
            const sx = Math.min(cw - 1, minX + Math.floor(dx / scale));
            const si = (sy * cw + sx) * 4;
            const di = ((oy + dy) * FRAME_SIZE + (ox + dx)) * 4;
            out[di] = data[si];
            out[di + 1] = data[si + 1];
            out[di + 2] = data[si + 2];
            out[di + 3] = data[si + 3];
          }
        }
        return out;
      };

      const buildCyclicBank = (dirBases: Uint8ClampedArray[], dirLifts: Uint8ClampedArray[]) => ({
        IDLE: Array.from({ length: DIRS }, (_, d) => [
          dirBases[d],
          dirBases[d],
          dirLifts[d],
          dirBases[d],
          dirBases[d],
        ]),
        WALK: Array.from({ length: DIRS }, (_, d) => [
          dirBases[d],
          dirLifts[d],
          dirBases[d],
          dirLifts[d],
          dirBases[d],
        ]),
        ATTACK: Array.from({ length: DIRS }, (_, d) => [
          dirBases[d],
          dirLifts[d],
          dirLifts[d],
          dirBases[d],
          dirBases[d],
        ]),
      });

      // 1. Human Ballista (N, E, SE, S)
      const balN = extractSnowCell(0.467, 0.533, 0.102, 0.220, 0);
      const balS = extractSnowCell(0.402, 0.467, 0.220, 0.338, 0);
      const balE = extractSnowCell(0.467, 0.533, 0.338, 0.453, 0);
      const balSE = extractSnowCell(0.402, 0.467, 0.453, 0.568, 0);
      const balNl = extractSnowCell(0.467, 0.533, 0.102, 0.220, -1);
      const balSl = extractSnowCell(0.402, 0.467, 0.220, 0.338, -1);
      const balEl = extractSnowCell(0.467, 0.533, 0.338, 0.453, -1);
      const balSEl = extractSnowCell(0.402, 0.467, 0.453, 0.568, -1);
      this.populateAndQueue(
        'human_catapult',
        COMBAT_STATES,
        buildCyclicBank([balN, balE, balE, balSE, balS], [balNl, balEl, balEl, balSEl, balSl])
      );

      // 2. Human Gryphon Rider (N, NE, E, SE, S)
      const gryN = extractSnowCell(0.529, 0.598, 0.440, 0.554, 0);
      const gryNl = extractSnowCell(0.529, 0.598, 0.440, 0.554, -2);
      const gryNE = extractSnowCell(0.599, 0.674, 0.046, 0.183, 0, true);
      const gryNEl = extractSnowCell(0.599, 0.674, 0.046, 0.183, -2, true);
      const gryE = extractSnowCell(0.529, 0.602, 0.176, 0.315, 0);
      const gryEl = extractSnowCell(0.529, 0.602, 0.176, 0.315, -2);
      const gryS = extractSnowCell(0.612, 0.676, 0.315, 0.431, 0, true);
      const grySl = extractSnowCell(0.612, 0.676, 0.315, 0.431, -2, true);
      this.populateAndQueue(
        'human_gryphon',
        COMBAT_STATES,
        buildCyclicBank([gryN, gryNE, gryE, gryE, gryS], [gryNl, gryNEl, gryEl, gryEl, grySl])
      );

      // 3. Wyrm Dragon Guardian Boss (N, NE, E, SE, S)
      const drgN = extractSnowCell(0.595, 0.678, 0.437, 0.554, 0, true);
      const drgNl = extractSnowCell(0.595, 0.678, 0.437, 0.554, -2, true);
      const drgNE = extractSnowCell(0.602, 0.678, 0.162, 0.313, 0, true);
      const drgNEl = extractSnowCell(0.602, 0.678, 0.162, 0.313, -2, true);
      const drgSE = extractSnowCell(0.526, 0.600, 0.043, 0.185, 0);
      const drgSEl = extractSnowCell(0.526, 0.600, 0.043, 0.185, -2);
      const drgS = extractSnowCell(0.523, 0.610, 0.317, 0.435, 0);
      const drgSl = extractSnowCell(0.523, 0.610, 0.317, 0.435, -2);
      this.populateAndQueue(
        'dragon_boss',
        COMBAT_STATES,
        buildCyclicBank([drgN, drgNE, drgSE, drgSE, drgS], [drgNl, drgNEl, drgSEl, drgSEl, drgSl])
      );
    };
    img.src = src;
  }

  /** Daemon 2: Step Walk animation liquification (2 intermediate frames per keyframe pair) */
  stepWalkLiquifier(batchSize: number = 4) {
    this.dispatchJobs(this.walkQueue, batchSize);
  }

  /** Daemon 3: Step Chop, Carry & Attack animation liquification */
  stepWorkLiquifier(batchSize: number = 4) {
    this.dispatchJobs(this.workQueue, batchSize);
  }

  /** Daemon 4: Promote completed liquified buffers into offscreen HTMLCanvasElement caches */
  stepCachePromoter(batchSize: number = 8) {
    let count = 0;
    while (this.promoteQueue.length > 0 && count < batchSize) {
      const item = this.promoteQueue.shift()!;
      const bank = this.getBank(item.atlasKey);
      const base = item.kfIndex * 3;
      if (bank[item.state]?.[item.dir]) {
        bank[item.state][item.dir][base + 1] = this.rgbaToCanvas(item.buf1);
        bank[item.state][item.dir][base + 2] = this.rgbaToCanvas(item.buf2);
      }
      count++;
    }
  }

  private dispatchJobs(queue: PendingJob[], batchSize: number) {
    let sent = 0;
    while (queue.length > 0 && sent < batchSize) {
      if (this.worker && this.inFlight >= 6) break;
      const job = queue.shift()!;
      sent++;
      if (this.worker) {
        const jobId = this.jobIdCounter++;
        this.jobMeta.set(jobId, job);
        this.inFlight++;
        const copyA = new Uint8ClampedArray(job.bufA);
        const copyB = new Uint8ClampedArray(job.bufB);
        this.worker.postMessage(
          { jobId, bufA: copyA.buffer, bufB: copyB.buffer, size: FRAME_SIZE },
          [copyA.buffer, copyB.buffer]
        );
      } else {
        const buf1 = inlineMorphFrame(job.bufA, job.bufB, FRAME_SIZE, 1 / 3);
        const buf2 = inlineMorphFrame(job.bufA, job.bufB, FRAME_SIZE, 2 / 3);
        this.promoteQueue.push({
          atlasKey: job.atlasKey,
          state: job.state,
          dir: job.dir,
          kfIndex: job.kfIndex,
          buf1,
          buf2,
        });
      }
    }
  }

  private resolveDirection(
    dx: number,
    dy: number,
    facingFallback: number
  ): { col: number; flipX: boolean } {
    let col = 3;
    let flipX = facingFallback < 0;
    if (Math.hypot(dx, dy) > 0.01) {
      flipX = dx < -0.02 ? true : dx > 0.02 ? false : facingFallback < 0;
      const ax = Math.abs(dx);
      const angle = Math.atan2(dy, ax);
      if (angle < -1.1) col = 0; // N
      else if (angle < -0.35) col = 1; // NE
      else if (angle < 0.35) col = 2; // E
      else if (angle < 1.1) col = 3; // SE
      else col = 4; // S
    } else {
      col = 4;
    }
    return { col, flipX };
  }

  getWorkerSprite(
    isOrc: boolean,
    state: WorkerSpriteState,
    dx: number,
    dy: number,
    facingFallback: number,
    animFrame: number
  ): { canvas: HTMLCanvasElement; flipX: boolean } | null {
    const key: AtlasKey = isOrc ? 'orc' : 'human';
    if (!this.atlasReady[key]) return null;
    const bank = this.getBank(key);
    const { col, flipX } = this.resolveDirection(dx, dy, facingFallback);
    const cycle = bank[state]?.[col];
    if (!cycle) return null;

    const frameIdx = Math.floor((animFrame / 4) * 15) % 15;
    const chosen = cycle[frameIdx] || cycle[Math.floor(frameIdx / 3) * 3] || cycle[0];
    if (!chosen) return null;

    return { canvas: chosen, flipX };
  }

  getCombatSprite(
    role: CombatSpriteRole,
    state: CombatSpriteState,
    dx: number,
    dy: number,
    facingFallback: number,
    animFrame: number
  ): { canvas: HTMLCanvasElement; flipX: boolean } | null {
    if (!this.atlasReady[role]) return null;
    const bank = this.combatBanks[role];
    const { col, flipX } = this.resolveDirection(dx, dy, facingFallback);
    const cycle = bank[state]?.[col];
    if (!cycle) return null;

    const frameIdx = Math.floor((animFrame / 4) * 15) % 15;
    const chosen = cycle[frameIdx] || cycle[Math.floor(frameIdx / 3) * 3] || cycle[0];
    if (!chosen) return null;

    return { canvas: chosen, flipX };
  }

  isAtlasReady(isOrc: boolean): boolean {
    return isOrc ? this.atlasReady.orc : this.atlasReady.human;
  }

  isFullyLiquified(): boolean {
    return (
      this.atlasReady.human &&
      this.atlasReady.orc &&
      this.atlasReady.human_knight &&
      this.atlasReady.human_footman &&
      this.atlasReady.human_shield &&
      this.atlasReady.orc_berserk &&
      this.atlasReady.orc_grunt &&
      this.atlasReady.human_hero &&
      this.atlasReady.orc_leader &&
      this.atlasReady.orc_ogre &&
      this.atlasReady.orc_death_knight &&
      this.atlasReady.human_catapult &&
      this.atlasReady.human_gryphon &&
      this.atlasReady.dragon_boss &&
      this.walkQueue.length === 0 &&
      this.workQueue.length === 0 &&
      this.promoteQueue.length === 0 &&
      this.inFlight === 0
    );
  }
}

export const spriteLiquifier = new SpriteLiquifier();
