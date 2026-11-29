import React, { useRef, useEffect, useCallback } from 'react';
import { GameEngine } from '../engine/Engine';
import {
  Camera,
  Coordinates,
  TerrainType,
  ResourceType,
  StructureType,
  UnitAction,
  UnitClass,
  UnitType,
  GamePhase,
  Tile,
  CommandMode,
  CastleWindowSlot,
  TrapType,
  MapPickup,
} from '../types';
import {
  GRID_SIZE,
  TILE_WIDTH,
  VERT_DIST,
  ELEVATION_SCALE,
  COLORS,
  PLAYER_ID,
  AI_ID,
  HEX_SIZE,
  TRAP_DEFINITIONS,
  LINEAGE_TRAIT_INFO,
  THREAT_FLANK_INFO,
  HERO_CONFIG,
  HERO_STANCE_META,
  SHRINE_DEFINITIONS,
  RELIC_DEFINITIONS,
  SCROLL_DEFINITIONS,
  CHEST_RATING_TIERS,
  LEGION_FORMATION_META,
  CITY_CHARTER_META,
  HERO_CATALOG,
  hexToScreen,
  screenToHex,
} from '../constants';
import { findPath, getHexNeighbors } from '../engine/Pathfinding';
import {
  spriteLiquifier,
  WorkerSpriteState,
  CombatSpriteRole,
  CombatSpriteState,
} from '../engine/SpriteLiquifier';
import { buildingAtlas } from '../engine/BuildingAtlas';
import { iconAtlas } from '../engine/IconAtlas';

interface GameCanvasProps {
  engine: GameEngine;
  selectedUnitId: string | null;
  legionMode: boolean;
  commandMode: CommandMode;
  onClearCommandMode: () => void;
  onSelectUnit: (unitId: string | null, openDrawer?: boolean) => void;
  onSelectTile: (tile: Tile | null) => void;
  onSelectStructure: (tile: Tile | null) => void;
  onStatsUpdate: (stats: GameEngine['stats']) => void;
  buildMode: StructureType;
  onBuildComplete: () => void;
  trapMode: TrapType;
  onTrapComplete: () => void;
  showGrid: boolean;
  camera: Camera;
  setCamera: React.Dispatch<React.SetStateAction<Camera>>;
}

