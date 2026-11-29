import { StructureType } from '../types';

export interface BuildingRegion {
  rx0: number;
  ry0: number;
  rx1: number;
  ry1: number;
}

const HUMAN_SHEET_URL = '/assets/aistudio/IMG_5611_9e710f71.jpeg';
const ORC_SHEET_URL = '/assets/aistudio/IMG_5610_4d30d668.jpeg';
const HUMAN_WALL_SHEET_URL = '/assets/aistudio/IMG_5599_84c49100.jpeg';
const ORC_WALL_SHEET_URL = '/assets/aistudio/IMG_5598_e45babc2.jpeg';

export type WallTileVariant = 'STRAIGHT' | 'CORNER' | 'GATE' | 'TOWER';

const SPRITE_TARGET_SIZE = 72;

// Exact region mapping for Human Buildings (IMG_5611_9e710f71.jpeg, 633x657)
const HUMAN_MATRIX: Record<string, BuildingRegion> = {
  // Town Hall (T1) -> Keep (T2) -> Castle (T3+)
  [`${StructureType.CASTLE}_1_0`]: { rx0: 0.0, ry0: 0.21, rx1: 0.21, ry1: 0.39 },
  [`${StructureType.CASTLE}_2_0`]: { rx0: 0.0, ry0: 0.0, rx1: 0.21, ry1: 0.21 },
  [`${StructureType.CASTLE}_3_0`]: { rx0: 0.21, ry0: 0.0, rx1: 0.42, ry1: 0.21 },
  // Barracks (Active & Construction)
  [`${StructureType.BARRACKS}_1_0`]: { rx0: 0.42, ry0: 0.0, rx1: 0.60, ry1: 0.19 },
  [`${StructureType.BARRACKS}_1_1`]: { rx0: 0.42, ry0: 0.19, rx1: 0.60, ry1: 0.37 },
  // Storage Depot / Farm Granary (Active & Construction)
  [`${StructureType.STORAGE_DEPOT}_1_0`]: { rx0: 0.60, ry0: 0.0, rx1: 0.71, ry1: 0.095 },
  [`${StructureType.STORAGE_DEPOT}_1_1`]: { rx0: 0.60, ry0: 0.095, rx1: 0.71, ry1: 0.19 },
  // Watchtower: T1 Scout Tower, T2+ Guard Tower, Construction
  [`${StructureType.TOWER}_1_0`]: { rx0: 0.71, ry0: 0.0, rx1: 0.84, ry1: 0.105 },
  [`${StructureType.TOWER}_1_1`]: { rx0: 0.71, ry0: 0.105, rx1: 0.84, ry1: 0.195 },
  [`${StructureType.TOWER}_2_0`]: { rx0: 0.65, ry0: 0.195, rx1: 0.75, ry1: 0.30 },
  [`${StructureType.TOWER}_3_0`]: { rx0: 0.75, ry0: 0.195, rx1: 0.85, ry1: 0.30 },
  // Lumber Mill (Active & Construction)
  [`${StructureType.LUMBER_MILL}_1_0`]: { rx0: 0.16, ry0: 0.39, rx1: 0.32, ry1: 0.56 },
  [`${StructureType.LUMBER_MILL}_1_1`]: { rx0: 0.16, ry0: 0.56, rx1: 0.32, ry1: 0.72 },
  // Stables (Active & Construction)
  [`${StructureType.STABLES}_1_0`]: { rx0: 0.32, ry0: 0.38, rx1: 0.48, ry1: 0.56 },
  [`${StructureType.STABLES}_1_1`]: { rx0: 0.32, ry0: 0.56, rx1: 0.48, ry1: 0.72 },
  // Blacksmith / Foundry (Active & Construction)
  [`${StructureType.BLACKSMITH}_1_0`]: { rx0: 0.16, ry0: 0.72, rx1: 0.32, ry1: 0.86 },
  [`${StructureType.BLACKSMITH}_1_1`]: { rx0: 0.16, ry0: 0.86, rx1: 0.32, ry1: 1.0 },
  // Mining Guild / Refinery Workshop (Active & Construction)
  [`${StructureType.WORKSHOP}_1_0`]: { rx0: 0.32, ry0: 0.72, rx1: 0.49, ry1: 0.86 },
  [`${StructureType.WORKSHOP}_1_1`]: { rx0: 0.32, ry0: 0.86, rx1: 0.49, ry1: 1.0 },
  // Fortified Stone Wall / Bastion (Active & Construction)
  [`${StructureType.STONE_WALL}_1_0`]: { rx0: 0.49, ry0: 0.72, rx1: 0.65, ry1: 0.87 },
  [`${StructureType.STONE_WALL}_1_1`]: { rx0: 0.49, ry0: 0.87, rx1: 0.65, ry1: 1.0 },
};

