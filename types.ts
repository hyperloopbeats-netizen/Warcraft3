export enum TerrainType {
  VOID = 0,
  GRASS = 1,
  WATER = 2,
  MOUNTAIN = 3,
  GOLD_VEIN = 4,
  BASE = 5,
  FOREST = 6,
  ARTIFACT = 7,
  FLAG = 8,
}

export enum GamePhase {
  TITLE = 'TITLE',
  PLACE_CASTLE = 'PLACE_CASTLE',
  PLAYING = 'PLAYING',
  VICTORY = 'VICTORY',
  GAME_OVER = 'GAME_OVER',
}

export enum UnitType {
  HERO = 0,
  MINION = 1,
  RIVAL_HERO = 2,
}

export enum UnitClass {
  SOLDIER = 0,
  KNIGHT = 1,
  SHIELD = 2,
  MEDIC = 3,
  CATAPULT = 4,
  WORKER = 5,
  FOOTMAN = 6,
  ARCHER = 7,
  ORC_GRUNT = 8,
  ORC_RAIDER = 9,
  ORC_PEON = 10,
  ORC_SHAMAN = 11,
  ORC_BERSERKER = 12,
  ORC_LEADER = 13,
  GRYPHON_RIDER = 14,
  DRAGON_BOSS = 15,
}

export enum ResourceType {
  NONE = 0,
  WOOD = 1,
  IRON = 2,
  COAL = 3,
  GOLD = 4,
}

export enum Profession {
  IDLE = 0,
  LUMBERJACK = 1,
  MINER = 2,
  GATHERER = 3,
  PATROL = 4,
  GUARD = 5,
  MEDIC = 6,
  SIEGE = 7,
}

export enum UnitAction {
  IDLE = 0,
  MOVING_TO_RESOURCE = 1,
  HARVESTING = 2,
  RETURNING = 3,
  PATROLLING = 4,
  DEFENDING = 5,
  HEALING = 6,
  CHARGING = 7,
  SIEGE_MODE = 8,
  ATTACKING = 9,
}

export enum StructureType {
  NONE = 0,
  STORAGE_DEPOT = 1,
  TOWER = 2,
  BARRACKS = 3,
  WORKSHOP = 4, // Mining Guild
  CASTLE = 5,
  ENEMY_KEEP = 6,
  ENEMY_BARRACKS = 7,
  ENEMY_OUTPOST = 8,
  LUMBER_MILL = 9,
  BLACKSMITH = 10,
  STABLES = 11,
  STONE_WALL = 12,
  ENEMY_FARM = 13,
  ENEMY_TOWER = 14,
  ENEMY_FORGE = 15,
}

export type CommandMode = 'DEFAULT' | 'ATTACK_MOVE' | 'RALLY_ALL';

export type ResourcePriority =
  | 'BALANCED'
  | 'WOOD'
  | 'IRON'
  | 'GOLD'
  | 'TECH_RUSH'
  | 'MAX_ARMY'
  | 'FORTIFY';

export type ThreatFlank = 'NORTH' | 'BRIDGE' | 'SOUTH';

export type WaveArchetype = 'BALANCED' | 'FLANKERS' | 'SIEGE_BREAKERS' | 'RANGED_HARASS';

export type DoctrineId =
  | 'T2_GUILD_LABOR'
  | 'T2_BASTION_MASONRY'
  | 'T2_WAR_MUSTERING'
  | 'T3_DEEP_VEINS'
  | 'T3_SHIELD_DOCTRINE'
  | 'T3_VANGUARD_TEMPO'
  | 'T4_ROYAL_FOUNDRY_OPS'
  | 'T4_IRON_CITADEL'
  | 'T4_CRUSADER_HOST'
  | 'T5_SOVEREIGN_BOUNTY'
  | 'T5_BULWARK_ETERNAL'
  | 'T5_GRAND_CRUSADE';

export interface DoctrineDefinition {
  id: DoctrineId;
  tier: number;
  name: string;
  bonusText: string;
  tradeoffText: string;
  harvestMult?: number;
  keepHpMult?: number;
  wallHpMult?: number;
  buildTimeMult?: number;
  troopCostMult?: number;
  troopDmgBonus?: number;
  troopArmorBonus?: number;
  moveSpeedMult?: number;
  towerDmgMult?: number;
}

export interface DiagnosticAlert {
  id: string;
  kind: 'HAUL_DISTANCE' | 'BOTTLENECK' | 'IDLE_WORKERS' | 'LOW_NODE';
  message: string;
  resource?: ResourceType;
  tilePos?: Coordinates;
  actionLabel?: string;
}