const GameCanvas: React.FC<GameCanvasProps> = ({
  engine,
  selectedUnitId,
  legionMode,
  commandMode,
  onClearCommandMode,
  onSelectUnit,
  onSelectTile,
  onSelectStructure,
  onStatsUpdate,
  buildMode,
  onBuildComplete,
  trapMode,
  onTrapComplete,
  showGrid,
  camera,
  setCamera,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number | undefined>(undefined);
  const hoverHexRef = useRef<Coordinates | null>(null);
  const hoverPathCacheRef = useRef<{ key: string; path: Coordinates[] }>({ key: '', path: [] });
  const lastUnitClickRef = useRef<{ id: string; time: number } | null>(null);
  const pointerRef = useRef<{
    isDown: boolean;
    didDrag: boolean;
    downX: number;
    downY: number;
    lastX: number;
    lastY: number;
    initialZoom: number;
    initialPinchDist: number;
  }>({
    isDown: false,
    didDrag: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    initialZoom: 1,
    initialPinchDist: 0,
  });

  useEffect(() => {
    spriteLiquifier.init();
    buildingAtlas.init();
    iconAtlas.init();
    const handleResize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const drawHexPath = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number = HEX_SIZE) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angleRad = (Math.PI / 180) * (30 + 60 * i);
      const px = x + radius * Math.cos(angleRad);
      const py = y + radius * Math.sin(angleRad);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  const drawFlameTongue = (
    ctx: CanvasRenderingContext2D,
    fx: number,
    fy: number,
    scale: number,
    phase: number,
    glowRadius: number = 0
  ) => {
    const sway = Math.sin(phase) * 1.4 * scale;
    const stretch = 1 + Math.sin(phase * 1.7) * 0.16;

    if (glowRadius > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(fx, fy - 2 * scale, 0.5, fx, fy - 2 * scale, glowRadius);
      g.addColorStop(0, 'rgba(251, 146, 60, 0.42)');
      g.addColorStop(0.55, 'rgba(234, 88, 12, 0.18)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fx, fy - 2 * scale, glowRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(fx, fy);

    // Outer crimson-orange flame body
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.moveTo(-3.2 * scale, 0);
    ctx.quadraticCurveTo(-3.6 * scale, -4.5 * scale, sway, -9.2 * scale * stretch);
    ctx.quadraticCurveTo(3.6 * scale, -4.5 * scale, 3.2 * scale, 0);
    ctx.closePath();
    ctx.fill();

    // Mid amber tongue
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(-2.1 * scale, -0.3 * scale);
    ctx.quadraticCurveTo(-2.2 * scale, -3.5 * scale, sway * 0.8, -7.1 * scale * stretch);
    ctx.quadraticCurveTo(2.2 * scale, -3.5 * scale, 2.1 * scale, -0.3 * scale);
    ctx.closePath();
    ctx.fill();

    // Hot yellow-white core
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(-1.0 * scale, -0.5 * scale);
    ctx.quadraticCurveTo(-0.9 * scale, -2.5 * scale, sway * 0.45, -4.2 * scale * stretch);
    ctx.quadraticCurveTo(0.9 * scale, -2.5 * scale, 1.0 * scale, -0.5 * scale);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  };

  const drawHexRoads = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    roadEdgeMask: number,
    castleLevel: number,
    isBaseTile: boolean,
    tileRoadTier: number = 0,
    time: number = 0,
    weather: string = 'CLEAR',
    zoom: number = 1,
    isRiverBridge: boolean = false
  ) => {
    if (!roadEdgeMask) return;
    const roadTier = Math.max(
      tileRoadTier,
      castleLevel >= 4 ? 3 : castleLevel >= 2 || isBaseTile ? 2 : 1
    );

    const midpoints: { e: number; mx: number; my: number }[] = [];
    for (let e = 0; e < 6; e++) {
      if (!((roadEdgeMask >> e) & 1)) continue;
      const a0 = (Math.PI / 180) * (30 + 60 * e);
      const a1 = (Math.PI / 180) * (30 + 60 * ((e + 1) % 6));
      midpoints.push({
        e,
        mx: x + ((Math.cos(a0) + Math.cos(a1)) * 0.5) * HEX_SIZE,
        my: y + ((Math.sin(a0) + Math.sin(a1)) * 0.5) * HEX_SIZE,
      });
    }
    const edgeCount = midpoints.length;
    if (edgeCount === 0) return;

    const cy = y + 1;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const traceRoadPaths = () => {
      ctx.beginPath();
      if (edgeCount === 2) {
        // Smooth organic quadratic Bezier curve connecting opposing/angled edges
        ctx.moveTo(midpoints[0].mx, midpoints[0].my);
        ctx.quadraticCurveTo(x, cy, midpoints[1].mx, midpoints[1].my);
      } else {
        for (const m of midpoints) {
          ctx.moveTo(x, cy);
          ctx.lineTo(m.mx, m.my);
        }
      }
    };

    // River bridge timber decking & piers before surface layers
    if (isRiverBridge) {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(x - 10, cy - 4.5, 20, 9);
      ctx.fillStyle = '#78350f';
      for (let px = -8; px <= 8; px += 3.2) {
        ctx.fillRect(x + px - 1, cy - 3.8, 2, 7.6);
      }
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x - 10, cy - 4.5);
      ctx.lineTo(x + 10, cy - 4.5);
      ctx.moveTo(x - 10, cy + 4.5);
      ctx.lineTo(x + 10, cy + 4.5);
      ctx.stroke();
    }

    if (roadTier >= 3) {
      // T3+ Imperial Cobblestone Highway: dark stone curb, slate bed, sunlit paver center
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 6.2;
      traceRoadPaths();
      ctx.stroke();

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4.6;
      traceRoadPaths();
      ctx.stroke();

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.6;
      traceRoadPaths();
      ctx.stroke();

      // Cobblestone seams & central royal stone strip
      ctx.strokeStyle = zoom >= 1.45 ? '#e2e8f0' : '#cbd5e1';
      ctx.lineWidth = zoom >= 1.45 ? 1.5 : 1.1;
      ctx.setLineDash([1.7, 2.1]);
      traceRoadPaths();
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (roadTier === 2) {
      // T2 Packed Gravel & Cobble Way
      ctx.strokeStyle = '#44403c';
      ctx.lineWidth = 5.0;
      traceRoadPaths();
      ctx.stroke();

      ctx.strokeStyle = '#78716c';
      ctx.lineWidth = 3.4;
      traceRoadPaths();
      ctx.stroke();

      ctx.strokeStyle = '#d6d3d1';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([1.8, 2.6]);
      traceRoadPaths();
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // T1 Packed Earth Trail + subtle shoulder & wheel tracks
      ctx.strokeStyle = 'rgba(69, 44, 24, 0.72)';
      ctx.lineWidth = 4.4;
      traceRoadPaths();
      ctx.stroke();

      ctx.strokeStyle = '#855e34';
      ctx.lineWidth = 2.6;
      traceRoadPaths();
      ctx.stroke();

      if (zoom >= 1.35) {
        ctx.strokeStyle = 'rgba(69, 39, 19, 0.55)';
        ctx.lineWidth = 0.8;
        ctx.setLineDash([2.2, 2.2]);
        traceRoadPaths();
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Multi-way hub plaza / cobbled roundabout when 3+ roads meet or at Base Keep
    if (edgeCount >= 3 || isBaseTile) {
      const plazaR = roadTier >= 3 ? 5.2 : roadTier === 2 ? 4.3 : 3.4;
      ctx.fillStyle = roadTier >= 3 ? '#334155' : roadTier === 2 ? '#57534e' : '#6b4f2f';
      ctx.beginPath();
      ctx.arc(x, cy, plazaR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = roadTier >= 3 ? '#94a3b8' : roadTier === 2 ? '#a8a29e' : '#92693e';
      ctx.beginPath();
      ctx.arc(x, cy, plazaR * 0.65, 0, Math.PI * 2);
      ctx.fill();

      if (roadTier >= 3 && zoom >= 1.45) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(x, cy, plazaR * 0.36, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (edgeCount === 1) {
      ctx.fillStyle = roadTier >= 3 ? '#64748b' : roadTier === 2 ? '#78716c' : '#7c5832';
      ctx.beginPath();
      ctx.arc(x, cy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Road-side lantern post at paved road hubs (glows brighter in Mist/Rain/Storm)
    if (roadTier >= 2 && edgeCount >= 2) {
      const lx = x + 5.2;
      const ly = y - 2.4;
      const isDim = weather === 'MIST' || weather === 'RAIN' || weather === 'STORM';
      const glowAlpha = isDim
        ? 0.36 + 0.1 * Math.sin(time * 0.008 + x)
        : 0.18 + 0.06 * Math.sin(time * 0.006 + x);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(lx - 0.6, ly - 3.6, 1.2, 4.2);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(251, 191, 36, ${glowAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(lx, ly - 3.8, isDim ? 4.8 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(lx - 0.8, ly - 4.4, 1.6, 1.4);
    }

    ctx.restore();
  };

  const drawSacredGeometryMineral = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    tile: Tile,
    time: number,
    zoom: number
  ) => {
    const color = tile.superMineralColor || '#38bdf8';
    const shape = tile.superMineralShape || 'FLOWER_OF_LIFE';
    const pulse = 0.88 + 0.12 * Math.sin(time * 0.004 + tile.x * 0.9 + tile.y * 0.7);
    const spin = time * 0.00055;

    ctx.save();
    ctx.translate(x, y - 1);

    // Ambient sacred halo on hex surface
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.32 * pulse;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 11.2 * pulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.85;

    if (shape === 'VESICA_PISCIS') {
      ctx.save();
      ctx.rotate(spin * 0.6);
      ctx.beginPath();
      ctx.arc(-2.6, 0, 5.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(2.6, 0, 5.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (shape === 'MERKABA') {
      for (let t = 0; t < 2; t++) {
        ctx.save();
        ctx.rotate(spin * (t === 0 ? 1 : -1) + (t === 1 ? Math.PI : 0));
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
          const px = Math.cos(a) * 8.4;
          const py = Math.sin(a) * 8.4;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
    } else if (shape === 'SRI_YANTRA') {
      ctx.beginPath();
      ctx.arc(0, 0, 8.6, 0, Math.PI * 2);
      ctx.stroke();
      for (let ring = 0; ring < 3; ring++) {
        const rad = 7.6 - ring * 2.1;
        const dir = ring % 2 === 0 ? -1 : 1;
        ctx.save();
        ctx.rotate(spin * 0.4 * dir);
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3 + (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
    } else if (shape === 'METATRON_CUBE') {
      ctx.save();
      ctx.rotate(spin * 0.45);
      const pts: { px: number; py: number }[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = Math.cos(a) * 6.4;
        const py = Math.sin(a) * 6.4;
        pts.push({ px, py });
        ctx.beginPath();
        ctx.arc(px, py, 2.3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const next = pts[(i + 1) % 6];
        const opp = pts[(i + 2) % 6];
        ctx.beginPath();
        ctx.moveTo(pts[i].px, pts[i].py);
        ctx.lineTo(next.px, next.py);
        ctx.moveTo(pts[i].px, pts[i].py);
        ctx.lineTo(opp.px, opp.py);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      // FLOWER_OF_LIFE
      ctx.save();
      ctx.rotate(spin * 0.35);
      ctx.beginPath();
      ctx.arc(0, 0, 8.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 4.2, Math.sin(a) * 4.2, 4.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Luminous crystalline prism core
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -6.4);
    ctx.lineTo(4.2, -1.2);
    ctx.lineTo(0, 4.4);
    ctx.lineTo(-4.2, -1.2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(0, -5.0);
    ctx.lineTo(2.0, -1.5);
    ctx.lineTo(0, 0.8);
    ctx.lineTo(-2.0, -1.5);
    ctx.closePath();
    ctx.fill();

    if (zoom >= 1.15 && tile.superMineralMultiplier) {
      ctx.globalAlpha = 0.92;
      ctx.font = 'bold 6px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090e17';
      ctx.fillText(`×${tile.superMineralMultiplier}`, 0.5, 11.2);
      ctx.fillStyle = color;
      ctx.fillText(`×${tile.superMineralMultiplier}`, 0, 10.7);
    }

    ctx.restore();
  };

  const drawMechanicalTrap = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    tile: Tile,
    time: number
  ) => {
    const tType = tile.trapType;
    if (!tType || tType === 'NONE') return;
    const armed = tile.trapArmed !== false && (tile.trapCharges ?? 1) > 0;

    ctx.save();
    ctx.translate(x, y + 1);
    ctx.globalAlpha = armed ? 0.95 : 0.45;

    if (tType === 'SPIKE_TRAP') {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-5.5, -4, 11, 8);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(-5.5, -4, 11, 8);
      const spikes = [
        [-2.8, -1.5],
        [2.8, -1.5],
        [-2.8, 2.0],
        [2.8, 2.0],
      ];
      for (const [sx, sy] of spikes) {
        ctx.fillStyle = armed ? '#e2e8f0' : '#475569';
        ctx.beginPath();
        ctx.moveTo(sx - 1.4, sy + 1.2);
        ctx.lineTo(sx, sy - (armed ? 3.4 : 1.2));
        ctx.lineTo(sx + 1.4, sy + 1.2);
        ctx.closePath();
        ctx.fill();
      }
    } else if (tType === 'BLADE_TRAP') {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.save();
      if (armed) ctx.rotate(time * 0.008);
      ctx.fillStyle = '#cbd5e1';
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, -1.2);
        ctx.lineTo(5.6, -2.2);
        ctx.lineTo(4.6, 1.4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (tType === 'FIRE_MINE') {
      const glow = armed ? 0.65 + 0.35 * Math.sin(time * 0.01) : 0.25;
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = `rgba(249, 115, 22, ${glow.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 3.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 0, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mini charge pips beneath trap
    const maxC = tile.trapMaxCharges || 1;
    const curC = tile.trapCharges ?? maxC;
    for (let i = 0; i < maxC; i++) {
      ctx.fillStyle = i < curC ? '#fbbf24' : '#334155';
      ctx.fillRect(-((maxC - 1) * 1.4) + i * 2.8 - 0.9, 6.2, 1.8, 1.5);
    }

    ctx.restore();
  };

  const drawSettlementProps = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    structureType: StructureType,
    seed: number
  ) => {
    const flip = seed % 2 === 0 ? 1 : -1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.62, 0.62);
    ctx.translate(-x, -y);
    if (structureType === StructureType.STORAGE_DEPOT || structureType === StructureType.LUMBER_MILL) {
      // Stacked timber logs + crate tucked near hex edge
      const px = x - 9 * flip;
      const py = y + 5;
      ctx.fillStyle = '#78350f';
      ctx.fillRect(px - 3, py - 2, 6, 2);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(px - 3, py - 4, 6, 2);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(x + 6 * flip, y + 3, 4, 4);
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(x + 6 * flip, y + 3, 4, 4);
    } else if (
      structureType === StructureType.BARRACKS ||
      structureType === StructureType.BLACKSMITH ||
      structureType === StructureType.WORKSHOP
    ) {
      // Anvil + spear/tool rack at outer margin
      const px = x + 8 * flip;
      const py = y + 4;
      ctx.fillStyle = '#334155';
      ctx.fillRect(px - 2, py - 2, 5, 2.5);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(px - 3, py - 3.5, 6, 1.5);
      const rx = x - 9 * flip;
      if (structureType === StructureType.WORKSHOP) {
        // Ore crate on opposite side for Mining Guild
        ctx.fillStyle = '#475569';
        ctx.fillRect(rx - 1, py - 3, 4, 3);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(rx, py - 4, 2, 1.5);
      } else {
        ctx.fillStyle = '#78350f';
        ctx.fillRect(rx, py - 6, 1, 7);
        ctx.fillRect(rx + 2, py - 6, 1, 7);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(rx, py - 8, 1, 2);
        ctx.fillRect(rx + 2, py - 8, 1, 2);
      }
    } else if (structureType === StructureType.STABLES) {
      // Hay bundle + wooden paddock rail
      const px = x - 8 * flip;
      const py = y + 5;
      ctx.fillStyle = '#eab308';
      ctx.fillRect(px - 2, py - 3, 5, 3);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(x + 4 * flip, y + 5, 7, 1.5);
    } else if (structureType === StructureType.CASTLE) {
      // Warm corner braziers + tiny royal pennants flanking Keep entrance
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(x - 10, y + 4, 2, 2);
      ctx.fillRect(x + 8, y + 4, 2, 2);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(x - 11, y - 3, 2, 4);
      ctx.fillRect(x + 9, y - 3, 2, 4);
    }
    ctx.restore();
  };

  const drawPerimeterDefenses = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    outerEdgeMask: number,
    gateEdgeMask: number,
    level: number,
    insertLevel: number,
    health: number,
    maxHealth: number,
    recentlyFired: boolean,
    gateLockdown: boolean = false
  ) => {
    if (!outerEdgeMask) return;
    const r = HEX_SIZE - 1.3;
    let firstOuterAngle: number | null = null;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let e = 0; e < 6; e++) {
      if (!((outerEdgeMask >> e) & 1)) continue;
      const a0 = (Math.PI / 180) * (30 + 60 * e);
      const a1 = (Math.PI / 180) * (30 + 60 * ((e + 1) % 6));
      if (firstOuterAngle === null) firstOuterAngle = a0;

      const x0 = x + r * Math.cos(a0);
      const y0 = y + r * Math.sin(a0);
      const x1 = x + r * Math.cos(a1);
      const y1 = y + r * Math.sin(a1);
      const isGate = ((gateEdgeMask >> e) & 1) !== 0;

      if (isGate) {
        // Friendly gate where road crosses perimeter (sealed with iron portcullis during lockdown)
        const gx0 = x0 + (x1 - x0) * 0.28;
        const gy0 = y0 + (y1 - y0) * 0.28;
        const gx1 = x0 + (x1 - x0) * 0.72;
        const gy1 = y0 + (y1 - y0) * 0.72;

        ctx.strokeStyle = level >= 3 ? '#334155' : level === 2 ? '#78350f' : '#92400e';
        ctx.lineWidth = level >= 3 ? 3.2 : level === 2 ? 2.4 : 1.7;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(gx0, gy0);
        ctx.moveTo(gx1, gy1);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        if (gateLockdown) {
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(gx0, gy0);
          ctx.lineTo(gx1, gy1);
          ctx.stroke();

          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.0;
          ctx.setLineDash([1.6, 1.6]);
          ctx.beginPath();
          ctx.moveTo(gx0, gy0 - 1);
          ctx.lineTo(gx1, gy1 - 1);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Crisp gateposts flanking the road gap
        ctx.fillStyle = gateLockdown ? '#ef4444' : level >= 3 ? '#cbd5e1' : '#fbbf24';
        ctx.fillRect(gx0 - 1.2, gy0 - 2.6, 2.4, 3.0);
        ctx.fillRect(gx1 - 1.2, gy1 - 2.6, 2.4, 3.0);
        ctx.fillStyle = '#3b82f6';
        ctx.fillRect(gx0 - 0.9, gy0 - 3.5, 1.8, 1.2);
        ctx.fillRect(gx1 - 0.9, gy1 - 3.5, 1.8, 1.2);
        continue;
      }

      if (level >= 3) {
        // Stone Curtain Wall
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.fillStyle = '#cbd5e1';
        for (const t of [0.25, 0.5, 0.75]) {
          ctx.fillRect(x0 + (x1 - x0) * t - 1, y0 + (y1 - y0) * t - 1.5, 2, 2);
        }
      } else if (level === 2) {
        // Reinforced Palisade
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.fillStyle = '#cbd5e1';
        for (const t of [0.22, 0.5, 0.78]) {
          const px = x0 + (x1 - x0) * t;
          const py = y0 + (y1 - y0) * t;
          ctx.fillRect(px - 0.8, py - 2.2, 1.6, 2.2);
        }
      } else {
        // Level 1 Primitive Timber Fence
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.fillStyle = '#b45309';
        for (const t of [0.2, 0.5, 0.8]) {
          const px = x0 + (x1 - x0) * t;
          const py = y0 + (y1 - y0) * t;
          ctx.fillRect(px - 0.7, py - 1.8, 1.4, 2.6);
        }
      }
    }

    // Perimeter Tower Insert anchored on an outer vertex
    if (insertLevel >= 1 && firstOuterAngle !== null) {
      const tx = x + (r - 2.6) * Math.cos(firstOuterAngle);
      const ty = y + (r - 2.6) * Math.sin(firstOuterAngle);
      ctx.save();
      ctx.translate(tx, ty);
      ctx.scale(0.66, 0.66);
      ctx.fillStyle = level >= 3 || insertLevel >= 2 ? '#475569' : '#78350f';
      ctx.fillRect(-3, -7, 6, 8);
      ctx.fillStyle = insertLevel >= 2 ? '#38bdf8' : '#3b82f6';
      ctx.fillRect(-3.5, -9, 7, 2.5);
      if (insertLevel >= 2) {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(-1, -11, 2, 2);
      }
      if (recentlyFired) {
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(0, -9, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Subtle miniature perimeter HP bar only when damaged
    if (maxHealth > 0 && health < maxHealth) {
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(x - 6, y + HEX_SIZE * 0.44, 12, 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x - 6, y + HEX_SIZE * 0.44, 12 * Math.max(0, health / maxHealth), 2);
    }

    ctx.restore();
  };

  const drawCastle = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ownerId: number,
    level: number,
    time: number,
    zoom: number = 1,
    charterColor?: string
  ) => {
    const isPlayer = ownerId === PLAYER_ID;
    const bannerColor = isPlayer ? charterColor || '#3b82f6' : '#dc2626';
    const stoneMain = !isPlayer
      ? '#451a1a'
      : level >= 4
      ? '#94a3b8'
      : level === 3
      ? '#64748b'
      : level === 2
      ? '#8b7355'
      : '#92400e';
    const stoneDark = !isPlayer
      ? '#290d0d'
      : level >= 4
      ? '#475569'
      : level === 3
      ? '#334155'
      : level === 2
      ? '#5c4033'
      : '#78350f';
    const trimColor = !isPlayer ? '#ef4444' : level >= 4 ? '#fbbf24' : level >= 3 ? '#e2e8f0' : '#d97706';

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.56, 0.56);

    // Rich 2.5D contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 19 + level * 1.4, 9 + level * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // T1 Timber Village: cozy timber hall with pitched thatch roof & wooden stakes
    if (isPlayer && level === 1) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-13, -12, 26, 12);
      ctx.fillStyle = '#451a03';
      ctx.fillRect(0, -12, 13, 12);
      if (zoom >= 1.45) {
        ctx.strokeStyle = 'rgba(28, 25, 23, 0.55)';
        ctx.lineWidth = 0.8;
        for (let lx = -10; lx <= 10; lx += 4) {
          ctx.beginPath();
          ctx.moveTo(lx, -12);
          ctx.lineTo(lx, 0);
          ctx.stroke();
        }
      }
      // Thatch pitched roof
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.moveTo(-16, -11);
      ctx.lineTo(16, -11);
      ctx.lineTo(0, -23);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(16, -11);
      ctx.lineTo(0, -23);
      ctx.closePath();
      ctx.fill();
      // Timber doorway + warm hearth window
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-3, -7, 6, 7);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-9, -8, 3, 3);
      ctx.fillRect(6, -8, 3, 3);
      // Pennant pole
      const wave = Math.sin(time * 0.006) * 1.8;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -23);
      ctx.lineTo(0, -31);
      ctx.stroke();
      ctx.fillStyle = bannerColor;
      ctx.beginPath();
      ctx.moveTo(0, -31);
      ctx.lineTo(8, -28 + wave);
      ctx.lineTo(0, -25);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    const wallH = 14 + level * 3;
    const wallW = 24 + level * 2.5;
    ctx.fillStyle = stoneMain;
    ctx.fillRect(-wallW / 2, -wallH, wallW, wallH);
    ctx.fillStyle = stoneDark;
    ctx.fillRect(0, -wallH, wallW / 2, wallH);

    // Zoom-in crisp ashlar masonry mortar lines & arrow slits
    if (zoom >= 1.45) {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
      ctx.lineWidth = 0.7;
      for (let ry = -wallH + 4; ry < 0; ry += 4) {
        ctx.beginPath();
        ctx.moveTo(-wallW / 2, ry);
        ctx.lineTo(wallW / 2, ry);
        ctx.stroke();
      }
      ctx.fillStyle = isPlayer ? '#fde047' : '#fb923c';
      ctx.fillRect(-wallW / 2 + 4, -wallH + 5, 1.5, 4);
      ctx.fillRect(wallW / 2 - 5.5, -wallH + 5, 1.5, 4);
    }

    // Top bevel highlight
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(-wallW / 2, -wallH, wallW, 1.5);

    // Gatehouse arch
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-4.5, -10, 9, 10);
    if (level >= 3 && isPlayer) {
      ctx.strokeStyle = trimColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(-4.5, -10, 9, 10);
    }

    // Flanking corner towers (T2+ Frontier Town & higher)
    if (level >= 2) {
      ctx.fillStyle = stoneMain;
      ctx.fillRect(-wallW / 2 - 4, -wallH - 6, 7, wallH + 6);
      ctx.fillStyle = stoneDark;
      ctx.fillRect(wallW / 2 - 3, -wallH - 6, 7, wallH + 6);
      ctx.fillStyle = bannerColor;
      ctx.fillRect(-wallW / 2 - 5, -wallH - 9, 9, 3);
      ctx.fillRect(wallW / 2 - 4, -wallH - 9, 9, 3);
    }

    // T4/T5 Outer Crown Bastions & glowing embrasures
    if (isPlayer && level >= 4) {
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-wallW / 2 - 2, -wallH - 1, 2, 3);
      ctx.fillRect(wallW / 2, -wallH - 1, 2, 3);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-wallW / 2, -wallH + 3, wallW, 1.5);
    }

    if (!isPlayer) {
      // Orc tusk/bone spikes
      ctx.fillStyle = '#e7e5e4';
      ctx.fillRect(-wallW / 2 - 2, -wallH - 12, 2, 5);
      ctx.fillRect(wallW / 2, -wallH - 12, 2, 5);
      if (level >= 3) {
        ctx.fillStyle = '#f97316';
        ctx.fillRect(-wallW / 2 - 3, -wallH - 13, 4, 2);
        ctx.fillRect(wallW / 2 - 1, -wallH - 13, 4, 2);
      }
    } else if (level >= 2) {
      // Castle crenellations
      ctx.fillStyle = trimColor;
      for (let bx = -wallW / 2 + 2; bx < wallW / 2 - 2; bx += 5) {
        ctx.fillRect(bx, -wallH - 3, 3, 3);
      }
    }

    const keepH = wallH + 10 + level * 2.4;
    ctx.fillStyle = level >= 4 && isPlayer ? '#e2e8f0' : trimColor;
    ctx.fillRect(-6.5, -keepH, 13, keepH - wallH + 4);
    if (isPlayer && level >= 5) {
      // Grand Castle side turrets on Keep spire
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-9, -keepH + 4, 3, 8);
      ctx.fillRect(6, -keepH + 4, 3, 8);
    }
    ctx.fillStyle = isPlayer && level >= 5 ? '#2563eb' : bannerColor;
    ctx.beginPath();
    ctx.moveTo(-8.5, -keepH);
    ctx.lineTo(8.5, -keepH);
    ctx.lineTo(0, -keepH - 11);
    ctx.closePath();
    ctx.fill();

    const wave = Math.sin(time * 0.006) * 2;
    ctx.strokeStyle = level >= 4 && isPlayer ? '#fef08a' : '#e2e8f0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -keepH - 11);
    ctx.lineTo(0, -keepH - 21);
    ctx.stroke();

    ctx.fillStyle = level >= 5 && isPlayer ? '#fbbf24' : bannerColor;
    ctx.beginPath();
    ctx.moveTo(0, -keepH - 21);
    ctx.lineTo(10, -keepH - 17.5 + wave);
    ctx.lineTo(0, -keepH - 14);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  };

  const drawUnit32Bit = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    unitClass: UnitClass,
    ownerId: number,
    facing: number,
    animFrame: number,
    action: UnitAction,
    carryAmount: number,
    carryType: ResourceType
  ) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing * 0.48, 0.48);

    const primaryColor = ownerId === PLAYER_ID ? '#3b82f6' : '#ef4444';
    const secondaryColor = ownerId === PLAYER_ID ? '#1e40af' : '#991b1b';
    const bounce = Math.sin(animFrame * Math.PI) * 1.5;

    if (unitClass === UnitClass.WORKER) {
      ctx.fillStyle = '#1e293b';
      const legOffset = action === UnitAction.HARVESTING ? 0 : Math.sin(animFrame * Math.PI * 2) * 2.5;
      ctx.fillRect(-3 + legOffset, -1, 2.5, 6);
      ctx.fillRect(0.5 - legOffset, -1, 2.5, 6);

      ctx.fillStyle = '#d97706';
      ctx.fillRect(-4, -10 + bounce, 8, 9);
      ctx.fillStyle = primaryColor;
      ctx.fillRect(-4, -6 + bounce, 8, 2);

      ctx.fillStyle = '#fde68a';
      ctx.fillRect(-3, -16 + bounce, 6, 6);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-4, -18 + bounce, 8, 3);

      ctx.save();
      ctx.translate(3, -8 + bounce);
      const swing = action === UnitAction.HARVESTING ? Math.sin(animFrame * Math.PI * 2) * 0.9 : 0.25;
      ctx.rotate(swing);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(0, -8, 2, 10);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-2, -9, 6, 2);
      ctx.restore();

      if (carryAmount > 0) {
        let resColor = '#a16207';
        if (carryType === ResourceType.IRON) resColor = '#cbd5e1';
        if (carryType === ResourceType.COAL) resColor = '#1e293b';
        if (carryType === ResourceType.GOLD) resColor = '#fbbf24';
        ctx.fillStyle = resColor;
        ctx.fillRect(-4, -24 + bounce, 8, 5);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        ctx.strokeRect(-4, -24 + bounce, 8, 5);
      }
    } else if (unitClass === UnitClass.FOOTMAN || unitClass === UnitClass.SOLDIER) {
      ctx.fillStyle = '#1e293b';
      const legOffset = Math.sin(animFrame * Math.PI * 2) * 3;
      ctx.fillRect(-4 + legOffset, 0, 3, 7);
      ctx.fillRect(1 - legOffset, 0, 3, 7);

      // Tabard + armor
      ctx.fillStyle = primaryColor;
      ctx.fillRect(-5, -11 + bounce, 10, 11);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-4, -18 + bounce, 8, 7); // Steel helm
      // Sword
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(4, -14 + bounce, 2.5, 11);
      // Small kite shield
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-7, -11 + bounce, 3, 8);
    } else if (unitClass === UnitClass.ARCHER) {
      ctx.fillStyle = '#1e293b';
      const legOffset = Math.sin(animFrame * Math.PI * 2) * 3;
      ctx.fillRect(-3.5 + legOffset, 0, 2.5, 7);
      ctx.fillRect(1 - legOffset, 0, 2.5, 7);

      // Ranger green tunic + blue cloak
      ctx.fillStyle = '#15803d';
      ctx.fillRect(-4, -11 + bounce, 8, 11);
      ctx.fillStyle = primaryColor;
      ctx.fillRect(-4, -18 + bounce, 8, 7); // Hood
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(-1, -16 + bounce, 4, 4);

      // Longbow
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(4, -9 + bounce, 6, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
    } else if (unitClass === UnitClass.ORC_GRUNT || unitClass === UnitClass.ORC_RAIDER) {
      ctx.fillStyle = '#1e293b';
      const legOffset = Math.sin(animFrame * Math.PI * 2) * 3;
      ctx.fillRect(-5 + legOffset, 0, 3.5, 7);
      ctx.fillRect(1.5 - legOffset, 0, 3.5, 7);

      const isRaider = unitClass === UnitClass.ORC_RAIDER;
      ctx.fillStyle = isRaider ? '#991b1b' : '#7f1d1d';
      ctx.fillRect(isRaider ? -7 : -6, isRaider ? -15 + bounce : -13 + bounce, isRaider ? 14 : 12, isRaider ? 15 : 13);
      ctx.fillStyle = '#4d7c0f';
      ctx.fillRect(-4, -20 + bounce, 8, 7);
      if (isRaider) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(-5, -22 + bounce, 2, 3);
        ctx.fillRect(3, -22 + bounce, 2, 3);
      }
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(2, -15 + bounce, 2, 2);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(5, -14 + bounce, 2, 11);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(5, -16 + bounce, 5, 5);
    } else if (unitClass === UnitClass.KNIGHT) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-7, -9 + bounce, 14, 9);
      ctx.fillRect(6, -15 + bounce, 5, 8);
      ctx.fillStyle = '#451a03';
      const l1 = Math.sin(animFrame * 5) * 3;
      ctx.fillRect(-5 + l1, 0, 3, 7);
      ctx.fillRect(4 - l1, 0, 3, 7);
      ctx.fillStyle = primaryColor;
      ctx.fillRect(-2, -19 + bounce, 6, 10);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-2, -25 + bounce, 6, 6);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(2, -17 + bounce, 16, 2);
    } else if (unitClass === UnitClass.SHIELD) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(-5, 0, 4, 7);
      ctx.fillRect(1, 0, 4, 7);
      ctx.fillStyle = secondaryColor;
      ctx.fillRect(-7, -13, 14, 13);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-4, -19, 8, 7);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(4, -16, 4, 17);
      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(4, -16, 4, 17);
    } else if (unitClass === UnitClass.CATAPULT) {
      ctx.fillStyle = '#5c3a21';
      ctx.beginPath();
      ctx.arc(-7, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(7, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#854d0e';
      ctx.fillRect(-9, -7, 18, 7);
      ctx.save();
      ctx.translate(0, -7);
      ctx.rotate(-0.45 + Math.sin(animFrame) * 0.15);
      ctx.fillStyle = '#a16207';
      ctx.fillRect(-1.5, -13, 3, 13);
      ctx.beginPath();
      ctx.arc(0, -13, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#334155';
      ctx.fill();
      ctx.restore();
    } else if (unitClass === UnitClass.ORC_PEON) {
      ctx.fillStyle = '#1e293b';
      const legOffset = action === UnitAction.HARVESTING ? 0 : Math.sin(animFrame * Math.PI * 2) * 2.2;
      ctx.fillRect(-3 + legOffset, -1, 2.5, 5);
      ctx.fillRect(0.5 - legOffset, -1, 2.5, 5);

      ctx.fillStyle = '#78350f';
      ctx.fillRect(-4, -9 + bounce, 8, 8);
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(-4, -5 + bounce, 8, 2);

      ctx.fillStyle = '#65a30d';
      ctx.fillRect(-3.5, -15 + bounce, 7, 6);
      ctx.fillStyle = '#451a03';
      ctx.fillRect(-4, -16 + bounce, 8, 2);

      ctx.save();
      ctx.translate(3, -7 + bounce);
      const swing = action === UnitAction.HARVESTING ? Math.sin(animFrame * Math.PI * 2) * 0.9 : 0.25;
      ctx.rotate(swing);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(0, -7, 2, 9);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-2, -8, 5, 2);
      ctx.restore();

      if (carryAmount > 0) {
        let resColor = '#a16207';
        if (carryType === ResourceType.IRON) resColor = '#cbd5e1';
        if (carryType === ResourceType.COAL) resColor = '#1e293b';
        if (carryType === ResourceType.GOLD) resColor = '#fbbf24';
        ctx.fillStyle = resColor;
        ctx.fillRect(-4, -22 + bounce, 8, 5);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        ctx.strokeRect(-4, -22 + bounce, 8, 5);
      }
    } else if (unitClass === UnitClass.ORC_SHAMAN) {
      ctx.fillStyle = '#1e293b';
      const legOffset = Math.sin(animFrame * Math.PI * 2) * 2.5;
      ctx.fillRect(-3.5 + legOffset, 0, 2.5, 6);
      ctx.fillRect(1 - legOffset, 0, 2.5, 6);

      ctx.fillStyle = '#450a0a';
      ctx.fillRect(-5, -12 + bounce, 10, 12);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(-5, -18 + bounce, 10, 7);
      ctx.fillStyle = '#65a30d';
      ctx.fillRect(-2, -16 + bounce, 5, 4);
      // Bone staff & glowing fire orb
      ctx.fillStyle = '#e7e5e4';
      ctx.fillRect(5, -18 + bounce, 2, 18);
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(6, -19 + bounce, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(5, -20 + bounce, 2, 2);
    } else if (unitClass === UnitClass.ORC_BERSERKER) {
      ctx.fillStyle = '#1e293b';
      const legOffset = Math.sin(animFrame * Math.PI * 2) * 3;
      ctx.fillRect(-4.5 + legOffset, 0, 3, 7);
      ctx.fillRect(1.5 - legOffset, 0, 3, 7);

      ctx.fillStyle = '#65a30d';
      ctx.fillRect(-6, -13 + bounce, 12, 13);
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(-5, -7 + bounce, 10, 4);
      ctx.fillStyle = '#4d7c0f';
      ctx.fillRect(-4, -20 + bounce, 8, 7);
      // Crimson mohawk & twin axes
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-2, -23 + bounce, 4, 4);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(5, -16 + bounce, 4, 5);
      ctx.fillRect(-9, -15 + bounce, 3, 4);
    } else if (unitClass === UnitClass.ORC_LEADER) {
      ctx.fillStyle = '#1e293b';
      const legOffset = Math.sin(animFrame * Math.PI * 2) * 2.8;
      ctx.fillRect(-5 + legOffset, 0, 3.5, 8);
      ctx.fillRect(1.5 - legOffset, 0, 3.5, 8);

      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(-7, -15 + bounce, 14, 15);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-8, -16 + bounce, 16, 4);
      ctx.fillStyle = '#4d7c0f';
      ctx.fillRect(-4, -22 + bounce, 8, 7);
      // Horned helm
      ctx.fillStyle = '#f5f5f4';
      ctx.fillRect(-6, -24 + bounce, 2, 4);
      ctx.fillRect(4, -24 + bounce, 2, 4);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(6, -20 + bounce, 5, 7);
    }

    ctx.restore();
  };

  const drawMapPickup = (
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    pickup: MapPickup,
    time: number,
    visible: boolean,
    zoom: number,
    isLocked: boolean = false
  ) => {
    const bob = Math.sin(time * 0.005 + sx * 0.1) * 1.4;
    const pulse = 0.65 + 0.35 * Math.sin(time * 0.006 + sy * 0.1);
    const ratingTier = pickup.rating ? CHEST_RATING_TIERS[pickup.rating] : undefined;
    const col =
      pickup.kind === 'CHEST'
        ? ratingTier?.badgeColor || '#fbbf24'
        : pickup.kind === 'SHRINE' && pickup.shrineKind
        ? SHRINE_DEFINITIONS[pickup.shrineKind]?.color || '#2dd4bf'
        : pickup.kind === 'RELIC' && pickup.relicId
        ? RELIC_DEFINITIONS[pickup.relicId]?.color || '#c084fc'
        : pickup.kind === 'SCROLL' && pickup.scrollId
        ? SCROLL_DEFINITIONS[pickup.scrollId]?.color || '#38bdf8'
        : '#fbbf24';

    ctx.save();
    if (!visible) ctx.globalAlpha = 0.72;

    // Additive emissive halo on hex surface (Xbox One bloom feel)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const haloGrad = ctx.createRadialGradient(sx, sy, 1, sx, sy, 11);
    haloGrad.addColorStop(0, `${col}55`);
    haloGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Ground glow ring
    ctx.strokeStyle = isLocked ? '#ef4444' : col;
    ctx.lineWidth = 1.25;
    ctx.globalAlpha = (visible ? 0.62 : 0.32) * pulse;
    ctx.beginPath();
    ctx.ellipse(sx, sy + 1, 7.8, 4.3, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = visible ? 1 : 0.72;

    if (pickup.kind === 'CHEST') {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(sx - 5.5, sy - 6.5 + bob, 11, 7);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(sx - 5, sy - 6 + bob, 10, 6);
      ctx.fillStyle = ratingTier && (pickup.rating || 1) >= 4 ? col : '#d97706';
      ctx.fillRect(sx - 5.6, sy - 7.8 + bob, 11.2, 2.7);
      ctx.fillStyle = isLocked ? '#ef4444' : '#fde047';
      ctx.fillRect(sx - 1.3, sy - 5.2 + bob, 2.6, 2.8);
      if (isLocked) {
        // Tiny padlock shackle over chest
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(sx, sy - 6.2 + bob, 1.6, Math.PI, 0);
        ctx.stroke();
      }
    } else if (pickup.kind === 'SHRINE') {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(sx - 4, sy + 1);
      ctx.lineTo(sx - 2.2, sy - 11);
      ctx.lineTo(sx + 2.2, sy - 11);
      ctx.lineTo(sx + 4, sy + 1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(sx, sy - 12.5 + bob * 0.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (pickup.kind === 'RELIC') {
      ctx.save();
      ctx.translate(sx, sy - 6 + bob);
      ctx.rotate(time * 0.0025);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(-4, -4, 8, 8);
      ctx.restore();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(sx, sy - 6 + bob, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (pickup.kind === 'SCROLL') {
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(sx - 4.5, sy - 7 + bob, 9, 5);
      ctx.fillStyle = col;
      ctx.fillRect(sx - 1, sy - 7 + bob, 2, 5);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(sx - 5.5, sy - 7.5 + bob, 1.5, 6);
      ctx.fillRect(sx + 4, sy - 7.5 + bob, 1.5, 6);
    }

    if (zoom >= 0.9) {
      ctx.font = 'bold 5.5px monospace';
      ctx.textAlign = 'center';
      const tag =
        pickup.kind === 'CHEST'
          ? `★${pickup.rating || 1}${isLocked ? ' LOCK' : ' CHEST'}`
          : pickup.kind === 'SHRINE'
          ? 'SHRINE'
          : pickup.kind === 'RELIC'
          ? 'RELIC'
          : 'SCROLL';
      ctx.fillStyle = 'rgba(6, 13, 24, 0.82)';
      ctx.fillText(tag, sx + 0.5, sy + 9.0);
      ctx.fillStyle = isLocked ? '#fca5a5' : col;
      ctx.fillText(tag, sx, sy + 8.5);
    }
    ctx.restore();
  };

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      ctx.fillStyle = '#060d18';
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

      const time = performance.now();
      const zoom = camera.zoom;
      const shakeX = (Math.random() - 0.5) * engine.stats.shake * 2;
      const shakeY = (Math.random() - 0.5) * engine.stats.shake * 2;
      const camX = camera.x + shakeX;
      const camY = camera.y + shakeY;
      const centerX = ctx.canvas.width / 2;
      const centerY = ctx.canvas.height / 2;

      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.scale(zoom, zoom);
      ctx.translate(-camX, -camY);

      const startRow = Math.max(0, Math.floor((camY - ctx.canvas.height / 2 / zoom) / VERT_DIST) - 3);
      const endRow = Math.min(GRID_SIZE, Math.ceil((camY + ctx.canvas.height / 2 / zoom) / VERT_DIST) + 3);
      const startCol = Math.max(0, Math.floor((camX - ctx.canvas.width / 2 / zoom) / TILE_WIDTH) - 3);
      const endCol = Math.min(GRID_SIZE, Math.ceil((camX + ctx.canvas.width / 2 / zoom) / TILE_WIDTH) + 3);

      // 1. DRAW HEX TILES & FOG OF WAR
      for (let y = startRow; y < endRow; y++) {
        for (let x = startCol; x < endCol; x++) {
          const idx = y * GRID_SIZE + x;
          const tile = engine.tiles[idx];
          if (!tile) continue;

          // Unexplored Fog of War shroud
          if (!tile.explored) {
            if (showGrid) {
              const s = hexToScreen(x, y, 0);
              drawHexPath(ctx, s.x, s.y);
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
              ctx.lineWidth = 0.6;
              ctx.stroke();
            }
            continue;
          }

          if (tile.terrain === TerrainType.VOID) {
            if (showGrid) {
              const s = hexToScreen(x, y, 0);
              drawHexPath(ctx, s.x, s.y);
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
              ctx.lineWidth = 0.7;
              ctx.stroke();
            }
            continue;
          }

          const screen = hexToScreen(x, y, tile.z);

          let color = COLORS[tile.terrain] || '#15803d';
          if (tile.terrain === TerrainType.GRASS) {
            const v = Math.floor(tile.textureVal * 22);
            if (tile.isScorched) {
              color = `rgb(${58 + v}, ${52 + Math.floor(v * 0.7)}, ${42 + Math.floor(v * 0.4)})`;
            } else {
              color = `rgb(${22 + v}, ${130 + v}, ${68 + Math.floor(v * 0.5)})`;
            }
          } else if (tile.terrain === TerrainType.FOREST) {
            const v = Math.floor(tile.textureVal * 16);
            color = tile.isScorched
              ? `rgb(${44 + v}, ${62 + v}, ${36})`
              : `rgb(${18 + v}, ${105 + v}, ${55})`;
          } else if (tile.terrain === TerrainType.WATER) {
            const wave = Math.sin(time * 0.003 + x * 0.6 + y * 0.4) * 10;
            color = `rgb(${24 + Math.floor(wave * 0.4)}, ${78 + Math.floor(wave)}, ${168 + Math.floor(wave * 1.3)})`;
          } else if (tile.terrain === TerrainType.MOUNTAIN) {
            const v = Math.floor(tile.textureVal * 26);
            color = `rgb(${75 + v}, ${84 + v}, ${98 + v})`;
          } else if (tile.terrain === TerrainType.BASE) {
            color = tile.ownerId === PLAYER_ID ? '#475569' : '#451a1a';
          }

          if (tile.z > 0) {
            ctx.fillStyle =
              tile.terrain === TerrainType.MOUNTAIN
                ? '#1e293b'
                : tile.terrain === TerrainType.BASE
                ? '#334155'
                : tile.terrain === TerrainType.WATER
                ? '#0f172a'
                : tile.isScorched
                ? '#271e18'
                : '#064e3b';
            ctx.fillRect(
              screen.x - HEX_SIZE * 0.86,
              screen.y + HEX_SIZE * 0.45,
              HEX_SIZE * 1.72,
              tile.z * ELEVATION_SCALE
            );
          }

          drawHexPath(ctx, screen.x, screen.y);
          ctx.fillStyle = color;
          ctx.fill();

          // Xbox One 2.5D bevel & terrain micro-detail
          if (tile.terrain !== TerrainType.WATER) {
            // Subtle sunlit top-left bevel highlight
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
            ctx.lineWidth = 0.8;
            ctx.stroke();

            if (!tile.isScorched && tile.terrain === TerrainType.GRASS && tile.structureType === StructureType.NONE) {
              const seed = (tile.propSeed || x * 17 + y * 31) % 7;
              if (seed < 3) {
                ctx.fillStyle = 'rgba(74, 222, 128, 0.24)';
                ctx.fillRect(screen.x - 4 + seed * 3, screen.y - 2 + (seed % 2) * 3, 1.4, 2.2);
                ctx.fillRect(screen.x - 2 + seed * 3, screen.y - 1 + (seed % 2) * 3, 1.2, 1.8);
              } else if (seed === 5) {
                ctx.fillStyle = 'rgba(253, 224, 71, 0.32)';
                ctx.fillRect(screen.x + 3, screen.y + 2, 1.3, 1.3);
              }
              if (zoom >= 1.45) {
                ctx.fillStyle = 'rgba(134, 239, 172, 0.38)';
                ctx.fillRect(screen.x + (seed - 3) * 2.1, screen.y + 2, 0.8, 2.0);
                ctx.fillRect(screen.x + (seed - 2) * 2.1, screen.y - 3, 0.8, 1.7);
                if (zoom >= 2.0 && seed % 2 === 0) {
                  ctx.fillStyle = seed === 0 ? 'rgba(253, 224, 71, 0.65)' : 'rgba(224, 242, 254, 0.65)';
                  ctx.fillRect(screen.x - 5 + seed * 2, screen.y + 3, 1.1, 1.1);
                }
              }
            } else if (tile.terrain === TerrainType.MOUNTAIN && zoom >= 1.45) {
              ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
              ctx.lineWidth = 0.8;
              ctx.beginPath();
              ctx.moveTo(screen.x - 5, screen.y + 2);
              ctx.lineTo(screen.x - 1, screen.y - 5);
              ctx.lineTo(screen.x + 5, screen.y + 1);
              ctx.stroke();
              if (zoom >= 2.0) {
                ctx.fillStyle = 'rgba(251, 191, 36, 0.45)';
                ctx.fillRect(screen.x + 1, screen.y - 2, 1.2, 1.2);
              }
            }
          }

          if (tile.terrain === TerrainType.WATER) {
            // Animated water caustic shimmer & shoreline gleam
            const rippleShift = Math.sin(time * 0.0035 + y + x * 0.5) * 3.2;
            const causticAlpha = 0.24 + 0.14 * Math.sin(time * 0.004 + x * 0.9);
            ctx.strokeStyle = `rgba(186, 230, 253, ${causticAlpha.toFixed(2)})`;
            ctx.lineWidth = 1.05;
            ctx.beginPath();
            ctx.moveTo(screen.x - 6 + rippleShift, screen.y - 2);
            ctx.lineTo(screen.x + 5 + rippleShift, screen.y - 2);
            ctx.moveTo(screen.x - 4 - rippleShift, screen.y + 3);
            ctx.lineTo(screen.x + 6 - rippleShift, screen.y + 3);
            ctx.stroke();

            // Soft foam highlight on shallow bank edge
            const leftTile = x > 0 ? engine.tiles[y * GRID_SIZE + (x - 1)] : null;
            if (leftTile && leftTile.terrain !== TerrainType.WATER && leftTile.terrain !== TerrainType.VOID) {
              ctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(screen.x - HEX_SIZE * 0.72, screen.y - 4);
              ctx.lineTo(screen.x - HEX_SIZE * 0.72, screen.y + 4);
              ctx.stroke();
            }
          }

          if (tile.z >= 2 && tile.terrain !== TerrainType.WATER) {
            drawHexPath(ctx, screen.x, screen.y, HEX_SIZE - 0.8);
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.18)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          if (tile.battleScar && tile.battleScar > 0) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
            ctx.beginPath();
            ctx.ellipse(screen.x, screen.y + 1, 7, 4, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          if (showGrid) {
            ctx.strokeStyle = 'rgba(255,255,255,0.14)';
            ctx.lineWidth = 0.6;
            ctx.stroke();
          }

          if (tile.ownerId !== 0) {
            const opacity = tile.ownerId === PLAYER_ID ? 0.22 : 0.25;
            ctx.fillStyle =
              tile.ownerId === PLAYER_ID
                ? `rgba(59, 130, 246, ${opacity})`
                : `rgba(239, 68, 68, ${opacity})`;
            drawHexPath(ctx, screen.x, screen.y);
            ctx.fill();
          }

          if (tile.terrain === TerrainType.FLAG) {
            const prog = Math.max(0, Math.min(100, tile.flagProgress ?? (tile.ownerId === PLAYER_ID ? 100 : 0)));
            const guardianAlive = Boolean(
              tile.guardianUnitId &&
                engine.units.some((u) => u.id === tile.guardianUnitId && u.health > 0)
            );
            const ringPulse = 0.65 + 0.35 * Math.sin(time * 0.006);

            // Base outpost stone plinth
            ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
            ctx.beginPath();
            ctx.ellipse(screen.x, screen.y + 1, 9.5, 5.2, 0, 0, Math.PI * 2);
            ctx.fill();

            // Outer capture ring track
            ctx.strokeStyle = guardianAlive
              ? `rgba(239, 68, 68, ${0.45 + ringPulse * 0.35})`
              : tile.flagClaimed
              ? 'rgba(251, 191, 36, 0.65)'
              : 'rgba(148, 163, 184, 0.45)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.ellipse(screen.x, screen.y + 1, 9.5, 5.2, 0, 0, Math.PI * 2);
            ctx.stroke();

            // Active capture progress arc
            if (prog > 0) {
              ctx.strokeStyle =
                tile.flagClaimed || tile.ownerId === PLAYER_ID
                  ? '#fbbf24'
                  : tile.flagContestedBy === AI_ID
                  ? '#ef4444'
                  : '#38bdf8';
              ctx.lineWidth = 2.1;
              ctx.beginPath();
              ctx.ellipse(
                screen.x,
                screen.y + 1,
                9.5,
                5.2,
                0,
                -Math.PI / 2,
                -Math.PI / 2 + (Math.PI * 2 * prog) / 100
              );
              ctx.stroke();
            }

            // Pole & pennant
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(screen.x - 1, screen.y - 18, 2, 18);
            ctx.fillStyle =
              tile.ownerId === PLAYER_ID
                ? '#3b82f6'
                : tile.ownerId === AI_ID
                ? '#ef4444'
                : '#fbbf24';
            ctx.beginPath();
            ctx.moveTo(screen.x + 1, screen.y - 18);
            ctx.lineTo(screen.x + 11, screen.y - 14);
            ctx.lineTo(screen.x + 1, screen.y - 10);
            ctx.closePath();
            ctx.fill();

            if (!tile.flagClaimed && tile.explored) {
              ctx.font = 'bold 6.5px monospace';
              ctx.textAlign = 'center';
              ctx.fillStyle = guardianAlive ? '#fca5a5' : prog > 0 ? '#7dd3fc' : '#fde68a';
              ctx.fillText(
                guardianAlive ? 'GUARDED' : prog > 0 ? `${Math.round(prog)}%` : 'FLAG',
                screen.x,
                screen.y + 10
              );
            }
          }

          // Layered curved roads, cobbled plazas, & engineered river bridges
          if (tile.roadEdgeMask) {
            const isRiverBridge = x === 27 && (y === 30 || y === 19 || y === 41);
            drawHexRoads(
              ctx,
              screen.x,
              screen.y,
              tile.roadEdgeMask,
              engine.stats.castleLevel,
              tile.terrain === TerrainType.BASE,
              tile.roadTier || 0,
              time,
              engine.stats.weather,
              zoom,
              isRiverBridge
            );
          }

          // Structures (BuildingAtlas extracted Warcraft II sprites + linked wall tiles + crisp fallback primitives)
          if (tile.structureType !== StructureType.NONE) {
            const wallMask = tile.wallLinkMask || 0;
            if (wallMask > 0) {
              const isOrcWall = tile.ownerId === AI_ID;
              ctx.save();
              ctx.lineCap = 'round';
              for (let e = 0; e < 6; e++) {
                if (!((wallMask >> e) & 1)) continue;
                const a0 = (Math.PI / 180) * (30 + 60 * e);
                const a1 = (Math.PI / 180) * (30 + 60 * ((e + 1) % 6));
                const mx = screen.x + ((Math.cos(a0) + Math.cos(a1)) * 0.5) * HEX_SIZE;
                const my = screen.y + ((Math.sin(a0) + Math.sin(a1)) * 0.5) * HEX_SIZE;
                ctx.strokeStyle = isOrcWall ? '#451a1a' : '#334155';
                ctx.lineWidth = 3.8;
                ctx.beginPath();
                ctx.moveTo(screen.x, screen.y - 1);
                ctx.lineTo(mx, my - 1);
                ctx.stroke();

                ctx.strokeStyle = isOrcWall ? '#dc2626' : '#94a3b8';
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.moveTo(screen.x, screen.y - 1);
                ctx.lineTo(mx, my - 1);
                ctx.stroke();
              }
              ctx.restore();
            }

            let linkCount = 0;
            for (let e = 0; e < 6; e++) {
              if ((wallMask >> e) & 1) linkCount++;
            }

            const wallTileSprite =
              tile.structureType === StructureType.STONE_WALL
                ? buildingAtlas.getWallTile(
                    tile.ownerId === AI_ID,
                    (tile.gateEdgeMask || 0) > 0
                      ? 'GATE'
                      : linkCount === 0
                      ? 'TOWER'
                      : linkCount >= 2
                      ? 'CORNER'
                      : 'STRAIGHT'
                  )
                : null;

            const cityHere =
              tile.structureType === StructureType.CASTLE
                ? engine.stats.cities?.find((c) => c.x === tile.x && c.y === tile.y)
                : undefined;
            const cityLevelHere = cityHere ? cityHere.level : engine.stats.castleLevel;

            const structTier =
              tile.structureType === StructureType.CASTLE
                ? cityLevelHere
                : tile.structureType === StructureType.ENEMY_KEEP
                ? engine.stats.enemyTier || 1
                : tile.structureType === StructureType.TOWER
                ? engine.stats.castleLevel
                : 1;

            // Additive emissive glow halo for Major Keeps & Forges
            if (
              !tile.underConstruction &&
              (tile.structureType === StructureType.CASTLE ||
                tile.structureType === StructureType.BLACKSMITH ||
                tile.structureType === StructureType.ENEMY_FORGE)
            ) {
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              const gRad = tile.structureType === StructureType.CASTLE ? 18 : 13;
              const gCol =
                tile.structureType === StructureType.CASTLE
                  ? cityLevelHere >= 4
                    ? 'rgba(251, 191, 36, 0.24)'
                    : 'rgba(56, 189, 248, 0.18)'
                  : 'rgba(249, 115, 22, 0.25)';
              const gGrad = ctx.createRadialGradient(screen.x, screen.y - 4, 1, screen.x, screen.y - 4, gRad);
              gGrad.addColorStop(0, gCol);
              gGrad.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = gGrad;
              ctx.beginPath();
              ctx.arc(screen.x, screen.y - 4, gRad, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }

            const sprite =
              wallTileSprite ||
              buildingAtlas.getBuildingSprite(
                tile.structureType,
                structTier,
                Boolean(tile.underConstruction)
              );

            if (sprite && tile.structureType !== StructureType.CASTLE) {
              const isMajor =
                tile.structureType === StructureType.ENEMY_KEEP;
              const isMedium =
                tile.structureType === StructureType.BARRACKS ||
                tile.structureType === StructureType.ENEMY_BARRACKS ||
                tile.structureType === StructureType.ENEMY_OUTPOST ||
                tile.structureType === StructureType.STABLES ||
                tile.structureType === StructureType.BLACKSMITH ||
                tile.structureType === StructureType.WORKSHOP;
              const drawSize = isMajor ? 22 : isMedium ? 18 : 16;

              ctx.save();
              ctx.fillStyle = 'rgba(0,0,0,0.38)';
              ctx.beginPath();
              ctx.ellipse(
                screen.x,
                screen.y + 1.5,
                drawSize * 0.36,
                drawSize * 0.16,
                0,
                0,
                Math.PI * 2
              );
              ctx.fill();
              if (tile.underConstruction) {
                ctx.globalAlpha = 0.78;
              }
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(
                sprite,
                screen.x - drawSize / 2,
                screen.y - drawSize * 0.62,
                drawSize,
                drawSize
              );
              ctx.restore();
            } else if (tile.structureType === StructureType.CASTLE) {
              ctx.save();
              if (tile.underConstruction) ctx.globalAlpha = 0.72;
              const charterCol = cityHere?.charter ? CITY_CHARTER_META[cityHere.charter]?.color : undefined;
              drawCastle(ctx, screen.x, screen.y, PLAYER_ID, cityLevelHere, time, zoom, charterCol);
              ctx.restore();
            } else if (tile.structureType === StructureType.ENEMY_KEEP) {
              drawCastle(ctx, screen.x, screen.y, AI_ID, engine.stats.enemyTier || 1, time, zoom);
            } else {
              ctx.save();
              ctx.translate(screen.x, screen.y);
              ctx.scale(0.55, 0.55);
              ctx.translate(-screen.x, -screen.y);

              if (tile.structureType === StructureType.ENEMY_BARRACKS) {
                ctx.fillStyle = '#450a0a';
                ctx.fillRect(screen.x - 9, screen.y - 12, 18, 12);
                ctx.fillStyle = '#dc2626';
                ctx.fillRect(screen.x - 10, screen.y - 15, 20, 4);
                ctx.fillStyle = '#1e293b';
                ctx.fillRect(screen.x - 3, screen.y - 7, 6, 7);
              } else if (tile.structureType === StructureType.ENEMY_OUTPOST) {
                ctx.fillStyle = '#78350f';
                ctx.fillRect(screen.x - 10, screen.y - 7, 2, 7);
                ctx.fillRect(screen.x + 8, screen.y - 7, 2, 7);
                ctx.fillStyle = '#7f1d1d';
                ctx.beginPath();
                ctx.moveTo(screen.x - 9, screen.y - 2);
                ctx.lineTo(screen.x + 9, screen.y - 2);
                ctx.lineTo(screen.x, screen.y - 16);
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = '#ef4444';
                ctx.fillRect(screen.x - 1, screen.y - 22, 2, 7);
                ctx.fillRect(screen.x + 1, screen.y - 22, 6, 4);
              } else if (tile.structureType === StructureType.ENEMY_FARM) {
                ctx.fillStyle = '#572515';
                ctx.beginPath();
                ctx.arc(screen.x, screen.y - 2, 8, Math.PI, 0);
                ctx.fill();
                ctx.fillStyle = '#1c1917';
                ctx.fillRect(screen.x - 2, screen.y - 6, 4, 6);
                ctx.fillStyle = '#e7e5e4';
                ctx.fillRect(screen.x - 8, screen.y - 9, 2, 4);
                ctx.fillRect(screen.x + 6, screen.y - 9, 2, 4);
              } else if (tile.structureType === StructureType.ENEMY_TOWER) {
                ctx.fillStyle = '#292524';
                ctx.fillRect(screen.x - 5, screen.y - 20, 10, 20);
                ctx.fillStyle = '#7f1d1d';
                ctx.fillRect(screen.x - 7, screen.y - 23, 14, 4);
                ctx.fillStyle = '#f97316';
                ctx.beginPath();
                ctx.arc(screen.x, screen.y - 26, 3, 0, Math.PI * 2);
                ctx.fill();
              } else if (tile.structureType === StructureType.ENEMY_FORGE) {
                ctx.fillStyle = '#1c1917';
                ctx.fillRect(screen.x - 9, screen.y - 12, 18, 12);
                ctx.fillStyle = '#991b1b';
                ctx.fillRect(screen.x - 10, screen.y - 15, 20, 4);
                ctx.fillStyle = '#f97316';
                ctx.fillRect(screen.x - 4, screen.y - 7, 8, 5);
                ctx.fillStyle = '#fef08a';
                ctx.fillRect(screen.x - 2, screen.y - 6, 4, 2);
              } else {
                ctx.save();
                if (tile.underConstruction) {
                  ctx.globalAlpha = 0.55;
                }
                if (tile.structureType === StructureType.STORAGE_DEPOT) {
                  ctx.fillStyle = '#78350f';
                  ctx.fillRect(screen.x - 7, screen.y - 10, 14, 10);
                  ctx.fillStyle = '#b45309';
                  ctx.beginPath();
                  ctx.moveTo(screen.x - 9, screen.y - 10);
                  ctx.lineTo(screen.x + 9, screen.y - 10);
                  ctx.lineTo(screen.x, screen.y - 18);
                  ctx.closePath();
                  ctx.fill();
                  ctx.fillStyle = '#fbbf24';
                  ctx.fillRect(screen.x - 2, screen.y - 6, 4, 6);
                } else if (tile.structureType === StructureType.TOWER) {
                  ctx.fillStyle = '#475569';
                  ctx.fillRect(screen.x - 5, screen.y - 20, 10, 20);
                  ctx.fillStyle = '#94a3b8';
                  ctx.fillRect(screen.x - 7, screen.y - 23, 14, 4);
                  ctx.fillStyle = '#3b82f6';
                  ctx.fillRect(screen.x - 2, screen.y - 27, 4, 4);
                } else if (tile.structureType === StructureType.WORKSHOP) {
                  ctx.fillStyle = '#7c2d12';
                  ctx.fillRect(screen.x - 8, screen.y - 12, 16, 12);
                  ctx.fillStyle = '#d97706';
                  ctx.fillRect(screen.x - 9, screen.y - 15, 18, 4);
                  ctx.fillStyle = '#fbbf24';
                  ctx.fillRect(screen.x - 2, screen.y - 9, 5, 5);
                } else if (tile.structureType === StructureType.BARRACKS) {
                  ctx.fillStyle = '#334155';
                  ctx.fillRect(screen.x - 9, screen.y - 12, 18, 12);
                  ctx.fillStyle = '#2563eb';
                  ctx.fillRect(screen.x - 9, screen.y - 15, 18, 4);
                  ctx.fillStyle = '#e2e8f0';
                  ctx.fillRect(screen.x - 3, screen.y - 7, 6, 7);
                } else if (tile.structureType === StructureType.LUMBER_MILL) {
                  ctx.fillStyle = '#78350f';
                  ctx.fillRect(screen.x - 8, screen.y - 11, 16, 11);
                  ctx.fillStyle = '#92400e';
                  ctx.beginPath();
                  ctx.moveTo(screen.x - 10, screen.y - 11);
                  ctx.lineTo(screen.x + 10, screen.y - 11);
                  ctx.lineTo(screen.x, screen.y - 18);
                  ctx.closePath();
                  ctx.fill();
                  ctx.fillStyle = '#d97706';
                  ctx.fillRect(screen.x - 9, screen.y - 3, 6, 3);
                  ctx.fillStyle = '#cbd5e1';
                  ctx.beginPath();
                  ctx.arc(screen.x + 6, screen.y - 4, 3.5, 0, Math.PI * 2);
                  ctx.fill();
                  ctx.fillStyle = '#f59e0b';
                  ctx.fillRect(screen.x + 5, screen.y - 5, 2, 2);
                } else if (tile.structureType === StructureType.BLACKSMITH) {
                  ctx.fillStyle = '#334155';
                  ctx.fillRect(screen.x - 9, screen.y - 12, 18, 12);
                  ctx.fillStyle = '#1e293b';
                  ctx.fillRect(screen.x + 3, screen.y - 20, 4, 8);
                  ctx.fillStyle = '#64748b';
                  ctx.fillRect(screen.x - 10, screen.y - 15, 16, 4);
                  ctx.fillStyle = '#f97316';
                  ctx.fillRect(screen.x - 5, screen.y - 7, 6, 5);
                  ctx.fillStyle = '#fde047';
                  ctx.fillRect(screen.x - 4, screen.y - 5, 4, 2);
                } else if (tile.structureType === StructureType.STABLES) {
                  ctx.fillStyle = '#713f12';
                  ctx.fillRect(screen.x - 9, screen.y - 10, 18, 10);
                  ctx.fillStyle = '#a16207';
                  ctx.beginPath();
                  ctx.moveTo(screen.x - 10, screen.y - 10);
                  ctx.lineTo(screen.x + 10, screen.y - 10);
                  ctx.lineTo(screen.x, screen.y - 17);
                  ctx.closePath();
                  ctx.fill();
                  ctx.fillStyle = '#eab308';
                  ctx.fillRect(screen.x + 4, screen.y - 5, 5, 5);
                  ctx.fillStyle = '#3b82f6';
                  ctx.fillRect(screen.x - 1, screen.y - 23, 2, 6);
                  ctx.fillRect(screen.x + 1, screen.y - 23, 5, 3);
                } else if (tile.structureType === StructureType.STONE_WALL) {
                  ctx.fillStyle = '#475569';
                  ctx.fillRect(screen.x - 12, screen.y - 9, 24, 9);
                  ctx.fillStyle = '#94a3b8';
                  ctx.fillRect(screen.x - 12, screen.y - 12, 5, 3);
                  ctx.fillRect(screen.x - 3, screen.y - 12, 6, 3);
                  ctx.fillRect(screen.x + 7, screen.y - 12, 5, 3);
                  ctx.fillStyle = '#1e293b';
                  ctx.fillRect(screen.x - 6, screen.y - 6, 2, 2);
                  ctx.fillRect(screen.x + 4, screen.y - 6, 2, 2);
                }
                ctx.restore();
              }

              ctx.restore();
            }

            // Internal Keep Operations visual overlays + Per-City Nameplate & HP Bar
            if (tile.structureType === StructureType.CASTLE) {
              const cityPlaque = engine.stats.cities?.find((c) => c.x === tile.x && c.y === tile.y);
              const isSelectedCity = cityPlaque && engine.stats.activeCityId === cityPlaque.id;
              const ops = engine.stats.castleOps;
              if (ops.citadelBeacon) {
                const pulse = 0.25 + 0.14 * Math.sin(time * 0.005);
                ctx.strokeStyle = `rgba(251, 191, 36, ${pulse.toFixed(2)})`;
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.arc(screen.x, screen.y - 4, 11.5, 0, Math.PI * 2);
                ctx.stroke();
              }
              const windowOffsets: { slot: CastleWindowSlot; dx: number; dy: number }[] = [
                { slot: 'NORTH', dx: 0, dy: -8 },
                { slot: 'EAST', dx: 8, dy: 0 },
                { slot: 'SOUTH', dx: 0, dy: 6 },
                { slot: 'WEST', dx: -8, dy: 0 },
              ];
              for (const wSlot of windowOffsets) {
                const lvl = ops.windows[wSlot.slot] || 0;
                if (lvl <= 0) continue;
                const wx = screen.x + wSlot.dx;
                const wy = screen.y + wSlot.dy;
                ctx.fillStyle = '#0f172a';
                ctx.fillRect(wx - 2.2, wy - 2.2, 4.4, 4.4);
                ctx.fillStyle = lvl >= 2 ? '#fbbf24' : '#38bdf8';
                ctx.fillRect(wx - 1.4, wy - 1.4, 2.8, 2.8);
                if (time - (ops.windowLastFire[wSlot.slot] || 0) < 160) {
                  ctx.fillStyle = '#fef08a';
                  ctx.beginPath();
                  ctx.arc(wx, wy, 2.8, 0, Math.PI * 2);
                  ctx.fill();
                }
              }

              if (tile.underConstruction) {
                ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
                ctx.fillRect(screen.x - 10, screen.y - 22, 20, 2.8);
                ctx.fillStyle = '#fbbf24';
                ctx.fillRect(screen.x - 10, screen.y - 22, 20 * (tile.constructionProgress || 0), 2.8);
              } else if (cityPlaque) {
                const cHp = cityPlaque.health;
                const cMax = cityPlaque.maxHealth;
                if (cHp < cMax || isSelectedCity) {
                  ctx.fillStyle = 'rgba(0,0,0,0.82)';
                  ctx.fillRect(screen.x - 11, screen.y - 22, 22, 2.6);
                  ctx.fillStyle = cHp / Math.max(1, cMax) > 0.45 ? '#38bdf8' : '#ef4444';
                  ctx.fillRect(screen.x - 11, screen.y - 22, 22 * Math.max(0, cHp / Math.max(1, cMax)), 2.6);
                }
                if (zoom >= 0.85) {
                  const tag = `${cityPlaque.isCapital ? '★ ' : ''}${cityPlaque.name} T${cityPlaque.level}`;
                  ctx.font = 'bold 5.8px monospace';
                  ctx.textAlign = 'center';
                  ctx.fillStyle = 'rgba(6, 13, 24, 0.85)';
                  ctx.fillText(tag, screen.x + 0.5, screen.y - 24.5);
                  ctx.fillStyle = isSelectedCity ? '#fde047' : '#e2e8f0';
                  ctx.fillText(tag, screen.x, screen.y - 25);
                }
              }
            }

            // Finer domestic details: chimney smoke wisps, spinning Lumber Mill saw, fluttering banners
            if (!tile.underConstruction) {
              const hasSmoke =
                tile.structureType === StructureType.CASTLE ||
                tile.structureType === StructureType.BLACKSMITH ||
                tile.structureType === StructureType.WORKSHOP ||
                tile.structureType === StructureType.ENEMY_FORGE;
              if (hasSmoke) {
                const isForge =
                  tile.structureType === StructureType.BLACKSMITH ||
                  tile.structureType === StructureType.ENEMY_FORGE;
                const phase = (time * 0.0014 + tile.x * 0.37) % 1;
                for (let p = 0; p < 2; p++) {
                  const t = (phase + p * 0.5) % 1;
                  const driftX = Math.sin(time * 0.003 + p * 2.1) * 1.8;
                  ctx.fillStyle = isForge ? 'rgba(203, 213, 225, 0.35)' : 'rgba(226, 232, 240, 0.28)';
                  ctx.globalAlpha = Math.max(0, 1 - t);
                  ctx.beginPath();
                  ctx.arc(screen.x + 3 + driftX, screen.y - 10 - t * 9, 1.4 + t * 1.6, 0, Math.PI * 2);
                  ctx.fill();
                }
                ctx.globalAlpha = 1;
              }
              if (tile.structureType === StructureType.LUMBER_MILL) {
                ctx.save();
                ctx.translate(screen.x + 5.2, screen.y - 2.2);
                ctx.rotate(time * 0.007);
                ctx.strokeStyle = '#cbd5e1';
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
                ctx.stroke();
                ctx.fillStyle = '#fbbf24';
                ctx.fillRect(-0.8, -0.8, 1.6, 1.6);
                ctx.restore();
              }
              if (
                tile.structureType === StructureType.BARRACKS ||
                tile.structureType === StructureType.STABLES
              ) {
                const wave = Math.sin(time * 0.007 + tile.x) * 1.2;
                ctx.fillStyle = '#3b82f6';
                ctx.beginPath();
                ctx.moveTo(screen.x - 1, screen.y - 12);
                ctx.lineTo(screen.x + 4, screen.y - 10.5 + wave);
                ctx.lineTo(screen.x - 1, screen.y - 9);
                ctx.closePath();
                ctx.fill();
              }
              // Real flickering flames on Keep braziers, Blacksmith forges & Orc fire pits
              if (tile.structureType === StructureType.CASTLE) {
                drawFlameTongue(ctx, screen.x - 6, screen.y + 1, 0.34, time * 0.012 + tile.x, 5);
                drawFlameTongue(ctx, screen.x + 6, screen.y + 1, 0.34, time * 0.013 + tile.y, 5);
              } else if (
                tile.structureType === StructureType.BLACKSMITH ||
                tile.structureType === StructureType.ENEMY_FORGE ||
                tile.structureType === StructureType.ENEMY_TOWER
              ) {
                drawFlameTongue(ctx, screen.x - 1, screen.y - 3, 0.45, time * 0.014 + tile.x, 7);
              }
            }

            // Live Flames on heavily damaged buildings (< 50% HP)
            if (
              !tile.underConstruction &&
              tile.visible &&
              tile.structureHealth !== undefined &&
              tile.structureMaxHealth &&
              tile.structureHealth < tile.structureMaxHealth * 0.5
            ) {
              drawFlameTongue(ctx, screen.x - 3, screen.y - 5, 0.58, time * 0.015 + tile.x, 9);
              drawFlameTongue(ctx, screen.x + 3.5, screen.y - 7, 0.46, time * 0.018 + tile.y, 6);
            }

            // Structure HP / construction bars rendered cleanly on top
            if (tile.structureType === StructureType.ENEMY_KEEP && tile.visible) {
              ctx.fillStyle = 'rgba(0,0,0,0.75)';
              ctx.fillRect(screen.x - 10, screen.y - 18, 20, 2.5);
              ctx.fillStyle = '#ef4444';
              ctx.fillRect(
                screen.x - 10,
                screen.y - 18,
                20 * Math.max(0, engine.stats.enemyBaseHealth / engine.stats.maxEnemyBaseHealth),
                2.5
              );
            } else if (tile.ownerId === AI_ID) {
              if (
                tile.visible &&
                tile.structureHealth !== undefined &&
                tile.structureMaxHealth &&
                tile.structureHealth < tile.structureMaxHealth
              ) {
                ctx.fillStyle = 'rgba(0,0,0,0.75)';
                ctx.fillRect(screen.x - 7, screen.y - 15, 14, 2);
                ctx.fillStyle = '#ef4444';
                ctx.fillRect(
                  screen.x - 7,
                  screen.y - 15,
                  14 * Math.max(0, tile.structureHealth / tile.structureMaxHealth),
                  2
                );
              }
            } else if (tile.structureType !== StructureType.CASTLE) {
              if (tile.underConstruction) {
                ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
                ctx.fillRect(screen.x - 7, screen.y - 15, 14, 2.5);
                ctx.fillStyle = '#fbbf24';
                ctx.fillRect(screen.x - 7, screen.y - 15, 14 * (tile.constructionProgress || 0), 2.5);
              } else if (
                tile.structureHealth !== undefined &&
                tile.structureMaxHealth &&
                tile.structureHealth < tile.structureMaxHealth
              ) {
                ctx.fillStyle = 'rgba(0,0,0,0.75)';
                ctx.fillRect(screen.x - 7, screen.y - 15, 14, 2);
                ctx.fillStyle = '#22c55e';
                ctx.fillRect(
                  screen.x - 7,
                  screen.y - 15,
                  14 * Math.max(0, tile.structureHealth / tile.structureMaxHealth),
                  2
                );
              }
            }
          }

          // Resource Nodes (Super Minerals Sacred Geometry + Standard Nodes scaled +20%)
          if (tile.resourceAmount > 0) {
            if (tile.isSuperMineral) {
              drawSacredGeometryMineral(ctx, screen.x, screen.y, tile, time, zoom);
            } else {
              ctx.save();
              ctx.translate(screen.x, screen.y);
              ctx.scale(0.70, 0.70);
              ctx.translate(-screen.x, -screen.y);
              if (tile.resourceType === ResourceType.WOOD) {
                ctx.fillStyle = '#78350f';
                ctx.fillRect(screen.x - 1, screen.y - 4, 2, 5);
                ctx.fillStyle = '#065f46';
                ctx.beginPath();
                ctx.moveTo(screen.x, screen.y - 19);
                ctx.lineTo(screen.x + 7, screen.y - 4);
                ctx.lineTo(screen.x - 7, screen.y - 4);
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = '#10b981';
                ctx.beginPath();
                ctx.moveTo(screen.x, screen.y - 22);
                ctx.lineTo(screen.x + 5, screen.y - 11);
                ctx.lineTo(screen.x - 5, screen.y - 11);
                ctx.closePath();
                ctx.fill();
                if (zoom >= 1.45) {
                  ctx.strokeStyle = '#6ee7b7';
                  ctx.lineWidth = 0.7;
                  ctx.beginPath();
                  ctx.moveTo(screen.x, screen.y - 22);
                  ctx.lineTo(screen.x - 3, screen.y - 14);
                  ctx.moveTo(screen.x - 1, screen.y - 11);
                  ctx.lineTo(screen.x - 4.5, screen.y - 5);
                  ctx.stroke();
                }
              } else if (tile.resourceType === ResourceType.IRON) {
                ctx.fillStyle = '#cbd5e1';
                ctx.beginPath();
                ctx.moveTo(screen.x - 6, screen.y + 1);
                ctx.lineTo(screen.x - 2, screen.y - 8);
                ctx.lineTo(screen.x + 4, screen.y - 6);
                ctx.lineTo(screen.x + 7, screen.y + 1);
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = '#60a5fa';
                ctx.fillRect(screen.x - 2, screen.y - 5, 3, 3);
                if (zoom >= 1.45) {
                  ctx.fillStyle = '#e0f2fe';
                  ctx.fillRect(screen.x - 2, screen.y - 6, 1.5, 1.5);
                }
              } else if (tile.resourceType === ResourceType.COAL) {
                ctx.fillStyle = '#0f172a';
                ctx.beginPath();
                ctx.moveTo(screen.x - 6, screen.y + 2);
                ctx.lineTo(screen.x - 3, screen.y - 7);
                ctx.lineTo(screen.x + 3, screen.y - 8);
                ctx.lineTo(screen.x + 6, screen.y + 2);
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = '#f97316';
                ctx.fillRect(screen.x - 1, screen.y - 4, 2, 2);
              } else if (tile.resourceType === ResourceType.GOLD) {
                ctx.fillStyle = '#f59e0b';
                ctx.beginPath();
                ctx.arc(screen.x - 2, screen.y - 2, 4, 0, Math.PI * 2);
                ctx.arc(screen.x + 3, screen.y, 3.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#fef08a';
                ctx.fillRect(screen.x - 3, screen.y - 4, 2, 2);
                if (zoom >= 1.45) {
                  ctx.fillStyle = '#ffffff';
                  ctx.fillRect(screen.x + 2, screen.y - 2, 1.4, 1.4);
                }
              }
              ctx.restore();
            }
          }

          // Procedural low-profile edge props around completed friendly buildings
          if (
            tile.ownerId === PLAYER_ID &&
            tile.structureType !== StructureType.NONE &&
            !tile.underConstruction
          ) {
            drawSettlementProps(ctx, screen.x, screen.y, tile.structureType, tile.propSeed || 0);
          }

          // Settlement outer perimeter fences, gates, reinforced palisades, stone walls & tower inserts
          if (
            tile.ownerId === PLAYER_ID &&
            (tile.outerEdgeMask || 0) > 0 &&
            (tile.perimeterHealth || 0) > 0
          ) {
            drawPerimeterDefenses(
              ctx,
              screen.x,
              screen.y,
              tile.outerEdgeMask || 0,
              tile.gateEdgeMask || 0,
              tile.perimeterDefenseLevel || 1,
              tile.towerInsertLevel || 0,
              tile.perimeterHealth || 0,
              tile.perimeterMaxHealth || 120,
              Boolean(tile.towerInsertLastFire && time - tile.towerInsertLastFire < 180),
              engine.stats.castleOps.gateLockdown
            );
          }

          // Mechanical Traps
          if (tile.trapType && tile.trapType !== 'NONE') {
            drawMechanicalTrap(ctx, screen.x, screen.y, tile, time);
          }

          // HOMM-Style Overworld Pickups (Chests, Shrines, Relics, Tactical Scrolls)
          if (tile.pickup) {
            const pickupLocked = Boolean(
              tile.pickup.guardedByUnitId &&
                engine.units.some((u) => u.id === tile.pickup!.guardedByUnitId && u.health > 0)
            );
            drawMapPickup(ctx, screen.x, screen.y, tile.pickup, time, tile.visible, zoom, pickupLocked);
          }

          // Explored-but-out-of-sight Fog tint
          if (!tile.visible) {
            drawHexPath(ctx, screen.x, screen.y);
            ctx.fillStyle = 'rgba(6, 13, 24, 0.52)';
            ctx.fill();
          }
        }
      }

      // 1b. HOVER / CASTLE PLACEMENT / BUILD / TRAP GHOST PREVIEW
      const hover = hoverHexRef.current;
      if (hover && hover.x >= 0 && hover.x < GRID_SIZE && hover.y >= 0 && hover.y < GRID_SIZE) {
        const hTile = engine.tiles[hover.y * GRID_SIZE + hover.x];
        if (hTile) {
          if (engine.stats.phase === GamePhase.PLACE_CASTLE) {
            const valid = engine.canPlaceCastle(hover.x, hover.y);
            const previewHexes = [{ x: hover.x, y: hover.y }, ...getHexNeighbors(hover.x, hover.y)];
            previewHexes.forEach((ph) => {
              if (ph.x >= 0 && ph.x < GRID_SIZE && ph.y >= 0 && ph.y < GRID_SIZE) {
                const pt = engine.tiles[ph.y * GRID_SIZE + ph.x];
                const ps = hexToScreen(ph.x, ph.y, pt ? pt.z : 1);
                drawHexPath(ctx, ps.x, ps.y, HEX_SIZE - 1);
                ctx.fillStyle = valid ? 'rgba(34, 197, 94, 0.35)' : 'rgba(239, 68, 68, 0.35)';
                ctx.fill();
                ctx.strokeStyle = valid ? '#4ade80' : '#f87171';
                ctx.lineWidth = 1.5;
                ctx.stroke();
              }
            });
          } else if (buildMode !== StructureType.NONE) {
            const valid = engine.canBuildAt(hover.x, hover.y, buildMode);
            if (buildMode === StructureType.CASTLE) {
              const previewHexes = [{ x: hover.x, y: hover.y }, ...getHexNeighbors(hover.x, hover.y)];
              previewHexes.forEach((ph, pidx) => {
                if (ph.x < 0 || ph.x >= GRID_SIZE || ph.y < 0 || ph.y >= GRID_SIZE) return;
                const pt = engine.tiles[ph.y * GRID_SIZE + ph.x];
                const ps = hexToScreen(ph.x, ph.y, pt ? pt.z : 1);
                drawHexPath(ctx, ps.x, ps.y, HEX_SIZE - 1);
                ctx.fillStyle = valid
                  ? pidx === 0
                    ? 'rgba(251, 191, 36, 0.42)'
                    : 'rgba(34, 197, 94, 0.24)'
                  : 'rgba(239, 68, 68, 0.34)';
                ctx.fill();
                ctx.strokeStyle = valid ? (pidx === 0 ? '#fbbf24' : '#4ade80') : '#f87171';
                ctx.lineWidth = pidx === 0 ? 2 : 1.1;
                ctx.stroke();
              });
            } else {
              const ps = hexToScreen(hover.x, hover.y, hTile.z);
              drawHexPath(ctx, ps.x, ps.y, HEX_SIZE - 1);
              ctx.fillStyle = valid ? 'rgba(34, 197, 94, 0.42)' : 'rgba(239, 68, 68, 0.42)';
              ctx.fill();
              ctx.strokeStyle = valid ? '#4ade80' : '#f87171';
              ctx.lineWidth = 2;
              ctx.stroke();
            }
          } else if (trapMode !== 'NONE') {
            const valid = engine.canPlaceTrapAt(hover.x, hover.y, trapMode);
            const ps = hexToScreen(hover.x, hover.y, hTile.z);
            const trapDef = TRAP_DEFINITIONS[trapMode];
            drawHexPath(ctx, ps.x, ps.y, HEX_SIZE - 1);
            ctx.fillStyle = valid ? 'rgba(56, 189, 248, 0.32)' : 'rgba(239, 68, 68, 0.38)';
            ctx.fill();
            ctx.strokeStyle = valid ? trapDef.color : '#f87171';
            ctx.lineWidth = 1.8;
            ctx.stroke();
            if (trapDef.aoeRadius > 1.0) {
              ctx.strokeStyle = valid ? 'rgba(249, 115, 22, 0.45)' : 'rgba(239, 68, 68, 0.3)';
              ctx.lineWidth = 1;
              ctx.setLineDash([3, 3]);
              ctx.beginPath();
              ctx.arc(ps.x, ps.y, trapDef.aoeRadius * TILE_WIDTH * 0.75, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
            }
          } else if (hTile.explored && hTile.terrain !== TerrainType.VOID) {
            const ps = hexToScreen(hover.x, hover.y, hTile.z);
            drawHexPath(ctx, ps.x, ps.y, HEX_SIZE - 1);
            if (commandMode === 'ATTACK_MOVE' || commandMode === 'RALLY_ALL') {
              ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
              ctx.fill();
              ctx.strokeStyle = '#ef4444';
              ctx.lineWidth = 1.8;
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(ps.x - 6, ps.y);
              ctx.lineTo(ps.x + 6, ps.y);
              ctx.moveTo(ps.x, ps.y - 6);
              ctx.lineTo(ps.x, ps.y + 6);
              ctx.stroke();
            } else {
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
              ctx.lineWidth = 1.2;
              ctx.stroke();

              // Hero Hover Path Preview with Stamina Reachability Indicators
              const selHero = selectedUnitId
                ? engine.units.find((u) => u.id === selectedUnitId && u.type === UnitType.HERO)
                : undefined;
              if (selHero && hTile.terrain !== TerrainType.WATER) {
                const hx = Math.round(selHero.x);
                const hy = Math.round(selHero.y);
                const key = `${hx},${hy}->${hover.x},${hover.y}`;
                if (hoverPathCacheRef.current.key !== key) {
                  hoverPathCacheRef.current = {
                    key,
                    path: findPath(hx, hy, hover.x, hover.y, engine.tiles, false, PLAYER_ID),
                  };
                }
                const previewPath = hoverPathCacheRef.current.path;
                if (previewPath.length > 0) {
                  const sprintHexBudget = Math.floor(
                    (engine.stats.hero?.stamina || 0) / HERO_CONFIG.staminaCostPerHex
                  );
                  const stanceColor =
                    HERO_STANCE_META[engine.stats.hero?.stance || 'ESCORT']?.color || '#2dd4bf';
                  previewPath.forEach((step, idx) => {
                    const st = engine.tiles[step.y * GRID_SIZE + step.x];
                    const sp = hexToScreen(step.x, step.y, st ? st.z : 1);
                    const withinStamina = idx < sprintHexBudget;
                    ctx.save();
                    ctx.fillStyle = withinStamina ? stanceColor : 'rgba(148, 163, 184, 0.55)';
                    ctx.beginPath();
                    ctx.arc(sp.x, sp.y, idx === previewPath.length - 1 ? 3.2 : 1.9, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                  });
                }
              }
            }
          }
        }
      }

      // 1c. REAL GROUND FIRE PATCHES (Meteor Rain, Fire Mines, T3+ Catapults, Wyrm Fire)
      if (engine.firePatches && engine.firePatches.length > 0) {
        engine.firePatches.forEach((fp) => {
          const ft = engine.tiles[Math.round(fp.y) * GRID_SIZE + Math.round(fp.x)];
          if (!ft || (!ft.visible && ft.ownerId !== PLAYER_ID)) return;
          const pos = hexToScreen(fp.x, fp.y, ft.z);
          const fade = Math.min(1, fp.life / 850);
          ctx.save();
          ctx.globalAlpha = fade;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const grad = ctx.createRadialGradient(pos.x, pos.y, 1, pos.x, pos.y, fp.radius * 12);
          grad.addColorStop(0, 'rgba(251, 146, 60, 0.48)');
          grad.addColorStop(0.55, 'rgba(234, 88, 12, 0.24)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, fp.radius * 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          const flameCount = 5;
          for (let f = 0; f < flameCount; f++) {
            const ang = (f / flameCount) * Math.PI * 2 + fp.id * 0.7;
            const distR = f === 0 ? 0 : 4.2 + (f % 2) * 3.1;
            const ox = Math.cos(ang) * distR * (fp.radius * 0.75);
            const oy = Math.sin(ang) * distR * 0.48;
            drawFlameTongue(
              ctx,
              pos.x + ox,
              pos.y + oy,
              (f === 0 ? 0.92 : 0.66) * (0.85 + 0.15 * fade),
              time * 0.015 + fp.id + f * 1.4,
              0
            );
          }
          ctx.restore();
        });
      }

      // 2. SELECTED UNIT PATH PREVIEW & MULTI-LEGION FORMATION OVERLAY
      const activeHeroId = engine.stats.activeHeroId;
      const heroUnit =
        engine.units.find((u) => u.ownerId === PLAYER_ID && u.type === UnitType.HERO && u.heroId === activeHeroId) ||
        engine.units.find((u) => u.ownerId === PLAYER_ID && u.type === UnitType.HERO);
      const activeLegionId = engine.stats.activeLegionId || 1;
      const activeLegionLeader =
        engine.units.find(
          (u) => u.ownerId === PLAYER_ID && u.type === UnitType.HERO && (u.legionGroupId ?? 1) === activeLegionId
        ) ||
        (activeLegionId <= 1
          ? heroUnit
          : engine.units.find(
              (u) =>
                u.ownerId === PLAYER_ID &&
                u.unitClass !== UnitClass.WORKER &&
                u.inLegion &&
                (u.legionGroupId ?? 1) === activeLegionId
            ));
      const showLegionOverlay =
        engine.stats.legionFormed &&
        activeLegionLeader &&
        (legionMode ||
          selectedUnitId === activeLegionLeader.id ||
          activeLegionLeader.path.length > 0);

      if (showLegionOverlay && activeLegionLeader) {
        const leaderTile =
          engine.tiles[Math.round(activeLegionLeader.y) * GRID_SIZE + Math.round(activeLegionLeader.x)];
        const leaderPos = hexToScreen(
          activeLegionLeader.x,
          activeLegionLeader.y,
          leaderTile ? leaderTile.z : 1
        );

        // Subtle Vanguard Aura ring if Legion Drill is unlocked (Legion 1 Hero)
        if (activeLegionId === 1 && (engine.stats.upgrades.LEGION_DRILL || 0) > 0) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.25)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.ellipse(leaderPos.x, leaderPos.y + 2, TILE_WIDTH * 3.1, VERT_DIST * 2.7, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        const legionColor =
          activeLegionId === 1
            ? 'rgba(96, 165, 250, 0.42)'
            : activeLegionId === 2
            ? 'rgba(56, 189, 248, 0.45)'
            : 'rgba(192, 132, 252, 0.45)';

        // Formation slot markers + subtle tether lines to active Legion members
        engine.units.forEach((u) => {
          if (
            u.ownerId !== PLAYER_ID ||
            u.unitClass === UnitClass.WORKER ||
            !u.inLegion ||
            (u.legionGroupId ?? 1) !== activeLegionId
          ) {
            return;
          }
          const uTile = engine.tiles[Math.round(u.y) * GRID_SIZE + Math.round(u.x)];
          const uPos = hexToScreen(u.x, u.y, uTile ? uTile.z : 1);

          if (u.id !== activeLegionLeader.id) {
            ctx.strokeStyle = legionMode ? legionColor : 'rgba(96, 165, 250, 0.18)';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(leaderPos.x, leaderPos.y);
            ctx.lineTo(uPos.x, uPos.y);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          if (u.formationSlot) {
            const st = engine.tiles[u.formationSlot.y * GRID_SIZE + u.formationSlot.x];
            if (st) {
              const sp = hexToScreen(u.formationSlot.x, u.formationSlot.y, st.z);
              drawHexPath(ctx, sp.x, sp.y, HEX_SIZE - 2);
              ctx.strokeStyle =
                u.unitClass === UnitClass.ARCHER || u.unitClass === UnitClass.CATAPULT
                  ? 'rgba(168, 85, 247, 0.45)'
                  : 'rgba(59, 130, 246, 0.5)';
              ctx.lineWidth = 1.2;
              ctx.stroke();
            }
          }
        });
      }

      if (selectedUnitId) {
        const selUnit = engine.units.find((u) => u.id === selectedUnitId);
        if (selUnit && selUnit.path.length > 0) {
          ctx.strokeStyle = selUnit.attackMove
            ? 'rgba(239, 68, 68, 0.8)'
            : legionMode
            ? 'rgba(96, 165, 250, 0.75)'
            : 'rgba(251, 191, 36, 0.65)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          const startTile = engine.tiles[Math.round(selUnit.y) * GRID_SIZE + Math.round(selUnit.x)];
          const startPos = hexToScreen(selUnit.x, selUnit.y, startTile ? startTile.z : 1);
          ctx.moveTo(startPos.x, startPos.y);
          for (const step of selUnit.path) {
            const st = engine.tiles[step.y * GRID_SIZE + step.x];
            const sp = hexToScreen(step.x, step.y, st ? st.z : 1);
            ctx.lineTo(sp.x, sp.y);
          }
          ctx.stroke();
          ctx.setLineDash([]);
          const dest = selUnit.path[selUnit.path.length - 1];
          if (dest) {
            const dtile = engine.tiles[dest.y * GRID_SIZE + dest.x];
            const dp = hexToScreen(dest.x, dest.y, dtile ? dtile.z : 1);
            ctx.strokeStyle = selUnit.attackMove ? '#ef4444' : '#fbbf24';
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.arc(dp.x, dp.y, 4.2, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      // 2B. NODE LOW/REPLACEMENT PINGS & TELEGRAPHED RAID FLANK BEACON
      if (engine.stats.nodePings && engine.stats.nodePings.length > 0) {
        engine.stats.nodePings.forEach((ping) => {
          const pt = engine.tiles[ping.y * GRID_SIZE + ping.x];
          if (!pt || !pt.explored) return;
          const ps = hexToScreen(ping.x, ping.y, pt.z);
          const pulse = 1 + Math.sin(time * 0.008) * 0.25;
          const col = ping.reason === 'REPLACEMENT' ? '#4ade80' : '#fbbf24';
          ctx.save();
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.6;
          ctx.globalAlpha = 0.78;
          ctx.beginPath();
          ctx.arc(ps.x, ps.y, HEX_SIZE * 0.72 * pulse, 0, Math.PI * 2);
          ctx.stroke();
          ctx.font = 'bold 6px monospace';
          ctx.fillStyle = col;
          ctx.textAlign = 'center';
          ctx.fillText(ping.reason === 'REPLACEMENT' ? 'NEXT' : 'LOW', ps.x, ps.y - HEX_SIZE * 0.78);
          ctx.restore();
        });
      }

      if (
        engine.stats.phase === GamePhase.PLAYING &&
        engine.stats.nextWaveInSeconds > 0 &&
        engine.stats.nextWaveInSeconds <= 18
      ) {
        const flank = engine.stats.nextWaveFlank || 'BRIDGE';
        const fy = THREAT_FLANK_INFO[flank].riverY;
        const fx = 27;
        const ft = engine.tiles[fy * GRID_SIZE + fx];
        if (ft) {
          const fs = hexToScreen(fx, fy, ft.z);
          const pulse = 0.75 + Math.sin(time * 0.01) * 0.25;
          ctx.save();
          ctx.globalAlpha = pulse;
          ctx.strokeStyle = '#ef4444';
          ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(fs.x + 11, fs.y - 7);
          ctx.lineTo(fs.x + 2, fs.y);
          ctx.lineTo(fs.x + 11, fs.y + 7);
          ctx.stroke();
          ctx.fillStyle = '#fca5a5';
          ctx.font = 'bold 6.5px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`RAID ${engine.stats.nextWaveInSeconds}s`, fs.x + 2, fs.y - 11);
          ctx.restore();
        }
      }

      // 3. DRAW UNITS (VISIBLE ONLY FOR ENEMIES)
      const sortedUnits = [...engine.units].sort((a, b) => a.y - b.y);
      sortedUnits.forEach((unit) => {
        const tile = engine.tiles[Math.round(unit.y) * GRID_SIZE + Math.round(unit.x)];
        if (unit.ownerId !== PLAYER_ID && (!tile || !tile.visible)) return;

        const z = tile ? tile.z : 0;
        const pos = hexToScreen(unit.x, unit.y, z);

        let moveDx = unit.moveDx ?? 0;
        let moveDy = unit.moveDy ?? 0;
        if (Math.hypot(moveDx, moveDy) <= 0.01 && unit.path.length > 0) {
          moveDx = unit.path[0].x - unit.x;
          moveDy = unit.path[0].y - unit.y;
        }
        const moveLen = Math.hypot(moveDx, moveDy);
        let offsetX = 0;
        let offsetY = 0;
        if (moveLen > 0.01 && tile && (tile.roadEdgeMask || 0) > 0) {
          const bias = unit.laneBias ?? (unit.unitNumber % 2 === 0 ? 1 : -1);
          offsetX = (-moveDy / moveLen) * bias * 2.2;
          offsetY = (moveDx / moveLen) * bias * 2.2;
        }
        const ux = pos.x + offsetX;
        const uy = pos.y + offsetY;

        if (unit.slowUntil && unit.slowUntil > time) {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.85)';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.ellipse(ux, uy + 0.8, 7.2, 3.8, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (unit.bloodlustUntil && unit.bloodlustUntil > time) {
          const pulse = 1 + Math.sin(time * 0.012) * 0.12;
          ctx.strokeStyle = unit.ownerId === PLAYER_ID ? 'rgba(245, 158, 11, 0.85)' : 'rgba(239, 68, 68, 0.85)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(ux, uy + 0.5, 8.2 * pulse, 4.4 * pulse, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        const heroSelectedWithLegion =
          engine.stats.legionFormed && heroUnit && selectedUnitId === heroUnit.id && activeLegionId === 1;
        const inActiveLegion =
          unit.ownerId === PLAYER_ID &&
          unit.inLegion &&
          (unit.legionGroupId ?? 1) === activeLegionId;
        if (
          selectedUnitId === unit.id ||
          ((legionMode || heroSelectedWithLegion) && inActiveLegion)
        ) {
          const isDirectSel = selectedUnitId === unit.id;
          const selColor =
            isDirectSel && unit.type === UnitType.HERO
              ? '#fbbf24'
              : isDirectSel
              ? '#22c55e'
              : activeLegionId === 2
              ? '#38bdf8'
              : activeLegionId === 3
              ? '#c084fc'
              : '#38bdf8';
          const bx = 7.2;
          const byTop = uy - 12.2;
          const byBot = uy + 3.2;
          const corner = 3.2;
          ctx.strokeStyle = selColor;
          ctx.lineWidth = isDirectSel ? 1.45 : 1.05;
          ctx.beginPath();
          // Top-left bracket
          ctx.moveTo(ux - bx, byTop + corner);
          ctx.lineTo(ux - bx, byTop);
          ctx.lineTo(ux - bx + corner, byTop);
          // Top-right bracket
          ctx.moveTo(ux + bx - corner, byTop);
          ctx.lineTo(ux + bx, byTop);
          ctx.lineTo(ux + bx, byTop + corner);
          // Bottom-left bracket
          ctx.moveTo(ux - bx, byBot - corner);
          ctx.lineTo(ux - bx, byBot);
          ctx.lineTo(ux - bx + corner, byBot);
          // Bottom-right bracket
          ctx.moveTo(ux + bx - corner, byBot);
          ctx.lineTo(ux + bx, byBot);
          ctx.lineTo(ux + bx, byBot - corner);
          ctx.stroke();
        }

        if (unit.isBoss || unit.isChestGuardian) {
          const bossPulse = 0.55 + 0.45 * Math.sin(time * 0.007 + unit.unitNumber);
          const ratingCol = unit.isChestGuardian
            ? CHEST_RATING_TIERS[unit.monsterRating || 1]?.badgeColor || '#ef4444'
            : '#ef4444';
          const auraR = unit.isChestGuardian ? 9.5 * (unit.scaleMult || 1.6) * 0.72 : 13;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const bGrad = ctx.createRadialGradient(ux, uy + 1, 1, ux, uy + 1, auraR * 1.35);
          bGrad.addColorStop(0, `${ratingCol}44`);
          bGrad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = bGrad;
          ctx.beginPath();
          ctx.arc(ux, uy + 1, auraR * 1.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          ctx.save();
          ctx.strokeStyle = unit.isChestGuardian ? ratingCol : `rgba(239, 68, 68, ${bossPulse})`;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(ux, uy + 1, auraR, auraR * 0.54, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = `rgba(251, 146, 60, ${bossPulse * 0.7})`;
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 2]);
          ctx.beginPath();
          ctx.ellipse(ux, uy + 1, auraR + 2.5, (auraR + 2.5) * 0.54, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else if (
          unit.ownerId === PLAYER_ID &&
          unit.unitClass !== UnitClass.WORKER &&
          (unit.kills >= 2 || (unit.lineageTier || 1) >= 2 || (unit.veterancy || 0) >= 1)
        ) {
          const vetPulse = 0.5 + 0.45 * Math.sin(time * 0.008 + unit.unitNumber);
          ctx.strokeStyle =
            (unit.lineageTier || 1) >= 2
              ? `rgba(56, 189, 248, ${vetPulse})`
              : `rgba(251, 191, 36, ${vetPulse})`;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.ellipse(ux, uy + 0.8, 7.6, 4.1, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (unit.type === UnitType.HERO || unit.type === UnitType.RIVAL_HERO) {
          const heroCatColor =
            unit.ownerId === PLAYER_ID && unit.heroArchetype
              ? HERO_CATALOG[unit.heroArchetype]?.color
              : undefined;
          const stanceColor =
            unit.ownerId === PLAYER_ID
              ? heroCatColor || HERO_STANCE_META[engine.stats.hero?.stance || 'ESCORT']?.color || '#fbbf24'
              : '#ef4444';
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const hGrad = ctx.createRadialGradient(ux, uy + 0.5, 1, ux, uy + 0.5, 11);
          hGrad.addColorStop(0, `${stanceColor}44`);
          hGrad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = hGrad;
          ctx.beginPath();
          ctx.arc(ux, uy + 0.5, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          ctx.strokeStyle = stanceColor;
          ctx.lineWidth = 1.35;
          ctx.beginPath();
          ctx.ellipse(ux, uy + 0.5, 6.8, 3.6, 0, 0, Math.PI * 2);
          ctx.stroke();

          if (unit.ownerId === PLAYER_ID && selectedUnitId === unit.id) {
            ctx.save();
            ctx.strokeStyle = stanceColor;
            ctx.globalAlpha = 0.22;
            ctx.lineWidth = 1.1;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.ellipse(
              ux,
              uy + 1,
              TILE_WIDTH * HERO_CONFIG.auraRadius * 0.72,
              VERT_DIST * HERO_CONFIG.auraRadius * 0.65,
              0,
              0,
              Math.PI * 2
            );
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
        }

        const shadowScale = unit.isBoss ? 2.0 : unit.scaleMult ? Math.max(1.2, unit.scaleMult * 0.85) : 1.0;
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.ellipse(ux, uy + 1.2, 4.4 * shadowScale, 2.2 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();

        const isSpriteWorker =
          unit.unitClass === UnitClass.WORKER || unit.unitClass === UnitClass.ORC_PEON;
        let combatRole: CombatSpriteRole | null = null;
        if (unit.type === UnitType.HERO) combatRole = 'human_hero';
        else if (unit.unitClass === UnitClass.KNIGHT) combatRole = 'human_knight';
        else if (unit.unitClass === UnitClass.FOOTMAN || unit.unitClass === UnitClass.SOLDIER) {
          combatRole = 'human_footman';
        } else if (unit.unitClass === UnitClass.SHIELD) combatRole = 'human_shield';
        else if (unit.unitClass === UnitClass.CATAPULT) combatRole = 'human_catapult';
        else if (unit.unitClass === UnitClass.GRYPHON_RIDER) combatRole = 'human_gryphon';
        else if (unit.unitClass === UnitClass.DRAGON_BOSS) combatRole = 'dragon_boss';
        else if (unit.unitClass === UnitClass.ORC_BERSERKER) combatRole = 'orc_berserk';
        else if (unit.unitClass === UnitClass.ORC_GRUNT) combatRole = 'orc_grunt';
        else if (unit.unitClass === UnitClass.ORC_RAIDER) combatRole = 'orc_ogre';
        else if (unit.unitClass === UnitClass.ORC_SHAMAN) combatRole = 'orc_death_knight';
        else if (unit.type === UnitType.RIVAL_HERO || unit.unitClass === UnitClass.ORC_LEADER) {
          combatRole = 'orc_leader';
        }

        let drewSprite = false;

        if (isSpriteWorker) {
          const spriteState: WorkerSpriteState =
            unit.action === UnitAction.HARVESTING
              ? 'CHOP'
              : unit.carryAmount > 0
              ? unit.carryType === ResourceType.WOOD
                ? 'CARRY_WOOD'
                : 'CARRY_GOLD'
              : 'WALK';

          const anim = unit.action === UnitAction.IDLE ? 0 : unit.animFrame;
          const sprite = spriteLiquifier.getWorkerSprite(
            unit.unitClass === UnitClass.ORC_PEON,
            spriteState,
            moveDx,
            moveDy,
            unit.facing,
            anim
          );

          if (sprite) {
            drewSprite = true;
            const drawSize = 11;
            ctx.save();
            ctx.translate(ux, uy - 5);
            if (sprite.flipX) ctx.scale(-1, 1);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(sprite.canvas, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
            ctx.restore();

            if (
              unit.carryAmount > 0 &&
              (unit.carryType === ResourceType.IRON || unit.carryType === ResourceType.COAL)
            ) {
              ctx.fillStyle = unit.carryType === ResourceType.IRON ? '#7dd3fc' : '#1e293b';
              ctx.fillRect(ux - 2, uy - 12, 4, 2);
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 0.6;
              ctx.strokeRect(ux - 2, uy - 12, 4, 2);
            }
          }
        } else if (combatRole) {
          const isAttacking =
            unit.action === UnitAction.ATTACKING || time - unit.lastActionTime < 420;
          const isMoving = unit.path.length > 0 || moveLen > 0.01;
          const combatState: CombatSpriteState = isAttacking
            ? 'ATTACK'
            : isMoving
            ? 'WALK'
            : 'IDLE';
          const anim =
            combatState === 'IDLE' ? (time * 0.004 + unit.unitNumber) % 4 : unit.animFrame;

          const sprite = spriteLiquifier.getCombatSprite(
            combatRole,
            combatState,
            moveDx,
            moveDy,
            unit.facing,
            anim
          );

          if (sprite) {
            drewSprite = true;
            const uScale = unit.isBoss
              ? unit.scaleMult || 2.0
              : unit.scaleMult || 1.0;
            const baseSize =
              combatRole === 'dragon_boss'
                ? 14
                : combatRole === 'human_gryphon'
                ? 15.5
                : combatRole === 'human_hero'
                ? 15.2
                : combatRole === 'orc_leader' || combatRole === 'orc_ogre'
                ? 14.5
                : combatRole === 'human_knight' || combatRole === 'human_catapult' || combatRole === 'orc_death_knight'
                ? 13
                : combatRole === 'human_shield' || combatRole === 'orc_berserk'
                ? 12.2
                : 11.2;
            const drawSize = baseSize * uScale;
            const bobY =
              combatRole === 'dragon_boss'
                ? -8 * Math.min(1.5, uScale * 0.7) + Math.sin(time * 0.006 + unit.unitNumber) * 1.2
                : combatRole === 'human_gryphon'
                ? -7.5 + Math.sin(time * 0.008 + unit.unitNumber) * 1.4
                : -6 * Math.min(1.4, uScale);
            ctx.save();
            ctx.translate(ux, uy + bobY);
            if (sprite.flipX) ctx.scale(-1, 1);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(sprite.canvas, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
            ctx.restore();
          }
        }

        if (!drewSprite) {
          drawUnit32Bit(
            ctx,
            ux,
            uy,
            unit.unitClass,
            unit.ownerId,
            unit.facing,
            unit.animFrame,
            unit.action,
            unit.carryAmount,
            unit.carryType
          );
        }

        // Hero Archetype crisp vector crest/weapon details + Zoom-in battle visual polish
        if (unit.ownerId === PLAYER_ID && unit.type === UnitType.HERO) {
          const arch = unit.heroArchetype || 'VANGUARD';
          const catCol = HERO_CATALOG[arch]?.color || '#fbbf24';
          ctx.save();
          if (arch === 'PYROMANCER') {
            // Flame-crowned arcane staff & ember mantle
            ctx.strokeStyle = '#92400e';
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.moveTo(ux + unit.facing * 5.2, uy - 1);
            ctx.lineTo(ux + unit.facing * 5.6, uy - 13);
            ctx.stroke();
            drawFlameTongue(ctx, ux + unit.facing * 5.6, uy - 13, 0.35, time * 0.016 + unit.unitNumber, 4.5);
          } else if (arch === 'RANGER') {
            // Hooded forest-teal cloak & silver stormbow arc
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(ux + unit.facing * 4.5, uy - 6, 4.2, -Math.PI * 0.45, Math.PI * 0.45, unit.facing < 0);
            ctx.stroke();
            ctx.fillStyle = '#2dd4bf';
            ctx.fillRect(ux - 2.4, uy - 12.2, 4.8, 2.2);
          } else if (arch === 'WARLORD') {
            // Twin iron horns + runic maul
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(ux - 3.6, uy - 14.5, 1.5, 3);
            ctx.fillRect(ux + 2.1, uy - 14.5, 1.5, 3);
            ctx.fillStyle = '#60a5fa';
            ctx.fillRect(ux + unit.facing * 4.8 - 1.5, uy - 11.5, 3.2, 3.2);
          } else {
            // Vanguard golden plume & kite shield
            ctx.fillStyle = catCol;
            ctx.fillRect(ux - 1.2, uy - 14.2, 2.4, 2.5);
            ctx.fillStyle = '#cbd5e1';
            ctx.fillRect(ux - unit.facing * 4.8 - 1.2, uy - 8.5, 2.4, 4.5);
          }
          ctx.restore();
        }

        // Zoom >= 1.45 crisp vector armor & weapon edge highlights
        if (zoom >= 1.45 && unit.unitClass !== UnitClass.CATAPULT && unit.unitClass !== UnitClass.DRAGON_BOSS) {
          ctx.save();
          ctx.fillStyle = unit.ownerId === PLAYER_ID ? 'rgba(191, 219, 254, 0.55)' : 'rgba(254, 202, 202, 0.5)';
          ctx.fillRect(ux + unit.facing * 1.4, uy - 9.4, 1.4, 0.9);
          ctx.restore();
        }

        // Charge-ready golden lance/weapon glint
        if (unit.chargeReady && unit.ownerId === PLAYER_ID) {
          ctx.save();
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(ux + unit.facing * 3.5, uy - 6, 3.4, -0.7, 0.7);
          ctx.stroke();
          ctx.restore();
        }

        // Hit-flash ring on recent impact
        if (unit.lastHitFlashAt && time - unit.lastHitFlashAt < 180) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(ux, uy - 5, 6.2, 7.2, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Real fire clinging to burning units
        if (unit.burnUntil && unit.burnUntil > time) {
          drawFlameTongue(ctx, ux - 2, uy - 3, 0.42, time * 0.018 + unit.unitNumber, 5);
          drawFlameTongue(ctx, ux + 2, uy - 6, 0.34, time * 0.02 + unit.unitNumber, 0);
        }

        // Shield-block metallic glint arc
        if (unit.lastBlockTime && time - unit.lastBlockTime < 350) {
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(ux + unit.facing * 4, uy - 5, 4.5, -Math.PI * 0.45, Math.PI * 0.45);
          ctx.stroke();
        }

        if (
          unit.ownerId === PLAYER_ID &&
          unit.unitClass === UnitClass.WORKER &&
          unit.action === UnitAction.IDLE
        ) {
          ctx.fillStyle = '#fbbf24';
          ctx.font = 'bold 7px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('IDLE', ux, uy - 13);
        }

        if (unit.action === UnitAction.HARVESTING) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(ux - 5, uy - 12, 10, 2);
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(ux - 5, uy - 12, 10 * unit.harvestProgress, 2);
        }

        if (unit.isBoss || unit.isChestGuardian) {
          const barW = unit.isChestGuardian ? 20 : 22;
          const barY = unit.isChestGuardian ? uy - 16 * Math.min(1.55, (unit.scaleMult || 1.5) * 0.78) : uy - 24;
          const rMeta = unit.isChestGuardian ? CHEST_RATING_TIERS[unit.monsterRating || 1] : undefined;
          ctx.fillStyle = 'rgba(0,0,0,0.85)';
          ctx.fillRect(ux - barW / 2, barY, barW, 3);
          ctx.fillStyle = unit.isChestGuardian
            ? rMeta?.badgeColor || '#ef4444'
            : unit.bossPhase === 'ENRAGED' || unit.bossPhase === 'SWOOP'
            ? '#f97316'
            : '#ef4444';
          ctx.fillRect(ux - barW / 2, barY, barW * Math.max(0, unit.health / unit.maxHealth), 3);
          ctx.font = 'bold 6px monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(6,13,24,0.85)';
          const tag = unit.isChestGuardian
            ? `★${unit.monsterRating || 1} GUARDIAN`
            : unit.bossPhase || 'GUARD';
          ctx.fillText(tag, ux + 0.5, barY - 2);
          ctx.fillStyle = unit.isChestGuardian ? rMeta?.badgeColor || '#fca5a5' : '#fca5a5';
          ctx.fillText(tag, ux, barY - 2.5);
        } else if (unit.health < unit.maxHealth || selectedUnitId === unit.id || unit.type === UnitType.HERO) {
          ctx.fillStyle = 'rgba(0,0,0,0.75)';
          ctx.fillRect(ux - 5, uy - 15, 10, 2);
          ctx.fillStyle = unit.ownerId === PLAYER_ID ? '#22c55e' : '#ef4444';
          ctx.fillRect(ux - 5, uy - 15, 10 * Math.max(0, unit.health / unit.maxHealth), 2);
          if (unit.type === UnitType.HERO && engine.stats.hero) {
            const stmRatio = Math.max(
              0,
              Math.min(1, engine.stats.hero.stamina / Math.max(1, engine.stats.hero.maxStamina))
            );
            ctx.fillStyle = 'rgba(0,0,0,0.75)';
            ctx.fillRect(ux - 5, uy - 12.6, 10, 1.5);
            ctx.fillStyle = stmRatio > 0.2 ? '#2dd4bf' : '#fbbf24';
            ctx.fillRect(ux - 5, uy - 12.6, 10 * stmRatio, 1.5);
          }
        }

        // Legion Formation Crest Badge on Legion Leaders
        if (
          unit.ownerId === PLAYER_ID &&
          engine.stats.legionFormed &&
          unit.unitClass !== UnitClass.WORKER &&
          (unit.type === UnitType.HERO ||
            (unit.inLegion &&
              (unit.legionGroupId ?? 1) > 1 &&
              engine.stats.legionGroups?.some((g) => g.leaderId === unit.id)))
        ) {
          const gid = unit.type === UnitType.HERO ? 1 : unit.legionGroupId ?? 1;
          const fid = engine.stats.legionFormations?.[gid] || 'WEDGE';
          const fMeta = LEGION_FORMATION_META[fid];
          if (fMeta && (gid === 1 ? engine.stats.legionCount > 0 : true)) {
            ctx.fillStyle = 'rgba(9, 14, 23, 0.85)';
            ctx.fillRect(ux - 8, uy - 21.5, 16, 6);
            ctx.font = 'bold 5px monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = fMeta.color;
            ctx.fillText(`L${gid}·${fMeta.short}`, ux, uy - 16.8);
          }
        }

        // Lineage Evolution Tier pips on left
        const linRank = Math.max(0, (unit.lineageTier || 1) - 1);
        if (linRank > 0) {
          const traitColor = unit.lineageTrait
            ? LINEAGE_TRAIT_INFO[unit.lineageTrait]?.color || '#38bdf8'
            : '#38bdf8';
          ctx.fillStyle = traitColor;
          for (let p = 0; p < Math.min(3, linRank); p++) {
            ctx.fillRect(ux - 7.5 - p * 2.1, uy - 14.5, 1.5, 1.8);
          }
        }

        const vetRank = Math.min(3, unit.veterancy || 0);
        if (vetRank > 0) {
          ctx.fillStyle = '#fbbf24';
          for (let p = 0; p < vetRank; p++) {
            ctx.fillRect(ux + 5.5 + p * 2.2, uy - 14.5, 1.6, 1.6);
          }
        }
      });

      // 4. PROJECTILES WITH MOTION TAILS & REAL FIRE TRAILS
      engine.projectiles.forEach((p) => {
        const pos = hexToScreen(p.x, p.y, 1);
        const startPos = hexToScreen(p.startX, p.startY, 1);
        const dx = pos.x - startPos.x;
        const dy = pos.y - startPos.y;
        const len = Math.hypot(dx, dy) || 1;
        const tailLen = p.type === 'ROCK' || p.type === 'METEOR' ? 6 : 7.5;
        const py = pos.y - p.z * ELEVATION_SCALE;

        ctx.save();
        ctx.strokeStyle =
          p.type === 'METEOR' || p.type === 'FIRE_ARROW' || p.ignite
            ? 'rgba(249, 115, 22, 0.85)'
            : p.type === 'ROCK'
            ? 'rgba(168, 162, 158, 0.45)'
            : p.type === 'MAGIC'
            ? 'rgba(249, 115, 22, 0.7)'
            : 'rgba(253, 224, 71, 0.65)';
        ctx.lineWidth = p.type === 'METEOR' ? 3.2 : p.type === 'ROCK' ? 2.2 : 1.4;
        ctx.beginPath();
        ctx.moveTo(pos.x, py);
        ctx.lineTo(pos.x - (dx / len) * tailLen, py - (dy / len) * tailLen);
        ctx.stroke();

        if (p.type === 'METEOR' || p.type === 'FIRE_ARROW' || p.ignite) {
          drawFlameTongue(
            ctx,
            pos.x,
            py + 1,
            p.type === 'METEOR' ? 0.85 : 0.4,
            time * 0.02 + p.id,
            p.type === 'METEOR' ? 9 : 4.5
          );
        } else if (p.type === 'ROCK') {
          ctx.translate(pos.x, py);
          ctx.fillStyle = '#44403c';
          ctx.beginPath();
          ctx.arc(0, 0, 3, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.type === 'MAGIC') {
          ctx.translate(pos.x, py);
          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.translate(pos.x, py);
          ctx.fillStyle = '#fde047';
          ctx.fillRect(-1.5, -1.5, 3, 3);
        }
        ctx.restore();
      });

      // 4b. MICRO-BATTLE & TRAP COMBAT VISUAL EFFECTS
      engine.combatEffects.forEach((fx) => {
        const t = engine.tiles[Math.round(fx.y) * GRID_SIZE + Math.round(fx.x)];
        if (t && !t.visible && t.ownerId !== PLAYER_ID) return;
        const pos = hexToScreen(fx.x, fx.y, t ? t.z : 1);
        const alpha = Math.max(0, Math.min(1, fx.life / Math.max(1, fx.maxLife)));
        const prog = 1 - alpha;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(pos.x, pos.y - 4);
        if (fx.kind === 'SLASH') {
          ctx.rotate(fx.angle);
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 1.7;
          ctx.beginPath();
          ctx.arc(0, 0, fx.radius * (0.7 + prog * 0.4), -0.9, 0.9);
          ctx.stroke();
        } else if (fx.kind === 'BLOCK') {
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, fx.radius * (0.5 + prog * 0.6), 0, Math.PI * 2);
          ctx.stroke();
        } else if (fx.kind === 'EVOLVE') {
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, fx.radius * (0.4 + prog * 0.9), 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, fx.radius * (0.2 + prog * 0.5), 0, Math.PI * 2);
          ctx.stroke();
        } else if (fx.kind === 'TRAP_SNAP' || fx.kind === 'BLADE_SPIN') {
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, fx.radius * (0.4 + prog * 0.8), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      });

      // 5. PARTICLES & FLOATING TEXT
      engine.particles.forEach((p) => {
        const tile = engine.tiles[Math.round(p.y) * GRID_SIZE + Math.round(p.x)];
        if (tile && !tile.visible && tile.ownerId !== PLAYER_ID) return;
        const z = tile ? tile.z : 1;
        const pos = hexToScreen(p.x, p.y, z);

        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);

        if (p.type === 'TEXT') {
          const floatY = pos.y - 10 - (1 - p.life) * 14 + (p.offsetY || 0);
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#0f172a';
          ctx.fillText(p.text || '', pos.x + 0.8, floatY);
          ctx.fillStyle = p.color;
          ctx.fillText(p.text || '', pos.x, floatY - 1);
        } else if (p.type === 'SMOKE') {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y - (p.maxLife - p.life) * 14, p.size * 0.75, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.type === 'FIRE') {
          drawFlameTongue(
            ctx,
            pos.x,
            pos.y - 2 - (p.maxLife - p.life) * 10,
            Math.max(0.32, (p.size / 6) * (p.life / p.maxLife)),
            time * 0.02 + p.id * 10,
            4.5
          );
        } else if (p.type === 'SPARK' || p.type === 'DUST') {
          ctx.fillStyle = p.color;
          ctx.fillRect(pos.x - 1, pos.y - 4, p.size * 0.8, p.size * 0.8);
        } else if (p.type === 'MUZZLE') {
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(pos.x, pos.y - 7, p.size * 0.75, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.type === 'EXPLOSION') {
          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, p.size * (1 - p.life / p.maxLife) * 1.5, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.globalAlpha = 1.0;
      });

      ctx.restore();

      // 6. XBOX ONE ATMOSPHERIC LIGHTING, VOLUMETRIC BEAMS & WEATHER OVERLAY
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      const weather = engine.stats.weather;
      const wIntensity = engine.stats.weatherIntensity ?? 0.65;

      // Diagonal volumetric sunbeams & floating ambient motes on Clear/Mist
      if (weather === 'CLEAR' || weather === 'MIST') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const beamAlpha = weather === 'CLEAR' ? 0.045 : 0.025;
        for (let b = 0; b < 3; b++) {
          const bx = w * (0.18 + b * 0.28) + Math.sin(time * 0.0004 + b) * 35;
          const beamGrad = ctx.createLinearGradient(bx - 60, 0, bx + 140, h);
          beamGrad.addColorStop(0, `rgba(254, 240, 138, ${beamAlpha})`);
          beamGrad.addColorStop(0.55, `rgba(186, 230, 253, ${(beamAlpha * 0.45).toFixed(4)})`);
          beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = beamGrad;
          ctx.beginPath();
          ctx.moveTo(bx - 55, 0);
          ctx.lineTo(bx + 75, 0);
          ctx.lineTo(bx + 260, h);
          ctx.lineTo(bx + 90, h);
          ctx.closePath();
          ctx.fill();
        }
        // Subtle drifting atmospheric dust motes
        for (let m = 0; m < 16; m++) {
          const mx = ((m * 197 + time * (0.015 + (m % 4) * 0.006)) % (w + 40)) - 20;
          const my = ((m * 131 + Math.sin(time * 0.001 + m) * 28 + h) % h);
          const mAlpha = 0.14 + 0.12 * Math.sin(time * 0.003 + m * 1.7);
          ctx.fillStyle = m % 2 === 0 ? `rgba(253, 224, 71, ${mAlpha.toFixed(2)})` : `rgba(125, 211, 252, ${mAlpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(mx, my, 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (weather === 'MIST') {
        const mistGrad = ctx.createLinearGradient(0, 0, w, h);
        const drift = 0.04 + 0.03 * Math.sin(time * 0.0008);
        mistGrad.addColorStop(0, `rgba(203, 213, 225, ${(0.08 * wIntensity + drift).toFixed(3)})`);
        mistGrad.addColorStop(0.5, `rgba(148, 163, 184, ${(0.12 * wIntensity).toFixed(3)})`);
        mistGrad.addColorStop(1, `rgba(203, 213, 225, ${(0.09 * wIntensity + drift).toFixed(3)})`);
        ctx.fillStyle = mistGrad;
        ctx.fillRect(0, 0, w, h);
      } else if (weather === 'RAIN' || weather === 'STORM') {
        const count = weather === 'STORM' ? 68 : 42;
        const wind = engine.stats.windAngle || 0.25;
        const dx = Math.sin(wind) * 14;
        const dy = weather === 'STORM' ? 22 : 16;
        ctx.save();
        ctx.strokeStyle =
          weather === 'STORM' ? 'rgba(165, 180, 252, 0.26)' : 'rgba(125, 211, 252, 0.22)';
        ctx.lineWidth = weather === 'STORM' ? 1.2 : 1.0;
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          const sx = ((i * 173 + time * (0.28 + (i % 3) * 0.06)) % (w + 80)) - 40;
          const sy = ((i * 97 + time * (0.62 + (i % 5) * 0.08)) % (h + 60)) - 30;
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + dx, sy + dy);
        }
        ctx.stroke();

        // Subtle dark storm tint + occasional brief sheet lightning flicker
        if (weather === 'STORM') {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
          ctx.fillRect(0, 0, w, h);
          const boltPulse = Math.sin(time * 0.0023) * Math.sin(time * 0.019);
          if (boltPulse > 0.94) {
            ctx.fillStyle = 'rgba(224, 231, 255, 0.14)';
            ctx.fillRect(0, 0, w, h);
          }
        }
        ctx.restore();
      }

      // Subtle Xbox One cinematic edge vignette
      const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(2, 6, 14, 0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    },
    [camera, engine, showGrid, buildMode, trapMode, selectedUnitId, legionMode, commandMode]
  );

  useEffect(() => {
    let frameCount = 0;
    const loop = (time: number) => {
      const dt = time - engine.lastTime;
      engine.lastTime = time;
      engine.update(dt);

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) draw(ctx);
      }

      frameCount++;
      if (frameCount % 6 === 0) {
        onStatsUpdate({ ...engine.stats });
      }
      requestRef.current = requestAnimationFrame(loop);
    };

    requestRef.current = requestAnimationFrame(loop);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [draw, engine, onStatsUpdate]);

  const clientToGrid = (clientX: number, clientY: number): Coordinates | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const worldX = (clientX - rect.left - cx) / camera.zoom + camera.x;
    const worldY = (clientY - rect.top - cy) / camera.zoom + camera.y;
    const approx = screenToHex(worldX, worldY);
    if (approx.x < 0 || approx.x >= GRID_SIZE || approx.y < 0 || approx.y >= GRID_SIZE) {
      return null;
    }

    let best = approx;
    let bestDist = 99999;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const gx = approx.x + dx;
        const gy = approx.y + dy;
        if (gx < 0 || gx >= GRID_SIZE || gy < 0 || gy >= GRID_SIZE) continue;
        const tile = engine.tiles[gy * GRID_SIZE + gx];
        const s = hexToScreen(gx, gy, tile ? tile.z : 0);
        const d = Math.hypot(worldX - s.x, worldY - s.y);
        if (d < bestDist) {
          bestDist = d;
          best = { x: gx, y: gy };
        }
      }
    }
    return best;
  };

  const handleClickAction = (clientX: number, clientY: number, isRightClick: boolean = false) => {
    const gridPos = clientToGrid(clientX, clientY);
    if (!gridPos) return;

    if (engine.stats.phase === GamePhase.PLACE_CASTLE) {
      if (engine.placePlayerCastle(gridPos.x, gridPos.y)) {
        onSelectTile(null);
        onSelectStructure(null);
        onStatsUpdate({ ...engine.stats });
      } else {
        engine.log('Select an explored green hex on the western continent.', '#f87171');
      }
      return;
    }

    if (engine.stats.phase !== GamePhase.PLAYING) return;

    if (buildMode !== StructureType.NONE) {
      if (isRightClick) {
        onBuildComplete();
        return;
      }
      if (engine.buildStructure(gridPos.x, gridPos.y, buildMode)) {
        onBuildComplete();
        onStatsUpdate({ ...engine.stats });
      }
      return;
    }

    if (trapMode !== 'NONE') {
      if (isRightClick) {
        onTrapComplete();
        return;
      }
      if (engine.placeTrap(gridPos.x, gridPos.y, trapMode)) {
        onTrapComplete();
        onStatsUpdate({ ...engine.stats });
      }
      return;
    }

    const clickedTile = engine.tiles[gridPos.y * GRID_SIZE + gridPos.x];
    const clickedOwnUnit = engine.units.find(
      (u) => u.ownerId === PLAYER_ID && Math.hypot(u.x - gridPos.x, u.y - gridPos.y) < 0.85
    );
    const clickedEnemyUnit = engine.units.find(
      (u) => u.ownerId !== PLAYER_ID && Math.hypot(u.x - gridPos.x, u.y - gridPos.y) < 0.9
    );

    const selUnit = selectedUnitId ? engine.units.find((u) => u.id === selectedUnitId) : undefined;
    const activeGroupId =
      selUnit?.type === UnitType.HERO
        ? selUnit.legionGroupId || 1
        : engine.stats.activeLegionId || 1;
    const isHeroLegionMarch =
      legionMode ||
      (selUnit?.type === UnitType.HERO &&
        engine.stats.legionFormed &&
        engine.stats.hero?.stance === 'ESCORT');

    if (commandMode === 'RALLY_ALL') {
      if (isRightClick) {
        onClearCommandMode();
        return;
      }
      engine.rallyAllMilitary(gridPos.x, gridPos.y);
      onClearCommandMode();
      onStatsUpdate({ ...engine.stats });
      return;
    }

    if (commandMode === 'ATTACK_MOVE' && (selectedUnitId || legionMode)) {
      if (isRightClick) {
        onClearCommandMode();
        return;
      }
      if (isHeroLegionMarch) {
        if (activeGroupId > 1) {
          engine.moveLegionGroup(activeGroupId, gridPos.x, gridPos.y, clickedEnemyUnit?.id, true);
        } else {
          engine.moveLegion(gridPos.x, gridPos.y, clickedEnemyUnit?.id, true);
        }
      } else if (selUnit) {
        if (selUnit.type === UnitType.MINION && selUnit.unitClass !== UnitClass.WORKER && selUnit.inLegion) {
          selUnit.inLegion = false;
          selUnit.formationSlot = undefined;
          engine.recomputeCounts();
        }
        engine.moveUnit(selUnit.id, gridPos.x, gridPos.y, clickedEnemyUnit?.id, { x: gridPos.x, y: gridPos.y }, true);
        engine.spawnParticle(gridPos.x, gridPos.y, '#ef4444', 'ATK-MOVE', 'TEXT');
      }
      onClearCommandMode();
      onStatsUpdate({ ...engine.stats });
      return;
    }

    if (isRightClick && (selectedUnitId || legionMode)) {
      if (isHeroLegionMarch) {
        if (activeGroupId > 1) {
          engine.moveLegionGroup(activeGroupId, gridPos.x, gridPos.y, clickedEnemyUnit?.id);
        } else {
          engine.moveLegion(gridPos.x, gridPos.y, clickedEnemyUnit?.id);
        }
      } else if (selectedUnitId && selUnit) {
        if (selUnit.type === UnitType.MINION && selUnit.unitClass !== UnitClass.WORKER && selUnit.inLegion) {
          selUnit.inLegion = false;
          selUnit.formationSlot = undefined;
          engine.recomputeCounts();
        }
        engine.moveUnit(selectedUnitId, gridPos.x, gridPos.y, clickedEnemyUnit?.id);
        engine.spawnParticle(gridPos.x, gridPos.y, '#fbbf24', 'ORDER', 'TEXT');
      }
      onStatsUpdate({ ...engine.stats });
      return;
    }

    if (clickedOwnUnit) {
      const nowClick = performance.now();
      const prevClick = lastUnitClickRef.current;
      const isDoubleClick = Boolean(
        prevClick && prevClick.id === clickedOwnUnit.id && nowClick - prevClick.time < 340
      );
      lastUnitClickRef.current = { id: clickedOwnUnit.id, time: nowClick };
      onClearCommandMode();
      onSelectUnit(clickedOwnUnit.id, isDoubleClick);
      return;
    }

    if (isHeroLegionMarch) {
      const targetIsEnemyStruct =
        clickedTile && clickedTile.ownerId === AI_ID && clickedTile.structureType !== StructureType.NONE;
      if (activeGroupId > 1) {
        engine.moveLegionGroup(
          activeGroupId,
          gridPos.x,
          gridPos.y,
          clickedEnemyUnit?.id,
          Boolean(targetIsEnemyStruct)
        );
      } else {
        engine.moveLegion(
          gridPos.x,
          gridPos.y,
          clickedEnemyUnit?.id,
          Boolean(targetIsEnemyStruct)
        );
      }
      onStatsUpdate({ ...engine.stats });
      return;
    }

    if (selUnit) {
      if (
        selUnit.unitClass === UnitClass.WORKER &&
        clickedTile &&
        clickedTile.resourceType !== ResourceType.NONE &&
        clickedTile.resourceAmount > 0
      ) {
        engine.sendWorkerToResource(selUnit.id, gridPos.x, gridPos.y, true);
        engine.spawnParticle(gridPos.x, gridPos.y, '#4ade80', 'MINE', 'TEXT');
      } else {
        // Solo micro: ordering an individual soldier detaches it cleanly from Legion formation
        if (selUnit.type === UnitType.MINION && selUnit.unitClass !== UnitClass.WORKER && selUnit.inLegion) {
          selUnit.inLegion = false;
          selUnit.formationSlot = undefined;
          engine.recomputeCounts();
        }
        const targetIsEnemyStruct =
          clickedTile && clickedTile.ownerId === AI_ID && clickedTile.structureType !== StructureType.NONE;
        engine.moveUnit(
          selUnit.id,
          gridPos.x,
          gridPos.y,
          clickedEnemyUnit?.id,
          undefined,
          Boolean(targetIsEnemyStruct)
        );
        engine.spawnParticle(
          gridPos.x,
          gridPos.y,
          clickedEnemyUnit || targetIsEnemyStruct ? '#ef4444' : '#fbbf24',
          clickedEnemyUnit || targetIsEnemyStruct ? 'ATTACK' : 'MOVE',
          'TEXT'
        );
      }
      onStatsUpdate({ ...engine.stats });
      return;
    }

    // Structure selection (friendly or visible enemy)
    if (
      clickedTile &&
      clickedTile.explored &&
      clickedTile.structureType !== StructureType.NONE &&
      (clickedTile.ownerId === PLAYER_ID || clickedTile.visible)
    ) {
      onSelectStructure(clickedTile);
      return;
    }

    // Tile inspection
    if (clickedTile && clickedTile.explored && clickedTile.terrain !== TerrainType.VOID) {
      onSelectTile(clickedTile);
    } else {
      onSelectTile(null);
    }
  };

  const handleStart = (e: React.TouchEvent | React.MouseEvent) => {
    if ('touches' in e) {
      if (e.touches.length === 2) {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        pointerRef.current.initialPinchDist = dist;
        pointerRef.current.initialZoom = camera.zoom;
        pointerRef.current.isDown = false;
      } else if (e.touches.length === 1) {
        pointerRef.current.isDown = true;
        pointerRef.current.didDrag = false;
        pointerRef.current.downX = e.touches[0].clientX;
        pointerRef.current.downY = e.touches[0].clientY;
        pointerRef.current.lastX = e.touches[0].clientX;
        pointerRef.current.lastY = e.touches[0].clientY;
      }
    } else {
      const me = e as React.MouseEvent;
      if (me.button === 2) return;
      pointerRef.current.isDown = true;
      pointerRef.current.didDrag = false;
      pointerRef.current.downX = me.clientX;
      pointerRef.current.downY = me.clientY;
      pointerRef.current.lastX = me.clientX;
      pointerRef.current.lastY = me.clientY;
    }
  };

  const handleMove = (e: React.TouchEvent | React.MouseEvent) => {
    if ('touches' in e && e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (pointerRef.current.initialPinchDist > 0) {
        const scale = dist / pointerRef.current.initialPinchDist;
        const newZoom = Math.min(Math.max(0.7, pointerRef.current.initialZoom * scale), 4.2);
        setCamera((prev) => ({ ...prev, zoom: newZoom }));
      }
      return;
    }

    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;

    hoverHexRef.current = clientToGrid(clientX, clientY);

    if (pointerRef.current.isDown) {
      const totalDist = Math.hypot(
        clientX - pointerRef.current.downX,
        clientY - pointerRef.current.downY
      );
      if (totalDist > 6) {
        pointerRef.current.didDrag = true;
      }
      if (pointerRef.current.didDrag) {
        const dx = (clientX - pointerRef.current.lastX) / camera.zoom;
        const dy = (clientY - pointerRef.current.lastY) / camera.zoom;
        setCamera((prev) => ({ ...prev, x: prev.x - dx, y: prev.y - dy }));
      }
      pointerRef.current.lastX = clientX;
      pointerRef.current.lastY = clientY;
    }
  };

  const handleEnd = (e: React.TouchEvent | React.MouseEvent) => {
    if (!pointerRef.current.isDown) return;
    const wasDrag = pointerRef.current.didDrag;
    pointerRef.current.isDown = false;
    pointerRef.current.didDrag = false;

    if (wasDrag) return;

    let clientX = pointerRef.current.lastX;
    let clientY = pointerRef.current.lastY;
    if ('changedTouches' in e && e.changedTouches.length > 0) {
      clientX = e.changedTouches[0].clientX;
      clientY = e.changedTouches[0].clientY;
    } else if ('clientX' in e) {
      clientX = (e as React.MouseEvent).clientX;
      clientY = (e as React.MouseEvent).clientY;
    }
    handleClickAction(clientX, clientY, false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    const delta = e.deltaY > 0 ? -0.14 : 0.14;
    setCamera((prev) => ({
      ...prev,
      zoom: Math.min(4.2, Math.max(0.7, prev.zoom + delta)),
    }));
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    handleClickAction(e.clientX, e.clientY, true);
  };

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 w-full h-full touch-none ${
        buildMode !== StructureType.NONE ||
        trapMode !== 'NONE' ||
        engine.stats.phase === GamePhase.PLACE_CASTLE ||
        commandMode === 'ATTACK_MOVE' ||
        commandMode === 'RALLY_ALL'
          ? 'cursor-crosshair'
          : 'cursor-grab active:cursor-grabbing'
      }`}
      onMouseDown={handleStart}
      onMouseMove={handleMove}
      onMouseUp={handleEnd}
      onMouseLeave={() => {
        pointerRef.current.isDown = false;
        hoverHexRef.current = null;
      }}
      onWheel={handleWheel}
      onContextMenu={handleContextMenu}
      onTouchStart={handleStart}
      onTouchMove={handleMove}
      onTouchEnd={handleEnd}
    />
  );
};

export default GameCanvas;
