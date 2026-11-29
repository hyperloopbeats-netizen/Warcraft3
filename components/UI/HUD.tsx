import React, { useEffect, useRef, useState } from 'react';
import {
  GameStats,
  Unit,
  TerrainType,
  StructureType,
  UnitClass,
  UnitAction,
  TacticalStance,
  UnitType,
  GamePhase,
  Tile,
  ResourceType,
  UpgradeId,
  CommandMode,
  ResourcePriority,
  CastleWindowSlot,
  TrapType,
  CastleWingId,
  DoctrineId,
  HeroStance,
  LegionFormationId,
  HeroArchetypeId,
  CityCharterId,
} from '../../types';
import { GameEngine } from '../../engine/Engine';
import { hexDistance } from '../../engine/Pathfinding';
import {
  GRID_SIZE,
  PLAYER_ID,
  AI_ID,
  CASTLE_TIERS,
  CASTLE_WING_DEFINITIONS,
  TRAP_DEFINITIONS,
  LINEAGE_TRAIT_INFO,
  ENTITY_DEFINITIONS,
  UPGRADE_REGISTRY,
  PERIMETER_TIERS,
  TOWER_INSERT_TIERS,
  CASTLE_WINDOW_TIERS,
  WEATHER_INFO,
  DOCTRINE_REGISTRY,
  DOCTRINES_BY_TIER,
  THREAT_FLANK_INFO,
  WAVE_ARCHETYPE_INFO,
  RESOURCE_PRIORITY_META,
  LATE_TIER_SINKS,
  HERO_CONFIG,
  HERO_STANCE_META,
  SHRINE_DEFINITIONS,
  RELIC_DEFINITIONS,
  SCROLL_DEFINITIONS,
  LEGION_FORMATION_META,
  CHEST_RATING_TIERS,
  CITY_CHARTER_META,
  HERO_CATALOG,
  HERO_UPGRADE_COSTS,
} from '../../constants';
import { iconAtlas, AtlasIconId } from '../../engine/IconAtlas';

export type ActiveDrawer = 'NONE' | 'CASTLE' | 'UPGRADES' | 'OPS' | 'HEROES' | 'UNIT' | 'STRUCTURE' | 'TILE';

interface HUDProps {
  engine: GameEngine;
  stats: GameStats;
  activeDrawer: ActiveDrawer;
  selectedUnit: Unit | undefined;
  selectedTile: Tile | null;
  selectedStructure: Tile | null;
  legionMode: boolean;
  commandMode: CommandMode;
  onSetDrawer: (drawer: ActiveDrawer) => void;
  onCloseDrawer: () => void;
  onSelectUnitPill: (unit: Unit, openDrawer?: boolean) => void;
  onSelectLegion: (openDrawer?: boolean) => void;
  onSelectLegionGroup: (groupId: number, openDrawer?: boolean) => void;
  onFormNewLegion: () => void;
  onAssignUnitLegionGroup: (unitId: string, groupId: number) => void;
  onSelectHero: (heroId?: string, openDrawer?: boolean) => void;
  onBuyHero: (archetype: HeroArchetypeId) => void;
  onUpgradeHeroPower: (heroId?: string) => void;
  onUpgradeHeroTactic: (heroId?: string) => void;
  onTriggerHeroPower: (heroId?: string) => void;
  onSetHeroStance: (stance: HeroStance) => void;
  onUseHeroScroll: (slotIdx: number) => void;
  onResolvePendingRelic: (replaceSlotIdx: number | null) => void;
  onSendHeroTo: (x: number, y: number, attackMove?: boolean) => void;
  onRallyLegion: () => void;
  onToggleLegionFormed: () => void;
  onToggleLegionAutoJoin: () => void;
  onTriggerFocusVolley: () => void;
  onTriggerWarCry: () => void;
  onToggleAttackMove: () => void;
  onToggleRallyAll: () => void;
  onToggleDefendBase: () => void;
  onSetResourcePriority: (priority: ResourcePriority) => void;
  onClearCommandMode: () => void;
  onToggleUnitLegion: (unitId: string) => void;
  onTrainUnit: (cls: UnitClass) => void;
  onResearchUpgrade: (id: UpgradeId) => void;
  onAutoMine: () => void;
  onCycleWorker: () => void;
  onUpgradeCastle: () => void;
  onUpgradePerimeter: (x: number, y: number) => void;
  onUpgradeTowerInsert: (x: number, y: number) => void;
  onReinforceSettlement: () => void;
  onCounterAttackEast: () => void;
  onUpgradeCastleWindow: (slot: CastleWindowSlot) => void;
  onUpgradeCastleWing: (wingId: CastleWingId) => void;
  onToggleGateLockdown: () => void;
  onToggleMilitiaWatch: () => void;
  onToggleCitadelBeacon: () => void;
  onStartGame: () => void;
  onQuickPlaceCastle: () => void;
  onRestart: () => void;
  buildMode: StructureType;
  onSetBuildMode: (type: StructureType) => void;
  trapMode: TrapType;
  onSetTrapMode: (trap: TrapType) => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  muted: boolean;
  onToggleMute: () => void;
  onZoomChange: (delta: number) => void;
  onJumpTo: (x: number, y: number) => void;
  hasSavedGame: boolean;
  savedFlashText: string | null;
  onSaveGame: () => void;
  onLoadGame: () => void;
  onChooseDoctrine: (id: DoctrineId) => void;
  onToggleTelemetry: () => void;
  onReplaceNode: (x?: number, y?: number) => void;
  onRecallWounded: () => void;
  onCycleVeteran: () => void;
  onQueueForwardDepot: (x?: number, y?: number) => void;
  onTransmute: (kind: 'WOOD' | 'ORE') => void;
  onActivateOvercharge: () => void;
  onSelectCity: (cityId: string) => void;
  onUpgradeCity: (cityId?: string) => void;
  onSetCityCharter: (cityId: string, charter: CityCharterId) => void;
  onFoundSecondCity: () => void;
  onSetLegionFormation: (groupId: number, formationId: LegionFormationId) => void;
  onReinforceLegion: (groupId: number) => void;
}

const formatNumber = (num: number) => {
  if (num >= 10000) return (num / 1000).toFixed(1) + 'K';
  return Math.floor(num).toString();
};

const formatDuration = (secs: number) => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const RESOURCE_NAMES: Record<number, string> = {
  [ResourceType.NONE]: 'None',
  [ResourceType.WOOD]: 'Wood',
  [ResourceType.IRON]: 'Iron',
  [ResourceType.COAL]: 'Coal',
  [ResourceType.GOLD]: 'Gold',
};

const ACTION_SHORT: Record<number, string> = {
  [UnitAction.IDLE]: 'Idle',
  [UnitAction.MOVING_TO_RESOURCE]: 'Go',
  [UnitAction.HARVESTING]: 'Mine',
  [UnitAction.RETURNING]: 'Haul',
  [UnitAction.PATROLLING]: 'Move',
  [UnitAction.DEFENDING]: 'Guard',
  [UnitAction.HEALING]: 'Heal',
  [UnitAction.CHARGING]: 'Rush',
  [UnitAction.SIEGE_MODE]: 'Siege',
  [UnitAction.ATTACKING]: 'Atk',
};

const UNIT_ICON: Record<number, string> = {
  [UnitClass.WORKER]: '⛏️',
  [UnitClass.FOOTMAN]: '⚔️',
  [UnitClass.ARCHER]: '🏹',
  [UnitClass.KNIGHT]: '🐎',
  [UnitClass.SHIELD]: '🛡️',
  [UnitClass.CATAPULT]: '🪨',
  [UnitClass.SOLDIER]: '⚔️',
  [UnitClass.GRYPHON_RIDER]: '🦅',
  [UnitClass.DRAGON_BOSS]: '🐉',
};

const PRIORITY_OPTIONS: { id: ResourcePriority; short: string; label: string; tone: string }[] = [
  { id: 'BALANCED', short: 'Bal', label: 'Balanced', tone: 'text-slate-100' },
  { id: 'WOOD', short: 'W', label: 'Wood', tone: 'text-emerald-300' },
  { id: 'IRON', short: 'Fe', label: 'Iron', tone: 'text-sky-300' },
  { id: 'GOLD', short: 'Au', label: 'Gold', tone: 'text-amber-300' },
  { id: 'TECH_RUSH', short: 'Tech', label: 'Tech Rush', tone: 'text-cyan-300' },
  { id: 'MAX_ARMY', short: 'Army', label: 'Max Army', tone: 'text-rose-300' },
  { id: 'FORTIFY', short: 'Fort', label: 'Fortify', tone: 'text-indigo-300' },
];

const UPGRADE_ICON_MAP: Record<UpgradeId, AtlasIconId> = {
  HARVEST_YIELD: 'REPAIR',
  MILITARY_ARMORY: 'WAR_FORGE',
  KEEN_ARROWS: 'ARCHER',
  LEGION_DRILL: 'RALLY',
  KEEP_FORTIFICATIONS: 'TOWER',
  WAR_FORGE_BLADES: 'WAR_FORGE',
  SOVEREIGN_PLATING: 'SHIELD',
};

const AtlasThumb: React.FC<{ src: string | null; alt: string; size?: number }> = ({
  src,
  alt,
  size = 18,
}) => {
  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      className="rounded border border-slate-600/80 shrink-0 object-cover bg-slate-950"
      draggable={false}
    />
  );
};

type ResourceIconKind = 'WOOD' | 'IRON' | 'COAL' | 'GOLD' | 'SUPPLY';

const ResourceIcon: React.FC<{ kind: ResourceIconKind; danger?: boolean; size?: number }> = ({
  kind,
  danger = false,
  size = 13,
}) => {
  if (kind === 'WOOD') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
        <path d="M8 1.5L13 8.5H10.2L12.5 12H3.5L5.8 8.5H3L8 1.5Z" fill="#34d399" />
        <rect x="6.7" y="12" width="2.6" height="2.8" rx="0.5" fill="#d97706" />
      </svg>
    );
  }
  if (kind === 'IRON') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
        <polygon points="3.5,5 12.5,5 14.5,11 1.5,11" fill="#7dd3fc" />
        <polygon points="3.5,5 12.5,5 10.8,7.6 5.2,7.6" fill="#e0f2fe" />
      </svg>
    );
  }
  if (kind === 'COAL') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
        <polygon points="8,1.5 13.5,5 12,12.5 4,12.5 2.5,5" fill="#475569" stroke="#94a3b8" strokeWidth="1" />
        <polygon points="8,5.2 10.4,8 8,10.8 5.6,8" fill="#f97316" />
      </svg>
    );
  }
  if (kind === 'GOLD') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
        <polygon points="8,1.5 13.5,4.7 13.5,11.3 8,14.5 2.5,11.3 2.5,4.7" fill="#f59e0b" />
        <polygon points="8,3.6 11.2,5.5 11.2,10.5 8,12.4 4.8,10.5 4.8,5.5" fill="#fde047" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="shrink-0" aria-hidden="true">
      <path
        d="M8 1.5L13 3.5V7.6C13 10.9 10.8 13.2 8 14.5C5.2 13.2 3 10.9 3 7.6V3.5L8 1.5Z"
        fill={danger ? '#f87171' : '#60a5fa'}
      />
      <path d="M8 3.6V12.2" stroke="#0f172a" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
};

const MiniMap: React.FC<{
  engine: GameEngine;
  stats: GameStats;
  onJumpTo: (x: number, y: number) => void;
}> = ({ engine, stats, onJumpTo }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const handleClick = (e: React.MouseEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * GRID_SIZE);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * GRID_SIZE);
    onJumpTo(x, y);
  };

  useEffect(() => {
    const renderMini = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const imgData = ctx.createImageData(GRID_SIZE, GRID_SIZE);
      const data = imgData.data;

      for (let i = 0; i < engine.tiles.length; i++) {
        const t = engine.tiles[i];
        const idx = i * 4;
        let r = 6,
          g = 13,
          b = 24;

        if (t.explored) {
          if (t.terrain === TerrainType.WATER) {
            r = 29;
            g = 78;
            b = 216;
          } else if (t.terrain !== TerrainType.VOID) {
            if (t.isScorched) {
              r = 62;
              g = 48;
              b = 40;
            } else {
              r = 25;
              g = 78;
              b = 46;
            }
          }
          if (t.terrain === TerrainType.MOUNTAIN) {
            r = 85;
            g = 94;
            b = 108;
          }
          if (t.terrain === TerrainType.GOLD_VEIN) {
            r = 217;
            g = 119;
            b = 6;
          }
          if (t.isSuperMineral && t.resourceAmount > 0) {
            r = 34;
            g = 211;
            b = 238;
          }
          if (t.trapType && t.trapType !== 'NONE') {
            r = 249;
            g = 115;
            b = 22;
          }
          if (t.terrain === TerrainType.FLAG) {
            r = t.flagClaimed ? 250 : t.ownerId === AI_ID ? 239 : 251;
            g = t.flagClaimed ? 204 : t.ownerId === AI_ID ? 68 : 191;
            b = t.flagClaimed ? 21 : t.ownerId === AI_ID ? 68 : 36;
          }
          if (t.ownerId === PLAYER_ID) {
            r = t.structureType !== StructureType.NONE ? 96 : 59;
            g = t.structureType !== StructureType.NONE ? 165 : 130;
            b = t.structureType !== StructureType.NONE ? 250 : 246;
          } else if (t.ownerId === AI_ID) {
            r = t.structureType !== StructureType.NONE ? 239 : 165;
            g = t.structureType !== StructureType.NONE ? 68 : 42;
            b = t.structureType !== StructureType.NONE ? 68 : 42;
          }
        }

        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
      ctx.putImageData(imgData, 0, 0);

      if (stats.cities && stats.cities.length > 0) {
        stats.cities.forEach((city) => {
          const isAct = city.id === stats.activeCityId;
          ctx.fillStyle = isAct ? '#fbbf24' : '#ffffff';
          ctx.fillRect(city.x - 1, city.y - 1, 3, 3);
        });
      } else if (stats.castlePos) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(stats.castlePos.x - 1, stats.castlePos.y - 1, 3, 3);
      }
      if (stats.enemyCastlePos) {
        const ec = engine.tiles[stats.enemyCastlePos.y * GRID_SIZE + stats.enemyCastlePos.x];
        if (ec && ec.explored) {
          ctx.fillStyle = '#fca5a5';
          ctx.fillRect(stats.enemyCastlePos.x - 1, stats.enemyCastlePos.y - 1, 3, 3);
        }
      }

      const showAllPickups = engine.hasHeroRelic('WATCHER_LENS');
      engine.tiles.forEach((t) => {
        if (!t.pickup) return;
        if (!t.explored && !showAllPickups) return;
        const isHighChest = t.pickup.kind === 'CHEST' && (t.pickup.rating || 1) >= 3;
        ctx.fillStyle =
          t.pickup.kind === 'CHEST'
            ? CHEST_RATING_TIERS[t.pickup.rating || 1]?.badgeColor || '#fbbf24'
            : t.pickup.kind === 'SHRINE'
            ? '#2dd4bf'
            : t.pickup.kind === 'RELIC'
            ? '#c084fc'
            : '#38bdf8';
        const sz = isHighChest ? 3 : 2;
        ctx.fillRect(t.x, t.y, sz, sz);
      });

      let heroUnitMini: Unit | null = null;
      engine.units.forEach((u) => {
        const tile = engine.tiles[Math.round(u.y) * GRID_SIZE + Math.round(u.x)];
        if (u.ownerId === PLAYER_ID) {
          if (u.type === UnitType.HERO) {
            heroUnitMini = u;
          } else {
            ctx.fillStyle = u.unitClass === UnitClass.WORKER ? '#fde047' : '#93c5fd';
            ctx.fillRect(Math.round(u.x), Math.round(u.y), 2, 2);
          }
        } else if (u.ownerId === AI_ID && tile && tile.visible) {
          ctx.fillStyle = u.isBoss || u.isChestGuardian ? '#fb923c' : '#f87171';
          const sz = u.isBoss || u.isChestGuardian ? 3 : 2;
          ctx.fillRect(Math.round(u.x), Math.round(u.y), sz, sz);
        }
      });

      if (heroUnitMini) {
        const hx = Math.round((heroUnitMini as Unit).x);
        const hy = Math.round((heroUnitMini as Unit).y);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(hx - 1, hy - 1, 3, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(hx, hy, 1, 1);
      }

      // Unmistakable Pulsing Directional Raid Threat Arc & Arrow on River Crossing
      const flank = stats.nextWaveFlank || 'BRIDGE';
      const flankY = THREAT_FLANK_INFO[flank]?.riverY ?? 30;
      const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.009);
      const urgent = stats.nextWaveInSeconds <= 15;
      const strokeCol = urgent
        ? `rgba(239, 68, 68, ${0.65 + pulse * 0.35})`
        : `rgba(245, 158, 11, ${0.55 + pulse * 0.4})`;

      ctx.save();
      // Pulsing threat arc facing westward toward player base
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(31, flankY, 4.5 + pulse * 2.2, Math.PI * 0.65, Math.PI * 1.35);
      ctx.stroke();

      // Solid directional arrow head pointing west
      ctx.fillStyle = urgent ? '#ef4444' : '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(24.5 - pulse * 1.2, flankY);
      ctx.lineTo(31.5, flankY - 3.6);
      ctx.lineTo(29.8, flankY);
      ctx.lineTo(31.5, flankY + 3.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    renderMini();
    const interval = setInterval(renderMini, 180);
    return () => clearInterval(interval);
  }, [engine, stats.castlePos, stats.cities?.length, stats.activeCityId, stats.nextWaveFlank, stats.nextWaveInSeconds, stats.hero?.pickupsCollected, stats.hero?.relics?.length]);

  return (
    <canvas
      ref={canvasRef}
      width={GRID_SIZE}
      height={GRID_SIZE}
      className="w-full h-full cursor-pointer block"
      style={{ imageRendering: 'pixelated' }}
      onClick={handleClick}
      title="Tap to pan camera"
    />
  );
};