export interface NodeHighlightPing {
  x: number;
  y: number;
  resourceType: ResourceType;
  expiresAt: number;
  reason: 'LOW' | 'REPLACEMENT';
}

export interface PacingTelemetry {
  t2UnlockSec: number | null;
  t3UnlockSec: number | null;
  firstEvolutionSec: number | null;
  totalEvolutions: number;
  peakRatePerMin: number;
  longestRaidSec: number;
  currentRaidDurationSec: number;
  bottleneckResource: ResourceType;
}

export type WeatherType = 'CLEAR' | 'MIST' | 'RAIN' | 'STORM';

export type CastleWindowSlot = 'NORTH' | 'EAST' | 'SOUTH' | 'WEST';

export type SacredGeometryShape =
  | 'FLOWER_OF_LIFE'
  | 'METATRON_CUBE'
  | 'SRI_YANTRA'
  | 'VESICA_PISCIS'
  | 'MERKABA';

export type TrapType = 'NONE' | 'SPIKE_TRAP' | 'BLADE_TRAP' | 'FIRE_MINE';

export type UnitLineageTrait = 'BLADE_MASTER' | 'IRON_WALL' | 'DEADEYE' | 'SIEGE_BREAKER';

export type CastleWingId = 'ROYAL_FOUNDRY' | 'GRAND_GRANARY' | 'WATCH_CITADEL' | 'WAR_SANCTUM';

export interface CastleWingDefinition {
  id: CastleWingId;
  name: string;
  shortName: string;
  wood: number;
  iron: number;
  coal: number;
  gold: number;
  maxLevel: number;
  requiredTier: number;
  description: string;
}

export interface TrapDefinition {
  type: Exclude<TrapType, 'NONE'>;
  name: string;
  shortName: string;
  wood: number;
  iron: number;
  coal: number;
  gold: number;
  damage: number;
  aoeRadius: number;
  charges: number;
  rearmMs: number;
  slowMs?: number;
  color: string;
  description: string;
}

export interface BattleLineageRecord {
  id: string;
  name: string;
  generation: number;
  phase: 'CLASH' | 'DUEL' | 'BREAKTHROUGH' | 'EVOLVED';
  x: number;
  y: number;
  strikes: number;
  xp: number;
  participants: number;
  dominantTrait: UnitLineageTrait;
  startedAt: number;
  lastEventAt: number;
}

export interface LegionGroupSummary {
  id: number;
  name: string;
  count: number;
  leaderId?: string;
  anchor?: Coordinates;
}

export type LegionFormationId = 'WEDGE' | 'PHALANX' | 'SKIRMISH' | 'RING';

export type CityCharterId = 'CAPITAL' | 'TRADE_HUB' | 'BORDER_FORTRESS' | 'MINING_COLONY';

export interface CityState {
  id: string;
  name: string;
  x: number;
  y: number;
  level: number;
  health: number;
  maxHealth: number;
  isCapital: boolean;
  charter?: CityCharterId;
  tradeIncomeTotal?: number;
  roadLinkedToCapital?: boolean;
  lastFireTime?: number;
  foundedAtSec?: number;
}

export interface ChestRatingTier {
  rating: 1 | 2 | 3 | 4 | 5;
  title: string;
  guardianClass: UnitClass;
  buddyCount: number;
  buddyClass: UnitClass;
  scaleMult: number;
  hp: number;
  dmg: number;
  armor: number;
  chestRes: { wood: number; iron: number; coal: number; gold: number };
  bonusScroll?: boolean;
  bonusRelic?: boolean;
  badgeColor: string;
}

export interface CombatVisualEffect {
  id: number;
  kind: 'SLASH' | 'BLOCK' | 'EVOLVE' | 'TRAP_SNAP' | 'BLADE_SPIN';
  x: number;
  y: number;
  angle: number;
  color: string;
  life: number;
  maxLife: number;
  radius: number;
}

export type OrcSquadObjective =
  | 'SCOUT_HARASS'
  | 'CONTEST_RESOURCE'
  | 'FLANK_TOWER'
  | 'RAZING_OUTPOST'
  | 'SIEGE_KEEP'
  | 'GARRISON';

export interface CastleOpsState {
  windows: Record<CastleWindowSlot, number>; // 0 = Empty, 1 = Arrow Slit, 2 = Ballista Embrasure
  windowLastFire: Record<CastleWindowSlot, number>;
  wings: Record<CastleWingId, number>;
  gateLockdown: boolean;
  militiaWatch: boolean;
  citadelBeacon: boolean;
  fortificationScore: number;
}

