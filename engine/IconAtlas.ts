import { StructureType, UnitClass } from '../types';

export type AtlasIconId =
  | 'KEEP'
  | 'BARRACKS'
  | 'DEPOT'
  | 'TOWER'
  | 'LUMBER_MILL'
  | 'BLACKSMITH'
  | 'STABLES'
  | 'WORKSHOP'
  | 'STONE_WALL'
  | 'REPAIR'
  | 'WAR_FORGE'
  | 'SHIELD'
  | 'ATTACK'
  | 'DEFEND'
  | 'RALLY'
  | 'WORKER'
  | 'FOOTMAN'
  | 'ARCHER'
  | 'KNIGHT'
  | 'CATAPULT'
  | 'WINDOW_SLIT'
  | 'GATE_LOCK'
  | 'BEACON'
  | 'MILITIA_WATCH'
  | 'WEATHER_RAIN'
  | 'WEATHER_STORM'
  | 'GRYPHON'
  | 'DRAGON'
  | 'TRANSMUTE'
  | 'OVERCHARGE'
  | 'HERO_PORTRAIT'
  | 'STANCE_EXPLORE'
  | 'STANCE_ESCORT'
  | 'STANCE_GUARD'
  | 'PICKUP_CHEST'
  | 'PICKUP_SHRINE'
  | 'PICKUP_RELIC'
  | 'PICKUP_SCROLL'
  | 'RELIC_MAGNET'
  | 'RELIC_CODEX'
  | 'RELIC_SIEGE'
  | 'RELIC_LENS'
  | 'SCROLL_RALLY'
  | 'SCROLL_FROST'
  | 'SCROLL_SURGE';

const ICON_SHEET_URL = '/assets/aistudio/IMG_5594_33507eb5.jpeg';

// Exact (col, row) coordinates in IMG_5594_33507eb5.jpeg (10 columns x 19 rows)
const ICON_GRID_MAP: Record<AtlasIconId, { col: number; row: number }> = {
  // Units (row 0 & row 3)
  WORKER: { col: 0, row: 0 },
  FOOTMAN: { col: 2, row: 0 },
  ARCHER: { col: 4, row: 0 },
  KNIGHT: { col: 6, row: 0 },
  CATAPULT: { col: 5, row: 14 },
  HERO_PORTRAIT: { col: 4, row: 3 },

  // Buildings (rows 4–9)
  KEEP: { col: 0, row: 4 },
  BARRACKS: { col: 2, row: 4 },
  DEPOT: { col: 4, row: 4 },
  LUMBER_MILL: { col: 6, row: 4 },
  BLACKSMITH: { col: 8, row: 4 },
  WORKSHOP: { col: 0, row: 5 },
  STABLES: { col: 4, row: 5 },
  TOWER: { col: 6, row: 5 },
  STONE_WALL: { col: 2, row: 9 },

  // Commands & Castle Ops (rows 6–18)
  REPAIR: { col: 7, row: 8 },
  WAR_FORGE: { col: 8, row: 13 },
  SHIELD: { col: 5, row: 17 },
  ATTACK: { col: 0, row: 13 },
  DEFEND: { col: 4, row: 17 },
  RALLY: { col: 6, row: 9 },
  WINDOW_SLIT: { col: 6, row: 7 },
  GATE_LOCK: { col: 3, row: 9 },
  BEACON: { col: 7, row: 11 },
  MILITIA_WATCH: { col: 6, row: 6 },
  WEATHER_RAIN: { col: 5, row: 11 },
  WEATHER_STORM: { col: 4, row: 11 },
  GRYPHON: { col: 0, row: 3 },
  DRAGON: { col: 1, row: 3 },
  TRANSMUTE: { col: 6, row: 17 },
  OVERCHARGE: { col: 9, row: 11 },

  // Hero Stances, Pickups, Relics & Tactical Scrolls
  STANCE_EXPLORE: { col: 0, row: 18 },
  STANCE_ESCORT: { col: 6, row: 9 },
  STANCE_GUARD: { col: 2, row: 18 },
  PICKUP_CHEST: { col: 2, row: 15 },
  PICKUP_SHRINE: { col: 7, row: 11 },
  PICKUP_RELIC: { col: 6, row: 17 },
  PICKUP_SCROLL: { col: 8, row: 10 },
  RELIC_MAGNET: { col: 6, row: 17 },
  RELIC_CODEX: { col: 7, row: 17 },
  RELIC_SIEGE: { col: 9, row: 12 },
  RELIC_LENS: { col: 3, row: 14 },
  SCROLL_RALLY: { col: 7, row: 11 },
  SCROLL_FROST: { col: 5, row: 11 },
  SCROLL_SURGE: { col: 0, row: 12 },
};

const STRUCTURE_TO_ICON: Partial<Record<StructureType, AtlasIconId>> = {
  [StructureType.CASTLE]: 'KEEP',
  [StructureType.BARRACKS]: 'BARRACKS',
  [StructureType.STORAGE_DEPOT]: 'DEPOT',
  [StructureType.TOWER]: 'TOWER',
  [StructureType.LUMBER_MILL]: 'LUMBER_MILL',
  [StructureType.BLACKSMITH]: 'BLACKSMITH',
  [StructureType.STABLES]: 'STABLES',
  [StructureType.WORKSHOP]: 'WORKSHOP',
  [StructureType.STONE_WALL]: 'STONE_WALL',
};