const HUD: React.FC<HUDProps> = ({
  engine,
  stats,
  activeDrawer,
  selectedUnit,
  selectedTile,
  selectedStructure,
  legionMode,
  commandMode,
  onSetDrawer,
  onCloseDrawer,
  onSelectUnitPill,
  onSelectLegion,
  onSelectLegionGroup,
  onFormNewLegion,
  onAssignUnitLegionGroup,
  onSelectHero,
  onSetHeroStance,
  onUseHeroScroll,
  onResolvePendingRelic,
  onSendHeroTo,
  onRallyLegion,
  onToggleLegionFormed,
  onToggleLegionAutoJoin,
  onTriggerFocusVolley,
  onTriggerWarCry,
  onToggleAttackMove,
  onToggleRallyAll,
  onToggleDefendBase,
  onSetResourcePriority,
  onClearCommandMode,
  onToggleUnitLegion,
  onTrainUnit,
  onResearchUpgrade,
  onAutoMine,
  onCycleWorker,
  onUpgradePerimeter,
  onUpgradeTowerInsert,
  onReinforceSettlement,
  onCounterAttackEast,
  onUpgradeCastleWindow,
  onUpgradeCastleWing,
  onToggleGateLockdown,
  onToggleMilitiaWatch,
  onToggleCitadelBeacon,
  onStartGame,
  onQuickPlaceCastle,
  onRestart,
  buildMode,
  onSetBuildMode,
  trapMode,
  onSetTrapMode,
  showGrid,
  onToggleGrid,
  muted,
  onToggleMute,
  onZoomChange,
  onJumpTo,
  hasSavedGame,
  savedFlashText,
  onSaveGame,
  onLoadGame,
  onChooseDoctrine,
  onToggleTelemetry,
  onReplaceNode,
  onRecallWounded,
  onCycleVeteran,
  onQueueForwardDepot,
  onTransmute,
  onActivateOvercharge,
  onSelectCity,
  onUpgradeCity,
  onSetCityCharter,
  onFoundSecondCity,
  onBuyHero,
  onUpgradeHeroPower,
  onUpgradeHeroTactic,
  onTriggerHeroPower,
  onSetLegionFormation,
  onReinforceLegion,
}) => {
  const [now, setNow] = useState(() => performance.now());
  const [priorityMenuOpen, setPriorityMenuOpen] = useState(false);
  const [showQueuedAlerts, setShowQueuedAlerts] = useState(false);
  const [, setIconsReady] = useState(() => iconAtlas.isReady());

  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 400);
    iconAtlas.init();
    const unsub = iconAtlas.onReady(() => setIconsReady(true));
    return () => {
      clearInterval(id);
      unsub();
    };
  }, []);

  const weatherMeta = WEATHER_INFO[stats.weather] || WEATHER_INFO.CLEAR;

  const totalTiles = stats.territory + stats.redTerritory;
  const bluePct = totalTiles > 0 ? Math.max(5, Math.min(95, (stats.territory / totalTiles) * 100)) : 50;

  const activeCity =
    stats.cities?.find((c) => c.id === stats.activeCityId) ||
    stats.cities?.find((c) => c.isCapital) ||
    stats.cities?.[0];
  const activeCityLevel = activeCity ? activeCity.level : stats.castleLevel;
  const currentTier = CASTLE_TIERS.find((t) => t.level === activeCityLevel) || CASTLE_TIERS[0];
  const nextTier = CASTLE_TIERS.find((t) => t.level === activeCityLevel + 1);

  const canUpgradeCastle =
    !!nextTier &&
    stats.wood >= nextTier.wood &&
    stats.iron >= nextTier.iron &&
    stats.coal >= nextTier.coal &&
    stats.gold >= nextTier.gold;

  const activeLegionId = stats.activeLegionId || 1;
  const activeFormationId: LegionFormationId = stats.legionFormations?.[activeLegionId] || 'WEDGE';
  const soloCombatReadyCount = engine.units.filter(
    (u) =>
      u.ownerId === PLAYER_ID &&
      u.type === UnitType.MINION &&
      u.unitClass !== UnitClass.WORKER &&
      u.health > 0 &&
      (!u.inLegion || (u.legionGroupId ?? 0) === 0)
  ).length;
  const cityCount = stats.cities?.length || (stats.castlePos ? 1 : 0);
  const villageDef = ENTITY_DEFINITIONS.structures[StructureType.CASTLE];
  const canFoundVillage =
    cityCount < 5 &&
    stats.wood >= villageDef.wood &&
    stats.iron >= villageDef.iron &&
    stats.gold >= villageDef.gold;

  const supplyFull = false;
  const workerDef = ENTITY_DEFINITIONS.units[UnitClass.WORKER];
  const canTrainWorker = stats.wood >= workerDef.wood;

  const militaryUnits =
    typeof engine.getMilitaryUnits === 'function'
      ? engine.getMilitaryUnits()
      : engine.units.filter((u) => u.ownerId === PLAYER_ID && u.unitClass !== UnitClass.WORKER);
  const castleRangeWorkers =
    typeof engine.getCastleRangeUnits === 'function'
      ? engine.getCastleRangeUnits()
      : stats.castlePos
      ? engine.units.filter(
          (u) =>
            u.ownerId === PLAYER_ID &&
            u.unitClass === UnitClass.WORKER &&
            hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, stats.castlePos!) <= 8
        )
      : [];

  const latestLog = stats.logs[0];
  const showToast = latestLog && now - latestLog.time < 3500;
  const heroProfiles = stats.heroes || [];
  const activeHeroProfile =
    heroProfiles.find((h) => h.id === stats.activeHeroId) ||
    heroProfiles.find((h) => h.hired) ||
    heroProfiles[0];
  const heroUnit =
    militaryUnits.find((u) => u.type === UnitType.HERO && u.heroId === activeHeroProfile?.id) ||
    militaryUnits.find((u) => u.type === UnitType.HERO);
  const heroExists = Boolean(heroUnit);
  const hiredHeroProfiles = heroProfiles.filter((h) => h.hired);
  const currentPrio = PRIORITY_OPTIONS.find((p) => p.id === stats.resourcePriority) || PRIORITY_OPTIONS[0];
  const damagedStructForWorker =
    selectedUnit && selectedUnit.unitClass === UnitClass.WORKER
      ? engine.findNearestDamagedFriendlyStructure(
          Math.round(selectedUnit.x),
          Math.round(selectedUnit.y)
        )
      : null;

  const woundedMilitaryCount = militaryUnits.filter((u) => {
    const thr = u.type === UnitType.HERO ? 0.35 : 0.6;
    return u.health > 0 && u.health / Math.max(1, u.maxHealth) <= thr;
  }).length;
  const veteranUnits = militaryUnits
    .filter((u) => u.kills >= 2 || (u.lineageTier || 1) >= 2 || (u.veterancy || 0) >= 1)
    .sort((a, b) => (b.lineageTier || 1) * 10 + b.kills - ((a.lineageTier || 1) * 10 + a.kills));
  const hasReplacementPing = Boolean(stats.nodePings?.some((p) => p.reason === 'REPLACEMENT'));
  const flankMeta = THREAT_FLANK_INFO[stats.nextWaveFlank || 'BRIDGE'];
  const archMeta = WAVE_ARCHETYPE_INFO[stats.nextWaveArchetype || 'BALANCED'];

  const renderResourcePills = (compact: boolean) => (
    <>
      <span className="flex items-center gap-1 shrink-0" title={`Wood (${formatNumber(stats.wood)})`}>
        <ResourceIcon kind="WOOD" size={compact ? 12 : 13} />
        <b className="text-emerald-300 font-semibold">{formatNumber(stats.wood)}</b>
      </span>
      <span className="flex items-center gap-1 shrink-0" title={`Iron (${formatNumber(stats.iron)})`}>
        <ResourceIcon kind="IRON" size={compact ? 12 : 13} />
        <b className="text-sky-300 font-semibold">{formatNumber(stats.iron)}</b>
      </span>
      <span className="flex items-center gap-1 shrink-0" title={`Coal (${formatNumber(stats.coal)})`}>
        <ResourceIcon kind="COAL" size={compact ? 12 : 13} />
        <b className="text-slate-200 font-semibold">{formatNumber(stats.coal)}</b>
      </span>
      <span className="flex items-center gap-1 shrink-0" title={`Gold (${formatNumber(stats.gold)})`}>
        <ResourceIcon kind="GOLD" size={compact ? 12 : 13} />
        <b className="text-amber-300 font-semibold">{formatNumber(stats.gold)}</b>
      </span>
      <span className="flex items-center gap-1 shrink-0" title={`Active Units (${stats.supplyUsed} / Unlimited)`}>
        <ResourceIcon kind="SUPPLY" danger={false} size={compact ? 12 : 13} />
        <b className="text-blue-300 font-semibold">
          {stats.supplyUsed}/∞
        </b>
      </span>
    </>
  );

  // Compute immediate "Next Step" evolution recommendation for Build / Tech tree
  const nextStep = (() => {
    if (stats.depotCount === 0) {
      const def = ENTITY_DEFINITIONS.structures[StructureType.STORAGE_DEPOT];
      return {
        kind: 'BUILD' as const,
        structureType: StructureType.STORAGE_DEPOT,
        title: 'Build Storage Depot',
        subtitle: 'Expand forward resource drop-off & territory',
        unlocksNext: ['Forward Ore & Wood Drop-off', 'Expanded Perimeter'],
        wood: def.wood,
        iron: def.iron,
        coal: def.coal,
        gold: def.gold,
        canAct: stats.wood >= def.wood,
      };
    }
    if (stats.castleLevel === 1 && nextTier) {
      return {
        kind: 'CASTLE' as const,
        structureType: StructureType.CASTLE,
        title: `Upgrade → ${nextTier.name} (T2)`,
        subtitle: 'Unlocks military & economic tech buildings',
        unlocksNext: ['Barracks', 'Mining Guild', 'Blacksmith', 'Footman & Archer'],
        wood: nextTier.wood,
        iron: nextTier.iron,
        coal: nextTier.coal,
        gold: nextTier.gold,
        canAct: canUpgradeCastle,
      };
    }
    if (stats.castleLevel >= 2 && stats.barracksCount === 0) {
      const def = ENTITY_DEFINITIONS.structures[StructureType.BARRACKS];
      return {
        kind: 'BUILD' as const,
        structureType: StructureType.BARRACKS,
        title: 'Build Barracks',
        subtitle: 'Muster your standing army against Orc raids',
        unlocksNext: ['Footman (Melee)', 'Archer (Ranged)', 'Legion Expansion'],
        wood: def.wood,
        iron: def.iron,
        coal: def.coal,
        gold: def.gold,
        canAct: stats.wood >= def.wood && stats.iron >= def.iron,
      };
    }
    if (stats.castleLevel >= 2 && stats.workshopCount === 0) {
      const def = ENTITY_DEFINITIONS.structures[StructureType.WORKSHOP];
      return {
        kind: 'BUILD' as const,
        structureType: StructureType.WORKSHOP,
        title: 'Build Mining Guild',
        subtitle: 'Unlock economy, armor & Legion drill upgrades',
        unlocksNext: ['Iron Weapons', 'Longbow Quiver', 'Legion Drill'],
        wood: def.wood,
        iron: def.iron,
        coal: def.coal,
        gold: def.gold,
        canAct: stats.wood >= def.wood && stats.iron >= def.iron,
      };
    }
    if (stats.castleLevel === 2 && nextTier) {
      return {
        kind: 'CASTLE' as const,
        structureType: StructureType.CASTLE,
        title: `Upgrade → ${nextTier.name} (T3)`,
        subtitle: 'Keep mounts arrow turrets & unlocks Gryphon Rider',
        unlocksNext: ['Gryphon Rider', 'Keep Turrets', '+300 Keep HP'],
        wood: nextTier.wood,
        iron: nextTier.iron,
        coal: nextTier.coal,
        gold: nextTier.gold,
        canAct: canUpgradeCastle,
      };
    }
    if (stats.castleLevel >= 2 && stats.stablesCount === 0) {
      const def = ENTITY_DEFINITIONS.structures[StructureType.STABLES];
      return {
        kind: 'BUILD' as const,
        structureType: StructureType.STABLES,
        title: 'Build Stables',
        subtitle: 'Unlocks fast heavy cavalry across bridges',
        unlocksNext: ['Heavy Knight', '+2 Supply', '+20% Cav Speed'],
        wood: def.wood,
        iron: def.iron,
        coal: def.coal,
        gold: def.gold,
        canAct: stats.wood >= def.wood && stats.iron >= def.iron && stats.gold >= def.gold,
      };
    }
    if (stats.castleLevel >= 2 && stats.blacksmithCount === 0) {
      const def = ENTITY_DEFINITIONS.structures[StructureType.BLACKSMITH];
      return {
        kind: 'BUILD' as const,
        structureType: StructureType.BLACKSMITH,
        title: 'Build Blacksmith',
        subtitle: 'Grants +1 Armor aura & unlocks siege engines',
        unlocksNext: ['Catapult Siege', '+1 Armor Aura'],
        wood: def.wood,
        iron: def.iron,
        coal: def.coal,
        gold: def.gold,
        canAct: stats.wood >= def.wood && stats.iron >= def.iron,
      };
    }
    if (nextTier) {
      return {
        kind: 'CASTLE' as const,
        structureType: StructureType.CASTLE,
        title: `Upgrade → ${nextTier.name} (T${nextTier.level})`,
        subtitle: nextTier.bonusText,
        unlocksNext: ['+400 Keep HP', 'Max Carry & Harvest'],
        wood: nextTier.wood,
        iron: nextTier.iron,
        coal: nextTier.coal,
        gold: nextTier.gold,
        canAct: canUpgradeCastle,
      };
    }
    return null;
  })();

  const structureCounts: Record<number, number> = {
    [StructureType.STORAGE_DEPOT]: stats.depotCount,
    [StructureType.LUMBER_MILL]: stats.lumberMillCount,
    [StructureType.TOWER]: stats.towerCount,
    [StructureType.STONE_WALL]: stats.wallCount,
    [StructureType.BARRACKS]: stats.barracksCount,
    [StructureType.WORKSHOP]: stats.workshopCount,
    [StructureType.BLACKSMITH]: stats.blacksmithCount,
    [StructureType.STABLES]: stats.stablesCount,
  };

  const renderPerimeterControls = (tile: Tile) => {
    const liveTile = engine.tiles[tile.y * GRID_SIZE + tile.x] || tile;
    if (liveTile.ownerId !== PLAYER_ID || !(liveTile.outerEdgeMask || 0)) return null;

    const pLevel = liveTile.perimeterDefenseLevel || 1;
    const currentTierDef =
      PERIMETER_TIERS.find((p) => p.level === pLevel) || PERIMETER_TIERS[0];
    const nextTierDef = PERIMETER_TIERS.find((p) => p.level === pLevel + 1);
    const canUpgradeWall =
      !!nextTierDef && stats.wood >= nextTierDef.wood && stats.iron >= nextTierDef.iron;

    const iLevel = liveTile.towerInsertLevel || 0;
    const currentInsertDef =
      iLevel > 0 ? TOWER_INSERT_TIERS.find((ti) => ti.level === iLevel) : undefined;
    const nextInsertDef = TOWER_INSERT_TIERS.find((ti) => ti.level === iLevel + 1);
    const canUpgradeInsert =
      !!nextInsertDef && stats.wood >= nextInsertDef.wood && stats.iron >= nextInsertDef.iron;

    const hp = Math.round(liveTile.perimeterHealth ?? currentTierDef.maxHealth);
    const maxHp = Math.round(liveTile.perimeterMaxHealth ?? currentTierDef.maxHealth);

    return (
      <div className="pt-2 mt-1.5 border-t border-slate-800/90 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-mono text-sky-300 truncate">
            {currentTierDef.name} ({hp}/{maxHp} HP)
            {currentInsertDef ? ` · ${currentInsertDef.name}` : ''}
          </span>
          <span className="font-mono text-slate-400 shrink-0">
            {(liveTile.gateEdgeMask || 0) > 0 ? 'Road Gate' : 'Outer Edge'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={() => onUpgradePerimeter(liveTile.x, liveTile.y)}
            disabled={!nextTierDef || !canUpgradeWall}
            className={`px-2 py-1 rounded-lg border text-left text-[10px] font-semibold transition-colors cursor-pointer ${
              !nextTierDef
                ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300 cursor-default'
                : canUpgradeWall
                ? 'bg-slate-800 hover:bg-slate-700 border-sky-400/70 text-white'
                : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            <div className="truncate">
              {nextTierDef ? nextTierDef.name : 'Stone Curtain Max'}
            </div>
            {nextTierDef && (
              <div className="font-mono text-[9px] text-amber-300 truncate">
                {nextTierDef.wood}W {nextTierDef.iron}Fe
              </div>
            )}
          </button>

          <button
            onClick={() => onUpgradeTowerInsert(liveTile.x, liveTile.y)}
            disabled={!nextInsertDef || !canUpgradeInsert}
            className={`px-2 py-1 rounded-lg border text-left text-[10px] font-semibold transition-colors cursor-pointer ${
              !nextInsertDef
                ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300 cursor-default'
                : canUpgradeInsert
                ? 'bg-slate-800 hover:bg-slate-700 border-amber-400/70 text-white'
                : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            <div className="truncate">
              {nextInsertDef ? `+${nextInsertDef.name}` : 'Ballista Max'}
            </div>
            {nextInsertDef && (
              <div className="font-mono text-[9px] text-amber-300 truncate">
                {nextInsertDef.wood}W {nextInsertDef.iron}Fe
              </div>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between overflow-hidden text-slate-100 font-sans">
      {/* TITLE SCREEN OVERLAY */}
      {stats.phase === GamePhase.TITLE && (
        <div className="absolute inset-0 z-50 pointer-events-auto bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-[#090e17]/95 border border-slate-700/80 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-5">
            <div className="space-y-1.5">
              <p className="text-xs font-mono text-amber-400 tracking-wide">
                Hex-Grid Kingdom RTS
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
                Sovereign Pixel
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                Place your Timber Keep, allocate workers across Wood, Iron &amp; Gold, build Depots &amp; Barracks, and raze the Orc Barracks in the east.
              </p>
            </div>

            <div className="space-y-2.5 border-y border-slate-800 py-4 text-sm text-slate-200">
              <div className="flex items-start gap-3">
                <span className="font-mono text-amber-400 font-semibold w-5 shrink-0">01</span>
                <span>Use the Focus toggle or tap resource hexes directly to steer workers and avoid Iron bottlenecks.</span>
              </div>
              <div className="flex items-start gap-3">
                <span className="font-mono text-amber-400 font-semibold w-5 shrink-0">02</span>
                <span>Climb the Evolution Tree to Tier 2 Stone Citadel for Barracks, Knights, Catapults &amp; Armory upgrades.</span>
              </div>
              <div className="flex items-start gap-3">
                <span className="font-mono text-amber-400 font-semibold w-5 shrink-0">03</span>
                <span>Use Rally All, Defend Base &amp; Hero Legion to survive waves and destroy the Orc War Barracks.</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 flex-wrap">
              {hasSavedGame && (
                <button
                  onClick={onLoadGame}
                  className="min-h-[44px] px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-sky-500/60 text-sky-200 font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Resume Saved
                </button>
              )}
              <button
                onClick={onStartGame}
                className="min-h-[44px] px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Start Game
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PLACE CASTLE BANNER */}
      {stats.phase === GamePhase.PLACE_CASTLE && (
        <div className="mt-3 mx-auto z-40 pointer-events-auto max-w-lg w-[94%] bg-[#090e17]/92 backdrop-blur-md border border-amber-500/75 rounded-xl shadow-2xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-amber-400 truncate">
              Place Timber Keep
            </h2>
            <p className="text-[11px] text-slate-300 truncate">
              Tap any green hex on the western continent.
            </p>
          </div>
          <button
            onClick={onQuickPlaceCastle}
            className="min-h-[40px] px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Quick Place
          </button>
        </div>
      )}

      {/* ACTIVE GAME MOBILE RTS HUD: SLIM DARK-GLASS TOP BAR + LEFT/RIGHT RAILS + COLLAPSIBLE PANELS */}
      {stats.phase !== GamePhase.TITLE && stats.phase !== GamePhase.PLACE_CASTLE && (
        <>
          {/* TOP BAR (UNIFIED XBOX-ONE BEVELED CONSOLE STRIP, ZERO CLIPPING ON MOBILE) */}
          <header className="shrink-0 w-full bg-gradient-to-b from-[#131d30]/95 to-[#080d17]/95 backdrop-blur-md border-b border-slate-600/80 border-t border-t-white/15 shadow-[0_6px_22px_rgba(0,0,0,0.55)] pointer-events-auto z-30">
            {/* Desktop single-row strip */}
            <div className="hidden sm:flex max-w-7xl mx-auto px-3 h-[44px] items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 font-mono tabular-nums text-[12px] min-w-0">
                {renderResourcePills(false)}
                <button
                  onClick={() => {
                    if (stats.castlePos) onJumpTo(stats.castlePos.x, stats.castlePos.y);
                    onSetDrawer(activeDrawer === 'CASTLE' ? 'NONE' : 'CASTLE');
                  }}
                  className="px-2 py-0.5 rounded-md bg-slate-800/90 border border-slate-600/80 text-amber-300 hover:border-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
                  title="Castle Tier & Health"
                >
                  T{stats.castleLevel} · {Math.round(stats.baseHealth)} HP
                </button>
                <span
                  className={`whitespace-nowrap shrink-0 font-semibold ${
                    stats.nextWaveInSeconds <= 10 ? 'text-red-400' : 'text-amber-300'
                  }`}
                  title={`Next Orc Raid: ${archMeta.label} via ${flankMeta.label}`}
                >
                  Next Raid: {stats.nextWaveInSeconds}s · {flankMeta.short} ·{' '}
                  <span style={{ color: archMeta.color }}>{archMeta.short}</span>
                </span>
                <span
                  className="px-1.5 py-0.5 rounded bg-slate-800/80 border border-slate-700/80 text-[10px] font-mono whitespace-nowrap shrink-0"
                  style={{ color: weatherMeta.color }}
                  title={weatherMeta.summary}
                >
                  {weatherMeta.label}
                </span>
                <span
                  className="px-1.5 py-0.5 rounded bg-slate-800/80 border border-amber-500/40 text-[10px] font-mono text-amber-300 whitespace-nowrap shrink-0"
                  title="Capture-the-Flag Outposts Claimed"
                >
                  Flags {stats.flagsCaptured}/{stats.flagsTotal}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => onZoomChange(0.2)}
                  className="h-7 w-7 bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 rounded-md text-[11px] font-mono text-white cursor-pointer flex items-center justify-center"
                  title="Zoom In"
                >
                  +
                </button>
                <button
                  onClick={() => onZoomChange(-0.2)}
                  className="h-7 w-7 bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 rounded-md text-[11px] font-mono text-white cursor-pointer flex items-center justify-center"
                  title="Zoom Out"
                >
                  -
                </button>
                <button
                  onClick={onToggleGrid}
                  className={`h-7 px-2 border rounded-md text-[11px] font-medium cursor-pointer inline-flex items-center whitespace-nowrap ${
                    showGrid
                      ? 'bg-amber-500 border-amber-300 text-slate-950 font-semibold'
                      : 'bg-slate-800/90 hover:bg-slate-700 border-slate-600/80 text-slate-200'
                  }`}
                >
                  Grid
                </button>
                <button
                  onClick={onToggleMute}
                  className="h-7 px-2 bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 rounded-md text-[11px] font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  {muted ? 'Mute' : 'SFX'}
                </button>
                <button
                  onClick={onRestart}
                  className="h-7 px-2 bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 rounded-md text-[11px] font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Mobile (< sm) crisp clip-free 2-row compact header */}
            <div className="sm:hidden flex flex-col">
              <div className="px-2 h-[34px] flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 font-mono tabular-nums text-[11px] min-w-0">
                  <button
                    onClick={() => {
                      if (stats.castlePos) onJumpTo(stats.castlePos.x, stats.castlePos.y);
                      onSetDrawer(activeDrawer === 'CASTLE' ? 'NONE' : 'CASTLE');
                    }}
                    className="px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-600/80 text-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    T{stats.castleLevel} · {Math.round(stats.baseHealth)} HP
                  </button>
                  <span
                    className={`whitespace-nowrap shrink-0 font-semibold ${
                      stats.nextWaveInSeconds <= 10 ? 'text-red-400' : 'text-amber-300'
                    }`}
                    title={`${archMeta.label} via ${flankMeta.label}`}
                  >
                    Raid: {stats.nextWaveInSeconds}s · {flankMeta.short}
                  </span>
                  <span
                    className="px-1 py-px rounded bg-slate-800/80 border border-slate-700/75 text-[9px] font-mono whitespace-nowrap shrink-0"
                    style={{ color: weatherMeta.color }}
                    title={weatherMeta.summary}
                  >
                    {weatherMeta.label}
                  </span>
                  <span
                    className="px-1 py-px rounded bg-slate-800/80 border border-amber-500/40 text-[9px] font-mono text-amber-300 whitespace-nowrap shrink-0"
                    title="CTF Flags Captured"
                  >
                    F:{stats.flagsCaptured}/{stats.flagsTotal}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => onZoomChange(0.2)}
                    className="h-6 w-6 bg-slate-800/90 border border-slate-600/80 rounded text-[11px] font-mono text-white cursor-pointer flex items-center justify-center"
                    aria-label="Zoom In"
                  >
                    +
                  </button>
                  <button
                    onClick={() => onZoomChange(-0.2)}
                    className="h-6 w-6 bg-slate-800/90 border border-slate-600/80 rounded text-[11px] font-mono text-white cursor-pointer flex items-center justify-center"
                    aria-label="Zoom Out"
                  >
                    -
                  </button>
                  <button
                    onClick={onToggleMute}
                    className="h-6 px-1.5 bg-slate-800/90 border border-slate-600/80 rounded text-[10px] font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    {muted ? 'Mute' : 'SFX'}
                  </button>
                  <button
                    onClick={onRestart}
                    className="h-6 px-1.5 bg-slate-800/90 border border-slate-600/80 rounded text-[10px] font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <div className="px-2.5 h-[26px] border-t border-slate-800/80 flex items-center justify-between font-mono tabular-nums text-[11px]">
                {renderResourcePills(true)}
              </div>
            </div>

            <div className="w-full h-0.5 flex bg-slate-800">
              <div className="bg-blue-500 transition-all duration-500" style={{ width: `${bluePct}%` }} />
              <div className="bg-red-600 flex-1" />
            </div>
          </header>

          {/* OPEN CENTER STAGE + LEFT/RIGHT SIDE RAILS */}
          <div className="flex-1 relative min-h-0 flex justify-between p-1.5 sm:p-2.5 pointer-events-none">
            {/* LEFT SIDE RAIL: MINIMAP + BUILD/TECH + WORKER PRIORITY & ECONOMY */}
            <aside className="flex flex-col justify-between gap-2 w-[94px] sm:w-[108px] shrink-0 pointer-events-none z-20">
              <div className="flex flex-col gap-1.5 pointer-events-auto">
                {/* Minimap */}
                <div className="w-[92px] h-[92px] sm:w-[104px] sm:h-[104px] bg-[#090e17]/90 backdrop-blur-md border border-slate-700/75 rounded-xl overflow-hidden shadow-lg">
                  <MiniMap engine={engine} stats={stats} onJumpTo={onJumpTo} />
                </div>

                {/* Compact Save / Stats Row */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={onSaveGame}
                    className={`min-h-[34px] px-1 rounded-lg border text-[10px] font-mono font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      savedFlashText
                        ? 'bg-emerald-600/35 border-emerald-400 text-emerald-200'
                        : 'bg-[#090e17]/88 hover:bg-slate-800 border-slate-700/80 text-sky-300'
                    }`}
                    title={savedFlashText || 'Save local checkpoint'}
                  >
                    {savedFlashText ? 'Saved ✓' : 'Save'}
                  </button>
                  <button
                    onClick={onToggleTelemetry}
                    className={`min-h-[34px] px-1 rounded-lg border text-[10px] font-mono font-semibold cursor-pointer whitespace-nowrap ${
                      stats.showTelemetry
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : 'bg-[#090e17]/88 hover:bg-slate-800 border-slate-700/80 text-slate-300'
                    }`}
                    title="Open Campaign Stats & Telemetry"
                  >
                    Stats
                  </button>
                </div>
                {savedFlashText && (
                  <div className="px-1.5 py-0.5 rounded bg-emerald-950/85 border border-emerald-500/50 text-[9px] font-mono text-emerald-300 text-center whitespace-nowrap">
                    {savedFlashText}
                  </div>
                )}

                {/* Build / Tech / Ops Drawer Toggle */}
                <button
                  onClick={() => {
                    setPriorityMenuOpen(false);
                    onSetDrawer(
                      activeDrawer === 'CASTLE' ||
                        activeDrawer === 'UPGRADES' ||
                        activeDrawer === 'OPS' ||
                        activeDrawer === 'HEROES'
                        ? 'NONE'
                        : 'CASTLE'
                    );
                  }}
                  className={`min-h-[40px] px-2 py-1 rounded-xl border text-left transition-colors backdrop-blur-md cursor-pointer ${
                    activeDrawer === 'CASTLE' ||
                    activeDrawer === 'UPGRADES' ||
                    activeDrawer === 'OPS' ||
                    activeDrawer === 'HEROES'
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-[#090e17]/88 hover:bg-slate-800/90 border-slate-700/80 text-white'
                  }`}
                >
                  <div className="text-[11px] font-semibold whitespace-nowrap truncate">
                    Build / Ops
                  </div>
                  <div className="text-[9px] font-mono text-slate-400 truncate">
                    T{stats.castleLevel} ·{' '}
                    {stats.castleOps.fortificationScore >= 25
                      ? 'Bastion'
                      : stats.barracksCount > 0
                      ? 'Rax'
                      : 'Keep'}
                  </div>
                </button>

                {/* Resource Allocation / Priority Liquid Selector */}
                <div className="relative">
                  <button
                    onClick={() => setPriorityMenuOpen((v) => !v)}
                    className={`w-full min-h-[40px] px-2 py-1 rounded-xl border text-left transition-colors backdrop-blur-md cursor-pointer ${
                      priorityMenuOpen || stats.resourcePriority !== 'BALANCED'
                        ? 'bg-sky-500/20 border-sky-400/80 text-white'
                        : 'bg-[#090e17]/88 hover:bg-slate-800/90 border-slate-700/80 text-white'
                    }`}
                    title="Set worker resource priority"
                  >
                    <div className="text-[11px] font-semibold whitespace-nowrap truncate">
                      Focus: <span className={currentPrio.tone}>{currentPrio.short}</span>
                    </div>
                    <div className="text-[9px] font-mono text-slate-400 truncate">
                      {currentPrio.label}
                    </div>
                  </button>

                  {priorityMenuOpen && (
                    <div className="absolute left-full top-0 ml-1.5 bg-[#090e17]/95 backdrop-blur-md border border-slate-700/90 rounded-xl p-1.5 shadow-2xl flex flex-col gap-1 z-40 min-w-[108px]">
                      <div className="flex items-center justify-between px-1 pb-0.5 border-b border-slate-800">
                        <span className="text-[10px] font-mono text-slate-400">ALLOCATE</span>
                        <button
                          onClick={() => setPriorityMenuOpen(false)}
                          className="text-xs text-slate-400 hover:text-white px-1 cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                      {PRIORITY_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          onClick={() => {
                            onSetResourcePriority(opt.id);
                            setPriorityMenuOpen(false);
                          }}
                          title={RESOURCE_PRIORITY_META[opt.id]?.desc}
                          className={`min-h-[30px] px-2 rounded-lg text-left text-[11px] font-semibold flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer ${
                            stats.resourcePriority === opt.id
                              ? 'bg-sky-600/35 border border-sky-400 text-white'
                              : 'hover:bg-slate-800 text-slate-300'
                          }`}
                        >
                          <span className={opt.tone}>{opt.label}</span>
                          <span className="text-[9px] font-mono opacity-80">{opt.short}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom of Left Rail: Worker Economy Actions */}
              <div className="flex flex-col gap-1.5 pointer-events-auto">
                <button
                  onClick={() => onTrainUnit(UnitClass.WORKER)}
                  disabled={!canTrainWorker}
                  className={`min-h-[40px] px-2 py-1 rounded-xl border text-left transition-colors backdrop-blur-md cursor-pointer ${
                    canTrainWorker
                      ? 'bg-[#090e17]/88 hover:bg-amber-500/20 border-amber-500/60 text-white'
                      : 'bg-[#090e17]/70 border-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <div className="text-[11px] font-semibold whitespace-nowrap truncate">+Worker</div>
                  <div className="text-[9px] font-mono text-amber-400 truncate">
                    25W · ∞
                  </div>
                </button>

                <button
                  onClick={onAutoMine}
                  disabled={stats.idleWorkerCount === 0}
                  className={`min-h-[40px] px-2 py-1 rounded-xl border text-left transition-colors backdrop-blur-md cursor-pointer ${
                    stats.idleWorkerCount > 0
                      ? 'bg-emerald-600/90 hover:bg-emerald-500 border-emerald-400 text-white'
                      : 'bg-[#090e17]/70 border-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <div className="text-[11px] font-semibold whitespace-nowrap truncate">Auto-Mine</div>
                  <div className="text-[9px] font-mono tabular-nums truncate">
                    {stats.idleWorkerCount} idle
                  </div>
                </button>

                <button
                  onClick={onCycleWorker}
                  disabled={stats.workerCount === 0}
                  className="min-h-[40px] px-2 py-1 rounded-xl border bg-[#090e17]/88 hover:bg-slate-800/90 border-slate-700/80 text-white text-left transition-colors backdrop-blur-md cursor-pointer disabled:opacity-40"
                >
                  <div className="text-[11px] font-semibold whitespace-nowrap truncate">Cycle Wk</div>
                  <div className="text-[9px] font-mono tabular-nums text-slate-400 truncate">
                    {stats.workerCount} active
                  </div>
                </button>
              </div>
            </aside>

            {/* CENTER OPEN ZONE: COMMAND PROMPTS, AUTO-DISMISS TOAST, LIQUID COLLAPSIBLE PANEL & UNIT STRIP */}
            <div className="flex-1 min-w-0 flex flex-col justify-between items-center px-1.5 pointer-events-none">
              {/* Top-Center Stronghold Siege Bar + Command Prompt / Inline Toast */}
              <div className="w-full flex flex-col items-center gap-1">
                {(stats.counterAttackActive ||
                  stats.enemyBaseHealth < stats.maxEnemyBaseHealth ||
                  stats.enemyBarracksRemaining < stats.enemyBarracksTotal) && (
                  <div className="pointer-events-auto bg-[#090e17]/90 backdrop-blur-md border border-rose-500/60 rounded-xl px-2.5 py-1 shadow-lg w-full max-w-[270px] space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums">
                      <span className="text-rose-300 font-semibold whitespace-nowrap">
                        Stronghold Siege
                      </span>
                      <span className="text-slate-300 whitespace-nowrap">
                        Rax {stats.enemyBarracksRemaining}/{stats.enemyBarracksTotal} ·{' '}
                        {Math.round(stats.enemyBaseHealth)} HP
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-red-500 to-amber-400 transition-all duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(
                              4,
                              Math.round(
                                ((1 - stats.enemyBaseHealth / Math.max(1, stats.maxEnemyBaseHealth)) *
                                  0.75 +
                                  (1 -
                                    stats.enemyBarracksRemaining /
                                      Math.max(1, stats.enemyBarracksTotal)) *
                                    0.25) *
                                  100
                              )
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {buildMode !== StructureType.NONE ? (
                  <div className="pointer-events-auto bg-[#090e17]/95 backdrop-blur-md border border-amber-500 rounded-xl px-3 py-1.5 flex items-center gap-2 shadow-xl">
                    <span className="text-[11px] font-medium text-amber-300 truncate">
                      Place {ENTITY_DEFINITIONS.structures[buildMode]?.name} (tap green hex)
                    </span>
                    <button
                      onClick={() => onSetBuildMode(StructureType.NONE)}
                      className="text-[11px] font-semibold text-white bg-slate-800 hover:bg-slate-700 px-2 py-0.5 rounded-lg border border-slate-600 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : trapMode !== 'NONE' ? (
                  <div className="pointer-events-auto bg-[#090e17]/95 backdrop-blur-md border border-sky-400 rounded-xl px-3 py-1.5 flex items-center gap-2 shadow-xl">
                    <span className="text-[11px] font-medium text-sky-300 truncate">
                      Deploy {TRAP_DEFINITIONS[trapMode]?.name} (tap hex)
                    </span>
                    <button
                      onClick={() => onSetTrapMode('NONE')}
                      className="text-[11px] font-semibold text-white bg-slate-800 hover:bg-slate-700 px-2 py-0.5 rounded-lg border border-slate-600 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : commandMode === 'RALLY_ALL' ? (
                  <div className="pointer-events-auto bg-[#090e17]/95 backdrop-blur-md border border-red-500 rounded-xl px-3 py-1.5 flex items-center gap-2 shadow-xl">
                    <span className="text-[11px] font-semibold text-red-300 truncate">
                      Rally All: tap any hex to send entire army
                    </span>
                    <button
                      onClick={onClearCommandMode}
                      className="text-[11px] font-semibold text-white bg-slate-800 hover:bg-slate-700 px-2 py-0.5 rounded-lg border border-slate-600 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : commandMode === 'ATTACK_MOVE' ? (
                  <div className="pointer-events-auto bg-[#090e17]/95 backdrop-blur-md border border-red-500 rounded-xl px-3 py-1.5 flex items-center gap-2 shadow-xl">
                    <span className="text-[11px] font-semibold text-red-300 truncate">
                      Attack-Move: tap hex to engage en route
                    </span>
                    <button
                      onClick={onClearCommandMode}
                      className="text-[11px] font-semibold text-white bg-slate-800 hover:bg-slate-700 px-2 py-0.5 rounded-lg border border-slate-600 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : showToast ? (
                  <div
                    className="bg-[#090e17]/90 backdrop-blur-md border border-slate-700/80 rounded-lg px-2.5 py-1 text-[11px] max-w-xs truncate shadow"
                    style={{ color: latestLog.color }}
                  >
                    {latestLog.text}
                  </div>
                ) : null}

                {/* ACTIVE MICRO-BATTLES LINEAGE STRIP */}
                {stats.activeBattles && stats.activeBattles.length > 0 && (
                  <div className="pointer-events-auto flex items-center gap-1.5 flex-wrap justify-center">
                    {stats.activeBattles.slice(0, 2).map((b) => {
                      const tInfo = LINEAGE_TRAIT_INFO[b.dominantTrait];
                      return (
                        <button
                          key={b.id}
                          onClick={() => onJumpTo(b.x, b.y)}
                          className="bg-[#090e17]/90 hover:bg-slate-800/95 backdrop-blur-md border border-slate-700/80 rounded-lg px-2 py-0.5 text-[10px] font-mono flex items-center gap-1.5 shadow cursor-pointer"
                          title={`Jump to ${b.name} (${b.phase})`}
                        >
                          <span className="w-2 h-2 rotate-45 shrink-0" style={{ backgroundColor: tInfo?.color || '#fbbf24' }} />
                          <span className="text-slate-100 font-semibold truncate max-w-[110px]">{b.name}</span>
                          <span className="text-amber-300">G{b.generation}</span>
                          <span className="text-slate-400">{b.phase}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* PRIORITIZED TOP-CENTER ALERTS (MAX 1-2 ITEMS, ZERO INLINE TRUNCATION) */}
                {stats.diagnostics &&
                  stats.diagnostics.length > 0 &&
                  (() => {
                    const hasCmdBanner =
                      buildMode !== StructureType.NONE ||
                      trapMode !== 'NONE' ||
                      commandMode === 'RALLY_ALL' ||
                      commandMode === 'ATTACK_MOVE';
                    const cap = showQueuedAlerts
                      ? Math.min(2, stats.diagnostics.length)
                      : hasCmdBanner || showToast
                      ? 1
                      : 2;
                    const visibleAlerts = stats.diagnostics.slice(0, cap);
                    const hiddenCount = Math.max(0, stats.diagnostics.length - visibleAlerts.length);
                    return (
                      <div className="pointer-events-auto flex flex-col items-center gap-1 max-w-[295px] w-full">
                        {visibleAlerts.map((d) => (
                          <div
                            key={d.id}
                            className="bg-[#090e17]/92 backdrop-blur-md border border-amber-500/45 rounded-lg px-2.5 py-1 text-[10px] flex items-center justify-between gap-2 shadow w-full"
                          >
                            <span className="text-amber-200 leading-snug">{d.message}</span>
                            {d.kind === 'HAUL_DISTANCE' && (
                              <button
                                onClick={() => onQueueForwardDepot(d.tilePos?.x, d.tilePos?.y)}
                                className="min-h-[28px] px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Fwd Depot
                              </button>
                            )}
                            {d.kind === 'LOW_NODE' && (
                              <button
                                onClick={() => {
                                  if (d.tilePos) onJumpTo(d.tilePos.x, d.tilePos.y);
                                  onReplaceNode(d.tilePos?.x, d.tilePos?.y);
                                }}
                                className="min-h-[28px] px-2 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Replace
                              </button>
                            )}
                            {d.kind === 'BOTTLENECK' && d.resource && (
                              <button
                                onClick={() =>
                                  onSetResourcePriority(
                                    d.resource === ResourceType.WOOD
                                      ? 'WOOD'
                                      : d.resource === ResourceType.GOLD
                                      ? 'GOLD'
                                      : d.resource === ResourceType.IRON
                                      ? 'IRON'
                                      : 'TECH_RUSH'
                                  )
                                }
                                className="min-h-[28px] px-2 py-0.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Focus
                              </button>
                            )}
                          </div>
                        ))}
                        {hiddenCount > 0 && (
                          <button
                            onClick={() => setShowQueuedAlerts((v) => !v)}
                            className="px-2 py-0.5 rounded-md bg-[#090e17]/90 border border-slate-700/80 text-[9px] font-mono text-amber-300 hover:text-amber-200 cursor-pointer whitespace-nowrap"
                          >
                            +{hiddenCount} more alert{hiddenCount > 1 ? 's' : ''}
                          </button>
                        )}
                      </div>
                    );
                  })()}
              </div>

              {/* Bottom-Center Context Hot-Actions + Quick Individual Unit Strip */}
              <div className="w-full flex flex-col items-center gap-1">
                {(stats.idleWorkerCount > 0 || canUpgradeCastle || woundedMilitaryCount > 0 || hasReplacementPing) && (
                  <div className="pointer-events-auto flex items-center gap-1 flex-wrap justify-center">
                    {stats.idleWorkerCount > 0 && (
                      <button
                        onClick={onAutoMine}
                        className="h-6 px-2 rounded-lg border bg-emerald-600/90 hover:bg-emerald-500 border-emerald-300 text-white text-[10px] font-semibold shadow cursor-pointer whitespace-nowrap"
                      >
                        Reassign Idle ({stats.idleWorkerCount})
                      </button>
                    )}
                    {canUpgradeCastle && nextTier && (
                      <button
                        onClick={() => onUpgradeCity(activeCity?.id)}
                        className="h-7 px-2.5 rounded-lg border border-t-amber-100/70 bg-amber-500/95 hover:bg-amber-400 border-amber-300 text-slate-950 text-[10px] font-bold shadow cursor-pointer whitespace-nowrap"
                      >
                        Evolve {activeCity ? activeCity.name : ''} → T{nextTier.level}
                      </button>
                    )}
                    {woundedMilitaryCount > 0 && (
                      <button
                        onClick={onRecallWounded}
                        className="h-6 px-2 rounded-lg border bg-sky-600/90 hover:bg-sky-500 border-sky-300 text-white text-[10px] font-semibold shadow cursor-pointer whitespace-nowrap"
                      >
                        Recall Wounded ({woundedMilitaryCount})
                      </button>
                    )}
                    {hasReplacementPing && (
                      <button
                        onClick={() => onReplaceNode()}
                        className="h-6 px-2 rounded-lg border bg-emerald-700/90 hover:bg-emerald-600 border-emerald-400 text-white text-[10px] font-semibold shadow cursor-pointer whitespace-nowrap"
                      >
                        Replace Node
                      </button>
                    )}
                  </div>
                )}

                {(militaryUnits.length > 0 || castleRangeWorkers.length > 0 || stats.fallenVeterans > 0) && (
                  <div className="pointer-events-auto w-full max-w-xl bg-[#090e17]/85 backdrop-blur-md border border-slate-700/75 rounded-xl px-1.5 py-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar shadow-lg">
                    {(veteranUnits.length > 0 || stats.fallenVeterans > 0) && (
                      <button
                        onClick={onCycleVeteran}
                        disabled={veteranUnits.length === 0}
                        className={`min-h-[34px] px-2.5 rounded-lg border text-[10px] font-mono font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                          veteranUnits.length > 0
                            ? 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/70 text-amber-200'
                            : 'bg-slate-900/90 border-slate-700 text-slate-400 cursor-default'
                        }`}
                        title="Cycle active Veteran units on the map"
                      >
                        ★ Vet ({veteranUnits.length}
                        {stats.fallenVeterans > 0 ? ` · ${stats.fallenVeterans}†` : ''})
                      </button>
                    )}
                    {militaryUnits.map((u) => {
                      const isSelected = !legionMode && selectedUnit?.id === u.id;
                      const hProf = u.heroId ? heroProfiles.find((h) => h.id === u.heroId) : undefined;
                      const label =
                        u.type === UnitType.HERO
                          ? hProf
                            ? hProf.name.split(' ').slice(-1)[0]
                            : 'Hero'
                          : `${UNIT_ICON[u.unitClass] || '⚔️'} ${
                              ENTITY_DEFINITIONS.units[u.unitClass]?.shortName || 'Unit'
                            } #${u.unitNumber}`;
                      const isVet = u.kills >= 2 || (u.lineageTier || 1) >= 2;
                      return (
                        <button
                          key={u.id}
                          onClick={() => onSelectUnitPill(u, false)}
                          onDoubleClick={() => onSelectUnitPill(u, true)}
                          title="Tap to select · Double-tap to inspect"
                          className={`relative min-h-[34px] px-2 rounded-lg border text-[11px] font-medium whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-600 border-emerald-300 text-white'
                              : isVet
                              ? 'bg-slate-900/95 hover:bg-slate-800 border-amber-500/55 text-slate-100'
                              : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700 text-slate-100'
                          }`}
                        >
                          <span>{label}</span>
                          {u.kills > 0 && (
                            <span className="text-[9px] font-mono text-amber-300 font-bold" title={`${u.kills} kills`}>
                              ★{u.kills}
                            </span>
                          )}
                          {(u.lineageTier || 1) >= 2 && (
                            <span className="text-[9px] font-mono text-sky-300">
                              T{u.lineageTier}
                            </span>
                          )}
                          {u.type === UnitType.MINION && u.inLegion && (
                            <span className="text-[9px] font-mono text-indigo-300" title="In Legion">
                              L{u.legionGroupId || 1}
                            </span>
                          )}
                          {u.isNew && (
                            <span className="px-1 py-px rounded bg-amber-500 text-slate-950 text-[9px] font-bold leading-none">
                              NEW
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {castleRangeWorkers.map((w) => {
                      const isSelected = selectedUnit?.id === w.id;
                      const stateTag = ACTION_SHORT[w.action] || 'Idle';
                      return (
                        <button
                          key={w.id}
                          onClick={() => onSelectUnitPill(w, false)}
                          onDoubleClick={() => onSelectUnitPill(w, true)}
                          title="Tap to select · Double-tap to inspect"
                          className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-medium whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-amber-500 border-amber-300 text-slate-950 font-semibold'
                              : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700 text-slate-200'
                          }`}
                        >
                          <span>⛏️ Wk #{w.unitNumber}</span>
                          <span
                            className={`text-[10px] font-mono ${
                              isSelected
                                ? 'text-slate-900'
                                : w.action === UnitAction.IDLE
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {stateTag}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT SIDE RAIL: COMBAT COMMANDS (LEGION, HEROES, POWERS, RALLY ALL, DEFEND BASE, WAR CRY) */}
            <aside className="flex flex-col justify-end gap-1.5 w-[98px] sm:w-[114px] shrink-0 pointer-events-auto z-20">
              {heroExists && (
                <button
                  onClick={() => onSelectLegion(false)}
                  onDoubleClick={() => onSelectLegion(true)}
                  className={`min-h-[40px] px-2 py-1 rounded-xl border text-left transition-colors backdrop-blur-md cursor-pointer ${
                    legionMode && (stats.activeLegionId || 1) === (activeHeroProfile?.legionGroupId || 1)
                      ? 'bg-indigo-600 border-indigo-300 text-white'
                      : stats.legionFormed
                      ? 'bg-[#090e17]/88 hover:bg-slate-800 border-indigo-500/70 text-indigo-200'
                      : 'bg-[#090e17]/88 hover:bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                  title="Tap to select Hero Legion · Double-tap for formation details"
                >
                  <div className="text-[11px] font-semibold whitespace-nowrap truncate">Legion {activeHeroProfile?.legionGroupId || 1}</div>
                  <div className="text-[9px] font-mono tabular-nums opacity-85 truncate">
                    {stats.legionFormed ? `${stats.legionCount + 1} units` : 'Disbanded'}
                  </div>
                </button>
              )}

              {(heroExists || militaryUnits.length > 0) && (
                <div className="grid grid-cols-2 gap-1">
                  {[1, 2, 3].map((gid) => {
                    const grp = stats.legionGroups?.find((g) => g.id === gid);
                    const count = grp ? grp.count : 0;
                    const active = legionMode && (stats.activeLegionId || 1) === gid;
                    return (
                      <button
                        key={gid}
                        onClick={() => onSelectLegionGroup(gid, false)}
                        onDoubleClick={() => onSelectLegionGroup(gid, true)}
                        className={`min-h-[30px] px-1.5 rounded-lg border text-[10px] font-mono font-semibold flex items-center justify-between cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-sky-600 border-sky-300 text-white'
                            : count > 0
                            ? 'bg-[#090e17]/88 hover:bg-slate-800 border-slate-600 text-sky-200'
                            : 'bg-[#090e17]/70 border-slate-800 text-slate-500'
                        }`}
                        title={`Tap to command Legion ${gid} · Double-tap for formation (Hotkey: ${gid})`}
                      >
                        <span>L{gid}</span>
                        <span>{count}</span>
                      </button>
                    );
                  })}
                  <button
                    onClick={onFormNewLegion}
                    className="min-h-[30px] px-1.5 rounded-lg border bg-[#090e17]/88 hover:bg-slate-800 border-amber-500/60 text-amber-300 text-[10px] font-mono font-semibold cursor-pointer whitespace-nowrap"
                    title="Form a new Legion from Solo war units"
                  >
                    +Lg
                  </button>
                </div>
              )}

              {/* Multi-Hero Quick Switcher + Tavern Access */}
              <div className="flex items-center gap-1">
                {hiredHeroProfiles.length > 1 && (
                  <div className="flex-1 grid grid-cols-2 gap-1">
                    {hiredHeroProfiles.map((hp) => {
                      const isAct = activeHeroProfile?.id === hp.id;
                      const shortNm = hp.name.split(' ').slice(-1)[0];
                      return (
                        <button
                          key={hp.id}
                          onClick={() => onSelectHero(hp.id, false)}
                          onDoubleClick={() => onSelectHero(hp.id, true)}
                          className={`min-h-[26px] px-1 rounded-md border text-[9px] font-semibold truncate cursor-pointer ${
                            isAct
                              ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                              : 'bg-[#090e17]/88 hover:bg-slate-800 border-slate-700 text-slate-300'
                          }`}
                          title={`Select ${hp.name} · Double-tap to inspect`}
                        >
                          {shortNm}
                        </button>
                      );
                    })}
                  </div>
                )}
                <button
                  onClick={() => onSetDrawer(activeDrawer === 'HEROES' ? 'NONE' : 'HEROES')}
                  className={`min-h-[28px] px-2 rounded-lg border text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                    hiredHeroProfiles.length <= 1 ? 'w-full' : 'shrink-0'
                  } ${
                    activeDrawer === 'HEROES'
                      ? 'bg-amber-500 border-amber-300 text-slate-950'
                      : 'bg-[#090e17]/88 hover:bg-slate-800 border-amber-500/60 text-amber-200'
                  }`}
                  title="Hire new Heroes & upgrade Powers and Legion Tactics"
                >
                  {hiredHeroProfiles.length <= 1 ? `Heroes (${hiredHeroProfiles.length}/4)` : 'Tavern'}
                </button>
              </div>

              {heroExists && heroUnit && (() => {
                const heroStanceMeta = HERO_STANCE_META[stats.hero?.stance || 'ESCORT'];
                const heroHpPct = Math.max(0, Math.min(100, (heroUnit.health / Math.max(1, heroUnit.maxHealth)) * 100));
                const heroStmPct = Math.max(
                  0,
                  Math.min(100, ((stats.hero?.stamina ?? 100) / Math.max(1, stats.hero?.maxStamina ?? 100)) * 100)
                );
                const heroLv = engine.getHeroLevel(heroUnit);
                const prof = activeHeroProfile;
                const cat = prof ? HERO_CATALOG[prof.archetype] : HERO_CATALOG.VANGUARD;
                const powerCdSec = Math.max(
                  0,
                  Math.ceil((Math.max(heroUnit.heroPowerCooldownUntil || 0, prof?.powerCooldownUntil || 0) - now) / 1000)
                );
                return (
                  <>
                    <button
                      onClick={() => onSelectHero(prof?.id, false)}
                      onDoubleClick={() => onSelectHero(prof?.id, true)}
                      className={`min-h-[44px] px-2 py-1 rounded-xl border text-left transition-colors backdrop-blur-md cursor-pointer space-y-1 ${
                        !legionMode && selectedUnit?.id === heroUnit.id
                          ? 'bg-blue-600/95 border-blue-300 text-white'
                          : stats.hero?.pendingRelicId
                          ? 'bg-[#090e17]/92 hover:bg-slate-800 border-amber-400 text-white'
                          : 'bg-[#090e17]/88 hover:bg-slate-800 border-slate-700/80 text-white'
                      }`}
                      title={`Tap to select ${cat.name} · Double-tap to inspect (Hotkey: H)`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AtlasThumb src={iconAtlas.getIcon('HERO_PORTRAIT')} alt={cat.name} size={20} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1 text-[10px] font-semibold whitespace-nowrap">
                            <span className="truncate">{cat.name.split(' ').slice(-1)[0]} · L{heroLv}</span>
                            <span className="font-mono text-[9px] shrink-0" style={{ color: heroStanceMeta.color }}>
                              {stats.hero?.pendingRelicId ? 'RELIC!' : heroStanceMeta.short}
                            </span>
                          </div>
                          <div className="text-[9px] font-mono tabular-nums text-slate-300 flex items-center justify-between gap-1">
                            <span className="text-emerald-300">{Math.round(heroUnit.health)}</span>
                            <span className="text-teal-300">{Math.round(stats.hero?.stamina ?? 0)}%</span>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-0.5">
                        <div className="w-full h-1 bg-slate-800 rounded overflow-hidden">
                          <div className="h-full bg-emerald-400" style={{ width: `${heroHpPct}%` }} />
                        </div>
                        <div className="w-full h-1 bg-slate-800 rounded overflow-hidden">
                          <div className="h-full bg-teal-400" style={{ width: `${heroStmPct}%` }} />
                        </div>
                      </div>
                    </button>

                    <button
                      onClick={() => onTriggerHeroPower(prof?.id)}
                      disabled={powerCdSec > 0}
                      className={`min-h-[38px] px-2 py-1 rounded-xl border text-left transition-colors backdrop-blur-md cursor-pointer ${
                        powerCdSec > 0
                          ? 'bg-[#090e17]/75 border-slate-800 text-slate-500 cursor-not-allowed'
                          : 'bg-orange-500/90 hover:bg-orange-400 border-amber-300 text-slate-950'
                      }`}
                      title={`${cat.powerName} (Lv.${prof?.powerLevel || 1}): ${cat.powerDesc} (Hotkey: Q)`}
                    >
                      <div className="text-[10px] font-bold whitespace-nowrap truncate">{cat.powerName}</div>
                      <div className="text-[9px] font-mono tabular-nums truncate">
                        {powerCdSec > 0 ? `${powerCdSec}s CD` : `Ready · Lv.${prof?.powerLevel || 1}`}
                      </div>
                    </button>
                  </>
                );
              })()}

              <button
                onClick={onToggleRallyAll}
                className={`min-h-[42px] px-2 py-1 rounded-xl border text-left transition-colors backdrop-blur-md cursor-pointer ${
                  commandMode === 'RALLY_ALL'
                    ? 'bg-red-600/95 border-red-300 text-white shadow-[0_0_12px_rgba(239,68,68,0.45)]'
                    : 'bg-[#090e17]/90 hover:bg-red-950/60 border-red-500/60 text-red-200'
                }`}
                title="Single-tap Rally / Attack-Move: tap any hex to send ALL military units"
              >
                <div className="text-[11px] font-semibold whitespace-nowrap truncate flex items-center justify-between gap-1">
                  <span>{commandMode === 'RALLY_ALL' ? 'Tap Hex' : '⚔️ Rally All'}</span>
                  {commandMode === 'RALLY_ALL' && (
                    <span className="text-[8px] font-mono bg-white text-red-700 px-1 rounded leading-tight">
                      AIM
                    </span>
                  )}
                </div>
                <div className="text-[9px] font-mono opacity-85 truncate">
                  {militaryUnits.length} troops
                </div>
              </button>

              <button
                onClick={onToggleDefendBase}
                className={`min-h-[42px] px-2 py-1 rounded-xl border text-left transition-colors backdrop-blur-md cursor-pointer ${
                  stats.defendBaseActive
                    ? 'bg-blue-600/95 border-blue-300 text-white shadow-[0_0_12px_rgba(59,130,246,0.45)]'
                    : 'bg-[#090e17]/90 hover:bg-slate-800 border-slate-700/80 text-slate-200'
                }`}
                title="Recall all combat troops to defend your Timber Keep"
              >
                <div className="text-[11px] font-semibold whitespace-nowrap truncate flex items-center justify-between gap-1">
                  <span>🛡️ Defend</span>
                  {stats.defendBaseActive && (
                    <span className="text-[8px] font-mono bg-white text-blue-700 px-1 rounded leading-tight">
                      ON
                    </span>
                  )}
                </div>
                <div className="text-[9px] font-mono opacity-85 truncate">
                  {stats.defendBaseActive ? 'Base Lock' : 'Recall Keep'}
                </div>
              </button>

              {militaryUnits.length >= 1 && (
                <button
                  onClick={onCounterAttackEast}
                  className={`min-h-[42px] px-2 py-1 rounded-xl border text-left transition-colors backdrop-blur-md cursor-pointer ${
                    stats.counterAttackActive
                      ? 'bg-rose-600/95 border-rose-300 text-white shadow-[0_0_12px_rgba(244,63,94,0.45)]'
                      : 'bg-[#090e17]/90 hover:bg-rose-950/60 border-rose-500/70 text-rose-200'
                  }`}
                  title="Rally Hero Legion and all troops east to raze Orc Barracks and Keep"
                >
                  <div className="text-[11px] font-semibold whitespace-nowrap flex items-center justify-between gap-1">
                    <span>⚔️ March E</span>
                    {stats.counterAttackActive && (
                      <span className="text-[8px] font-mono bg-white text-rose-700 px-1 rounded leading-tight">
                        PUSH
                      </span>
                    )}
                  </div>
                  <div className="text-[9px] font-mono opacity-85 truncate">
                    {stats.enemyBarracksRemaining > 0 ? 'Raze Rax' : 'Siege Keep'}
                  </div>
                </button>
              )}

              {heroExists && (
                <button
                  onClick={onTriggerWarCry}
                  disabled={stats.warCryCooldownMs > 0}
                  className={`min-h-[40px] px-2 py-1 rounded-xl border text-left transition-colors backdrop-blur-md cursor-pointer ${
                    stats.warCryCooldownMs > 0
                      ? 'bg-[#090e17]/70 border-slate-800 text-slate-500 cursor-not-allowed'
                      : 'bg-amber-500 hover:bg-amber-400 border-amber-300 text-slate-950'
                  }`}
                  title="Hero War Cry: +30% Dmg, +25% Speed & +20 HP (Hotkey: R)"
                >
                  <div className="text-[11px] font-semibold whitespace-nowrap truncate">War Cry</div>
                  <div className="text-[9px] font-mono tabular-nums truncate">
                    {stats.warCryCooldownMs > 0
                      ? `${Math.ceil(stats.warCryCooldownMs / 1000)}s CD`
                      : 'Ready'}
                  </div>
                </button>
              )}
            </aside>

            {/* SINGLE LIQUID COLLAPSIBLE CONTEXTUAL DRAWER (XBOX-ONE BEVELED CONSOLE PANEL) */}
            {activeDrawer !== 'NONE' && (
              <div className="absolute bottom-12 left-2 right-2 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-lg z-40 pointer-events-auto bg-gradient-to-b from-[#111a2b]/96 to-[#070b14]/96 backdrop-blur-md border border-slate-600/90 border-t-white/20 rounded-2xl shadow-[0_14px_38px_rgba(0,0,0,0.75)]">
                {/* UNIT / HERO LEGION INSPECTOR */}
                {activeDrawer === 'UNIT' && selectedUnit && (
                  <div className="p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 text-xs">
                        <span className="font-bold text-white truncate">
                          {legionMode && (stats.activeLegionId || 1) > 1
                            ? `Legion ${stats.activeLegionId}`
                            : selectedUnit.type === UnitType.HERO
                            ? legionMode
                              ? `Hero Legion (${stats.legionCount + 1})`
                              : 'Sovereign Hero'
                            : `${ENTITY_DEFINITIONS.units[selectedUnit.unitClass]?.name || 'Unit'} #${selectedUnit.unitNumber}`}
                        </span>
                        <span className="text-[11px] font-mono text-emerald-400 tabular-nums shrink-0">
                          {Math.round(selectedUnit.health)}/{selectedUnit.maxHealth} HP
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          · {selectedUnit.attackMove ? 'Atk-Move' : ACTION_SHORT[selectedUnit.action] || 'Ready'}
                        </span>
                        {selectedUnit.bloodlustUntil && selectedUnit.bloodlustUntil > now && (
                          <span className="text-[10px] font-mono font-semibold text-amber-400 shrink-0">
                            · WAR CRY
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {selectedUnit.type === UnitType.HERO && (
                          <>
                            <button
                              onClick={onRallyLegion}
                              className="px-2 py-1 rounded-lg text-[10px] font-semibold border bg-indigo-600/30 hover:bg-indigo-600/50 border-indigo-400 text-indigo-100 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Rally
                            </button>
                            <button
                              onClick={onToggleLegionFormed}
                              className={`px-2 py-1 rounded-lg text-[10px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                                stats.legionFormed
                                  ? 'bg-blue-600/30 border-blue-400 text-blue-200'
                                  : 'bg-slate-800 border-slate-600 text-slate-300'
                              }`}
                            >
                              {stats.legionFormed ? 'Disband' : 'Form'}
                            </button>
                            <button
                              onClick={onToggleLegionAutoJoin}
                              className={`px-2 py-1 rounded-lg text-[10px] font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
                                stats.legionAutoJoin
                                  ? 'bg-emerald-600/25 border-emerald-500/70 text-emerald-200'
                                  : 'bg-slate-800 border-slate-600 text-slate-400'
                              }`}
                            >
                              Auto:{stats.legionAutoJoin ? 'On' : 'Off'}
                            </button>
                          </>
                        )}
                        <button
                          onClick={onCloseDrawer}
                          className="h-8 w-8 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sm text-slate-200 cursor-pointer shrink-0"
                          title="Close"
                        >
                          ×
                        </button>
                      </div>
                    </div>

                    {selectedUnit.unitClass === UnitClass.WORKER ? (
                      <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap">
                        <span className="font-mono tabular-nums text-slate-300">
                          Carry {selectedUnit.carryAmount}/{selectedUnit.maxCarry}{' '}
                          {selectedUnit.carryType !== ResourceType.NONE
                            ? RESOURCE_NAMES[selectedUnit.carryType]
                            : ''}
                          {' · '}Total Delivered: {selectedUnit.deliveredTotal}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => {
                              const prio = engine.getPriorityResourceType();
                              const nearest =
                                engine.findNearestResourceTile(
                                  Math.round(selectedUnit.x),
                                  Math.round(selectedUnit.y),
                                  prio,
                                  32
                                ) ||
                                engine.findNearestResourceTile(
                                  Math.round(selectedUnit.x),
                                  Math.round(selectedUnit.y),
                                  undefined,
                                  32
                                );
                              if (nearest) {
                                engine.sendWorkerToResource(selectedUnit.id, nearest.x, nearest.y, false);
                              }
                            }}
                            className="min-h-[34px] px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Mine
                          </button>
                          <button
                            onClick={() => {
                              if (damagedStructForWorker) {
                                engine.sendWorkerToRepair(
                                  selectedUnit.id,
                                  damagedStructForWorker.x,
                                  damagedStructForWorker.y
                                );
                              }
                            }}
                            disabled={!damagedStructForWorker}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                              damagedStructForWorker
                                ? 'bg-sky-600 hover:bg-sky-500 border-sky-400 text-white'
                                : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            Repair
                          </button>
                          <button
                            onClick={() => engine.recallWorkerToDropOff(selectedUnit.id)}
                            disabled={selectedUnit.carryAmount <= 0}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg border whitespace-nowrap shrink-0 ${
                              selectedUnit.carryAmount > 0
                                ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200 cursor-pointer'
                                : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                            title={
                              selectedUnit.carryAmount > 0
                                ? 'Return carried cargo to Keep or Depot'
                                : 'Worker is carrying nothing to return'
                            }
                          >
                            Return
                          </button>
                          <button
                            onClick={() => onSetDrawer('CASTLE')}
                            className="min-h-[34px] px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/60 text-amber-200 font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Build
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5 text-[11px]">
                        {selectedUnit.type === UnitType.HERO && stats.hero ? (
                          (() => {
                            const heroState = stats.hero;
                            const heroLv = engine.getHeroLevel(selectedUnit);
                            const unitHeroProf =
                              heroProfiles.find((h) => h.id === selectedUnit.heroId) || activeHeroProfile;
                            const unitHeroCat = unitHeroProf
                              ? HERO_CATALOG[unitHeroProf.archetype]
                              : HERO_CATALOG.VANGUARD;
                            const pLv = unitHeroProf?.powerLevel || selectedUnit.powerLevel || 1;
                            const tLv = unitHeroProf?.tacticLevel || selectedUnit.tacticLevel || 1;
                            const nextPowerCost = HERO_UPGRADE_COSTS.find((c) => c.level === pLv + 1);
                            const nextTacticCost = HERO_UPGRADE_COSTS.find((c) => c.level === tLv + 1);
                            const canUpPower =
                              !!nextPowerCost &&
                              stats.wood >= nextPowerCost.wood &&
                              stats.iron >= nextPowerCost.iron &&
                              stats.coal >= nextPowerCost.coal &&
                              stats.gold >= nextPowerCost.gold;
                            const canUpTactic =
                              !!nextTacticCost &&
                              stats.wood >= nextTacticCost.wood &&
                              stats.iron >= nextTacticCost.iron &&
                              stats.coal >= nextTacticCost.coal &&
                              stats.gold >= nextTacticCost.gold;
                            const pCdSec = Math.max(
                              0,
                              Math.ceil(
                                (Math.max(selectedUnit.heroPowerCooldownUntil || 0, unitHeroProf?.powerCooldownUntil || 0) -
                                  now) /
                                  1000
                              )
                            );
                            const stmPct = Math.max(
                              0,
                              Math.min(100, (heroState.stamina / Math.max(1, heroState.maxStamina)) * 100)
                            );
                            const activeBuffs = heroState.buffs.filter((b) => b.expiresAt > now);
                            const scrollCdSec = Math.max(
                              0,
                              Math.ceil((heroState.scrollCooldownUntil - now) / 1000)
                            );
                            const scoutReady =
                              heroState.scoutedWaveNumber > stats.waveCount && heroState.scoutedWaveSummary;
                            const heroSpd = Math.round(
                              unitHeroCat.speed *
                                (heroState.stance === 'EXPLORE' ? 1.18 : 1.0) *
                                (activeBuffs.some((b) => b.id === 'SWIFTNESS') ? 1.25 : 1.0) *
                                10
                            ) / 10;

                            return (
                              <>
                                {/* Warcraft II Portrait + Dual HP/Stamina + 6-Stat Readout */}
                                <div className="rounded-lg border border-slate-700/80 bg-slate-950/90 p-2 space-y-2">
                                  <div className="flex items-center gap-2.5">
                                    <AtlasThumb
                                      src={iconAtlas.getIcon('HERO_PORTRAIT')}
                                      alt={unitHeroCat.name}
                                      size={38}
                                    />
                                    <div className="flex-1 min-w-0 space-y-1">
                                      <div className="flex items-center justify-between gap-2 text-[10px]">
                                        <span className="font-semibold truncate" style={{ color: unitHeroCat.color }}>
                                          {unitHeroCat.name} · {unitHeroCat.title} · Lv.{heroLv}
                                        </span>
                                        <span className="font-mono tabular-nums text-teal-300 shrink-0">
                                          Stm {Math.round(heroState.stamina)}/{heroState.maxStamina}
                                        </span>
                                      </div>
                                      <div className="w-full h-1.5 bg-slate-800 rounded overflow-hidden">
                                        <div
                                          className="h-full transition-all"
                                          style={{
                                            width: `${Math.max(0, Math.min(100, (selectedUnit.health / Math.max(1, selectedUnit.maxHealth)) * 100))}%`,
                                            backgroundColor:
                                              selectedUnit.health / Math.max(1, selectedUnit.maxHealth) > 0.5
                                                ? '#22c55e'
                                                : selectedUnit.health / Math.max(1, selectedUnit.maxHealth) > 0.25
                                                ? '#facc15'
                                                : '#ef4444',
                                          }}
                                        />
                                      </div>
                                      <div className="w-full h-1.5 bg-slate-800 rounded overflow-hidden">
                                        <div
                                          className="h-full bg-teal-400 transition-all"
                                          style={{ width: `${stmPct}%` }}
                                        />
                                      </div>
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-x-2 gap-y-0.5 font-mono text-[10px] tabular-nums text-slate-300 border-t border-slate-800/80 pt-1.5">
                                    <span>Dmg <b className="text-white">{selectedUnit.damage}</b></span>
                                    <span>Arm <b className="text-sky-300">{selectedUnit.armor}</b></span>
                                    <span>Rng <b className="text-emerald-300">{selectedUnit.range.toFixed(1)}</b></span>
                                    <span>Sight <b className="text-slate-200">{unitHeroCat.sight + (selectedUnit.sightBonus || 0) + (heroState.stance === 'EXPLORE' ? 1 : 0)}</b></span>
                                    <span>Spd <b className="text-teal-300">{heroSpd}</b></span>
                                    <span>Kills <b className="text-amber-300">{selectedUnit.kills}</b></span>
                                  </div>
                                </div>

                                {/* Hero Power & Legion Tactic Quick Upgrade Bar */}
                                {unitHeroProf && (
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <div className="rounded-lg border border-slate-800 bg-slate-900/85 px-2 py-1.5 space-y-1">
                                      <div className="flex items-center justify-between gap-1 text-[10px]">
                                        <span className="font-semibold text-amber-300 truncate">{unitHeroCat.powerName}</span>
                                        <span className="font-mono text-slate-300 shrink-0">Lv.{pLv}/3</span>
                                      </div>
                                      <div className="flex items-center gap-1">
                                        <button
                                          onClick={() => onTriggerHeroPower(unitHeroProf.id)}
                                          disabled={pCdSec > 0}
                                          className={`min-h-[28px] flex-1 px-1.5 rounded text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                                            pCdSec > 0
                                              ? 'bg-slate-950 text-slate-500 cursor-not-allowed'
                                              : 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                                          }`}
                                        >
                                          {pCdSec > 0 ? `${pCdSec}s` : 'Cast'}
                                        </button>
                                        <button
                                          onClick={() => onUpgradeHeroPower(unitHeroProf.id)}
                                          disabled={!nextPowerCost || !canUpPower}
                                          title={nextPowerCost ? `Upgrade Power: ${nextPowerCost.wood}W ${nextPowerCost.iron}Fe ${nextPowerCost.coal}C ${nextPowerCost.gold}Au` : 'Max Rank'}
                                          className={`min-h-[28px] px-2 rounded text-[10px] font-mono font-semibold whitespace-nowrap cursor-pointer ${
                                            !nextPowerCost
                                              ? 'bg-emerald-950 text-emerald-300 cursor-default'
                                              : canUpPower
                                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                          }`}
                                        >
                                          {nextPowerCost ? '+Lv' : 'Max'}
                                        </button>
                                      </div>
                                    </div>

                                    <div className="rounded-lg border border-slate-800 bg-slate-900/85 px-2 py-1.5 space-y-1">
                                      <div className="flex items-center justify-between gap-1 text-[10px]">
                                        <span className="font-semibold text-sky-300 truncate">{unitHeroCat.tacticName}</span>
                                        <span className="font-mono text-slate-300 shrink-0">Lv.{tLv}/3</span>
                                      </div>
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-[9px] text-slate-400 truncate">Legion L{unitHeroProf.legionGroupId}</span>
                                        <button
                                          onClick={() => onUpgradeHeroTactic(unitHeroProf.id)}
                                          disabled={!nextTacticCost || !canUpTactic}
                                          title={nextTacticCost ? `Upgrade Tactic: ${nextTacticCost.wood}W ${nextTacticCost.iron}Fe ${nextTacticCost.coal}C ${nextTacticCost.gold}Au` : 'Max Rank'}
                                          className={`min-h-[28px] px-2 rounded text-[10px] font-mono font-semibold whitespace-nowrap cursor-pointer ${
                                            !nextTacticCost
                                              ? 'bg-emerald-950 text-emerald-300 cursor-default'
                                              : canUpTactic
                                              ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                          }`}
                                        >
                                          {nextTacticCost ? `+Lv (${nextTacticCost.gold}Au)` : 'Max'}
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {/* 3-Way Hero Stance Controls */}
                                <div className="grid grid-cols-3 gap-1.5">
                                  {(['EXPLORE', 'ESCORT', 'GUARD'] as HeroStance[]).map((stId) => {
                                    const meta = HERO_STANCE_META[stId];
                                    const active = heroState.stance === stId;
                                    const iconId: AtlasIconId =
                                      stId === 'EXPLORE'
                                        ? 'STANCE_EXPLORE'
                                        : stId === 'ESCORT'
                                        ? 'STANCE_ESCORT'
                                        : 'STANCE_GUARD';
                                    return (
                                      <button
                                        key={stId}
                                        onClick={() => onSetHeroStance(stId)}
                                        title={meta.desc}
                                        className={`min-h-[38px] px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                                          active
                                            ? 'bg-slate-800 border-amber-400 text-white'
                                            : 'bg-slate-950/80 hover:bg-slate-900 border-slate-800 text-slate-400'
                                        }`}
                                      >
                                        <AtlasThumb src={iconAtlas.getIcon(iconId)} alt={meta.label} size={16} />
                                        <span style={active ? { color: meta.color } : undefined}>{meta.label}</span>
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Active Shrine Blessings */}
                                {activeBuffs.length > 0 && (
                                  <div className="text-[10px] font-mono tabular-nums text-slate-300 flex items-center gap-2 flex-wrap px-0.5">
                                    <span className="text-slate-400">Shrines:</span>
                                    {activeBuffs.map((b, idx) => (
                                      <span key={b.id} style={{ color: b.color }}>
                                        {idx > 0 ? '· ' : ''}
                                        {b.label} ({Math.max(1, Math.ceil((b.expiresAt - now) / 1000))}s)
                                      </span>
                                    ))}
                                  </div>
                                )}

                                {/* Relics (0-3) & Castable Tactical Scrolls */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  <div className="rounded-lg border border-slate-800 bg-slate-900/75 px-2 py-1.5 space-y-1">
                                    <div className="text-[9px] font-mono text-slate-400 flex items-center justify-between">
                                      <span>Relics</span>
                                      <span className="tabular-nums">{heroState.relics.length}/{HERO_CONFIG.relicCap}</span>
                                    </div>
                                    {heroState.relics.length === 0 ? (
                                      <div className="text-[10px] text-slate-500">Explore hexes to claim relics</div>
                                    ) : (
                                      <div className="flex flex-col gap-0.5">
                                        {heroState.relics.map((rid) => {
                                          const rdef = RELIC_DEFINITIONS[rid];
                                          return (
                                            <div key={rid} className="text-[10px] truncate" title={rdef.shortDesc} style={{ color: rdef.color }}>
                                              {rdef.name}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>

                                  <div className="rounded-lg border border-slate-800 bg-slate-900/75 px-2 py-1.5 space-y-1">
                                    <div className="text-[9px] font-mono text-slate-400 flex items-center justify-between">
                                      <span>Scrolls</span>
                                      <span className="tabular-nums">
                                        {scrollCdSec > 0 ? `${scrollCdSec}s CD` : `${heroState.scrolls.length}/${HERO_CONFIG.scrollCap}`}
                                      </span>
                                    </div>
                                    {heroState.scrolls.length === 0 ? (
                                      <div className="text-[10px] text-slate-500">No scrolls carried</div>
                                    ) : (
                                      <div className="flex items-center gap-1 flex-wrap">
                                        {heroState.scrolls.map((sid, idx) => {
                                          const sdef = SCROLL_DEFINITIONS[sid];
                                          return (
                                            <button
                                              key={`${sid}-${idx}`}
                                              onClick={() => onUseHeroScroll(idx)}
                                              disabled={scrollCdSec > 0}
                                              title={`${sdef.name}: ${sdef.shortDesc}`}
                                              className={`min-h-[30px] px-2 py-0.5 rounded-lg border text-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                                                scrollCdSec > 0
                                                  ? 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                                                  : 'bg-slate-800 hover:bg-slate-700 border-sky-500/60 text-white'
                                              }`}
                                            >
                                              {sdef.shortName}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {scoutReady && (
                                  <div className="rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1 text-[10px] font-mono text-sky-200 truncate">
                                    Scouted W{heroState.scoutedWaveNumber} ({flankMeta.short}): {heroState.scoutedWaveSummary}
                                  </div>
                                )}

                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    onClick={onToggleAttackMove}
                                    className={`min-h-[34px] px-2.5 py-1 rounded-lg font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                                      commandMode === 'ATTACK_MOVE'
                                        ? 'bg-red-600 border-red-300 text-white'
                                        : 'bg-slate-800 hover:bg-slate-700 border-red-500/60 text-red-200'
                                    }`}
                                  >
                                    {commandMode === 'ATTACK_MOVE' ? 'Target Hex...' : 'Atk-Move'}
                                  </button>

                                  {(stats.upgrades.LEGION_DRILL || 0) > 0 && (
                                    <button
                                      onClick={onTriggerFocusVolley}
                                      disabled={stats.legionAbilityCooldownMs > 0}
                                      className={`min-h-[34px] px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                                        stats.legionAbilityCooldownMs > 0
                                          ? 'bg-slate-900 text-slate-500 border border-slate-800 cursor-not-allowed'
                                          : 'bg-indigo-500 hover:bg-indigo-400 text-white'
                                      }`}
                                    >
                                      {stats.legionAbilityCooldownMs > 0
                                        ? `Volley ${Math.ceil(stats.legionAbilityCooldownMs / 1000)}s`
                                        : 'Volley'}
                                    </button>
                                  )}

                                  <span className="text-[10px] font-mono text-slate-400 ml-auto">
                                    Pickups: {heroState.pickupsCollected} · Scouted: {heroState.raidsScouted}
                                  </span>
                                </div>

                                {/* MULTI-LEGION FORMATION SWITCHER & REINFORCE */}
                                <div className="rounded-lg border border-slate-700/80 bg-slate-900/80 p-2 space-y-1.5">
                                  <div className="flex items-center justify-between gap-2 text-[10px]">
                                    <span className="font-mono font-semibold text-sky-300">
                                      LEGION {activeLegionId} FORMATION
                                    </span>
                                    <span className="font-mono text-slate-300 truncate">
                                      {LEGION_FORMATION_META[activeFormationId]?.bonusText}
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-5 gap-1">
                                    {(['WEDGE', 'PHALANX', 'SKIRMISH', 'RING'] as LegionFormationId[]).map((fId) => {
                                      const fMeta = LEGION_FORMATION_META[fId];
                                      const isAct = activeFormationId === fId;
                                      return (
                                        <button
                                          key={fId}
                                          onClick={() => onSetLegionFormation(activeLegionId, fId)}
                                          title={fMeta.bonusText}
                                          className={`min-h-[34px] px-1.5 rounded-lg border text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                                            isAct
                                              ? 'bg-sky-600/40 border-sky-400 text-white'
                                              : 'bg-slate-950/90 hover:bg-slate-800 border-slate-800 text-slate-300'
                                          }`}
                                        >
                                          {fMeta.label}
                                        </button>
                                      );
                                    })}
                                    <button
                                      onClick={() => onReinforceLegion(activeLegionId)}
                                      disabled={soloCombatReadyCount === 0}
                                      title="Pull idle solo war units into active Legion"
                                      className={`min-h-[34px] px-1.5 rounded-lg border text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                                        soloCombatReadyCount > 0
                                          ? 'bg-emerald-600/35 hover:bg-emerald-600/55 border-emerald-400 text-emerald-100'
                                          : 'bg-slate-950/80 border-slate-800 text-slate-500 cursor-not-allowed'
                                      }`}
                                    >
                                      +{soloCombatReadyCount} Join
                                    </button>
                                  </div>
                                </div>
                              </>
                            );
                          })()
                        ) : (
                          <>
                            {/* Warcraft II Style Stat Grid & Integrated HP Bar */}
                            <div className="rounded-lg border border-slate-700/80 bg-slate-950/90 p-1.5 space-y-1.5">
                              <div className="w-full h-1.5 bg-slate-800 rounded overflow-hidden">
                                <div
                                  className="h-full transition-all"
                                  style={{
                                    width: `${Math.max(0, Math.min(100, (selectedUnit.health / Math.max(1, selectedUnit.maxHealth)) * 100))}%`,
                                    backgroundColor:
                                      selectedUnit.health / Math.max(1, selectedUnit.maxHealth) > 0.5
                                        ? '#22c55e'
                                        : selectedUnit.health / Math.max(1, selectedUnit.maxHealth) > 0.25
                                        ? '#facc15'
                                        : '#ef4444',
                                  }}
                                />
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <div className="grid grid-cols-3 gap-x-3 gap-y-0.5 font-mono text-[10px] tabular-nums text-slate-300">
                                  <span>Dmg <b className="text-white">{selectedUnit.damage}</b></span>
                                  <span>Arm <b className="text-sky-300">{selectedUnit.armor}</b></span>
                                  <span>Rng <b className="text-emerald-300">{selectedUnit.range >= 2.2 ? selectedUnit.range.toFixed(1) : 'Melee'}</b></span>
                                  <span>Kills <b className="text-amber-300">{selectedUnit.kills}</b></span>
                                  <span>Rank <b className="text-amber-200">T{selectedUnit.lineageTier || 1}</b></span>
                                  <span>Sight <b className="text-slate-200">{(ENTITY_DEFINITIONS.units[selectedUnit.unitClass]?.sightRange || 4) + (selectedUnit.sightBonus || 0)}</b></span>
                                </div>
                                <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800 shrink-0">
                                  {[
                                    { s: TacticalStance.AGGRESSIVE, label: 'Atk' },
                                    { s: TacticalStance.DEFENSIVE, label: 'Grd' },
                                    { s: TacticalStance.HOLD, label: 'Hold' },
                                  ].map((st) => (
                                    <button
                                      key={st.s}
                                      onClick={() => engine.setTacticalStance(st.s)}
                                      className={`px-2 py-0.5 rounded font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                                        stats.tacticalStance === st.s
                                          ? 'bg-blue-600 text-white'
                                          : 'text-slate-400 hover:text-white'
                                      }`}
                                    >
                                      {st.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                onClick={onToggleAttackMove}
                                className={`px-2.5 py-1 rounded-lg font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                                  commandMode === 'ATTACK_MOVE'
                                    ? 'bg-red-600 border-red-300 text-white'
                                    : 'bg-slate-800 hover:bg-slate-700 border-red-500/60 text-red-200'
                                }`}
                              >
                                {commandMode === 'ATTACK_MOVE' ? 'Target Hex...' : 'Atk-Move'}
                              </button>

                              {selectedUnit.type === UnitType.MINION && (
                                <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                                  {[
                                    { id: 0, label: 'Solo' },
                                    { id: 1, label: 'L1' },
                                    { id: 2, label: 'L2' },
                                    { id: 3, label: 'L3' },
                                  ].map((grp) => {
                                    const currentGrp = selectedUnit.inLegion
                                      ? selectedUnit.legionGroupId ?? 1
                                      : 0;
                                    return (
                                      <button
                                        key={grp.id}
                                        onClick={() => onAssignUnitLegionGroup(selectedUnit.id, grp.id)}
                                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold cursor-pointer ${
                                          currentGrp === grp.id
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-slate-400 hover:text-white'
                                        }`}
                                      >
                                        {grp.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {legionMode && (
                              <div className="rounded-lg border border-slate-700/80 bg-slate-900/80 p-2 space-y-1.5">
                                <div className="flex items-center justify-between gap-2 text-[10px]">
                                  <span className="font-mono font-semibold text-sky-300">
                                    LEGION {activeLegionId} FORMATION
                                  </span>
                                  <span className="font-mono text-slate-300 truncate">
                                    {LEGION_FORMATION_META[activeFormationId]?.bonusText}
                                  </span>
                                </div>
                                <div className="grid grid-cols-5 gap-1">
                                  {(['WEDGE', 'PHALANX', 'SKIRMISH', 'RING'] as LegionFormationId[]).map((fId) => {
                                    const fMeta = LEGION_FORMATION_META[fId];
                                    const isAct = activeFormationId === fId;
                                    return (
                                      <button
                                        key={fId}
                                        onClick={() => onSetLegionFormation(activeLegionId, fId)}
                                        title={fMeta.bonusText}
                                        className={`min-h-[34px] px-1.5 rounded-lg border text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                                          isAct
                                            ? 'bg-sky-600/40 border-sky-400 text-white'
                                            : 'bg-slate-950/90 hover:bg-slate-800 border-slate-800 text-slate-300'
                                        }`}
                                      >
                                        {fMeta.label}
                                      </button>
                                    );
                                  })}
                                  <button
                                    onClick={() => onReinforceLegion(activeLegionId)}
                                    disabled={soloCombatReadyCount === 0}
                                    className={`min-h-[34px] px-1.5 rounded-lg border text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                                      soloCombatReadyCount > 0
                                        ? 'bg-emerald-600/35 hover:bg-emerald-600/55 border-emerald-400 text-emerald-100'
                                        : 'bg-slate-950/80 border-slate-800 text-slate-500 cursor-not-allowed'
                                    }`}
                                  >
                                    +{soloCombatReadyCount} Join
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* BATTLE LINEAGE EVOLUTION CARD */}
                            {(() => {
                              const traitKey = selectedUnit.lineageTrait || 'BLADE_MASTER';
                              const traitMeta = LINEAGE_TRAIT_INFO[traitKey];
                              const lTier = selectedUnit.lineageTier || 1;
                              const lGen = selectedUnit.lineageGeneration || 1;
                              const lXp = Math.round(selectedUnit.lineageXp || 0);
                              return (
                                <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1.5 flex items-center justify-between gap-2 text-[10px]">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-mono font-bold text-[9px] shrink-0" style={{ color: traitMeta?.color || '#fbbf24' }}>
                                        {traitMeta?.label || traitKey}
                                      </span>
                                      <span className="text-slate-600">·</span>
                                      <span className="font-semibold text-slate-100 truncate">
                                        {selectedUnit.lineageName || 'Vanguard Line'}
                                      </span>
                                    </div>
                                    <div className="text-[9px] text-slate-400 truncate mt-0.5">
                                      {selectedUnit.lineageAncestry || traitMeta?.bonusText}
                                    </div>
                                  </div>
                                  <div className="font-mono text-right shrink-0">
                                    <div className="text-amber-300 font-semibold">
                                      T{lTier}/4 · Gen {lGen}
                                    </div>
                                    <div className="text-[9px] text-slate-400">{lXp} XP</div>
                                  </div>
                                </div>
                              );
                            })()}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* TILE INSPECTOR WITH DIRECT WORKER ASSIGNMENT & PERIMETER CONTROLS */}
                {activeDrawer === 'TILE' && selectedTile && (
                  <div className="p-2.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 truncate">
                        <span className="font-semibold text-white">
                          {selectedTile.isSuperMineral && selectedTile.superMineralName
                            ? selectedTile.superMineralName
                            : selectedTile.resourceType !== ResourceType.NONE
                            ? RESOURCE_NAMES[selectedTile.resourceType]
                            : TerrainType[selectedTile.terrain]}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 ml-1.5">
                          ({selectedTile.x},{selectedTile.y})
                          {selectedTile.resourceAmount > 0 ? ` · ${selectedTile.resourceAmount} left` : ''}
                        </span>
                        {selectedTile.ruinedStructureType && (
                          <span className="text-[11px] text-amber-300 ml-1.5">
                            · Ruin (50% auto-rebuild)
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {selectedTile.resourceAmount > 0 && (
                          <button
                            onClick={() => {
                              engine.dispatchNearestIdleWorker(selectedTile.x, selectedTile.y, true);
                              onCloseDrawer();
                            }}
                            className="min-h-[34px] px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                          >
                            {stats.idleWorkerCount > 0 ? 'Assign Idle Wk' : 'Reassign Wk'}
                          </button>
                        )}
                        <button
                          onClick={onCloseDrawer}
                          className="h-8 w-8 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sm text-slate-200 cursor-pointer"
                          title="Close"
                        >
                          ×
                        </button>
                      </div>
                    </div>

                    {selectedTile.isSuperMineral && (
                      <div
                        className="rounded-lg border px-2 py-1 text-[10px] font-mono flex items-center justify-between gap-2 bg-slate-900/90"
                        style={{ borderColor: `${selectedTile.superMineralColor || '#38bdf8'}80` }}
                      >
                        <span style={{ color: selectedTile.superMineralColor || '#38bdf8' }}>
                          Sacred Resonance: {selectedTile.superMineralShape?.replace(/_/g, ' ')}
                        </span>
                        <span className="text-amber-300 font-bold shrink-0">
                          ×{selectedTile.superMineralMultiplier || 150} Richness
                        </span>
                      </div>
                    )}

                    {selectedTile.trapType && selectedTile.trapType !== 'NONE' && (
                      <div className="rounded-lg border border-sky-500/40 bg-slate-900/90 px-2 py-1 text-[10px] font-mono flex items-center justify-between gap-2">
                        <span className="text-sky-300 font-semibold">
                          {TRAP_DEFINITIONS[selectedTile.trapType]?.name}
                        </span>
                        <span className="text-amber-300 shrink-0">
                          {selectedTile.trapArmed ? 'Armed' : 'Rearming'} · {selectedTile.trapCharges ?? 0}/
                          {selectedTile.trapMaxCharges ?? 1}
                        </span>
                      </div>
                    )}

                    {selectedTile.pickup && (() => {
                      const pk = selectedTile.pickup;
                      const pkIcon: AtlasIconId =
                        pk.kind === 'CHEST'
                          ? 'PICKUP_CHEST'
                          : pk.kind === 'SHRINE'
                          ? 'PICKUP_SHRINE'
                          : pk.kind === 'RELIC'
                          ? 'PICKUP_RELIC'
                          : 'PICKUP_SCROLL';
                      const rTier = pk.rating ? CHEST_RATING_TIERS[pk.rating] : undefined;
                      const guardUnit = pk.guardedByUnitId
                        ? engine.units.find((u) => u.id === pk.guardedByUnitId && u.health > 0)
                        : undefined;
                      const pkDesc =
                        pk.kind === 'CHEST' && pk.chestRes
                          ? `+${pk.chestRes.wood}W +${pk.chestRes.iron}Fe${pk.chestRes.coal ? ` +${pk.chestRes.coal}C` : ''} +${pk.chestRes.gold}Au${rTier?.bonusScroll ? ' +Scroll' : ''}${rTier?.bonusRelic ? ' +Relic' : ''}`
                          : pk.kind === 'SHRINE' && pk.shrineKind
                          ? SHRINE_DEFINITIONS[pk.shrineKind].shortDesc
                          : pk.kind === 'RELIC' && pk.relicId
                          ? RELIC_DEFINITIONS[pk.relicId].shortDesc
                          : pk.kind === 'SCROLL' && pk.scrollId
                          ? SCROLL_DEFINITIONS[pk.scrollId].shortDesc
                          : 'Overworld adventure pickup';
                      return (
                        <div className="rounded-lg border border-teal-500/45 bg-slate-900/90 px-2.5 py-2 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <AtlasThumb src={iconAtlas.getIcon(pkIcon)} alt={pk.label} size={24} />
                              <div className="min-w-0">
                                <div className="text-[11px] font-semibold text-teal-200 truncate flex items-center gap-1.5">
                                  <span>{pk.label}</span>
                                  {pk.kind === 'CHEST' && pk.rating && (
                                    <span
                                      className="font-mono text-[10px] font-bold"
                                      style={{ color: rTier?.badgeColor || '#fbbf24' }}
                                    >
                                      ★{pk.rating}/5
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-300 truncate">{pkDesc}</div>
                              </div>
                            </div>
                            {heroExists && (
                              <button
                                onClick={() => onSendHeroTo(selectedTile.x, selectedTile.y, true)}
                                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {guardUnit ? 'Attack Guard' : 'Send Hero'}
                              </button>
                            )}
                          </div>
                          {pk.kind === 'CHEST' && (
                            <div className="text-[10px] font-mono flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                              <span className={guardUnit ? 'text-rose-300 font-semibold' : 'text-emerald-300'}>
                                {guardUnit
                                  ? `Locked · Guarded by ${guardUnit.monsterTitle || 'Chest Guardian'} (${Math.round(guardUnit.health)} HP)`
                                  : 'Unlocked · Ready for Hero pickup'}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {renderPerimeterControls(selectedTile)}
                  </div>
                )}

                {/* CASTLE / BUILD, UPGRADES, HERO TAVERN & INTERNAL CASTLE OPS LIQUID SHEET */}
                {(activeDrawer === 'CASTLE' ||
                  activeDrawer === 'UPGRADES' ||
                  activeDrawer === 'OPS' ||
                  activeDrawer === 'HEROES') && (
                  <div className="p-3 space-y-2.5 max-h-[60vh] overflow-y-auto">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 shrink-0">
                          <button
                            onClick={() => onSetDrawer('CASTLE')}
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                              activeDrawer === 'CASTLE'
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Build
                          </button>
                          <button
                            onClick={() => onSetDrawer('UPGRADES')}
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                              activeDrawer === 'UPGRADES'
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Upgrades
                          </button>
                          <button
                            onClick={() => onSetDrawer('OPS')}
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                              activeDrawer === 'OPS'
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Ops
                          </button>
                          <button
                            onClick={() => onSetDrawer('HEROES')}
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                              activeDrawer === 'HEROES'
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Heroes
                          </button>
                        </div>
                        <span className="font-mono text-[11px] text-slate-300 truncate hidden sm:inline tabular-nums">
                          {activeCity ? `${activeCity.name} · ` : ''}T{activeCityLevel} {currentTier.name} ·{' '}
                          {Math.round(activeCity?.health ?? stats.baseHealth)}/
                          {activeCity?.maxHealth ?? stats.maxBaseHealth}
                        </span>
                      </div>
                      <button
                        onClick={onCloseDrawer}
                        className="h-8 w-8 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sm text-slate-200 cursor-pointer shrink-0"
                        title="Close"
                      >
                        ×
                      </button>
                    </div>

                    {activeDrawer === 'CASTLE' ? (
                      <>
                        {/* MULTI-CITY ROSTER, CHARTERS & FOUND 2ND CITY CONTROLS */}
                        <div className="rounded-xl border border-slate-700/80 bg-slate-900/85 p-2 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300 whitespace-nowrap">
                                Cities ({cityCount}/5)
                              </span>
                              {(stats.cityTradeGoldPerMin || 0) > 0 && (
                                <span className="text-[10px] font-mono text-sky-300 whitespace-nowrap">
                                  · +{stats.cityTradeGoldPerMin} Au/m
                                </span>
                              )}
                            </div>
                            <button
                              onClick={onFoundSecondCity}
                              disabled={!canFoundVillage}
                              title={villageDef.description}
                              className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                                canFoundVillage
                                  ? 'bg-emerald-600/35 hover:bg-emerald-600/55 border-emerald-400 text-emerald-100'
                                  : 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              + Found 2nd City ({villageDef.wood}W {villageDef.iron}Fe {villageDef.gold}Au)
                            </button>
                          </div>
                          {stats.cities && stats.cities.length > 0 && (
                            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                              {stats.cities.map((c) => {
                                const isSel = activeCity?.id === c.id;
                                const chMeta = CITY_CHARTER_META[c.charter || (c.isCapital ? 'CAPITAL' : 'TRADE_HUB')];
                                return (
                                  <button
                                    key={c.id}
                                    onClick={() => onSelectCity(c.id)}
                                    className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-left text-[10px] whitespace-nowrap shrink-0 cursor-pointer ${
                                      isSel
                                        ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                                        : 'bg-slate-950/90 hover:bg-slate-800 border-slate-700 text-slate-300'
                                    }`}
                                  >
                                    <div className="font-semibold flex items-center gap-1">
                                      <span>{c.isCapital ? '★ ' : ''}{c.name} · T{c.level}</span>
                                      <span className="text-[9px] font-mono" style={{ color: chMeta?.color || '#fbbf24' }}>
                                        {chMeta?.short}
                                      </span>
                                    </div>
                                    <div className="font-mono text-[9px] text-slate-400 tabular-nums">
                                      {Math.round(c.health)}/{c.maxHealth} HP
                                      {!c.isCapital && (
                                        <span className={c.roadLinkedToCapital ? ' text-emerald-300' : ' text-rose-300'}>
                                          {' · '}{c.roadLinkedToCapital ? 'Road Link' : 'No Road'}
                                        </span>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* 2ND CITY CHARTER SELECTOR */}
                          {activeCity && !activeCity.isCapital && (
                            <div className="pt-1.5 border-t border-slate-800/80 space-y-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="font-mono text-slate-300">
                                  {activeCity.name} Charter
                                </span>
                                <span className="font-mono text-sky-300">
                                  Trade Earned: {activeCity.tradeIncomeTotal || 0} Au
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-1.5">
                                {(['TRADE_HUB', 'BORDER_FORTRESS', 'MINING_COLONY'] as CityCharterId[]).map((chId) => {
                                  const meta = CITY_CHARTER_META[chId];
                                  const isCur = activeCity.charter === chId;
                                  const canBuyCh =
                                    !isCur &&
                                    stats.wood >= meta.wood &&
                                    stats.iron >= meta.iron &&
                                    stats.gold >= meta.gold;
                                  return (
                                    <button
                                      key={chId}
                                      onClick={() => onSetCityCharter(activeCity.id, chId)}
                                      disabled={isCur || !canBuyCh}
                                      title={meta.desc}
                                      className={`px-2 py-1.5 rounded-lg border text-left cursor-pointer ${
                                        isCur
                                          ? 'bg-slate-800 border-amber-400 text-white cursor-default'
                                          : canBuyCh
                                          ? 'bg-slate-950/90 hover:bg-slate-800 border-slate-700 text-slate-200'
                                          : 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                                      }`}
                                    >
                                      <div className="text-[10px] font-semibold truncate" style={{ color: meta.color }}>
                                        {meta.short}
                                      </div>
                                      <div className="text-[9px] font-mono text-slate-400 truncate">
                                        {isCur ? 'Active' : `${meta.wood}W ${meta.iron}Fe ${meta.gold}Au`}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* NEXT STEP ENTICEMENT SPOTLIGHT CARD */}
                        {nextStep && (
                          <div className="rounded-xl border-2 border-amber-400/85 bg-gradient-to-br from-amber-500/15 via-[#0f172a] to-[#090e17] p-2.5 space-y-2 shadow-lg">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-mono text-[9px] font-bold tracking-wider uppercase shrink-0">
                                    Next Step
                                  </span>
                                  <span className="text-xs font-bold text-white truncate">
                                    {nextStep.title}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-300 mt-0.5 truncate">
                                  {nextStep.subtitle}
                                </div>
                              </div>
                              <button
                                onClick={() => {
                                  if (nextStep.kind === 'CASTLE') {
                                    onUpgradeCity(activeCity?.id);
                                  } else {
                                    onSetBuildMode(nextStep.structureType);
                                    onCloseDrawer();
                                  }
                                }}
                                disabled={!nextStep.canAct}
                                className={`h-8 px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                                  nextStep.canAct
                                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                    : 'bg-slate-800/90 text-slate-400 border border-slate-700 cursor-not-allowed'
                                }`}
                              >
                                {nextStep.kind === 'CASTLE' ? 'Evolve' : 'Build'}
                              </button>
                            </div>

                            <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-amber-500/20">
                              <div className="flex items-center gap-1 flex-wrap">
                                <span className="text-[9px] font-mono uppercase text-amber-300 mr-0.5">
                                  Unlocks Next:
                                </span>
                                {nextStep.unlocksNext.map((uLabel) => (
                                  <span
                                    key={uLabel}
                                    className="px-1.5 py-0.5 rounded bg-slate-900/90 border border-amber-500/35 text-[9px] font-medium text-amber-200 whitespace-nowrap"
                                  >
                                    {uLabel}
                                  </span>
                                ))}
                              </div>
                              <div className="flex items-center gap-2 font-mono tabular-nums text-[10px]">
                                {nextStep.wood > 0 && (
                                  <span className={`flex items-center gap-0.5 ${stats.wood >= nextStep.wood ? 'text-emerald-300' : 'text-red-400'}`}>
                                    <ResourceIcon kind="WOOD" size={10} />
                                    {nextStep.wood}
                                  </span>
                                )}
                                {nextStep.iron > 0 && (
                                  <span className={`flex items-center gap-0.5 ${stats.iron >= nextStep.iron ? 'text-sky-300' : 'text-red-400'}`}>
                                    <ResourceIcon kind="IRON" size={10} />
                                    {nextStep.iron}
                                  </span>
                                )}
                                {nextStep.coal > 0 && (
                                  <span className={`flex items-center gap-0.5 ${stats.coal >= nextStep.coal ? 'text-slate-200' : 'text-red-400'}`}>
                                    <ResourceIcon kind="COAL" size={10} />
                                    {nextStep.coal}
                                  </span>
                                )}
                                {nextStep.gold > 0 && (
                                  <span className={`flex items-center gap-0.5 ${stats.gold >= nextStep.gold ? 'text-amber-300' : 'text-red-400'}`}>
                                    <ResourceIcon kind="GOLD" size={10} />
                                    {nextStep.gold}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* CONNECTED GRAPHICAL EVOLUTION TREE */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                              {activeCity ? `${activeCity.name} Evolution` : 'City Evolution Tree'}
                            </span>
                            <span className="text-[10px] font-mono text-amber-300">
                              Tier {activeCityLevel} / 5
                            </span>
                          </div>

                          {[
                            {
                              tier: 1,
                              title: 'Timber Village',
                              unlockTag: 'Timber Palisade · Economy · +1 Worker/City',
                              structures: [
                                { type: StructureType.STORAGE_DEPOT, unlocks: 'Drop-off · Territory' },
                                { type: StructureType.LUMBER_MILL, unlocks: '+25% Wood' },
                                { type: StructureType.TOWER, unlocks: 'Arrow Defense' },
                                { type: StructureType.STONE_WALL, unlocks: '340 HP Wall' },
                              ],
                            },
                            {
                              tier: 2,
                              title: 'Frontier Town',
                              unlockTag: 'Reinforced Palisades · Barracks · Guild · Stables',
                              structures: [
                                { type: StructureType.BARRACKS, unlocks: 'Footman & Archer' },
                                { type: StructureType.WORKSHOP, unlocks: 'Tech Upgrades' },
                                { type: StructureType.BLACKSMITH, unlocks: '+1 Arm · Catapult' },
                                { type: StructureType.STABLES, unlocks: 'Knight · +20% Spd' },
                              ],
                            },
                            {
                              tier: 3,
                              title: 'Walled Bastion',
                              unlockTag: 'Stone Curtain Walls · Perimeter Watchpost · Keep Turret',
                              structures: [],
                            },
                            {
                              tier: 4,
                              title: 'Stone Citadel',
                              unlockTag: 'Ballista Insert Defense Layer · +400 HP · Max Carry',
                              structures: [],
                            },
                            {
                              tier: 5,
                              title: 'Grand Castle',
                              unlockTag: '+500 HP · Imperial Highways · +10% Aura',
                              structures: [],
                            },
                          ].map((stage, idx) => {
                            const unlocked = activeCityLevel >= stage.tier;
                            const isNextTierNode = activeCityLevel + 1 === stage.tier;
                            const tierDef = CASTLE_TIERS.find((t) => t.level === stage.tier);

                            return (
                              <div key={stage.tier} className="relative pl-4">
                                {/* Vertical progression spine */}
                                {idx < 4 && (
                                  <div
                                    className={`absolute left-[7px] top-5 bottom-[-10px] w-0.5 ${
                                      activeCityLevel > stage.tier ? 'bg-emerald-500/70' : 'bg-slate-700/80'
                                    }`}
                                  />
                                )}
                                {/* Stage node dot */}
                                <div
                                  className={`absolute left-0.5 top-2.5 w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
                                    unlocked
                                      ? 'bg-emerald-500 border-emerald-200'
                                      : isNextTierNode
                                      ? 'bg-amber-500 border-amber-200'
                                      : 'bg-slate-900 border-slate-600'
                                  }`}
                                />

                                <div
                                  className={`rounded-xl border p-2 transition-colors ${
                                    isNextTierNode
                                      ? 'border-amber-400/80 bg-amber-500/10'
                                      : unlocked
                                      ? 'border-slate-700/80 bg-slate-900/75'
                                      : 'border-slate-800/80 bg-slate-950/75 opacity-65'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 text-[11px]">
                                        <span
                                          className={`font-mono font-bold px-1 py-px rounded text-[9px] shrink-0 ${
                                            unlocked
                                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                              : isNextTierNode
                                              ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50'
                                              : 'bg-slate-800 text-slate-400'
                                          }`}
                                        >
                                          T{stage.tier}
                                        </span>
                                        <span className="font-semibold text-white truncate">
                                          {stage.title}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                        {stage.unlockTag}
                                      </div>
                                    </div>

                                    {unlocked ? (
                                      <span className="text-[9px] font-mono text-emerald-400 shrink-0">
                                        {activeCityLevel === stage.tier ? 'ACTIVE' : 'UNLOCKED'}
                                      </span>
                                    ) : isNextTierNode && tierDef ? (
                                      <button
                                        onClick={() => onUpgradeCity(activeCity?.id)}
                                        disabled={!canUpgradeCastle}
                                        className={`h-7 px-2.5 rounded-lg text-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                                          canUpgradeCastle
                                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                            : 'bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed'
                                        }`}
                                      >
                                        {tierDef.wood}W {tierDef.iron}Fe
                                        {tierDef.coal > 0 ? ` ${tierDef.coal}C` : ''}
                                        {tierDef.gold > 0 ? ` ${tierDef.gold}Au` : ''}
                                      </button>
                                    ) : (
                                      <span className="text-[9px] font-mono text-slate-500 border border-slate-800 px-1.5 py-0.5 rounded shrink-0">
                                        Req T{stage.tier - 1}
                                      </span>
                                    )}
                                  </div>

                                  {/* Branch structure nodes */}
                                  {stage.structures.length > 0 && (
                                    <div className="mt-2 pt-2 border-t border-slate-800/80 grid grid-cols-2 gap-1.5">
                                      {stage.structures.map(({ type: sType, unlocks }) => {
                                        const def = ENTITY_DEFINITIONS.structures[sType];
                                        const count = structureCounts[sType] || 0;
                                        const tierLocked = stats.castleLevel < def.requiredTier;
                                        const affordable =
                                          stats.wood >= def.wood &&
                                          stats.iron >= def.iron &&
                                          stats.coal >= def.coal &&
                                          stats.gold >= def.gold;
                                        const isNextRec =
                                          nextStep?.kind === 'BUILD' && nextStep.structureType === sType;

                                        return (
                                          <button
                                            key={sType}
                                            onClick={() => {
                                              onSetBuildMode(sType);
                                              onCloseDrawer();
                                            }}
                                            disabled={tierLocked || !affordable}
                                            className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer flex items-center gap-1.5 ${
                                              tierLocked
                                                ? 'bg-slate-950/90 border-slate-800/90 text-slate-500 cursor-not-allowed'
                                                : isNextRec && affordable
                                                ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400 text-white'
                                                : affordable
                                                ? 'bg-slate-800/90 hover:bg-slate-700 border-slate-600/85 text-white'
                                                : 'bg-slate-900/90 border-slate-800 text-slate-400 cursor-not-allowed'
                                            }`}
                                          >
                                            <AtlasThumb
                                              src={iconAtlas.getStructureIcon(sType)}
                                              alt={def.name}
                                              size={20}
                                            />
                                            <div className="min-w-0 flex-1">
                                              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold">
                                                <span className="truncate">{def.name}</span>
                                                {count > 0 ? (
                                                  <span className="px-1 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px] shrink-0">
                                                    ×{count}
                                                  </span>
                                                ) : tierLocked ? (
                                                  <span className="font-mono text-[9px] text-slate-500 shrink-0">
                                                    Req T{def.requiredTier}
                                                  </span>
                                                ) : (
                                                  <span className="font-mono tabular-nums text-[9px] text-amber-300 shrink-0">
                                                    {def.wood}W{def.iron ? ` ${def.iron}Fe` : ''}
                                                    {def.gold ? ` ${def.gold}Au` : ''}
                                                  </span>
                                                )}
                                              </div>
                                              <div className="text-[9px] text-slate-400 truncate mt-0.5">
                                                {unlocks}
                                              </div>
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* MECHANICAL TRAPS DEPLOYMENT */}
                        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-sky-300">
                              Mechanical Traps
                            </span>
                            <span className="text-[9px] font-mono text-slate-400">
                              {stats.trapCount || 0} armed on field
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(['SPIKE_TRAP', 'BLADE_TRAP', 'FIRE_MINE'] as const).map((tType) => {
                              const tDef = TRAP_DEFINITIONS[tType];
                              const affordable =
                                stats.wood >= tDef.wood &&
                                stats.iron >= tDef.iron &&
                                stats.coal >= tDef.coal &&
                                stats.gold >= tDef.gold;
                              return (
                                <button
                                  key={tType}
                                  onClick={() => {
                                    onSetTrapMode(tType);
                                    onCloseDrawer();
                                  }}
                                  disabled={!affordable}
                                  className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                                    affordable
                                      ? 'bg-slate-800/90 hover:bg-slate-700 border-sky-500/60 text-white'
                                      : 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                                  }`}
                                  title={tDef.description}
                                >
                                  <div className="text-[10px] font-semibold truncate" style={{ color: affordable ? tDef.color : undefined }}>
                                    {tDef.shortName}
                                  </div>
                                  <div className="text-[9px] font-mono text-amber-300 truncate mt-0.5">
                                    {tDef.wood}W {tDef.iron}Fe{tDef.coal ? ` ${tDef.coal}C` : ''}{tDef.gold ? ` ${tDef.gold}Au` : ''}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* LATE-GAME RESOURCE SINKS & COUNTER-PUSH */}
                        {(() => {
                          const bladesDef = UPGRADE_REGISTRY.WAR_FORGE_BLADES;
                          const bladesRank = stats.upgrades.WAR_FORGE_BLADES || 0;
                          const bladesMaxed = bladesRank >= bladesDef.maxLevel;
                          const bladesUnlocked =
                            stats.castleLevel >= bladesDef.requiredTier && stats.blacksmithCount > 0;
                          const canBlades =
                            bladesUnlocked &&
                            !bladesMaxed &&
                            stats.coal >= bladesDef.coal &&
                            stats.gold >= bladesDef.gold;

                          const platingDef = UPGRADE_REGISTRY.SOVEREIGN_PLATING;
                          const platingRank = stats.upgrades.SOVEREIGN_PLATING || 0;
                          const platingMaxed = platingRank >= platingDef.maxLevel;
                          const platingUnlocked = stats.castleLevel >= platingDef.requiredTier;
                          const canPlating =
                            platingUnlocked &&
                            !platingMaxed &&
                            stats.coal >= platingDef.coal &&
                            stats.gold >= platingDef.gold;

                          return (
                            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2 space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300">
                                  Surplus Sinks &amp; Counter-Push
                                </span>
                                <span className="text-[9px] font-mono text-slate-400">
                                  W / Fe / C / Au
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  onClick={onReinforceSettlement}
                                  className="px-2 py-1.5 rounded-lg border bg-slate-800/90 hover:bg-slate-700 border-sky-500/60 text-left cursor-pointer"
                                  title="Repair damaged buildings/walls and reinforce up to 4 eastern perimeter edges"
                                >
                                  <div className="text-[10px] font-semibold text-white truncate">
                                    Repair &amp; Reinforce
                                  </div>
                                  <div className="text-[9px] font-mono text-sky-300 truncate">
                                    W + Fe → East Walls
                                  </div>
                                </button>

                                <button
                                  onClick={() => {
                                    onCounterAttackEast();
                                    onCloseDrawer();
                                  }}
                                  disabled={militaryUnits.length === 0}
                                  className={`px-2 py-1.5 rounded-lg border text-left cursor-pointer ${
                                    militaryUnits.length > 0
                                      ? 'bg-rose-600/25 hover:bg-rose-600/40 border-rose-400 text-rose-100'
                                      : 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                                  }`}
                                >
                                  <div className="text-[10px] font-semibold truncate">
                                    ⚔️ March E
                                  </div>
                                  <div className="text-[9px] font-mono truncate">
                                    {militaryUnits.length} troops →{' '}
                                    {stats.enemyBarracksRemaining > 0 ? 'Rax' : 'Keep'}
                                  </div>
                                </button>

                                <button
                                  onClick={() => onResearchUpgrade('WAR_FORGE_BLADES')}
                                  disabled={!canBlades}
                                  className={`px-2 py-1.5 rounded-lg border text-left cursor-pointer ${
                                    bladesMaxed
                                      ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                                      : canBlades
                                      ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400 text-white'
                                      : 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1 text-[10px] font-semibold">
                                    <span className="truncate">War Forge</span>
                                    <span className="font-mono text-[9px] shrink-0">
                                      {bladesRank}/{bladesDef.maxLevel}
                                    </span>
                                  </div>
                                  <div className="text-[9px] font-mono text-amber-300 truncate">
                                    {bladesMaxed
                                      ? '+Atk & Fire Rate Max'
                                      : !bladesUnlocked
                                      ? 'Req T2 + Blacksmith'
                                      : `${bladesDef.coal}C ${bladesDef.gold}Au`}
                                  </div>
                                </button>

                                <button
                                  onClick={() => onResearchUpgrade('SOVEREIGN_PLATING')}
                                  disabled={!canPlating}
                                  className={`px-2 py-1.5 rounded-lg border text-left cursor-pointer ${
                                    platingMaxed
                                      ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                                      : canPlating
                                      ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400 text-white'
                                      : 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1 text-[10px] font-semibold">
                                    <span className="truncate">Bastion Plating</span>
                                    <span className="font-mono text-[9px] shrink-0">
                                      {platingRank}/{platingDef.maxLevel}
                                    </span>
                                  </div>
                                  <div className="text-[9px] font-mono text-amber-300 truncate">
                                    {platingMaxed
                                      ? '+Arm & Wall Def Max'
                                      : !platingUnlocked
                                      ? 'Req T2 Keep'
                                      : `${platingDef.coal}C ${platingDef.gold}Au`}
                                  </div>
                                </button>

                                <button
                                  onClick={() => onTransmute('WOOD')}
                                  disabled={stats.wood < LATE_TIER_SINKS.TRANSMUTE_WOOD.wood}
                                  className={`px-2 py-1.5 rounded-lg border text-left cursor-pointer ${
                                    stats.wood >= LATE_TIER_SINKS.TRANSMUTE_WOOD.wood
                                      ? 'bg-emerald-950/50 hover:bg-emerald-900/60 border-emerald-500/60 text-white'
                                      : 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                                  }`}
                                  title={LATE_TIER_SINKS.TRANSMUTE_WOOD.desc}
                                >
                                  <div className="text-[10px] font-semibold truncate">
                                    {LATE_TIER_SINKS.TRANSMUTE_WOOD.label}
                                  </div>
                                  <div className="text-[9px] font-mono text-amber-300 truncate">
                                    {LATE_TIER_SINKS.TRANSMUTE_WOOD.desc}
                                  </div>
                                </button>

                                <button
                                  onClick={() => onTransmute('ORE')}
                                  disabled={
                                    stats.iron < LATE_TIER_SINKS.TRANSMUTE_ORE.iron ||
                                    stats.coal < LATE_TIER_SINKS.TRANSMUTE_ORE.coal
                                  }
                                  className={`px-2 py-1.5 rounded-lg border text-left cursor-pointer ${
                                    stats.iron >= LATE_TIER_SINKS.TRANSMUTE_ORE.iron &&
                                    stats.coal >= LATE_TIER_SINKS.TRANSMUTE_ORE.coal
                                      ? 'bg-sky-950/55 hover:bg-sky-900/60 border-sky-500/60 text-white'
                                      : 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                                  }`}
                                  title={LATE_TIER_SINKS.TRANSMUTE_ORE.desc}
                                >
                                  <div className="text-[10px] font-semibold truncate">
                                    {LATE_TIER_SINKS.TRANSMUTE_ORE.label}
                                  </div>
                                  <div className="text-[9px] font-mono text-amber-300 truncate">
                                    {LATE_TIER_SINKS.TRANSMUTE_ORE.desc}
                                  </div>
                                </button>

                                {(() => {
                                  const oc = LATE_TIER_SINKS.BASTION_OVERCHARGE;
                                  const ocLeftSec = Math.max(0, Math.ceil(((stats.overchargeUntil || 0) - Date.now()) / 1000));
                                  const canOc =
                                    ocLeftSec <= 0 &&
                                    stats.wood >= oc.wood &&
                                    stats.iron >= oc.iron &&
                                    stats.coal >= oc.coal;
                                  return (
                                    <button
                                      onClick={onActivateOvercharge}
                                      disabled={!canOc}
                                      className={`col-span-2 px-2 py-1.5 rounded-lg border text-left cursor-pointer flex items-center justify-between gap-2 ${
                                        ocLeftSec > 0
                                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                          : canOc
                                          ? 'bg-indigo-600/25 hover:bg-indigo-600/40 border-indigo-400 text-white'
                                          : 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                                      }`}
                                      title={oc.desc}
                                    >
                                      <div className="min-w-0">
                                        <div className="text-[10px] font-semibold truncate">
                                          ⚡ {oc.label}
                                        </div>
                                        <div className="text-[9px] font-mono text-sky-300 truncate">
                                          {oc.desc}
                                        </div>
                                      </div>
                                      <span className="font-mono text-[9px] text-amber-300 shrink-0">
                                        {ocLeftSec > 0
                                          ? `ACTIVE ${ocLeftSec}s`
                                          : `${oc.wood}W ${oc.iron}Fe ${oc.coal}C`}
                                      </span>
                                    </button>
                                  );
                                })()}
                              </div>
                            </div>
                          );
                        })()}

                        {/* WORKER FOCUS & ARMY STANCE */}
                        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-slate-300 shrink-0">
                              Worker Focus
                            </span>
                            <div className="grid grid-cols-4 gap-1 flex-1 max-w-[240px]">
                              {PRIORITY_OPTIONS.map((opt) => (
                                <button
                                  key={opt.id}
                                  onClick={() => onSetResourcePriority(opt.id)}
                                  className={`py-1 px-1.5 rounded-lg text-[10px] font-semibold border whitespace-nowrap cursor-pointer ${
                                    stats.resourcePriority === opt.id
                                      ? 'bg-sky-600 border-sky-400 text-white'
                                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
                            <span className="text-[11px] text-slate-400">Army Stance</span>
                            <div className="grid grid-cols-3 gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                              {[
                                { stance: TacticalStance.AGGRESSIVE, label: 'Attack' },
                                { stance: TacticalStance.DEFENSIVE, label: 'Guard' },
                                { stance: TacticalStance.HOLD, label: 'Hold' },
                              ].map((item) => (
                                <button
                                  key={item.stance}
                                  onClick={() => engine.setTacticalStance(item.stance)}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                                    stats.tacticalStance === item.stance
                                      ? 'bg-blue-600 text-white'
                                      : 'text-slate-400 hover:text-white'
                                  }`}
                                >
                                  {item.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="text-[10px] font-mono text-slate-400 border-t border-slate-800 pt-1.5 flex items-center justify-between gap-2">
                          <span className="truncate text-rose-300/90">
                            Orc T{stats.enemyTier} · {stats.enemyPhase} · {stats.enemyArmyCount} Warriors
                          </span>
                          <span className="text-amber-300 shrink-0">
                            Outposts {stats.outpostsCleared}/{stats.outpostsTotal}
                          </span>
                        </div>
                      </>
                    ) : activeDrawer === 'OPS' ? (
                      <div className="space-y-2.5">
                        {/* Fortification Score & Bastion Armor Aura */}
                        <div className="bg-slate-900/90 border border-slate-700/80 rounded-xl p-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                              <span>Bastion Fortification</span>
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/50 text-sky-300 font-mono text-[10px]">
                                {stats.castleOps.fortificationScore} pts
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                              {stats.castleOps.fortificationScore >= 25
                                ? 'Bastion Aura Active: +1 Armor to Keep & nearby defenders'
                                : 'Reach 25 pts (windows, walls, ops) for +1 Defender Armor Aura'}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border shrink-0 ${
                              stats.castleOps.fortificationScore >= 25
                                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                                : 'bg-slate-800 border-slate-700 text-slate-400'
                            }`}
                          >
                            {stats.castleOps.fortificationScore >= 25 ? '+1 ARM' : 'LOCKED'}
                          </span>
                        </div>

                        {/* 4 Cardinal Keep Window Turret Slots */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                            <span>KEEP WINDOW TURRETS</span>
                            <span className="text-sky-300">Auto-fire around Keep</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(['NORTH', 'EAST', 'SOUTH', 'WEST'] as CastleWindowSlot[]).map((slot) => {
                              const lvl = stats.castleOps.windows[slot] || 0;
                              const nextDef = CASTLE_WINDOW_TIERS.find((t) => t.level === lvl + 1);
                              const canAfford =
                                !!nextDef &&
                                stats.wood >= nextDef.wood &&
                                stats.iron >= nextDef.iron &&
                                stats.gold >= nextDef.gold;

                              return (
                                <button
                                  key={slot}
                                  onClick={() => onUpgradeCastleWindow(slot)}
                                  disabled={!nextDef || !canAfford}
                                  className={`px-2 py-1.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-2 ${
                                    !nextDef
                                      ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300 cursor-default'
                                      : canAfford
                                      ? 'bg-slate-800/90 hover:bg-slate-700 border-sky-400/70 text-white'
                                      : 'bg-slate-900/90 border-slate-800 text-slate-400 cursor-not-allowed'
                                  }`}
                                >
                                  <AtlasThumb
                                    src={iconAtlas.getIcon('WINDOW_SLIT')}
                                    alt={slot}
                                    size={20}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-1 text-[10px] font-semibold">
                                      <span className="truncate">{slot} Window</span>
                                      <span className="font-mono text-[9px] text-amber-300 shrink-0">
                                        {lvl === 0 ? 'Empty' : lvl === 1 ? 'Slit' : 'Ballista'}
                                      </span>
                                    </div>
                                    <div className="text-[9px] font-mono text-slate-400 truncate mt-0.5">
                                      {nextDef
                                        ? `${nextDef.shortName}: ${nextDef.wood}W ${nextDef.iron}Fe${
                                            nextDef.gold ? ` ${nextDef.gold}Au` : ''
                                          }`
                                        : 'Ballista Max'}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* MODULAR CASTLE WINGS (4 SPECIALIZED ANNEXES) */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                            <span>CASTLE WINGS</span>
                            <span className="text-amber-300">Keep Annex Upgrades</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(['ROYAL_FOUNDRY', 'GRAND_GRANARY', 'WATCH_CITADEL', 'WAR_SANCTUM'] as CastleWingId[]).map(
                              (wId) => {
                                const wDef = CASTLE_WING_DEFINITIONS[wId];
                                const rank = stats.castleOps.wings?.[wId] || 0;
                                const maxed = rank >= wDef.maxLevel;
                                const tierLocked = stats.castleLevel < wDef.requiredTier;
                                const affordable =
                                  !maxed &&
                                  !tierLocked &&
                                  stats.wood >= wDef.wood &&
                                  stats.iron >= wDef.iron &&
                                  stats.coal >= wDef.coal &&
                                  stats.gold >= wDef.gold;

                                return (
                                  <button
                                    key={wId}
                                    onClick={() => onUpgradeCastleWing(wId)}
                                    disabled={!affordable}
                                    className={`px-2 py-1.5 rounded-xl border text-left transition-colors cursor-pointer ${
                                      maxed
                                        ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300 cursor-default'
                                        : tierLocked
                                        ? 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                                        : affordable
                                        ? 'bg-slate-800/90 hover:bg-slate-700 border-amber-400/70 text-white'
                                        : 'bg-slate-900/90 border-slate-800 text-slate-400 cursor-not-allowed'
                                    }`}
                                    title={wDef.description}
                                  >
                                    <div className="flex items-center justify-between gap-1 text-[10px] font-semibold">
                                      <span className="truncate">{wDef.shortName} Wing</span>
                                      <span className="font-mono text-[9px] text-amber-300 shrink-0">
                                        {rank}/{wDef.maxLevel}
                                      </span>
                                    </div>
                                    <div className="text-[9px] font-mono text-slate-400 truncate mt-0.5">
                                      {maxed
                                        ? 'Maxed'
                                        : tierLocked
                                        ? `Req T${wDef.requiredTier}`
                                        : `${wDef.wood}W ${wDef.iron}Fe${wDef.coal ? ` ${wDef.coal}C` : ''} ${wDef.gold}Au`}
                                    </div>
                                  </button>
                                );
                              }
                            )}
                          </div>
                        </div>

                        {/* Citadel Defense Operations Toggles */}
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-mono text-slate-400">
                            DEFENSE PROTOCOLS
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              onClick={onToggleGateLockdown}
                              className={`p-2 rounded-xl border text-left cursor-pointer flex flex-col gap-1 ${
                                stats.castleOps.gateLockdown
                                  ? 'bg-red-600/30 border-red-400 text-white'
                                  : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700 text-slate-200'
                              }`}
                              title="Seals perimeter gates: -50% wall & gate siege damage"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <AtlasThumb
                                  src={iconAtlas.getIcon('GATE_LOCK')}
                                  alt="Gate Lock"
                                  size={16}
                                />
                                <span className="font-mono text-[9px]">
                                  {stats.castleOps.gateLockdown ? 'SEALED' : 'OPEN'}
                                </span>
                              </div>
                              <div className="text-[10px] font-semibold truncate">Gate Lock</div>
                            </button>

                            <button
                              onClick={onToggleMilitiaWatch}
                              className={`p-2 rounded-xl border text-left cursor-pointer flex flex-col gap-1 ${
                                stats.castleOps.militiaWatch
                                  ? 'bg-sky-600/30 border-sky-400 text-white'
                                  : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700 text-slate-200'
                              }`}
                              title="Militia Watch: +25% Keep/Tower fire rate"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <AtlasThumb
                                  src={iconAtlas.getIcon('MILITIA_WATCH')}
                                  alt="Militia Watch"
                                  size={16}
                                />
                                <span className="font-mono text-[9px]">
                                  {stats.castleOps.militiaWatch ? 'ALERT' : 'IDLE'}
                                </span>
                              </div>
                              <div className="text-[10px] font-semibold truncate">Militia Watch</div>
                            </button>

                            <button
                              onClick={onToggleCitadelBeacon}
                              className={`p-2 rounded-xl border text-left cursor-pointer flex flex-col gap-1 ${
                                stats.castleOps.citadelBeacon
                                  ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                                  : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700 text-slate-200'
                              }`}
                              title="Citadel Beacon: +2 Keep sight & clears Mist/Storm sight penalty"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <AtlasThumb
                                  src={iconAtlas.getIcon('BEACON')}
                                  alt="Citadel Beacon"
                                  size={16}
                                />
                                <span className="font-mono text-[9px]">
                                  {stats.castleOps.citadelBeacon ? 'LIT' : 'OFF'}
                                </span>
                              </div>
                              <div className="text-[10px] font-semibold truncate">Beacon</div>
                            </button>
                          </div>
                        </div>

                        {/* Quick Linked Wall & Perimeter Actions */}
                        <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800">
                          <button
                            onClick={() => {
                              onSetBuildMode(StructureType.STONE_WALL);
                              onCloseDrawer();
                            }}
                            disabled={stats.wood < 20 || stats.iron < 15}
                            className={`px-2.5 py-1.5 rounded-xl border text-left cursor-pointer flex items-center gap-2 ${
                              stats.wood >= 20 && stats.iron >= 15
                                ? 'bg-slate-800/90 hover:bg-slate-700 border-slate-600 text-white'
                                : 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            <AtlasThumb
                              src={iconAtlas.getStructureIcon(StructureType.STONE_WALL)}
                              alt="Stone Wall"
                              size={18}
                            />
                            <div className="min-w-0">
                              <div className="text-[10px] font-semibold truncate">Linked Wall</div>
                              <div className="text-[9px] font-mono text-amber-300 truncate">
                                20W 15Fe
                              </div>
                            </div>
                          </button>

                          <button
                            onClick={onReinforceSettlement}
                            className="px-2.5 py-1.5 rounded-xl border bg-slate-800/90 hover:bg-slate-700 border-sky-500/60 text-left cursor-pointer flex items-center gap-2"
                          >
                            <AtlasThumb
                              src={iconAtlas.getIcon('REPAIR')}
                              alt="Repair"
                              size={18}
                            />
                            <div className="min-w-0">
                              <div className="text-[10px] font-semibold text-white truncate">
                                Repair &amp; Fortify
                              </div>
                              <div className="text-[9px] font-mono text-sky-300 truncate">
                                East Walls
                              </div>
                            </div>
                          </button>
                        </div>
                      </div>
                    ) : activeDrawer === 'HEROES' ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-slate-300">
                          <span>Recruit Heroes &amp; Upgrade Powers / Legion Tactics</span>
                          <span className="font-mono text-amber-300 shrink-0">
                            {hiredHeroProfiles.length}/4 Hired
                          </span>
                        </div>
                        {(['VANGUARD', 'PYROMANCER', 'RANGER', 'WARLORD'] as HeroArchetypeId[]).map((arch) => {
                          const cat = HERO_CATALOG[arch];
                          const prof = heroProfiles.find((h) => h.archetype === arch);
                          const hired = Boolean(prof?.hired);
                          const liveHero = prof ? engine.getHeroUnit(prof.id) : undefined;
                          const alive = Boolean(liveHero && liveHero.health > 0);
                          const canBuy =
                            !alive &&
                            stats.wood >= cat.cost.wood &&
                            stats.iron >= cat.cost.iron &&
                            stats.coal >= cat.cost.coal &&
                            stats.gold >= cat.cost.gold;

                          const pLv = prof?.powerLevel || 1;
                          const tLv = prof?.tacticLevel || 1;
                          const nextPowerCost = HERO_UPGRADE_COSTS.find((c) => c.level === pLv + 1);
                          const nextTacticCost = HERO_UPGRADE_COSTS.find((c) => c.level === tLv + 1);
                          const canUpPower =
                            hired &&
                            !!nextPowerCost &&
                            stats.wood >= nextPowerCost.wood &&
                            stats.iron >= nextPowerCost.iron &&
                            stats.coal >= nextPowerCost.coal &&
                            stats.gold >= nextPowerCost.gold;
                          const canUpTactic =
                            hired &&
                            !!nextTacticCost &&
                            stats.wood >= nextTacticCost.wood &&
                            stats.iron >= nextTacticCost.iron &&
                            stats.coal >= nextTacticCost.coal &&
                            stats.gold >= nextTacticCost.gold;
                          const cdSec = prof
                            ? Math.max(
                                0,
                                Math.ceil(
                                  (Math.max(liveHero?.heroPowerCooldownUntil || 0, prof.powerCooldownUntil || 0) - now) /
                                    1000
                                )
                              )
                            : 0;
                          const isSelectedHero = prof && activeHeroProfile?.id === prof.id;

                          return (
                            <div
                              key={arch}
                              className={`rounded-xl border p-2.5 space-y-2 ${
                                isSelectedHero
                                  ? 'bg-slate-900/95 border-amber-400/75'
                                  : 'bg-slate-900/85 border-slate-800'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                                    <span style={{ color: cat.color }}>{cat.name}</span>
                                    <span className="text-slate-500">·</span>
                                    <span className="text-slate-200 truncate">{cat.shortRole}</span>
                                    <span className="text-slate-500">·</span>
                                    <span className="font-mono text-[10px] text-sky-300">
                                      Legion {prof?.legionGroupId || 1}
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-400 mt-0.5 tabular-nums">
                                    HP {liveHero ? `${Math.round(liveHero.health)}/${liveHero.maxHealth}` : cat.baseHp} · Dmg{' '}
                                    {liveHero ? liveHero.damage : cat.baseDmg} · Arm {liveHero ? liveHero.armor : cat.baseArmor} · Rng{' '}
                                    {cat.range.toFixed(1)}
                                  </div>
                                </div>
                                {alive && prof ? (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      onClick={() => onSelectHero(prof.id, false)}
                                      className={`min-h-[30px] px-2.5 rounded-lg border text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                                        isSelectedHero
                                          ? 'bg-amber-500 border-amber-300 text-slate-950'
                                          : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-white'
                                      }`}
                                    >
                                      {isSelectedHero ? 'Active' : 'Select'}
                                    </button>
                                    <button
                                      onClick={() => onTriggerHeroPower(prof.id)}
                                      disabled={cdSec > 0}
                                      className={`min-h-[30px] px-2.5 rounded-lg text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                                        cdSec > 0
                                          ? 'bg-slate-950 border border-slate-800 text-slate-500 cursor-not-allowed'
                                          : 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                                      }`}
                                    >
                                      {cdSec > 0 ? `${cdSec}s` : 'Cast'}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => onBuyHero(arch)}
                                    disabled={!canBuy}
                                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                                      canBuy
                                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                        : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                                    }`}
                                  >
                                    Recruit ({cat.cost.wood}W {cat.cost.iron}Fe{cat.cost.coal ? ` ${cat.cost.coal}C` : ''}{' '}
                                    {cat.cost.gold}Au)
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px]">
                                <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-2 py-1.5 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="font-semibold text-amber-300 truncate">
                                      Power: {cat.powerName} · Lv.{pLv}/3
                                    </div>
                                    <div className="text-[9px] text-slate-400 truncate">{cat.powerDesc}</div>
                                  </div>
                                  {alive && prof && (
                                    <button
                                      onClick={() => onUpgradeHeroPower(prof.id)}
                                      disabled={!nextPowerCost || !canUpPower}
                                      className={`min-h-[28px] px-2 rounded text-[9px] font-mono font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                                        !nextPowerCost
                                          ? 'bg-emerald-950 text-emerald-300 cursor-default'
                                          : canUpPower
                                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                      }`}
                                    >
                                      {nextPowerCost
                                        ? `${nextPowerCost.wood}W ${nextPowerCost.iron}Fe ${nextPowerCost.gold}Au`
                                        : 'MAX'}
                                    </button>
                                  )}
                                </div>

                                <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-2 py-1.5 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="font-semibold text-sky-300 truncate">
                                      Tactic: {cat.tacticName} · Lv.{tLv}/3
                                    </div>
                                    <div className="text-[9px] text-slate-400 truncate">{cat.tacticDesc}</div>
                                  </div>
                                  {alive && prof && (
                                    <button
                                      onClick={() => onUpgradeHeroTactic(prof.id)}
                                      disabled={!nextTacticCost || !canUpTactic}
                                      className={`min-h-[28px] px-2 rounded text-[9px] font-mono font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                                        !nextTacticCost
                                          ? 'bg-emerald-950 text-emerald-300 cursor-default'
                                          : canUpTactic
                                          ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                      }`}
                                    >
                                      {nextTacticCost
                                        ? `${nextTacticCost.wood}W ${nextTacticCost.iron}Fe ${nextTacticCost.gold}Au`
                                        : 'MAX'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {(Object.keys(UPGRADE_REGISTRY) as UpgradeId[]).map((uId) => {
                          const def = UPGRADE_REGISTRY[uId];
                          const rank = stats.upgrades[uId] || 0;
                          const maxed = rank >= def.maxLevel;
                          const tierLocked = stats.castleLevel < def.requiredTier;
                          const affordable =
                            stats.wood >= def.wood &&
                            stats.iron >= def.iron &&
                            stats.coal >= def.coal &&
                            stats.gold >= def.gold;
                          const catColor =
                            def.category === 'LEGION'
                              ? 'text-blue-300'
                              : def.category === 'ARMY'
                              ? 'text-amber-300'
                              : 'text-emerald-300';
                          return (
                            <div
                              key={uId}
                              className="bg-slate-900/90 border border-slate-800 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <AtlasThumb
                                  src={iconAtlas.getIcon(UPGRADE_ICON_MAP[uId])}
                                  alt={def.name}
                                  size={22}
                                />
                                <div className="min-w-0">
                                  <div className="text-[11px] truncate">
                                    <span className={`font-mono font-semibold mr-1.5 ${catColor}`}>
                                      {def.category}
                                    </span>
                                    <span className="font-semibold text-white">
                                      · {def.name} ({rank}/{def.maxLevel})
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                    {def.description}
                                  </div>
                                  {!maxed && (
                                    <div className="text-[10px] font-mono tabular-nums mt-0.5">
                                      {def.wood > 0 && (
                                        <span className={stats.wood >= def.wood ? 'text-emerald-400 mr-1.5' : 'text-red-400 mr-1.5'}>
                                          {def.wood}W
                                        </span>
                                      )}
                                      {def.iron > 0 && (
                                        <span className={stats.iron >= def.iron ? 'text-sky-300 mr-1.5' : 'text-red-400 mr-1.5'}>
                                          {def.iron}Fe
                                        </span>
                                      )}
                                      {def.coal > 0 && (
                                        <span className={stats.coal >= def.coal ? 'text-slate-200 mr-1.5' : 'text-red-400 mr-1.5'}>
                                          {def.coal}C
                                        </span>
                                      )}
                                      {def.gold > 0 && (
                                        <span className={stats.gold >= def.gold ? 'text-amber-400' : 'text-red-400'}>
                                          {def.gold}Au
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <button
                                onClick={() => onResearchUpgrade(uId)}
                                disabled={maxed || tierLocked || !affordable}
                                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                                  maxed
                                    ? 'bg-emerald-950 border border-emerald-700 text-emerald-300'
                                    : tierLocked
                                    ? 'bg-slate-900 text-slate-500 border border-slate-800 cursor-not-allowed'
                                    : affordable
                                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                {maxed ? 'Maxed' : tierLocked ? `Tier ${def.requiredTier}` : 'Research'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* STRUCTURE INSPECTOR */}
                {activeDrawer === 'STRUCTURE' && selectedStructure && (
                  <div className="p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-bold text-white truncate">
                            {ENTITY_DEFINITIONS.structures[selectedStructure.structureType]?.name}
                          </span>
                          {selectedStructure.structureMaxHealth ? (
                            <span className="font-mono text-[11px] text-emerald-400 tabular-nums shrink-0">
                              {Math.round(
                                selectedStructure.structureType === StructureType.ENEMY_KEEP
                                  ? stats.enemyBaseHealth
                                  : selectedStructure.structureHealth ?? selectedStructure.structureMaxHealth
                              )}
                              /
                              {selectedStructure.structureType === StructureType.ENEMY_KEEP
                                ? stats.maxEnemyBaseHealth
                                : selectedStructure.structureMaxHealth}{' '}
                              HP
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {selectedStructure.underConstruction
                            ? `Building ${Math.round((selectedStructure.constructionProgress || 0) * 100)}%`
                            : ENTITY_DEFINITIONS.structures[selectedStructure.structureType]?.description}
                        </div>
                      </div>
                      <button
                        onClick={onCloseDrawer}
                        className="h-8 w-8 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sm text-slate-200 cursor-pointer shrink-0"
                        title="Close"
                      >
                        ×
                      </button>
                    </div>

                    {!selectedStructure.underConstruction &&
                      selectedStructure.ownerId === PLAYER_ID &&
                      selectedStructure.structureType === StructureType.BARRACKS && (
                        <div className="grid grid-cols-2 gap-1.5">
                          {[
                            UnitClass.FOOTMAN,
                            UnitClass.ARCHER,
                            UnitClass.KNIGHT,
                            UnitClass.CATAPULT,
                            UnitClass.GRYPHON_RIDER,
                          ].map((uCls) => {
                            const def = ENTITY_DEFINITIONS.units[uCls];
                            const effCost = engine.getEffectiveUnitCost(uCls);
                            const check = engine.canTrainUnit(uCls);
                            const locked = stats.castleLevel < def.requiredTier;
                            const missingTech =
                              uCls === UnitClass.KNIGHT && stats.stablesCount === 0
                                ? 'Need Stables'
                                : uCls === UnitClass.CATAPULT && stats.blacksmithCount === 0
                                ? 'Need Blacksmith'
                                : locked
                                ? `Tier ${def.requiredTier}`
                                : null;
                            return (
                              <button
                                key={uCls}
                                onClick={() => onTrainUnit(uCls)}
                                disabled={!check.ok}
                                className={`px-2 py-1.5 rounded-xl border text-left cursor-pointer flex items-center gap-2 ${
                                  check.ok
                                    ? 'bg-slate-800/90 hover:bg-slate-700 border-slate-600 text-white'
                                    : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                <AtlasThumb
                                  src={iconAtlas.getUnitIcon(uCls)}
                                  alt={def.name}
                                  size={20}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-semibold flex justify-between gap-1">
                                    <span className="truncate">{def.name}</span>
                                    <span className="font-mono text-blue-400 shrink-0">
                                      {uCls === UnitClass.GRYPHON_RIDER
                                        ? 'Air'
                                        : def.range >= 2.2
                                        ? 'Rng'
                                        : 'Mel'}
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-mono tabular-nums text-slate-400 truncate">
                                    {missingTech
                                      ? missingTech
                                      : `${effCost.wood ? `${effCost.wood}W ` : ''}${
                                          effCost.iron ? `${effCost.iron}Fe ` : ''
                                        }${effCost.coal ? `${effCost.coal}C ` : ''}${
                                          effCost.gold ? `${effCost.gold}Au` : ''
                                        }`}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                    {!selectedStructure.underConstruction &&
                      selectedStructure.ownerId === PLAYER_ID &&
                      (selectedStructure.structureType === StructureType.WORKSHOP ||
                        selectedStructure.structureType === StructureType.BLACKSMITH) && (
                        <div className="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-xl p-2">
                          <span className="text-[11px] text-slate-300">
                            {selectedStructure.structureType === StructureType.BLACKSMITH
                              ? 'Blacksmith active: +1 Armor aura & Catapults unlocked.'
                              : 'Mining Guild active: research Army, Legion & Keep upgrades.'}
                          </span>
                          <button
                            onClick={() => onSetDrawer('UPGRADES')}
                            className="h-7 px-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Upgrades
                          </button>
                        </div>
                      )}

                    {renderPerimeterControls(selectedStructure)}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* TIER DOCTRINE RISK-REWARD CHOICE MODAL */}
      {stats.pendingDoctrineTier !== null &&
        stats.phase === GamePhase.PLAYING &&
        DOCTRINES_BY_TIER[stats.pendingDoctrineTier] && (
          <div className="absolute inset-0 z-50 pointer-events-auto bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="max-w-lg w-full bg-[#090e17]/96 border border-amber-500/70 rounded-2xl shadow-2xl p-5 space-y-4">
              <div>
                <p className="text-[11px] font-mono font-semibold text-amber-400">
                  TIER {stats.pendingDoctrineTier} ROYAL DECREE
                </p>
                <h2 className="font-display text-xl font-bold text-white">
                  Choose Kingdom Doctrine
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Select a permanent strategic doctrine. Every strength carries a real trade-off.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {DOCTRINES_BY_TIER[stats.pendingDoctrineTier].map((docId) => {
                  const doc = DOCTRINE_REGISTRY[docId];
                  if (!doc) return null;
                  return (
                    <button
                      key={doc.id}
                      onClick={() => onChooseDoctrine(doc.id)}
                      className="text-left p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-amber-400 transition-colors flex flex-col justify-between gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="font-semibold text-sm text-white">{doc.name}</div>
                        <div className="text-[11px] text-emerald-300 mt-1.5 font-medium">
                          + {doc.bonusText}
                        </div>
                        <div className="text-[11px] text-rose-300 mt-1">
                          - {doc.tradeoffText}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-amber-300 font-semibold">
                        Enact Doctrine →
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

      {/* HERO RELIC SWAP / SALVAGE MODAL */}
      {stats.hero?.pendingRelicId && stats.phase === GamePhase.PLAYING && (() => {
        const newRelic = RELIC_DEFINITIONS[stats.hero.pendingRelicId];
        if (!newRelic) return null;
        return (
          <div className="absolute inset-0 z-50 pointer-events-auto bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="max-w-md w-full bg-[#090e17]/96 border border-teal-400/70 rounded-2xl shadow-2xl p-5 space-y-3.5">
              <div>
                <p className="text-[11px] font-mono font-semibold text-teal-300">
                  Relic Pouch Full ({HERO_CONFIG.relicCap}/{HERO_CONFIG.relicCap})
                </p>
                <h2 className="font-display text-lg font-bold text-white mt-0.5">
                  {newRelic.name}
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">{newRelic.shortDesc}</p>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-400">Select an equipped relic to replace:</div>
                {stats.hero.relics.map((rid, idx) => {
                  const cur = RELIC_DEFINITIONS[rid];
                  return (
                    <button
                      key={`${rid}-${idx}`}
                      onClick={() => onResolvePendingRelic(idx)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-teal-400 text-left flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate" style={{ color: cur.color }}>
                          {cur.name}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">{cur.shortDesc}</div>
                      </div>
                      <span className="text-[11px] font-semibold text-teal-300 whitespace-nowrap shrink-0">
                        Replace
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  onClick={() => onResolvePendingRelic(null)}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Salvage (+{HERO_CONFIG.relicSalvageGold} Au)
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* VICTORY / GAME OVER MODAL */}
      {(stats.phase === GamePhase.VICTORY || stats.phase === GamePhase.GAME_OVER) && (
        <div className="absolute inset-0 z-50 pointer-events-auto bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#090e17]/95 border border-slate-700/90 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="space-y-1">
              <p
                className={`text-xs font-mono font-semibold ${
                  stats.phase === GamePhase.VICTORY ? 'text-amber-400' : 'text-red-400'
                }`}
              >
                {stats.phase === GamePhase.VICTORY ? 'Kingdom Triumphant' : 'Keep Destroyed'}
              </p>
              <h2 className="font-display text-2xl font-bold text-white">
                {stats.phase === GamePhase.VICTORY ? 'Victory Achieved' : 'Defeat'}
              </h2>
              <p className="text-sm text-slate-300">
                {stats.victoryReason || 'Your Timber Keep fell to the Orc horde.'}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 border-y border-slate-800 py-3.5 text-xs font-mono tabular-nums">
              <div>
                <div className="text-slate-400">Time</div>
                <div className="text-base font-semibold text-white mt-0.5">
                  {formatDuration(stats.elapsedSeconds)}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Waves</div>
                <div className="text-base font-semibold text-amber-400 mt-0.5">
                  {stats.waveCount}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Units</div>
                <div className="text-base font-semibold text-sky-300 mt-0.5">
                  {stats.unitsTrained}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Orcs Slain</div>
                <div className="text-base font-semibold text-white mt-0.5">
                  {stats.killTally.orc}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Mined</div>
                <div className="text-base font-semibold text-emerald-400 mt-0.5">
                  {stats.totalResourcesDelivered}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Outposts</div>
                <div className="text-base font-semibold text-amber-300 mt-0.5">
                  {stats.outpostsCleared}/{stats.outpostsTotal}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Peak/min</div>
                <div className="text-base font-semibold text-emerald-300 mt-0.5">
                  {stats.telemetry?.peakRatePerMin || 0}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Evolutions</div>
                <div className="text-base font-semibold text-sky-300 mt-0.5">
                  {stats.telemetry?.totalEvolutions || 0}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Flags</div>
                <div className="text-base font-semibold text-amber-300 mt-0.5">
                  {stats.flagsCaptured}/{stats.flagsTotal}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Fallen Vet</div>
                <div className="text-base font-semibold text-rose-300 mt-0.5">
                  {stats.fallenVeterans}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Long Raid</div>
                <div className="text-base font-semibold text-rose-300 mt-0.5">
                  {formatDuration(stats.telemetry?.longestRaidSec || 0)}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Pickups</div>
                <div className="text-base font-semibold text-teal-300 mt-0.5">
                  {stats.hero?.pickupsCollected || 0}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2.5">
              {hasSavedGame && stats.phase === GamePhase.GAME_OVER && (
                <button
                  onClick={onLoadGame}
                  className="min-h-[44px] px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-sky-500/60 text-sky-200 font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Load Checkpoint
                </button>
              )}
              <button
                onClick={onRestart}
                className="min-h-[44px] px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CENTERED DISMISSIBLE TELEMETRY & STATS MODAL */}
      {stats.showTelemetry && stats.phase === GamePhase.PLAYING && (
        <div
          className="absolute inset-0 z-50 pointer-events-auto bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={onToggleTelemetry}
        >
          <div
            className="max-w-sm w-full bg-[#090e17]/96 border border-amber-500/55 rounded-2xl shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div>
                <h2 className="font-display text-base font-bold text-amber-300">
                  Campaign Stats
                </h2>
                <p className="text-[10px] font-mono text-slate-400">
                  Pacing, Veterans &amp; Outpost Progress
                </p>
              </div>
              <button
                onClick={onToggleTelemetry}
                className="h-8 w-8 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sm text-slate-200 cursor-pointer"
                title="Close"
              >
                ×
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums text-slate-300">
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5">
                <div className="text-[9px] text-slate-400">T2 / T3 Unlock</div>
                <div className="text-white font-semibold mt-0.5">
                  {stats.telemetry.t2UnlockSec !== null ? formatDuration(stats.telemetry.t2UnlockSec) : '--'}{' '}
                  /{' '}
                  {stats.telemetry.t3UnlockSec !== null ? formatDuration(stats.telemetry.t3UnlockSec) : '--'}
                </div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5">
                <div className="text-[9px] text-slate-400">1st Evol · Total</div>
                <div className="text-sky-300 font-semibold mt-0.5">
                  {stats.telemetry.firstEvolutionSec !== null
                    ? formatDuration(stats.telemetry.firstEvolutionSec)
                    : '--'}{' '}
                  · {stats.telemetry.totalEvolutions}
                </div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5">
                <div className="text-[9px] text-slate-400">Rate / Peak per min</div>
                <div className="text-emerald-300 font-semibold mt-0.5">
                  {(stats.woodRate + stats.ironRate + stats.coalRate + stats.goldRate) * 60} /{' '}
                  {stats.telemetry.peakRatePerMin}
                </div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5">
                <div className="text-[9px] text-slate-400">Bottleneck</div>
                <div className="text-amber-200 font-semibold mt-0.5">
                  {RESOURCE_NAMES[stats.telemetry.bottleneckResource] || 'None'}
                </div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5">
                <div className="text-[9px] text-slate-400">Flags Captured</div>
                <div className="text-amber-300 font-semibold mt-0.5">
                  {stats.flagsCaptured}/{stats.flagsTotal} Outposts
                </div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5">
                <div className="text-[9px] text-slate-400">Veterans (Alive / Fallen)</div>
                <div className="text-amber-200 font-semibold mt-0.5">
                  {veteranUnits.length} alive · {stats.fallenVeterans}†
                </div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5">
                <div className="text-[9px] text-slate-400">Hero Pickups · Shrines</div>
                <div className="text-teal-300 font-semibold mt-0.5">
                  {stats.hero?.pickupsCollected || 0} · {stats.hero?.shrinesClaimed || 0} Shrines
                </div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5">
                <div className="text-[9px] text-slate-400">Relics · Raids Scouted</div>
                <div className="text-sky-300 font-semibold mt-0.5">
                  {stats.hero?.relics?.length || 0}/{HERO_CONFIG.relicCap} · {stats.hero?.raidsScouted || 0} Scouted
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {hasSavedGame && (
                <button
                  onClick={onLoadGame}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-sky-500/60 text-sky-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Load Checkpoint
                </button>
              )}
              <button
                onClick={onToggleTelemetry}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HUD;