export enum TacticalStance {
  AGGRESSIVE = 0,
  DEFENSIVE = 1,
  HOLD = 2,
}

export interface Coordinates {
  x: number;
  y: number;
}

export interface Tile {
  id: number;
  x: number;
  y: number;
  z: number;
  terrain: TerrainType;
  ownerId: number;
  resourceType: ResourceType;
  resourceAmount: number;
  maxResourceAmount: number;
  isSuperMineral?: boolean;
  superMineralMultiplier?: number;
  superMineralShape?: SacredGeometryShape;
  superMineralColor?: string;
  superMineralName?: string;
  structureType: StructureType;
  ruinedStructureType?: StructureType;
  structureHealth?: number;
  structureMaxHealth?: number;
  underConstruction?: boolean;
  constructionProgress?: number; // 0 to 1
  buildTimeMs?: number;
  structureLastFire?: number;
  hardenedUntil?: number;
  textureVal: number;
  isSupplied?: boolean;
  isFused?: boolean;
  explored: boolean;
  visible: boolean;
  battleScar?: number;
  isScorched?: boolean;
  settlementClusterId?: number;
  outerEdgeMask?: number;
  roadEdgeMask?: number;
  roadTier?: number;
  gateEdgeMask?: number;
  wallLinkMask?: number;
  perimeterDefenseLevel?: number;
  perimeterHealth?: number;
  perimeterMaxHealth?: number;
  towerInsertLevel?: number;
  towerInsertLastFire?: number;
  trapType?: TrapType;
  trapArmed?: boolean;
  trapCharges?: number;
  trapMaxCharges?: number;
  trapLastTrigger?: number;
  trapRearmMs?: number;
  propSeed?: number;
  flagProgress?: number;
  flagContestedBy?: number;
  guardianUnitId?: string;
  flagClaimed?: boolean;
  pickup?: MapPickup;
}

export type HeroStance = 'EXPLORE' | 'ESCORT' | 'GUARD';

export type MapPickupKind = 'CHEST' | 'SHRINE' | 'RELIC' | 'SCROLL';

export type ShrineKind = 'VALOR' | 'AEGIS' | 'SWIFTNESS' | 'PROSPERITY';

export type RelicId = 'HAUL_MAGNET' | 'VETERAN_CODEX' | 'SIEGE_SIGIL' | 'WATCHER_LENS';

export type ScrollId = 'RALLY_PULSE' | 'FROST_NOVA' | 'WORKER_SURGE';

export interface MapPickup {
  id: string;
  kind: MapPickupKind;
  tier: number;
  label: string;
  rating?: number;
  guardedByUnitId?: string;
  chestRes?: { wood: number; iron: number; coal: number; gold: number };
  shrineKind?: ShrineKind;
  relicId?: RelicId;
  scrollId?: ScrollId;
}

export interface HeroBuff {
  id: ShrineKind;
  label: string;
  color: string;
  expiresAt: number;
  remainingMs?: number;
}

export type HeroArchetypeId = 'VANGUARD' | 'PYROMANCER' | 'RANGER' | 'WARLORD';

export interface HeroProfile {
  id: string;
  unitId: string | null;
  archetype: HeroArchetypeId;
  name: string;
  title: string;
  powerName: string;
  tacticName: string;
  powerLevel: number;
  tacticLevel: number;
  powerCooldownUntil: number;
  legionGroupId: number;
  hired: boolean;
  color: string;
}

export interface FirePatch {
  id: number;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  dps: number;
  ownerId: number;
  intensity?: number;
}

export interface HeroState {
  title: string;
  stamina: number;
  maxStamina: number;
  stance: HeroStance;
  relics: RelicId[];
  pendingRelicId: RelicId | null;
  scrolls: ScrollId[];
  scrollCooldownUntil: number;
  buffs: HeroBuff[];
  scoutedWaveNumber: number;
  scoutedWaveSummary: string | null;
  pickupsCollected: number;
  shrinesClaimed: number;
  relicsEquipped: number;
  raidsScouted: number;
  chestsLooted: number;
}