// Exact region mapping for Orc Buildings (IMG_5610_4d30d668.jpeg, 635x684)
const ORC_MATRIX: Record<string, BuildingRegion> = {
  // Great Hall (T1) -> Stronghold (T2) -> Fortress (T3+)
  [`${StructureType.ENEMY_KEEP}_1_0`]: { rx0: 0.21, ry0: 0.0, rx1: 0.41, ry1: 0.205 },
  [`${StructureType.ENEMY_KEEP}_2_0`]: { rx0: 0.41, ry0: 0.0, rx1: 0.62, ry1: 0.205 },
  [`${StructureType.ENEMY_KEEP}_3_0`]: { rx0: 0.62, ry0: 0.0, rx1: 0.86, ry1: 0.22 },
  // Orc Barracks (Active & Construction)
  [`${StructureType.ENEMY_BARRACKS}_1_1`]: { rx0: 0.01, ry0: 0.36, rx1: 0.19, ry1: 0.53 },
  [`${StructureType.ENEMY_BARRACKS}_1_0`]: { rx0: 0.19, ry0: 0.36, rx1: 0.38, ry1: 0.53 },
  // Orc Outpost (Tusk Hall)
  [`${StructureType.ENEMY_OUTPOST}_1_0`]: { rx0: 0.21, ry0: 0.80, rx1: 0.43, ry1: 0.99 },
  [`${StructureType.ENEMY_OUTPOST}_1_1`]: { rx0: 0.01, ry0: 0.80, rx1: 0.21, ry1: 0.99 },
  // Orc War Forge / Smelter
  [`${StructureType.ENEMY_FORGE}_1_1`]: { rx0: 0.65, ry0: 0.52, rx1: 0.81, ry1: 0.67 },
  [`${StructureType.ENEMY_FORGE}_1_0`]: { rx0: 0.81, ry0: 0.52, rx1: 0.99, ry1: 0.67 },
  // Orc Pig Farm / Burrow
  [`${StructureType.ENEMY_FARM}_1_1`]: { rx0: 0.45, ry0: 0.86, rx1: 0.58, ry1: 0.99 },
  [`${StructureType.ENEMY_FARM}_1_0`]: { rx0: 0.58, ry0: 0.86, rx1: 0.70, ry1: 0.99 },
  // Orc Watchtower
  [`${StructureType.ENEMY_TOWER}_1_1`]: { rx0: 0.69, ry0: 0.77, rx1: 0.82, ry1: 0.885 },
  [`${StructureType.ENEMY_TOWER}_1_0`]: { rx0: 0.70, ry0: 0.885, rx1: 0.805, ry1: 1.0 },
};

class BuildingAtlas {
  private sprites = new Map<string, HTMLCanvasElement>();
  private wallTiles = new Map<string, HTMLCanvasElement>();
  private initialized = false;
  private readyHuman = false;
  private readyOrc = false;

  init() {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;
    this.loadSheet(HUMAN_SHEET_URL, HUMAN_MATRIX, { rx0: 0.83, ry0: 0.93, rx1: 1.0, ry1: 1.0 }, () => {
      this.readyHuman = true;
    });
    this.loadSheet(ORC_SHEET_URL, ORC_MATRIX, { rx0: 0.45, ry0: 0.79, rx1: 0.67, ry1: 0.86 }, () => {
      this.readyOrc = true;
    });
    this.loadWallTileset(HUMAN_WALL_SHEET_URL, false);
    this.loadWallTileset(ORC_WALL_SHEET_URL, true);
  }

