import {
  GRID_SIZE,
  PLAYER_ID,
  AI_ID,
  CASTLE_TIERS,
  CASTLE_WING_DEFINITIONS,
  TRAP_DEFINITIONS,
  SUPER_MINERAL_PRESETS,
  LINEAGE_TRAIT_INFO,
  ENTITY_DEFINITIONS,
  UPGRADE_REGISTRY,
  WAVE_CONFIG,
  FORMATION_TEMPLATES,
  PERIMETER_TIERS,
  TOWER_INSERT_TIERS,
  CASTLE_WINDOW_TIERS,
  WEATHER_INFO,
  DOCTRINE_REGISTRY,
  RESOURCE_PRIORITY_META,
  LATE_TIER_SINKS,
  HERO_CONFIG,
  HERO_STANCE_META,
  SHRINE_DEFINITIONS,
  RELIC_DEFINITIONS,
  SCROLL_DEFINITIONS,
  THREAT_FLANK_INFO,
  CITY_NAMES,
  CITY_CHARTER_META,
  LEGION_FORMATION_META,
  CHEST_RATING_TIERS,
  HERO_CATALOG,
  HERO_UPGRADE_COSTS,
} from '../constants';
import {
  Tile,
  Unit,
  TerrainType,
  UnitType,
  UnitClass,
  Particle,
  GameStats,
  Coordinates,
  ResourceType,
  Profession,
  UnitAction,
  StructureType,
  TacticalStance,
  Projectile,
  GamePhase,
  UpgradeId,
  FormationRole,
  ResourcePriority,
  WeatherType,
  CastleWindowSlot,
  CastleWingId,
  TrapType,
  UnitLineageTrait,
  BattleLineageRecord,
  CombatVisualEffect,
  LegionGroupSummary,
  DoctrineId,
  DiagnosticAlert,
  HeroBuff,
  HeroStance,
  MapPickup,
  RelicId,
  ScrollId,
  ShrineKind,
  CityState,
  CityCharterId,
  FirePatch,
  HeroArchetypeId,
  HeroProfile,
  LegionFormationId,
} from '../types';
import {
  findPath,
  getHexNeighbors,
  getHexEdgeNeighbors,
  hexDistance,
  toAxial,
  axialToOffset,
  rotateAxial,
  getHexDirectionIndex,
} from './Pathfinding';
import { soundFX } from './Audio';
import { OrcKingdomAI } from './OrcAI';
import { DaemonSystem } from './DaemonSystem';
import { spriteLiquifier } from './SpriteLiquifier';

const noise = (x: number, y: number) => {
  return (
    Math.sin(x * 0.16) * Math.cos(y * 0.16) +
    Math.sin(x * 0.37 + y * 0.29) * 0.45
  );
};

export class GameEngine {
  tiles: Tile[] = [];
  units: Unit[] = [];
  particles: Particle[] = [];
  projectiles: Projectile[] = [];
  particlePool: Particle[] = [];
  stats!: GameStats;
  lastTime: number = performance.now();

  logisticsTimer: number = 0;
  rateTimer: number = 0;
  waveTimer: number = 0;
  stanceTimer: number = 0;
  aiEconTimer: number = 0;
  autoRepairTimer: number = 0;
  leaderFollowTimer: number = 0;
  elapsedPlayTime: number = 0;

  rallyPoint: Coordinates | null = null;
  lastResources = { wood: 0, iron: 0, coal: 0, gold: 0 };
  logCounter: number = 0;
  projectileIdCounter: number = 0;
  unitNumberCounters: Record<number, number> = {};
  legionAbilityLastUse: number = 0;
  warCryLastUse: number = 0;
  invariantStepCounter: number = 0;
  allowAutoRepairScan: boolean = false;
  projectileSources: Map<number, string> = new Map();
  cityPatrolIndex: number = 0;
  combatEffects: CombatVisualEffect[] = [];
  combatEffectIdCounter: number = 0;
  battleLineages: BattleLineageRecord[] = [];
  battleLineageCounter: number = 0;
  granaryRegenTimer: number = 0;
  foundryMintTimer: number = 0;
  lastRaidTickSec: number = -1;
  raidActiveStartSec: number | null = null;
  firePatches: FirePatch[] = [];
  firePatchIdCounter: number = 0;
  cityTradeTimer: number = 0;
  heroPassiveTimer: number = 0;
  orcAI: OrcKingdomAI = new OrcKingdomAI();
  daemons: DaemonSystem = new DaemonSystem();

  constructor() {
    this.registerDaemons();
    this.resetState(GamePhase.TITLE);
    spriteLiquifier.init();
  }

  private registerDaemons() {
    this.daemons.register('daemon-01-atlas-init', 1000, () => {
      spriteLiquifier.init();
    });
    this.daemons.register('daemon-02-liquify-walk', 45, () => {
      spriteLiquifier.stepWalkLiquifier(4);
    });
    this.daemons.register('daemon-03-liquify-work', 45, () => {
      spriteLiquifier.stepWorkLiquifier(4);
    });
    this.daemons.register('daemon-04-sprite-cache', 35, () => {
      spriteLiquifier.stepCachePromoter(6);
    });
    this.daemons.register('daemon-05-orc-kingdom', 0, (dtMs) => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        this.orcAI.update(this, dtMs);
      }
    });
    this.daemons.register('daemon-06-fog-logistics', 500, () => {
      if (this.stats.phase !== GamePhase.PLAYING || this.stats.gameOver || this.stats.victory) return;
      this.updateLogistics();
      this.updateFogOfWar();
      this.recomputeCounts();
    });
    this.daemons.register('daemon-07-stance-combat', 800, () => {
      if (this.stats.phase !== GamePhase.PLAYING || this.stats.gameOver || this.stats.victory) return;
      this.runStanceOrders();
    });
    this.daemons.register('daemon-08-econ-rates', 1000, () => {
      if (this.stats.phase !== GamePhase.PLAYING || this.stats.gameOver || this.stats.victory) return;
      this.stats.woodRate = Math.max(0, this.stats.wood - this.lastResources.wood);
      this.stats.ironRate = Math.max(0, this.stats.iron - this.lastResources.iron);
      this.stats.coalRate = Math.max(0, this.stats.coal - this.lastResources.coal);
      this.stats.goldRate = Math.max(0, this.stats.gold - this.lastResources.gold);

      let blue = 0;
      let red = 0;
      for (const t of this.tiles) {
        if (t.ownerId === PLAYER_ID) blue++;
        if (t.ownerId === AI_ID) red++;
      }
      this.stats.territory = blue;
      this.stats.redTerritory = red;

      this.lastResources = {
        wood: this.stats.wood,
        iron: this.stats.iron,
        coal: this.stats.coal,
        gold: this.stats.gold,
      };

      this.updateDiagnosticsAndTelemetry();
      this.stepSmartWorkerPreset();

      if (this.stats.baseHealth <= 0 && (!this.stats.cities || this.stats.cities.length === 0)) {
        this.stats.baseHealth = 0;
        this.stats.gameOver = true;
        this.stats.phase = GamePhase.GAME_OVER;
        this.log('All Sovereign Keeps have fallen!', '#ef4444');
        soundFX.playAlert();
      }
      if (this.stats.enemyBaseHealth <= 0) {
        this.stats.enemyBaseHealth = 0;
        this.stats.victory = true;
        this.stats.phase = GamePhase.VICTORY;
        this.stats.victoryReason = 'Enemy Orc Keep Destroyed';
        this.log('VICTORY! The Enemy Orc Keep is in ruins!', '#fbbf24');
        soundFX.playUpgrade();
      }
    });
    this.daemons.register('daemon-09-auto-repair', 600, () => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        this.allowAutoRepairScan = true;
      }
    });
    this.daemons.register('daemon-10-pool-invariant', 350, () => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        this.runInvariantGuard();
      }
      if (this.particlePool.length > 160) {
        this.particlePool.length = 160;
      }
    });
    this.daemons.register('daemon-11-weather-cycle', 1000, () => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        this.stepWeatherCycle();
      }
    });
    this.daemons.register('daemon-12-wall-topology', 750, () => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        this.rebuildWallTopology();
        this.recomputeFortificationScore();
      }
    });
    this.daemons.register('daemon-13-castle-ops', 220, (_dtMs, nowMs) => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        this.stepCastleWindowTurrets(nowMs);
      }
    });
    this.daemons.register('daemon-14-city-traffic', 650, () => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        this.stepCityTrafficAndPatrol();
      }
    });
    this.daemons.register('daemon-15-orc-evolution', 2500, () => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        this.orcAI.stepEvolution(this);
      }
    });
    this.daemons.register('daemon-16-orc-squad-director', 900, () => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        this.orcAI.stepSquadDirectives(this);
      }
    });
    this.daemons.register('daemon-17-veterancy-morale', 950, () => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        this.stepVeterancyPromotions();
      }
    });
    this.daemons.register('daemon-18-weather-effects', 400, () => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        const targetIntensity =
          this.stats.weather === 'CLEAR'
            ? 0
            : this.stats.weather === 'MIST'
            ? 0.55
            : this.stats.weather === 'RAIN'
            ? 0.78
            : 1.0;
        this.stats.weatherIntensity += (targetIntensity - this.stats.weatherIntensity) * 0.25;
        this.stats.windAngle = 0.35 + Math.sin(this.elapsedPlayTime * 0.0004) * 0.14;
      }
    });
    this.daemons.register('daemon-19-terrain-scars', 1500, () => {
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        const fadeStep =
          this.stats.weather === 'RAIN' || this.stats.weather === 'STORM' ? 0.16 : 0.06;
        for (const t of this.tiles) {
          if (t.battleScar && t.battleScar > 0) {
            t.battleScar = Math.max(0, t.battleScar - fadeStep);
          }
        }
      }
    });
    this.daemons.register('daemon-20-ops-telemetry', 800, () => {
      this.stats.daemonCount = this.daemons.getCount();
      if (this.stats.phase === GamePhase.PLAYING && !this.stats.gameOver && !this.stats.victory) {
        this.recomputeFortificationScore();
      }
    });
  }

  resetState(initialPhase: GamePhase = GamePhase.PLACE_CASTLE) {
    this.tiles = [];
    this.units = [];
    this.particles = [];
    this.projectiles = [];
    this.particlePool = [];
    this.lastTime = performance.now();
    this.logisticsTimer = 0;
    this.rateTimer = 0;
    this.waveTimer = 0;
    this.stanceTimer = 0;
    this.aiEconTimer = 0;
    this.autoRepairTimer = 0;
    this.leaderFollowTimer = 0;
    this.elapsedPlayTime = 0;
    this.logCounter = 0;
    this.projectileIdCounter = 0;
    this.unitNumberCounters = {};
    this.legionAbilityLastUse = 0;
    this.warCryLastUse = 0;
    this.invariantStepCounter = 0;
    this.allowAutoRepairScan = false;
    this.projectileSources.clear();
    this.cityPatrolIndex = 0;
    this.combatEffects = [];
    this.combatEffectIdCounter = 0;
    this.battleLineages = [];
    this.battleLineageCounter = 0;
    this.granaryRegenTimer = 0;
    this.foundryMintTimer = 0;
    this.lastRaidTickSec = -1;
    this.raidActiveStartSec = null;
    this.firePatches = [];
    this.firePatchIdCounter = 0;
    this.cityTradeTimer = 0;
    this.heroPassiveTimer = 0;
    this.rallyPoint = null;
    this.orcAI.reset();
    this.daemons.resetTimers();

    this.stats = {
      phase: initialPhase,
      castleLevel: 1,
      castlePos: null,
      enemyCastlePos: { x: 49, y: 30 },
      enemyBarracksPos: { x: 47, y: 30 },
      enemyGold: 20,
      enemyWood: 65,
      enemyIron: 30,
      enemyCoal: 0,
      enemySupplyUsed: 4,
      enemySupplyMax: 8,
      enemyTier: 1,
      enemyPhase: 'ECONOMY',
      enemyPeonCount: 2,
      enemyArmyCount: 2,
      enemyUpgrades: {
        weapons: 0,
        bloodlust: 0,
        fortify: 0,
      },
      gold: 30,
      wood: 80,
      iron: 20,
      coal: 0,
      mana: 50,
      supplyUsed: 0,
      supplyMax: 5,
      territory: 0,
      redTerritory: 0,
      commandPoints: 20,
      baseHealth: 250,
      maxBaseHealth: 250,
      enemyBaseHealth: ENTITY_DEFINITIONS.structures[StructureType.ENEMY_KEEP].maxHealth,
      maxEnemyBaseHealth: ENTITY_DEFINITIONS.structures[StructureType.ENEMY_KEEP].maxHealth,
      woodRate: 0,
      ironRate: 0,
      coalRate: 0,
      goldRate: 0,
      cpRate: 1,
      totalResourcesDelivered: 0,
      unitsTrained: 0,
      elapsedSeconds: 0,
      nextWaveInSeconds: Math.round(WAVE_CONFIG.intervalMs / 1000),
      waveCount: 0,
      workerCount: 0,
      idleWorkerCount: 0,
      militaryCount: 0,
      towerCount: 0,
      depotCount: 0,
      workshopCount: 0,
      barracksCount: 0,
      lumberMillCount: 0,
      blacksmithCount: 0,
      stablesCount: 0,
      wallCount: 0,
      perimeterTileCount: 0,
      towerInsertCount: 0,
      harvestSpeedBonus: 1,
      upgrades: {
        HARVEST_YIELD: 0,
        MILITARY_ARMORY: 0,
        KEEN_ARROWS: 0,
        LEGION_DRILL: 0,
        KEEP_FORTIFICATIONS: 0,
        WAR_FORGE_BLADES: 0,
        SOVEREIGN_PLATING: 0,
      },
      legionFormed: true,
      legionAutoJoin: true,
      legionCount: 0,
      legionFacingDir: 0,
      activeLegionId: 1,
      legionGroups: [],
      legionFormations: { 1: 'WEDGE', 2: 'PHALANX', 3: 'SKIRMISH' },
      cities: [],
      activeCityId: null,
      legionAbilityCooldownMs: 0,
      warCryCooldownMs: 0,
      outpostsCleared: 0,
      outpostsTotal: 2,
      flagsCaptured: 0,
      flagsTotal: 3,
      fallenVeterans: 0,
      overchargeUntil: 0,
      unlimitedSupply: true,
      trapCount: 0,
      superMineralCount: SUPER_MINERAL_PRESETS.length,
      activeBattles: [],
      pawnSpeedLevel: 0,
      resourceMultipliers: { wood: 1, iron: 1, coal: 1, gold: 1 },
      frostLevel: 0,
      shake: 0,
      showEnemyFlare: 0,
      lastAbilityUse: 0,
      suggestDepot: false,
      gameOver: false,
      victory: false,
      victoryReason: '',
      showFusionOverlay: false,
      tacticalStance: TacticalStance.DEFENSIVE,
      resourcePriority: 'BALANCED',
      defendBaseActive: false,
      counterAttackActive: false,
      enemyBarracksRemaining: 1,
      enemyBarracksTotal: 1,
      difficultyLevel: 1,
      aiAggression: 0,
      weather: 'CLEAR',
      weatherIntensity: 0,
      weatherTimerSec: 52,
      windAngle: 0.38,
      castleOps: {
        windows: { NORTH: 0, EAST: 0, SOUTH: 0, WEST: 0 },
        windowLastFire: { NORTH: 0, EAST: 0, SOUTH: 0, WEST: 0 },
        wings: {
          ROYAL_FOUNDRY: 0,
          GRAND_GRANARY: 0,
          WATCH_CITADEL: 0,
          WAR_SANCTUM: 0,
        },
        gateLockdown: false,
        militiaWatch: false,
        citadelBeacon: false,
        fortificationScore: 0,
      },
      daemonCount: this.daemons.getCount(),
      activeSquadCount: 0,
      activeDoctrines: [],
      pendingDoctrineTier: null,
      nextWaveFlank: 'BRIDGE',
      nextWaveArchetype: 'BALANCED',
      diagnostics: [],
      nodePings: [],
      telemetry: {
        t2UnlockSec: null,
        t3UnlockSec: null,
        firstEvolutionSec: null,
        totalEvolutions: 0,
        peakRatePerMin: 0,
        longestRaidSec: 0,
        currentRaidDurationSec: 0,
        bottleneckResource: ResourceType.NONE,
      },
      showTelemetry: false,
      lowNodeAlerts: {},
      hero: {
        title: HERO_CONFIG.title,
        stamina: HERO_CONFIG.maxStamina,
        maxStamina: HERO_CONFIG.maxStamina,
        stance: 'ESCORT',
        relics: [],
        pendingRelicId: null,
        scrolls: ['RALLY_PULSE'],
        scrollCooldownUntil: 0,
        buffs: [],
        scoutedWaveNumber: 0,
        scoutedWaveSummary: null,
        pickupsCollected: 0,
        shrinesClaimed: 0,
        relicsEquipped: 0,
        raidsScouted: 0,
        chestsLooted: 0,
      },
      heroes: [
        {
          id: 'hero-vanguard',
          unitId: null,
          archetype: 'VANGUARD',
          name: HERO_CATALOG.VANGUARD.name,
          title: HERO_CATALOG.VANGUARD.title,
          powerName: HERO_CATALOG.VANGUARD.powerName,
          tacticName: HERO_CATALOG.VANGUARD.tacticName,
          powerLevel: 1,
          tacticLevel: 1,
          powerCooldownUntil: 0,
          legionGroupId: 1,
          hired: true,
          color: HERO_CATALOG.VANGUARD.color,
        },
        {
          id: 'hero-pyromancer',
          unitId: null,
          archetype: 'PYROMANCER',
          name: HERO_CATALOG.PYROMANCER.name,
          title: HERO_CATALOG.PYROMANCER.title,
          powerName: HERO_CATALOG.PYROMANCER.powerName,
          tacticName: HERO_CATALOG.PYROMANCER.tacticName,
          powerLevel: 1,
          tacticLevel: 1,
          powerCooldownUntil: 0,
          legionGroupId: 2,
          hired: false,
          color: HERO_CATALOG.PYROMANCER.color,
        },
        {
          id: 'hero-ranger',
          unitId: null,
          archetype: 'RANGER',
          name: HERO_CATALOG.RANGER.name,
          title: HERO_CATALOG.RANGER.title,
          powerName: HERO_CATALOG.RANGER.powerName,
          tacticName: HERO_CATALOG.RANGER.tacticName,
          powerLevel: 1,
          tacticLevel: 1,
          powerCooldownUntil: 0,
          legionGroupId: 3,
          hired: false,
          color: HERO_CATALOG.RANGER.color,
        },
        {
          id: 'hero-warlord',
          unitId: null,
          archetype: 'WARLORD',
          name: HERO_CATALOG.WARLORD.name,
          title: HERO_CATALOG.WARLORD.title,
          powerName: HERO_CATALOG.WARLORD.powerName,
          tacticName: HERO_CATALOG.WARLORD.tacticName,
          powerLevel: 1,
          tacticLevel: 1,
          powerCooldownUntil: 0,
          legionGroupId: 2,
          hired: false,
          color: HERO_CATALOG.WARLORD.color,
        },
      ],
      activeHeroId: 'hero-vanguard',
      firePatchesCount: 0,
      cityTradeGoldPerMin: 0,
      killTally: { soldier: 0, knight: 0, shield: 0, catapult: 0, orc: 0 },
      logs: [],
    };
    this.lastResources = { wood: 80, iron: 20, coal: 0, gold: 30 };
    this.initWorld();
  }

  initWorld() {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        this.tiles.push({
          id: y * GRID_SIZE + x,
          x,
          y,
          z: 0,
          terrain: TerrainType.VOID,
          ownerId: 0,
          resourceType: ResourceType.NONE,
          resourceAmount: 0,
          maxResourceAmount: 0,
          structureType: StructureType.NONE,
          textureVal: Math.random(),
          isSupplied: false,
          isFused: false,
          explored: false,
          visible: false,
          battleScar: 0,
          propSeed: (x * 37 + y * 91) & 255,
        });
      }
    }

    const landCenters = [
      { x: 13, y: 30, r: 12 },
      { x: 11, y: 20, r: 8 },
      { x: 12, y: 40, r: 8 },
      { x: 24, y: 25, r: 6 },
      { x: 25, y: 35, r: 6 },
      { x: 30, y: 20, r: 6 },
      { x: 30, y: 30, r: 7 },
      { x: 30, y: 40, r: 6 },
      { x: 38, y: 26, r: 6 },
      { x: 38, y: 34, r: 6 },
      { x: 49, y: 30, r: 11 },
      { x: 48, y: 21, r: 7 },
      { x: 48, y: 39, r: 7 },
    ];

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        let bestRatio = 999;
        for (const c of landCenters) {
          const d = Math.sqrt((x - c.x) ** 2 + (y - c.y) ** 2) / c.r;
          if (d < bestRatio) bestRatio = d;
        }

        if (bestRatio < 1.0) {
          const idx = y * GRID_SIZE + x;
          const n = noise(x, y);
          const tile = this.tiles[idx];

          tile.terrain = TerrainType.GRASS;
          tile.z = 1 + (bestRatio < 0.45 ? 1 : 0);
          tile.isScorched = x >= 40;

          // Central River Channel with 3 tactical ford/bridge crossings (y≈19, y≈30, y≈41)
          const riverCenterX = 27 + Math.sin(y * 0.25) * 1.4;
          const isBridgePass =
            Math.abs(y - 19) <= 1.6 || Math.abs(y - 30) <= 2.1 || Math.abs(y - 41) <= 1.6;
          if (Math.abs(x - riverCenterX) < 1.15 && !isBridgePass) {
            tile.terrain = TerrainType.WATER;
            tile.z = 0;
            tile.resourceType = ResourceType.NONE;
            tile.resourceAmount = 0;
            continue;
          }

          if (n > 0.35 && bestRatio > 0.22) {
            tile.terrain = TerrainType.FOREST;
            tile.resourceType = ResourceType.WOOD;
            tile.resourceAmount = 250;
            tile.maxResourceAmount = 250;
          } else if (n < -0.55 && bestRatio > 0.2) {
            tile.terrain = TerrainType.MOUNTAIN;
            tile.z = 2;
            const isCoal = Math.abs(x * 7 + y * 13) % 3 === 0;
            tile.resourceType = isCoal ? ResourceType.COAL : ResourceType.IRON;
            tile.resourceAmount = 300;
            tile.maxResourceAmount = 300;
          } else if (Math.random() > 0.96 && bestRatio > 0.25) {
            tile.terrain = TerrainType.GOLD_VEIN;
            tile.resourceType = ResourceType.GOLD;
            tile.resourceAmount = 400;
            tile.maxResourceAmount = 400;
          }
        }
      }
    }

    // Elevated tactical highland ridges flanking the central crossings
    const highlandRidges = [
      { x: 24, y: 27 },
      { x: 24, y: 28 },
      { x: 24, y: 32 },
      { x: 24, y: 33 },
      { x: 32, y: 26 },
      { x: 32, y: 34 },
    ];
    for (const hr of highlandRidges) {
      const t = this.tiles[hr.y * GRID_SIZE + hr.x];
      if (t && t.terrain !== TerrainType.VOID && t.terrain !== TerrainType.WATER) {
        t.z = 2;
      }
    }

    const starterNodes = [
      { dx: -4, dy: -3, terrain: TerrainType.FOREST, res: ResourceType.WOOD, amt: 300 },
      { dx: -3, dy: -4, terrain: TerrainType.FOREST, res: ResourceType.WOOD, amt: 300 },
      { dx: -4, dy: 3, terrain: TerrainType.FOREST, res: ResourceType.WOOD, amt: 300 },
      { dx: 4, dy: -4, terrain: TerrainType.MOUNTAIN, res: ResourceType.IRON, amt: 350 },
      { dx: 5, dy: -3, terrain: TerrainType.MOUNTAIN, res: ResourceType.IRON, amt: 350 },
      { dx: 4, dy: 4, terrain: TerrainType.MOUNTAIN, res: ResourceType.COAL, amt: 350 },
      { dx: -1, dy: 5, terrain: TerrainType.GOLD_VEIN, res: ResourceType.GOLD, amt: 450 },
      { dx: 0, dy: -6, terrain: TerrainType.GOLD_VEIN, res: ResourceType.GOLD, amt: 450 },
    ];
    for (const node of starterNodes) {
      const tx = 13 + node.dx;
      const ty = 30 + node.dy;
      const t = this.tiles[ty * GRID_SIZE + tx];
      if (t) {
        t.terrain = node.terrain;
        t.z = node.terrain === TerrainType.MOUNTAIN ? 2 : 1;
        t.resourceType = node.res;
        t.resourceAmount = node.amt;
        t.maxResourceAmount = node.amt;
      }
    }

    // Contested Central Gold & Coal expansion deposits
    const centralNodes = [
      { x: 25, y: 24, terrain: TerrainType.GOLD_VEIN, res: ResourceType.GOLD, amt: 500 },
      { x: 25, y: 36, terrain: TerrainType.GOLD_VEIN, res: ResourceType.GOLD, amt: 500 },
      { x: 31, y: 24, terrain: TerrainType.MOUNTAIN, res: ResourceType.COAL, amt: 400 },
      { x: 31, y: 36, terrain: TerrainType.MOUNTAIN, res: ResourceType.IRON, amt: 400 },
    ];
    for (const cn of centralNodes) {
      const t = this.tiles[cn.y * GRID_SIZE + cn.x];
      if (t) {
        t.terrain = cn.terrain;
        t.z = cn.terrain === TerrainType.MOUNTAIN ? 2 : 1;
        t.resourceType = cn.res;
        t.resourceAmount = cn.amt;
        t.maxResourceAmount = cn.amt;
      }
    }

    for (const c of [{ x: 13, y: 30 }, ...getHexNeighbors(13, 30)]) {
      const t = this.tiles[c.y * GRID_SIZE + c.x];
      if (t) {
        t.terrain = TerrainType.GRASS;
        t.z = 1;
        t.resourceType = ResourceType.NONE;
        t.resourceAmount = 0;
        t.maxResourceAmount = 0;
      }
    }

    // Spawn 6 Super Minerals (100x to 10,000x capacity, vivid Sacred Geometry patterns)
    let superCount = 0;
    for (const preset of SUPER_MINERAL_PRESETS) {
      const t = this.tiles[preset.y * GRID_SIZE + preset.x];
      if (t && t.terrain !== TerrainType.VOID && t.terrain !== TerrainType.WATER) {
        t.terrain = preset.terrain;
        t.z = preset.terrain === TerrainType.MOUNTAIN ? 2 : 1;
        t.resourceType = preset.resourceType;
        const total = preset.baseAmount * preset.multiplier;
        t.resourceAmount = total;
        t.maxResourceAmount = total;
        t.isSuperMineral = true;
        t.superMineralMultiplier = preset.multiplier;
        t.superMineralShape = preset.shape;
        t.superMineralColor = preset.color;
        t.superMineralName = preset.name;
        superCount++;
      }
    }
    this.stats.superMineralCount = superCount;

    for (const t of this.tiles) {
      if (hexDistance({ x: t.x, y: t.y }, { x: 13, y: 30 }) <= 10) {
        t.explored = true;
        t.visible = true;
      }
    }

    for (const flagPos of [
      { x: 30, y: 20 },
      { x: 30, y: 30 },
      { x: 30, y: 40 },
    ]) {
      const t = this.tiles[flagPos.y * GRID_SIZE + flagPos.x];
      if (t) {
        t.terrain = TerrainType.FLAG;
        t.z = 2;
        t.resourceType = ResourceType.NONE;
        t.resourceAmount = 0;
        t.flagProgress = 0;
        t.flagContestedBy = 0;
        t.flagClaimed = false;

        const dragon = this.spawnUnit(flagPos.x, flagPos.y, UnitType.MINION, AI_ID, UnitClass.DRAGON_BOSS);
        dragon.x = flagPos.x;
        dragon.y = flagPos.y;
        dragon.lastPos = { x: flagPos.x, y: flagPos.y };
        dragon.isBoss = true;
        dragon.bossPhase = 'GUARD';
        dragon.bossPhaseTimer = 0;
        dragon.bossHomePos = { x: flagPos.x, y: flagPos.y };
        dragon.scaleMult = 2.0;
        dragon.speedMult = 0.9;
        dragon.isAssaultUnit = false;
        t.guardianUnitId = dragon.id;

        const g1 = this.spawnUnit(flagPos.x + 1, flagPos.y, UnitType.MINION, AI_ID, UnitClass.ORC_BERSERKER);
        g1.homePos = { x: flagPos.x, y: flagPos.y };
        g1.leaderId = dragon.id;
        g1.isAssaultUnit = false;

        const g2 = this.spawnUnit(flagPos.x, flagPos.y + 1, UnitType.MINION, AI_ID, UnitClass.ORC_GRUNT);
        g2.homePos = { x: flagPos.x, y: flagPos.y };
        g2.leaderId = dragon.id;
        g2.isAssaultUnit = false;
      }
    }

    // Enemy Orc Kingdom: starts with Keep + 2 Peons + 2 Keep Defenders and builds its economy/Barracks/Burrows organically
    this.setupBase(49, 30, AI_ID);

    const enemyNodes = [
      { dx: -2, dy: -3, terrain: TerrainType.FOREST, res: ResourceType.WOOD, amt: 450 },
      { dx: 3, dy: -2, terrain: TerrainType.FOREST, res: ResourceType.WOOD, amt: 450 },
      { dx: 2, dy: -3, terrain: TerrainType.MOUNTAIN, res: ResourceType.IRON, amt: 450 },
      { dx: 3, dy: 2, terrain: TerrainType.GOLD_VEIN, res: ResourceType.GOLD, amt: 450 },
      { dx: -2, dy: 3, terrain: TerrainType.MOUNTAIN, res: ResourceType.COAL, amt: 400 },
    ];
    for (const node of enemyNodes) {
      const t = this.tiles[(30 + node.dy) * GRID_SIZE + (49 + node.dx)];
      if (t) {
        t.terrain = node.terrain;
        t.z = node.terrain === TerrainType.MOUNTAIN ? 2 : 1;
        t.resourceType = node.res;
        t.resourceAmount = node.amt;
        t.maxResourceAmount = node.amt;
      }
    }
    const p1 = this.spawnUnit(48, 29, UnitType.MINION, AI_ID, UnitClass.ORC_PEON);
    p1.homePos = { x: 49, y: 30 };
    const p2 = this.spawnUnit(48, 31, UnitType.MINION, AI_ID, UnitClass.ORC_PEON);
    p2.homePos = { x: 49, y: 30 };

    const warlord = this.spawnUnit(48, 30, UnitType.RIVAL_HERO, AI_ID, UnitClass.ORC_LEADER);
    warlord.homePos = { x: 48, y: 30 };
    warlord.isAssaultUnit = false;

    const g1 = this.spawnUnit(47, 29, UnitType.MINION, AI_ID, UnitClass.ORC_GRUNT);
    g1.homePos = { x: 49, y: 30 };
    g1.isAssaultUnit = false;
    g1.leaderId = warlord.id;
    const g2 = this.spawnUnit(47, 31, UnitType.MINION, AI_ID, UnitClass.ORC_GRUNT);
    g2.homePos = { x: 49, y: 30 };
    g2.isAssaultUnit = false;
    g2.leaderId = warlord.id;

    // 2 Outer Orc Outposts for scouting & raiding rewards (static outpost sentries stay at their post)
    const outpostCoords = [
      { x: 29, y: 17 },
      { x: 29, y: 43 },
    ];
    for (const op of outpostCoords) {
      const opTile = this.tiles[op.y * GRID_SIZE + op.x];
      if (opTile) {
        opTile.terrain = TerrainType.GRASS;
        opTile.z = 1;
        opTile.isScorched = true;
        opTile.ownerId = AI_ID;
        opTile.resourceType = ResourceType.NONE;
        opTile.resourceAmount = 0;
        opTile.structureType = StructureType.ENEMY_OUTPOST;
        opTile.structureMaxHealth = ENTITY_DEFINITIONS.structures[StructureType.ENEMY_OUTPOST].maxHealth;
        opTile.structureHealth = opTile.structureMaxHealth;
      }
      const og1 = this.spawnUnit(op.x, op.y + (op.y < 30 ? 1 : -1), UnitType.MINION, AI_ID, UnitClass.ORC_GRUNT);
      og1.homePos = { x: op.x, y: op.y };
      og1.isAssaultUnit = false;
      const og2 = this.spawnUnit(op.x + 1, op.y, UnitType.MINION, AI_ID, UnitClass.ORC_GRUNT);
      og2.homePos = { x: op.x, y: op.y };
      og2.isAssaultUnit = false;
    }

    this.spawnOverworldPickups();
    this.log('Tap any green hex on the western landmass to place your Timber Keep.', '#93c5fd');
  }

  setupBase(cx: number, cy: number, ownerId: number) {
    const neighbors = getHexNeighbors(cx, cy);
    neighbors.push({ x: cx, y: cy });

    neighbors.forEach((n) => {
      if (n.x >= 0 && n.x < GRID_SIZE && n.y >= 0 && n.y < GRID_SIZE) {
        const idx = n.y * GRID_SIZE + n.x;
        this.tiles[idx].terrain = TerrainType.BASE;
        this.tiles[idx].ownerId = ownerId;
        this.tiles[idx].z = 1;
        this.tiles[idx].resourceType = ResourceType.NONE;
        this.tiles[idx].resourceAmount = 0;
        this.tiles[idx].maxResourceAmount = 0;
      }
    });

    const centerTile = this.tiles[cy * GRID_SIZE + cx];
    if (centerTile) {
      centerTile.structureType =
        ownerId === PLAYER_ID ? StructureType.CASTLE : StructureType.ENEMY_KEEP;
      centerTile.structureMaxHealth =
        ownerId === PLAYER_ID
          ? this.stats.maxBaseHealth
          : this.stats.maxEnemyBaseHealth;
      centerTile.structureHealth = centerTile.structureMaxHealth;
    }
  }

  canPlaceCastle(x: number, y: number): boolean {
    if (x < 2 || x >= GRID_SIZE - 2 || y < 2 || y >= GRID_SIZE - 2) return false;
    const tile = this.tiles[y * GRID_SIZE + x];
    if (!tile || !tile.explored) return false;
    if (tile.terrain === TerrainType.VOID || tile.terrain === TerrainType.WATER) return false;
    if (tile.ownerId === AI_ID) return false;
    if (hexDistance({ x, y }, this.stats.enemyCastlePos) < 16) return false;
    return true;
  }

  placePlayerCastle(x: number, y: number): boolean {
    if (!this.canPlaceCastle(x, y)) return false;

    this.setupBase(x, y, PLAYER_ID);
    this.stats.castlePos = { x, y };
    this.stats.phase = GamePhase.PLAYING;
    this.rallyPoint = { x: Math.min(GRID_SIZE - 2, x + 3), y };

    const capital: CityState = {
      id: 'city-1',
      name: CITY_NAMES[0],
      x,
      y,
      level: 1,
      health: this.stats.maxBaseHealth,
      maxHealth: this.stats.maxBaseHealth,
      isCapital: true,
      charter: 'CAPITAL',
      tradeIncomeTotal: 0,
      roadLinkedToCapital: true,
      foundedAtSec: 0,
    };
    this.stats.cities = [capital];
    this.stats.activeCityId = capital.id;

    const heroUnit = this.spawnUnit(x, y, UnitType.HERO, PLAYER_ID, UnitClass.SHIELD, false, 'VANGUARD');
    heroUnit.heroId = 'hero-vanguard';
    heroUnit.heroArchetype = 'VANGUARD';
    heroUnit.powerLevel = 1;
    heroUnit.tacticLevel = 1;
    heroUnit.legionGroupId = 1;
    const vanguardProfile = this.stats.heroes.find((h) => h.id === 'hero-vanguard');
    if (vanguardProfile) {
      vanguardProfile.unitId = heroUnit.id;
      vanguardProfile.hired = true;
    }
    this.stats.activeHeroId = 'hero-vanguard';

    for (let i = 0; i < 3; i++) {
      this.spawnUnit(x, y, UnitType.MINION, PLAYER_ID, UnitClass.WORKER);
    }

    this.applyCityTierLayers(capital);
    this.spawnParticle(x, y, '#fbbf24', `${capital.name.toUpperCase()} FOUNDED`, 'TEXT');
    this.log(`${capital.name} (T1 Timber Village) founded! Perimeter & roads online.`, '#4ade80');
    soundFX.playBuild();
    return true;
  }

  log(text: string, color: string = '#cbd5e1') {
    this.stats.logs.unshift({
      id: this.logCounter++,
      text,
      color,
      time: performance.now(),
    });
    if (this.stats.logs.length > 20) this.stats.logs.pop();
  }

  getWorkerMaxCarry(): number {
    const magnetBonus = this.hasHeroRelic('HAUL_MAGNET') ? 3 : 0;
    return (
      20 +
      (this.stats.castleLevel - 1) * 5 +
      this.stats.upgrades.HARVEST_YIELD * 5 +
      magnetBonus
    );
  }

  markUnitSeen(unitId: string) {
    const unit = this.units.find((u) => u.id === unitId);
    if (unit) unit.isNew = false;
  }

  getCastleRangeUnits(): Unit[] {
    const c = this.stats.castlePos;
    if (!c) return [];
    return this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.unitClass === UnitClass.WORKER &&
        hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, c) <= 8
    );
  }

  getMilitaryUnits(): Unit[] {
    return this.units.filter(
      (u) => u.ownerId === PLAYER_ID && u.unitClass !== UnitClass.WORKER
    );
  }

  getHeroUnits(): Unit[] {
    return this.units.filter(
      (u) => u.ownerId === PLAYER_ID && u.type === UnitType.HERO && u.health > 0
    );
  }

  getHeroUnit(heroId?: string): Unit | undefined {
    const targetId = heroId || this.stats.activeHeroId;
    if (targetId) {
      const match = this.units.find(
        (u) => u.ownerId === PLAYER_ID && u.type === UnitType.HERO && u.heroId === targetId && u.health > 0
      );
      if (match) return match;
    }
    return this.units.find((u) => u.ownerId === PLAYER_ID && u.type === UnitType.HERO);
  }

  getHeroProfiles(): HeroProfile[] {
    return this.stats.heroes || [];
  }

  getActiveHeroProfile(): HeroProfile | undefined {
    const list = this.stats.heroes || [];
    return list.find((h) => h.id === this.stats.activeHeroId) || list.find((h) => h.hired) || list[0];
  }

  selectHero(heroId: string): boolean {
    const prof = (this.stats.heroes || []).find((h) => h.id === heroId);
    if (!prof || !prof.hired) return false;
    this.stats.activeHeroId = prof.id;
    const unit = this.getHeroUnit(prof.id);
    if (unit && unit.legionGroupId) {
      this.stats.activeLegionId = unit.legionGroupId;
    }
    return true;
  }

  buyHero(archetype: HeroArchetypeId, cityId?: string): boolean {
    const catalog = HERO_CATALOG[archetype];
    if (!catalog) return false;
    const profile = (this.stats.heroes || []).find((h) => h.archetype === archetype);
    if (!profile) return false;
    if (profile.hired) {
      const existing = this.getHeroUnit(profile.id);
      if (existing && existing.health > 0) {
        this.selectHero(profile.id);
        this.log(`${catalog.name} is already leading Legion ${profile.legionGroupId}.`, catalog.color);
        return false;
      }
    }

    if (
      this.stats.wood < catalog.cost.wood ||
      this.stats.iron < catalog.cost.iron ||
      this.stats.coal < catalog.cost.coal ||
      this.stats.gold < catalog.cost.gold
    ) {
      this.log(
        `Need ${catalog.cost.wood}W ${catalog.cost.iron}Fe${catalog.cost.coal ? ` ${catalog.cost.coal}C` : ''} ${catalog.cost.gold}Au for ${catalog.name}.`,
        '#f87171'
      );
      return false;
    }

    const spawnCity =
      (cityId ? this.stats.cities?.find((c) => c.id === cityId) : undefined) ||
      this.getActiveCity() ||
      this.stats.cities?.[0];
    const sx = spawnCity?.x ?? this.stats.castlePos?.x ?? 13;
    const sy = spawnCity?.y ?? this.stats.castlePos?.y ?? 30;

    this.stats.wood -= catalog.cost.wood;
    this.stats.iron -= catalog.cost.iron;
    this.stats.coal -= catalog.cost.coal;
    this.stats.gold -= catalog.cost.gold;

    const unitClass =
      archetype === 'RANGER'
        ? UnitClass.ARCHER
        : archetype === 'WARLORD'
        ? UnitClass.KNIGHT
        : UnitClass.SHIELD;
    const spawned = this.spawnUnit(sx, sy, UnitType.HERO, PLAYER_ID, unitClass, true, archetype);
    spawned.heroId = profile.id;
    spawned.heroArchetype = archetype;
    spawned.powerLevel = profile.powerLevel || 1;
    spawned.tacticLevel = profile.tacticLevel || 1;
    spawned.legionGroupId = profile.legionGroupId;
    spawned.inLegion = true;

    profile.hired = true;
    profile.unitId = spawned.id;
    this.stats.activeHeroId = profile.id;
    this.stats.activeLegionId = profile.legionGroupId;
    this.stats.legionFormed = true;

    this.spawnParticle(sx, sy, catalog.color, `${catalog.name.toUpperCase()} RECRUITED!`, 'TEXT');
    this.log(
      `Recruited ${catalog.name} (${catalog.title}) to lead Legion ${profile.legionGroupId}! Power: ${catalog.powerName}`,
      catalog.color
    );
    soundFX.playUpgrade();
    this.updateFogOfWar();
    this.recomputeCounts();
    return true;
  }

  upgradeHeroPower(heroId: string): boolean {
    const profile = (this.stats.heroes || []).find((h) => h.id === heroId);
    if (!profile || !profile.hired) return false;
    const nextLv = (profile.powerLevel || 1) + 1;
    const cost = HERO_UPGRADE_COSTS.find((c) => c.level === nextLv);
    if (!cost) {
      this.log(`${profile.powerName} is already at Rank 3.`, '#fbbf24');
      return false;
    }
    if (
      this.stats.wood < cost.wood ||
      this.stats.iron < cost.iron ||
      this.stats.coal < cost.coal ||
      this.stats.gold < cost.gold
    ) {
      this.log(`Need ${cost.wood}W ${cost.iron}Fe ${cost.coal}C ${cost.gold}Au to upgrade ${profile.powerName}.`, '#f87171');
      return false;
    }
    this.stats.wood -= cost.wood;
    this.stats.iron -= cost.iron;
    this.stats.coal -= cost.coal;
    this.stats.gold -= cost.gold;

    profile.powerLevel = nextLv;
    const unit = this.getHeroUnit(profile.id);
    if (unit) {
      unit.powerLevel = nextLv;
      unit.damage += 4;
      this.spawnParticle(unit.x, unit.y, profile.color, `${profile.powerName.toUpperCase()} LV.${nextLv}`, 'TEXT');
    }
    this.log(`Upgraded ${profile.name}'s ${profile.powerName} to Rank ${nextLv}!`, profile.color);
    soundFX.playUpgrade();
    return true;
  }

  upgradeHeroTactic(heroId: string): boolean {
    const profile = (this.stats.heroes || []).find((h) => h.id === heroId);
    if (!profile || !profile.hired) return false;
    const nextLv = (profile.tacticLevel || 1) + 1;
    const cost = HERO_UPGRADE_COSTS.find((c) => c.level === nextLv);
    if (!cost) {
      this.log(`${profile.tacticName} is already at Rank 3.`, '#fbbf24');
      return false;
    }
    if (
      this.stats.wood < cost.wood ||
      this.stats.iron < cost.iron ||
      this.stats.coal < cost.coal ||
      this.stats.gold < cost.gold
    ) {
      this.log(`Need ${cost.wood}W ${cost.iron}Fe ${cost.coal}C ${cost.gold}Au to upgrade ${profile.tacticName}.`, '#f87171');
      return false;
    }
    this.stats.wood -= cost.wood;
    this.stats.iron -= cost.iron;
    this.stats.coal -= cost.coal;
    this.stats.gold -= cost.gold;

    profile.tacticLevel = nextLv;
    const unit = this.getHeroUnit(profile.id);
    if (unit) {
      unit.tacticLevel = nextLv;
      this.spawnParticle(unit.x, unit.y, profile.color, `${profile.tacticName.toUpperCase()} LV.${nextLv}`, 'TEXT');
    }
    this.applyUpgradesToAllEntities();
    this.log(`Upgraded ${profile.name}'s Legion Tactic (${profile.tacticName}) to Rank ${nextLv}!`, profile.color);
    soundFX.playUpgrade();
    return true;
  }

  getHeroTacticBonusesForUnit(unit: Unit, now: number = performance.now()): {
    atkMult: number;
    armorBonus: number;
    speedMult: number;
    critBonus: number;
    siegeMult: number;
    fireBurnDps: number;
    combatRegenPerSec: number;
    chargeBonus: boolean;
  } {
    const res = {
      atkMult: 1,
      armorBonus: 0,
      speedMult: 1,
      critBonus: 0,
      siegeMult: 1,
      fireBurnDps: 0,
      combatRegenPerSec: 0,
      chargeBonus: false,
    };
    if (unit.ownerId !== PLAYER_ID || unit.unitClass === UnitClass.WORKER) return res;

    const heroes = this.getHeroUnits();
    if (heroes.length === 0) return res;

    // Match Hero leading this unit's Legion OR any Hero within 4.5 hexes
    let activeHero: Unit | undefined;
    if (unit.type === UnitType.HERO) {
      activeHero = unit;
    } else if (unit.inLegion && unit.legionGroupId) {
      activeHero = heroes.find(
        (h) =>
          (h.legionGroupId ?? 1) === unit.legionGroupId &&
          hexDistance({ x: Math.round(unit.x), y: Math.round(unit.y) }, { x: Math.round(h.x), y: Math.round(h.y) }) <= 7.5
      );
    }
    if (!activeHero) {
      activeHero = heroes.find(
        (h) => hexDistance({ x: Math.round(unit.x), y: Math.round(unit.y) }, { x: Math.round(h.x), y: Math.round(h.y) }) <= 4.5
      );
    }
    if (!activeHero) return res;

    const profile = (this.stats.heroes || []).find((p) => p.id === activeHero!.heroId);
    const arch: HeroArchetypeId = activeHero.heroArchetype || profile?.archetype || 'VANGUARD';
    const lv = Math.max(1, Math.min(3, activeHero.tacticLevel || profile?.tacticLevel || 1));

    if (arch === 'VANGUARD') {
      res.atkMult *= lv === 1 ? 1.12 : lv === 2 ? 1.22 : 1.34;
      res.armorBonus += lv;
      res.chargeBonus = true;
    } else if (arch === 'PYROMANCER') {
      res.atkMult *= lv === 1 ? 1.1 : lv === 2 ? 1.18 : 1.28;
      res.fireBurnDps = lv === 1 ? 6 : lv === 2 ? 9 : 13;
    } else if (arch === 'RANGER') {
      res.speedMult *= lv === 1 ? 1.12 : lv === 2 ? 1.22 : 1.34;
      res.critBonus += lv === 1 ? 0.15 : lv === 2 ? 0.25 : 0.35;
    } else if (arch === 'WARLORD') {
      res.siegeMult *= lv === 1 ? 1.2 : lv === 2 ? 1.35 : 1.5;
      res.combatRegenPerSec = lv === 1 ? 4 : lv === 2 ? 7 : 11;
    }
    void now;
    return res;
  }

  triggerHeroPower(heroId?: string, tx?: number, ty?: number): boolean {
    const now = performance.now();
    const hero = this.getHeroUnit(heroId);
    const profile =
      (heroId ? (this.stats.heroes || []).find((h) => h.id === heroId) : undefined) ||
      (hero?.heroId ? (this.stats.heroes || []).find((h) => h.id === hero.heroId) : undefined) ||
      this.getActiveHeroProfile();
    if (!hero || hero.health <= 0 || !profile) return false;

    const catalog = HERO_CATALOG[profile.archetype];
    const cdUntil = Math.max(hero.heroPowerCooldownUntil || 0, profile.powerCooldownUntil || 0);
    if (now < cdUntil) {
      const rem = Math.ceil((cdUntil - now) / 1000);
      this.log(`${catalog.powerName} recharging (${rem}s).`, catalog.color);
      return false;
    }

    const powerLv = Math.max(1, Math.min(3, profile.powerLevel || hero.powerLevel || 1));
    const nextCd = now + Math.round(catalog.powerCooldownMs * (powerLv >= 3 ? 0.82 : powerLv === 2 ? 0.9 : 1));
    hero.heroPowerCooldownUntil = nextCd;
    profile.powerCooldownUntil = nextCd;

    const enemies = this.units.filter((u) => u.ownerId === AI_ID && u.health > 0);
    const aimTarget =
      tx !== undefined && ty !== undefined
        ? { x: tx, y: ty }
        : (() => {
            const closest = enemies
              .filter((e) => hexDistance({ x: Math.round(hero.x), y: Math.round(hero.y) }, { x: Math.round(e.x), y: Math.round(e.y) }) <= 6.5)
              .sort(
                (a, b) =>
                  hexDistance({ x: Math.round(hero.x), y: Math.round(hero.y) }, { x: Math.round(a.x), y: Math.round(a.y) }) -
                  hexDistance({ x: Math.round(hero.x), y: Math.round(hero.y) }, { x: Math.round(b.x), y: Math.round(b.y) })
              )[0];
            return closest ? { x: closest.x, y: closest.y } : { x: hero.x, y: hero.y };
          })();

    if (profile.archetype === 'VANGUARD') {
      const dmg = 35 + powerLv * 18;
      const heal = 35 + powerLv * 20;
      let hit = 0;
      let healed = 0;
      for (const e of enemies) {
        if (Math.hypot(e.x - hero.x, e.y - hero.y) <= 3.6) {
          e.health -= dmg;
          e.slowUntil = Math.max(e.slowUntil || 0, now + 2600);
          e.lastHitFlashAt = now;
          this.spawnParticle(e.x, e.y, '#fbbf24', `-${dmg} AEGIS`, 'TEXT');
          hit++;
        }
      }
      for (const a of this.units) {
        if (a.ownerId === PLAYER_ID && a.health > 0 && Math.hypot(a.x - hero.x, a.y - hero.y) <= 4.5) {
          a.health = Math.min(a.maxHealth, a.health + heal);
          a.bloodlustUntil = Math.max(a.bloodlustUntil || 0, now + 4500 + powerLv * 1000);
          healed++;
        }
      }
      this.addCombatEffect('EVOLVE', hero.x, hero.y, 0, '#fbbf24', 22);
      this.spawnParticle(hero.x, hero.y, '#fbbf24', `SOLAR AEGIS LV.${powerLv}!`, 'TEXT');
      this.log(`${profile.name} unleashed Solar Aegis Lv.${powerLv} (${hit} hit, ${healed} healed)!`, '#fbbf24');
      soundFX.playUpgrade();
    } else if (profile.archetype === 'PYROMANCER') {
      const meteorCount = 2 + powerLv;
      const dmg = 34 + powerLv * 16;
      for (let m = 0; m < meteorCount; m++) {
        const angle = (m / meteorCount) * Math.PI * 2;
        const spread = m === 0 ? 0 : 1.15;
        const mx = Math.max(1, Math.min(GRID_SIZE - 2, aimTarget.x + Math.cos(angle) * spread));
        const my = Math.max(1, Math.min(GRID_SIZE - 2, aimTarget.y + Math.sin(angle) * spread));
        this.spawnProjectile(hero.x, hero.y, mx, my, 'METEOR', PLAYER_ID, dmg, hero.id, 1.85, true);
      }
      this.spawnParticle(hero.x, hero.y, '#f97316', `METEOR RAIN LV.${powerLv}!`, 'TEXT');
      this.log(`${profile.name} called down ${meteorCount} blazing Meteors!`, '#f97316');
      soundFX.playScrollCast();
    } else if (profile.archetype === 'RANGER') {
      const arrows = 4 + powerLv * 2;
      const dmg = 26 + powerLv * 12;
      const inRange = enemies
        .filter((e) => Math.hypot(e.x - hero.x, e.y - hero.y) <= 5.5)
        .sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y));
      for (let i = 0; i < arrows; i++) {
        const tgt = inRange.length > 0 ? inRange[i % inRange.length] : null;
        const gx = tgt ? tgt.x : aimTarget.x + (Math.random() - 0.5) * 1.4;
        const gy = tgt ? tgt.y : aimTarget.y + (Math.random() - 0.5) * 1.4;
        this.spawnProjectile(hero.x, hero.y, gx, gy, 'ARROW', PLAYER_ID, dmg, hero.id, 1.0);
      }
      for (const a of this.units) {
        if (a.ownerId === PLAYER_ID && a.unitClass !== UnitClass.WORKER && a.health > 0 && Math.hypot(a.x - hero.x, a.y - hero.y) <= 5) {
          a.lastPounceTime = Math.max(a.lastPounceTime || 0, now + 5000 + powerLv * 1000);
        }
      }
      this.spawnParticle(hero.x, hero.y, '#2dd4bf', `TEMPEST VOLLEY LV.${powerLv}!`, 'TEXT');
      this.log(`${profile.name} fired Tempest Volley (${arrows} storm arrows)!`, '#2dd4bf');
      soundFX.playCommand();
    } else if (profile.archetype === 'WARLORD') {
      const dmg = 45 + powerLv * 22;
      const radius = 2.6 + powerLv * 0.45;
      let hit = 0;
      for (const e of enemies) {
        if (Math.hypot(e.x - aimTarget.x, e.y - aimTarget.y) <= radius) {
          e.health -= dmg;
          e.slowUntil = Math.max(e.slowUntil || 0, now + 3800);
          e.burnUntil = Math.max(e.burnUntil || 0, now + 4000);
          e.burnDps = 8 + powerLv * 3;
          e.burnOwnerId = PLAYER_ID;
          e.lastHitFlashAt = now;
          this.spawnParticle(e.x, e.y, '#c084fc', `-${dmg} SHATTER`, 'TEXT');
          hit++;
        }
      }
      this.spawnFirePatch(aimTarget.x, aimTarget.y, 1.6, 4800, 10 + powerLv * 3, PLAYER_ID);
      this.triggerShake(3.2);
      this.addCombatEffect('BLADE_SPIN', aimTarget.x, aimTarget.y, 0, '#c084fc', 24);
      this.spawnParticle(aimTarget.x, aimTarget.y, '#c084fc', `EARTHSHATTER LV.${powerLv}!`, 'TEXT');
      this.log(`${profile.name} triggered Earthshatter Slam (${hit} raiders crushed)!`, '#c084fc');
      soundFX.playTrapSnap();
    }
    return true;
  }

  getHeroLevel(hero?: Unit): number {
    const h = hero || this.getHeroUnit();
    const xp = h?.lineageXp || 0;
    return 1 + Math.min(4, Math.floor(xp / 65));
  }

  awardHeroXp(amount: number, targetHero?: Unit) {
    const hero = targetHero || this.getHeroUnit();
    if (!hero || hero.health <= 0 || amount <= 0) return;
    const prevLv = this.getHeroLevel(hero);
    hero.lineageXp = (hero.lineageXp || 0) + amount;
    const nextLv = this.getHeroLevel(hero);
    if (nextLv > prevLv) {
      this.applyUpgradesToAllEntities();
      this.spawnParticle(hero.x, hero.y, '#fbbf24', `HERO LV.${nextLv}!`, 'TEXT');
      const prof = (this.stats.heroes || []).find((h) => h.id === hero.heroId);
      this.log(`${prof?.name || this.stats.hero?.title || 'Sovereign Vanguard'} reached Level ${nextLv}!`, '#fbbf24');
      soundFX.playUpgrade();
    }
  }

  sendHeroTo(tx: number, ty: number, attackMove: boolean = false, heroId?: string): boolean {
    const hero = this.getHeroUnit(heroId);
    if (!hero || hero.health <= 0) return false;
    const gid = hero.legionGroupId || 1;
    if (this.stats.legionFormed && this.stats.hero?.stance === 'ESCORT') {
      this.moveLegionGroup(gid, tx, ty, undefined, attackMove);
    } else {
      this.moveUnit(hero.id, tx, ty, undefined, { x: tx, y: ty }, attackMove);
    }
    soundFX.playCommand();
    return true;
  }

  hasHeroRelic(relicId: RelicId): boolean {
    return Boolean(this.stats.hero?.relics?.includes(relicId));
  }

  hasHeroBuff(shrineKind: ShrineKind, now: number = performance.now()): boolean {
    return Boolean(this.stats.hero?.buffs?.some((b) => b.id === shrineKind && b.expiresAt > now));
  }

  setHeroStance(stance: HeroStance) {
    if (!this.stats.hero) return;
    this.stats.hero.stance = stance;
    const heroes = this.getHeroUnits();
    for (const hero of heroes) {
      if (stance === 'GUARD') {
        hero.path = [];
        hero.marchTarget = undefined;
        hero.attackMove = false;
        hero.action = UnitAction.DEFENDING;
      }
    }
    const meta = HERO_STANCE_META[stance];
    const activeHero = this.getHeroUnit();
    if (activeHero) {
      this.spawnParticle(activeHero.x, activeHero.y, meta.color, meta.label.toUpperCase(), 'TEXT');
    }
    this.log(`Hero Stance: ${meta.label} — ${meta.desc}`, meta.color);
    this.updateFogOfWar();
    soundFX.playCommand();
  }

  useHeroScroll(slotIdx: number): boolean {
    const now = performance.now();
    const hero = this.getHeroUnit();
    if (!hero || hero.health <= 0 || !this.stats.hero) return false;
    const scrollId = this.stats.hero.scrolls[slotIdx];
    if (!scrollId) return false;
    if (now < this.stats.hero.scrollCooldownUntil) {
      const waitSec = Math.ceil((this.stats.hero.scrollCooldownUntil - now) / 1000);
      this.log(`Scrolls recharging (${waitSec}s).`, '#fbbf24');
      return false;
    }

    const def = SCROLL_DEFINITIONS[scrollId];
    this.stats.hero.scrolls.splice(slotIdx, 1);
    this.stats.hero.scrollCooldownUntil = now + HERO_CONFIG.scrollCooldownMs;

    if (scrollId === 'RALLY_PULSE') {
      this.stats.hero.stamina = Math.min(this.stats.hero.maxStamina, this.stats.hero.stamina + 45);
      let buffed = 0;
      for (const u of this.units) {
        if (u.ownerId === PLAYER_ID && u.unitClass !== UnitClass.WORKER && u.health > 0) {
          const d = hexDistance({ x: Math.round(hero.x), y: Math.round(hero.y) }, { x: Math.round(u.x), y: Math.round(u.y) });
          if (d <= 4.6) {
            u.health = Math.min(u.maxHealth, u.health + 45);
            u.bloodlustUntil = Math.max(u.bloodlustUntil || 0, now + 6500);
            buffed++;
          }
        }
      }
      this.spawnParticle(hero.x, hero.y, def.color, `RALLY PULSE (${buffed})`, 'TEXT');
      this.log(`Hero cast ${def.name}: +45 HP & Battle Fever to ${buffed} allies!`, def.color);
    } else if (scrollId === 'FROST_NOVA') {
      let hit = 0;
      for (const e of this.units) {
        if (e.ownerId === AI_ID && e.health > 0) {
          const d = hexDistance({ x: Math.round(hero.x), y: Math.round(hero.y) }, { x: Math.round(e.x), y: Math.round(e.y) });
          if (d <= 4.2) {
            e.health -= 38;
            e.slowUntil = Math.max(e.slowUntil || 0, now + 4500);
            this.spawnParticle(e.x, e.y, '#38bdf8', '-38 FROST', 'TEXT');
            hit++;
          }
        }
      }
      this.addCombatEffect('BLADE_SPIN', hero.x, hero.y, 0, '#38bdf8', 22);
      this.spawnParticle(hero.x, hero.y, def.color, `FROST NOVA (${hit})`, 'TEXT');
      this.log(`Hero cast ${def.name}: froze ${hit} raiders!`, def.color);
    } else if (scrollId === 'WORKER_SURGE') {
      this.stats.wood += 15;
      this.stats.iron += 15;
      let surged = 0;
      for (const w of this.units) {
        if (w.ownerId === PLAYER_ID && w.unitClass === UnitClass.WORKER && w.health > 0) {
          const d = hexDistance({ x: Math.round(hero.x), y: Math.round(hero.y) }, { x: Math.round(w.x), y: Math.round(w.y) });
          if (d <= 8) {
            if (w.action === UnitAction.HARVESTING && w.carryAmount < w.maxCarry) {
              w.carryAmount = w.maxCarry;
              if (w.carryType === ResourceType.NONE) w.carryType = ResourceType.WOOD;
              w.action = UnitAction.RETURNING;
            }
            w.bloodlustUntil = Math.max(w.bloodlustUntil || 0, now + 8000);
            surged++;
          }
        }
      }
      this.spawnParticle(hero.x, hero.y, def.color, `GUILD DECREE +15W/Fe`, 'TEXT');
      this.log(`Hero cast ${def.name}: +15W +15Fe & boosted ${surged} workers!`, def.color);
    }

    soundFX.playScrollCast();
    return true;
  }

  resolvePendingRelic(replaceSlotIdx: number | null): boolean {
    if (!this.stats.hero || !this.stats.hero.pendingRelicId) return false;
    const relicId = this.stats.hero.pendingRelicId;
    const def = RELIC_DEFINITIONS[relicId];
    this.stats.hero.pendingRelicId = null;

    if (replaceSlotIdx === null || replaceSlotIdx < 0 || replaceSlotIdx >= this.stats.hero.relics.length) {
      this.stats.gold += HERO_CONFIG.relicSalvageGold;
      const hero = this.getHeroUnit();
      if (hero) {
        this.spawnParticle(hero.x, hero.y, '#fbbf24', `+${HERO_CONFIG.relicSalvageGold}Au SALVAGE`, 'TEXT');
      }
      this.log(`Salvaged ${def.name} for +${HERO_CONFIG.relicSalvageGold} Gold.`, '#fbbf24');
      soundFX.playPickupChest();
      return true;
    }

    const oldId = this.stats.hero.relics[replaceSlotIdx];
    this.stats.hero.relics[replaceSlotIdx] = relicId;
    this.stats.hero.relicsEquipped++;
    this.applyUpgradesToAllEntities();
    this.log(`Equipped ${def.name} (replaced ${RELIC_DEFINITIONS[oldId].name}).`, def.color);
    soundFX.playRelicEquip();
    return true;
  }

  getHeroWorkerAuraBoost(wx: number, wy: number, now: number = performance.now()): number {
    const heroes = this.getHeroUnits();
    if (heroes.length === 0 || !this.stats.hero) return 1;
    const nearAny = heroes.some(
      (h) => hexDistance({ x: Math.round(h.x), y: Math.round(h.y) }, { x: Math.round(wx), y: Math.round(wy) }) <= HERO_CONFIG.auraRadius
    );
    if (!nearAny) return 1;
    let boost = 1.18;
    if (this.stats.hero.stance === 'GUARD') boost += 0.15;
    if (this.hasHeroBuff('PROSPERITY', now)) boost += 0.35;
    if (this.hasHeroRelic('HAUL_MAGNET')) boost += 0.15;
    return boost;
  }

  private isValidPickupHex(x: number, y: number): boolean {
    if (x < 4 || x >= GRID_SIZE - 4 || y < 10 || y >= GRID_SIZE - 10) return false;
    const t = this.tiles[y * GRID_SIZE + x];
    if (!t || t.terrain !== TerrainType.GRASS) return false;
    if (t.structureType !== StructureType.NONE || t.resourceType !== ResourceType.NONE) return false;
    if (t.isSuperMineral || t.pickup) return false;
    if (hexDistance({ x, y }, { x: 13, y: 30 }) <= 3.5) return false;
    if (hexDistance({ x, y }, this.stats.enemyCastlePos) <= 4.5) return false;
    return true;
  }

  private findPickupSpotNear(
    cx: number,
    cy: number,
    radius: number,
    placed: Coordinates[]
  ): Tile | null {
    const candidates: Tile[] = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (!this.isValidPickupHex(x, y)) continue;
        if (placed.some((p) => hexDistance(p, { x, y }) < 4)) continue;
        const tile = this.tiles[y * GRID_SIZE + x];
        if (tile) candidates.push(tile);
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort(
      (a, b) =>
        hexDistance({ x: cx, y: cy }, { x: a.x, y: a.y }) -
        hexDistance({ x: cx, y: cy }, { x: b.x, y: b.y })
    );
    const pickIdx = Math.floor(Math.random() * Math.min(4, candidates.length));
    return candidates[pickIdx];
  }

  spawnRatedChest(tx: number, ty: number, chest: MapPickup, guarded: boolean) {
    const tile = this.tiles[ty * GRID_SIZE + tx];
    if (!tile) return;
    const rating = Math.max(1, Math.min(5, chest.rating || chest.tier || 1));
    const tierCfg = CHEST_RATING_TIERS[rating] || CHEST_RATING_TIERS[1];
    chest.rating = rating;
    chest.tier = Math.min(3, Math.ceil(rating / 2));

    if (guarded && rating >= 2) {
      const guardianClass =
        tierCfg.guardianClass ||
        (rating >= 4
          ? UnitClass.DRAGON_BOSS
          : rating === 3
          ? UnitClass.ORC_RAIDER
          : UnitClass.ORC_BERSERKER);
      const guardian = this.spawnUnit(tx, ty, UnitType.MINION, AI_ID, guardianClass);
      guardian.x = tx;
      guardian.y = ty;
      guardian.lastPos = { x: tx, y: ty };
      guardian.isChestGuardian = true;
      guardian.monsterRating = rating;
      guardian.monsterTitle = tierCfg.title;
      guardian.guardChestPos = { x: tx, y: ty };
      guardian.homePos = { x: tx, y: ty };
      guardian.scaleMult = tierCfg.scaleMult;
      guardian.maxHealth = tierCfg.hp;
      guardian.health = tierCfg.hp;
      guardian.damage = tierCfg.dmg;
      guardian.armor = tierCfg.armor;
      guardian.speedMult = rating >= 4 ? 0.92 : 1.0;
      guardian.isAssaultUnit = false;
      chest.guardedByUnitId = guardian.id;

      const buddyRoster: UnitClass[] =
        rating >= 5
          ? [UnitClass.ORC_RAIDER, UnitClass.ORC_SHAMAN, UnitClass.ORC_BERSERKER, UnitClass.ORC_GRUNT]
          : rating === 4
          ? [UnitClass.ORC_SHAMAN, UnitClass.ORC_BERSERKER, UnitClass.ORC_GRUNT]
          : rating === 3
          ? [UnitClass.ORC_BERSERKER, UnitClass.ORC_GRUNT]
          : [UnitClass.ORC_GRUNT];

      const nbs = getHexNeighbors(tx, ty);
      buddyRoster.slice(0, tierCfg.buddyCount).forEach((bClass, idx) => {
        const nb = nbs[idx % nbs.length];
        const bt = nb ? this.tiles[nb.y * GRID_SIZE + nb.x] : undefined;
        const bx = bt && bt.terrain !== TerrainType.VOID && bt.terrain !== TerrainType.WATER ? bt.x : tx;
        const by = bt && bt.terrain !== TerrainType.VOID && bt.terrain !== TerrainType.WATER ? bt.y : ty;
        const buddy = this.spawnUnit(bx, by, UnitType.MINION, AI_ID, bClass);
        buddy.leaderId = guardian.id;
        buddy.guardChestPos = { x: tx, y: ty };
        buddy.homePos = { x: tx, y: ty };
        buddy.damage += Math.max(0, rating - 2) * 2;
        buddy.maxHealth += Math.max(0, rating - 2) * 25;
        buddy.health = buddy.maxHealth;
        buddy.isAssaultUnit = false;
      });
    }

    tile.pickup = chest;
  }

  spawnOverworldPickups() {
    const placed: Coordinates[] = [];
    let pid = 1;
    const makeId = () => `pk-${pid++}-${Math.random().toString(36).slice(2, 6)}`;

    const plan: {
      cx: number;
      cy: number;
      r: number;
      guarded?: boolean;
      pickup: () => MapPickup;
    }[] = [
      // Western Starter & Frontier Pockets (Tier 1)
      {
        cx: 10,
        cy: 24,
        r: 4,
        guarded: false,
        pickup: () => ({
          id: makeId(),
          kind: 'CHEST',
          tier: 1,
          rating: 1,
          label: '★1 Supply Cache',
          chestRes: { wood: 40, iron: 20, coal: 0, gold: 25 },
        }),
      },
      {
        cx: 18,
        cy: 34,
        r: 4,
        guarded: true,
        pickup: () => ({
          id: makeId(),
          kind: 'CHEST',
          tier: 1,
          rating: 2,
          label: '★2 Miner Vault',
          chestRes: { wood: 55, iron: 40, coal: 10, gold: 45 },
        }),
      },
      {
        cx: 11,
        cy: 19,
        r: 4,
        pickup: () => ({
          id: makeId(),
          kind: 'RELIC',
          tier: 1,
          label: RELIC_DEFINITIONS.HAUL_MAGNET.name,
          relicId: 'HAUL_MAGNET',
        }),
      },
      {
        cx: 12,
        cy: 39,
        r: 4,
        pickup: () => ({
          id: makeId(),
          kind: 'SHRINE',
          tier: 1,
          label: SHRINE_DEFINITIONS.PROSPERITY.label,
          shrineKind: 'PROSPERITY',
        }),
      },
      {
        cx: 19,
        cy: 26,
        r: 3,
        pickup: () => ({
          id: makeId(),
          kind: 'SHRINE',
          tier: 1,
          label: SHRINE_DEFINITIONS.SWIFTNESS.label,
          shrineKind: 'SWIFTNESS',
        }),
      },
      {
        cx: 16,
        cy: 38,
        r: 4,
        pickup: () => ({
          id: makeId(),
          kind: 'SCROLL',
          tier: 1,
          label: SCROLL_DEFINITIONS.FROST_NOVA.name,
          scrollId: 'FROST_NOVA',
        }),
      },
      {
        cx: 9,
        cy: 34,
        r: 4,
        pickup: () => ({
          id: makeId(),
          kind: 'SCROLL',
          tier: 1,
          label: SCROLL_DEFINITIONS.WORKER_SURGE.name,
          scrollId: 'WORKER_SURGE',
        }),
      },
      // Central River & Flanks (Tier 2-4 Guarded Chests & Shrines)
      {
        cx: 24,
        cy: 22,
        r: 3,
        pickup: () => ({
          id: makeId(),
          kind: 'RELIC',
          tier: 2,
          label: RELIC_DEFINITIONS.WATCHER_LENS.name,
          relicId: 'WATCHER_LENS',
        }),
      },
      {
        cx: 24,
        cy: 38,
        r: 3,
        guarded: true,
        pickup: () => ({
          id: makeId(),
          kind: 'CHEST',
          tier: 2,
          rating: 3,
          label: '★3 Riverbed Trove',
          chestRes: { wood: 75, iron: 55, coal: 30, gold: 70 },
        }),
      },
      {
        cx: 32,
        cy: 21,
        r: 4,
        pickup: () => ({
          id: makeId(),
          kind: 'SHRINE',
          tier: 2,
          label: SHRINE_DEFINITIONS.VALOR.label,
          shrineKind: 'VALOR',
        }),
      },
      {
        cx: 32,
        cy: 39,
        r: 4,
        pickup: () => ({
          id: makeId(),
          kind: 'SHRINE',
          tier: 2,
          label: SHRINE_DEFINITIONS.AEGIS.label,
          shrineKind: 'AEGIS',
        }),
      },
      {
        cx: 34,
        cy: 30,
        r: 4,
        pickup: () => ({
          id: makeId(),
          kind: 'RELIC',
          tier: 2,
          label: RELIC_DEFINITIONS.VETERAN_CODEX.name,
          relicId: 'VETERAN_CODEX',
        }),
      },
      {
        cx: 34,
        cy: 24,
        r: 3,
        guarded: true,
        pickup: () => ({
          id: makeId(),
          kind: 'CHEST',
          tier: 3,
          rating: 4,
          label: '★4 Ironbound Vault',
          chestRes: { wood: 110, iron: 80, coal: 50, gold: 105 },
        }),
      },
      // Eastern Frontier (Tier 3-5)
      {
        cx: 39,
        cy: 25,
        r: 4,
        pickup: () => ({
          id: makeId(),
          kind: 'RELIC',
          tier: 3,
          label: RELIC_DEFINITIONS.SIEGE_SIGIL.name,
          relicId: 'SIEGE_SIGIL',
        }),
      },
      {
        cx: 39,
        cy: 35,
        r: 4,
        guarded: true,
        pickup: () => ({
          id: makeId(),
          kind: 'CHEST',
          tier: 3,
          rating: 5,
          label: '★5 Warlord Sovereign Coffer',
          chestRes: { wood: 150, iron: 110, coal: 75, gold: 160 },
        }),
      },
      {
        cx: 36,
        cy: 29,
        r: 4,
        pickup: () => ({
          id: makeId(),
          kind: 'SCROLL',
          tier: 2,
          label: SCROLL_DEFINITIONS.RALLY_PULSE.name,
          scrollId: 'RALLY_PULSE',
        }),
      },
    ];

    for (const item of plan) {
      const tile = this.findPickupSpotNear(item.cx, item.cy, item.r, placed);
      if (tile) {
        const pk = item.pickup();
        if (pk.kind === 'CHEST') {
          this.spawnRatedChest(tile.x, tile.y, pk, Boolean(item.guarded));
        } else {
          tile.pickup = pk;
        }
        placed.push({ x: tile.x, y: tile.y });
      }
    }
  }

  spawnWavePickupRefresh(waveNumber: number) {
    if (waveNumber < 1) return;
    const existingPickups: Coordinates[] = this.tiles
      .filter((t) => Boolean(t.pickup))
      .map((t) => ({ x: t.x, y: t.y }));
    if (existingPickups.length >= 16) return;

    const anchors = [
      { cx: 22, cy: 26 },
      { cx: 23, cy: 36 },
      { cx: 14, cy: 20 },
      { cx: 14, cy: 40 },
      { cx: 31, cy: 27 },
      { cx: 31, cy: 33 },
    ];
    const anchor = anchors[waveNumber % anchors.length];
    const tile = this.findPickupSpotNear(anchor.cx, anchor.cy, 5, existingPickups);
    if (!tile) return;

    const roll = waveNumber % 3;
    const tier = Math.min(3, 1 + Math.floor(waveNumber / 2));
    if (roll === 0) {
      const shrines: ShrineKind[] = ['VALOR', 'AEGIS', 'SWIFTNESS', 'PROSPERITY'];
      const sk = shrines[waveNumber % shrines.length];
      tile.pickup = {
        id: `pk-w${waveNumber}-${sk}`,
        kind: 'SHRINE',
        tier,
        label: SHRINE_DEFINITIONS[sk].label,
        shrineKind: sk,
      };
    } else if (roll === 1) {
      const rating = Math.min(5, Math.max(2, 1 + Math.ceil(waveNumber / 2)));
      const tierCfg = CHEST_RATING_TIERS[rating] || CHEST_RATING_TIERS[2];
      this.spawnRatedChest(
        tile.x,
        tile.y,
        {
          id: `pk-w${waveNumber}-ch`,
          kind: 'CHEST',
          tier,
          rating,
          label: `★${rating} Wave ${waveNumber} Chest`,
          chestRes: { ...tierCfg.chestRes },
        },
        rating >= 3
      );
    } else {
      const scrolls: ScrollId[] = ['RALLY_PULSE', 'FROST_NOVA', 'WORKER_SURGE'];
      const sc = scrolls[waveNumber % scrolls.length];
      tile.pickup = {
        id: `pk-w${waveNumber}-sc`,
        kind: 'SCROLL',
        tier,
        label: SCROLL_DEFINITIONS[sc].name,
        scrollId: sc,
      };
    }

    if (tile.explored) {
      this.spawnParticle(tile.x, tile.y, '#fbbf24', 'NEW CACHE', 'TEXT');
    }
  }

  private checkHeroPickups(hero: Unit, now: number) {
    if (!this.stats.hero) return;
    const collectRadius = this.hasHeroRelic('HAUL_MAGNET') ? 2.25 : 1.15;
    const hx = Math.round(hero.x);
    const hy = Math.round(hero.y);
    const scanR = Math.ceil(collectRadius) + 1;

    for (let dy = -scanR; dy <= scanR; dy++) {
      for (let dx = -scanR; dx <= scanR; dx++) {
        const tx = hx + dx;
        const ty = hy + dy;
        if (tx < 0 || tx >= GRID_SIZE || ty < 0 || ty >= GRID_SIZE) continue;
        const tile = this.tiles[ty * GRID_SIZE + tx];
        if (!tile || !tile.pickup) continue;
        if (hexDistance({ x: hero.x, y: hero.y }, { x: tx, y: ty }) > collectRadius) continue;

        const pk = tile.pickup;
        if (pk.kind === 'CHEST' && pk.guardedByUnitId) {
          const guardianAlive = this.units.some(
            (u) => u.id === pk.guardedByUnitId && u.health > 0
          );
          if (guardianAlive) {
            if (Math.random() < 0.08) {
              this.spawnParticle(tx, ty, '#f87171', 'GUARDIAN LOCKED!', 'TEXT');
            }
            continue;
          }
          pk.guardedByUnitId = undefined;
        }

        tile.pickup = undefined;
        this.stats.hero.pickupsCollected++;
        this.awardHeroXp(15 + (pk.rating || 1) * 5);

        if (pk.kind === 'CHEST' && pk.chestRes) {
          const waveBonus = 1 + Math.min(0.6, this.stats.waveCount * 0.1);
          const w = Math.round(pk.chestRes.wood * waveBonus);
          const fe = Math.round(pk.chestRes.iron * waveBonus);
          const c = Math.round(pk.chestRes.coal * waveBonus);
          const au = Math.round(pk.chestRes.gold * waveBonus);
          this.stats.wood += w;
          this.stats.iron += fe;
          this.stats.coal += c;
          this.stats.gold += au;
          this.stats.hero.chestsLooted++;
          const rTag = pk.rating ? `★${pk.rating} ` : '';
          this.spawnParticle(tx, ty, '#fbbf24', `${rTag}+${au}Au +${w}W`, 'TEXT');
          this.log(`Looted ${pk.label}: +${w}W +${fe}Fe${c > 0 ? ` +${c}C` : ''} +${au}Au!`, '#fbbf24');
          soundFX.playPickupChest();

          // ★3 & ★5 grant bonus Tactical Scroll; ★4 & ★5 grant missing Relic or +80 Gold
          const rating = pk.rating || 1;
          if ((rating === 3 || rating >= 5) && this.stats.hero.scrolls.length < HERO_CONFIG.scrollCap) {
            const scrolls: ScrollId[] = ['RALLY_PULSE', 'FROST_NOVA', 'WORKER_SURGE'];
            const bonusScroll = scrolls[(rating + this.stats.hero.chestsLooted) % scrolls.length];
            this.stats.hero.scrolls.push(bonusScroll);
            this.log(`Chest bonus: +${SCROLL_DEFINITIONS[bonusScroll].name}!`, '#38bdf8');
          }
          if (rating >= 4) {
            const allRelics: RelicId[] = ['HAUL_MAGNET', 'VETERAN_CODEX', 'SIEGE_SIGIL', 'WATCHER_LENS'];
            const missing = allRelics.find((r) => !this.stats.hero!.relics.includes(r));
            if (missing && this.stats.hero.relics.length < HERO_CONFIG.relicCap) {
              this.stats.hero.relics.push(missing);
              this.stats.hero.relicsEquipped++;
              this.applyUpgradesToAllEntities();
              this.log(`Mythic Chest Relic: ${RELIC_DEFINITIONS[missing].name}!`, '#c084fc');
              soundFX.playRelicEquip();
            } else {
              this.stats.gold += 80;
              this.log('High-tier vault bonus: +80 Gold Bullion!', '#fbbf24');
            }
          }
        } else if (pk.kind === 'SHRINE' && pk.shrineKind) {
          const def = SHRINE_DEFINITIONS[pk.shrineKind];
          const expiresAt = now + def.durationMs;
          const existing = this.stats.hero.buffs.find((b) => b.id === pk.shrineKind);
          if (existing) {
            existing.expiresAt = expiresAt;
          } else {
            this.stats.hero.buffs.push({
              id: pk.shrineKind,
              label: def.label,
              color: def.color,
              expiresAt,
            });
          }
          const healAmt = pk.shrineKind === 'AEGIS' ? 80 : 25;
          hero.health = Math.min(hero.maxHealth, hero.health + healAmt);
          this.stats.hero.stamina = Math.min(this.stats.hero.maxStamina, this.stats.hero.stamina + 30);
          this.stats.hero.shrinesClaimed++;
          this.applyUpgradesToAllEntities();
          this.spawnParticle(tx, ty, def.color, def.label.toUpperCase(), 'TEXT');
          this.log(`Claimed ${def.label}: ${def.shortDesc}`, def.color);
          soundFX.playShrineBlessing();
        } else if (pk.kind === 'RELIC' && pk.relicId) {
          const def = RELIC_DEFINITIONS[pk.relicId];
          if (this.stats.hero.relics.includes(pk.relicId)) {
            this.stats.gold += 75;
            this.spawnParticle(tx, ty, '#fbbf24', '+75Au RELIC ARCHIVE', 'TEXT');
            this.log(`Duplicate ${def.name} archived for +75 Gold.`, '#fbbf24');
            soundFX.playPickupChest();
          } else if (this.stats.hero.relics.length < HERO_CONFIG.relicCap) {
            this.stats.hero.relics.push(pk.relicId);
            this.stats.hero.relicsEquipped++;
            this.applyUpgradesToAllEntities();
            this.spawnParticle(tx, ty, def.color, `EQUIPPED ${def.shortName.toUpperCase()}`, 'TEXT');
            this.log(`Equipped Relic: ${def.name} — ${def.shortDesc}`, def.color);
            soundFX.playRelicEquip();
          } else {
            this.stats.hero.pendingRelicId = pk.relicId;
            this.spawnParticle(tx, ty, def.color, `RELIC FOUND!`, 'TEXT');
            this.log(`Found ${def.name}! Slots full (3/3) — choose a slot to swap or salvage.`, def.color);
            soundFX.playRelicEquip();
          }
        } else if (pk.kind === 'SCROLL' && pk.scrollId) {
          const def = SCROLL_DEFINITIONS[pk.scrollId];
          if (this.stats.hero.scrolls.length < HERO_CONFIG.scrollCap) {
            this.stats.hero.scrolls.push(pk.scrollId);
            this.spawnParticle(tx, ty, def.color, `+${def.shortName.toUpperCase()} SCROLL`, 'TEXT');
            this.log(`Collected Tactical Scroll: ${def.name}.`, def.color);
            soundFX.playRelicEquip();
          } else {
            this.stats.gold += 35;
            this.stats.hero.stamina = Math.min(this.stats.hero.maxStamina, this.stats.hero.stamina + 20);
            this.spawnParticle(tx, ty, '#fbbf24', '+35Au +20 STM', 'TEXT');
            this.log(`Scroll pouch full — converted ${def.name} into +35 Gold.`, '#fbbf24');
            soundFX.playPickupChest();
          }
        }
      }
    }
  }

  private computeUpcomingWaveSummary(): string {
    const staged = this.units.filter(
      (u) =>
        u.ownerId === AI_ID &&
        u.unitClass !== UnitClass.ORC_PEON &&
        !u.isBoss &&
        !u.isAssaultUnit &&
        u.health > 0 &&
        u.x >= 35
    );
    let grunts = 0;
    let raiders = 0;
    let shamans = 0;
    let berserkers = 0;
    for (const u of staged) {
      if (u.unitClass === UnitClass.ORC_RAIDER) raiders++;
      else if (u.unitClass === UnitClass.ORC_SHAMAN) shamans++;
      else if (u.unitClass === UnitClass.ORC_BERSERKER) berserkers++;
      else grunts++;
    }
    if (grunts + raiders + shamans + berserkers === 0) {
      const w = this.stats.waveCount + 1;
      grunts = 2 + Math.min(3, w);
      raiders = w >= 2 ? 1 + Math.floor(w / 2) : 0;
      shamans = w >= 3 ? 1 : 0;
    }
    const parts: string[] = [];
    if (grunts > 0) parts.push(`${grunts} Grunt${grunts > 1 ? 's' : ''}`);
    if (raiders > 0) parts.push(`${raiders} Raider${raiders > 1 ? 's' : ''}`);
    if (shamans > 0) parts.push(`${shamans} Shaman${shamans > 1 ? 's' : ''}`);
    if (berserkers > 0) parts.push(`${berserkers} Berserker${berserkers > 1 ? 's' : ''}`);
    return parts.join(', ');
  }

  private checkHeroRaidScouting(hero: Unit) {
    if (!this.stats.hero) return;
    const nextWaveNum = this.stats.waveCount + 1;
    if (this.stats.hero.scoutedWaveNumber >= nextWaveNum) return;

    const flank = this.stats.nextWaveFlank || 'BRIDGE';
    const flankInfo = THREAT_FLANK_INFO[flank];
    const distFlank = hexDistance(
      { x: Math.round(hero.x), y: Math.round(hero.y) },
      { x: 27, y: flankInfo ? flankInfo.riverY : 30 }
    );
    const hasLens = this.hasHeroRelic('WATCHER_LENS');
    const lensAutoTrigger = hasLens && this.stats.nextWaveInSeconds <= 35;

    if (distFlank <= 6.2 || hero.x >= 32.5 || lensAutoTrigger) {
      this.stats.hero.scoutedWaveNumber = nextWaveNum;
      const summary = this.computeUpcomingWaveSummary();
      this.stats.hero.scoutedWaveSummary = summary;
      this.stats.hero.raidsScouted++;
      const goldGain = Math.round(HERO_CONFIG.scoutBonusGold * (hasLens ? 1.35 : 1));
      const woodGain = HERO_CONFIG.scoutBonusWood;
      this.stats.gold += goldGain;
      this.stats.wood += woodGain;
      this.awardHeroXp(20);
      this.spawnParticle(hero.x, hero.y, '#38bdf8', `WAVE SCOUTED! +${goldGain}Au`, 'TEXT');
      this.log(
        `Scouted Wave ${nextWaveNum} (${flankInfo?.short || flank}): ${summary}! (+${goldGain}Au +${woodGain}W)`,
        '#38bdf8'
      );
      soundFX.playScoutPing();
    }
  }

  private updateHeroStaminaAndAuras(dt: number, now: number) {
    if (!this.stats.hero) return;
    const prevBuffCount = this.stats.hero.buffs.length;
    this.stats.hero.buffs = this.stats.hero.buffs.filter((b) => b.expiresAt > now);
    if (this.stats.hero.buffs.length !== prevBuffCount) {
      this.applyUpgradesToAllEntities();
    }

    const heroes = this.getHeroUnits();
    if (heroes.length === 0) return;

    const anyMoving = heroes.some((h) => h.path.length > 0);
    if (!anyMoving) {
      const lead = this.getHeroUnit() || heroes[0];
      const keepPos = this.stats.castlePos;
      const nearKeep = keepPos && hexDistance({ x: Math.round(lead.x), y: Math.round(lead.y) }, keepPos) <= 4;
      let regenPerSec =
        this.stats.hero.stance === 'GUARD'
          ? HERO_CONFIG.guardRegenPerSec
          : nearKeep
          ? HERO_CONFIG.homeRegenPerSec
          : HERO_CONFIG.idleRegenPerSec;
      if (this.hasHeroBuff('SWIFTNESS', now)) regenPerSec *= 1.5;
      this.stats.hero.stamina = Math.min(
        this.stats.hero.maxStamina,
        this.stats.hero.stamina + (regenPerSec * dt) / 1000
      );
    }

    for (const hero of heroes) {
      if (this.stats.hero.stance === 'GUARD' && hero.path.length === 0 && hero.health < hero.maxHealth) {
        hero.health = Math.min(hero.maxHealth, hero.health + (4 * dt) / 1000);
      }
      this.checkHeroPickups(hero, now);
      this.checkHeroRaidScouting(hero);
    }
  }

  getFormationRole(unitClass: UnitClass): FormationRole {
    if (unitClass === UnitClass.ARCHER || unitClass === UnitClass.MEDIC) {
      return 'RANGED';
    }
    if (unitClass === UnitClass.CATAPULT) {
      return 'SIEGE';
    }
    return 'VANGUARD';
  }

  isWalkableFormationHex(x: number, y: number, usedKeys: Set<string>): boolean {
    if (x < 0 || x >= GRID_SIZE || y < 0 || y >= GRID_SIZE) return false;
    if (usedKeys.has(`${x},${y}`)) return false;
    const tile = this.tiles[y * GRID_SIZE + x];
    if (!tile) return false;
    if (tile.terrain === TerrainType.VOID || tile.terrain === TerrainType.WATER) return false;
    if (tile.ownerId === AI_ID && tile.structureType !== StructureType.NONE) return false;
    return true;
  }

  findNearestValidFormationHex(
    idealX: number,
    idealY: number,
    usedKeys: Set<string>
  ): Coordinates {
    const startX = Math.max(0, Math.min(GRID_SIZE - 1, idealX));
    const startY = Math.max(0, Math.min(GRID_SIZE - 1, idealY));
    if (this.isWalkableFormationHex(startX, startY, usedKeys)) {
      return { x: startX, y: startY };
    }

    const visited = new Set<string>([`${startX},${startY}`]);
    const queue: Coordinates[] = [{ x: startX, y: startY }];
    let steps = 0;

    while (queue.length > 0 && steps < 64) {
      const curr = queue.shift()!;
      steps++;
      for (const n of getHexNeighbors(curr.x, curr.y)) {
        const key = `${n.x},${n.y}`;
        if (visited.has(key) || n.x < 0 || n.x >= GRID_SIZE || n.y < 0 || n.y >= GRID_SIZE) {
          continue;
        }
        visited.add(key);
        if (this.isWalkableFormationHex(n.x, n.y, usedKeys)) {
          return n;
        }
        queue.push(n);
      }
    }
    return { x: startX, y: startY };
  }

  getDefaultTraitForUnit(unitClass: UnitClass, type: UnitType): UnitLineageTrait {
    if (unitClass === UnitClass.ARCHER || unitClass === UnitClass.ORC_SHAMAN) {
      return 'DEADEYE';
    }
    if (unitClass === UnitClass.CATAPULT || unitClass === UnitClass.ORC_RAIDER || unitClass === UnitClass.ORC_LEADER) {
      return 'SIEGE_BREAKER';
    }
    if (type === UnitType.HERO || unitClass === UnitClass.SHIELD) {
      return 'IRON_WALL';
    }
    return 'BLADE_MASTER';
  }

  getLegionLeader(groupId: number): Unit | undefined {
    const groupHero = this.units.find(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.type === UnitType.HERO &&
        u.health > 0 &&
        (u.legionGroupId ?? 1) === groupId
    );
    if (groupHero) return groupHero;
    if (groupId === 1) {
      const hero = this.getHeroUnit();
      if (hero) return hero;
    }
    const members = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.health > 0 &&
        u.unitClass !== UnitClass.WORKER &&
        u.inLegion &&
        (u.legionGroupId ?? 1) === groupId
    );
    if (members.length === 0) return undefined;
    return members.sort(
      (a, b) =>
        (b.lineageTier || 1) * 100 +
        b.kills * 10 -
        ((a.lineageTier || 1) * 100 + a.kills * 10)
    )[0];
  }

  getUnitLegionFormationBonus(unit: Unit) {
    if (unit.ownerId !== PLAYER_ID || !unit.inLegion || !this.stats.legionFormed) {
      return { atkMult: 1, armorBonus: 0, speedMult: 1, dmgTakenMult: 1 };
    }
    const gid = Math.max(1, Math.min(3, unit.legionGroupId || 1));
    const fid: LegionFormationId = this.stats.legionFormations?.[gid] || 'WEDGE';
    const meta = LEGION_FORMATION_META[fid];
    if (!meta) return { atkMult: 1, armorBonus: 0, speedMult: 1, dmgTakenMult: 1 };
    return {
      atkMult: meta.atkMult,
      armorBonus: meta.armorBonus,
      speedMult: meta.speedMult,
      dmgTakenMult: meta.defMult,
    };
  }

  setLegionFormation(groupId: number, formationId: LegionFormationId): boolean {
    const gid = Math.max(1, Math.min(3, groupId));
    if (!LEGION_FORMATION_META[formationId]) return false;
    this.stats.legionFormations = {
      ...(this.stats.legionFormations || { 1: 'WEDGE', 2: 'PHALANX', 3: 'SKIRMISH' }),
      [gid]: formationId,
    };
    this.stats.legionFormed = true;
    const leader = this.getLegionLeader(gid);
    const anchor = leader
      ? { x: Math.round(leader.x), y: Math.round(leader.y) }
      : this.stats.castlePos || { x: 13, y: 30 };
    const members = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.id !== leader?.id &&
        u.unitClass !== UnitClass.WORKER &&
        u.inLegion &&
        (u.legionGroupId ?? 1) === gid
    );
    const slots = this.computeFormationSlotsForUnits(
      members,
      anchor.x,
      anchor.y,
      this.stats.legionFacingDir,
      formationId
    );
    slots.forEach((slot, uid) => {
      this.moveUnit(uid, slot.x, slot.y);
    });
    const meta = LEGION_FORMATION_META[formationId];
    this.spawnParticle(anchor.x, anchor.y, meta.color, `${meta.label.toUpperCase()} FORMATION`, 'TEXT');
    this.log(`Legion ${gid} shifted to ${meta.label} (${meta.bonusText}).`, meta.color);
    soundFX.playCommand();
    this.recomputeCounts();
    return true;
  }

  reinforceLegion(groupId: number): number {
    const gid = Math.max(1, Math.min(3, groupId));
    const idleSolo = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.type === UnitType.MINION &&
        u.unitClass !== UnitClass.WORKER &&
        u.health > 0 &&
        (!u.inLegion || (u.legionGroupId ?? 0) === 0)
    );
    if (idleSolo.length === 0) return 0;
    this.stats.legionFormed = true;
    idleSolo.forEach((u) => {
      u.inLegion = true;
      u.legionGroupId = gid;
    });
    const leader = this.getLegionLeader(gid);
    const anchor = leader
      ? { x: Math.round(leader.x), y: Math.round(leader.y) }
      : this.stats.castlePos || { x: 13, y: 30 };
    const members = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.id !== leader?.id &&
        u.unitClass !== UnitClass.WORKER &&
        u.inLegion &&
        (u.legionGroupId ?? 1) === gid
    );
    const fid = this.stats.legionFormations?.[gid] || 'WEDGE';
    const slots = this.computeFormationSlotsForUnits(
      members,
      anchor.x,
      anchor.y,
      this.stats.legionFacingDir,
      fid
    );
    idleSolo.forEach((u) => {
      const slot = slots.get(u.id);
      if (slot) this.moveUnit(u.id, slot.x, slot.y);
    });
    this.spawnParticle(anchor.x, anchor.y, '#38bdf8', `+${idleSolo.length} REINFORCED`, 'TEXT');
    this.log(`Reinforced Legion ${gid} with ${idleSolo.length} solo combat unit${idleSolo.length > 1 ? 's' : ''}.`, '#38bdf8');
    soundFX.playCommand();
    this.recomputeCounts();
    return idleSolo.length;
  }

  computeFormationSlotsForUnits(
    legionMembers: Unit[],
    anchorX: number,
    anchorY: number,
    facingDir: number,
    formationId: LegionFormationId = 'WEDGE'
  ): Map<string, Coordinates> {
    const slots = new Map<string, Coordinates>();
    if (legionMembers.length === 0) return slots;

    const template = FORMATION_TEMPLATES[formationId] || FORMATION_TEMPLATES.WEDGE;
    const usedKeys = new Set<string>([`${Math.round(anchorX)},${Math.round(anchorY)}`]);
    const heroAxial = toAxial(Math.round(anchorX), Math.round(anchorY));

    let vIdx = 0;
    let rIdx = 0;
    let sIdx = 0;

    for (const u of legionMembers) {
      const role = this.getFormationRole(u.unitClass);
      let relOffset: { q: number; r: number };

      if (role === 'VANGUARD') {
        if (vIdx < template.vanguardOffsets.length) {
          relOffset = template.vanguardOffsets[vIdx];
        } else {
          const extra = vIdx - template.vanguardOffsets.length;
          relOffset = { q: 2 + Math.floor(extra / 3), r: (extra % 3) - 1 };
        }
        vIdx++;
      } else if (role === 'RANGED') {
        if (rIdx < template.rangedOffsets.length) {
          relOffset = template.rangedOffsets[rIdx];
        } else {
          const extra = rIdx - template.rangedOffsets.length;
          relOffset = { q: -2 - Math.floor(extra / 3), r: (extra % 3) - 1 };
        }
        rIdx++;
      } else {
        if (sIdx < template.siegeOffsets.length) {
          relOffset = template.siegeOffsets[sIdx];
        } else {
          const extra = sIdx - template.siegeOffsets.length;
          relOffset = { q: -3 - Math.floor(extra / 2), r: extra % 2 };
        }
        sIdx++;
      }

      const rotated = rotateAxial(relOffset.q, relOffset.r, facingDir);
      const targetOffset = axialToOffset(heroAxial.q + rotated.q, heroAxial.r + rotated.r);
      const validHex = this.findNearestValidFormationHex(
        targetOffset.x,
        targetOffset.y,
        usedKeys
      );

      usedKeys.add(`${validHex.x},${validHex.y}`);
      u.formationSlot = validHex;
      slots.set(u.id, validHex);
    }

    return slots;
  }

  computeFormationSlots(
    anchorX: number,
    anchorY: number,
    facingDir: number
  ): Map<string, Coordinates> {
    const legionMembers = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.type === UnitType.MINION &&
        u.unitClass !== UnitClass.WORKER &&
        u.inLegion &&
        (u.legionGroupId ?? 1) === 1
    );
    const fid = this.stats.legionFormations?.[1] || 'WEDGE';
    return this.computeFormationSlotsForUnits(legionMembers, anchorX, anchorY, facingDir, fid);
  }

  rallyLegion() {
    this.stats.legionFormed = true;
    const hero = this.getHeroUnit();
    for (const u of this.units) {
      if (u.ownerId === PLAYER_ID && u.unitClass !== UnitClass.WORKER) {
        if (u.type === UnitType.HERO || !u.legionGroupId) {
          u.inLegion = true;
          u.legionGroupId = 1;
        }
      }
    }
    const anchor = hero
      ? { x: Math.round(hero.x), y: Math.round(hero.y) }
      : this.stats.castlePos || { x: 13, y: 30 };
    const slots = this.computeFormationSlots(anchor.x, anchor.y, this.stats.legionFacingDir);
    slots.forEach((slot, uid) => {
      this.moveUnit(uid, slot.x, slot.y);
    });
    this.recomputeCounts();
    this.spawnParticle(anchor.x, anchor.y, '#93c5fd', 'LEGION RALLIED', 'TEXT');
    this.log('Hero Legion rallied into hex formation!', '#93c5fd');
    soundFX.playCommand();
  }

  disbandLegion() {
    this.stats.legionFormed = false;
    for (const u of this.units) {
      if (u.ownerId === PLAYER_ID && u.type === UnitType.MINION && u.unitClass !== UnitClass.WORKER) {
        u.inLegion = false;
        u.legionGroupId = 0;
        u.formationSlot = undefined;
      }
    }
    this.recomputeCounts();
    this.log('Legion disbanded — units ready for solo micro.', '#fbbf24');
    soundFX.playCommand();
  }

  toggleLegionFormed() {
    if (this.stats.legionFormed) {
      this.disbandLegion();
    } else {
      this.rallyLegion();
    }
  }

  toggleLegionAutoJoin() {
    this.stats.legionAutoJoin = !this.stats.legionAutoJoin;
    this.log(
      `Legion auto-join: ${this.stats.legionAutoJoin ? 'ON' : 'OFF'}.`,
      '#93c5fd'
    );
  }

  setUnitLegionMembership(unitId: string, join: boolean) {
    const targetGroup = join ? Math.max(1, this.stats.activeLegionId || 1) : 0;
    this.assignUnitToLegion(unitId, targetGroup);
  }

  assignUnitToLegion(unitId: string, groupId: number) {
    const unit = this.units.find(
      (u) => u.id === unitId && u.ownerId === PLAYER_ID && u.unitClass !== UnitClass.WORKER
    );
    if (!unit) return;
    if (unit.type === UnitType.HERO) {
      unit.inLegion = true;
      unit.legionGroupId = 1;
      return;
    }

    const clampedGroup = Math.max(0, Math.min(3, groupId));
    unit.legionGroupId = clampedGroup;
    unit.inLegion = clampedGroup > 0;

    if (clampedGroup > 0) {
      this.stats.legionFormed = true;
      this.stats.activeLegionId = clampedGroup;
      const leader = this.getLegionLeader(clampedGroup);
      const anchor = leader
        ? { x: Math.round(leader.x), y: Math.round(leader.y) }
        : this.stats.castlePos || { x: 13, y: 30 };
      const members = this.units.filter(
        (u) =>
          u.ownerId === PLAYER_ID &&
          u.id !== leader?.id &&
          u.unitClass !== UnitClass.WORKER &&
          u.inLegion &&
          (u.legionGroupId ?? 1) === clampedGroup
      );
      const fid = this.stats.legionFormations?.[clampedGroup] || 'WEDGE';
      const slots = this.computeFormationSlotsForUnits(
        members,
        anchor.x,
        anchor.y,
        this.stats.legionFacingDir,
        fid
      );
      const mySlot = slots.get(unit.id);
      if (mySlot) {
        this.moveUnit(unit.id, mySlot.x, mySlot.y);
      }
      this.log(
        `${ENTITY_DEFINITIONS.units[unit.unitClass]?.shortName || 'Unit'} #${unit.unitNumber} assigned to Legion ${clampedGroup}.`,
        '#93c5fd'
      );
    } else {
      unit.formationSlot = undefined;
      this.log(
        `${ENTITY_DEFINITIONS.units[unit.unitClass]?.shortName || 'Unit'} #${unit.unitNumber} detached (Solo).`,
        '#fbbf24'
      );
    }
    this.recomputeCounts();
    soundFX.playCommand();
  }

  formNewLegionFromSolo(): number {
    const soloUnits = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.type === UnitType.MINION &&
        u.unitClass !== UnitClass.WORKER &&
        (!u.inLegion || (u.legionGroupId ?? 0) === 0)
    );
    const hasG2 = this.units.some((u) => u.ownerId === PLAYER_ID && (u.legionGroupId ?? 0) === 2);
    const hasG3 = this.units.some((u) => u.ownerId === PLAYER_ID && (u.legionGroupId ?? 0) === 3);
    const targetGroup = !hasG2 ? 2 : !hasG3 ? 3 : 2;

    if (soloUnits.length === 0) {
      this.stats.activeLegionId = targetGroup;
      this.recomputeCounts();
      this.log(`Legion ${targetGroup} selected — assign units via Unit Inspector.`, '#93c5fd');
      return targetGroup;
    }

    soloUnits.forEach((u) => {
      u.inLegion = true;
      u.legionGroupId = targetGroup;
    });
    this.stats.legionFormed = true;
    this.stats.activeLegionId = targetGroup;
    const leader = this.getLegionLeader(targetGroup);
    if (leader) {
      const members = soloUnits.filter((u) => u.id !== leader.id);
      const fid = this.stats.legionFormations?.[targetGroup] || 'WEDGE';
      const slots = this.computeFormationSlotsForUnits(
        members,
        Math.round(leader.x),
        Math.round(leader.y),
        this.stats.legionFacingDir,
        fid
      );
      slots.forEach((slot, uid) => this.moveUnit(uid, slot.x, slot.y));
      this.spawnParticle(leader.x, leader.y, '#38bdf8', `LEGION ${targetGroup} FORMED`, 'TEXT');
    }
    this.recomputeCounts();
    this.log(`Formed Legion ${targetGroup} with ${soloUnits.length} war units!`, '#38bdf8');
    soundFX.playCommand();
    return targetGroup;
  }

  selectActiveLegion(groupId: number) {
    this.stats.activeLegionId = Math.max(1, Math.min(3, groupId));
  }

  moveLegionGroup(groupId: number, tx: number, ty: number, targetUnitId?: string, attackMove: boolean = false) {
    if (groupId <= 1) {
      this.moveLegion(tx, ty, targetUnitId, attackMove);
      return;
    }
    const members = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.unitClass !== UnitClass.WORKER &&
        u.inLegion &&
        (u.legionGroupId ?? 1) === groupId
    );
    if (members.length === 0) return;
    const leader = this.getLegionLeader(groupId) || members[0];
    const dx = tx - leader.x;
    const dy = ty - leader.y;
    const facingDir =
      Math.hypot(dx, dy) > 0.4 ? getHexDirectionIndex(dx, dy) : this.stats.legionFacingDir;
    this.moveUnit(leader.id, tx, ty, targetUnitId, { x: tx, y: ty }, attackMove);

    const followers = members.filter((m) => m.id !== leader.id);
    const fid = this.stats.legionFormations?.[groupId] || 'WEDGE';
    const slots = this.computeFormationSlotsForUnits(followers, tx, ty, facingDir, fid);
    slots.forEach((slot, uid) => {
      this.moveUnit(uid, slot.x, slot.y, targetUnitId, slot, attackMove);
    });
    const label = targetUnitId
      ? `L${groupId} ATTACK`
      : attackMove
      ? `L${groupId} ATK-MOVE`
      : `L${groupId} MARCH`;
    this.spawnParticle(tx, ty, attackMove ? '#f87171' : '#38bdf8', label, 'TEXT');
  }

  moveLegion(tx: number, ty: number, targetUnitId?: string, attackMove: boolean = false) {
    const hero = this.getHeroUnit();
    this.stats.legionFormed = true;
    if (hero) {
      const dx = tx - hero.x;
      const dy = ty - hero.y;
      if (Math.hypot(dx, dy) > 0.4) {
        this.stats.legionFacingDir = getHexDirectionIndex(dx, dy);
      }
      this.moveUnit(hero.id, tx, ty, targetUnitId, { x: tx, y: ty }, attackMove);
    }

    const slots = this.computeFormationSlots(tx, ty, this.stats.legionFacingDir);
    slots.forEach((slot, uid) => {
      this.moveUnit(uid, slot.x, slot.y, targetUnitId, slot, attackMove);
    });
    const label = targetUnitId
      ? 'LEGION ATTACK'
      : attackMove
      ? 'LEGION ATK-MOVE'
      : 'LEGION MARCH';
    this.spawnParticle(tx, ty, attackMove ? '#f87171' : '#93c5fd', label, 'TEXT');
  }

  rallyAllMilitary(tx: number, ty: number) {
    this.stats.defendBaseActive = false;
    const targetEnemy = this.units.find(
      (u) => u.ownerId !== PLAYER_ID && u.health > 0 && Math.hypot(u.x - tx, u.y - ty) < 1.2
    );
    const hero = this.getHeroUnit();
    if (hero) {
      if (this.stats.legionFormed) {
        this.moveLegion(tx, ty, targetEnemy?.id, true);
      } else {
        this.moveUnit(hero.id, tx, ty, targetEnemy?.id, { x: tx, y: ty }, true);
      }
    }
    for (const u of this.units) {
      if (
        u.ownerId === PLAYER_ID &&
        u.unitClass !== UnitClass.WORKER &&
        u.type !== UnitType.HERO &&
        (!u.inLegion || !this.stats.legionFormed || !hero)
      ) {
        this.moveUnit(u.id, tx, ty, targetEnemy?.id, { x: tx, y: ty }, true);
      }
    }
    this.spawnParticle(tx, ty, '#f87171', 'RALLY ALL', 'TEXT');
    this.log(`All military units attack-moving to (${tx}, ${ty})!`, '#f87171');
    soundFX.playCommand();
  }

  launchCounterAttackEast(): boolean {
    const military = this.getMilitaryUnits();
    if (military.length === 0) {
      this.log('Train combat units before marching east!', '#fbbf24');
      return false;
    }

    this.stats.defendBaseActive = false;
    this.stats.counterAttackActive = true;
    this.stats.tacticalStance = TacticalStance.AGGRESSIVE;
    if (!this.stats.legionFormed) {
      this.rallyLegion();
    }

    const activeBarracks = this.tiles.filter(
      (t) =>
        t.ownerId === AI_ID &&
        t.structureType === StructureType.ENEMY_BARRACKS &&
        (t.structureHealth ?? 1) > 0
    );
    const target =
      activeBarracks.length > 0
        ? { x: activeBarracks[0].x, y: activeBarracks[0].y }
        : this.stats.enemyCastlePos;

    this.rallyAllMilitary(target.x, target.y);
    this.spawnParticle(target.x, target.y, '#ef4444', 'MARCH EAST!', 'TEXT');
    this.log(
      activeBarracks.length > 0
        ? 'Counter-Attack! Marching east to raze the Orc Barracks!'
        : 'Final Push! Marching east to destroy the Orc Keep!',
      '#f87171'
    );
    return true;
  }

  reinforceAndRepairSettlement(): { repaired: number; reinforced: number } {
    let repaired = 0;
    let reinforced = 0;

    // 1. Repair damaged Keep, friendly structures, and damaged perimeter segments (4W each)
    if (this.stats.baseHealth < this.stats.maxBaseHealth && this.stats.wood >= 5) {
      this.stats.wood -= 5;
      this.stats.baseHealth = Math.min(this.stats.maxBaseHealth, this.stats.baseHealth + 90);
      repaired++;
    }

    for (const t of this.tiles) {
      if (t.ownerId !== PLAYER_ID) continue;
      if (
        t.structureType !== StructureType.NONE &&
        t.structureHealth !== undefined &&
        t.structureMaxHealth &&
        t.structureHealth < t.structureMaxHealth &&
        this.stats.wood >= 3
      ) {
        this.stats.wood -= 3;
        t.structureHealth = t.structureMaxHealth;
        repaired++;
      }
      if (
        (t.outerEdgeMask || 0) > 0 &&
        t.perimeterMaxHealth &&
        (t.perimeterHealth === undefined || t.perimeterHealth < t.perimeterMaxHealth) &&
        this.stats.wood >= 2
      ) {
        this.stats.wood -= 2;
        t.perimeterDefenseLevel = Math.max(1, t.perimeterDefenseLevel || 1);
        t.perimeterHealth = t.perimeterMaxHealth;
        repaired++;
      }
    }

    // 2. Reinforce outer perimeter tiles prioritizing eastern front (higher x first)
    const candidates = this.tiles
      .filter(
        (t) =>
          t.ownerId === PLAYER_ID &&
          this.isPlayerSettlementTile(t) &&
          (t.outerEdgeMask || 0) > 0 &&
          t.structureType !== StructureType.STONE_WALL &&
          (t.perimeterDefenseLevel || 1) < 3
      )
      .sort((a, b) => b.x - a.x || (a.perimeterDefenseLevel || 1) - (b.perimeterDefenseLevel || 1));

    for (const tile of candidates) {
      if (reinforced >= 4) break;
      const nextLevel = (tile.perimeterDefenseLevel || 1) + 1;
      const tierDef = PERIMETER_TIERS.find((p) => p.level === nextLevel);
      if (!tierDef) continue;
      if (this.stats.wood < tierDef.wood || this.stats.iron < tierDef.iron) continue;

      this.stats.wood -= tierDef.wood;
      this.stats.iron -= tierDef.iron;
      const insertBonus =
        (tile.towerInsertLevel || 0) > 0
          ? TOWER_INSERT_TIERS.slice(0, tile.towerInsertLevel).reduce((s, ti) => s + ti.bonusHp, 0)
          : 0;
      tile.perimeterDefenseLevel = nextLevel;
      tile.perimeterMaxHealth = tierDef.maxHealth + insertBonus;
      tile.perimeterHealth = tile.perimeterMaxHealth;
      reinforced++;
    }

    if (repaired > 0 || reinforced > 0) {
      this.rebuildSettlementNetwork();
      this.recomputeCounts();
      if (this.stats.castlePos) {
        this.spawnParticle(
          this.stats.castlePos.x,
          this.stats.castlePos.y,
          '#38bdf8',
          `WALLS +${reinforced} / REP ${repaired}`,
          'TEXT'
        );
      }
      this.log(
        `Settlement fortified: ${reinforced} perimeter${reinforced === 1 ? '' : 's'} upgraded, ${repaired} repaired.`,
        '#4ade80'
      );
      soundFX.playUpgrade();
    } else {
      this.log('Need Wood/Iron to repair or reinforce perimeter walls.', '#fbbf24');
    }

    return { repaired, reinforced };
  }

  toggleDefendBase(): boolean {
    this.stats.defendBaseActive = !this.stats.defendBaseActive;
    if (this.stats.defendBaseActive) {
      this.stats.counterAttackActive = false;
      this.stats.tacticalStance = TacticalStance.DEFENSIVE;
      const keep = this.stats.castlePos || { x: 13, y: 30 };
      const rx = Math.min(GRID_SIZE - 2, keep.x + 2);
      const ry = keep.y;
      const hero = this.getHeroUnit();
      if (hero && this.stats.legionFormed) {
        this.moveLegion(rx, ry, undefined, false);
      } else if (hero) {
        this.moveUnit(hero.id, rx, ry, undefined, undefined, false);
      }
      let idx = 0;
      for (const u of this.units) {
        if (
          u.ownerId === PLAYER_ID &&
          u.unitClass !== UnitClass.WORKER &&
          u.type !== UnitType.HERO &&
          (!u.inLegion || !this.stats.legionFormed || !hero)
        ) {
          const ox = Math.max(1, Math.min(GRID_SIZE - 2, keep.x + ((idx % 3) - 1) * 2));
          const oy = Math.max(1, Math.min(GRID_SIZE - 2, keep.y + (idx % 2 === 0 ? -2 : 2)));
          this.moveUnit(u.id, ox, oy, undefined, undefined, false);
          idx++;
        }
      }
      this.spawnParticle(keep.x, keep.y, '#60a5fa', 'DEFEND KEEP', 'TEXT');
      this.log('Defend Base ON — military forces recalling to Keep.', '#60a5fa');
    } else {
      this.log('Defend Base OFF — troops free to hold or advance.', '#93c5fd');
    }
    soundFX.playCommand();
    return this.stats.defendBaseActive;
  }

  triggerWarCry(): boolean {
    const hero = this.getHeroUnit();
    if (!hero) return false;
    const now = performance.now();
    const cooldownMs = 18000;
    if (this.warCryLastUse > 0 && now - this.warCryLastUse < cooldownMs) {
      const rem = Math.ceil((cooldownMs - (now - this.warCryLastUse)) / 1000);
      this.log(`War Cry ready in ${rem}s.`, '#fbbf24');
      return false;
    }

    this.warCryLastUse = now;
    this.stats.warCryCooldownMs = cooldownMs;

    let affected = 0;
    for (const u of this.units) {
      if (
        u.ownerId === PLAYER_ID &&
        u.unitClass !== UnitClass.WORKER &&
        u.health > 0 &&
        hexDistance({ x: Math.round(hero.x), y: Math.round(hero.y) }, { x: Math.round(u.x), y: Math.round(u.y) }) <= 4.5
      ) {
        u.bloodlustUntil = now + 6500;
        u.health = Math.min(u.maxHealth, u.health + 20);
        affected++;
      }
    }

    this.spawnParticle(hero.x, hero.y, '#fbbf24', 'WAR CRY! +30% DMG', 'TEXT');
    this.log(`Hero War Cry rallied ${affected} units (+30% Damage & +25% Speed)!`, '#fbbf24');
    soundFX.playUpgrade();
    return true;
  }

  triggerLegionFocusVolley(): boolean {
    const rank = this.stats.upgrades.LEGION_DRILL || 0;
    if (rank <= 0) {
      this.log('Research Legion Drill & Vanguard first.', '#fbbf24');
      return false;
    }
    const hero = this.getHeroUnit();
    if (!hero) return false;
    const now = performance.now();
    const cooldownMs = rank >= 2 ? 12000 : 16000;
    if (this.legionAbilityLastUse > 0 && now - this.legionAbilityLastUse < cooldownMs) {
      const rem = Math.ceil((cooldownMs - (now - this.legionAbilityLastUse)) / 1000);
      this.log(`Focus Volley ready in ${rem}s.`, '#fbbf24');
      return false;
    }

    this.legionAbilityLastUse = now;
    this.stats.legionAbilityCooldownMs = cooldownMs;

    const enemies = this.units
      .filter((u) => u.ownerId === AI_ID && u.health > 0)
      .sort(
        (a, b) =>
          hexDistance({ x: Math.round(hero.x), y: Math.round(hero.y) }, { x: Math.round(a.x), y: Math.round(a.y) }) -
          hexDistance({ x: Math.round(hero.x), y: Math.round(hero.y) }, { x: Math.round(b.x), y: Math.round(b.y) })
      );

    let fired = 0;
    // Hero + nearby Legion units get Vanguard Charge buff & fire Focus Volley
    const auraUnits = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.unitClass !== UnitClass.WORKER &&
        u.inLegion &&
        hexDistance({ x: Math.round(hero.x), y: Math.round(hero.y) }, { x: Math.round(u.x), y: Math.round(u.y) }) <= 5
    );

    auraUnits.forEach((u) => {
      u.lastPounceTime = now + 4500;
      u.health = Math.min(u.maxHealth, u.health + 15);
      if (
        (u.unitClass === UnitClass.ARCHER || u.type === UnitType.HERO) &&
        enemies.length > 0
      ) {
        const target = enemies[fired % Math.min(3, enemies.length)];
        const d = hexDistance(
          { x: Math.round(u.x), y: Math.round(u.y) },
          { x: Math.round(target.x), y: Math.round(target.y) }
        );
        if (d <= 6.5) {
          this.spawnProjectile(
            u.x,
            u.y,
            target.x,
            target.y,
            'ARROW',
            PLAYER_ID,
            Math.round(u.damage * 1.35)
          );
          fired++;
        }
      }
    });

    this.spawnParticle(hero.x, hero.y, '#fbbf24', 'LEGION VOLLEY!', 'TEXT');
    this.log(`Legion Charge & Focus Volley unleashed (${fired} volleys)!`, '#fbbf24');
    soundFX.playUpgrade();
    return true;
  }

  computeUnitStats(
    unitClass: UnitClass,
    type: UnitType,
    ownerId: number,
    heroArchetype?: HeroArchetypeId
  ) {
    const def = ENTITY_DEFINITIONS.units[unitClass];
    let maxHealth = def ? def.health : 120;
    let damage = def ? def.damage : 14;
    let armor = def ? def.armor : 0;
    let range = def ? def.range : 1.4;
    let supplyCost = def ? def.supplyCost : 1;
    let sightBonus = 0;

    if (type === UnitType.HERO) {
      const arch = HERO_CATALOG[heroArchetype || 'VANGUARD'] || HERO_CATALOG.VANGUARD;
      maxHealth = arch.baseHp + 120;
      damage = arch.baseDmg;
      armor = arch.baseArmor;
      range = arch.range;
      supplyCost = 0;
      sightBonus = Math.max(0, arch.sight - 6);
    } else if (type === UnitType.RIVAL_HERO) {
      const defLeader = ENTITY_DEFINITIONS.units[UnitClass.ORC_LEADER];
      maxHealth = defLeader ? defLeader.health : 620;
      damage = defLeader ? defLeader.damage : 30;
      armor = defLeader ? defLeader.armor : 3;
      range = defLeader ? defLeader.range : 1.6;
      supplyCost = 0;
    }

    if (ownerId === PLAYER_ID && unitClass !== UnitClass.WORKER) {
      const armoryRank = this.stats.upgrades.MILITARY_ARMORY || 0;
      const keenRank = this.stats.upgrades.KEEN_ARROWS || 0;
      const warForgeRank = this.stats.upgrades.WAR_FORGE_BLADES || 0;
      const platingRank = this.stats.upgrades.SOVEREIGN_PLATING || 0;
      const foundryRank = this.stats.castleOps.wings.ROYAL_FOUNDRY || 0;
      const bastionTierBonus = this.stats.castleLevel >= 5 ? 2 : 0;
      const isRanged =
        unitClass === UnitClass.ARCHER ||
        unitClass === UnitClass.CATAPULT ||
        unitClass === UnitClass.GRYPHON_RIDER ||
        heroArchetype === 'PYROMANCER' ||
        heroArchetype === 'RANGER';

      if (!isRanged) {
        damage += armoryRank * 2;
        armor += armoryRank * 1;
      } else {
        damage += keenRank * 3;
        sightBonus += keenRank * 1;
        if (unitClass === UnitClass.ARCHER || heroArchetype === 'RANGER') {
          range += keenRank * 0.25;
        }
      }

      damage += warForgeRank * 3 + foundryRank * 2 + bastionTierBonus;
      armor += platingRank * 1;
      maxHealth += platingRank * 20;

      const docMods = this.getDoctrineModifiers();
      damage += docMods.troopDmgBonus;
      armor += docMods.troopArmorBonus;
      if (type === UnitType.HERO) {
        const now = performance.now();
        const existingHero = this.units.find(
          (u) => u.ownerId === PLAYER_ID && u.type === UnitType.HERO && u.heroArchetype === (heroArchetype || 'VANGUARD')
        ) || this.getHeroUnit();
        const heroLv = this.getHeroLevel(existingHero);
        maxHealth += (heroLv - 1) * 30;
        damage += (heroLv - 1) * 3;
        armor += Math.floor((heroLv - 1) / 2);
        if (this.hasHeroBuff('VALOR', now)) damage += 6;
        if (this.hasHeroBuff('AEGIS', now)) armor += 2;
        if (this.hasHeroRelic('SIEGE_SIGIL')) damage += 3;
        if (this.hasHeroRelic('WATCHER_LENS')) sightBonus += 2;
      }
    }

    return { maxHealth, damage, armor, range, supplyCost, sightBonus };
  }

  applyUpgradesToAllEntities() {
    const newCarry = this.getWorkerMaxCarry();
    this.units.forEach((u) => {
      if (u.ownerId !== PLAYER_ID) return;
      if (u.unitClass === UnitClass.WORKER) {
        u.maxCarry = newCarry;
      } else {
        const computed = this.computeUnitStats(u.unitClass, u.type, u.ownerId, u.heroArchetype);
        const linBonusTier = Math.max(0, (u.lineageTier || 1) - 1);
        const targetMaxHp = computed.maxHealth + linBonusTier * 25;
        const hpDelta = Math.max(0, targetMaxHp - u.maxHealth);
        u.maxHealth = targetMaxHp;
        u.health = Math.min(u.maxHealth, u.health + hpDelta);
        u.damage = computed.damage + linBonusTier * 3;
        u.armor = computed.armor + (u.lineageTrait === 'IRON_WALL' ? linBonusTier : 0);
        u.range = computed.range + (u.lineageTrait === 'DEADEYE' ? linBonusTier * 0.25 : 0);
        u.sightBonus = computed.sightBonus;
      }
    });
    this.updateFogOfWar();
    this.recomputeCounts();
  }

  spawnUnit(
    x: number,
    y: number,
    type: UnitType,
    ownerId: number,
    requestedClass?: UnitClass,
    markAsNew: boolean = false,
    heroArchetype?: HeroArchetypeId
  ): Unit {
    let unitClass = requestedClass !== undefined ? requestedClass : UnitClass.FOOTMAN;
    if (type === UnitType.HERO && requestedClass === undefined) {
      unitClass = UnitClass.SHIELD;
    } else if (type === UnitType.RIVAL_HERO) {
      unitClass = UnitClass.ORC_LEADER;
    }
    const computed = this.computeUnitStats(unitClass, type, ownerId, heroArchetype);

    const counterKey = ownerId * 100 + unitClass;
    this.unitNumberCounters[counterKey] = (this.unitNumberCounters[counterKey] || 0) + 1;
    const unitNumber = this.unitNumberCounters[counterKey];

    const angle = Math.random() * Math.PI * 2;
    const dist = 0.5 + Math.random() * 0.8;
    const ox = Math.cos(angle) * dist;
    const oy = Math.sin(angle) * dist;

    const isMilitaryPlayer = ownerId === PLAYER_ID && unitClass !== UnitClass.WORKER;
    const targetLegionGroup =
      type === UnitType.HERO ? 1 : isMilitaryPlayer && this.stats.legionAutoJoin && this.stats.legionFormed ? Math.max(1, this.stats.activeLegionId || 1) : 0;
    const inLegion =
      type === UnitType.HERO || (isMilitaryPlayer && targetLegionGroup > 0);
    const hero = isMilitaryPlayer && type === UnitType.MINION ? this.getHeroUnit() : undefined;

    const unit: Unit = {
      id: Math.random().toString(36).substring(2, 10),
      unitNumber,
      isNew: markAsNew,
      type,
      unitClass,
      ownerId,
      x: Math.max(0, Math.min(GRID_SIZE - 1, x + ox)),
      y: Math.max(0, Math.min(GRID_SIZE - 1, y + oy)),
      health: computed.maxHealth,
      maxHealth: computed.maxHealth,
      damage: computed.damage,
      armor: computed.armor,
      range: computed.range,
      supplyCost: computed.supplyCost,
      might: 0,
      profession: unitClass === UnitClass.WORKER ? Profession.GATHERER : Profession.GUARD,
      action: UnitAction.IDLE,
      carryAmount: 0,
      carryType: ResourceType.NONE,
      maxCarry: unitClass === UnitClass.WORKER ? this.getWorkerMaxCarry() : 0,
      harvestProgress: 0,
      lastActionTime: 0,
      lastPounceTime: 0,
      path: [],
      nextTick: performance.now() + Math.random() * 200,
      lastPos: { x: x + ox, y: y + oy },
      stuckCounter: 0,
      isSupplyDepleted: false,
      facing: ownerId === PLAYER_ID ? 1 : -1,
      animFrame: Math.floor(Math.random() * 4),
      kills: 0,
      veterancy: 0,
      laneBias: unitNumber % 2 === 0 ? 1 : -1,
      deliveredTotal: 0,
      inLegion,
      legionGroupId: inLegion ? targetLegionGroup : 0,
      lineageTier: 1,
      lineageXp: 0,
      lineageGeneration: 1,
      lineageTrait: this.getDefaultTraitForUnit(unitClass, type),
      sightBonus: computed.sightBonus,
      leaderId: hero?.id,
      heroArchetype,
      chargeReady: unitClass === UnitClass.KNIGHT || heroArchetype === 'VANGUARD',
    };

    this.units.push(unit);
    return unit;
  }

  getEffectiveUnitCost(unitClass: UnitClass): { wood: number; iron: number; coal: number; gold: number } {
    const def = ENTITY_DEFINITIONS.units[unitClass];
    if (!def) return { wood: 0, iron: 0, coal: 0, gold: 0 };
    if (unitClass === UnitClass.WORKER) {
      return { wood: def.wood, iron: def.iron, coal: def.coal, gold: def.gold };
    }
    const costMult = this.getDoctrineModifiers().troopCostMult;
    return {
      wood: Math.max(0, Math.round(def.wood * costMult)),
      iron: Math.max(0, Math.round(def.iron * costMult)),
      coal: Math.max(0, Math.round(def.coal * costMult)),
      gold: Math.max(0, Math.round(def.gold * costMult)),
    };
  }

  canTrainUnit(unitClass: UnitClass): { ok: boolean; reason?: string } {
    const def = ENTITY_DEFINITIONS.units[unitClass];
    if (!def) return { ok: false, reason: 'Unknown unit' };
    if (this.stats.castleLevel < def.requiredTier) {
      return { ok: false, reason: `Requires Tier ${def.requiredTier} Castle` };
    }
    if (def.trainedAt === StructureType.BARRACKS && this.stats.barracksCount === 0) {
      return { ok: false, reason: 'Build a Barracks first' };
    }
    if (unitClass === UnitClass.KNIGHT && this.stats.stablesCount === 0) {
      return { ok: false, reason: 'Build Stables first' };
    }
    if (unitClass === UnitClass.CATAPULT && this.stats.blacksmithCount === 0) {
      return { ok: false, reason: 'Build a Blacksmith first' };
    }
    const cost = this.getEffectiveUnitCost(unitClass);
    if (
      this.stats.wood < cost.wood ||
      this.stats.iron < cost.iron ||
      this.stats.coal < cost.coal ||
      this.stats.gold < cost.gold
    ) {
      return { ok: false, reason: 'Not enough resources' };
    }
    return { ok: true };
  }

  trainUnit(unitClass: UnitClass, spawnNear?: Coordinates, cityId?: string): boolean {
    const check = this.canTrainUnit(unitClass);
    if (!check.ok) {
      if (check.reason) this.log(check.reason, '#fbbf24');
      return false;
    }

    const def = ENTITY_DEFINITIONS.units[unitClass];
    const cost = this.getEffectiveUnitCost(unitClass);
    this.stats.wood -= cost.wood;
    this.stats.iron -= cost.iron;
    this.stats.coal -= cost.coal;
    this.stats.gold -= cost.gold;

    const targetCity =
      (cityId ? this.stats.cities?.find((c) => c.id === cityId) : undefined) ||
      this.getActiveCity();
    let sx = spawnNear?.x ?? targetCity?.x ?? this.stats.castlePos?.x ?? 13;
    let sy = spawnNear?.y ?? targetCity?.y ?? this.stats.castlePos?.y ?? 30;
    if (!spawnNear && def.trainedAt === StructureType.BARRACKS) {
      const allBarracks = this.tiles.filter(
        (t) => t.ownerId === PLAYER_ID && t.structureType === StructureType.BARRACKS && !t.underConstruction
      );
      if (allBarracks.length > 0) {
        allBarracks.sort(
          (a, b) =>
            hexDistance({ x: sx, y: sy }, { x: a.x, y: a.y }) -
            hexDistance({ x: sx, y: sy }, { x: b.x, y: b.y })
        );
        sx = allBarracks[0].x;
        sy = allBarracks[0].y;
      }
    }

    const isMilitary = unitClass !== UnitClass.WORKER;
    const spawned = this.spawnUnit(sx, sy, UnitType.MINION, PLAYER_ID, unitClass, isMilitary);
    this.stats.unitsTrained++;

    if (isMilitary && spawned.inLegion) {
      const gid = Math.max(1, spawned.legionGroupId || 1);
      const leader = this.getLegionLeader(gid);
      const anchor = leader
        ? { x: Math.round(leader.x), y: Math.round(leader.y) }
        : targetCity ? { x: targetCity.x, y: targetCity.y } : this.stats.castlePos || { x: 13, y: 30 };
      const members = this.units.filter(
        (u) =>
          u.ownerId === PLAYER_ID &&
          u.id !== leader?.id &&
          u.unitClass !== UnitClass.WORKER &&
          u.inLegion &&
          (u.legionGroupId ?? 1) === gid
      );
      const fid = this.stats.legionFormations?.[gid] || 'WEDGE';
      const slots = this.computeFormationSlotsForUnits(members, anchor.x, anchor.y, this.stats.legionFacingDir, fid);
      const slot = slots.get(spawned.id);
      if (slot) {
        this.moveUnit(spawned.id, slot.x, slot.y);
      }
    }

    this.spawnParticle(sx, sy, '#93c5fd', `+${def.name.toUpperCase()} #${spawned.unitNumber}`, 'TEXT');
    this.log(
      `Trained ${def.name} #${spawned.unitNumber}${targetCity && !targetCity.isCapital ? ` at ${targetCity.name}` : ''}${spawned.inLegion ? ' (Joined Legion)' : ''}.`,
      '#4ade80'
    );
    soundFX.playBuild();
    this.recomputeCounts();
    this.updateFogOfWar();
    return true;
  }

  trainWorker(): boolean {
    return this.trainUnit(UnitClass.WORKER);
  }

  researchUpgrade(upgradeId: UpgradeId): boolean {
    const def = UPGRADE_REGISTRY[upgradeId];
    if (!def) return false;
    if (this.stats.castleLevel < def.requiredTier) {
      this.log(`Requires Tier ${def.requiredTier} Castle for ${def.name}.`, '#fbbf24');
      return false;
    }
    const currentLevel = this.stats.upgrades[upgradeId] || 0;
    if (currentLevel >= def.maxLevel) {
      this.log(`${def.name} is at max rank.`, '#fbbf24');
      return false;
    }
    if (
      this.stats.wood < def.wood ||
      this.stats.iron < def.iron ||
      this.stats.coal < def.coal ||
      this.stats.gold < def.gold
    ) {
      this.log(`Not enough resources for ${def.name}.`, '#f87171');
      return false;
    }

    this.stats.wood -= def.wood;
    this.stats.iron -= def.iron;
    this.stats.coal -= def.coal;
    this.stats.gold -= def.gold;
    this.stats.upgrades[upgradeId] = currentLevel + 1;

    if (upgradeId === 'KEEP_FORTIFICATIONS') {
      this.stats.maxBaseHealth += 120;
      this.stats.baseHealth = Math.min(this.stats.maxBaseHealth, this.stats.baseHealth + 120);
      this.tiles.forEach((t) => {
        if (t.ownerId === PLAYER_ID && t.structureType === StructureType.TOWER) {
          t.structureMaxHealth = (t.structureMaxHealth || 220) + 60;
          t.structureHealth = Math.min(t.structureMaxHealth, (t.structureHealth || 220) + 60);
        }
      });
    }

    this.applyUpgradesToAllEntities();

    if (this.stats.castlePos) {
      this.spawnParticle(
        this.stats.castlePos.x,
        this.stats.castlePos.y,
        '#fbbf24',
        `${def.name.toUpperCase()}`,
        'TEXT'
      );
    }
    this.log(`Researched ${def.name} (Rank ${this.stats.upgrades[upgradeId]}).`, '#fbbf24');
    soundFX.playUpgrade();
    return true;
  }

  getCityAt(x: number, y: number): CityState | undefined {
    return this.stats.cities?.find((c) => c.x === x && c.y === y);
  }

  getActiveCity(): CityState | undefined {
    if (!this.stats.cities || this.stats.cities.length === 0) return undefined;
    return (
      this.stats.cities.find((c) => c.id === this.stats.activeCityId) ||
      this.stats.cities.find((c) => c.isCapital) ||
      this.stats.cities[0]
    );
  }

  selectCity(cityId: string): boolean {
    const city = this.stats.cities?.find((c) => c.id === cityId);
    if (!city) return false;
    this.stats.activeCityId = city.id;
    return true;
  }

  setCityCharter(cityId: string, charter: CityCharterId): boolean {
    const city = this.stats.cities?.find((c) => c.id === cityId);
    if (!city || city.isCapital || charter === 'CAPITAL') return false;
    if (city.charter === charter) return false;
    const meta = CITY_CHARTER_META[charter];
    if (!meta) return false;
    if (
      this.stats.wood < meta.wood ||
      this.stats.iron < meta.iron ||
      this.stats.gold < meta.gold
    ) {
      this.log(`Need ${meta.wood}W ${meta.iron}Fe ${meta.gold}Au for ${meta.label}.`, '#f87171');
      return false;
    }
    this.stats.wood -= meta.wood;
    this.stats.iron -= meta.iron;
    this.stats.gold -= meta.gold;
    const prevCharter = city.charter;
    city.charter = charter;
    if (charter === 'BORDER_FORTRESS' && prevCharter !== 'BORDER_FORTRESS') {
      const boost = Math.round(city.maxHealth * 0.4);
      city.maxHealth += boost;
      city.health = Math.min(city.maxHealth, city.health + boost);
    }
    this.syncCastleSummaryStats();
    this.spawnParticle(city.x, city.y, meta.color, `${meta.short.toUpperCase()} CHARTER`, 'TEXT');
    this.log(`${city.name} adopted ${meta.label}: ${meta.desc}`, meta.color);
    soundFX.playUpgrade();
    this.recomputeCounts();
    return true;
  }

  syncCastleSummaryStats() {
    const cities = this.stats.cities || [];
    if (cities.length === 0) return;
    let maxLvl = 1;
    for (const c of cities) {
      if (c.level > maxLvl) maxLvl = c.level;
      const cTile = this.tiles[c.y * GRID_SIZE + c.x];
      if (cTile && cTile.structureType === StructureType.CASTLE) {
        cTile.structureMaxHealth = c.maxHealth;
        cTile.structureHealth = c.health;
      }
    }
    this.stats.castleLevel = maxLvl;
    const cap = cities.find((c) => c.isCapital) || cities[0];
    if (cap) {
      this.stats.castlePos = { x: cap.x, y: cap.y };
      this.stats.maxBaseHealth = cap.maxHealth;
      this.stats.baseHealth = cap.health;
    }
  }

  applyCityTierLayers(city: CityState) {
    // Expand territory radius at Tier 3+ so evolving cities claim wider defensive rings
    this.claimTerritory(city.x, city.y, PLAYER_ID, city.level >= 3 ? 2 : 1);
    this.rebuildSettlementNetwork();

    // Auto-evolve settlement walls around this city as it climbs T2 -> T3 -> T4
    if (city.level >= 2) {
      const targetPerimLvl = city.level >= 3 ? 3 : 2;
      const targetPerimDef = PERIMETER_TIERS[Math.min(PERIMETER_TIERS.length - 1, targetPerimLvl - 1)];
      let easternmostOuter: Tile | null = null;

      for (const t of this.tiles) {
        if (
          t.ownerId === PLAYER_ID &&
          (t.outerEdgeMask || 0) > 0 &&
          t.structureType !== StructureType.STONE_WALL &&
          hexDistance({ x: city.x, y: city.y }, { x: t.x, y: t.y }) <= (city.level >= 3 ? 3 : 2)
        ) {
          if ((t.perimeterDefenseLevel || 0) < targetPerimLvl) {
            t.perimeterDefenseLevel = targetPerimLvl;
            t.perimeterMaxHealth = Math.max(t.perimeterMaxHealth || 0, targetPerimDef.maxHealth);
            t.perimeterHealth = t.perimeterMaxHealth;
          }
          if (!easternmostOuter || t.x > easternmostOuter.x) {
            easternmostOuter = t;
          }
        }
      }

      // At T3 Walled Bastion & T4 Stone Citadel, mount an automated defensive watchtower insert on the eastern perimeter
      if (city.level >= 3 && easternmostOuter) {
        const wantInsert = city.level >= 4 ? 2 : 1;
        if ((easternmostOuter.towerInsertLevel || 0) < wantInsert) {
          easternmostOuter.towerInsertLevel = wantInsert;
          const tiDef = TOWER_INSERT_TIERS[Math.min(TOWER_INSERT_TIERS.length - 1, wantInsert - 1)];
          easternmostOuter.perimeterMaxHealth = (easternmostOuter.perimeterMaxHealth || 140) + tiDef.bonusHp;
          easternmostOuter.perimeterHealth = easternmostOuter.perimeterMaxHealth;
        }
      }
    }

    this.syncCastleSummaryStats();
    this.updateLogistics();
    this.rebuildSettlementNetwork();
    this.updateFogOfWar();
    this.recomputeCounts();
  }

  upgradeCastle(cityId?: string): boolean {
    if (!this.stats.castlePos && (!this.stats.cities || this.stats.cities.length === 0)) return false;
    const targetCity = cityId
      ? this.stats.cities?.find((c) => c.id === cityId)
      : this.getActiveCity();
    const curLevel = targetCity ? targetCity.level : this.stats.castleLevel;
    const nextTier = CASTLE_TIERS.find((t) => t.level === curLevel + 1);
    if (!nextTier) return false;

    if (
      this.stats.wood < nextTier.wood ||
      this.stats.iron < nextTier.iron ||
      this.stats.coal < nextTier.coal ||
      this.stats.gold < nextTier.gold
    ) {
      return false;
    }

    this.stats.wood -= nextTier.wood;
    this.stats.iron -= nextTier.iron;
    this.stats.coal -= nextTier.coal;
    this.stats.gold -= nextTier.gold;

    const hpBoost =
      nextTier.level === 2
        ? 250
        : nextTier.level === 3
        ? 300
        : nextTier.level === 4
        ? 400
        : 500;

    if (targetCity) {
      targetCity.level = nextTier.level;
      targetCity.maxHealth += hpBoost;
      targetCity.health = Math.min(targetCity.maxHealth, targetCity.health + hpBoost);
      this.applyCityTierLayers(targetCity);
    } else {
      this.stats.castleLevel = nextTier.level;
      this.stats.maxBaseHealth += hpBoost;
      this.stats.baseHealth = Math.min(this.stats.maxBaseHealth, this.stats.baseHealth + hpBoost);
    }

    const newCarry = this.getWorkerMaxCarry();
    this.units.forEach((u) => {
      if (u.ownerId === PLAYER_ID && u.unitClass === UnitClass.WORKER) {
        u.maxCarry = newCarry;
      }
    });

    const cx = targetCity ? targetCity.x : this.stats.castlePos!.x;
    const cy = targetCity ? targetCity.y : this.stats.castlePos!.y;
    const cityLabel = targetCity ? targetCity.name : 'Keep';
    this.spawnParticle(cx, cy, '#fbbf24', `${cityLabel.toUpperCase()} T${nextTier.level}`, 'TEXT');
    this.log(
      `${cityLabel} evolved to T${nextTier.level} ${nextTier.name}! ${
        nextTier.level === 2
          ? 'Palisade walls upgraded!'
          : nextTier.level === 3
          ? 'Stone Curtain Walls & Turret online!'
          : nextTier.level === 5
          ? 'Grand Castle Highways & +10% Aura online!'
          : 'Citadel fortifications strengthened!'
      }`,
      '#fbbf24'
    );
    soundFX.playUpgrade();

    if (this.stats.castleLevel >= 2 && this.stats.telemetry.t2UnlockSec === null) {
      this.stats.telemetry.t2UnlockSec = this.stats.elapsedSeconds;
    }
    if (this.stats.castleLevel >= 3 && this.stats.telemetry.t3UnlockSec === null) {
      this.stats.telemetry.t3UnlockSec = this.stats.elapsedSeconds;
    }
    if (nextTier.level >= 2 && nextTier.level <= 5 && !this.stats.activeDoctrines.some((d) => DOCTRINE_REGISTRY[d]?.tier === nextTier.level)) {
      this.stats.pendingDoctrineTier = nextTier.level;
    }

    this.applyUpgradesToAllEntities();
    this.rebuildSettlementNetwork();
    this.recomputeCounts();
    return true;
  }

  transmuteResources(kind: 'WOOD' | 'ORE'): boolean {
    if (kind === 'WOOD') {
      const sink = LATE_TIER_SINKS.TRANSMUTE_WOOD;
      if (this.stats.wood < sink.wood) {
        this.log(`Need ${sink.wood}W for ${sink.label}.`, '#f87171');
        return false;
      }
      this.stats.wood -= sink.wood;
      this.stats.gold += sink.goldGain;
      if (this.stats.castlePos) {
        this.spawnParticle(this.stats.castlePos.x, this.stats.castlePos.y, '#fbbf24', `+${sink.goldGain} GOLD`, 'TEXT');
      }
      this.log(`Timber Market traded ${sink.wood}W → +${sink.goldGain} Gold.`, '#fbbf24');
      soundFX.playDepositTick();
      return true;
    } else {
      const sink = LATE_TIER_SINKS.TRANSMUTE_ORE;
      if (this.stats.iron < sink.iron || this.stats.coal < sink.coal) {
        this.log(`Need ${sink.iron}Fe ${sink.coal}C for ${sink.label}.`, '#f87171');
        return false;
      }
      this.stats.iron -= sink.iron;
      this.stats.coal -= sink.coal;
      this.stats.gold += sink.goldGain;
      if (this.stats.castlePos) {
        this.spawnParticle(this.stats.castlePos.x, this.stats.castlePos.y, '#fbbf24', `+${sink.goldGain} GOLD`, 'TEXT');
      }
      this.log(`Smelted ${sink.iron}Fe ${sink.coal}C → +${sink.goldGain} Gold Bullion.`, '#fbbf24');
      soundFX.playUpgrade();
      return true;
    }
  }

  activateBastionOvercharge(): boolean {
    const now = performance.now();
    if (this.stats.overchargeUntil > now) {
      const rem = Math.ceil((this.stats.overchargeUntil - now) / 1000);
      this.log(`Bastion Overcharge active (${rem}s left).`, '#38bdf8');
      return false;
    }
    const sink = LATE_TIER_SINKS.BASTION_OVERCHARGE;
    if (this.stats.wood < sink.wood || this.stats.iron < sink.iron || this.stats.coal < sink.coal) {
      this.log(`Need ${sink.wood}W ${sink.iron}Fe ${sink.coal}C for Overcharge.`, '#f87171');
      return false;
    }
    this.stats.wood -= sink.wood;
    this.stats.iron -= sink.iron;
    this.stats.coal -= sink.coal;
    this.stats.overchargeUntil = now + sink.durationMs;
    this.stats.baseHealth = Math.min(this.stats.maxBaseHealth, this.stats.baseHealth + 140);
    if (this.stats.castlePos) {
      this.spawnParticle(this.stats.castlePos.x, this.stats.castlePos.y, '#38bdf8', 'BASTION OVERCHARGE!', 'TEXT');
    }
    this.log('Bastion Overcharge: +50% Turret Fire Rate & +140 Keep HP for 18s!', '#38bdf8');
    soundFX.playUpgrade();
    return true;
  }

  getDoctrineModifiers() {
    let harvestMult = 1;
    let keepHpMult = 1;
    let wallHpMult = 1;
    let buildTimeMult = 1;
    let troopCostMult = 1;
    let troopDmgBonus = 0;
    let troopArmorBonus = 0;
    let moveSpeedMult = 1;
    let towerDmgMult = 1;

    for (const id of this.stats.activeDoctrines || []) {
      const d = DOCTRINE_REGISTRY[id];
      if (!d) continue;
      if (d.harvestMult) harvestMult *= d.harvestMult;
      if (d.keepHpMult) keepHpMult *= d.keepHpMult;
      if (d.wallHpMult) wallHpMult *= d.wallHpMult;
      if (d.buildTimeMult) buildTimeMult *= d.buildTimeMult;
      if (d.troopCostMult) troopCostMult *= d.troopCostMult;
      if (d.troopDmgBonus) troopDmgBonus += d.troopDmgBonus;
      if (d.troopArmorBonus) troopArmorBonus += d.troopArmorBonus;
      if (d.moveSpeedMult) moveSpeedMult *= d.moveSpeedMult;
      if (d.towerDmgMult) towerDmgMult *= d.towerDmgMult;
    }

    return {
      harvestMult,
      keepHpMult,
      wallHpMult,
      buildTimeMult,
      troopCostMult,
      troopDmgBonus,
      troopArmorBonus,
      moveSpeedMult,
      towerDmgMult,
    };
  }

  chooseDoctrine(id: DoctrineId): boolean {
    const def = DOCTRINE_REGISTRY[id];
    if (!def) return false;
    if (this.stats.pendingDoctrineTier !== def.tier) return false;
    if (this.stats.activeDoctrines.includes(id)) return false;

    this.stats.activeDoctrines.push(id);
    this.stats.pendingDoctrineTier = null;

    if (def.keepHpMult && def.keepHpMult !== 1) {
      const oldMax = this.stats.maxBaseHealth;
      this.stats.maxBaseHealth = Math.max(120, Math.round(oldMax * def.keepHpMult));
      if (def.keepHpMult > 1) {
        this.stats.baseHealth = Math.min(
          this.stats.maxBaseHealth,
          this.stats.baseHealth + (this.stats.maxBaseHealth - oldMax)
        );
      } else {
        this.stats.baseHealth = Math.min(this.stats.maxBaseHealth, this.stats.baseHealth);
      }
    }

    if (def.wallHpMult && def.wallHpMult !== 1) {
      for (const t of this.tiles) {
        if (t.ownerId === PLAYER_ID) {
          if (t.structureType === StructureType.STONE_WALL && t.structureMaxHealth) {
            t.structureMaxHealth = Math.max(80, Math.round(t.structureMaxHealth * def.wallHpMult));
            t.structureHealth = Math.min(t.structureMaxHealth, Math.round((t.structureHealth || t.structureMaxHealth) * def.wallHpMult));
          }
          if ((t.perimeterDefenseLevel || 0) >= 1 && t.perimeterMaxHealth) {
            t.perimeterMaxHealth = Math.max(60, Math.round(t.perimeterMaxHealth * def.wallHpMult));
            t.perimeterHealth = Math.min(t.perimeterMaxHealth, Math.round((t.perimeterHealth || t.perimeterMaxHealth) * def.wallHpMult));
          }
        }
      }
    }

    this.applyUpgradesToAllEntities();
    this.recomputeCounts();
    if (this.stats.castlePos) {
      this.spawnParticle(this.stats.castlePos.x, this.stats.castlePos.y, '#fbbf24', def.name.toUpperCase(), 'TEXT');
    }
    this.log(`Adopted Tier ${def.tier} Doctrine: ${def.name} (${def.bonusText}).`, '#fbbf24');
    soundFX.playUpgrade();
    return true;
  }

  upgradeCastleWing(wingId: CastleWingId): boolean {
    if (!this.stats.castlePos) return false;
    const def = CASTLE_WING_DEFINITIONS[wingId];
    if (!def) return false;
    if (this.stats.castleLevel < def.requiredTier) {
      this.log(`${def.name} requires Tier ${def.requiredTier} Castle.`, '#fbbf24');
      return false;
    }
    const curRank = this.stats.castleOps.wings[wingId] || 0;
    if (curRank >= def.maxLevel) {
      this.log(`${def.name} already at max rank.`, '#fbbf24');
      return false;
    }
    if (
      this.stats.wood < def.wood ||
      this.stats.iron < def.iron ||
      this.stats.coal < def.coal ||
      this.stats.gold < def.gold
    ) {
      this.log(`Not enough resources for ${def.name}.`, '#f87171');
      return false;
    }

    this.stats.wood -= def.wood;
    this.stats.iron -= def.iron;
    this.stats.coal -= def.coal;
    this.stats.gold -= def.gold;
    this.stats.castleOps.wings[wingId] = curRank + 1;

    const keep = this.stats.castlePos;
    this.spawnParticle(
      keep.x,
      keep.y,
      '#38bdf8',
      `${def.shortName.toUpperCase()} R${curRank + 1}`,
      'TEXT'
    );
    this.log(`Built ${def.name} (Rank ${curRank + 1}/${def.maxLevel}).`, '#4ade80');
    soundFX.playUpgrade();
    this.applyUpgradesToAllEntities();
    this.recomputeFortificationScore();
    this.recomputeCounts();
    return true;
  }

  updateFogOfWar() {
    for (const t of this.tiles) {
      t.visible = false;
    }

    const weatherSightMod = WEATHER_INFO[this.stats.weather].sightMod;
    const beaconActive = this.stats.castleOps.citadelBeacon;
    const citadelSightBonus = this.stats.castleOps.wings.WATCH_CITADEL || 0;
    const keepPos = this.stats.castlePos;

    const revealCircle = (cx: number, cy: number, radius: number) => {
      const clampedR = Math.max(2, radius);
      const minX = Math.max(0, Math.floor(cx - clampedR - 1));
      const maxX = Math.min(GRID_SIZE - 1, Math.ceil(cx + clampedR + 1));
      const minY = Math.max(0, Math.floor(cy - clampedR - 1));
      const maxY = Math.min(GRID_SIZE - 1, Math.ceil(cy + clampedR + 1));

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (hexDistance({ x: Math.round(cx), y: Math.round(cy) }, { x, y }) <= clampedR) {
            const tile = this.tiles[y * GRID_SIZE + x];
            if (tile) {
              tile.visible = true;
              tile.explored = true;
            }
          }
        }
      }
    };

    for (const t of this.tiles) {
      if (t.ownerId === PLAYER_ID && t.structureType !== StructureType.NONE) {
        const def = ENTITY_DEFINITIONS.structures[t.structureType];
        const nearBeacon = beaconActive && keepPos && hexDistance({ x: t.x, y: t.y }, keepPos) <= 6;
        const baseRange = def ? def.sightRange : 4;
        const beaconBonus =
          t.structureType === StructureType.CASTLE
            ? (beaconActive ? 2 : 0) + citadelSightBonus
            : 0;
        const effMod = nearBeacon ? Math.max(0, weatherSightMod) : weatherSightMod;
        revealCircle(t.x, t.y, baseRange + beaconBonus + effMod);
      } else if (t.ownerId === PLAYER_ID && t.terrain === TerrainType.BASE) {
        const nearBeacon = beaconActive && keepPos && hexDistance({ x: t.x, y: t.y }, keepPos) <= 6;
        revealCircle(t.x, t.y, 4 + (nearBeacon ? Math.max(0, weatherSightMod) : weatherSightMod));
      }
    }

    for (const u of this.units) {
      if (u.ownerId === PLAYER_ID) {
        const def = ENTITY_DEFINITIONS.units[u.unitClass];
        const baseSight = u.type === UnitType.HERO ? 6 : def ? def.sightRange : 4;
        const heroStanceSight =
          u.type === UnitType.HERO && this.stats.hero?.stance === 'EXPLORE' ? 1 : 0;
        const nearBeacon =
          beaconActive &&
          keepPos &&
          hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, keepPos) <= 6;
        const effMod = nearBeacon ? Math.max(0, weatherSightMod) : weatherSightMod;
        const sight = baseSight + (u.sightBonus || 0) + heroStanceSight + effMod;
        revealCircle(u.x, u.y, sight);
      }
    }
  }

  updateLogistics() {
    const q: number[] = [];
    const visited = new Uint8Array(GRID_SIZE * GRID_SIZE);

    this.tiles.forEach((t) => {
      t.isFused = false;
      t.isSupplied = false;
      if (
        t.ownerId === PLAYER_ID &&
        !t.underConstruction &&
        (t.terrain === TerrainType.BASE || t.structureType === StructureType.STORAGE_DEPOT)
      ) {
        q.push(t.id);
        visited[t.id] = 1;
        t.isFused = true;
        t.isSupplied = true;
      }
    });

    let head = 0;
    while (head < q.length) {
      const currIdx = q[head++];
      const cx = currIdx % GRID_SIZE;
      const cy = Math.floor(currIdx / GRID_SIZE);
      const neighbors = getHexNeighbors(cx, cy);

      for (const n of neighbors) {
        if (n.x >= 0 && n.x < GRID_SIZE && n.y >= 0 && n.y < GRID_SIZE) {
          const nIdx = n.y * GRID_SIZE + n.x;
          if (visited[nIdx] === 0 && this.tiles[nIdx].ownerId === PLAYER_ID) {
            visited[nIdx] = 1;
            this.tiles[nIdx].isFused = true;
            this.tiles[nIdx].isSupplied = true;
            q.push(nIdx);
          }
        }
      }
    }
  }

  private isSettlementStructure(s: StructureType): boolean {
    return (
      s === StructureType.CASTLE ||
      s === StructureType.STORAGE_DEPOT ||
      s === StructureType.LUMBER_MILL ||
      s === StructureType.TOWER ||
      s === StructureType.BARRACKS ||
      s === StructureType.WORKSHOP ||
      s === StructureType.BLACKSMITH ||
      s === StructureType.STABLES ||
      s === StructureType.STONE_WALL
    );
  }

  private isPlayerSettlementTile(t: Tile): boolean {
    return (
      t.ownerId === PLAYER_ID &&
      (this.isSettlementStructure(t.structureType) || t.terrain === TerrainType.BASE)
    );
  }

  /**
   * Recomputes cached 6-bit hex neighbor edge masks (`outerEdgeMask`, `roadEdgeMask`),
   * settlement cluster IDs, and auto-initializes primitive perimeter timber fences on outer edges.
   * Runs only on structural changes (never per frame).
   */
  rebuildSettlementNetwork() {
    for (const t of this.tiles) {
      t.settlementClusterId = 0;
      t.outerEdgeMask = 0;
      t.roadEdgeMask = 0;
    }

    // 1. Connected component labeling for player settlement network
    let clusterSeq = 1;
    const visited = new Uint8Array(GRID_SIZE * GRID_SIZE);
    for (const t of this.tiles) {
      if (!this.isPlayerSettlementTile(t) || visited[t.id]) continue;
      const cid = clusterSeq++;
      const queue: Tile[] = [t];
      visited[t.id] = 1;
      t.settlementClusterId = cid;
      let head = 0;
      while (head < queue.length) {
        const curr = queue[head++];
        for (const n of getHexNeighbors(curr.x, curr.y)) {
          if (n.x < 0 || n.x >= GRID_SIZE || n.y < 0 || n.y >= GRID_SIZE) continue;
          const nt = this.tiles[n.y * GRID_SIZE + n.x];
          if (nt && !visited[nt.id] && this.isPlayerSettlementTile(nt)) {
            visited[nt.id] = 1;
            nt.settlementClusterId = cid;
            queue.push(nt);
          }
        }
      }
    }

    // 2. Compute cached 6-bit outer perimeter masks & direct adjacency road links
    let perimeterTiles = 0;
    let towerInserts = 0;
    for (const t of this.tiles) {
      if (!this.isPlayerSettlementTile(t)) {
        if (t.ownerId === AI_ID && (t.structureType !== StructureType.NONE || t.terrain === TerrainType.BASE)) {
          let rMask = 0;
          for (const nb of getHexEdgeNeighbors(t.x, t.y)) {
            if (nb.x < 0 || nb.x >= GRID_SIZE || nb.y < 0 || nb.y >= GRID_SIZE) continue;
            const nt = this.tiles[nb.y * GRID_SIZE + nb.x];
            if (
              nt &&
              nt.ownerId === AI_ID &&
              (nt.structureType !== StructureType.NONE || nt.terrain === TerrainType.BASE)
            ) {
              rMask |= 1 << nb.edge;
            }
          }
          t.roadEdgeMask = rMask;
        }
        continue;
      }

      let outerMask = 0;
      let roadMask = 0;
      for (const nb of getHexEdgeNeighbors(t.x, t.y)) {
        if (nb.x < 0 || nb.x >= GRID_SIZE || nb.y < 0 || nb.y >= GRID_SIZE) continue;
        const nt = this.tiles[nb.y * GRID_SIZE + nb.x];
        if (!nt || nt.terrain === TerrainType.VOID) continue;

        if (this.isPlayerSettlementTile(nt)) {
          roadMask |= 1 << nb.edge;
        } else {
          outerMask |= 1 << nb.edge;
          if (
            nt.resourceAmount > 0 &&
            (t.structureType === StructureType.CASTLE ||
              t.structureType === StructureType.STORAGE_DEPOT ||
              t.structureType === StructureType.LUMBER_MILL ||
              t.terrain === TerrainType.BASE)
          ) {
            roadMask |= 1 << nb.edge;
          }
        }
      }

      t.outerEdgeMask = outerMask;
      t.roadEdgeMask = roadMask;
      t.gateEdgeMask = outerMask & roadMask;

      if (outerMask !== 0 && t.structureType !== StructureType.STONE_WALL) {
        if ((t.perimeterDefenseLevel || 0) === 0 && t.perimeterHealth === undefined) {
          const baseFence = PERIMETER_TIERS[0];
          t.perimeterDefenseLevel = 1;
          t.perimeterMaxHealth = baseFence.maxHealth;
          t.perimeterHealth = baseFence.maxHealth;
        }
      } else if (outerMask === 0) {
        // Interior settlement hex opens cleanly into the compound
        t.perimeterDefenseLevel = 0;
        t.perimeterHealth = 0;
        t.perimeterMaxHealth = 0;
        t.towerInsertLevel = 0;
        t.gateEdgeMask = 0;
      }

      if ((t.perimeterDefenseLevel || 0) > 0 && (t.perimeterHealth || 0) > 0) perimeterTiles++;
      if ((t.towerInsertLevel || 0) > 0) towerInserts++;
    }

    // 3. Connect friendly buildings, active resource veins, bridge crossings, and founded cities into an integrated road network
    const roadTierValue = this.stats.castleLevel >= 5 ? 3 : this.stats.castleLevel >= 2 ? 2 : 1;
    const linkRoadPath = (from: Coordinates, to: Coordinates, maxSteps: number): boolean => {
      const path = findPath(from.x, from.y, to.x, to.y, this.tiles, false, PLAYER_ID);
      if (path.length === 0) return false;
      let prev: Coordinates = { x: from.x, y: from.y };
      const limit = Math.min(path.length, maxSteps);
      for (let i = 0; i < limit; i++) {
        const next = path[i];
        const prevTile = this.tiles[prev.y * GRID_SIZE + prev.x];
        const nextTile = this.tiles[next.y * GRID_SIZE + next.x];
        if (prevTile && nextTile) {
          for (const nb of getHexEdgeNeighbors(prev.x, prev.y)) {
            if (nb.x === next.x && nb.y === next.y) {
              prevTile.roadEdgeMask = (prevTile.roadEdgeMask || 0) | (1 << nb.edge);
              prevTile.roadTier = Math.max(prevTile.roadTier || 1, roadTierValue);
              if (prevTile.outerEdgeMask) prevTile.gateEdgeMask = prevTile.outerEdgeMask & prevTile.roadEdgeMask;
              break;
            }
          }
          for (const nb of getHexEdgeNeighbors(next.x, next.y)) {
            if (nb.x === prev.x && nb.y === prev.y) {
              nextTile.roadEdgeMask = (nextTile.roadEdgeMask || 0) | (1 << nb.edge);
              nextTile.roadTier = Math.max(nextTile.roadTier || 1, roadTierValue);
              if (nextTile.outerEdgeMask) nextTile.gateEdgeMask = nextTile.outerEdgeMask & nextTile.roadEdgeMask;
              break;
            }
          }
        }
        prev = next;
      }
      return path.length <= maxSteps;
    };

    const cityAnchors: Coordinates[] =
      this.stats.cities && this.stats.cities.length > 0
        ? this.stats.cities.map((c) => ({ x: c.x, y: c.y }))
        : this.stats.castlePos
        ? [this.stats.castlePos]
        : [];

    for (const t of this.tiles) {
      if (t.ownerId === PLAYER_ID && (t.roadEdgeMask || 0) > 0) {
        t.roadTier = roadTierValue;
      }
    }

    // Link every player structure to its nearest City Hub
    for (const t of this.tiles) {
      if (
        t.ownerId === PLAYER_ID &&
        this.isSettlementStructure(t.structureType) &&
        t.structureType !== StructureType.CASTLE &&
        cityAnchors.length > 0
      ) {
        const nearestCity = [...cityAnchors].sort(
          (a, b) => hexDistance(a, { x: t.x, y: t.y }) - hexDistance(b, { x: t.x, y: t.y })
        )[0];
        if (nearestCity && hexDistance(nearestCity, { x: t.x, y: t.y }) <= 16) {
          linkRoadPath({ x: t.x, y: t.y }, nearestCity, 20);
        }
      }
    }

    // Link cities to nearby active resource veins, Super Minerals, and captured Flags
    for (const cityPos of cityAnchors) {
      for (const t of this.tiles) {
        const dist = hexDistance(cityPos, { x: t.x, y: t.y });
        if (t.isSuperMineral && t.resourceAmount > 0 && dist <= 14) {
          linkRoadPath(cityPos, { x: t.x, y: t.y }, 16);
        } else if (
          t.explored &&
          t.resourceAmount > 0 &&
          t.resourceType !== ResourceType.NONE &&
          dist >= 2 &&
          dist <= 6 &&
          (t.terrain === TerrainType.GOLD_VEIN || t.terrain === TerrainType.MOUNTAIN || t.id % 3 === 0)
        ) {
          linkRoadPath(cityPos, { x: t.x, y: t.y }, 8);
        } else if (t.terrain === TerrainType.FLAG && t.flagClaimed && dist <= 22) {
          linkRoadPath(cityPos, { x: t.x, y: t.y }, 24);
        }
      }
    }

    const keepPos = this.stats.castlePos || cityAnchors[0];
    if (keepPos) {
      // Main imperial highway to bridge & flank crossings + inter-city trade highways
      linkRoadPath(keepPos, { x: 27, y: 30 }, 18);
      if (this.stats.castleLevel >= 2) {
        linkRoadPath(keepPos, { x: 27, y: 19 }, 22);
        linkRoadPath(keepPos, { x: 27, y: 41 }, 22);
      }
      for (const city of this.stats.cities || []) {
        if (city.x === keepPos.x && city.y === keepPos.y) {
          city.roadLinkedToCapital = true;
        } else {
          const linked = linkRoadPath({ x: city.x, y: city.y }, keepPos, 42);
          city.roadLinkedToCapital = linked;
        }
      }
    }

    this.stats.perimeterTileCount = perimeterTiles;
    this.stats.towerInsertCount = towerInserts;
    this.rebuildWallTopology();
    this.recomputeFortificationScore();
  }

  private isWallConnectable(t: Tile, ownerId: number): boolean {
    if (t.ownerId !== ownerId) return false;
    if (ownerId === PLAYER_ID) {
      return (
        t.structureType === StructureType.STONE_WALL ||
        t.structureType === StructureType.TOWER ||
        t.structureType === StructureType.CASTLE
      );
    }
    return (
      t.structureType === StructureType.STONE_WALL ||
      t.structureType === StructureType.ENEMY_TOWER ||
      t.structureType === StructureType.ENEMY_KEEP ||
      t.structureType === StructureType.ENEMY_BARRACKS
    );
  }

  rebuildWallTopology() {
    for (const t of this.tiles) {
      t.wallLinkMask = 0;
      if (t.ownerId === 0 || !this.isWallConnectable(t, t.ownerId)) continue;
      let mask = 0;
      for (const nb of getHexEdgeNeighbors(t.x, t.y)) {
        if (nb.x < 0 || nb.x >= GRID_SIZE || nb.y < 0 || nb.y >= GRID_SIZE) continue;
        const nt = this.tiles[nb.y * GRID_SIZE + nb.x];
        if (nt && this.isWallConnectable(nt, t.ownerId)) {
          mask |= 1 << nb.edge;
        }
      }
      t.wallLinkMask = mask;
    }
  }

  recomputeFortificationScore() {
    let score = 0;
    for (const t of this.tiles) {
      if (t.ownerId !== PLAYER_ID) continue;
      if (t.structureType === StructureType.STONE_WALL && !t.underConstruction) {
        score += 5;
        const links = t.wallLinkMask || 0;
        for (let b = 0; b < 6; b++) {
          if ((links >> b) & 1) score += 1;
        }
      } else if (t.structureType === StructureType.TOWER && !t.underConstruction) {
        score += 8;
      }
      if ((t.perimeterDefenseLevel || 0) > 0 && (t.perimeterHealth || 0) > 0) {
        score += (t.perimeterDefenseLevel || 1) * 2;
      }
      if ((t.towerInsertLevel || 0) > 0) {
        score += (t.towerInsertLevel || 0) * 4;
      }
    }
    const ops = this.stats.castleOps;
    score +=
      (ops.windows.NORTH + ops.windows.EAST + ops.windows.SOUTH + ops.windows.WEST) * 7;
    score +=
      ((ops.wings.ROYAL_FOUNDRY || 0) +
        (ops.wings.GRAND_GRANARY || 0) +
        (ops.wings.WATCH_CITADEL || 0) +
        (ops.wings.WAR_SANCTUM || 0)) *
      6;
    if (ops.gateLockdown) score += 8;
    if (ops.militiaWatch) score += 6;
    if (ops.citadelBeacon) score += 4;
    ops.fortificationScore = score;
  }

  upgradeCastleWindow(slot: CastleWindowSlot): boolean {
    if (!this.stats.castlePos) return false;
    const current = this.stats.castleOps.windows[slot] || 0;
    const nextLevel = current + 1;
    const tierDef = CASTLE_WINDOW_TIERS.find((w) => w.level === nextLevel);
    if (!tierDef) {
      this.log(`${slot} Keep Window already at max Ballista Embrasure.`, '#fbbf24');
      return false;
    }
    if (
      this.stats.wood < tierDef.wood ||
      this.stats.iron < tierDef.iron ||
      this.stats.gold < tierDef.gold
    ) {
      this.log(
        `Need ${tierDef.wood}W ${tierDef.iron}Fe${tierDef.gold ? ` ${tierDef.gold}Au` : ''} for ${slot} ${tierDef.shortName}.`,
        '#f87171'
      );
      return false;
    }

    this.stats.wood -= tierDef.wood;
    this.stats.iron -= tierDef.iron;
    this.stats.gold -= tierDef.gold;
    this.stats.castleOps.windows[slot] = nextLevel;
    this.recomputeFortificationScore();

    const keep = this.stats.castlePos;
    this.spawnParticle(keep.x, keep.y, '#fbbf24', `${slot}: ${tierDef.shortName.toUpperCase()}`, 'TEXT');
    this.log(`Keep ${slot} embrasure upgraded to ${tierDef.name}!`, '#4ade80');
    soundFX.playBuild();
    return true;
  }

  toggleGateLockdown(): boolean {
    this.stats.castleOps.gateLockdown = !this.stats.castleOps.gateLockdown;
    this.recomputeFortificationScore();
    const keep = this.stats.castlePos;
    if (keep) {
      this.spawnParticle(
        keep.x,
        keep.y,
        this.stats.castleOps.gateLockdown ? '#38bdf8' : '#94a3b8',
        this.stats.castleOps.gateLockdown ? 'GATES LOCKED' : 'GATES OPEN',
        'TEXT'
      );
    }
    this.log(
      this.stats.castleOps.gateLockdown
        ? 'Gate Lockdown ENGAGED (+50% Wall/Gate Armor; raiders forced around).'
        : 'Settlement Gates OPEN for full traffic.',
      '#38bdf8'
    );
    soundFX.playCommand();
    return this.stats.castleOps.gateLockdown;
  }

  toggleMilitiaWatch(): boolean {
    this.stats.castleOps.militiaWatch = !this.stats.castleOps.militiaWatch;
    this.recomputeFortificationScore();
    const keep = this.stats.castlePos;
    if (keep) {
      this.spawnParticle(
        keep.x,
        keep.y,
        '#fbbf24',
        this.stats.castleOps.militiaWatch ? 'MILITIA WATCH ON' : 'WATCH STAND DOWN',
        'TEXT'
      );
    }
    this.log(
      this.stats.castleOps.militiaWatch
        ? 'Militia Watch ACTIVE (+25% Keep & Tower turret cadence).'
        : 'Militia Watch standing down.',
      '#fbbf24'
    );
    soundFX.playCommand();
    return this.stats.castleOps.militiaWatch;
  }

  toggleCitadelBeacon(): boolean {
    this.stats.castleOps.citadelBeacon = !this.stats.castleOps.citadelBeacon;
    this.recomputeFortificationScore();
    this.updateFogOfWar();
    const keep = this.stats.castlePos;
    if (keep) {
      this.spawnParticle(
        keep.x,
        keep.y,
        '#fde047',
        this.stats.castleOps.citadelBeacon ? 'BEACON LIT' : 'BEACON DIMMED',
        'TEXT'
      );
    }
    this.log(
      this.stats.castleOps.citadelBeacon
        ? 'Citadel Beacon LIT (+2 Keep sight & pierces Mist/Storm haze).'
        : 'Citadel Beacon extinguished.',
      '#fde047'
    );
    soundFX.playUpgrade();
    return this.stats.castleOps.citadelBeacon;
  }

  private stepWeatherCycle() {
    this.stats.weatherTimerSec = Math.max(0, this.stats.weatherTimerSec - 1);
    if (this.stats.weatherTimerSec > 0) return;

    const order: WeatherType[] = ['CLEAR', 'MIST', 'RAIN', 'STORM'];
    const curIdx = order.indexOf(this.stats.weather);
    // Weighted transition: CLEAR tends into MIST/RAIN, STORM clears back to CLEAR
    let next: WeatherType = 'CLEAR';
    if (this.stats.weather === 'CLEAR') {
      next = Math.random() < 0.52 ? 'MIST' : 'RAIN';
    } else if (this.stats.weather === 'MIST') {
      next = Math.random() < 0.62 ? 'RAIN' : 'CLEAR';
    } else if (this.stats.weather === 'RAIN') {
      next = Math.random() < 0.45 ? 'STORM' : 'CLEAR';
    } else {
      next = curIdx === 3 ? 'CLEAR' : 'RAIN';
    }

    this.stats.weather = next;
    this.stats.weatherTimerSec =
      next === 'CLEAR'
        ? 48 + Math.floor(Math.random() * 18)
        : next === 'MIST'
        ? 26 + Math.floor(Math.random() * 12)
        : next === 'RAIN'
        ? 30 + Math.floor(Math.random() * 14)
        : 20 + Math.floor(Math.random() * 10);

    const wInfo = WEATHER_INFO[next];
    this.log(`Weather shift: ${wInfo.label} (${wInfo.summary}).`, wInfo.color);
    this.updateFogOfWar();
  }

  private matchesWindowSector(slot: CastleWindowSlot, dx: number, dy: number): boolean {
    if (Math.hypot(dx, dy) <= 2.1) return true; // Point-blank Keep defense always triggers
    if (slot === 'NORTH') return dy <= 0.4 && Math.abs(dx) <= Math.abs(dy) * 1.45 + 0.8;
    if (slot === 'EAST') return dx >= -0.4 && Math.abs(dy) <= Math.abs(dx) * 1.45 + 0.8;
    if (slot === 'SOUTH') return dy >= -0.4 && Math.abs(dx) <= Math.abs(dy) * 1.45 + 0.8;
    return dx <= 0.4 && Math.abs(dy) <= Math.abs(dx) * 1.45 + 0.8;
  }

  private stepCastleWindowTurrets(now: number) {
    const keep = this.stats.castlePos;
    if (!keep) return;

    const ops = this.stats.castleOps;
    const watchMult = ops.militiaWatch ? 1.25 : 1;
    const overchargeMult = this.stats.overchargeUntil > now ? 1.5 : 1;
    const warForgeMult = 1 + (this.stats.upgrades.WAR_FORGE_BLADES || 0) * 0.15;
    const weatherRangeMult = ops.citadelBeacon
      ? Math.max(0.95, WEATHER_INFO[this.stats.weather].rangeMult)
      : WEATHER_INFO[this.stats.weather].rangeMult;
    const fortRank = this.stats.upgrades.KEEP_FORTIFICATIONS || 0;

    const slots: CastleWindowSlot[] = ['NORTH', 'EAST', 'SOUTH', 'WEST'];
    for (const slot of slots) {
      const lvl = ops.windows[slot] || 0;
      if (lvl <= 0) continue;
      const tierDef = CASTLE_WINDOW_TIERS[Math.min(CASTLE_WINDOW_TIERS.length - 1, lvl - 1)];
      const cooldown = (tierDef.cooldownMs * 1.25) / (watchMult * warForgeMult * overchargeMult);
      const lastFire = ops.windowLastFire[slot] || 0;
      if (now - lastFire < cooldown) continue;

      const range = tierDef.range * weatherRangeMult;
      const dmg = tierDef.damage + fortRank * 3;
      let target: Unit | null = null;
      let minDist = range + 0.5;
      for (const u of this.units) {
        if (u.ownerId !== AI_ID || u.health <= 0) continue;
        const dx = u.x - keep.x;
        const dy = u.y - keep.y;
        if (!this.matchesWindowSector(slot, dx, dy)) continue;
        const d = hexDistance(keep, { x: Math.round(u.x), y: Math.round(u.y) });
        if (d <= range && d < minDist) {
          minDist = d;
          target = u;
        }
      }
      if (target) {
        ops.windowLastFire[slot] = now;
        this.spawnProjectile(keep.x, keep.y, target.x, target.y, 'ARROW', PLAYER_ID, dmg);
      }
    }

    // Militia Watch also conducts gentle Keep/Wall maintenance between raids
    if (ops.militiaWatch && this.stats.baseHealth < this.stats.maxBaseHealth && !this.hasEnemyThreatNear(keep.x, keep.y, 4)) {
      this.stats.baseHealth = Math.min(this.stats.maxBaseHealth, this.stats.baseHealth + 1.2);
    }
  }

  private stepCityTrafficAndPatrol() {
    const keep = this.stats.castlePos;
    if (!keep) return;

    // Assign alternating lane biases so road traffic walks side-by-side cleanly
    for (const u of this.units) {
      if (u.laneBias === undefined) {
        u.laneBias = u.unitNumber % 2 === 0 ? 1 : -1;
      }
    }

    if (
      this.stats.tacticalStance === TacticalStance.HOLD ||
      this.stats.counterAttackActive ||
      this.stats.defendBaseActive
    ) {
      return;
    }

    const roadNodes = this.tiles.filter(
      (t) =>
        t.ownerId === PLAYER_ID &&
        (t.roadEdgeMask || 0) > 0 &&
        ((t.outerEdgeMask || 0) > 0 || (t.gateEdgeMask || 0) > 0)
    );
    if (roadNodes.length === 0) return;

    // Pick up to 1 idle non-Hero garrison soldier per tick to gently patrol settlement gates
    const idleGuard = this.units.find(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.type === UnitType.MINION &&
        u.unitClass !== UnitClass.WORKER &&
        !u.inLegion &&
        u.path.length === 0 &&
        !u.targetUnitId &&
        !u.marchTarget &&
        Math.random() < 0.35
    );
    if (idleGuard) {
      const stop = roadNodes[this.cityPatrolIndex % roadNodes.length];
      this.cityPatrolIndex++;
      if (hexDistance({ x: Math.round(idleGuard.x), y: Math.round(idleGuard.y) }, { x: stop.x, y: stop.y }) >= 1.5) {
        this.moveUnit(idleGuard.id, stop.x, stop.y);
      }
    }
  }

  private stepVeterancyPromotions() {
    for (const u of this.units) {
      if (u.health <= 0 || u.unitClass === UnitClass.WORKER || u.unitClass === UnitClass.ORC_PEON) {
        continue;
      }
      const targetRank = u.kills >= 9 ? 3 : u.kills >= 5 ? 2 : u.kills >= 2 ? 1 : 0;
      const prevRank = u.veterancy || 0;
      if (targetRank > prevRank) {
        const diff = targetRank - prevRank;
        u.veterancy = targetRank;
        u.damage += diff * 2;
        u.maxHealth += diff * 15;
        u.health = Math.min(u.maxHealth, u.health + diff * 15);
        const numerals = ['', 'I', 'II', 'III'];
        this.spawnParticle(
          u.x,
          u.y,
          u.ownerId === PLAYER_ID ? '#fbbf24' : '#f87171',
          `VET ${numerals[targetRank]}`,
          'TEXT'
        );
      }
    }
  }

  upgradeTilePerimeter(x: number, y: number): boolean {
    const tile = this.tiles[y * GRID_SIZE + x];
    if (!tile || tile.ownerId !== PLAYER_ID || !this.isPlayerSettlementTile(tile) || !(tile.outerEdgeMask || 0)) {
      this.log('Select a settlement perimeter hex to reinforce.', '#fbbf24');
      return false;
    }

    const currentLevel = tile.perimeterDefenseLevel || 0;
    const nextLevel = currentLevel + 1;
    const tierDef = PERIMETER_TIERS.find((p) => p.level === nextLevel);
    if (!tierDef) {
      this.log('Perimeter defense already at maximum Stone Bastion level.', '#fbbf24');
      return false;
    }

    if (this.stats.wood < tierDef.wood || this.stats.iron < tierDef.iron) {
      this.log(`Need ${tierDef.wood}W ${tierDef.iron}Fe for ${tierDef.name}.`, '#f87171');
      return false;
    }

    this.stats.wood -= tierDef.wood;
    this.stats.iron -= tierDef.iron;
    const insertBonus =
      (tile.towerInsertLevel || 0) > 0
        ? TOWER_INSERT_TIERS.slice(0, tile.towerInsertLevel).reduce((s, ti) => s + ti.bonusHp, 0)
        : 0;
    tile.perimeterDefenseLevel = nextLevel;
    tile.perimeterMaxHealth = tierDef.maxHealth + insertBonus;
    tile.perimeterHealth = tile.perimeterMaxHealth;

    this.rebuildSettlementNetwork();
    this.recomputeCounts();
    this.spawnParticle(x, y, '#93c5fd', tierDef.name.toUpperCase(), 'TEXT');
    this.log(`Upgraded perimeter to ${tierDef.name} (${tile.perimeterMaxHealth} HP).`, '#4ade80');
    soundFX.playUpgrade();
    return true;
  }

  addOrUpgradeTowerInsert(x: number, y: number): boolean {
    const tile = this.tiles[y * GRID_SIZE + x];
    if (!tile || tile.ownerId !== PLAYER_ID || !this.isPlayerSettlementTile(tile) || !(tile.outerEdgeMask || 0)) {
      this.log('Tower Inserts can only be mounted on outer settlement perimeter hexes.', '#fbbf24');
      return false;
    }

    const currentInsert = tile.towerInsertLevel || 0;
    const nextInsert = currentInsert + 1;
    const tierDef = TOWER_INSERT_TIERS.find((ti) => ti.level === nextInsert);
    if (!tierDef) {
      this.log('Perimeter Tower Insert already at max level.', '#fbbf24');
      return false;
    }

    if (this.stats.wood < tierDef.wood || this.stats.iron < tierDef.iron) {
      this.log(`Need ${tierDef.wood}W ${tierDef.iron}Fe for ${tierDef.name}.`, '#f87171');
      return false;
    }

    this.stats.wood -= tierDef.wood;
    this.stats.iron -= tierDef.iron;
    tile.towerInsertLevel = nextInsert;
    if ((tile.perimeterDefenseLevel || 0) === 0) {
      tile.perimeterDefenseLevel = 1;
      tile.perimeterMaxHealth = PERIMETER_TIERS[0].maxHealth;
      tile.perimeterHealth = PERIMETER_TIERS[0].maxHealth;
    }
    tile.perimeterMaxHealth = (tile.perimeterMaxHealth || 120) + tierDef.bonusHp;
    tile.perimeterHealth = Math.min(
      tile.perimeterMaxHealth,
      (tile.perimeterHealth || tile.perimeterMaxHealth) + tierDef.bonusHp
    );

    this.rebuildSettlementNetwork();
    this.recomputeCounts();
    this.spawnParticle(x, y, '#fbbf24', tierDef.name.toUpperCase(), 'TEXT');
    this.log(`Mounted ${tierDef.name} on perimeter (${tierDef.damage} Arrow Dmg).`, '#4ade80');
    soundFX.playBuild();
    return true;
  }

  claimTerritory(x: number, y: number, ownerId: number, radius: number = 1) {
    const tilesToClaim: number[] = [];
    if (radius <= 1) {
      tilesToClaim.push(y * GRID_SIZE + x);
      if (radius === 1) {
        getHexNeighbors(x, y).forEach((ni) => {
          if (ni.x >= 0 && ni.x < GRID_SIZE && ni.y >= 0 && ni.y < GRID_SIZE) {
            tilesToClaim.push(ni.y * GRID_SIZE + ni.x);
          }
        });
      }
    } else {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const tx = x + dx;
          const ty = y + dy;
          if (tx >= 0 && tx < GRID_SIZE && ty >= 0 && ty < GRID_SIZE) {
            if (hexDistance({ x, y }, { x: tx, y: ty }) <= radius) {
              tilesToClaim.push(ty * GRID_SIZE + tx);
            }
          }
        }
      }
    }

    tilesToClaim.forEach((idx) => {
      if (idx >= 0 && idx < this.tiles.length) {
        const t = this.tiles[idx];
        if (t.terrain === TerrainType.VOID) return;

        if (t.terrain === TerrainType.FLAG && !t.flagClaimed) {
          return;
        }

        if (t.ownerId !== ownerId && t.structureType === StructureType.NONE) {
          t.ownerId = ownerId;
        }
      }
    });
  }

  findNearestResourceTile(
    fromX: number,
    fromY: number,
    resourceType?: ResourceType,
    maxDist: number = 25
  ): Tile | null {
    const candidates: { tile: Tile; score: number; dist: number }[] = [];

    for (const t of this.tiles) {
      if (t.resourceAmount > 0 && t.resourceType !== ResourceType.NONE && t.explored) {
        if (resourceType && t.resourceType !== resourceType) continue;
        const dst = hexDistance({ x: fromX, y: fromY }, { x: t.x, y: t.y });
        if (dst > maxDist) continue;
        const assignedCount = this.units.filter(
          (u) =>
            u.ownerId === PLAYER_ID &&
            u.unitClass === UnitClass.WORKER &&
            u.health > 0 &&
            u.assignedResourcePos?.x === t.x &&
            u.assignedResourcePos?.y === t.y
        ).length;
        const superBonus = t.isSuperMineral ? -0.6 : 0;
        const score = dst + assignedCount * 2.2 + superBonus;
        candidates.push({ tile: t, score, dist: dst });
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.score - b.score || a.dist - b.dist);

    const checkLimit = Math.min(6, candidates.length);
    for (let i = 0; i < checkLimit; i++) {
      const c = candidates[i].tile;
      if (candidates[i].dist <= 1.5) return c;
      const p = findPath(fromX, fromY, c.x, c.y, this.tiles, false, PLAYER_ID);
      if (p.length > 0) return c;
    }
    return candidates[0].tile;
  }

  getPriorityResourceType(): ResourceType | undefined {
    if (this.stats.resourcePriority === 'WOOD') return ResourceType.WOOD;
    if (this.stats.resourcePriority === 'IRON') return ResourceType.IRON;
    if (this.stats.resourcePriority === 'GOLD') return ResourceType.GOLD;
    if (this.stats.resourcePriority === 'TECH_RUSH') {
      const nextTier = CASTLE_TIERS.find((t) => t.level === this.stats.castleLevel + 1);
      if (nextTier) {
        const deficits: { res: ResourceType; need: number }[] = [
          { res: ResourceType.IRON, need: Math.max(0, nextTier.iron - this.stats.iron) * 1.4 },
          { res: ResourceType.COAL, need: Math.max(0, nextTier.coal - this.stats.coal) * 1.3 },
          { res: ResourceType.WOOD, need: Math.max(0, nextTier.wood - this.stats.wood) },
          { res: ResourceType.GOLD, need: Math.max(0, nextTier.gold - this.stats.gold) },
        ].sort((a, b) => b.need - a.need);
        if (deficits[0].need > 0) return deficits[0].res;
      }
      return this.stats.iron < 45 ? ResourceType.IRON : ResourceType.COAL;
    }
    if (this.stats.resourcePriority === 'MAX_ARMY') {
      if (this.stats.iron < 35) return ResourceType.IRON;
      if (this.stats.gold < 25) return ResourceType.GOLD;
      if (this.stats.wood < 50) return ResourceType.WOOD;
      return undefined;
    }
    if (this.stats.resourcePriority === 'FORTIFY') {
      const keepDamaged = this.stats.baseHealth < this.stats.maxBaseHealth * 0.92;
      if (this.stats.nextWaveInSeconds <= 20 || keepDamaged) {
        return this.stats.iron <= this.stats.wood * 0.65 ? ResourceType.IRON : ResourceType.WOOD;
      }
      return undefined;
    }
    return undefined;
  }

  setResourcePriority(priority: ResourcePriority) {
    this.stats.resourcePriority = priority;
    const label = RESOURCE_PRIORITY_META[priority]?.label || priority;
    this.log(`Worker allocation: ${label}.`, '#fbbf24');
    soundFX.playCommand();

    // Immediately dispatch any idle workers using the new priority
    this.sendIdleWorkersToAutoMine();

    // Re-route active auto-workers not carrying cargo yet toward the prioritized resource
    const targetRes = this.getPriorityResourceType();
    if (targetRes) {
      let rerouted = 0;
      for (const w of this.units) {
        if (
          w.ownerId === PLAYER_ID &&
          w.unitClass === UnitClass.WORKER &&
          !w.manualAssigned &&
          !w.repairTargetPos &&
          w.action !== UnitAction.IDLE &&
          w.action !== UnitAction.RETURNING &&
          w.carryAmount === 0 &&
          w.preferredResourceType !== targetRes
        ) {
          const tile = this.findNearestResourceTile(
            Math.round(w.x),
            Math.round(w.y),
            targetRes,
            32
          );
          if (tile) {
            this.sendWorkerToResource(w.id, tile.x, tile.y, false);
            rerouted++;
            if (priority === 'TECH_RUSH' || priority === 'MAX_ARMY' || priority === 'FORTIFY') {
              if (rerouted >= 2) break;
            }
          }
        }
      }
    }
  }

  sendWorkerToResource(unitId: string, tx: number, ty: number, isManual: boolean = false): boolean {
    const unit = this.units.find((u) => u.id === unitId && u.ownerId === PLAYER_ID);
    const tile = this.tiles[ty * GRID_SIZE + tx];
    if (!unit || !tile || tile.resourceType === ResourceType.NONE || tile.resourceAmount <= 0) {
      return false;
    }

    unit.repairTargetPos = undefined;
    unit.manualAssigned = isManual;
    unit.assignedResourcePos = { x: tx, y: ty };
    unit.preferredResourceType = tile.resourceType;
    unit.targetX = tx;
    unit.targetY = ty;
    unit.targetUnitId = undefined;
    unit.action = UnitAction.MOVING_TO_RESOURCE;
    unit.path = findPath(
      Math.round(unit.x),
      Math.round(unit.y),
      tx,
      ty,
      this.tiles,
      false,
      PLAYER_ID
    );
    soundFX.playCommand();
    return true;
  }

  sendIdleWorkersToAutoMine(): number {
    const idleWorkers = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.unitClass === UnitClass.WORKER &&
        u.action === UnitAction.IDLE &&
        !u.repairTargetPos
    );
    if (idleWorkers.length === 0) return 0;

    const priorityRes = this.getPriorityResourceType();
    const priorityOrder: ResourceType[] = [
      ResourceType.WOOD,
      ResourceType.IRON,
      ResourceType.COAL,
      ResourceType.GOLD,
    ];

    const activeByType: Record<number, number> = {
      [ResourceType.WOOD]: 0,
      [ResourceType.IRON]: 0,
      [ResourceType.COAL]: 0,
      [ResourceType.GOLD]: 0,
    };
    this.units.forEach((u) => {
      if (
        u.ownerId === PLAYER_ID &&
        u.unitClass === UnitClass.WORKER &&
        u.action !== UnitAction.IDLE &&
        u.preferredResourceType
      ) {
        activeByType[u.preferredResourceType] = (activeByType[u.preferredResourceType] || 0) + 1;
      }
    });

    let dispatched = 0;
    for (const w of idleWorkers) {
      let chosenType: ResourceType = priorityRes || ResourceType.WOOD;

      if (!priorityRes) {
        // Balanced mode: bias toward scarce Iron/Wood when below T2 needs, otherwise even split
        let minScore = 999;
        for (const rType of priorityOrder) {
          const count = activeByType[rType] || 0;
          const scarcityBias =
            rType === ResourceType.IRON && this.stats.iron < 30
              ? -0.6
              : rType === ResourceType.WOOD && this.stats.wood < 60
              ? -0.4
              : 0;
          const score = count + scarcityBias;
          if (score < minScore) {
            const exists = this.findNearestResourceTile(Math.round(w.x), Math.round(w.y), rType, 32);
            if (exists) {
              minScore = score;
              chosenType = rType;
            }
          }
        }
      }

      const target =
        this.findNearestResourceTile(Math.round(w.x), Math.round(w.y), chosenType, 32) ||
        this.findNearestResourceTile(Math.round(w.x), Math.round(w.y), undefined, 32);

      if (target && this.sendWorkerToResource(w.id, target.x, target.y, false)) {
        activeByType[target.resourceType] = (activeByType[target.resourceType] || 0) + 1;
        dispatched++;
      }
    }

    if (dispatched > 0) {
      this.log(`Dispatched ${dispatched} worker${dispatched > 1 ? 's' : ''} to mine.`, '#4ade80');
    }
    return dispatched;
  }

  dispatchNearestIdleWorker(tx: number, ty: number, allowReassignBusy: boolean = false): boolean {
    const idleWorkers = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.unitClass === UnitClass.WORKER &&
        u.action === UnitAction.IDLE &&
        !u.repairTargetPos
    );
    const pool =
      idleWorkers.length > 0
        ? idleWorkers
        : allowReassignBusy
        ? this.units.filter(
            (u) =>
              u.ownerId === PLAYER_ID &&
              u.unitClass === UnitClass.WORKER &&
              !(u.assignedResourcePos && u.assignedResourcePos.x === tx && u.assignedResourcePos.y === ty)
          )
        : [];
    if (pool.length === 0) return false;

    let nearest = pool[0];
    let minDst = 9999;
    for (const w of pool) {
      const d = Math.hypot(w.x - tx, w.y - ty);
      if (d < minDst) {
        minDst = d;
        nearest = w;
      }
    }
    return this.sendWorkerToResource(nearest.id, tx, ty, true);
  }

  recallWorkerToDropOff(unitId: string) {
    const unit = this.units.find((u) => u.id === unitId && u.ownerId === PLAYER_ID);
    if (!unit) return;
    unit.repairTargetPos = undefined;
    const drop = this.findNearestDropOff(unit.x, unit.y, PLAYER_ID);
    if (drop) {
      unit.action = unit.carryAmount > 0 ? UnitAction.RETURNING : UnitAction.IDLE;
      unit.path = findPath(
        Math.round(unit.x),
        Math.round(unit.y),
        drop.x,
        drop.y,
        this.tiles,
        false,
        PLAYER_ID
      );
      soundFX.playCommand();
    }
  }

  private hasEnemyThreatNear(x: number, y: number, radius: number): boolean {
    return this.units.some(
      (e) =>
        e.ownerId === AI_ID &&
        e.health > 0 &&
        hexDistance({ x, y }, { x: Math.round(e.x), y: Math.round(e.y) }) <= radius
    );
  }

  getRebuildCost(type: StructureType) {
    const def = ENTITY_DEFINITIONS.structures[type];
    if (!def) return { wood: 0, iron: 0, coal: 0, gold: 0 };
    return {
      wood: Math.ceil(def.wood * 0.5),
      iron: Math.ceil(def.iron * 0.5),
      coal: Math.ceil(def.coal * 0.5),
      gold: Math.ceil(def.gold * 0.5),
    };
  }

  canAffordRebuild(type: StructureType): boolean {
    const c = this.getRebuildCost(type);
    return (
      this.stats.wood >= c.wood &&
      this.stats.iron >= c.iron &&
      this.stats.coal >= c.coal &&
      this.stats.gold >= c.gold
    );
  }

  findNearestDamagedFriendlyStructure(x: number, y: number, checkSafe: boolean = false): Tile | null {
    let best: Tile | null = null;
    let bestD = 999;
    for (const t of this.tiles) {
      if (t.ownerId !== PLAYER_ID || t.underConstruction) {
        continue;
      }
      const isDamagedCastle =
        t.structureType === StructureType.CASTLE && this.stats.baseHealth < this.stats.maxBaseHealth;
      const isDamagedOther =
        t.structureType !== StructureType.NONE &&
        t.structureType !== StructureType.CASTLE &&
        t.structureHealth !== undefined &&
        t.structureMaxHealth !== undefined &&
        t.structureHealth < t.structureMaxHealth;
      const isDamagedPerimeter =
        (t.perimeterDefenseLevel || 0) >= 1 &&
        t.perimeterHealth !== undefined &&
        t.perimeterMaxHealth !== undefined &&
        t.perimeterHealth < t.perimeterMaxHealth;
      if (isDamagedCastle || isDamagedOther || isDamagedPerimeter) {
        if (checkSafe && this.hasEnemyThreatNear(t.x, t.y, 2.5)) continue;
        const d = Math.hypot(t.x - x, t.y - y);
        if (d < bestD) {
          bestD = d;
          best = t;
        }
      }
    }
    return best;
  }

  findNearestRebuildSite(x: number, y: number): Tile | null {
    let best: Tile | null = null;
    let bestD = 999;
    for (const t of this.tiles) {
      if (
        t.ownerId !== PLAYER_ID ||
        t.structureType !== StructureType.NONE ||
        !t.ruinedStructureType
      ) {
        continue;
      }
      if (!this.canAffordRebuild(t.ruinedStructureType)) continue;
      if (this.hasEnemyThreatNear(t.x, t.y, 3.0)) continue;
      const d = Math.hypot(t.x - x, t.y - y);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }

  sendWorkerToRepair(unitId: string, tx: number, ty: number): boolean {
    const unit = this.units.find(
      (u) => u.id === unitId && u.ownerId === PLAYER_ID && u.unitClass === UnitClass.WORKER
    );
    const tile = this.tiles[ty * GRID_SIZE + tx];
    const hasDamagedPerimeter =
      tile &&
      (tile.perimeterDefenseLevel || 0) >= 1 &&
      (tile.perimeterHealth || 0) < (tile.perimeterMaxHealth || 120);
    if (
      !unit ||
      !tile ||
      tile.ownerId !== PLAYER_ID ||
      (tile.structureType === StructureType.NONE && !tile.ruinedStructureType && !hasDamagedPerimeter)
    ) {
      return false;
    }
    unit.repairTargetPos = { x: tx, y: ty };
    unit.assignedResourcePos = undefined;
    unit.action = UnitAction.PATROLLING;
    unit.path = findPath(
      Math.round(unit.x),
      Math.round(unit.y),
      tx,
      ty,
      this.tiles,
      false,
      PLAYER_ID
    );
    this.spawnParticle(
      tx,
      ty,
      '#38bdf8',
      tile.ruinedStructureType ? 'REBUILD' : 'REPAIR',
      'TEXT'
    );
    soundFX.playCommand();
    return true;
  }

  moveUnit(
    unitId: string,
    tx: number,
    ty: number,
    targetUnitId?: string,
    marchTarget?: Coordinates,
    attackMove: boolean = false
  ) {
    const unit = this.units.find((u) => u.id === unitId);
    if (!unit) return;

    const targetTile = this.tiles[ty * GRID_SIZE + tx];
    if (
      unit.unitClass === UnitClass.WORKER &&
      targetTile &&
      targetTile.ownerId === PLAYER_ID &&
      targetTile.structureType !== StructureType.NONE &&
      !targetUnitId
    ) {
      const isDamaged =
        (targetTile.structureType === StructureType.CASTLE &&
          this.stats.baseHealth < this.stats.maxBaseHealth) ||
        (targetTile.structureHealth !== undefined &&
          targetTile.structureMaxHealth !== undefined &&
          targetTile.structureHealth < targetTile.structureMaxHealth);
      if (isDamaged) {
        this.sendWorkerToRepair(unitId, tx, ty);
        return;
      }
    }

    if (
      unit.unitClass === UnitClass.WORKER &&
      targetTile &&
      targetTile.resourceType !== ResourceType.NONE &&
      targetTile.resourceAmount > 0 &&
      !targetUnitId
    ) {
      this.sendWorkerToResource(unitId, tx, ty);
      return;
    }

    unit.targetX = tx;
    unit.targetY = ty;
    unit.targetUnitId = targetUnitId;
    unit.marchTarget = marchTarget;
    unit.attackMove = attackMove;
    unit.repairTargetPos = undefined;
    unit.action = targetUnitId ? UnitAction.ATTACKING : UnitAction.PATROLLING;

    const canCross =
      unit.unitClass === UnitClass.KNIGHT ||
      unit.unitClass === UnitClass.GRYPHON_RIDER ||
      unit.unitClass === UnitClass.DRAGON_BOSS ||
      unit.type === UnitType.HERO ||
      unit.type === UnitType.RIVAL_HERO;
    unit.path = findPath(
      Math.round(unit.x),
      Math.round(unit.y),
      tx,
      ty,
      this.tiles,
      canCross,
      unit.ownerId,
      this.stats.castleOps.gateLockdown
    );
    if (unit.ownerId === PLAYER_ID) {
      soundFX.playCommand();
    }
  }

  damageEnemyStructure(tile: Tile, damage: number) {
    if (
      tile.ownerId !== AI_ID ||
      (tile.structureType !== StructureType.ENEMY_OUTPOST &&
        tile.structureType !== StructureType.ENEMY_BARRACKS &&
        tile.structureType !== StructureType.ENEMY_FARM &&
        tile.structureType !== StructureType.ENEMY_TOWER &&
        tile.structureType !== StructureType.ENEMY_FORGE)
    ) {
      return;
    }
    const maxHp =
      tile.structureMaxHealth ||
      ENTITY_DEFINITIONS.structures[tile.structureType]?.maxHealth ||
      190;
    const currentHp = tile.structureHealth !== undefined ? tile.structureHealth : maxHp;
    const nextHp = Math.max(0, currentHp - damage);
    tile.structureHealth = nextHp;
    this.spawnParticle(tile.x, tile.y, '#fbbf24', `-${damage}`, 'TEXT');

    if (nextHp <= 0) {
      const razedType = tile.structureType;
      tile.structureType = StructureType.NONE;
      tile.ownerId = 0;
      tile.structureHealth = 0;
      this.spawnParticle(tile.x, tile.y, '#f97316', undefined, 'EXPLOSION');

      if (razedType === StructureType.ENEMY_OUTPOST) {
        this.stats.outpostsCleared++;
        this.stats.wood += 50;
        this.stats.iron += 30;
        this.stats.gold += 40;
        this.spawnParticle(tile.x, tile.y, '#fbbf24', '+50W +30Fe +40Au', 'TEXT');
        this.log('Orc Outpost razed! Looted +50W +30Fe +40Au.', '#fbbf24');
      } else if (razedType === StructureType.ENEMY_BARRACKS) {
        this.stats.wood += 40;
        this.stats.gold += 25;
        this.spawnParticle(tile.x, tile.y, '#fbbf24', 'BARRACKS RAZED!', 'TEXT');
        this.stats.victory = true;
        this.stats.phase = GamePhase.VICTORY;
        this.stats.victoryReason = 'Destroyed the Orc War Barracks in the east!';
        this.log('VICTORY! Orc War Barracks in the east destroyed!', '#fbbf24');
      } else {
        const sName = ENTITY_DEFINITIONS.structures[razedType]?.name || 'Orc Structure';
        this.stats.wood += 25;
        this.stats.gold += 20;
        this.spawnParticle(tile.x, tile.y, '#fbbf24', '+25W +20Au', 'TEXT');
        this.log(`${sName} destroyed! Looted +25W +20Au.`, '#fbbf24');
      }
      soundFX.playUpgrade();
      this.recomputeCounts();
      this.updateFogOfWar();
    }
  }

  spawnProjectile(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    type: 'ROCK' | 'ARROW' | 'MAGIC' | 'FIRE_ARROW' | 'METEOR',
    ownerId: number,
    damage: number,
    sourceUnitId?: string,
    customAoe?: number,
    ignite: boolean = false
  ) {
    const pid = this.projectileIdCounter++;
    if (sourceUnitId) {
      this.projectileSources.set(pid, sourceUnitId);
    }
    this.projectiles.push({
      id: pid,
      x: startX,
      y: startY,
      z: 0,
      startX,
      startY,
      targetX,
      targetY,
      progress: 0,
      speed:
        type === 'ROCK'
          ? 1.4
          : type === 'METEOR'
          ? 1.9
          : type === 'MAGIC'
          ? 3.1
          : 3.7,
      damage,
      ownerId,
      type,
      aoeRadius:
        customAoe ??
        (type === 'ROCK' ? 2 : type === 'METEOR' ? 1.85 : type === 'MAGIC' ? 1.15 : 0.9),
      ignite: ignite || type === 'FIRE_ARROW' || type === 'METEOR',
    });
  }

  spawnFirePatch(
    x: number,
    y: number,
    radius: number,
    durationMs: number,
    dps: number,
    ownerId: number
  ) {
    const cx = Math.max(0.5, Math.min(GRID_SIZE - 1.5, x));
    const cy = Math.max(0.5, Math.min(GRID_SIZE - 1.5, y));
    this.firePatches.push({
      id: ++this.firePatchIdCounter,
      x: cx,
      y: cy,
      radius,
      life: durationMs,
      maxLife: durationMs,
      dps,
      ownerId,
      intensity: 1,
    });
    if (this.firePatches.length > 28) {
      this.firePatches.shift();
    }
    this.stats.firePatchesCount = this.firePatches.length;
  }

  private updateFirePatches(dt: number, now: number) {
    for (let i = this.firePatches.length - 1; i >= 0; i--) {
      const fp = this.firePatches[i];
      fp.life -= dt;
      if (fp.life <= 0) {
        this.firePatches.splice(i, 1);
        continue;
      }
      if (Math.random() < 0.38) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * fp.radius * 0.7;
        this.spawnParticle(
          fp.x + Math.cos(a) * r,
          fp.y + Math.sin(a) * r,
          Math.random() < 0.5 ? '#f97316' : '#fbbf24',
          undefined,
          'FIRE'
        );
      }
      // Apply fire burn to opposing units stepping through real fire
      const tickDmg = (fp.dps * dt) / 1000;
      for (const u of this.units) {
        if (u.ownerId === fp.ownerId || u.health <= 0) continue;
        if (Math.hypot(u.x - fp.x, u.y - fp.y) <= fp.radius + 0.35) {
          u.health -= tickDmg;
          u.burnUntil = Math.max(u.burnUntil || 0, now + 2600);
          u.burnDps = Math.max(u.burnDps || 0, Math.round(fp.dps * 0.65));
          u.burnOwnerId = fp.ownerId;
        }
      }
    }
    this.stats.firePatchesCount = this.firePatches.length;
  }

  private stepCityTradeCaravans(dt: number) {
    const cities = this.stats.cities || [];
    if (cities.length <= 1) {
      this.stats.cityTradeGoldPerMin = 0;
      return;
    }

    let linkedGoldPerCycle = 0;
    let linkedWoodPerCycle = 0;
    let linkedOrePerCycle = 0;
    const contributors: CityState[] = [];

    for (const c of cities) {
      if (c.isCapital || !c.roadLinkedToCapital) continue;
      const meta = CITY_CHARTER_META[c.charter || 'TRADE_HUB'];
      const lvlBonus = 1 + (c.level - 1) * 0.25;
      const goldAmt = Math.round((meta?.tradeGoldBonus || 12) * lvlBonus);
      linkedGoldPerCycle += goldAmt;
      if (c.charter === 'TRADE_HUB') {
        linkedWoodPerCycle += Math.round(8 * lvlBonus);
      } else if (c.charter === 'MINING_COLONY') {
        linkedOrePerCycle += Math.round(10 * lvlBonus);
      }
      contributors.push(c);
    }

    this.stats.cityTradeGoldPerMin = Math.round((linkedGoldPerCycle / 12) * 60);
    if (contributors.length === 0) return;

    this.cityTradeTimer += dt;
    if (this.cityTradeTimer >= 12000) {
      this.cityTradeTimer = 0;
      this.stats.gold += linkedGoldPerCycle;
      this.stats.wood += linkedWoodPerCycle;
      if (linkedOrePerCycle > 0) {
        this.stats.iron += Math.ceil(linkedOrePerCycle * 0.6);
        this.stats.coal += Math.floor(linkedOrePerCycle * 0.4);
      }
      for (const c of contributors) {
        const meta = CITY_CHARTER_META[c.charter || 'TRADE_HUB'];
        const amt = Math.round((meta?.tradeGoldBonus || 12) * (1 + (c.level - 1) * 0.25));
        c.tradeIncomeTotal = (c.tradeIncomeTotal || 0) + amt;
        this.spawnParticle(c.x, c.y, '#fbbf24', `+${amt} CARAVAN`, 'TEXT');
      }
      soundFX.playDepositTick();
    }
  }

  addCombatEffect(
    kind: CombatVisualEffect['kind'],
    x: number,
    y: number,
    angle: number,
    color: string,
    radius: number = 9
  ) {
    const maxLife =
      kind === 'EVOLVE' ? 0.85 : kind === 'BLADE_SPIN' ? 0.45 : kind === 'BLOCK' ? 0.35 : 0.24;
    this.combatEffects.push({
      id: ++this.combatEffectIdCounter,
      kind,
      x,
      y,
      angle,
      color,
      life: maxLife,
      maxLife,
      radius,
    });
    if (this.combatEffects.length > 80) {
      this.combatEffects.shift();
    }
  }

  recordCombatEvent(
    attacker: Unit,
    defender: Unit | null,
    dmg: number,
    isCrit: boolean,
    isKill: boolean,
    isBlock: boolean,
    x: number,
    y: number,
    now: number
  ) {
    let battle = this.battleLineages.find(
      (b) =>
        now - b.lastEventAt <= 16000 &&
        hexDistance({ x: Math.round(b.x), y: Math.round(b.y) }, { x: Math.round(x), y: Math.round(y) }) <= 4.5
    );
    const battleNames = [
      'Crimson Ford',
      'Ironridge Clash',
      'Bridgewatch Skirmish',
      'Ashen Crossing',
      'Thornwall Duel',
      'Citadel Gate',
      'Sovereign Ridge',
      'Riverbend Brawl',
    ];
    if (!battle) {
      const idx = this.battleLineageCounter++;
      battle = {
        id: `bat-${idx + 1}`,
        name: battleNames[idx % battleNames.length],
        generation: 1,
        phase: 'CLASH',
        x,
        y,
        strikes: 0,
        xp: 0,
        participants: 2,
        dominantTrait: attacker.lineageTrait || this.getDefaultTraitForUnit(attacker.unitClass, attacker.type),
        startedAt: now,
        lastEventAt: now,
      };
      this.battleLineages.unshift(battle);
    }

    battle.strikes += 1;
    battle.lastEventAt = now;
    const bXp = (isKill ? 24 : isCrit ? 12 : isBlock ? 10 : 7) + Math.min(8, Math.round(dmg * 0.1));
    battle.xp += bXp;
    battle.x = battle.x * 0.7 + x * 0.3;
    battle.y = battle.y * 0.7 + y * 0.3;

    if (battle.strikes >= 18) {
      battle.phase = 'EVOLVED';
      battle.generation = 4;
    } else if (battle.strikes >= 10) {
      battle.phase = 'BREAKTHROUGH';
      battle.generation = 3;
    } else if (battle.strikes >= 4) {
      battle.phase = 'DUEL';
      battle.generation = 2;
    }

    const sanctumRank = attacker.ownerId === PLAYER_ID ? this.stats.castleOps.wings.WAR_SANCTUM || 0 : 0;
    let xpAuraMult = 1 + sanctumRank * 0.35;
    if (attacker.ownerId === PLAYER_ID) {
      const nearHero = this.getHeroUnits().some(
        (h) =>
          hexDistance({ x: Math.round(attacker.x), y: Math.round(attacker.y) }, { x: Math.round(h.x), y: Math.round(h.y) }) <=
          HERO_CONFIG.auraRadius
      );
      if (nearHero) {
        if (this.stats.hero?.stance === 'ESCORT') xpAuraMult += 0.2;
        if (this.hasHeroRelic('VETERAN_CODEX')) xpAuraMult += 0.45;
      }
    }
    const uXpGain = Math.round((isKill ? 34 : isCrit ? 14 : 9) * xpAuraMult);

    attacker.lineageId = battle.id;
    attacker.lineageName = battle.name;
    attacker.lineageGeneration = battle.generation;
    attacker.lineageXp = (attacker.lineageXp || 0) + uXpGain;
    if (!attacker.lineageTrait) {
      attacker.lineageTrait = this.getDefaultTraitForUnit(attacker.unitClass, attacker.type);
    }

    const curTier = attacker.lineageTier || 1;
    const nextThreshold = curTier === 1 ? 45 : curTier === 2 ? 110 : curTier === 3 ? 210 : 99999;
    if (curTier < 4 && attacker.lineageXp >= nextThreshold) {
      const nextTier = curTier + 1;
      attacker.lineageTier = nextTier;
      attacker.damage += 3;
      attacker.maxHealth += 25;
      attacker.health = Math.min(attacker.maxHealth, attacker.health + 25 + sanctumRank * 10);
      if (attacker.lineageTrait === 'IRON_WALL') attacker.armor += 1;
      if (attacker.lineageTrait === 'DEADEYE') attacker.range += 0.25;
      attacker.lineageAncestry = `${battle.name} G${battle.generation}`;
      const tInfo = LINEAGE_TRAIT_INFO[attacker.lineageTrait];
      this.addCombatEffect('EVOLVE', attacker.x, attacker.y, 0, tInfo.color, 13);
      this.spawnParticle(attacker.x, attacker.y, tInfo.color, `LINEAGE T${nextTier}!`, 'TEXT');
      if (attacker.ownerId === PLAYER_ID) {
        this.stats.telemetry.totalEvolutions += 1;
        if (this.stats.telemetry.firstEvolutionSec === null) {
          this.stats.telemetry.firstEvolutionSec = this.stats.elapsedSeconds;
        }
        soundFX.playEvolution();
        this.log(
          `${ENTITY_DEFINITIONS.units[attacker.unitClass]?.shortName || 'Hero'} #${attacker.unitNumber} evolved (${tInfo.label} T${nextTier}) in ${battle.name}!`,
          tInfo.color
        );
      }
    }

    if (defender && defender.health > 0 && isBlock) {
      defender.lineageId = battle.id;
      defender.lineageName = battle.name;
      defender.lineageXp = (defender.lineageXp || 0) + 8;
    }
  }

  canPlaceTrapAt(x: number, y: number, trapType: TrapType): boolean {
    if (trapType === 'NONE') return false;
    if (x < 0 || x >= GRID_SIZE || y < 0 || y >= GRID_SIZE) return false;
    const tile = this.tiles[y * GRID_SIZE + x];
    if (!tile || !tile.explored) return false;
    if (
      tile.terrain === TerrainType.VOID ||
      tile.terrain === TerrainType.WATER ||
      tile.terrain === TerrainType.BASE
    ) {
      return false;
    }
    if (tile.structureType !== StructureType.NONE || (tile.trapType && tile.trapType !== 'NONE')) {
      return false;
    }
    if (tile.ownerId === AI_ID) return false;
    if (tile.ownerId === PLAYER_ID) return true;
    const keep = this.stats.castlePos;
    return Boolean(keep && hexDistance(keep, { x, y }) <= 14);
  }

  placeTrap(x: number, y: number, trapType: TrapType): boolean {
    if (trapType === 'NONE') return false;
    const def = TRAP_DEFINITIONS[trapType];
    if (!def) return false;
    if (!this.canPlaceTrapAt(x, y, trapType)) {
      this.log('Place traps on explored open hexes near your settlement.', '#f87171');
      return false;
    }
    if (
      this.stats.wood < def.wood ||
      this.stats.iron < def.iron ||
      this.stats.coal < def.coal ||
      this.stats.gold < def.gold
    ) {
      this.log(`Need ${def.wood}W ${def.iron}Fe${def.coal ? ` ${def.coal}C` : ''} for ${def.shortName}.`, '#f87171');
      return false;
    }

    this.stats.wood -= def.wood;
    this.stats.iron -= def.iron;
    this.stats.coal -= def.coal;
    this.stats.gold -= def.gold;

    const tile = this.tiles[y * GRID_SIZE + x];
    tile.trapType = trapType;
    tile.trapArmed = true;
    tile.trapCharges = def.charges;
    tile.trapMaxCharges = def.charges;
    tile.trapRearmMs = def.rearmMs;
    tile.trapLastTrigger = 0;

    this.spawnParticle(x, y, def.color, `${def.shortName.toUpperCase()} SET`, 'TEXT');
    this.log(`Deployed ${def.name} at (${x}, ${y}).`, def.color);
    soundFX.playBuild();
    this.recomputeCounts();
    return true;
  }

  updateTraps(now: number) {
    let triggeredAny = false;
    for (const t of this.tiles) {
      if (!t.trapType || t.trapType === 'NONE') continue;
      const def = TRAP_DEFINITIONS[t.trapType];
      if (!def) continue;

      if (!t.trapArmed && (t.trapCharges || 0) > 0) {
        if (t.trapLastTrigger && now - t.trapLastTrigger >= (t.trapRearmMs || def.rearmMs) * 1.25) {
          t.trapArmed = true;
          this.spawnParticle(t.x, t.y, '#94a3b8', 'ARMED', 'SPARK');
        }
        continue;
      }

      if (!t.trapArmed || (t.trapCharges || 0) <= 0) continue;

      const victim = this.units.find(
        (u) => u.ownerId === AI_ID && u.health > 0 && Math.hypot(u.x - t.x, u.y - t.y) <= 0.95
      );
      if (!victim) continue;

      t.trapArmed = false;
      t.trapLastTrigger = now;
      t.trapCharges = Math.max(0, (t.trapCharges || 1) - 1);
      triggeredAny = true;

      soundFX.playTrapSnap();
      this.addCombatEffect(
        t.trapType === 'BLADE_TRAP' ? 'BLADE_SPIN' : 'TRAP_SNAP',
        t.x,
        t.y,
        0,
        def.color,
        t.trapType === 'FIRE_MINE' ? 14 : 11
      );
      if (t.trapType === 'FIRE_MINE') {
        this.spawnParticle(t.x, t.y, '#f97316', undefined, 'EXPLOSION');
        this.spawnFirePatch(t.x, t.y, 1.75, 5800, 14, PLAYER_ID);
        this.triggerShake(2.2);
      }

      for (const u of this.units) {
        if (u.ownerId === AI_ID && u.health > 0 && Math.hypot(u.x - t.x, u.y - t.y) <= def.aoeRadius) {
          const dmg = Math.max(4, def.damage - Math.floor(u.armor * 0.5));
          u.health -= dmg;
          u.lastHitFlashAt = now;
          if (t.trapType === 'FIRE_MINE') {
            u.burnUntil = Math.max(u.burnUntil || 0, now + 4000);
            u.burnDps = 10;
            u.burnOwnerId = PLAYER_ID;
          }
          if (def.slowMs) {
            u.slowUntil = Math.max(u.slowUntil || 0, now + def.slowMs);
          }
          this.spawnParticle(u.x, u.y, def.color, `-${dmg}`, 'TEXT');
        }
      }

      if ((t.trapCharges || 0) <= 0) {
        t.trapType = 'NONE';
        t.trapArmed = false;
      }
    }
    if (triggeredAny) {
      this.recomputeCounts();
    }
  }

  updateProjectiles(dt: number) {
    const now = performance.now();
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += (dt / 1000) * p.speed;

      if (p.ignite && Math.random() < 0.45) {
        this.spawnParticle(p.x, p.y, '#f97316', undefined, 'FIRE');
      }

      if (p.progress >= 1) {
        p.x = p.targetX;
        p.y = p.targetY;
        const srcId = this.projectileSources.get(p.id);
        const shooter = srcId ? this.units.find((su) => su.id === srcId) : undefined;
        const deadeyeBonus = shooter?.lineageTrait === 'DEADEYE' ? 1 : 0;

        if (p.type === 'ROCK' || p.type === 'METEOR') {
          this.spawnParticle(p.x, p.y, p.type === 'METEOR' ? '#f97316' : '#fbbf24', undefined, 'EXPLOSION');
          if (p.ignite || p.type === 'METEOR') {
            this.spawnFirePatch(
              p.x,
              p.y,
              p.type === 'METEOR' ? 1.65 : 1.35,
              p.type === 'METEOR' ? 5600 : 3800,
              p.type === 'METEOR' ? 14 : 9,
              p.ownerId
            );
          }
          this.triggerShake(p.type === 'METEOR' ? 2.8 : 2);
          const siegeBonus = shooter?.lineageTrait === 'SIEGE_BREAKER' ? 1.3 : 1;
          this.units.forEach((u) => {
            const dist = Math.hypot(u.x - p.x, u.y - p.y);
            if (dist <= p.aoeRadius && u.ownerId !== p.ownerId) {
              const dmg = Math.max(1, p.damage - Math.max(0, u.armor - deadeyeBonus));
              const wasAlive = u.health > 0;
              u.health -= dmg;
              u.lastHitFlashAt = now;
              if (p.ignite) {
                u.burnUntil = Math.max(u.burnUntil || 0, now + 4200);
                u.burnDps = Math.max(u.burnDps || 0, 10);
                u.burnOwnerId = p.ownerId;
              }
              const isKill = wasAlive && u.health <= 0;
              if (isKill && shooter) shooter.kills++;
              if (shooter) {
                this.recordCombatEvent(shooter, u, dmg, false, isKill, false, u.x, u.y, now);
              }
              this.spawnParticle(u.x, u.y, '#ef4444', `-${dmg}`, 'TEXT');
            }
          });
          if (
            p.ownerId === PLAYER_ID &&
            Math.hypot(p.x - this.stats.enemyCastlePos.x, p.y - this.stats.enemyCastlePos.y) <= 2.2
          ) {
            const sDmg = Math.round(p.damage * siegeBonus);
            this.stats.enemyBaseHealth = Math.max(0, this.stats.enemyBaseHealth - sDmg);
            this.spawnParticle(
              this.stats.enemyCastlePos.x,
              this.stats.enemyCastlePos.y,
              '#fbbf24',
              `-${sDmg}`,
              'TEXT'
            );
          } else if (p.ownerId === PLAYER_ID) {
            const hitStruct = this.tiles.find(
              (t) =>
                t.ownerId === AI_ID &&
                (t.structureType === StructureType.ENEMY_OUTPOST ||
                  t.structureType === StructureType.ENEMY_BARRACKS ||
                  t.structureType === StructureType.ENEMY_FARM ||
                  t.structureType === StructureType.ENEMY_TOWER ||
                  t.structureType === StructureType.ENEMY_FORGE) &&
                Math.hypot(t.x - p.x, t.y - p.y) <= 2.0
            );
            if (hitStruct) {
              this.damageEnemyStructure(hitStruct, Math.round(p.damage * siegeBonus));
            }
          }
        } else {
          let hitUnit: Unit | null = null;
          let minD = p.aoeRadius;
          for (const u of this.units) {
            if (u.ownerId !== p.ownerId && u.health > 0) {
              const dist = Math.hypot(u.x - p.x, u.y - p.y);
              if (dist <= minD) {
                minD = dist;
                hitUnit = u;
              }
            }
          }
          if (hitUnit) {
            const dmg = Math.max(1, p.damage - Math.max(0, hitUnit.armor - deadeyeBonus));
            const wasAlive = hitUnit.health > 0;
            hitUnit.health -= dmg;
            hitUnit.lastHitFlashAt = now;
            if (p.ignite) {
              hitUnit.burnUntil = Math.max(hitUnit.burnUntil || 0, now + 3600);
              hitUnit.burnDps = Math.max(hitUnit.burnDps || 0, 8);
              hitUnit.burnOwnerId = p.ownerId;
              this.spawnParticle(hitUnit.x, hitUnit.y, '#f97316', undefined, 'FIRE');
            }
            const isKill = wasAlive && hitUnit.health <= 0;
            if (isKill && shooter) {
              shooter.kills++;
            }
            if (shooter) {
              this.recordCombatEvent(shooter, hitUnit, dmg, deadeyeBonus > 0, isKill, false, hitUnit.x, hitUnit.y, now);
            }
            this.spawnParticle(hitUnit.x, hitUnit.y, p.ignite ? '#f97316' : '#fca5a5', `-${dmg}`, 'TEXT');
          } else if (
            p.ownerId === PLAYER_ID &&
            Math.hypot(p.x - this.stats.enemyCastlePos.x, p.y - this.stats.enemyCastlePos.y) <= 1.8
          ) {
            this.stats.enemyBaseHealth = Math.max(0, this.stats.enemyBaseHealth - p.damage);
            this.spawnParticle(
              this.stats.enemyCastlePos.x,
              this.stats.enemyCastlePos.y,
              '#fbbf24',
              `-${p.damage}`,
              'TEXT'
            );
          } else if (p.ownerId === PLAYER_ID) {
            const hitStruct = this.tiles.find(
              (t) =>
                t.ownerId === AI_ID &&
                (t.structureType === StructureType.ENEMY_OUTPOST ||
                  t.structureType === StructureType.ENEMY_BARRACKS ||
                  t.structureType === StructureType.ENEMY_FARM ||
                  t.structureType === StructureType.ENEMY_TOWER ||
                  t.structureType === StructureType.ENEMY_FORGE) &&
                Math.hypot(t.x - p.x, t.y - p.y) <= 1.6
            );
            if (hitStruct) {
              this.damageEnemyStructure(hitStruct, p.damage);
            }
          }
        }

        this.projectileSources.delete(p.id);
        this.projectiles.splice(i, 1);
      } else {
        const dx = p.targetX - p.startX;
        const dy = p.targetY - p.startY;
        p.x = p.startX + dx * p.progress;
        p.y = p.startY + dy * p.progress;
        p.z = Math.sin(p.progress * Math.PI) * (p.type === 'ROCK' || p.type === 'METEOR' ? 9.5 : 2.2);
      }
    }
  }

  recomputeCounts() {
    let workers = 0;
    let idleWorkers = 0;
    let military = 0;
    let supplyUsed = 0;
    let legionCount = 0;

    const groupCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0 };
    for (const u of this.units) {
      if (u.ownerId === PLAYER_ID) {
        supplyUsed += u.supplyCost;
        if (u.unitClass === UnitClass.WORKER) {
          workers++;
          if (u.action === UnitAction.IDLE) idleWorkers++;
        } else if (u.type === UnitType.MINION) {
          military++;
          if (u.inLegion) {
            const gid = Math.max(1, Math.min(3, u.legionGroupId || 1));
            if (gid === 1) legionCount++;
            groupCounts[gid] = (groupCounts[gid] || 0) + 1;
          }
        } else if (u.type === UnitType.HERO) {
          const hGid = Math.max(1, Math.min(3, u.legionGroupId || 1));
          groupCounts[hGid] = (groupCounts[hGid] || 0) + 1;
        }
      }
    }
    this.stats.workerCount = workers;
    this.stats.idleWorkerCount = idleWorkers;
    this.stats.militaryCount = military;
    this.stats.supplyUsed = supplyUsed;
    this.stats.legionCount = legionCount;

    const legionGroups: LegionGroupSummary[] = [];
    for (const gid of [1, 2, 3]) {
      const cnt = groupCounts[gid] || 0;
      if (cnt > 0 || gid === 1) {
        const leader = this.getLegionLeader(gid);
        legionGroups.push({
          id: gid,
          name: gid === 1 ? 'Hero Legion' : gid === 2 ? 'Legion II' : 'Legion III',
          count: cnt,
          leaderId: leader?.id,
          anchor: leader ? { x: Math.round(leader.x), y: Math.round(leader.y) } : undefined,
        });
      }
    }
    this.stats.legionGroups = legionGroups;

    let towers = 0;
    let depots = 0;
    let workshops = 0;
    let barracks = 0;
    let lumberMills = 0;
    let blacksmiths = 0;
    let stables = 0;
    let walls = 0;
    let perimeterTiles = 0;
    let towerInserts = 0;
    let trapCount = 0;
    let enemyBarracks = 0;
    for (const t of this.tiles) {
      if (t.trapType && t.trapType !== 'NONE') trapCount++;
      if (t.ownerId === PLAYER_ID) {
        if ((t.perimeterDefenseLevel || 0) > 0 && (t.perimeterHealth || 0) > 0) perimeterTiles++;
        if ((t.towerInsertLevel || 0) > 0) towerInserts++;
        if (!t.underConstruction) {
          if (t.structureType === StructureType.TOWER) towers++;
          if (t.structureType === StructureType.STORAGE_DEPOT) depots++;
          if (t.structureType === StructureType.WORKSHOP) workshops++;
          if (t.structureType === StructureType.BARRACKS) barracks++;
          if (t.structureType === StructureType.LUMBER_MILL) lumberMills++;
          if (t.structureType === StructureType.BLACKSMITH) blacksmiths++;
          if (t.structureType === StructureType.STABLES) stables++;
          if (t.structureType === StructureType.STONE_WALL) walls++;
        }
      } else if (t.ownerId === AI_ID && t.structureType === StructureType.ENEMY_BARRACKS && (t.structureHealth ?? 1) > 0) {
        enemyBarracks++;
      }
    }
    this.stats.towerCount = towers;
    this.stats.depotCount = depots;
    this.stats.workshopCount = workshops;
    this.stats.barracksCount = barracks;
    this.stats.lumberMillCount = lumberMills;
    this.stats.blacksmithCount = blacksmiths;
    this.stats.stablesCount = stables;
    this.stats.wallCount = walls;
    this.stats.perimeterTileCount = perimeterTiles;
    this.stats.towerInsertCount = towerInserts;
    this.stats.trapCount = trapCount;
    this.stats.enemyBarracksRemaining = enemyBarracks;
    this.stats.enemyBarracksTotal = Math.max(this.stats.enemyBarracksTotal || 1, enemyBarracks || 1);

    const cityCount = Math.max(
      this.stats.cities?.length || 0,
      this.stats.castlePos ? 1 : 0
    );
    const castleSupply = cityCount * ENTITY_DEFINITIONS.structures[StructureType.CASTLE].supplyProvided;
    const depotSupply = ENTITY_DEFINITIONS.structures[StructureType.STORAGE_DEPOT].supplyProvided;
    const stablesSupply = ENTITY_DEFINITIONS.structures[StructureType.STABLES].supplyProvided;
    this.stats.supplyMax = castleSupply + depots * depotSupply + stables * stablesSupply;

    const granaryRank = this.stats.castleOps.wings.GRAND_GRANARY || 0;
    const docHarvestMult = this.getDoctrineModifiers().harvestMult;
    this.stats.harvestSpeedBonus =
      (1 +
        (this.stats.castleLevel - 1) * 0.15 +
        this.stats.upgrades.HARVEST_YIELD * 0.25 +
        granaryRank * 0.15) *
      docHarvestMult;

    const now = performance.now();
    this.battleLineages = this.battleLineages.filter((b) => now - b.lastEventAt <= 22000);
    this.stats.activeBattles = this.battleLineages.slice(0, 4);
  }

  update(rawDt: number) {
    const dt = Math.min(rawDt, 50) * 0.8;
    const now = performance.now();

    // Tick the daemon subsystem scheduler
    this.daemons.tick(dt, now);

    for (let i = this.combatEffects.length - 1; i >= 0; i--) {
      const fx = this.combatEffects[i];
      fx.life -= dt / 1000;
      if (fx.life <= 0) {
        this.combatEffects.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * (dt / 16);
      p.y += p.vy * (dt / 16);
      p.life -= dt / 1000;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        this.particlePool.push(p);
      }
    }

    if (this.stats.phase !== GamePhase.PLAYING) return;
    if (this.stats.gameOver || this.stats.victory) return;

    this.elapsedPlayTime += dt;
    this.stats.elapsedSeconds = Math.floor(this.elapsedPlayTime / 1000);

    // Castle Wing passive timers: Grand Granary Keep regen + Royal Foundry minting
    const granaryRank = this.stats.castleOps.wings.GRAND_GRANARY || 0;
    if (granaryRank > 0) {
      this.granaryRegenTimer += dt;
      if (this.granaryRegenTimer >= 2000) {
        this.granaryRegenTimer = 0;
        if (this.stats.baseHealth < this.stats.maxBaseHealth) {
          this.stats.baseHealth = Math.min(this.stats.maxBaseHealth, this.stats.baseHealth + granaryRank * 2);
        }
      }
    }
    const foundryRank = this.stats.castleOps.wings.ROYAL_FOUNDRY || 0;
    if (foundryRank > 0) {
      this.foundryMintTimer += dt;
      if (this.foundryMintTimer >= 10000) {
        this.foundryMintTimer = 0;
        const mintGold = foundryRank * 4;
        this.stats.gold += mintGold;
        if (this.stats.castlePos) {
          this.spawnParticle(this.stats.castlePos.x, this.stats.castlePos.y, '#fbbf24', `+${mintGold} MINT`, 'TEXT');
        }
      }
    }

    const legionDrillRank = this.stats.upgrades.LEGION_DRILL || 0;
    if (legionDrillRank > 0 && this.legionAbilityLastUse > 0) {
      const cd = legionDrillRank >= 2 ? 12000 : 16000;
      this.stats.legionAbilityCooldownMs = Math.max(0, cd - (now - this.legionAbilityLastUse));
    } else {
      this.stats.legionAbilityCooldownMs = 0;
    }

    if (this.warCryLastUse > 0) {
      this.stats.warCryCooldownMs = Math.max(0, 18000 - (now - this.warCryLastUse));
    } else {
      this.stats.warCryCooldownMs = 0;
    }

    if (this.stats.shake > 0) {
      this.stats.shake = Math.max(0, this.stats.shake - dt * 0.04);
    }

    this.updateHeroStaminaAndAuras(dt, now);

    // Advance construction progress on buildings
    this.updateConstruction(dt);

    // Structured Orc Assault Countdown
    this.waveTimer += dt;
    this.stats.nextWaveInSeconds = Math.max(
      0,
      Math.ceil((WAVE_CONFIG.intervalMs - this.waveTimer) / 1000)
    );
    if (
      this.stats.nextWaveInSeconds > 0 &&
      this.stats.nextWaveInSeconds <= 5 &&
      this.stats.nextWaveInSeconds !== this.lastRaidTickSec
    ) {
      this.lastRaidTickSec = this.stats.nextWaveInSeconds;
      soundFX.playRaidTick(this.stats.nextWaveInSeconds <= 3);
    }
    if (this.waveTimer >= WAVE_CONFIG.intervalMs) {
      this.waveTimer = 0;
      this.lastRaidTickSec = -1;
      this.orcAI.launchStructuredAssault(this);
    }

    // Check Wave-Survival Victory if Wave 5 cleared and no Orc warriors left (excluding neutral Flag Dragon Guardians)
    if (
      this.stats.waveCount >= WAVE_CONFIG.victoryWaveMilestone &&
      this.units.filter((u) => u.ownerId === AI_ID && u.unitClass !== UnitClass.ORC_PEON && !u.isBoss).length === 0
    ) {
      this.stats.victory = true;
      this.stats.phase = GamePhase.VICTORY;
      this.stats.victoryReason = `Repelled all ${WAVE_CONFIG.victoryWaveMilestone} Orc Warband Assaults!`;
      this.log('VICTORY! All Orc waves defeated!', '#fbbf24');
      soundFX.playUpgrade();
      return;
    }

    this.updateStructures(now);
    this.updateTraps(now);
    this.updateFirePatches(dt, now);
    this.stepCityTradeCaravans(dt);
    this.updateMinions(dt);
    this.updateProjectiles(dt);
    this.stepFlagOutpostsAndGuardians(now, dt);

    // Native Leader-Following escort tick (~260ms) for both Human Hero Legion & Orc Warlord packs
    this.leaderFollowTimer += dt;
    if (this.leaderFollowTimer >= 260) {
      this.leaderFollowTimer = 0;
      this.updateLeaderFollowers();
    }

    // Combat & Unit Movement
    for (let i = this.units.length - 1; i >= 0; i--) {
      const unit = this.units[i];

      const stepDx = unit.x - unit.lastPos.x;
      const stepDy = unit.y - unit.lastPos.y;
      if (Math.hypot(stepDx, stepDy) > 0.006) {
        unit.moveDx = stepDx;
        unit.moveDy = stepDy;
        if (Math.abs(stepDx) > 0.004) {
          unit.facing = stepDx > 0 ? 1 : -1;
        }
        unit.animFrame = (unit.animFrame + dt * 0.0068) % 4;
        if (Math.random() < 0.025) {
          this.spawnParticle(unit.x, unit.y, 'rgba(148,163,184,0.45)', undefined, 'DUST');
        }
      } else if (unit.action === UnitAction.HARVESTING) {
        if (unit.assignedResourcePos) {
          unit.moveDx = unit.assignedResourcePos.x - unit.x;
          unit.moveDy = unit.assignedResourcePos.y - unit.y;
          if (Math.abs(unit.moveDx) > 0.05) {
            unit.facing = unit.moveDx > 0 ? 1 : -1;
          }
        }
        unit.animFrame = (unit.animFrame + dt * 0.0104) % 4;
      }
      unit.lastPos = { x: unit.x, y: unit.y };

      const isWorker = unit.unitClass === UnitClass.WORKER;
      const tacticBonus = this.getHeroTacticBonusesForUnit(unit, now);

      // Apply ongoing burn DoT
      if (unit.burnUntil && unit.burnUntil > now && unit.health > 0) {
        const burnDmg = ((unit.burnDps || 8) * dt) / 1000;
        unit.health -= burnDmg;
        if (Math.random() < 0.14) {
          this.spawnParticle(unit.x, unit.y, '#f97316', undefined, 'FIRE');
        }
      }

      // Passive Warlord Legion Tactic combat regeneration
      if (tacticBonus.combatRegenPerSec > 0 && unit.health > 0 && unit.health < unit.maxHealth) {
        unit.health = Math.min(unit.maxHealth, unit.health + (tacticBonus.combatRegenPerSec * dt) / 1000);
      }

      // Prime Charge strike when Knights / Heroes / Vanguard-led squads cover ground
      if (
        unit.ownerId === PLAYER_ID &&
        !isWorker &&
        Math.hypot(stepDx, stepDy) > 0.012 &&
        (unit.unitClass === UnitClass.KNIGHT || unit.type === UnitType.HERO || tacticBonus.chargeBonus) &&
        !unit.chargeReady &&
        now - (unit.lastChargeAt || 0) > 6500
      ) {
        unit.chargeReady = true;
      }

      const enemies = this.units.filter((u) => u.ownerId !== unit.ownerId && u.health > 0);
      let engaged = false;

      let bestTarget: Unit | null = null;
      let minDist = 999;
      if (unit.health > 0) {
        for (const enemy of enemies) {
          const dist = hexDistance(
            { x: Math.round(unit.x), y: Math.round(unit.y) },
            { x: Math.round(enemy.x), y: Math.round(enemy.y) }
          );
          // Workers fight back only if enemy is right next to them (<= 1.4)
          const effectiveRange = isWorker ? 1.4 : unit.range + 0.5;
          if (dist <= effectiveRange && dist < minDist) {
            minDist = dist;
            bestTarget = enemy;
          }
        }
      }

      // Enemy units breach settlement perimeter defenses first, then siege inner structures/Keep
      if (unit.health > 0 && unit.ownerId === AI_ID && !bestTarget) {
        const adjPerimeter = this.tiles.find(
          (t) =>
            t.ownerId === PLAYER_ID &&
            (t.perimeterDefenseLevel || 0) >= 1 &&
            (t.perimeterHealth || 0) > 0 &&
            (t.outerEdgeMask || 0) > 0 &&
            hexDistance({ x: Math.round(unit.x), y: Math.round(unit.y) }, { x: t.x, y: t.y }) <= 1.55
        );
        if (adjPerimeter) {
          engaged = true;
          if (now - unit.lastActionTime > 1150 * 1.25) {
            unit.lastActionTime = now;
            const platingResist = 1 - Math.min(0.45, (this.stats.upgrades.SOVEREIGN_PLATING || 0) * 0.12);
            const lockdownResist = this.stats.castleOps.gateLockdown ? 0.5 : 1;
            const wallResist = (adjPerimeter.perimeterDefenseLevel || 1) >= 3 ? 0.6 : (adjPerimeter.perimeterDefenseLevel || 1) === 2 ? 0.85 : 1;
            const dmg = Math.max(2, Math.round(unit.damage * 0.75 * wallResist * platingResist * lockdownResist));
            adjPerimeter.perimeterHealth = Math.max(0, (adjPerimeter.perimeterHealth || 0) - dmg);
            this.spawnParticle(adjPerimeter.x, adjPerimeter.y, '#fca5a5', `-${dmg}`, 'TEXT');
            this.spawnParticle(adjPerimeter.x, adjPerimeter.y, '#fbbf24', undefined, 'SPARK');
            if ((adjPerimeter.perimeterHealth || 0) <= 0) {
              adjPerimeter.perimeterDefenseLevel = 0;
              adjPerimeter.towerInsertLevel = 0;
              this.spawnParticle(adjPerimeter.x, adjPerimeter.y, '#f97316', 'BREACHED!', 'TEXT');
              this.log('Orcs breached a perimeter defense!', '#f87171');
              this.rebuildSettlementNetwork();
              this.recomputeCounts();
            }
          }
        } else {
          const nearCity = (this.stats.cities || []).find(
            (c) => hexDistance({ x: Math.round(unit.x), y: Math.round(unit.y) }, { x: c.x, y: c.y }) <= 2
          );
          if (nearCity) {
            engaged = true;
            if (now - unit.lastActionTime > 1200 * 1.25) {
              unit.lastActionTime = now;
              const platingResist = 1 - Math.min(0.45, (this.stats.upgrades.SOVEREIGN_PLATING || 0) * 0.12);
              const bastionMult = this.stats.castleOps.fortificationScore >= 25 ? 0.85 : 1;
              const dmg = Math.max(3, Math.round(unit.damage * 0.7 * platingResist * bastionMult));
              nearCity.health = Math.max(0, nearCity.health - dmg);
              this.spawnParticle(nearCity.x, nearCity.y, '#ef4444', `-${dmg}`, 'TEXT');
              if (nearCity.health <= 0) {
                const cTile = this.tiles[nearCity.y * GRID_SIZE + nearCity.x];
                if (cTile) {
                  cTile.structureType = StructureType.NONE;
                  cTile.structureHealth = 0;
                }
                this.stats.cities = this.stats.cities.filter((c) => c.id !== nearCity.id);
                this.spawnParticle(nearCity.x, nearCity.y, '#ef4444', `${nearCity.name.toUpperCase()} FELL!`, 'TEXT');
                this.log(`${nearCity.name} fell to the Orc siege!`, '#ef4444');
                if (this.stats.cities.length > 0) {
                  if (nearCity.isCapital) {
                    const nextCap = [...this.stats.cities].sort((a, b) => b.level - a.level)[0];
                    nextCap.isCapital = true;
                    this.stats.activeCityId = nextCap.id;
                    this.log(`${nextCap.name} elevated to Sovereign Capital!`, '#fbbf24');
                  }
                } else {
                  this.stats.baseHealth = 0;
                }
                this.rebuildSettlementNetwork();
                this.recomputeCounts();
              }
              this.syncCastleSummaryStats();
            }
          } else {
            // Attack adjacent player structure
            const adjStruct = this.tiles.find(
              (t) =>
                t.ownerId === PLAYER_ID &&
                t.structureType !== StructureType.NONE &&
                t.structureType !== StructureType.CASTLE &&
                (t.structureHealth || 0) > 0 &&
                hexDistance({ x: Math.round(unit.x), y: Math.round(unit.y) }, { x: t.x, y: t.y }) <= 1.5
            );
          if (adjStruct) {
            engaged = true;
            if (now - unit.lastActionTime > 1200 * 1.25) {
              unit.lastActionTime = now;
              const isLinkedWall = adjStruct.structureType === StructureType.STONE_WALL && (adjStruct.wallLinkMask || 0) > 0;
              const lockMult = adjStruct.structureType === StructureType.STONE_WALL && this.stats.castleOps.gateLockdown ? 0.5 : 1;
              const wallLinkMult = isLinkedWall ? 0.75 : 1;
              const dmg = Math.max(2, Math.round(unit.damage * 0.8 * wallLinkMult * lockMult));
              adjStruct.structureHealth = Math.max(0, (adjStruct.structureHealth || 100) - dmg);
              this.spawnParticle(adjStruct.x, adjStruct.y, '#ef4444', `-${dmg}`, 'TEXT');
              if (adjStruct.structureHealth <= 0) {
                const sName = ENTITY_DEFINITIONS.structures[adjStruct.structureType]?.name || 'Structure';
                adjStruct.ruinedStructureType = adjStruct.structureType;
                adjStruct.structureType = StructureType.NONE;
                adjStruct.underConstruction = false;
                this.spawnParticle(adjStruct.x, adjStruct.y, '#64748b', undefined, 'EXPLOSION');
                this.log(`Orcs destroyed your ${sName}! Idle workers can rebuild at 50% cost.`, '#ef4444');
                this.rebuildSettlementNetwork();
                this.recomputeCounts();
              }
            }
          }
          }
        }
      }

      // Player military units siege Enemy Orc Keep, Barracks, or Outposts
      if (unit.health > 0 && unit.ownerId === PLAYER_ID && !isWorker && !bestTarget) {
        const heroSiegeRelicMult = this.hasHeroRelic('SIEGE_SIGIL') ? 1.25 : 1;
        const distKeep = hexDistance(
          { x: Math.round(unit.x), y: Math.round(unit.y) },
          this.stats.enemyCastlePos
        );
        if (distKeep <= Math.max(2, unit.range)) {
          engaged = true;
          if (now - unit.lastActionTime > 1050 * 1.25) {
            unit.lastActionTime = now;
            const siegeBonus = (unit.lineageTrait === 'SIEGE_BREAKER' ? 1.3 : 1) * heroSiegeRelicMult * tacticBonus.siegeMult;
            const fireBurn = tacticBonus.fireBurnDps > 0;
            if (unit.unitClass === UnitClass.ARCHER) {
              this.spawnProjectile(
                unit.x,
                unit.y,
                this.stats.enemyCastlePos.x,
                this.stats.enemyCastlePos.y,
                fireBurn ? 'FIRE_ARROW' : 'ARROW',
                PLAYER_ID,
                Math.round(unit.damage * siegeBonus),
                unit.id,
                undefined,
                fireBurn
              );
            } else if (unit.unitClass === UnitClass.CATAPULT) {
              const catIgnite = this.stats.castleLevel >= 3 || fireBurn;
              this.spawnProjectile(
                unit.x,
                unit.y,
                this.stats.enemyCastlePos.x,
                this.stats.enemyCastlePos.y,
                'ROCK',
                PLAYER_ID,
                Math.round(unit.damage * siegeBonus),
                unit.id,
                undefined,
                catIgnite
              );
            } else {
              const sDmg = Math.round(unit.damage * siegeBonus);
              this.stats.enemyBaseHealth = Math.max(0, this.stats.enemyBaseHealth - sDmg);
              this.spawnParticle(
                this.stats.enemyCastlePos.x,
                this.stats.enemyCastlePos.y,
                '#fbbf24',
                `-${sDmg}`,
                'TEXT'
              );
            }
          }
        } else {
          const adjEnemyStruct = this.tiles.find(
            (t) =>
              t.ownerId === AI_ID &&
              (t.structureType === StructureType.ENEMY_OUTPOST ||
                t.structureType === StructureType.ENEMY_BARRACKS ||
                t.structureType === StructureType.ENEMY_FARM ||
                t.structureType === StructureType.ENEMY_TOWER ||
                t.structureType === StructureType.ENEMY_FORGE) &&
              hexDistance({ x: Math.round(unit.x), y: Math.round(unit.y) }, { x: t.x, y: t.y }) <=
                Math.max(1.8, unit.range)
          );
          if (adjEnemyStruct) {
            engaged = true;
            if (now - unit.lastActionTime > 1050 * 1.25) {
              unit.lastActionTime = now;
              const siegeBonus = (unit.lineageTrait === 'SIEGE_BREAKER' ? 1.3 : 1) * heroSiegeRelicMult * tacticBonus.siegeMult;
              const fireBurn = tacticBonus.fireBurnDps > 0;
              if (unit.unitClass === UnitClass.ARCHER) {
                this.spawnProjectile(
                  unit.x,
                  unit.y,
                  adjEnemyStruct.x,
                  adjEnemyStruct.y,
                  fireBurn ? 'FIRE_ARROW' : 'ARROW',
                  PLAYER_ID,
                  Math.round(unit.damage * siegeBonus),
                  unit.id,
                  undefined,
                  fireBurn
                );
              } else if (unit.unitClass === UnitClass.CATAPULT) {
                const catIgnite = this.stats.castleLevel >= 3 || fireBurn;
                this.spawnProjectile(
                  unit.x,
                  unit.y,
                  adjEnemyStruct.x,
                  adjEnemyStruct.y,
                  'ROCK',
                  PLAYER_ID,
                  Math.round(unit.damage * siegeBonus),
                  unit.id,
                  undefined,
                  catIgnite
                );
              } else {
                this.damageEnemyStructure(adjEnemyStruct, Math.round(unit.damage * siegeBonus));
              }
            }
          }
        }
      }

      // Auto-engage nearby enemies: 3-hex automatic aggro radius when idle, 4.5-6.5 hexes along march/Attack-Move
      if (
        unit.health > 0 &&
        unit.ownerId === PLAYER_ID &&
        !isWorker &&
        !bestTarget &&
        !engaged &&
        this.stats.tacticalStance !== TacticalStance.HOLD &&
        now >= unit.nextTick
      ) {
        const isMarching = unit.path.length > 0 || Boolean(unit.marchTarget) || Boolean(unit.attackMove);
        const isHeroGuard = unit.type === UnitType.HERO && this.stats.hero?.stance === 'GUARD';
        unit.nextTick = now + 380;
        let interceptEnemy: Unit | null = null;
        let interceptDist = isHeroGuard ? 1.8 : unit.attackMove ? 6.5 : isMarching ? 4.5 : 3.2;

        for (const enemy of enemies) {
          const eTile = this.tiles[Math.round(enemy.y) * GRID_SIZE + Math.round(enemy.x)];
          if (isMarching && (!eTile || !eTile.visible)) continue;
          const d = hexDistance(
            { x: Math.round(unit.x), y: Math.round(unit.y) },
            { x: Math.round(enemy.x), y: Math.round(enemy.y) }
          );
          if (d <= interceptDist) {
            interceptDist = d;
            interceptEnemy = enemy;
          }
        }

        // Also defend nearby friendly structures being attacked within 4.5 hexes
        if (!interceptEnemy && !isMarching && !isHeroGuard) {
          const nearThreatToBuilding = enemies.find((enemy) => {
            const dUnit = hexDistance(
              { x: Math.round(unit.x), y: Math.round(unit.y) },
              { x: Math.round(enemy.x), y: Math.round(enemy.y) }
            );
            if (dUnit > 4.5) return false;
            return this.tiles.some(
              (t) =>
                t.ownerId === PLAYER_ID &&
                t.structureType !== StructureType.NONE &&
                hexDistance({ x: t.x, y: t.y }, { x: Math.round(enemy.x), y: Math.round(enemy.y) }) <= 2.2
            );
          });
          if (nearThreatToBuilding) {
            interceptEnemy = nearThreatToBuilding;
            interceptDist = hexDistance(
              { x: Math.round(unit.x), y: Math.round(unit.y) },
              { x: Math.round(nearThreatToBuilding.x), y: Math.round(nearThreatToBuilding.y) }
            );
          }
        }

        if (interceptEnemy && interceptDist > unit.range + 0.3) {
          this.moveUnit(
            unit.id,
            Math.round(interceptEnemy.x),
            Math.round(interceptEnemy.y),
            interceptEnemy.id,
            unit.marchTarget,
            isMarching ? unit.attackMove : true
          );
          if (unit.type === UnitType.HERO && this.stats.legionFormed && !isMarching) {
            this.stats.legionFacingDir = getHexDirectionIndex(
              interceptEnemy.x - unit.x,
              interceptEnemy.y - unit.y
            );
          }
        } else if (!interceptEnemy && unit.attackMove) {
          // In Attack-Move mode, also seek out nearby visible Enemy structures along the march
          const nearEnemyStruct = this.tiles.find(
            (t) =>
              t.visible &&
              t.ownerId === AI_ID &&
              t.structureType !== StructureType.NONE &&
              hexDistance({ x: Math.round(unit.x), y: Math.round(unit.y) }, { x: t.x, y: t.y }) <= 5.5
          );
          if (nearEnemyStruct && unit.path.length === 0) {
            this.moveUnit(
              unit.id,
              nearEnemyStruct.x,
              nearEnemyStruct.y,
              undefined,
              unit.marchTarget,
              true
            );
          } else if (unit.path.length === 0 && unit.marchTarget) {
            const distToMarch = hexDistance(
              { x: Math.round(unit.x), y: Math.round(unit.y) },
              unit.marchTarget
            );
            if (distToMarch > 1.2) {
              this.moveUnit(
                unit.id,
                unit.marchTarget.x,
                unit.marchTarget.y,
                undefined,
                unit.marchTarget,
                unit.attackMove
              );
            } else {
              unit.marchTarget = undefined;
              unit.attackMove = false;
            }
          }
        } else if (!interceptEnemy && unit.path.length === 0 && unit.marchTarget) {
          const distToMarch = hexDistance(
            { x: Math.round(unit.x), y: Math.round(unit.y) },
            unit.marchTarget
          );
          if (distToMarch > 1.2) {
            this.moveUnit(
              unit.id,
              unit.marchTarget.x,
              unit.marchTarget.y,
              undefined,
              unit.marchTarget,
              unit.attackMove
            );
          } else {
            unit.marchTarget = undefined;
            unit.attackMove = false;
          }
        }
      }

      const heroUnit = this.getHeroUnit(unit.heroId) || this.getHeroUnit();
      const hasVanguardAura =
        unit.ownerId === PLAYER_ID &&
        unit.unitClass !== UnitClass.WORKER &&
        unit.inLegion &&
        legionDrillRank > 0 &&
        heroUnit &&
        hexDistance(
          { x: Math.round(unit.x), y: Math.round(unit.y) },
          { x: Math.round(heroUnit.x), y: Math.round(heroUnit.y) }
        ) <= 3.5;
      const isCharged = (unit.lastPounceTime || 0) > now;
      const hasBloodlust = (unit.bloodlustUntil || 0) > now;
      const hasBlacksmithAura =
        unit.ownerId === PLAYER_ID &&
        this.stats.blacksmithCount > 0 &&
        this.tiles.some(
          (t) =>
            t.ownerId === PLAYER_ID &&
            t.structureType === StructureType.BLACKSMITH &&
            !t.underConstruction &&
            hexDistance({ x: Math.round(unit.x), y: Math.round(unit.y) }, { x: t.x, y: t.y }) <= 4
        );
      const cavalrySpeedMult =
        unit.ownerId === PLAYER_ID && unit.unitClass === UnitClass.KNIGHT && this.stats.stablesCount > 0
          ? 1.2
          : 1;
      const nearHeroArmyAura =
        unit.ownerId === PLAYER_ID &&
        unit.unitClass !== UnitClass.WORKER &&
        heroUnit &&
        heroUnit.health > 0 &&
        hexDistance(
          { x: Math.round(unit.x), y: Math.round(unit.y) },
          { x: Math.round(heroUnit.x), y: Math.round(heroUnit.y) }
        ) <= HERO_CONFIG.auraRadius;
      const heroEscortAttackMult = nearHeroArmyAura
        ? (this.stats.hero?.stance === 'ESCORT' ? 1.15 : 1.0) *
          (this.hasHeroBuff('VALOR', now) ? 1.2 : 1.0)
        : 1.0;
      const heroAegisAuraArmor =
        nearHeroArmyAura && this.hasHeroBuff('AEGIS', now) ? 1 : 0;
      const cadenceMult =
        (hasVanguardAura ? 1 + 0.15 * legionDrillRank : 1) *
        (isCharged ? 1.25 : 1) *
        (hasBloodlust ? 1.25 : 1);
      const auraArmorBonus =
        (hasVanguardAura ? legionDrillRank : 0) +
        (hasBlacksmithAura ? 1 : 0) +
        heroAegisAuraArmor;

      const atkFormBonus = this.getUnitLegionFormationBonus(unit);
      if (unit.health > 0 && bestTarget) {
        engaged = true;
        const projHeroMult =
          (unit.ownerId === PLAYER_ID ? heroEscortAttackMult : 1) *
          atkFormBonus.atkMult *
          tacticBonus.atkMult;
        if (unit.unitClass === UnitClass.CATAPULT) {
          if (now - unit.lastActionTime > (2600 * 1.25) / cadenceMult) {
            unit.lastActionTime = now;
            const catIgnite = (unit.ownerId === PLAYER_ID && this.stats.castleLevel >= 3) || tacticBonus.fireBurnDps > 0;
            this.spawnProjectile(
              unit.x,
              unit.y,
              bestTarget.x,
              bestTarget.y,
              'ROCK',
              unit.ownerId,
              Math.round(unit.damage * (hasBloodlust ? 1.3 : 1) * projHeroMult),
              unit.id,
              undefined,
              catIgnite
            );
          }
        } else if (unit.unitClass === UnitClass.DRAGON_BOSS) {
          const fireCd = (unit.bossPhase === 'SWOOP' ? 820 : unit.bossPhase === 'ENRAGED' ? 980 : 1200) * 1.25;
          if (now - unit.lastActionTime > fireCd) {
            unit.lastActionTime = now;
            this.spawnProjectile(
              unit.x,
              unit.y,
              bestTarget.x,
              bestTarget.y,
              unit.bossPhase === 'SWOOP' ? 'METEOR' : 'MAGIC',
              unit.ownerId,
              unit.damage,
              unit.id,
              unit.bossPhase === 'SWOOP' ? 1.45 : 1.15,
              true
            );
          }
        } else if (
          unit.unitClass === UnitClass.ARCHER ||
          unit.unitClass === UnitClass.ORC_SHAMAN ||
          unit.unitClass === UnitClass.GRYPHON_RIDER
        ) {
          if (now - unit.lastActionTime > (1100 * 1.25) / cadenceMult) {
            unit.lastActionTime = now;
            const attackerTile = this.tiles[Math.round(unit.y) * GRID_SIZE + Math.round(unit.x)];
            const targetTile = this.tiles[Math.round(bestTarget.y) * GRID_SIZE + Math.round(bestTarget.x)];
            const highGroundMult =
              attackerTile && targetTile && attackerTile.z > targetTile.z ? 1.2 : 1;
            const isFireArrow = tacticBonus.fireBurnDps > 0 && unit.unitClass === UnitClass.ARCHER;
            const pType =
              unit.unitClass === UnitClass.GRYPHON_RIDER
                ? 'MAGIC'
                : isFireArrow
                ? 'FIRE_ARROW'
                : 'ARROW';
            this.spawnProjectile(
              unit.x,
              unit.y,
              bestTarget.x,
              bestTarget.y,
              pType,
              unit.ownerId,
              Math.round(unit.damage * highGroundMult * (hasBloodlust ? 1.3 : 1) * projHeroMult),
              unit.id,
              undefined,
              isFireArrow
            );
          }
        } else if (minDist <= (isWorker ? 1.4 : unit.range + 0.4)) {
          if (now - unit.lastActionTime > (950 * 1.25) / cadenceMult) {
            unit.lastActionTime = now;
            const defFormBonus = this.getUnitLegionFormationBonus(bestTarget);
            const defTacticBonus = this.getHeroTacticBonusesForUnit(bestTarget, now);
            const targetAuraArmor =
              bestTarget.ownerId === PLAYER_ID &&
              bestTarget.inLegion &&
              legionDrillRank > 0 &&
              heroUnit &&
              hexDistance(
                { x: Math.round(bestTarget.x), y: Math.round(bestTarget.y) },
                { x: Math.round(heroUnit.x), y: Math.round(heroUnit.y) }
              ) <= 3.5
                ? legionDrillRank
                : 0;
            const targetBastionArmor =
              bestTarget.ownerId === PLAYER_ID &&
              this.stats.castleOps.fortificationScore >= 25 &&
              this.stats.castlePos &&
              hexDistance(
                { x: Math.round(bestTarget.x), y: Math.round(bestTarget.y) },
                this.stats.castlePos
              ) <= 5
                ? 1
                : 0;
            const attackerTile = this.tiles[Math.round(unit.y) * GRID_SIZE + Math.round(unit.x)];
            const defenderTile = this.tiles[Math.round(bestTarget.y) * GRID_SIZE + Math.round(bestTarget.x)];
            const highGroundMult =
              attackerTile && defenderTile && attackerTile.z > defenderTile.z ? 1.2 : 1;
            const forestCoverMult =
              defenderTile && defenderTile.terrain === TerrainType.FOREST ? 0.8 : 1;
            const allyFlankers = this.units.filter(
              (a) =>
                a.id !== unit.id &&
                a.ownerId === unit.ownerId &&
                a.health > 0 &&
                hexDistance(
                  { x: Math.round(a.x), y: Math.round(a.y) },
                  { x: Math.round(bestTarget.x), y: Math.round(bestTarget.y) }
                ) <= 2
            ).length;
            const flankMult = allyFlankers >= 1 ? 1.2 : 1;
            const bloodlustMult = hasBloodlust ? 1.3 : 1;
            const heroAttackMult =
              (unit.ownerId === PLAYER_ID ? heroEscortAttackMult : 1) *
              atkFormBonus.atkMult *
              tacticBonus.atkMult;
            const didCharge = Boolean(unit.chargeReady);
            if (didCharge) {
              unit.chargeReady = false;
              unit.lastChargeAt = now;
            }
            const chargeMult = didCharge ? 1.45 : 1;
            const critChance = 0.15 + (unit.lineageTrait === 'BLADE_MASTER' ? 0.12 : 0) + tacticBonus.critBonus;
            const isCrit = Math.random() < critChance;
            if (isCrit) unit.lastCritTime = now;

            const blockChance =
              bestTarget.lineageTrait === 'IRON_WALL'
                ? 0.18 + (bestTarget.lineageTier || 1) * 0.04
                : 0.05;
            const isBlocked = Math.random() < blockChance;
            const targetHeroAegisArmor =
              bestTarget.ownerId === PLAYER_ID &&
              heroUnit &&
              heroUnit.health > 0 &&
              this.hasHeroBuff('AEGIS', now) &&
              hexDistance(
                { x: Math.round(bestTarget.x), y: Math.round(bestTarget.y) },
                { x: Math.round(heroUnit.x), y: Math.round(heroUnit.y) }
              ) <= HERO_CONFIG.auraRadius
                ? 1
                : 0;
            const rawDmg =
              unit.damage -
              (bestTarget.armor +
                targetAuraArmor +
                targetBastionArmor +
                targetHeroAegisArmor +
                defFormBonus.armorBonus +
                defTacticBonus.armorBonus);
            const baseHit = Math.max(
              1,
              Math.round(
                rawDmg *
                  highGroundMult *
                  forestCoverMult *
                  flankMult *
                  bloodlustMult *
                  heroAttackMult *
                  chargeMult *
                  defFormBonus.dmgTakenMult *
                  (isCrit ? 1.6 : 1)
              )
            );
            const dmg = isBlocked ? Math.max(1, Math.round(baseHit * 0.5)) : baseHit;
            const targetWasAlive = bestTarget.health > 0;
            bestTarget.health -= dmg;
            bestTarget.lastHitFlashAt = now;
            if (tacticBonus.fireBurnDps > 0) {
              bestTarget.burnUntil = Math.max(bestTarget.burnUntil || 0, now + 3200);
              bestTarget.burnDps = Math.max(bestTarget.burnDps || 0, tacticBonus.fireBurnDps);
              bestTarget.burnOwnerId = unit.ownerId;
              this.spawnParticle(bestTarget.x, bestTarget.y, '#f97316', undefined, 'FIRE');
            }
            const isKill = targetWasAlive && bestTarget.health <= 0;
            if (isKill) {
              unit.kills++;
            }

            const slashAngle = Math.atan2(bestTarget.y - unit.y, bestTarget.x - unit.x);
            this.addCombatEffect(
              'SLASH',
              bestTarget.x,
              bestTarget.y,
              slashAngle,
              didCharge || isCrit ? '#fbbf24' : unit.ownerId === PLAYER_ID ? '#93c5fd' : '#fca5a5',
              didCharge || isCrit ? 11 : 8.5
            );
            if (didCharge) {
              this.spawnParticle(bestTarget.x, bestTarget.y, '#fbbf24', undefined, 'SPARK');
            }
            if (isBlocked) {
              bestTarget.lastBlockTime = now;
              this.addCombatEffect('BLOCK', bestTarget.x, bestTarget.y, 0, '#38bdf8', 9);
            }

            // Blade Master T2+ Cleave splash to 1 adjacent enemy
            if (unit.lineageTrait === 'BLADE_MASTER' && (unit.lineageTier || 1) >= 2) {
              const cleaveTarget = enemies.find(
                (oe) =>
                  oe.id !== bestTarget!.id &&
                  oe.health > 0 &&
                  Math.hypot(oe.x - unit.x, oe.y - unit.y) <= 1.6
              );
              if (cleaveTarget) {
                const cDmg = Math.max(1, Math.round(dmg * 0.45));
                cleaveTarget.health -= cDmg;
                cleaveTarget.lastHitFlashAt = now;
                this.spawnParticle(cleaveTarget.x, cleaveTarget.y, '#fbbf24', `-${cDmg}`, 'TEXT');
              }
            }

            this.recordCombatEvent(
              unit,
              bestTarget,
              dmg,
              isCrit,
              isKill,
              isBlocked,
              bestTarget.x,
              bestTarget.y,
              now
            );

            this.spawnParticle(
              bestTarget.x,
              bestTarget.y,
              isBlocked ? '#38bdf8' : didCharge || isCrit ? '#fbbf24' : '#ef4444',
              isBlocked ? `BLK -${dmg}` : didCharge ? `CHARGE -${dmg}` : isCrit ? `-${dmg}!` : `-${dmg}`,
              'TEXT'
            );
            const midX = (unit.x + bestTarget.x) / 2;
            const midY = (unit.y + bestTarget.y) / 2;
            this.spawnParticle(midX, midY, '#ef4444', undefined, 'MUZZLE');
          }
        }
      }

      if (unit.health <= 0) {
        const tileIdx = Math.round(unit.y) * GRID_SIZE + Math.round(unit.x);
        if (this.tiles[tileIdx]) this.tiles[tileIdx].battleScar = 1.0;

        if (unit.ownerId === AI_ID) {
          this.stats.killTally.orc++;
          if (unit.isChestGuardian) {
            for (const ct of this.tiles) {
              if (ct.pickup && ct.pickup.guardedByUnitId === unit.id) {
                ct.pickup.guardedByUnitId = undefined;
              }
            }
            const rating = unit.monsterRating || 2;
            this.awardHeroXp(rating * 15);
            this.spawnParticle(unit.x, unit.y, '#fbbf24', `★${rating} CHEST UNLOCKED!`, 'TEXT');
            this.log(`${unit.monsterTitle || 'Chest Guardian'} slain — ★${rating} Chest unlocked!`, '#fbbf24');
            soundFX.playUpgrade();
          } else if (unit.isBoss) {
            this.stats.gold += 60;
            this.stats.iron += 40;
            this.stats.wood += 40;
            this.spawnParticle(unit.x, unit.y, '#fbbf24', 'WYRM SLAIN! +60Au', 'TEXT');
            this.log('Outpost Wyrm Guardian slain! Hold the Banner hex to claim it!', '#fbbf24');
            soundFX.playUpgrade();
          }
        } else if (
          unit.ownerId === PLAYER_ID &&
          (unit.kills >= 2 || (unit.lineageTier || 1) >= 2 || (unit.veterancy || 0) >= 1)
        ) {
          this.stats.fallenVeterans += 1;
        }

        this.units.splice(i, 1);
        this.spawnParticle(unit.x, unit.y, '#64748b', undefined, 'SMOKE');
        continue;
      }

      if (unit.path.length > 0 && !engaged && unit.action !== UnitAction.HARVESTING) {
        const next = unit.path[0];
        const dx = next.x - unit.x;
        const dy = next.y - unit.y;
        const dist = Math.hypot(dx, dy);

        const def = ENTITY_DEFINITIONS.units[unit.unitClass];
        let baseSpeed = def ? def.speed : 3.2;
        if (unit.type === UnitType.HERO) baseSpeed = 4.0;
        else if (unit.type === UnitType.RIVAL_HERO) baseSpeed = 3.9;
        baseSpeed *= (cadenceMult * cavalrySpeedMult * (unit.speedMult || 1)) + auraArmorBonus * 0.0;

        if (unit.slowUntil && unit.slowUntil > now) {
          baseSpeed *= 0.55;
        }

        const isFlying =
          unit.unitClass === UnitClass.GRYPHON_RIDER || unit.unitClass === UnitClass.DRAGON_BOSS;
        const curTile = this.tiles[Math.round(unit.y) * GRID_SIZE + Math.round(unit.x)];
        const onFriendlyRoad =
          curTile &&
          curTile.ownerId === unit.ownerId &&
          (curTile.roadEdgeMask || 0) > 0;

        if (onFriendlyRoad && !isFlying) {
          baseSpeed *= unit.ownerId === PLAYER_ID && this.stats.castleLevel >= 5 ? 1.45 : 1.35;
        }
        // Rain/Storm mud slows off-road travel; T2+ paved/cobble roads and flying units negate mud
        const isCobbleRoad = onFriendlyRoad && (unit.ownerId === AI_ID ? this.stats.enemyTier >= 2 : this.stats.castleLevel >= 2);
        if (!isCobbleRoad && !isFlying) {
          baseSpeed *= WEATHER_INFO[this.stats.weather].mudMult;
        }

        if (unit.ownerId === AI_ID && curTile) {
          if (
            curTile.ownerId === PLAYER_ID &&
            (curTile.perimeterDefenseLevel || 0) >= 1 &&
            (curTile.perimeterHealth || 0) > 0
          ) {
            baseSpeed *= curTile.perimeterDefenseLevel === 1 ? 0.75 : 0.6;
          }
        }

        // 20% slower unit movement pace + Doctrine tempo + Hero Vanguard stamina sprint + Hero Tactic speed
        const docSpeedMult = unit.ownerId === PLAYER_ID ? this.getDoctrineModifiers().moveSpeedMult : 1;
        const formSpeedMult = atkFormBonus.speedMult;
        let heroSprintMult = 1;
        if (unit.type === UnitType.HERO && this.stats.hero) {
          const hasStamina = this.stats.hero.stamina > 4;
          const exploreBoost = this.stats.hero.stance === 'EXPLORE' ? 1.18 : 1.0;
          const swiftBoost = this.hasHeroBuff('SWIFTNESS', now) ? 1.25 : 1.0;
          heroSprintMult = (hasStamina ? 1.15 : 0.65) * exploreBoost * swiftBoost;
        }
        const workerMoveAuraMult =
          unit.ownerId === PLAYER_ID && unit.unitClass === UnitClass.WORKER
            ? Math.min(1.22, 1 + (this.getHeroWorkerAuraBoost(unit.x, unit.y, now) - 1) * 0.45)
            : 1;
        const speed =
          baseSpeed *
          0.8 *
          docSpeedMult *
          formSpeedMult *
          tacticBonus.speedMult *
          heroSprintMult *
          workerMoveAuraMult *
          (dt / 1000);
        if (unit.type === UnitType.HERO && this.stats.hero) {
          const stepDist = Math.min(dist, speed);
          const roadDrainMult = onFriendlyRoad ? 0.65 : 1;
          const swiftDrainMult = this.hasHeroBuff('SWIFTNESS', now) ? 0.7 : 1;
          this.stats.hero.stamina = Math.max(
            0,
            this.stats.hero.stamina - stepDist * HERO_CONFIG.staminaCostPerHex * roadDrainMult * swiftDrainMult
          );
        }
        if (dist <= speed) {
          unit.x = next.x;
          unit.y = next.y;
          unit.path.shift();
        } else {
          unit.x += (dx / dist) * speed;
          unit.y += (dy / dist) * speed;
        }
      }
    }

    // Soft unit separation so squads & melee fighters fan out cleanly instead of stacking
    const sepStep = 0.03 * (dt / 16);
    for (let i = 0; i < this.units.length; i++) {
      const a = this.units[i];
      if (a.health <= 0 || a.action === UnitAction.HARVESTING) continue;
      for (let j = i + 1; j < this.units.length; j++) {
        const b = this.units[j];
        if (b.health <= 0 || b.action === UnitAction.HARVESTING) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < 0.45) {
          const nx = (dx / d) * sepStep;
          const ny = (dy / d) * sepStep;
          const ax = Math.max(0, Math.min(GRID_SIZE - 1, a.x - nx));
          const ay = Math.max(0, Math.min(GRID_SIZE - 1, a.y - ny));
          const bx = Math.max(0, Math.min(GRID_SIZE - 1, b.x + nx));
          const by = Math.max(0, Math.min(GRID_SIZE - 1, b.y + ny));
          const ta = this.tiles[Math.round(ay) * GRID_SIZE + Math.round(ax)];
          const tb = this.tiles[Math.round(by) * GRID_SIZE + Math.round(bx)];
          if (ta && ta.terrain !== TerrainType.VOID && ta.terrain !== TerrainType.WATER) {
            a.x = ax;
            a.y = ay;
          }
          if (tb && tb.terrain !== TerrainType.VOID && tb.terrain !== TerrainType.WATER) {
            b.x = bx;
            b.y = by;
          }
        }
      }
    }
  }

  runInvariantGuard() {
    this.stats.wood = Number.isFinite(this.stats.wood) ? Math.max(0, this.stats.wood) : 0;
    this.stats.iron = Number.isFinite(this.stats.iron) ? Math.max(0, this.stats.iron) : 0;
    this.stats.coal = Number.isFinite(this.stats.coal) ? Math.max(0, this.stats.coal) : 0;
    this.stats.gold = Number.isFinite(this.stats.gold) ? Math.max(0, this.stats.gold) : 0;
    this.stats.baseHealth = Number.isFinite(this.stats.baseHealth)
      ? Math.max(0, Math.min(this.stats.maxBaseHealth, this.stats.baseHealth))
      : 0;
    this.stats.enemyBaseHealth = Number.isFinite(this.stats.enemyBaseHealth)
      ? Math.max(0, Math.min(this.stats.maxEnemyBaseHealth, this.stats.enemyBaseHealth))
      : 0;

    const liveIds = new Set(this.units.map((u) => u.id));
    let expectedSupply = 0;
    for (const u of this.units) {
      u.x = Number.isFinite(u.x) ? Math.max(0, Math.min(GRID_SIZE - 1, u.x)) : 13;
      u.y = Number.isFinite(u.y) ? Math.max(0, Math.min(GRID_SIZE - 1, u.y)) : 30;
      u.health = Number.isFinite(u.health) ? Math.min(u.maxHealth, u.health) : u.maxHealth;
      if (u.targetUnitId && !liveIds.has(u.targetUnitId)) {
        u.targetUnitId = undefined;
      }
      if (u.ownerId === PLAYER_ID) {
        expectedSupply += u.supplyCost;
      }
    }
    if (expectedSupply !== this.stats.supplyUsed) {
      this.recomputeCounts();
    }
  }

  updateConstruction(dt: number) {
    for (const t of this.tiles) {
      if (t.ownerId !== PLAYER_ID || !t.underConstruction || t.structureType === StructureType.NONE) {
        continue;
      }
      const hasNearbyWorker = this.units.some(
        (u) =>
          u.ownerId === PLAYER_ID &&
          u.unitClass === UnitClass.WORKER &&
          hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, { x: t.x, y: t.y }) <= 2
      );
      const heroBuildBoost = this.getHeroWorkerAuraBoost(t.x, t.y);
      const speedMult = (hasNearbyWorker ? 1.5 : 1.0) * heroBuildBoost;
      const buildTime = t.buildTimeMs || 2500;
      t.constructionProgress = Math.min(1, (t.constructionProgress || 0) + (dt * speedMult) / buildTime);

      if (t.constructionProgress >= 1) {
        t.underConstruction = false;
        t.constructionProgress = 1;
        const def = ENTITY_DEFINITIONS.structures[t.structureType];
        if (t.structureType === StructureType.CASTLE) {
          this.claimTerritory(t.x, t.y, PLAYER_ID, 1);
          const idx = (this.stats.cities?.length || 0);
          const cityName = CITY_NAMES[idx % CITY_NAMES.length];
          const newCity: CityState = {
            id: `city-${idx + 1}-${Math.random().toString(36).slice(2, 5)}`,
            name: cityName,
            x: t.x,
            y: t.y,
            level: 1,
            health: 250,
            maxHealth: 250,
            isCapital: idx === 0,
            charter: idx === 0 ? 'CAPITAL' : 'TRADE_HUB',
            tradeIncomeTotal: 0,
            roadLinkedToCapital: true,
            foundedAtSec: this.stats.elapsedSeconds,
          };
          this.stats.cities = [...(this.stats.cities || []), newCity];
          this.stats.activeCityId = newCity.id;
          this.spawnUnit(t.x, t.y, UnitType.MINION, PLAYER_ID, UnitClass.WORKER);
          this.applyCityTierLayers(newCity);
          this.rebuildSettlementNetwork();
          this.updateFogOfWar();
          this.recomputeCounts();
          this.spawnParticle(t.x, t.y, '#fbbf24', `${cityName.toUpperCase()} FOUNDED!`, 'TEXT');
          this.log(`Founded new Village: ${cityName} (+1 Villager, +5 Supply & Caravan Link)!`, '#4ade80');
        } else {
          this.claimTerritory(t.x, t.y, PLAYER_ID, 1);
          this.updateLogistics();
          this.rebuildSettlementNetwork();
          this.updateFogOfWar();
          this.recomputeCounts();
          this.spawnParticle(t.x, t.y, '#4ade80', `${def?.name.toUpperCase()} READY`, 'TEXT');
          this.log(
            `${def?.name || 'Structure'} completed${def?.supplyProvided ? ` (+${def.supplyProvided} Supply)` : ''}.`,
            '#4ade80'
          );
        }
        soundFX.playUpgrade();
      }
    }
  }

  updateStructures(now: number) {
    const warForgeRateMult = 1 + (this.stats.upgrades.WAR_FORGE_BLADES || 0) * 0.15;
    const watchRateMult = this.stats.castleOps.militiaWatch ? 1.25 : 1;
    const overchargeRateMult = this.stats.overchargeUntil > now ? 1.5 : 1;
    const weatherRangeMult = WEATHER_INFO[this.stats.weather].rangeMult;
    const beaconActive = this.stats.castleOps.citadelBeacon;
    const keepPos = this.stats.castlePos;

    for (const t of this.tiles) {
      const nearBeacon =
        beaconActive && keepPos && hexDistance({ x: t.x, y: t.y }, keepPos) <= 6;
      const effRangeMult = nearBeacon ? Math.max(0.95, weatherRangeMult) : weatherRangeMult;

      // Player perimeter Tower Inserts fire defensive arrows even on non-Tower settlement tiles
      if (
        t.ownerId === PLAYER_ID &&
        (t.towerInsertLevel || 0) >= 1 &&
        (t.perimeterHealth === undefined || t.perimeterHealth > 0)
      ) {
        const tiDef = TOWER_INSERT_TIERS[Math.min(TOWER_INSERT_TIERS.length - 1, (t.towerInsertLevel || 1) - 1)];
        const cooldown = (1150 * 1.25) / (warForgeRateMult * watchRateMult * overchargeRateMult);
        if (!t.towerInsertLastFire || now - t.towerInsertLastFire >= cooldown) {
          const fortRank = this.stats.upgrades.KEEP_FORTIFICATIONS || 0;
          const range = tiDef.range * effRangeMult;
          const dmg = tiDef.damage + fortRank * 3;
          let target: Unit | null = null;
          let minDist = range + 0.5;
          for (const u of this.units) {
            if (u.ownerId === AI_ID && u.health > 0) {
              const d = hexDistance({ x: t.x, y: t.y }, { x: Math.round(u.x), y: Math.round(u.y) });
              if (d <= range && d < minDist) {
                minDist = d;
                target = u;
              }
            }
          }
          if (target) {
            t.towerInsertLastFire = now;
            this.spawnProjectile(t.x, t.y, target.x, target.y, 'ARROW', PLAYER_ID, dmg);
          }
        }
      }

      if (t.underConstruction || t.structureType === StructureType.NONE) continue;

      // Burning damage smoke & live flames on heavily damaged structures (< 50% HP)
      if (
        t.visible &&
        t.structureHealth !== undefined &&
        t.structureMaxHealth &&
        t.structureHealth < t.structureMaxHealth * 0.5
      ) {
        if (Math.random() < 0.045) {
          this.spawnParticle(t.x, t.y, '#475569', undefined, 'SMOKE');
        }
        if (Math.random() < 0.065) {
          this.spawnParticle(t.x, t.y, '#f97316', undefined, 'FIRE');
        }
      }

      // Enemy Orc Watchtowers fire at approaching player units
      if (t.ownerId === AI_ID && t.structureType === StructureType.ENEMY_TOWER) {
        const def = ENTITY_DEFINITIONS.structures[StructureType.ENEMY_TOWER];
        const cooldown = (def?.cooldownMs || 1150) * 1.25;
        if (t.structureLastFire && now - t.structureLastFire < cooldown) continue;
        const range = (def?.attackRange || 2.8) * weatherRangeMult;
        const dmg = (def?.attackDamage || 16) + (this.stats.enemyUpgrades.fortify || 0) * 3;
        const target = this.units.find(
          (u) =>
            u.ownerId === PLAYER_ID &&
            u.health > 0 &&
            hexDistance({ x: t.x, y: t.y }, { x: Math.round(u.x), y: Math.round(u.y) }) <= range
        );
        if (target) {
          t.structureLastFire = now;
          this.spawnProjectile(t.x, t.y, target.x, target.y, 'ARROW', AI_ID, dmg);
        }
        continue;
      }

      if (t.ownerId !== PLAYER_ID) continue;

      const isTower = t.structureType === StructureType.TOWER;
      const cityHere = t.structureType === StructureType.CASTLE ? this.getCityAt(t.x, t.y) : undefined;
      const cityLvl = cityHere?.level ?? this.stats.castleLevel;
      const isCastleTurret =
        t.structureType === StructureType.CASTLE && cityLvl >= 3;

      if (!isTower && !isCastleTurret) continue;

      const def = ENTITY_DEFINITIONS.structures[t.structureType];
      const cooldown = ((def?.cooldownMs || 1000) * 1.25) / (warForgeRateMult * watchRateMult * overchargeRateMult);
      if (t.structureLastFire && now - t.structureLastFire < cooldown) continue;

      const range = (isCastleTurret ? 3.5 : def?.attackRange || 2.8) * effRangeMult;
      const fortRank = this.stats.upgrades.KEEP_FORTIFICATIONS || 0;
      const docTowerMult = this.getDoctrineModifiers().towerDmgMult;
      const damage = Math.round(((isCastleTurret ? 24 : def?.attackDamage || 18) + fortRank * 5) * docTowerMult);
      const maxTargets =
        t.structureType === StructureType.CASTLE
          ? 1 + (this.stats.castleOps.wings.WATCH_CITADEL || 0)
          : 1;

      const inRange = this.units
        .filter((u) => {
          if (u.ownerId !== AI_ID || u.health <= 0) return false;
          const d = hexDistance({ x: t.x, y: t.y }, { x: Math.round(u.x), y: Math.round(u.y) });
          return d <= range;
        })
        .sort(
          (a, b) =>
            hexDistance({ x: t.x, y: t.y }, { x: Math.round(a.x), y: Math.round(a.y) }) -
            hexDistance({ x: t.x, y: t.y }, { x: Math.round(b.x), y: Math.round(b.y) })
        );

      if (inRange.length > 0) {
        t.structureLastFire = now;
        for (let ti = 0; ti < Math.min(maxTargets, inRange.length); ti++) {
          this.spawnProjectile(t.x, t.y, inRange[ti].x, inRange[ti].y, 'ARROW', PLAYER_ID, damage);
        }
      }
    }
  }

  /**
   * Native Leader-Following for both teams:
   * - Human Hero Legion & numbered Legions smoothly shadow their leader's live heading & hex formation
   * - Orc Warlord's followers naturally escort the Warlord in a V-pack
   */
  updateLeaderFollowers() {
    const hero = this.getHeroUnit();
    if (
      hero &&
      hero.health > 0 &&
      this.stats.legionFormed &&
      this.stats.hero?.stance === 'ESCORT' &&
      this.stats.tacticalStance !== TacticalStance.HOLD
    ) {
      if (hero.path.length > 0 && hero.moveDx !== undefined && hero.moveDy !== undefined) {
        if (Math.hypot(hero.moveDx, hero.moveDy) > 0.01) {
          this.stats.legionFacingDir = getHexDirectionIndex(hero.moveDx, hero.moveDy);
        }
      }

      const heroAnchor = { x: Math.round(hero.x), y: Math.round(hero.y) };
      const slots = this.computeFormationSlots(
        heroAnchor.x,
        heroAnchor.y,
        this.stats.legionFacingDir
      );
      slots.forEach((slot, uid) => {
        const member = this.units.find((u) => u.id === uid);
        if (!member || member.health <= 0 || member.targetUnitId) return;
        const distToSlot = hexDistance({ x: Math.round(member.x), y: Math.round(member.y) }, slot);
        const lastStep = member.path.length > 0 ? member.path[member.path.length - 1] : null;
        const pathDrift = lastStep ? hexDistance(lastStep, slot) : 99;
        if (distToSlot >= 1.7 && (member.path.length === 0 || pathDrift >= 2.0)) {
          this.moveUnit(member.id, slot.x, slot.y, undefined, undefined, Boolean(hero.attackMove));
        }
      });
    }

    // Secondary Legions II & III shadow their respective group leaders
    if (this.stats.legionFormed && this.stats.tacticalStance !== TacticalStance.HOLD) {
      for (const gid of [2, 3]) {
        const leader = this.getLegionLeader(gid);
        if (!leader) continue;
        const followers = this.units.filter(
          (u) =>
            u.ownerId === PLAYER_ID &&
            u.id !== leader.id &&
            u.unitClass !== UnitClass.WORKER &&
            u.inLegion &&
            (u.legionGroupId ?? 1) === gid &&
            !u.targetUnitId
        );
        if (followers.length === 0) continue;
        const dir =
          leader.moveDx !== undefined &&
          leader.moveDy !== undefined &&
          Math.hypot(leader.moveDx, leader.moveDy) > 0.01
            ? getHexDirectionIndex(leader.moveDx, leader.moveDy)
            : this.stats.legionFacingDir;
        const fid = this.stats.legionFormations?.[gid] || 'WEDGE';
        const slots = this.computeFormationSlotsForUnits(
          followers,
          Math.round(leader.x),
          Math.round(leader.y),
          dir,
          fid
        );
        slots.forEach((slot, uid) => {
          const member = this.units.find((u) => u.id === uid);
          if (!member || member.health <= 0) return;
          const distToSlot = hexDistance({ x: Math.round(member.x), y: Math.round(member.y) }, slot);
          const lastStep = member.path.length > 0 ? member.path[member.path.length - 1] : null;
          const pathDrift = lastStep ? hexDistance(lastStep, slot) : 99;
          if (distToSlot >= 1.7 && (member.path.length === 0 || pathDrift >= 2.0)) {
            this.moveUnit(member.id, slot.x, slot.y, undefined, undefined, Boolean(leader.attackMove));
          }
        });
      }
    }

    const warlord = this.units.find(
      (u) => u.ownerId === AI_ID && u.type === UnitType.RIVAL_HERO && u.health > 0
    );
    if (warlord) {
      const followers = this.units.filter(
        (u) =>
          u.ownerId === AI_ID &&
          u.id !== warlord.id &&
          u.unitClass !== UnitClass.ORC_PEON &&
          u.health > 0 &&
          u.leaderId === warlord.id &&
          !u.targetUnitId
      );
      if (followers.length > 0) {
        const dir =
          warlord.moveDx !== undefined &&
          warlord.moveDy !== undefined &&
          Math.hypot(warlord.moveDx, warlord.moveDy) > 0.01
            ? getHexDirectionIndex(warlord.moveDx, warlord.moveDy)
            : 3; // West toward human kingdom
        const wAxial = toAxial(Math.round(warlord.x), Math.round(warlord.y));
        const used = new Set<string>([`${Math.round(warlord.x)},${Math.round(warlord.y)}`]);

        followers.forEach((f, idx) => {
          const isShaman = f.unitClass === UnitClass.ORC_SHAMAN;
          const relQ = isShaman ? -1 - Math.floor(idx / 3) : idx % 2 === 0 ? 1 : -1;
          const relR = (idx % 3) - 1;
          const rot = rotateAxial(relQ, relR, dir);
          const off = axialToOffset(wAxial.q + rot.q, wAxial.r + rot.r);
          const slot = this.findNearestValidFormationHex(off.x, off.y, used);
          used.add(`${slot.x},${slot.y}`);

          const dSlot = hexDistance({ x: Math.round(f.x), y: Math.round(f.y) }, slot);
          const lastStep = f.path.length > 0 ? f.path[f.path.length - 1] : null;
          const drift = lastStep ? hexDistance(lastStep, slot) : 99;
          if (dSlot >= 2.2 && (f.path.length === 0 || drift >= 2.2)) {
            this.moveUnit(f.id, slot.x, slot.y, undefined, f.marchTarget, Boolean(warlord.isAssaultUnit));
          }
        });
      }
    }
  }

  runStanceOrders() {
    const military = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.unitClass !== UnitClass.WORKER &&
        u.path.length === 0
    );
    if (military.length === 0) return;

    if (this.stats.tacticalStance === TacticalStance.HOLD) {
      return;
    }

    const enemies = this.units.filter((u) => u.ownerId === AI_ID && u.health > 0);
    const friendlyStructures = this.tiles.filter(
      (t) => t.ownerId === PLAYER_ID && t.structureType !== StructureType.NONE
    );
    const hero = this.getHeroUnit();

    // Maintain Hero Legion hex formation cohesively when idle or advancing (only in ESCORT stance)
    if (this.stats.legionFormed && hero && this.stats.hero?.stance === 'ESCORT') {
      const heroAnchor = { x: Math.round(hero.x), y: Math.round(hero.y) };
      if (this.stats.tacticalStance === TacticalStance.AGGRESSIVE && hero.path.length === 0) {
        let closestEnemy: Unit | null = null;
        let minD = 12;
        for (const e of enemies) {
          const tile = this.tiles[Math.round(e.y) * GRID_SIZE + Math.round(e.x)];
          if (!tile || !tile.visible) continue;
          const d = hexDistance(heroAnchor, { x: Math.round(e.x), y: Math.round(e.y) });
          if (d < minD) {
            minD = d;
            closestEnemy = e;
          }
        }
        const marchTarget = closestEnemy
          ? { x: Math.round(closestEnemy.x), y: Math.round(closestEnemy.y), id: closestEnemy.id }
          : { x: this.stats.enemyCastlePos.x, y: this.stats.enemyCastlePos.y, id: undefined };
        if (hexDistance(heroAnchor, marchTarget) > 2) {
          this.moveLegion(marchTarget.x, marchTarget.y, marchTarget.id);
        }
      } else {
        // Check 3.5-hex aggro around Hero or Keep when defending so Legion engages Orcs instead of standing idle
        let threat: Unit | null = null;
        let minThreatD = 8;
        for (const e of enemies) {
          const d = hexDistance(heroAnchor, { x: Math.round(e.x), y: Math.round(e.y) });
          if (d < minThreatD) {
            minThreatD = d;
            threat = e;
          }
        }
        if (threat) {
          this.stats.legionFacingDir = getHexDirectionIndex(threat.x - hero.x, threat.y - hero.y);
          if (minThreatD <= 3.5 && minThreatD > hero.range + 0.4) {
            this.moveLegion(Math.round(threat.x), Math.round(threat.y), threat.id, true);
            return;
          }
        } else if (this.stats.defendBaseActive && this.stats.castlePos) {
          const keepAnchor = {
            x: Math.min(GRID_SIZE - 2, this.stats.castlePos.x + 2),
            y: this.stats.castlePos.y,
          };
          if (hexDistance(heroAnchor, keepAnchor) > 3.5) {
            this.moveLegion(keepAnchor.x, keepAnchor.y, undefined, false);
            return;
          }
        }

        const targetPos =
          hero.path.length > 0 ? hero.path[hero.path.length - 1] : heroAnchor;
        const slots = this.computeFormationSlots(
          targetPos.x,
          targetPos.y,
          this.stats.legionFacingDir
        );
        slots.forEach((slot, uid) => {
          const member = this.units.find((u) => u.id === uid);
          if (!member || member.path.length > 0) return;
          const distFromSlot = hexDistance(
            { x: Math.round(member.x), y: Math.round(member.y) },
            slot
          );
          const nearEnemy = enemies.some(
            (e) =>
              hexDistance(
                { x: Math.round(member.x), y: Math.round(member.y) },
                { x: Math.round(e.x), y: Math.round(e.y) }
              ) <= Math.max(3.2, member.range + 0.5)
          );
          if (!nearEnemy && distFromSlot >= 2) {
            this.moveUnit(member.id, slot.x, slot.y);
          }
        });
      }
    }

    // Handle solo / non-legion military units cleanly
    for (const u of military) {
      if (u.inLegion && this.stats.legionFormed && hero) continue;
      if (
        u.type === UnitType.HERO &&
        (this.stats.hero?.stance === 'GUARD' || this.stats.hero?.stance === 'EXPLORE')
      ) {
        continue;
      }

      if (this.stats.tacticalStance === TacticalStance.AGGRESSIVE) {
        let closestEnemy: Unit | null = null;
        let minD = 9;
        for (const e of enemies) {
          const tile = this.tiles[Math.round(e.y) * GRID_SIZE + Math.round(e.x)];
          if (!tile || !tile.visible) continue;
          const d = hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, { x: Math.round(e.x), y: Math.round(e.y) });
          if (d < minD) {
            minD = d;
            closestEnemy = e;
          }
        }
        if (closestEnemy && minD > u.range) {
          this.moveUnit(u.id, Math.round(closestEnemy.x), Math.round(closestEnemy.y), closestEnemy.id);
        } else if (!closestEnemy) {
          const distToKeep = hexDistance(
            { x: Math.round(u.x), y: Math.round(u.y) },
            this.stats.enemyCastlePos
          );
          if (distToKeep > Math.max(2, u.range)) {
            this.moveUnit(u.id, this.stats.enemyCastlePos.x, this.stats.enemyCastlePos.y);
          }
        }
      } else if (this.stats.tacticalStance === TacticalStance.DEFENSIVE) {
        let nearbyEnemy: Unit | null = null;
        let minED = 6;
        for (const e of enemies) {
          const d = hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, { x: Math.round(e.x), y: Math.round(e.y) });
          if (d < minED) {
            minED = d;
            nearbyEnemy = e;
          }
        }
        if (nearbyEnemy && minED > u.range) {
          this.moveUnit(u.id, Math.round(nearbyEnemy.x), Math.round(nearbyEnemy.y), nearbyEnemy.id);
        } else if (!nearbyEnemy && friendlyStructures.length > 0) {
          let nearestDist = 999;
          let nearestStruct = friendlyStructures[0];
          for (const st of friendlyStructures) {
            const d = hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, { x: st.x, y: st.y });
            if (d < nearestDist) {
              nearestDist = d;
              nearestStruct = st;
            }
          }
          if (nearestDist > 3) {
            this.moveUnit(u.id, nearestStruct.x, nearestStruct.y);
          }
        }
      }
    }
  }

  runRedAI() {
    const redUnits = this.units.filter((u) => u.ownerId === AI_ID);
    const target = this.stats.castlePos || { x: 13, y: 30 };

    redUnits.forEach((u) => {
      if (u.path.length === 0) {
        const nearbyPlayer = this.units.find(
          (p) =>
            p.ownerId === PLAYER_ID &&
            hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, { x: Math.round(p.x), y: Math.round(p.y) }) <= 6
        );
        if (nearbyPlayer) {
          this.moveUnit(u.id, Math.round(nearbyPlayer.x), Math.round(nearbyPlayer.y), nearbyPlayer.id);
        } else if (
          hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, this.stats.enemyCastlePos) > 5
        ) {
          // Look for nearby player Watchtower/Depot first, else Keep
          const nearbyStruct = this.tiles.find(
            (t) =>
              t.ownerId === PLAYER_ID &&
              t.structureType !== StructureType.NONE &&
              hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, { x: t.x, y: t.y }) <= 5
          );
          if (nearbyStruct) {
            this.moveUnit(u.id, nearbyStruct.x, nearbyStruct.y);
          } else {
            this.moveUnit(u.id, target.x, target.y);
          }
        }
      }
    });
  }

  spawnParticle(
    gx: number,
    gy: number,
    color: string,
    text?: string,
    type: 'SMOKE' | 'DUST' | 'MUZZLE' | 'TEXT' | 'EXPLOSION' | 'SPARK' | 'FIRE' = 'TEXT'
  ) {
    // Aggregate rapid resource harvest/delivery ticks on nearby hexes (+25 WOOD + +25 WOOD -> +50 WOOD)
    if (type === 'TEXT' && text) {
      const resMatch = text.match(/^\+(\d+)\s+(WOOD|IRON|COAL|GOLD)$/);
      if (resMatch) {
        const addVal = parseInt(resMatch[1], 10);
        const resTag = resMatch[2];
        const existing = this.particles.find((ep) => {
          if (ep.type !== 'TEXT' || !ep.text || ep.life < 0.55) return false;
          const m = ep.text.match(/^\+(\d+)\s+(WOOD|IRON|COAL|GOLD)$/);
          return m && m[2] === resTag && Math.hypot(ep.x - gx, ep.y - gy) <= 1.8;
        });
        if (existing && existing.text) {
          const prevMatch = existing.text.match(/^\+(\d+)\s+(WOOD|IRON|COAL|GOLD)$/);
          if (prevMatch) {
            const merged = parseInt(prevMatch[1], 10) + addVal;
            existing.text = `+${merged} ${resTag}`;
            existing.life = Math.max(existing.life, 1.15);
            existing.maxLife = Math.max(existing.maxLife, 1.15);
            return;
          }
        }
      }
    }

    let p = this.particlePool.pop();
    if (!p) {
      p = {
        id: Math.random(),
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0,
        color: '',
        size: 0,
        type: 'TEXT',
      };
    }
    p.x = gx;
    p.y = gy;
    p.type = type;
    p.offsetY = 0;

    if (type === 'TEXT') {
      const usedSlots = new Set<number>();
      let nearbyCount = 0;
      for (const ep of this.particles) {
        if (ep.type === 'TEXT' && ep.life > 0.2 && Math.hypot(ep.x - gx, ep.y - gy) <= 1.8) {
          nearbyCount++;
          usedSlots.add(ep.offsetY || 0);
        }
      }
      const slots = [0, -10, -20, -30, -40];
      const freeSlot = slots.find((s) => !usedSlots.has(s));
      p.offsetY = freeSlot !== undefined ? freeSlot : -((nearbyCount % 5) * 10);
      p.vx = nearbyCount > 0 ? (nearbyCount % 2 === 0 ? 1 : -1) * 0.014 : (Math.random() - 0.5) * 0.01;
      p.vy = -0.036;
      p.life = 1.25;
      p.size = 12;
    } else if (type === 'SMOKE') {
      p.vx = (Math.random() - 0.5) * 0.02;
      p.vy = -0.03;
      p.life = 0.85;
      p.size = Math.random() * 4 + 2;
    } else if (type === 'FIRE') {
      p.vx = (Math.random() - 0.5) * 0.026;
      p.vy = -0.048 - Math.random() * 0.03;
      p.life = 0.42;
      p.size = 3.5 + Math.random() * 2.5;
    } else if (type === 'DUST' || type === 'SPARK') {
      p.vx = (Math.random() - 0.5) * 0.05;
      p.vy = -0.04 - Math.random() * 0.03;
      p.life = 0.45;
      p.size = 2.5;
    } else if (type === 'MUZZLE') {
      p.vx = 0;
      p.vy = 0;
      p.life = 0.14;
      p.size = 6;
    } else if (type === 'EXPLOSION') {
      p.vx = 0;
      p.vy = 0;
      p.life = 0.5;
      p.size = 16;
    }

    p.maxLife = p.life;
    p.color = color;
    p.text = text;
    this.particles.push(p);
  }

  private stepChestGuardians(now: number, dt: number) {
    void dt;
    for (const u of this.units) {
      if (u.ownerId !== AI_ID || !u.isChestGuardian || u.health <= 0) continue;
      const chestPos = u.guardChestPos || u.homePos || { x: Math.round(u.x), y: Math.round(u.y) };
      const dHome = hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, chestPos);

      let nearestPlayer: Unit | null = null;
      let nearestDist = 99;
      for (const p of this.units) {
        if (p.ownerId !== PLAYER_ID || p.health <= 0) continue;
        const d = hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, { x: Math.round(p.x), y: Math.round(p.y) });
        if (d < nearestDist) {
          nearestDist = d;
          nearestPlayer = p;
        }
      }

      const nearChestThreat =
        nearestPlayer &&
        hexDistance(chestPos, { x: Math.round(nearestPlayer.x), y: Math.round(nearestPlayer.y) }) <= 4.4;

      if (dHome > 5) {
        u.targetUnitId = undefined;
        this.moveUnit(u.id, chestPos.x, chestPos.y);
      } else if (nearestPlayer && nearChestThreat && u.path.length === 0 && nearestDist > u.range) {
        this.moveUnit(u.id, Math.round(nearestPlayer.x), Math.round(nearestPlayer.y), nearestPlayer.id);
      } else if (!nearChestThreat && dHome > 1.8 && u.path.length === 0) {
        this.moveUnit(u.id, chestPos.x, chestPos.y);
      }

      // Rally backup buddies attached to this Chest Guardian
      if (nearChestThreat && nearestPlayer && now - (u.nextTick || 0) > 700) {
        u.nextTick = now;
        for (const b of this.units) {
          if (b.ownerId === AI_ID && b.leaderId === u.id && b.health > 0 && b.path.length === 0) {
            const db = hexDistance({ x: Math.round(b.x), y: Math.round(b.y) }, { x: Math.round(nearestPlayer.x), y: Math.round(nearestPlayer.y) });
            if (db > b.range + 0.3) {
              this.moveUnit(b.id, Math.round(nearestPlayer.x), Math.round(nearestPlayer.y), nearestPlayer.id);
            }
          }
        }
      }
    }
  }

  private stepFlagOutpostsAndGuardians(now: number, dt: number) {
    this.stepChestGuardians(now, dt);
    // 1. Multi-phase Dragon Guardian Boss AI around the 3 Outpost Flags
    for (const u of this.units) {
      if (u.ownerId !== AI_ID || !u.isBoss || u.isChestGuardian || u.health <= 0) continue;
      const home = u.bossHomePos || { x: 30, y: 30 };
      const distHome = hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, home);

      let nearestPlayer: Unit | null = null;
      let nearestDist = 99;
      for (const p of this.units) {
        if (p.ownerId !== PLAYER_ID || p.health <= 0) continue;
        const d = hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, { x: Math.round(p.x), y: Math.round(p.y) });
        if (d < nearestDist) {
          nearestDist = d;
          nearestPlayer = p;
        }
      }

      const nearHomeThreat =
        nearestPlayer &&
        hexDistance(home, { x: Math.round(nearestPlayer.x), y: Math.round(nearestPlayer.y) }) <= 7;

      const phase = u.bossPhase || 'GUARD';
      u.bossPhaseTimer = (u.bossPhaseTimer ?? 0) - dt;

      if (phase === 'GUARD') {
        u.speedMult = 0.9;
        u.damage = 28;
        if (nearHomeThreat || u.health < u.maxHealth * 0.96) {
          u.bossPhase = 'ENRAGED';
          u.bossPhaseTimer = 7000;
          this.spawnParticle(u.x, u.y, '#ef4444', 'WYRM ENRAGED!', 'TEXT');
        } else if (distHome > 2.2 && u.path.length === 0) {
          this.moveUnit(u.id, home.x, home.y);
        }
      } else if (phase === 'ENRAGED') {
        u.speedMult = 1.25;
        u.damage = 34;
        if (u.bossPhaseTimer <= 0) {
          u.bossPhase = 'SWOOP';
          u.bossPhaseTimer = 3800;
          this.spawnParticle(u.x, u.y, '#f97316', 'DRAGON SWOOP!', 'TEXT');
        }
      } else if (phase === 'SWOOP') {
        u.speedMult = 1.7;
        u.damage = 38;
        if (u.bossPhaseTimer <= 0) {
          u.bossPhase = 'RECOVER';
          u.bossPhaseTimer = 4200;
          this.spawnParticle(u.x, u.y, '#94a3b8', 'RECOVERING', 'TEXT');
        }
      } else if (phase === 'RECOVER') {
        u.speedMult = 0.7;
        u.damage = 24;
        if (!nearHomeThreat) {
          u.health = Math.min(u.maxHealth, u.health + (dt / 1000) * 10);
        }
        if (distHome > 2 && u.path.length === 0) {
          this.moveUnit(u.id, home.x, home.y);
        }
        if (u.bossPhaseTimer <= 0) {
          u.bossPhase = nearHomeThreat ? 'ENRAGED' : 'GUARD';
          u.bossPhaseTimer = nearHomeThreat ? 6500 : 0;
        }
      }

      // Tether pursuit within 8 hexes of Outpost Flag
      if (distHome > 8) {
        u.targetUnitId = undefined;
        this.moveUnit(u.id, home.x, home.y);
      } else if (u.bossPhase !== 'RECOVER' && nearestPlayer && nearHomeThreat && u.path.length === 0 && nearestDist > u.range) {
        this.moveUnit(u.id, Math.round(nearestPlayer.x), Math.round(nearestPlayer.y), nearestPlayer.id);
      }
    }

    // 2. Capture-the-Flag Outpost progress & territory rewards
    let claimedCount = 0;
    for (const t of this.tiles) {
      if (t.terrain !== TerrainType.FLAG) continue;
      if (t.flagClaimed) {
        claimedCount++;
        continue;
      }

      const guardianAlive = Boolean(
        t.guardianUnitId && this.units.some((u) => u.id === t.guardianUnitId && u.health > 0)
      );
      const orcGuardsNear = this.units.some(
        (u) =>
          u.ownerId === AI_ID &&
          u.health > 0 &&
          hexDistance({ x: t.x, y: t.y }, { x: Math.round(u.x), y: Math.round(u.y) }) <= 2.6
      );
      const playerUnitsNear = this.units.filter(
        (u) =>
          u.ownerId === PLAYER_ID &&
          u.unitClass !== UnitClass.WORKER &&
          u.health > 0 &&
          hexDistance({ x: t.x, y: t.y }, { x: Math.round(u.x), y: Math.round(u.y) }) <= 2.2
      ).length;

      if (guardianAlive || orcGuardsNear) {
        t.flagContestedBy = AI_ID;
        if (playerUnitsNear > 0 && (t.flagProgress || 0) > 0) {
          t.flagProgress = Math.max(0, (t.flagProgress || 0) - (dt / 1000) * 3);
        }
      } else if (playerUnitsNear > 0) {
        t.flagContestedBy = PLAYER_ID;
        t.flagProgress = Math.min(100, (t.flagProgress || 0) + (dt / 1000) * (18 + playerUnitsNear * 7));
        if (t.flagProgress >= 100) {
          t.flagClaimed = true;
          t.flagContestedBy = 0;
          t.ownerId = PLAYER_ID;
          t.explored = true;
          t.visible = true;
          claimedCount++;
          this.claimTerritory(t.x, t.y, PLAYER_ID, 2);
          this.stats.wood += 80;
          this.stats.iron += 40;
          this.stats.gold += 75;
          this.stats.resourceMultipliers.wood = Math.min(4, this.stats.resourceMultipliers.wood * 1.25);
          this.stats.resourceMultipliers.iron = Math.min(4, this.stats.resourceMultipliers.iron * 1.25);
          this.awardHeroXp(25);
          this.spawnParticle(t.x, t.y, '#fbbf24', 'FLAG CAPTURED! +80W +40Fe +75Au', 'TEXT');
          this.log('Outpost Banner captured! +80W +40Fe +75Au & +25% Wood/Iron yield.', '#fbbf24');
          soundFX.playUpgrade();
          this.rebuildSettlementNetwork();
          this.updateFogOfWar();
        }
      } else {
        t.flagContestedBy = 0;
        if ((t.flagProgress || 0) > 0) {
          t.flagProgress = Math.max(0, (t.flagProgress || 0) - (dt / 1000) * 5);
        }
      }
    }
    this.stats.flagsCaptured = claimedCount;
  }

  triggerShake(amount: number) {
    this.stats.shake = Math.min(this.stats.shake + amount, 10);
  }

  findNearestDropOff(x: number, y: number, ownerId: number): Coordinates | null {
    let nearest: Coordinates | null = null;
    let minDst = 99999;

    for (const t of this.tiles) {
      if (
        t.ownerId === ownerId &&
        !t.underConstruction &&
        (t.structureType === StructureType.CASTLE ||
          t.terrain === TerrainType.BASE ||
          t.structureType === StructureType.STORAGE_DEPOT ||
          t.structureType === StructureType.LUMBER_MILL ||
          t.structureType === StructureType.ENEMY_KEEP ||
          t.structureType === StructureType.ENEMY_OUTPOST)
      ) {
        const dst = Math.hypot(t.x - x, t.y - y);
        if (dst < minDst) {
          minDst = dst;
          nearest = { x: t.x, y: t.y };
        }
      }
    }
    return nearest;
  }

  canBuildAt(x: number, y: number, type: StructureType): boolean {
    if (x < 0 || x >= GRID_SIZE || y < 0 || y >= GRID_SIZE) return false;
    const tile = this.tiles[y * GRID_SIZE + x];
    if (!tile || !tile.explored) return false;
    if (
      tile.terrain === TerrainType.VOID ||
      tile.terrain === TerrainType.WATER ||
      tile.terrain === TerrainType.BASE
    ) {
      return false;
    }
    if (tile.structureType !== StructureType.NONE) return false;

    const def = ENTITY_DEFINITIONS.structures[type];
    if (!def) return false;
    if (this.stats.castleLevel < def.requiredTier) return false;

    if (type === StructureType.CASTLE) {
      if (tile.terrain !== TerrainType.GRASS) return false;
      if (tile.resourceAmount > 0 || tile.pickup) return false;
      if (tile.ownerId === AI_ID) return false;
      if ((this.stats.cities?.length || 0) >= 5) return false;
      if (hexDistance({ x, y }, this.stats.enemyCastlePos) < 14) return false;
      for (const c of this.stats.cities || []) {
        if (hexDistance({ x, y }, { x: c.x, y: c.y }) < 6) return false;
      }
      return true;
    }

    if (tile.ownerId === PLAYER_ID) return true;
    if (tile.ownerId === AI_ID) return false;

    for (const t of this.tiles) {
      if (t.ownerId === PLAYER_ID && (t.structureType !== StructureType.NONE || t.terrain === TerrainType.BASE)) {
        if (hexDistance({ x, y }, { x: t.x, y: t.y }) <= 6) {
          return true;
        }
      }
    }
    return getHexNeighbors(x, y).some((n) => {
      const nt = this.tiles[n.y * GRID_SIZE + n.x];
      return nt && nt.ownerId === PLAYER_ID;
    });
  }

  buildStructure(x: number, y: number, type: StructureType): boolean {
    if (!this.canBuildAt(x, y, type)) {
      this.log('Tap an explored green hex near your Keep or territory.', '#f87171');
      return false;
    }
    const def = ENTITY_DEFINITIONS.structures[type];
    if (!def) return false;

    if (
      this.stats.wood < def.wood ||
      this.stats.iron < def.iron ||
      this.stats.coal < def.coal ||
      this.stats.gold < def.gold
    ) {
      this.log(`Need ${def.wood}W${def.iron ? ` ${def.iron}Fe` : ''} for ${def.name}.`, '#f87171');
      return false;
    }

    const tile = this.tiles[y * GRID_SIZE + x];
    this.stats.wood -= def.wood;
    this.stats.iron -= def.iron;
    this.stats.coal -= def.coal;
    this.stats.gold -= def.gold;

    const docMods = this.getDoctrineModifiers();
    const effBuildTime = Math.round(def.buildTimeMs * docMods.buildTimeMult);
    const fortBonusHp = type === StructureType.TOWER ? (this.stats.upgrades.KEEP_FORTIFICATIONS || 0) * 60 : 0;
    const wallDocMult = type === StructureType.STONE_WALL ? docMods.wallHpMult : 1;
    const maxHp = Math.round((def.maxHealth + fortBonusHp) * wallDocMult);
    tile.structureType = type;
    tile.ruinedStructureType = undefined;
    tile.structureHealth = maxHp;
    tile.structureMaxHealth = maxHp;
    tile.underConstruction = effBuildTime > 0;
    tile.constructionProgress = effBuildTime > 0 ? 0 : 1;
    tile.buildTimeMs = effBuildTime;
    tile.ownerId = PLAYER_ID;
    tile.resourceType = ResourceType.NONE;
    tile.resourceAmount = 0;

    this.spawnParticle(x, y, '#fbbf24', `BUILDING ${def.name.toUpperCase()}`, 'TEXT');
    this.log(`Started constructing ${def.name}...`, '#93c5fd');
    this.rebuildSettlementNetwork();
    this.updateFogOfWar();
    this.recomputeCounts();
    soundFX.playBuild();
    return true;
  }

  setTacticalStance(stance: TacticalStance) {
    this.stats.tacticalStance = stance;
    if (stance !== TacticalStance.DEFENSIVE) {
      this.stats.defendBaseActive = false;
    }
    let label = 'Guard';
    let color = '#3b82f6';
    if (stance === TacticalStance.AGGRESSIVE) {
      label = 'Attack';
      color = '#ef4444';
    }
    if (stance === TacticalStance.HOLD) {
      label = 'Hold';
      color = '#f59e0b';
      this.units.forEach((u) => {
        if (u.ownerId === PLAYER_ID && u.unitClass !== UnitClass.WORKER) {
          u.path = [];
          u.action = UnitAction.IDLE;
        }
      });
    }
    this.log(`Army stance: ${label}.`, color);
    soundFX.playCommand();
  }

  updateMinions(dt: number) {
    const now = performance.now();
    // 10x longer resource extraction pacing
    const harvestInterval = Math.max(3000, 7500 / this.stats.harvestSpeedBonus);
    const allowAutoRepairScan = this.allowAutoRepairScan;
    this.allowAutoRepairScan = false;
    void dt;

    for (const u of this.units) {
      if (u.ownerId !== PLAYER_ID) continue;

      // Worker Repair / 50%-Cost Rebuild loop (includes damaged settlement perimeter defenses)
      if (u.unitClass === UnitClass.WORKER && u.repairTargetPos) {
        const rt = this.tiles[u.repairTargetPos.y * GRID_SIZE + u.repairTargetPos.x];
        const hasDamagedPerimeter =
          rt &&
          (rt.perimeterDefenseLevel || 0) >= 1 &&
          (rt.perimeterHealth || 0) < (rt.perimeterMaxHealth || 120);
        if (
          !rt ||
          rt.ownerId !== PLAYER_ID ||
          (rt.structureType === StructureType.NONE && !rt.ruinedStructureType && !hasDamagedPerimeter)
        ) {
          u.repairTargetPos = undefined;
          u.action = UnitAction.IDLE;
        } else if (Math.hypot(u.x - rt.x, u.y - rt.y) <= 1.9) {
          if (rt.structureType === StructureType.NONE && rt.ruinedStructureType) {
            const ruinType = rt.ruinedStructureType;
            const def = ENTITY_DEFINITIONS.structures[ruinType];
            if (def && this.canAffordRebuild(ruinType)) {
              const cost = this.getRebuildCost(ruinType);
              this.stats.wood -= cost.wood;
              this.stats.iron -= cost.iron;
              this.stats.coal -= cost.coal;
              this.stats.gold -= cost.gold;
              const fortBonusHp =
                ruinType === StructureType.TOWER
                  ? (this.stats.upgrades.KEEP_FORTIFICATIONS || 0) * 60
                  : 0;
              rt.structureType = ruinType;
              rt.ruinedStructureType = undefined;
              rt.structureMaxHealth = def.maxHealth + fortBonusHp;
              rt.structureHealth = rt.structureMaxHealth;
              rt.underConstruction = true;
              rt.constructionProgress = 0;
              rt.buildTimeMs = Math.max(1200, Math.round(def.buildTimeMs * 0.65));
              u.repairTargetPos = undefined;
              u.action = UnitAction.IDLE;
              this.rebuildSettlementNetwork();
              this.spawnParticle(rt.x, rt.y, '#fbbf24', `REBUILDING ${def.name.toUpperCase()}`, 'TEXT');
              this.log(`Worker rebuilding ${def.name} at 50% cost.`, '#38bdf8');
              soundFX.playBuild();
            } else {
              u.repairTargetPos = undefined;
              u.action = UnitAction.IDLE;
            }
            continue;
          }

          const isCastle = rt.structureType === StructureType.CASTLE;
          const needsStructRepair =
            rt.structureType !== StructureType.NONE &&
            (isCastle
              ? this.stats.baseHealth < this.stats.maxBaseHealth
              : rt.structureHealth !== undefined &&
                rt.structureMaxHealth !== undefined &&
                rt.structureHealth < rt.structureMaxHealth);
          const needsPerimeterRepair =
            (rt.perimeterDefenseLevel || 0) >= 1 &&
            rt.perimeterHealth !== undefined &&
            rt.perimeterMaxHealth !== undefined &&
            rt.perimeterHealth < rt.perimeterMaxHealth;
          if (!needsStructRepair && !needsPerimeterRepair) {
            u.repairTargetPos = undefined;
            u.action = UnitAction.IDLE;
            this.spawnParticle(rt.x, rt.y, '#4ade80', 'REPAIRED', 'TEXT');
          } else if (now - u.lastActionTime >= 750 * 1.25) {
            u.lastActionTime = now;
            if (needsStructRepair) {
              if (isCastle) {
                const city = this.getCityAt(rt.x, rt.y);
                if (city) {
                  city.health = Math.min(city.maxHealth, city.health + 14);
                  this.syncCastleSummaryStats();
                } else {
                  this.stats.baseHealth = Math.min(this.stats.maxBaseHealth, this.stats.baseHealth + 14);
                }
              } else if (rt.structureHealth !== undefined && rt.structureMaxHealth !== undefined) {
                rt.structureHealth = Math.min(rt.structureMaxHealth, rt.structureHealth + 14);
              }
            }
            if (needsPerimeterRepair && rt.perimeterHealth !== undefined && rt.perimeterMaxHealth !== undefined) {
              rt.perimeterHealth = Math.min(rt.perimeterMaxHealth, rt.perimeterHealth + 16);
            }
            this.spawnParticle(rt.x, rt.y, '#38bdf8', undefined, 'SPARK');
            soundFX.playMine();
          }
          continue;
        }
      }

      // Automatic Repair / Rebuild dispatch for idle workers
      if (
        allowAutoRepairScan &&
        u.unitClass === UnitClass.WORKER &&
        u.action === UnitAction.IDLE &&
        !u.repairTargetPos &&
        u.path.length === 0
      ) {
        const damaged = this.findNearestDamagedFriendlyStructure(Math.round(u.x), Math.round(u.y), true);
        if (damaged) {
          this.sendWorkerToRepair(u.id, damaged.x, damaged.y);
          continue;
        }
        const ruin = this.findNearestRebuildSite(Math.round(u.x), Math.round(u.y));
        if (ruin) {
          this.sendWorkerToRepair(u.id, ruin.x, ruin.y);
          continue;
        }
      }

      if (u.path.length === 0) {
        if (u.action === UnitAction.MOVING_TO_RESOURCE) {
          const rx = u.assignedResourcePos ? u.assignedResourcePos.x : Math.round(u.x);
          const ry = u.assignedResourcePos ? u.assignedResourcePos.y : Math.round(u.y);
          const tile = this.tiles[ry * GRID_SIZE + rx];

          if (
            tile &&
            tile.resourceType !== ResourceType.NONE &&
            tile.resourceAmount > 0 &&
            Math.hypot(u.x - rx, u.y - ry) <= 1.8
          ) {
            u.action = UnitAction.HARVESTING;
            u.harvestProgress = 0;
            u.lastActionTime = now;
          } else {
            const nextRes = this.findNearestResourceTile(
              Math.round(u.x),
              Math.round(u.y),
              u.preferredResourceType,
              14
            );
            if (nextRes) {
              this.sendWorkerToResource(u.id, nextRes.x, nextRes.y, Boolean(u.manualAssigned));
            } else {
              u.action = UnitAction.IDLE;
            }
          }
        } else if (u.action === UnitAction.RETURNING) {
          const drop = this.findNearestDropOff(u.x, u.y, PLAYER_ID);
          if (drop && Math.hypot(u.x - drop.x, u.y - drop.y) <= 2.4) {
            if (u.carryAmount > 0) {
              let label = '';
              let color = '#fbbf24';
              const dropCity = (this.stats.cities || []).find(
                (c) => hexDistance({ x: c.x, y: c.y }, drop) <= 3
              );
              const colonyBonus = dropCity?.charter === 'MINING_COLONY' ? 1.25 : 1;
              // 20x more profitable extraction payout on delivery
              let delivered = Math.round(u.carryAmount * 20 * colonyBonus);
              if (u.carryType === ResourceType.WOOD) {
                const millBonus = this.stats.lumberMillCount > 0 ? 1.25 : 1;
                delivered = Math.round(delivered * this.stats.resourceMultipliers.wood * millBonus);
                this.stats.wood += delivered;
                label = `+${delivered} WOOD`;
                color = '#4ade80';
              } else if (u.carryType === ResourceType.IRON) {
                delivered = Math.round(delivered * this.stats.resourceMultipliers.iron);
                this.stats.iron += delivered;
                label = `+${delivered} IRON`;
                color = '#93c5fd';
              } else if (u.carryType === ResourceType.COAL) {
                delivered = Math.round(delivered * this.stats.resourceMultipliers.coal);
                this.stats.coal += delivered;
                label = `+${delivered} COAL`;
                color = '#cbd5e1';
              } else if (u.carryType === ResourceType.GOLD) {
                delivered = Math.round(delivered * this.stats.resourceMultipliers.gold);
                this.stats.gold += delivered;
                label = `+${delivered} GOLD`;
                color = '#fbbf24';
              }

              this.stats.totalResourcesDelivered += delivered;
              u.deliveredTotal += delivered;
              this.spawnParticle(u.x, u.y, color, label, 'TEXT');
              soundFX.playDepositTick();
            }

            u.carryAmount = 0;
            u.carryType = ResourceType.NONE;

            // Respect Resource Priority toggle when returning auto-assigned workers head back out
            const priorityRes = this.getPriorityResourceType();
            if (!u.manualAssigned && priorityRes && u.preferredResourceType !== priorityRes) {
              const prioTile = this.findNearestResourceTile(
                Math.round(u.x),
                Math.round(u.y),
                priorityRes,
                32
              );
              if (prioTile) {
                this.sendWorkerToResource(u.id, prioTile.x, prioTile.y, false);
                continue;
              }
            }

            if (u.assignedResourcePos) {
              const targetTile =
                this.tiles[u.assignedResourcePos.y * GRID_SIZE + u.assignedResourcePos.x];
              if (targetTile && targetTile.resourceAmount > 0) {
                u.action = UnitAction.MOVING_TO_RESOURCE;
                u.path = findPath(
                  Math.round(u.x),
                  Math.round(u.y),
                  targetTile.x,
                  targetTile.y,
                  this.tiles,
                  false,
                  PLAYER_ID
                );
              } else {
                const replacement = this.findNearestResourceTile(
                  Math.round(u.x),
                  Math.round(u.y),
                  u.preferredResourceType,
                  16
                );
                if (replacement) {
                  this.sendWorkerToResource(u.id, replacement.x, replacement.y, Boolean(u.manualAssigned));
                } else {
                  u.assignedResourcePos = undefined;
                  u.action = UnitAction.IDLE;
                }
              }
            } else {
              u.action = UnitAction.IDLE;
            }
          } else if (drop) {
            u.path = findPath(
              Math.round(u.x),
              Math.round(u.y),
              drop.x,
              drop.y,
              this.tiles,
              false,
              PLAYER_ID
            );
          } else {
            u.action = UnitAction.IDLE;
          }
        }
      }

      if (u.action === UnitAction.HARVESTING) {
        const rx = u.assignedResourcePos ? u.assignedResourcePos.x : Math.round(u.x);
        const ry = u.assignedResourcePos ? u.assignedResourcePos.y : Math.round(u.y);
        const tile = this.tiles[ry * GRID_SIZE + rx];

        if (!tile || tile.resourceType === ResourceType.NONE || tile.resourceAmount <= 0) {
          u.harvestProgress = 0;
          if (u.carryAmount > 0) {
            u.action = UnitAction.RETURNING;
            const drop = this.findNearestDropOff(u.x, u.y, PLAYER_ID);
            if (drop) {
              u.path = findPath(Math.round(u.x), Math.round(u.y), drop.x, drop.y, this.tiles, false, PLAYER_ID);
            }
          } else {
            const replacement = this.findNearestResourceTile(rx, ry, u.preferredResourceType, 14);
            if (replacement) {
              this.sendWorkerToResource(u.id, replacement.x, replacement.y);
            } else {
              u.action = UnitAction.IDLE;
            }
          }
          continue;
        }

        const workerHeroBoost = this.getHeroWorkerAuraBoost(u.x, u.y, now);
        const effHarvestInterval = Math.max(220, harvestInterval / workerHeroBoost);
        u.harvestProgress = Math.min(1, (now - u.lastActionTime) / effHarvestInterval);
        if (now - u.lastActionTime >= effHarvestInterval) {
          u.lastActionTime = now;
          u.harvestProgress = 0;
          const strikeCap = tile.isSuperMineral ? 12 : 5;
          const amount = Math.min(strikeCap, tile.resourceAmount, u.maxCarry - u.carryAmount);
          if (amount > 0) {
            u.carryAmount += amount;
            u.carryType = tile.resourceType;
            tile.resourceAmount -= amount;
            const chipColor =
              tile.isSuperMineral && tile.superMineralColor
                ? tile.superMineralColor
                : tile.resourceType === ResourceType.WOOD
                ? '#4ade80'
                : tile.resourceType === ResourceType.GOLD
                ? '#fbbf24'
                : '#94a3b8';
            this.spawnParticle(u.x, u.y, chipColor, undefined, 'SPARK');
            soundFX.playMine(tile.resourceType === ResourceType.WOOD ? 'WOOD' : 'MINERAL');
          }

          if (tile.resourceAmount > 0 && tile.resourceAmount <= 60 && !this.stats.lowNodeAlerts[tile.id]) {
            this.stats.lowNodeAlerts[tile.id] = now;
            const resLabel =
              tile.resourceType === ResourceType.WOOD
                ? 'Wood'
                : tile.resourceType === ResourceType.IRON
                ? 'Iron'
                : tile.resourceType === ResourceType.COAL
                ? 'Coal'
                : 'Gold';
            this.stats.nodePings.push({
              x: tile.x,
              y: tile.y,
              resourceType: tile.resourceType,
              expiresAt: now + 14000,
              reason: 'LOW',
            });
            const replacement = this.findNearestResourceTileExcluding(tile.x, tile.y, tile.resourceType, 28, tile.id);
            if (replacement) {
              this.stats.nodePings.push({
                x: replacement.x,
                y: replacement.y,
                resourceType: replacement.resourceType,
                expiresAt: now + 14000,
                reason: 'REPLACEMENT',
              });
            }
            this.log(
              `${resLabel} (${tile.x},${tile.y}) running low · ${tile.resourceAmount} left.`,
              '#fbbf24'
            );
          }

          if (tile.resourceAmount <= 0) {
            const depletedRes = tile.resourceType;
            tile.resourceType = ResourceType.NONE;
            if (tile.terrain === TerrainType.FOREST || tile.terrain === TerrainType.GOLD_VEIN) {
              tile.terrain = TerrainType.GRASS;
            }
            soundFX.playNodeDepleted();
            const replacement = this.findNearestResourceTileExcluding(tile.x, tile.y, depletedRes, 30, tile.id);
            if (replacement) {
              this.stats.nodePings.push({
                x: replacement.x,
                y: replacement.y,
                resourceType: replacement.resourceType,
                expiresAt: now + 16000,
                reason: 'REPLACEMENT',
              });
              this.log(
                `Node (${tile.x},${tile.y}) depleted! Replacement pinged at (${replacement.x},${replacement.y}).`,
                '#fbbf24'
              );
            } else {
              this.log(`Node (${tile.x},${tile.y}) depleted!`, '#f87171');
            }
          }

          if (u.carryAmount >= u.maxCarry || tile.resourceAmount <= 0) {
            u.action = UnitAction.RETURNING;
            const drop = this.findNearestDropOff(u.x, u.y, PLAYER_ID);
            if (drop) {
              u.path = findPath(
                Math.round(u.x),
                Math.round(u.y),
                drop.x,
                drop.y,
                this.tiles,
                false,
                PLAYER_ID
              );
            }
          }
        }
      }
    }
  }

  findNearestResourceTileExcluding(
    fromX: number,
    fromY: number,
    resourceType: ResourceType | undefined,
    maxDist: number,
    excludeTileId: number
  ): Tile | null {
    const candidates: { tile: Tile; score: number; dist: number }[] = [];
    for (const t of this.tiles) {
      if (t.id === excludeTileId) continue;
      if (t.resourceAmount > 0 && t.resourceType !== ResourceType.NONE && t.explored) {
        if (resourceType && t.resourceType !== resourceType) continue;
        const dst = hexDistance({ x: fromX, y: fromY }, { x: t.x, y: t.y });
        if (dst > maxDist) continue;
        const assignedCount = this.units.filter(
          (u) =>
            u.ownerId === PLAYER_ID &&
            u.unitClass === UnitClass.WORKER &&
            u.health > 0 &&
            u.assignedResourcePos?.x === t.x &&
            u.assignedResourcePos?.y === t.y
        ).length;
        candidates.push({
          tile: t,
          score: dst + assignedCount * 2.2 + (t.isSuperMineral ? -0.6 : 0),
          dist: dst,
        });
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.score - b.score || a.dist - b.dist);
    return candidates[0].tile;
  }

  updateDiagnosticsAndTelemetry() {
    const now = performance.now();
    // Prune expired node pings
    this.stats.nodePings = (this.stats.nodePings || []).filter((p) => p.expiresAt > now);

    // Peak resource rate/min
    const ratePerMin =
      (this.stats.woodRate + this.stats.ironRate + this.stats.coalRate + this.stats.goldRate) * 60;
    if (ratePerMin > this.stats.telemetry.peakRatePerMin) {
      this.stats.telemetry.peakRatePerMin = ratePerMin;
    }

    // Track active raid duration on player side of river
    const activeRaiders = this.units.some(
      (u) => u.ownerId === AI_ID && u.health > 0 && u.isAssaultUnit && u.x < 34
    );
    if (activeRaiders) {
      if (this.raidActiveStartSec === null) {
        this.raidActiveStartSec = this.stats.elapsedSeconds;
      }
      const dur = Math.max(1, this.stats.elapsedSeconds - this.raidActiveStartSec);
      this.stats.telemetry.currentRaidDurationSec = dur;
      if (dur > this.stats.telemetry.longestRaidSec) {
        this.stats.telemetry.longestRaidSec = dur;
      }
    } else {
      this.raidActiveStartSec = null;
      this.stats.telemetry.currentRaidDurationSec = 0;
    }

    // Haul-distance & bottleneck diagnostics
    const alerts: DiagnosticAlert[] = [];
    let maxHaul = 0;
    let farTilePos: Coordinates | undefined;
    for (const w of this.units) {
      if (
        w.ownerId === PLAYER_ID &&
        w.unitClass === UnitClass.WORKER &&
        w.assignedResourcePos
      ) {
        const drop = this.findNearestDropOff(w.assignedResourcePos.x, w.assignedResourcePos.y, PLAYER_ID);
        if (drop) {
          const d = hexDistance(w.assignedResourcePos, drop);
          if (d > maxHaul) {
            maxHaul = d;
            farTilePos = w.assignedResourcePos;
          }
        }
      }
    }
    const hasNearbyBuildingDepot =
      farTilePos &&
      this.tiles.some(
        (t) =>
          t.ownerId === PLAYER_ID &&
          t.structureType === StructureType.STORAGE_DEPOT &&
          hexDistance({ x: t.x, y: t.y }, farTilePos!) <= 5
      );
    this.stats.suggestDepot = maxHaul > 7 && !hasNearbyBuildingDepot;
    if (this.stats.suggestDepot) {
      alerts.push({
        id: 'haul-dist',
        kind: 'HAUL_DISTANCE',
        message: `Hauling ${maxHaul} hexes — build forward Depot`,
        tilePos: farTilePos,
        actionLabel: 'Fwd Depot',
      });
    }

    // Compute bottleneck resource for next Keep tier
    let bottleneck: ResourceType = ResourceType.NONE;
    const nextTier = CASTLE_TIERS.find((t) => t.level === this.stats.castleLevel + 1);
    if (nextTier) {
      const checks: { res: ResourceType; name: string; deficit: number }[] = [
        { res: ResourceType.WOOD, name: 'Wood', deficit: Math.max(0, nextTier.wood - this.stats.wood) },
        { res: ResourceType.IRON, name: 'Iron', deficit: Math.max(0, nextTier.iron - this.stats.iron) },
        { res: ResourceType.COAL, name: 'Coal', deficit: Math.max(0, nextTier.coal - this.stats.coal) },
        { res: ResourceType.GOLD, name: 'Gold', deficit: Math.max(0, nextTier.gold - this.stats.gold) },
      ].sort((a, b) => b.deficit - a.deficit);
      if (checks[0].deficit > 0) {
        bottleneck = checks[0].res;
        const onBottleneck = this.units.filter(
          (u) =>
            u.ownerId === PLAYER_ID &&
            u.unitClass === UnitClass.WORKER &&
            u.preferredResourceType === bottleneck &&
            u.action !== UnitAction.IDLE
        ).length;
        if (onBottleneck === 0) {
          alerts.push({
            id: 'bottleneck',
            kind: 'BOTTLENECK',
            message: `T${nextTier.level} needs ${checks[0].deficit} ${checks[0].name} (0 workers)`,
            resource: bottleneck,
          });
        }
      }
    }
    this.stats.telemetry.bottleneckResource = bottleneck;

    if (this.stats.idleWorkerCount > 0) {
      alerts.push({
        id: 'idle-workers',
        kind: 'IDLE_WORKERS',
        message: `${this.stats.idleWorkerCount} idle worker${this.stats.idleWorkerCount > 1 ? 's' : ''}`,
        actionLabel: 'Reassign Idle',
      });
    }

    const activeRepPing = this.stats.nodePings.find((p) => p.reason === 'REPLACEMENT');
    if (activeRepPing) {
      alerts.push({
        id: 'low-node',
        kind: 'LOW_NODE',
        message: `New node (${activeRepPing.x},${activeRepPing.y}) ready`,
        tilePos: { x: activeRepPing.x, y: activeRepPing.y },
        resource: activeRepPing.resourceType,
        actionLabel: 'Replace',
      });
    }

    this.stats.diagnostics = alerts.slice(0, 3);
  }

  stepSmartWorkerPreset() {
    const p = this.stats.resourcePriority;
    if (p !== 'TECH_RUSH' && p !== 'MAX_ARMY' && p !== 'FORTIFY') return;
    if (this.stats.idleWorkerCount > 0) {
      this.sendIdleWorkersToAutoMine();
      return;
    }
    const desired = this.getPriorityResourceType();
    if (!desired) return;
    const workersOnDesired = this.units.filter(
      (u) =>
        u.ownerId === PLAYER_ID &&
        u.unitClass === UnitClass.WORKER &&
        u.preferredResourceType === desired &&
        u.action !== UnitAction.IDLE
    ).length;
    if (workersOnDesired === 0) {
      const candidate = this.units.find(
        (u) =>
          u.ownerId === PLAYER_ID &&
          u.unitClass === UnitClass.WORKER &&
          !u.manualAssigned &&
          !u.repairTargetPos &&
          u.carryAmount === 0 &&
          u.action !== UnitAction.RETURNING
      );
      if (candidate) {
        const node = this.findNearestResourceTile(
          Math.round(candidate.x),
          Math.round(candidate.y),
          desired,
          32
        );
        if (node) {
          this.sendWorkerToResource(candidate.id, node.x, node.y, false);
        }
      }
    }
  }

  queueForwardDepotNear(nearX?: number, nearY?: number): Coordinates | null {
    const def = ENTITY_DEFINITIONS.structures[StructureType.STORAGE_DEPOT];
    if (this.stats.wood < def.wood) {
      this.log(`Need ${def.wood}W for Forward Storage Depot.`, '#f87171');
      return null;
    }

    let anchorX = nearX;
    let anchorY = nearY;
    if (anchorX === undefined || anchorY === undefined) {
      let bestHaul = 0;
      for (const w of this.units) {
        if (w.ownerId === PLAYER_ID && w.unitClass === UnitClass.WORKER && w.assignedResourcePos) {
          const drop = this.findNearestDropOff(w.assignedResourcePos.x, w.assignedResourcePos.y, PLAYER_ID);
          if (drop) {
            const d = hexDistance(w.assignedResourcePos, drop);
            if (d > bestHaul) {
              bestHaul = d;
              anchorX = w.assignedResourcePos.x;
              anchorY = w.assignedResourcePos.y;
            }
          }
        }
      }
    }
    if (anchorX === undefined || anchorY === undefined) return null;

    const keep = this.stats.castlePos || { x: 13, y: 30 };
    const candidates = this.tiles
      .filter((t) => {
        const d = hexDistance({ x: anchorX!, y: anchorY! }, { x: t.x, y: t.y });
        return d >= 1 && d <= 4 && this.canBuildAt(t.x, t.y, StructureType.STORAGE_DEPOT);
      })
      .sort((a, b) => {
        const aEmpty = a.resourceAmount === 0 ? 0 : 1;
        const bEmpty = b.resourceAmount === 0 ? 0 : 1;
        if (aEmpty !== bEmpty) return aEmpty - bEmpty;
        const aScore = hexDistance({ x: anchorX!, y: anchorY! }, { x: a.x, y: a.y }) + hexDistance(keep, { x: a.x, y: a.y }) * 0.25;
        const bScore = hexDistance({ x: anchorX!, y: anchorY! }, { x: b.x, y: b.y }) + hexDistance(keep, { x: b.x, y: b.y }) * 0.25;
        return aScore - bScore;
      });

    const spot = candidates[0];
    if (!spot) {
      this.log('No explored open hex near distant workers for a Depot.', '#fbbf24');
      return null;
    }

    if (!this.buildStructure(spot.x, spot.y, StructureType.STORAGE_DEPOT)) {
      return null;
    }

    const helper =
      this.units.find(
        (u) => u.ownerId === PLAYER_ID && u.unitClass === UnitClass.WORKER && u.action === UnitAction.IDLE
      ) ||
      this.units.find(
        (u) => u.ownerId === PLAYER_ID && u.unitClass === UnitClass.WORKER && u.carryAmount === 0
      );
    if (helper) {
      this.moveUnit(helper.id, spot.x, spot.y);
    }

    this.stats.suggestDepot = false;
    this.stats.diagnostics = this.stats.diagnostics.filter((d) => d.kind !== 'HAUL_DISTANCE');
    this.log(`Forward Storage Depot queued at (${spot.x},${spot.y})!`, '#4ade80');
    return { x: spot.x, y: spot.y };
  }

  replaceDepletedNode(tx?: number, ty?: number): boolean {
    const ping = this.stats.nodePings.find((p) => p.reason === 'REPLACEMENT');
    const goalX = tx ?? ping?.x;
    const goalY = ty ?? ping?.y;
    if (goalX === undefined || goalY === undefined) {
      const n = this.sendIdleWorkersToAutoMine();
      this.stats.diagnostics = this.stats.diagnostics.filter((d) => d.kind !== 'LOW_NODE');
      return n > 0;
    }
    const worker =
      this.units.find(
        (u) =>
          u.ownerId === PLAYER_ID &&
          u.unitClass === UnitClass.WORKER &&
          u.action === UnitAction.IDLE &&
          !u.repairTargetPos
      ) ||
      this.units.find(
        (u) =>
          u.ownerId === PLAYER_ID &&
          u.unitClass === UnitClass.WORKER &&
          !u.manualAssigned &&
          !u.repairTargetPos &&
          u.carryAmount === 0
      );
    if (!worker) return false;
    const ok = this.sendWorkerToResource(worker.id, goalX, goalY, true);
    if (ok) {
      this.stats.nodePings = this.stats.nodePings.filter(
        (p) => !(p.reason === 'REPLACEMENT' && p.x === goalX && p.y === goalY)
      );
      this.stats.diagnostics = this.stats.diagnostics.filter((d) => d.kind !== 'LOW_NODE');
      this.log(`Dispatched Wk #${worker.unitNumber} to replacement node (${goalX},${goalY}).`, '#4ade80');
    }
    return ok;
  }

  recallWoundedUnits(): number {
    const keep = this.stats.castlePos;
    if (!keep) return 0;
    let recalled = 0;
    for (const u of this.units) {
      if (u.ownerId !== PLAYER_ID || u.unitClass === UnitClass.WORKER || u.health <= 0) continue;
      const ratio = u.health / Math.max(1, u.maxHealth);
      const threshold = u.type === UnitType.HERO ? 0.35 : 0.6;
      if (ratio <= threshold) {
        u.targetUnitId = undefined;
        u.marchTarget = undefined;
        u.attackMove = false;
        this.moveUnit(u.id, keep.x, keep.y);
        recalled++;
      }
    }
    if (recalled > 0) {
      this.spawnParticle(keep.x, keep.y, '#38bdf8', `RECALLING ${recalled} WOUNDED`, 'TEXT');
      this.log(`Recalled ${recalled} wounded unit${recalled > 1 ? 's' : ''} back to the Keep.`, '#38bdf8');
      soundFX.playCommand();
    }
    return recalled;
  }

  serializeState(): string {
    const compactTiles = this.tiles.map((t) => ({
      id: t.id,
      terrain: t.terrain,
      ownerId: t.ownerId,
      rt: t.resourceType,
      ra: t.resourceAmount,
      mra: t.maxResourceAmount,
      sm: t.isSuperMineral || undefined,
      smm: t.superMineralMultiplier || undefined,
      sms: t.superMineralShape || undefined,
      smc: t.superMineralColor || undefined,
      smn: t.superMineralName || undefined,
      st: t.structureType,
      rst: t.ruinedStructureType || undefined,
      sh: t.structureHealth,
      smh: t.structureMaxHealth,
      uc: t.underConstruction || undefined,
      cp: t.constructionProgress,
      bt: t.buildTimeMs,
      exp: t.explored ? 1 : 0,
      pdl: t.perimeterDefenseLevel || 0,
      ph: t.perimeterHealth,
      pmh: t.perimeterMaxHealth,
      til: t.towerInsertLevel || 0,
      tt: t.trapType || undefined,
      ta: t.trapArmed,
      tc: t.trapCharges,
      tmc: t.trapMaxCharges,
      fp: t.flagProgress || 0,
      fc: t.flagClaimed || false,
      fg: t.guardianUnitId,
      pk: t.pickup,
    }));

    const now = performance.now();
    const savedHero = this.stats.hero
      ? {
          ...this.stats.hero,
          buffs: this.stats.hero.buffs
            .filter((b) => b.expiresAt > now)
            .map((b) => ({
              ...b,
              remainingMs: Math.max(0, b.expiresAt - now),
            })),
          scrollCooldownUntil: Math.max(0, (this.stats.hero.scrollCooldownUntil || 0) - now),
        }
      : undefined;

    const savedHeroes: HeroProfile[] = (this.stats.heroes || []).map((hp) => ({
      ...hp,
      powerCooldownUntil: Math.max(0, (hp.powerCooldownUntil || 0) - now),
    }));

    return JSON.stringify({
      version: 1,
      savedAt: Date.now(),
      stats: {
        ...this.stats,
        hero: savedHero || this.stats.hero,
        heroes: savedHeroes,
        logs: this.stats.logs.slice(0, 12),
        nodePings: [],
        diagnostics: [],
      },
      tiles: compactTiles,
      units: this.units.map((u) => ({
        ...u,
        path: [],
        heroPowerCooldownUntil: u.heroPowerCooldownUntil ? Math.max(0, u.heroPowerCooldownUntil - now) : 0,
        burnUntil: u.burnUntil && u.burnUntil > now ? u.burnUntil - now : 0,
      })),
      firePatches: this.firePatches,
      battleLineages: this.battleLineages.slice(0, 8),
      timers: {
        waveTimer: this.waveTimer,
        elapsedPlayTime: this.elapsedPlayTime,
        cityTradeTimer: this.cityTradeTimer,
        lastResources: this.lastResources,
        unitNumberCounters: this.unitNumberCounters,
        rallyPoint: this.rallyPoint,
      },
    });
  }

  loadSerializedState(rawJson: string): boolean {
    try {
      const data = JSON.parse(rawJson);
      if (!data || data.version !== 1 || !Array.isArray(data.tiles) || !data.stats) {
        return false;
      }
      this.resetState(GamePhase.PLAYING);

      for (const ct of data.tiles) {
        const tile = this.tiles[ct.id];
        if (!tile) continue;
        tile.terrain = ct.terrain;
        tile.ownerId = ct.ownerId;
        tile.resourceType = ct.rt;
        tile.resourceAmount = ct.ra;
        tile.maxResourceAmount = ct.mra;
        tile.isSuperMineral = ct.sm;
        tile.superMineralMultiplier = ct.smm;
        tile.superMineralShape = ct.sms;
        tile.superMineralColor = ct.smc;
        tile.superMineralName = ct.smn;
        tile.structureType = ct.st;
        tile.ruinedStructureType = ct.rst;
        tile.structureHealth = ct.sh;
        tile.structureMaxHealth = ct.smh;
        tile.underConstruction = ct.uc;
        tile.constructionProgress = ct.cp;
        tile.buildTimeMs = ct.bt;
        tile.explored = Boolean(ct.exp);
        tile.perimeterDefenseLevel = ct.pdl || 0;
        tile.perimeterHealth = ct.ph;
        tile.perimeterMaxHealth = ct.pmh;
        tile.towerInsertLevel = ct.til || 0;
        tile.trapType = ct.tt;
        tile.trapArmed = ct.ta;
        tile.trapCharges = ct.tc;
        tile.trapMaxCharges = ct.tmc;
        tile.flagProgress = ct.fp || 0;
        tile.flagClaimed = Boolean(ct.fc);
        tile.guardianUnitId = ct.fg;
        tile.pickup = ct.pk;
      }

      const now = performance.now();
      const loadedHero = data.stats.hero || {};
      const restoredBuffs: HeroBuff[] = Array.isArray(loadedHero.buffs)
        ? loadedHero.buffs
            .filter((b: HeroBuff) => (b.remainingMs ?? 0) > 0)
            .map((b: HeroBuff) => ({
              ...b,
              expiresAt: now + (b.remainingMs || 0),
            }))
        : [];

      const fallbackCities: CityState[] =
        Array.isArray(data.stats.cities) && data.stats.cities.length > 0
          ? data.stats.cities
          : data.stats.castlePos
          ? [
              {
                id: 'city-1',
                name: CITY_NAMES[0],
                x: data.stats.castlePos.x,
                y: data.stats.castlePos.y,
                level: data.stats.castleLevel || 1,
                health: data.stats.baseHealth || 250,
                maxHealth: data.stats.maxBaseHealth || 250,
                isCapital: true,
                foundedAtSec: 0,
              },
            ]
          : [];

      const loadedCities: CityState[] = fallbackCities.map((c, idx) => ({
        charter: idx === 0 || c.isCapital ? 'CAPITAL' : 'TRADE_HUB',
        tradeIncomeTotal: 0,
        roadLinkedToCapital: true,
        ...c,
      }));

      const loadedHeroes: HeroProfile[] =
        Array.isArray(data.stats.heroes) && data.stats.heroes.length > 0
          ? data.stats.heroes.map((hp: HeroProfile) => ({
              ...hp,
              powerCooldownUntil:
                hp.powerCooldownUntil && hp.powerCooldownUntil > 0 && hp.powerCooldownUntil < 120000
                  ? now + hp.powerCooldownUntil
                  : 0,
            }))
          : this.stats.heroes;

      this.stats = {
        ...this.stats,
        ...data.stats,
        phase: GamePhase.PLAYING,
        activeDoctrines: data.stats.activeDoctrines || [],
        pendingDoctrineTier: data.stats.pendingDoctrineTier ?? null,
        nextWaveFlank: data.stats.nextWaveFlank || 'BRIDGE',
        nextWaveArchetype: data.stats.nextWaveArchetype || 'BALANCED',
        legionFormations: {
          1: 'WEDGE',
          2: 'PHALANX',
          3: 'SKIRMISH',
          ...(data.stats.legionFormations || {}),
        },
        cities: loadedCities,
        activeCityId: data.stats.activeCityId || loadedCities[0]?.id || null,
        heroes: loadedHeroes,
        activeHeroId: data.stats.activeHeroId || loadedHeroes[0]?.id || 'hero-vanguard',
        firePatchesCount: Array.isArray(data.firePatches) ? data.firePatches.length : 0,
        cityTradeGoldPerMin: data.stats.cityTradeGoldPerMin || 0,
        diagnostics: [],
        nodePings: [],
        hero: {
          ...this.stats.hero,
          ...loadedHero,
          buffs: restoredBuffs,
          scrollCooldownUntil:
            loadedHero.scrollCooldownUntil && loadedHero.scrollCooldownUntil > 0 && loadedHero.scrollCooldownUntil < 60000
              ? now + loadedHero.scrollCooldownUntil
              : 0,
        },
        telemetry: {
          t2UnlockSec: null,
          t3UnlockSec: null,
          firstEvolutionSec: null,
          totalEvolutions: 0,
          peakRatePerMin: 0,
          longestRaidSec: 0,
          currentRaidDurationSec: 0,
          bottleneckResource: ResourceType.NONE,
          ...(data.stats.telemetry || {}),
        },
        lowNodeAlerts: data.stats.lowNodeAlerts || {},
      };

      this.units = Array.isArray(data.units)
        ? data.units.map((u: Unit) => ({
            ...u,
            heroPowerCooldownUntil:
              u.heroPowerCooldownUntil && u.heroPowerCooldownUntil > 0 && u.heroPowerCooldownUntil < 120000
                ? now + u.heroPowerCooldownUntil
                : 0,
            burnUntil:
              u.burnUntil && u.burnUntil > 0 && u.burnUntil < 20000 ? now + u.burnUntil : 0,
          }))
        : [];
      this.firePatches = Array.isArray(data.firePatches) ? data.firePatches : [];
      this.battleLineages = Array.isArray(data.battleLineages) ? data.battleLineages : [];

      if (data.timers) {
        this.waveTimer = data.timers.waveTimer || 0;
        this.elapsedPlayTime = data.timers.elapsedPlayTime || 0;
        this.cityTradeTimer = data.timers.cityTradeTimer || 0;
        this.lastResources = data.timers.lastResources || this.lastResources;
        this.unitNumberCounters = data.timers.unitNumberCounters || {};
        this.rallyPoint = data.timers.rallyPoint || null;
      }

      this.syncCastleSummaryStats();
      this.rebuildSettlementNetwork();
      this.updateLogistics();
      this.updateFogOfWar();
      this.applyUpgradesToAllEntities();
      this.recomputeFortificationScore();
      this.recomputeCounts();
      this.updateDiagnosticsAndTelemetry();
      this.log('Loaded saved campaign checkpoint.', '#38bdf8');
      soundFX.playUpgrade();
      return true;
    } catch {
      return false;
    }
  }
}