export interface Unit {
  id: string;
  unitNumber: number;
  isNew: boolean;
  type: UnitType;
  unitClass: UnitClass;
  ownerId: number;
  x: number;
  y: number;
  targetX?: number;
  targetY?: number;
  targetUnitId?: string;
  assignedResourcePos?: Coordinates;
  preferredResourceType?: ResourceType;
  health: number;
  maxHealth: number;
  damage: number;
  armor: number;
  range: number;
  supplyCost: number;
  might: number;
  profession: Profession;
  action: UnitAction;
  carryAmount: number;
  carryType: ResourceType;
  maxCarry: number;
  harvestProgress: number;
  lastActionTime: number;
  lastPounceTime?: number;
  path: Coordinates[];
  nextTick: number;
  lastPos: Coordinates;
  stuckCounter: number;
  isSupplyDepleted: boolean;
  facing: number;
  moveDx?: number;
  moveDy?: number;
  animFrame: number;
  kills: number;
  veterancy?: number;
  laneBias?: number;
  squadId?: string;
  squadObjective?: OrcSquadObjective;
  deliveredTotal: number;
  inLegion: boolean;
  legionGroupId?: number;
  formationSlot?: Coordinates;
  marchTarget?: Coordinates;
  attackMove?: boolean;
  bloodlustUntil?: number;
  slowUntil?: number;
  lastBlockTime?: number;
  lastCritTime?: number;
  lineageId?: string;
  lineageName?: string;
  lineageTier?: number;
  lineageXp?: number;
  lineageTrait?: UnitLineageTrait;
  lineageGeneration?: number;
  lineageAncestry?: string;
  repairTargetPos?: Coordinates;
  homePos?: Coordinates;
  isAssaultUnit?: boolean;
  manualAssigned?: boolean;
  sightBonus?: number;
  speedMult?: number;
  leaderId?: string;
  followOffset?: Coordinates;
  isBoss?: boolean;
  bossPhase?: 'GUARD' | 'ENRAGED' | 'SWOOP' | 'RECOVER';
  bossPhaseTimer?: number;
  bossHomePos?: Coordinates;
  scaleMult?: number;
  isChestGuardian?: boolean;
  monsterRating?: number;
  guardChestPos?: Coordinates;
  monsterTitle?: string;
  heroId?: string;
  heroArchetype?: HeroArchetypeId;
  powerLevel?: number;
  tacticLevel?: number;
  heroPowerCooldownUntil?: number;
  burnUntil?: number;
  burnDps?: number;
  burnOwnerId?: number;
  chargeReady?: boolean;
  lastChargeAt?: number;
  lastHitFlashAt?: number;
}

export interface Projectile {
  id: number;
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  speed: number;
  damage: number;
  ownerId: number;
  type: 'ARROW' | 'ROCK' | 'MAGIC' | 'FIRE_ARROW' | 'METEOR';
  aoeRadius: number;
  ignite?: boolean;
}

export interface Particle {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  text?: string;
  type?: 'SMOKE' | 'DUST' | 'MUZZLE' | 'TEXT' | 'EXPLOSION' | 'SPARK' | 'FIRE';
  offsetY?: number;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface LogEntry {
  id: number;
  text: string;
  color: string;
  time: number;
}

export interface CastleUpgradeCost {
  level: number;
  name: string;
  wood: number;
  iron: number;
  coal: number;
  gold: number;
  bonusText: string;
}

export interface StructureDefinition {
  type: StructureType;
  name: string;
  wood: number;
  iron: number;
  coal: number;
  gold: number;
  supplyProvided: number;
  sightRange: number;
  maxHealth: number;
  buildTimeMs: number;
  requiredTier: number;
  attackRange?: number;
  attackDamage?: number;
  cooldownMs?: number;
  description: string;
}

export interface UnitDefinition {
  unitClass: UnitClass;
  name: string;
  shortName: string;
  wood: number;
  iron: number;
  coal: number;
  gold: number;
  supplyCost: number;
  health: number;
  damage: number;
  armor: number;
  range: number;
  speed: number;
  sightRange: number;
  requiredTier: number;
  trainedAt: StructureType;
  description: string;
}

export type FormationRole = 'VANGUARD' | 'RANGED' | 'SIEGE';

export interface FormationSlotTemplate {
  q: number;
  r: number;
}

export interface FormationTemplateDefinition {
  id: string;
  name: string;
  vanguardOffsets: FormationSlotTemplate[];
  rangedOffsets: FormationSlotTemplate[];
  siegeOffsets: FormationSlotTemplate[];
}

export type UpgradeId =
  | 'HARVEST_YIELD'
  | 'MILITARY_ARMORY'
  | 'KEEN_ARROWS'
  | 'LEGION_DRILL'
  | 'KEEP_FORTIFICATIONS'
  | 'WAR_FORGE_BLADES'
  | 'SOVEREIGN_PLATING';

export type UpgradeCategory = 'ARMY' | 'LEGION' | 'ECONOMY';

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  category: UpgradeCategory;
  wood: number;
  iron: number;
  coal: number;
  gold: number;
  maxLevel: number;
  requiredTier: number;
  requiredStructure: StructureType;
  description: string;
}