  private loadSheet(
    url: string,
    matrix: Record<string, BuildingRegion>,
    watermarkBox: BuildingRegion,
    onDone: () => void
  ) {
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

      const imgData = ctx.getImageData(0, 0, w, h);
      const px = imgData.data;

      // Clear watermark region before flood-fill extraction
      const wx0 = Math.floor(watermarkBox.rx0 * w);
      const wy0 = Math.floor(watermarkBox.ry0 * h);
      const wx1 = Math.ceil(watermarkBox.rx1 * w);
      const wy1 = Math.ceil(watermarkBox.ry1 * h);
      for (let y = wy0; y < wy1; y++) {
        for (let x = wx0; x < wx1; x++) {
          px[(y * w + x) * 4 + 3] = 0;
        }
      }

      // JPEG-safe border flood-fill to strip exterior white background cleanly
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      const isBg = (idx: number) => {
        const o = idx * 4;
        if (px[o + 3] === 0) return true;
        const r = px[o];
        const g = px[o + 1];
        const b = px[o + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        return r >= 216 && g >= 216 && b >= 216 && maxC - minC <= 28;
      };

      for (let x = 0; x < w; x++) {
        if (isBg(x)) {
          visited[x] = 1;
          queue[tail++] = x;
        }
        const bot = (h - 1) * w + x;
        if (!visited[bot] && isBg(bot)) {
          visited[bot] = 1;
          queue[tail++] = bot;
        }
      }
      for (let y = 0; y < h; y++) {
        const left = y * w;
        if (!visited[left] && isBg(left)) {
          visited[left] = 1;
          queue[tail++] = left;
        }
        const right = y * w + (w - 1);
        if (!visited[right] && isBg(right)) {
          visited[right] = 1;
          queue[tail++] = right;
        }
      }

      while (head < tail) {
        const idx = queue[head++];
        px[idx * 4 + 3] = 0;
        const x = idx % w;
        const y = Math.floor(idx / w);
        if (x > 0 && !visited[idx - 1] && isBg(idx - 1)) {
          visited[idx - 1] = 1;
          queue[tail++] = idx - 1;
        }
        if (x < w - 1 && !visited[idx + 1] && isBg(idx + 1)) {
          visited[idx + 1] = 1;
          queue[tail++] = idx + 1;
        }
        if (y > 0 && !visited[idx - w] && isBg(idx - w)) {
          visited[idx - w] = 1;
          queue[tail++] = idx - w;
        }
        if (y < h - 1 && !visited[idx + w] && isBg(idx + w)) {
          visited[idx + w] = 1;
          queue[tail++] = idx + w;
        }
      }

      // 1px JPEG halo feathering on exterior edges only
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const idx = y * w + x;
          const o = idx * 4;
          if (px[o + 3] === 0) continue;
          const r = px[o];
          const g = px[o + 1];
          const b = px[o + 2];
          if (r >= 196 && g >= 196 && b >= 196 && Math.max(r, g, b) - Math.min(r, g, b) <= 24) {
            if (visited[idx - 1] || visited[idx + 1] || visited[idx - w] || visited[idx + w]) {
              px[o + 3] = 0;
            }
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);

      for (const [key, reg] of Object.entries(matrix)) {
        const x0 = Math.max(0, Math.floor(reg.rx0 * w));
        const y0 = Math.max(0, Math.floor(reg.ry0 * h));
        const x1 = Math.min(w, Math.ceil(reg.rx1 * w));
        const y1 = Math.min(h, Math.ceil(reg.ry1 * h));

        let minX = x1;
        let minY = y1;
        let maxX = x0;
        let maxY = y0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            if (px[(y * w + x) * 4 + 3] > 28) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX <= minX || maxY <= minY) continue;
        const sw = maxX - minX + 1;
        const sh = maxY - minY + 1;

        const out = document.createElement('canvas');
        out.width = SPRITE_TARGET_SIZE;
        out.height = SPRITE_TARGET_SIZE;
        const octx = out.getContext('2d');
        if (!octx) continue;

        const scale = Math.min(1.0, (SPRITE_TARGET_SIZE - 4) / Math.max(sw, sh));
        const dw = Math.max(1, Math.round(sw * scale));
        const dh = Math.max(1, Math.round(sh * scale));
        const dx = Math.floor((SPRITE_TARGET_SIZE - dw) / 2);
        const dy = Math.floor((SPRITE_TARGET_SIZE - dh) / 2);

        octx.imageSmoothingEnabled = false;
        octx.drawImage(canvas, minX, minY, sw, sh, dx, dy, dw, dh);
        this.sprites.set(key, out);
      }

      onDone();
    };
    img.src = url;
  }

  private loadWallTileset(url: string, isOrc: boolean) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.width;
      const h = img.height;
      if (!w || !h) return;

      const src = document.createElement('canvas');
      src.width = w;
      src.height = h;
      const ctx = src.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);

      // Both IMG_5599 (236x248) and IMG_5598 (626x659) are 16 columns x 17 rows
      // Row 0 cols 13, 14, 15 hold Tower/Cap, Open Gate, Closed Gate
      // Row 1 cols 0..3 hold Corner / Horizontal / Vertical linked stone walls
      const cellW = w / 16;
      const cellH = h / 17;
      const variants: { variant: WallTileVariant; col: number; row: number }[] = [
        { variant: 'STRAIGHT', col: 1, row: 1 },
        { variant: 'CORNER', col: 0, row: 1 },
        { variant: 'GATE', col: 14, row: 0 },
        { variant: 'TOWER', col: 13, row: 0 },
      ];

      for (const item of variants) {
        const sx = Math.round(item.col * cellW + 1);
        const sy = Math.round(item.row * cellH + 1);
        const sw = Math.max(4, Math.round(cellW - 2));
        const sh = Math.max(4, Math.round(cellH - 2));

        const out = document.createElement('canvas');
        out.width = 24;
        out.height = 24;
        const octx = out.getContext('2d');
        if (!octx) continue;
        octx.imageSmoothingEnabled = false;
        octx.drawImage(src, sx, sy, sw, sh, 0, 0, 24, 24);
        this.wallTiles.set(`${isOrc ? 'orc' : 'human'}_${item.variant}`, out);
      }
    };
    img.src = url;
  }

  getWallTile(isOrc: boolean, variant: WallTileVariant): HTMLCanvasElement | null {
    return this.wallTiles.get(`${isOrc ? 'orc' : 'human'}_${variant}`) || null;
  }

  getBuildingSprite(
    type: StructureType,
    tier: number = 1,
    underConstruction: boolean = false
  ): HTMLCanvasElement | null {
    const isOrc =
      type === StructureType.ENEMY_KEEP ||
      type === StructureType.ENEMY_BARRACKS ||
      type === StructureType.ENEMY_OUTPOST ||
      type === StructureType.ENEMY_FARM ||
      type === StructureType.ENEMY_TOWER ||
      type === StructureType.ENEMY_FORGE;
    if (isOrc && !this.readyOrc) return null;
    if (!isOrc && !this.readyHuman) return null;

    const clampedTier =
      type === StructureType.CASTLE || type === StructureType.ENEMY_KEEP || type === StructureType.TOWER
        ? Math.min(3, Math.max(1, tier))
        : 1;
    const buildFlag = underConstruction ? 1 : 0;

    return (
      this.sprites.get(`${type}_${clampedTier}_${buildFlag}`) ||
      this.sprites.get(`${type}_1_${buildFlag}`) ||
      this.sprites.get(`${type}_1_0`) ||
      null
    );
  }
}

export const buildingAtlas = new BuildingAtlas();