const UNIT_TO_ICON: Partial<Record<UnitClass, AtlasIconId>> = {
  [UnitClass.WORKER]: 'WORKER',
  [UnitClass.FOOTMAN]: 'FOOTMAN',
  [UnitClass.ARCHER]: 'ARCHER',
  [UnitClass.KNIGHT]: 'KNIGHT',
  [UnitClass.CATAPULT]: 'CATAPULT',
  [UnitClass.SHIELD]: 'SHIELD',
  [UnitClass.GRYPHON_RIDER]: 'GRYPHON',
};

interface CellBox {
  x0: number;
  x1: number;
}

function findGridSpans(
  lumaProfile: Float32Array,
  totalLen: number,
  expectedCount: number
): CellBox[] {
  // Identify thin white grid separator bands
  const isSep = new Uint8Array(totalLen);
  for (let i = 0; i < totalLen; i++) {
    if (lumaProfile[i] >= 220) isSep[i] = 1;
  }

  const spans: CellBox[] = [];
  let inSpan = false;
  let start = 0;
  for (let i = 0; i < totalLen; i++) {
    if (!isSep[i] && !inSpan) {
      inSpan = true;
      start = i;
    } else if (isSep[i] && inSpan) {
      inSpan = false;
      if (i - start >= 12) {
        spans.push({ x0: start, x1: i });
      }
    }
  }
  if (inSpan && totalLen - start >= 12) {
    spans.push({ x0: start, x1: totalLen });
  }

  if (spans.length === expectedCount) return spans;

  // Deterministic fallback if JPEG compression softened separators
  const fallback: CellBox[] = [];
  const step = totalLen / expectedCount;
  for (let k = 0; k < expectedCount; k++) {
    fallback.push({
      x0: Math.round(k * step + 2),
      x1: Math.round((k + 1) * step - 2),
    });
  }
  return fallback;
}

class IconAtlas {
  private icons = new Map<AtlasIconId, string>();
  private initialized = false;
  private ready = false;
  private listeners = new Set<() => void>();

  init() {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.width;
      const h = img.height;
      if (!w || !h) return;

      const src = document.createElement('canvas');
      src.width = w;
      src.height = h;
      const sctx = src.getContext('2d');
      if (!sctx) return;
      sctx.drawImage(img, 0, 0);

      const data = sctx.getImageData(0, 0, w, h).data;
      const colLuma = new Float32Array(w);
      const rowLuma = new Float32Array(h);

      // Compute average column/row brightness ignoring watermark bottom row
      const sampleH = Math.floor(h * 0.92);
      for (let y = 0; y < sampleH; y++) {
        for (let x = 0; x < w; x++) {
          const o = (y * w + x) * 4;
          const lum = (data[o] + data[o + 1] + data[o + 2]) / 3;
          colLuma[x] += lum;
        }
      }
      for (let x = 0; x < w; x++) colLuma[x] /= sampleH;

      const sampleW = Math.floor(w * 0.78);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < sampleW; x++) {
          const o = (y * w + x) * 4;
          const lum = (data[o] + data[o + 1] + data[o + 2]) / 3;
          rowLuma[y] += lum;
        }
        rowLuma[y] /= sampleW;
      }

      const colSpans = findGridSpans(colLuma, w, 10);
      const rowSpans = findGridSpans(rowLuma, h, 19);

      const outCanvas = document.createElement('canvas');
      outCanvas.width = 28;
      outCanvas.height = 28;
      const octx = outCanvas.getContext('2d');
      if (!octx) return;

      (Object.keys(ICON_GRID_MAP) as AtlasIconId[]).forEach((iconId) => {
        const { col, row } = ICON_GRID_MAP[iconId];
        // Guard against bottom-right watermark ("ripped by Maxim")
        if (col >= 8 && row >= 18) return;
        const cBox = colSpans[col];
        const rBox = rowSpans[row];
        if (!cBox || !rBox) return;

        const sw = Math.max(4, cBox.x1 - cBox.x0 - 2);
        const sh = Math.max(4, rBox.x1 - rBox.x0 - 2);

        octx.clearRect(0, 0, 28, 28);
        octx.imageSmoothingEnabled = true;
        octx.imageSmoothingQuality = 'medium';
        octx.drawImage(src, cBox.x0 + 1, rBox.x0 + 1, sw, sh, 0, 0, 28, 28);
        this.icons.set(iconId, outCanvas.toDataURL('image/png'));
      });

      this.ready = true;
      this.listeners.forEach((cb) => cb());
    };
    img.src = ICON_SHEET_URL;
  }

  isReady(): boolean {
    return this.ready;
  }

  onReady(cb: () => void): () => void {
    if (this.ready) {
      cb();
      return () => {};
    }
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  getIcon(id: AtlasIconId): string | null {
    return this.icons.get(id) || null;
  }

  getStructureIcon(type: StructureType): string | null {
    const id = STRUCTURE_TO_ICON[type];
    return id ? this.getIcon(id) : null;
  }

  getUnitIcon(unitClass: UnitClass): string | null {
    const id = UNIT_TO_ICON[unitClass];
    return id ? this.getIcon(id) : null;
  }
}

export const iconAtlas = new IconAtlas();