export interface WaveDefinition {
  wave: number;
  grunts: number;
  raiders: number;
  label: string;
}

export interface GameStats {
  phase: GamePhase;
  castleLevel: number;
  castlePos: Coordinates | null;
  enemyCastlePos: Coordinates;
  enemyBarracksPos: Coordinates;
  enemyGold: number;
  enemyWood: number;
  enemyIron: number;
  enemyCoal: number;
  enemySupplyUsed: number;
  enemySupplyMax: number;
  enemyTier: number;
  enemyPhase: 'ECONOMY' | 'MUSTERING' | 'ASSAULT';
  enemyPeonCount: number;
  enemyArmyCount: number;
  enemyUpgrades: {
    weapons: number;
    bloodlust: number;
    fortify: number;
  };
  gold: number;
  wood: number;
  iron: number;
  coal: number;
  mana: number;
  supplyUsed: number;
  supplyMax: number;
  territory: number;
  redTerritory: number;
  commandPoints: number;
  baseHealth: number;
  maxBaseHealth: number;
  enemyBaseHealth: number;
  maxEnemyBaseHealth: number;

  woodRate: number;
  ironRate: number;
  coalRate: number;
  goldRate: number;
  cpRate: number;

  totalResourcesDelivered: number;
  unitsTrained: number;
  elapsedSeconds: number;
  nextWaveInSeconds: number;
  waveCount: number;

  workerCount: number;
  idleWorkerCount: number;
  militaryCount: number;
  towerCount: number;
  depotCount: number;
  workshopCount: number;
  barracksCount: number;
  lumberMillCount: number;
  blacksmithCount: number;
  stablesCount: number;
  wallCount: number;
  perimeterTileCount: number;
  towerInsertCount: number;
  harvestSpeedBonus: number;
  upgrades: Record<UpgradeId, number>;

  legionFormed: boolean;
  legionAutoJoin: boolean;
  legionCount: number;
  legionFacingDir: number;
  activeLegionId: number;
  legionGroups: LegionGroupSummary[];
  legionFormations: Record<number, LegionFormationId>;
  cities: CityState[];
  activeCityId: string | null;
  legionAbilityCooldownMs: number;
  warCryCooldownMs: number;
  outpostsCleared: number;
  outpostsTotal: number;
  flagsCaptured: number;
  flagsTotal: number;
  fallenVeterans: number;
  overchargeUntil: number;
  unlimitedSupply: boolean;
  trapCount: number;
  superMineralCount: number;
  activeBattles: BattleLineageRecord[];

  pawnSpeedLevel: number;
  resourceMultipliers: {
    wood: number;
    iron: number;
    coal: number;
    gold: number;
  };

  frostLevel: number;
  shake: number;
  showEnemyFlare: number;
  suggestDepot: boolean;
  showFusionOverlay: boolean;
  tacticalStance: TacticalStance;
  resourcePriority: ResourcePriority;
  defendBaseActive: boolean;
  counterAttackActive: boolean;
  enemyBarracksRemaining: number;
  enemyBarracksTotal: number;
  lastAbilityUse: number;

  gameOver: boolean;
  victory: boolean;
  victoryReason: string;

  difficultyLevel: number;
  aiAggression: number;

  weather: WeatherType;
  weatherIntensity: number;
  weatherTimerSec: number;
  windAngle: number;
  castleOps: CastleOpsState;
  daemonCount: number;
  activeSquadCount: number;

  activeDoctrines: DoctrineId[];
  pendingDoctrineTier: number | null;
  nextWaveFlank: ThreatFlank;
  nextWaveArchetype: WaveArchetype;
  diagnostics: DiagnosticAlert[];
  nodePings: NodeHighlightPing[];
  telemetry: PacingTelemetry;
  showTelemetry: boolean;
  lowNodeAlerts: Record<number, number>;
  hero: HeroState;
  heroes: HeroProfile[];
  activeHeroId: string;
  firePatchesCount: number;
  cityTradeGoldPerMin: number;

  killTally: {
    soldier: number;
    knight: number;
    shield: number;
    catapult: number;
    orc: number;
  };

  logs: LogEntry[];
}
