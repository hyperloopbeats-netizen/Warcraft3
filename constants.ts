import {
  CastleUpgradeCost,
  CastleWingDefinition,
  CastleWingId,
  ChestRatingTier,
  CityCharterId,
  DoctrineDefinition,
  DoctrineId,
  FormationTemplateDefinition,
  HeroArchetypeId,
  HeroStance,
  LegionFormationId,
  RelicId,
  ResourcePriority,
  ResourceType,
  SacredGeometryShape,
  ScrollId,
  ShrineKind,
  StructureDefinition,
  StructureType,
  ThreatFlank,
  TrapDefinition,
  TrapType,
  UnitClass,
  UnitDefinition,
  UnitLineageTrait,
  UpgradeDefinition,
  UpgradeId,
  WaveArchetype,
  WaveDefinition,
} from './types';

export const GRID_SIZE = 60;
export const HEX_SIZE = 16;
export const TILE_WIDTH = Math.sqrt(3) * HEX_SIZE; // ~27.7
export const TILE_HEIGHT = 2 * HEX_SIZE; // 32
export const VERT_DIST = TILE_HEIGHT * 0.75; // 24

export const ELEVATION_SCALE = 6;

export const PLAYER_ID = 1;
export const AI_ID = 2;

export const COLORS: Record<number, string> = {
  0: '#0a1628', // VOID / DEEP WATER
  1: '#15803d', // GRASS
  2: '#1d4ed8', // SHALLOW WATER
  3: '#475569', // MOUNTAIN / ORE OUTCROP
  4: '#d97706', // GOLD VEIN
  5: '#cbd5e1', // BASE FOUNDATION
  6: '#166534', // FOREST
  7: '#6366f1', // ARTIFACT
  8: '#f59e0b', // FLAG
};

export const FPS = 60;
export const FRAME_TIME = 1000 / FPS;

export const CITY_NAMES = [
  'Highgarden',
  'Oakenshield',
  'Ironford',
  'Goldcrest',
  'Ravenswatch',
];

export const CASTLE_TIERS: CastleUpgradeCost[] = [
  {
    level: 1,
    name: 'Timber Village',
    wood: 0,
    iron: 0,
    coal: 0,
    gold: 0,
    bonusText: 'Provides 5 Supply · Trains Workers · Timber Palisades',
  },
  {
    level: 2,
    name: 'Frontier Town',
    wood: 60,
    iron: 30,
    coal: 0,
    gold: 0,
    bonusText: '+250 HP · Reinforced Palisades · Unlocks Barracks & Guild',
  },
  {
    level: 3,
    name: 'Walled Bastion',
    wood: 100,
    iron: 80,
    coal: 40,
    gold: 0,
    bonusText: '+300 HP · Expands Walls & Keep Turrets · Unlocks Knights & Catapult',
  },
  {
    level: 4,
    name: 'Stone Citadel',
    wood: 150,
    iron: 120,
    coal: 60,
    gold: 80,
    bonusText: 'Fortified Citadel · +400 HP · Watchpost Defense Layer',
  },
  {
    level: 5,
    name: 'Grand Castle',
    wood: 220,
    iron: 180,
    coal: 110,
    gold: 140,
    bonusText: 'Royal Fortress · +500 HP · Imperial Highways & +10% Aura',
  },
];

export const CASTLE_WING_DEFINITIONS: Record<CastleWingId, CastleWingDefinition> = {
  ROYAL_FOUNDRY: {
    id: 'ROYAL_FOUNDRY',
    name: 'Royal Foundry Wing',
    shortName: 'Foundry',
    wood: 45,
    iron: 40,
    coal: 25,
    gold: 25,
    maxLevel: 3,
    requiredTier: 2,
    description: '+2 Troop Attack & +4 Au/10s royal mint per rank.',
  },
  GRAND_GRANARY: {
    id: 'GRAND_GRANARY',
    name: 'Grand Granary Wing',
    shortName: 'Granary',
    wood: 50,
    iron: 20,
    coal: 0,
    gold: 20,
    maxLevel: 3,
    requiredTier: 1,
    description: '+15% Harvest speed & Keep passive HP regen per rank.',
  },
  WATCH_CITADEL: {
    id: 'WATCH_CITADEL',
    name: 'Watch Citadel Wing',
    shortName: 'Citadel',
    wood: 45,
    iron: 35,
    coal: 15,
    gold: 20,
    maxLevel: 3,
    requiredTier: 2,
    description: '+1 Keep sight & multi-target Keep volley (+1 bolt/rank).',
  },
  WAR_SANCTUM: {
    id: 'WAR_SANCTUM',
    name: 'War Sanctum Wing',
    shortName: 'Sanctum',
    wood: 40,
    iron: 30,
    coal: 20,
    gold: 40,
    maxLevel: 3,
    requiredTier: 2,
    description: '+35% Battle Lineage XP & faster combat evolution.',
  },
};

export const TRAP_DEFINITIONS: Record<Exclude<TrapType, 'NONE'>, TrapDefinition> = {
  SPIKE_TRAP: {
    type: 'SPIKE_TRAP',
    name: 'Iron Spike Pit',
    shortName: 'Spikes',
    wood: 20,
    iron: 15,
    coal: 0,
    gold: 0,
    damage: 40,
    aoeRadius: 0.9,
    charges: 3,
    rearmMs: 6000,
    slowMs: 2800,
    color: '#94a3b8',
    description: 'Pierces Orcs for 40 dmg & slows 45% (3 charges).',
  },
  BLADE_TRAP: {
    type: 'BLADE_TRAP',
    name: 'Clockwork Saw Trap',
    shortName: 'Saw Blades',
    wood: 25,
    iron: 30,
    coal: 10,
    gold: 0,
    damage: 34,
    aoeRadius: 1.45,
    charges: 4,
    rearmMs: 5200,
    color: '#38bdf8',
    description: 'Spinning brass gears slice nearby Orcs (AOE, 4 charges).',
  },
  FIRE_MINE: {
    type: 'FIRE_MINE',
    name: 'Alchemical Fire Mine',
    shortName: 'Fire Mine',
    wood: 15,
    iron: 20,
    coal: 25,
    gold: 10,
    damage: 72,
    aoeRadius: 1.75,
    charges: 2,
    rearmMs: 7500,
    slowMs: 1800,
    color: '#f97316',
    description: 'Explosive blast hits all raiders within 1.7 hexes (2 charges).',
  },
};

export interface SuperMineralPreset {
  x: number;
  y: number;
  terrain: number;
  resourceType: ResourceType;
  baseAmount: number;
  multiplier: number;
  shape: SacredGeometryShape;
  color: string;
  name: string;
}

export const SUPER_MINERAL_PRESETS: SuperMineralPreset[] = [
  {
    x: 11,
    y: 23,
    terrain: 4,
    resourceType: ResourceType.GOLD,
    baseAmount: 450,
    multiplier: 150,
    shape: 'VESICA_PISCIS',
    color: '#34d399',
    name: 'Emerald Vesica Vein',
  },
  {
    x: 17,
    y: 35,
    terrain: 3,
    resourceType: ResourceType.IRON,
    baseAmount: 350,
    multiplier: 450,
    shape: 'MERKABA',
    color: '#22d3ee',
    name: 'Astral Merkaba Iron',
  },
  {
    x: 24,
    y: 22,
    terrain: 3,
    resourceType: ResourceType.COAL,
    baseAmount: 350,
    multiplier: 1200,
    shape: 'SRI_YANTRA',
    color: '#f43f5e',
    name: 'Ruby Sri Yantra Ember',
  },
  {
    x: 24,
    y: 38,
    terrain: 4,
    resourceType: ResourceType.GOLD,
    baseAmount: 400,
    multiplier: 3500,
    shape: 'METATRON_CUBE',
    color: '#c084fc',
    name: "Amethyst Metatron's Vein",
  },
  {
    x: 34,
    y: 24,
    terrain: 3,
    resourceType: ResourceType.IRON,
    baseAmount: 350,
    multiplier: 7500,
    shape: 'FLOWER_OF_LIFE',
    color: '#818cf8',
    name: 'Indigo Star Iron Lattice',
  },
  {
    x: 34,
    y: 36,
    terrain: 4,
    resourceType: ResourceType.GOLD,
    baseAmount: 350,
    multiplier: 10000,
    shape: 'FLOWER_OF_LIFE',
    color: '#fbbf24',
    name: 'Solar Flower of Life Core',
  },
];

export const LINEAGE_TRAIT_INFO: Record<
  UnitLineageTrait,
  { label: string; short: string; color: string; bonusText: string }
> = {
  BLADE_MASTER: {
    label: 'Blade Master',
    short: 'Cleave',
    color: '#fbbf24',
    bonusText: 'Cleave splash + crit mastery',
  },
  IRON_WALL: {
    label: 'Iron Wall',
    short: 'Bulwark',
    color: '#38bdf8',
    bonusText: '+Armor & shield block glints',
  },
  DEADEYE: {
    label: 'Deadeye',
    short: 'Pierce',
    color: '#c084fc',
    bonusText: '+Range & piercing precision bolts',
  },
  SIEGE_BREAKER: {
    label: 'Siege Breaker',
    short: 'Shatter',
    color: '#f97316',
    bonusText: '+30% structure/wall shatter',
  },
};

export const ENTITY_DEFINITIONS: {
  structures: Record<number, StructureDefinition>;
  units: Record<number, UnitDefinition>;
} = {
  structures: {
    [StructureType.CASTLE]: {
      type: StructureType.CASTLE,
      name: 'Found City',
      wood: 85,
      iron: 40,
      coal: 0,
      gold: 25,
      supplyProvided: 5,
      sightRange: 6,
      maxHealth: 280,
      buildTimeMs: 3600,
      requiredTier: 1,
      attackRange: 3.3,
      attackDamage: 24,
      cooldownMs: 1100,
      description: 'Found a 2nd City (+1 Worker, +5 Supply, Road Trade Caravans). Min 6 hexes from other cities.',
    },
    [StructureType.STORAGE_DEPOT]: {
      type: StructureType.STORAGE_DEPOT,
      name: 'Depot',
      wood: 35,
      iron: 0,
      coal: 0,
      gold: 0,
      supplyProvided: 5,
      sightRange: 4,
      maxHealth: 180,
      buildTimeMs: 2200,
      requiredTier: 1,
      description: '+5 Supply & closer drop-off.',
    },
    [StructureType.TOWER]: {
      type: StructureType.TOWER,
      name: 'Watchtower',
      wood: 40,
      iron: 25,
      coal: 0,
      gold: 0,
      supplyProvided: 0,
      sightRange: 5,
      maxHealth: 220,
      buildTimeMs: 2800,
      requiredTier: 1,
      attackRange: 2.8,
      attackDamage: 18,
      cooldownMs: 1000,
      description: 'Fires arrows at raiders nearby.',
    },
    [StructureType.BARRACKS]: {
      type: StructureType.BARRACKS,
      name: 'Barracks',
      wood: 60,
      iron: 40,
      coal: 0,
      gold: 0,
      supplyProvided: 0,
      sightRange: 4,
      maxHealth: 260,
      buildTimeMs: 3200,
      requiredTier: 2,
      description: 'Trains Footmen and Archers.',
    },
    [StructureType.WORKSHOP]: {
      type: StructureType.WORKSHOP,
      name: 'Mining Guild',
      wood: 50,
      iron: 30,
      coal: 0,
      gold: 0,
      supplyProvided: 0,
      sightRange: 4,
      maxHealth: 220,
      buildTimeMs: 3000,
      requiredTier: 2,
      description: 'Researches yield & armory upgrades.',
    },
    [StructureType.ENEMY_KEEP]: {
      type: StructureType.ENEMY_KEEP,
      name: 'Orc Keep',
      wood: 0,
      iron: 0,
      coal: 0,
      gold: 0,
      supplyProvided: 10,
      sightRange: 5,
      maxHealth: 450,
      buildTimeMs: 0,
      requiredTier: 1,
      description: 'Enemy stronghold. Destroy to win.',
    },
    [StructureType.ENEMY_BARRACKS]: {
      type: StructureType.ENEMY_BARRACKS,
      name: 'Orc Barracks',
      wood: 50,
      iron: 25,
      coal: 0,
      gold: 0,
      supplyProvided: 0,
      sightRange: 4,
      maxHealth: 240,
      buildTimeMs: 0,
      requiredTier: 1,
      description: 'Musters Orc raiding parties.',
    },
    [StructureType.ENEMY_OUTPOST]: {
      type: StructureType.ENEMY_OUTPOST,
      name: 'Orc Outpost',
      wood: 0,
      iron: 0,
      coal: 0,
      gold: 0,
      supplyProvided: 0,
      sightRange: 4,
      maxHealth: 190,
      buildTimeMs: 0,
      requiredTier: 1,
      description: 'Forward Orc camp. Raze for +50W +30Fe +40Au.',
    },
    [StructureType.LUMBER_MILL]: {
      type: StructureType.LUMBER_MILL,
      name: 'Lumber Mill',
      wood: 45,
      iron: 15,
      coal: 0,
      gold: 0,
      supplyProvided: 0,
      sightRange: 4,
      maxHealth: 210,
      buildTimeMs: 2600,
      requiredTier: 1,
      description: '+25% Wood yield, drop-off & enables Keen Arrows.',
    },
    [StructureType.BLACKSMITH]: {
      type: StructureType.BLACKSMITH,
      name: 'Blacksmith',
      wood: 55,
      iron: 35,
      coal: 0,
      gold: 0,
      supplyProvided: 0,
      sightRange: 4,
      maxHealth: 240,
      buildTimeMs: 3000,
      requiredTier: 2,
      description: 'Forges +1 Armor aura, Catapults & Iron Weapons.',
    },
    [StructureType.STABLES]: {
      type: StructureType.STABLES,
      name: 'Stables',
      wood: 60,
      iron: 30,
      coal: 0,
      gold: 20,
      supplyProvided: 2,
      sightRange: 4,
      maxHealth: 230,
      buildTimeMs: 3000,
      requiredTier: 2,
      description: 'Unlocks Knights, +2 Supply & +20% Cavalry speed.',
    },
    [StructureType.STONE_WALL]: {
      type: StructureType.STONE_WALL,
      name: 'Stone Wall',
      wood: 20,
      iron: 15,
      coal: 0,
      gold: 0,
      supplyProvided: 0,
      sightRange: 3,
      maxHealth: 340,
      buildTimeMs: 1400,
      requiredTier: 1,
      description: 'Fortified hex barrier blocking Orc advances.',
    },
    [StructureType.ENEMY_FARM]: {
      type: StructureType.ENEMY_FARM,
      name: 'Orc Burrow',
      wood: 35,
      iron: 0,
      coal: 0,
      gold: 0,
      supplyProvided: 5,
      sightRange: 3,
      maxHealth: 150,
      buildTimeMs: 2200,
      requiredTier: 1,
      description: 'Feeds +5 Orc supply.',
    },
    [StructureType.ENEMY_TOWER]: {
      type: StructureType.ENEMY_TOWER,
      name: 'Orc Watchtower',
      wood: 40,
      iron: 20,
      coal: 0,
      gold: 0,
      supplyProvided: 0,
      sightRange: 5,
      maxHealth: 210,
      buildTimeMs: 2600,
      requiredTier: 1,
      attackRange: 2.8,
      attackDamage: 16,
      cooldownMs: 1150,
      description: 'Fires dark bolts at intruders.',
    },
    [StructureType.ENEMY_FORGE]: {
      type: StructureType.ENEMY_FORGE,
      name: 'Orc War Forge',
      wood: 50,
      iron: 25,
      coal: 0,
      gold: 0,
      supplyProvided: 0,
      sightRange: 4,
      maxHealth: 230,
      buildTimeMs: 2800,
      requiredTier: 2,
      description: 'Smelts Orc weapons & enables Shamans.',
    },
  },
  units: {
    [UnitClass.WORKER]: {
      unitClass: UnitClass.WORKER,
      name: 'Worker',
      shortName: 'Wk',
      wood: 25,
      iron: 0,
      coal: 0,
      gold: 0,
      supplyCost: 1,
      health: 75,
      damage: 7,
      armor: 0,
      range: 1.3,
      speed: 3.5,
      sightRange: 4,
      requiredTier: 1,
      trainedAt: StructureType.CASTLE,
      description: 'Harvests resources & defends Keep.',
    },
    [UnitClass.FOOTMAN]: {
      unitClass: UnitClass.FOOTMAN,
      name: 'Footman',
      shortName: 'Foot',
      wood: 30,
      iron: 20,
      coal: 0,
      gold: 0,
      supplyCost: 1,
      health: 150,
      damage: 18,
      armor: 1,
      range: 1.4,
      speed: 3.4,
      sightRange: 4,
      requiredTier: 2,
      trainedAt: StructureType.BARRACKS,
      description: 'Armored melee infantry.',
    },
    [UnitClass.ARCHER]: {
      unitClass: UnitClass.ARCHER,
      name: 'Archer',
      shortName: 'Arch',
      wood: 35,
      iron: 0,
      coal: 0,
      gold: 20,
      supplyCost: 1,
      health: 95,
      damage: 15,
      armor: 0,
      range: 2.7,
      speed: 3.6,
      sightRange: 5,
      requiredTier: 2,
      trainedAt: StructureType.BARRACKS,
      description: 'Ranged 2-hex bowman.',
    },
    [UnitClass.KNIGHT]: {
      unitClass: UnitClass.KNIGHT,
      name: 'Knight',
      shortName: 'Knt',
      wood: 45,
      iron: 35,
      coal: 0,
      gold: 25,
      supplyCost: 2,
      health: 220,
      damage: 28,
      armor: 2,
      range: 1.5,
      speed: 5.2,
      sightRange: 5,
      requiredTier: 2,
      trainedAt: StructureType.BARRACKS,
      description: 'Heavy shock cavalry (requires Stables).',
    },
    [UnitClass.SHIELD]: {
      unitClass: UnitClass.SHIELD,
      name: 'Royal Guard',
      shortName: 'Grd',
      wood: 40,
      iron: 50,
      coal: 15,
      gold: 0,
      supplyCost: 2,
      health: 280,
      damage: 20,
      armor: 3,
      range: 1.4,
      speed: 2.6,
      sightRange: 4,
      requiredTier: 3,
      trainedAt: StructureType.BARRACKS,
      description: 'High-armor frontliner.',
    },
    [UnitClass.CATAPULT]: {
      unitClass: UnitClass.CATAPULT,
      name: 'Catapult',
      shortName: 'Cat',
      wood: 70,
      iron: 40,
      coal: 30,
      gold: 20,
      supplyCost: 2,
      health: 160,
      damage: 55,
      armor: 0,
      range: 5.5,
      speed: 1.8,
      sightRange: 5,
      requiredTier: 2,
      trainedAt: StructureType.BARRACKS,
      description: 'Long-range siege (requires Blacksmith).',
    },
    [UnitClass.ORC_GRUNT]: {
      unitClass: UnitClass.ORC_GRUNT,
      name: 'Orc Grunt',
      shortName: 'Grunt',
      wood: 30,
      iron: 15,
      coal: 0,
      gold: 0,
      supplyCost: 1,
      health: 105,
      damage: 13,
      armor: 1,
      range: 1.4,
      speed: 2.9,
      sightRange: 4,
      requiredTier: 1,
      trainedAt: StructureType.ENEMY_BARRACKS,
      description: 'Orc melee warrior.',
    },
    [UnitClass.ORC_RAIDER]: {
      unitClass: UnitClass.ORC_RAIDER,
      name: 'Orc Raider',
      shortName: 'Raider',
      wood: 40,
      iron: 25,
      coal: 0,
      gold: 15,
      supplyCost: 1,
      health: 145,
      damage: 19,
      armor: 2,
      range: 1.5,
      speed: 3.5,
      sightRange: 5,
      requiredTier: 2,
      trainedAt: StructureType.ENEMY_BARRACKS,
      description: 'Heavy Orc shock raider.',
    },
    [UnitClass.ORC_PEON]: {
      unitClass: UnitClass.ORC_PEON,
      name: 'Orc Peon',
      shortName: 'Peon',
      wood: 25,
      iron: 0,
      coal: 0,
      gold: 0,
      supplyCost: 1,
      health: 70,
      damage: 6,
      armor: 0,
      range: 1.3,
      speed: 3.2,
      sightRange: 4,
      requiredTier: 1,
      trainedAt: StructureType.ENEMY_KEEP,
      description: 'Orc worker harvesting & building.',
    },
    [UnitClass.ORC_SHAMAN]: {
      unitClass: UnitClass.ORC_SHAMAN,
      name: 'Orc Shaman',
      shortName: 'Shaman',
      wood: 30,
      iron: 0,
      coal: 10,
      gold: 25,
      supplyCost: 1,
      health: 95,
      damage: 14,
      armor: 0,
      range: 2.8,
      speed: 3.0,
      sightRange: 5,
      requiredTier: 2,
      trainedAt: StructureType.ENEMY_BARRACKS,
      description: 'Casts Bloodlust & hurls firebolts.',
    },
    [UnitClass.ORC_BERSERKER]: {
      unitClass: UnitClass.ORC_BERSERKER,
      name: 'Orc Berserker',
      shortName: 'Berserk',
      wood: 35,
      iron: 20,
      coal: 0,
      gold: 10,
      supplyCost: 1,
      health: 130,
      damage: 21,
      armor: 1,
      range: 1.4,
      speed: 3.7,
      sightRange: 4,
      requiredTier: 1,
      trainedAt: StructureType.ENEMY_BARRACKS,
      description: 'Fierce crimson-mohawk Orc axe berserker.',
    },
    [UnitClass.ORC_LEADER]: {
      unitClass: UnitClass.ORC_LEADER,
      name: 'Orc Warlord',
      shortName: 'Warlord',
      wood: 0,
      iron: 0,
      coal: 0,
      gold: 0,
      supplyCost: 0,
      health: 620,
      damage: 30,
      armor: 3,
      range: 1.6,
      speed: 3.9,
      sightRange: 6,
      requiredTier: 1,
      trainedAt: StructureType.ENEMY_KEEP,
      description: 'Supreme Orc Warchief leading warbands.',
    },
    [UnitClass.GRYPHON_RIDER]: {
      unitClass: UnitClass.GRYPHON_RIDER,
      name: 'Gryphon Rider',
      shortName: 'Gryph',
      wood: 65,
      iron: 45,
      coal: 25,
      gold: 45,
      supplyCost: 2,
      health: 260,
      damage: 34,
      armor: 2,
      range: 3.4,
      speed: 5.4,
      sightRange: 7,
      requiredTier: 3,
      trainedAt: StructureType.BARRACKS,
      description: 'Elite aerial storm-hammer rider (Tier 3).',
    },
    [UnitClass.DRAGON_BOSS]: {
      unitClass: UnitClass.DRAGON_BOSS,
      name: 'Wyrm Guardian',
      shortName: 'Dragon',
      wood: 0,
      iron: 0,
      coal: 0,
      gold: 0,
      supplyCost: 0,
      health: 950,
      damage: 30,
      armor: 3,
      range: 2.6,
      speed: 3.1,
      sightRange: 7,
      requiredTier: 1,
      trainedAt: StructureType.NONE,
      description: 'Ancient dragon guarding an Outpost Banner.',
    },
  },
};

export const LATE_TIER_SINKS = {
  TRANSMUTE_WOOD: { wood: 150, iron: 0, coal: 0, goldGain: 45, label: 'Timber Market', desc: '150W → +45Au' },
  TRANSMUTE_ORE: { wood: 0, iron: 80, coal: 50, goldGain: 65, label: 'Smelt Bullion', desc: '80Fe 50C → +65Au' },
  BASTION_OVERCHARGE: {
    wood: 120,
    iron: 60,
    coal: 40,
    gold: 0,
    durationMs: 18000,
    label: 'Bastion Overcharge',
    desc: '+50% Turret Rate & +140 Keep HP (18s)',
  },
};

export const PERIMETER_TIERS: {
  level: number;
  name: string;
  maxHealth: number;
  wood: number;
  iron: number;
}[] = [
  { level: 1, name: 'Timber Fence', maxHealth: 120, wood: 0, iron: 0 },
  { level: 2, name: 'Reinforced Palisade', maxHealth: 240, wood: 20, iron: 10 },
  { level: 3, name: 'Stone Curtain Wall', maxHealth: 420, wood: 30, iron: 25 },
];

export const TOWER_INSERT_TIERS: {
  level: number;
  name: string;
  bonusHp: number;
  range: number;
  damage: number;
  wood: number;
  iron: number;
}[] = [
  { level: 1, name: 'Watchpost Insert', bonusHp: 100, range: 2.6, damage: 18, wood: 25, iron: 15 },
  { level: 2, name: 'Ballista Insert', bonusHp: 140, range: 3.2, damage: 28, wood: 35, iron: 25 },
];

export const CASTLE_WINDOW_TIERS: {
  level: number;
  name: string;
  shortName: string;
  range: number;
  damage: number;
  cooldownMs: number;
  wood: number;
  iron: number;
  gold: number;
}[] = [
  {
    level: 1,
    name: 'Arrow Slit Turret',
    shortName: 'Arrow Slit',
    range: 3.3,
    damage: 16,
    cooldownMs: 950,
    wood: 25,
    iron: 15,
    gold: 0,
  },
  {
    level: 2,
    name: 'Ballista Embrasure',
    shortName: 'Ballista',
    range: 4.3,
    damage: 28,
    cooldownMs: 850,
    wood: 35,
    iron: 30,
    gold: 15,
  },
];

export const WEATHER_INFO: Record<
  'CLEAR' | 'MIST' | 'RAIN' | 'STORM',
  { label: string; summary: string; color: string; sightMod: number; rangeMult: number; mudMult: number }
> = {
  CLEAR: {
    label: 'Clear',
    summary: 'Full sight & normal ballistics',
    color: '#fbbf24',
    sightMod: 0,
    rangeMult: 1,
    mudMult: 1,
  },
  MIST: {
    label: 'Mist',
    summary: '-1 Sight · -10% Range (Beacon negates)',
    color: '#cbd5e1',
    sightMod: -1,
    rangeMult: 0.9,
    mudMult: 0.96,
  },
  RAIN: {
    label: 'Rain',
    summary: '-12% Off-road mud · Roads unaffected',
    color: '#38bdf8',
    sightMod: 0,
    rangeMult: 0.95,
    mudMult: 0.88,
  },
  STORM: {
    label: 'Storm',
    summary: '-1 Sight · -15% Range · -15% Mud',
    color: '#818cf8',
    sightMod: -1,
    rangeMult: 0.85,
    mudMult: 0.85,
  },
};

export const FORMATION_TEMPLATES: Record<LegionFormationId, FormationTemplateDefinition> = {
  WEDGE: {
    id: 'WEDGE',
    name: 'Vanguard Wedge',
    vanguardOffsets: [
      { q: 1, r: 0 },
      { q: 1, r: -1 },
      { q: 0, r: 1 },
      { q: 2, r: 0 },
      { q: 2, r: -1 },
      { q: 1, r: 1 },
      { q: 2, r: -2 },
      { q: 0, r: 2 },
    ],
    rangedOffsets: [
      { q: -1, r: 0 },
      { q: 0, r: -1 },
      { q: -1, r: 1 },
      { q: -1, r: -1 },
      { q: -2, r: 1 },
      { q: -2, r: 0 },
      { q: -2, r: 2 },
      { q: 0, r: -2 },
    ],
    siegeOffsets: [
      { q: -2, r: 0 },
      { q: -2, r: 1 },
      { q: -1, r: -1 },
      { q: -3, r: 1 },
    ],
  },
  PHALANX: {
    id: 'PHALANX',
    name: 'Iron Phalanx',
    vanguardOffsets: [
      { q: 1, r: -1 },
      { q: 1, r: 0 },
      { q: 0, r: 1 },
      { q: 1, r: -2 },
      { q: -1, r: 2 },
      { q: 2, r: -1 },
      { q: 0, r: 2 },
      { q: 2, r: -2 },
    ],
    rangedOffsets: [
      { q: -1, r: 0 },
      { q: -1, r: 1 },
      { q: 0, r: -1 },
      { q: -2, r: 1 },
      { q: -1, r: -1 },
      { q: -2, r: 2 },
      { q: -2, r: 0 },
      { q: 1, r: -3 },
    ],
    siegeOffsets: [
      { q: -2, r: 0 },
      { q: -2, r: 1 },
      { q: -3, r: 1 },
      { q: -2, r: -1 },
    ],
  },
  SKIRMISH: {
    id: 'SKIRMISH',
    name: 'Loose Skirmish',
    vanguardOffsets: [
      { q: 2, r: -1 },
      { q: 1, r: 1 },
      { q: 2, r: -2 },
      { q: 0, r: 2 },
      { q: 2, r: 0 },
      { q: 1, r: -2 },
      { q: -1, r: 2 },
      { q: 3, r: -1 },
    ],
    rangedOffsets: [
      { q: 0, r: -2 },
      { q: -2, r: 2 },
      { q: -1, r: -1 },
      { q: -2, r: 0 },
      { q: 1, r: -3 },
      { q: -3, r: 2 },
      { q: -2, r: -1 },
      { q: -1, r: 3 },
    ],
    siegeOffsets: [
      { q: -3, r: 1 },
      { q: -2, r: -1 },
      { q: -3, r: 2 },
      { q: -3, r: 0 },
    ],
  },
  RING: {
    id: 'RING',
    name: 'Citadel Ring',
    vanguardOffsets: [
      { q: 1, r: 0 },
      { q: 0, r: 1 },
      { q: -1, r: 1 },
      { q: -1, r: 0 },
      { q: 0, r: -1 },
      { q: 1, r: -1 },
      { q: 2, r: -1 },
      { q: -1, r: 2 },
    ],
    rangedOffsets: [
      { q: 1, r: -2 },
      { q: -2, r: 1 },
      { q: 0, r: -2 },
      { q: 0, r: 2 },
      { q: 2, r: 0 },
      { q: -2, r: 0 },
      { q: 2, r: -2 },
      { q: -2, r: 2 },
    ],
    siegeOffsets: [
      { q: -2, r: 1 },
      { q: 1, r: -2 },
      { q: -2, r: 0 },
      { q: 0, r: -2 },
    ],
  },
};

export const LEGION_FORMATION_META: Record<
  LegionFormationId,
  {
    id: LegionFormationId;
    label: string;
    short: string;
    bonusText: string;
    color: string;
    atkMult: number;
    armorBonus: number;
    speedMult: number;
    defMult: number;
  }
> = {
  WEDGE: {
    id: 'WEDGE',
    label: 'Wedge',
    short: 'WDG',
    bonusText: '+14% Attack Spearhead',
    color: '#fbbf24',
    atkMult: 1.14,
    armorBonus: 0,
    speedMult: 1.04,
    defMult: 1.0,
  },
  PHALANX: {
    id: 'PHALANX',
    label: 'Phalanx',
    short: 'PHX',
    bonusText: '+2 Armor Wall · -10% Speed',
    color: '#38bdf8',
    atkMult: 1.0,
    armorBonus: 2,
    speedMult: 0.9,
    defMult: 0.85,
  },
  SKIRMISH: {
    id: 'SKIRMISH',
    label: 'Skirmish',
    short: 'SKM',
    bonusText: '+18% Move Speed & Flank',
    color: '#2dd4bf',
    atkMult: 1.06,
    armorBonus: 0,
    speedMult: 1.18,
    defMult: 1.0,
  },
  RING: {
    id: 'RING',
    label: 'Ring',
    short: 'RNG',
    bonusText: '+1 Armor & -20% Incoming Dmg',
    color: '#c084fc',
    atkMult: 1.02,
    armorBonus: 1,
    speedMult: 0.96,
    defMult: 0.8,
  },
};

export const CHEST_RATING_TIERS: Record<number, ChestRatingTier> = {
  1: {
    rating: 1,
    title: 'Timberjaw Alpha',
    guardianClass: UnitClass.ORC_BERSERKER,
    buddyCount: 1,
    buddyClass: UnitClass.ORC_GRUNT,
    scaleMult: 1.45,
    hp: 210,
    dmg: 22,
    armor: 2,
    chestRes: { wood: 55, iron: 35, coal: 0, gold: 40 },
    badgeColor: '#94a3b8',
  },
  2: {
    rating: 2,
    title: 'Ironhide Ravager',
    guardianClass: UnitClass.ORC_RAIDER,
    buddyCount: 2,
    buddyClass: UnitClass.ORC_GRUNT,
    scaleMult: 1.65,
    hp: 320,
    dmg: 28,
    armor: 3,
    chestRes: { wood: 80, iron: 55, coal: 25, gold: 65 },
    badgeColor: '#4ade80',
  },
  3: {
    rating: 3,
    title: 'Blighthorn Crusher',
    guardianClass: UnitClass.ORC_LEADER,
    buddyCount: 2,
    buddyClass: UnitClass.ORC_BERSERKER,
    scaleMult: 1.85,
    hp: 460,
    dmg: 34,
    armor: 3,
    chestRes: { wood: 110, iron: 75, coal: 45, gold: 95 },
    bonusScroll: true,
    badgeColor: '#38bdf8',
  },
  4: {
    rating: 4,
    title: 'Cindermaw Wyrm',
    guardianClass: UnitClass.DRAGON_BOSS,
    buddyCount: 3,
    buddyClass: UnitClass.ORC_RAIDER,
    scaleMult: 2.05,
    hp: 680,
    dmg: 40,
    armor: 4,
    chestRes: { wood: 150, iron: 105, coal: 70, gold: 145 },
    bonusRelic: true,
    badgeColor: '#c084fc',
  },
  5: {
    rating: 5,
    title: 'Abyssal Dreadwyrm',
    guardianClass: UnitClass.DRAGON_BOSS,
    buddyCount: 4,
    buddyClass: UnitClass.ORC_RAIDER,
    scaleMult: 2.35,
    hp: 980,
    dmg: 48,
    armor: 5,
    chestRes: { wood: 220, iron: 150, coal: 110, gold: 220 },
    bonusScroll: true,
    bonusRelic: true,
    badgeColor: '#fbbf24',
  },
};

export const UPGRADE_REGISTRY: Record<UpgradeId, UpgradeDefinition> = {
  MILITARY_ARMORY: {
    id: 'MILITARY_ARMORY',
    name: 'Iron Weapons & Armor',
    category: 'ARMY',
    wood: 0,
    iron: 30,
    coal: 20,
    gold: 0,
    maxLevel: 3,
    requiredTier: 2,
    requiredStructure: StructureType.CASTLE,
    description: '+2 Attack & +1 Armor for melee/war units.',
  },
  KEEN_ARROWS: {
    id: 'KEEN_ARROWS',
    name: 'Longbow & Quiver',
    category: 'ARMY',
    wood: 35,
    iron: 0,
    coal: 0,
    gold: 20,
    maxLevel: 3,
    requiredTier: 2,
    requiredStructure: StructureType.CASTLE,
    description: '+3 Ranged Attack & +1 Sight for ranged units.',
  },
  LEGION_DRILL: {
    id: 'LEGION_DRILL',
    name: 'Legion Standard & Vanguard',
    category: 'LEGION',
    wood: 0,
    iron: 25,
    coal: 0,
    gold: 30,
    maxLevel: 2,
    requiredTier: 2,
    requiredStructure: StructureType.CASTLE,
    description: 'Near Hero: +1 Armor, +15% Attack/Move & Volley.',
  },
  HARVEST_YIELD: {
    id: 'HARVEST_YIELD',
    name: 'Deep Mining & Lumber Saw',
    category: 'ECONOMY',
    wood: 0,
    iron: 0,
    coal: 20,
    gold: 20,
    maxLevel: 3,
    requiredTier: 1,
    requiredStructure: StructureType.CASTLE,
    description: '+25% resource yield per harvest & +5 cargo.',
  },
  KEEP_FORTIFICATIONS: {
    id: 'KEEP_FORTIFICATIONS',
    name: 'Keep Fortifications',
    category: 'ECONOMY',
    wood: 35,
    iron: 25,
    coal: 0,
    gold: 0,
    maxLevel: 3,
    requiredTier: 1,
    requiredStructure: StructureType.CASTLE,
    description: '+120 Keep HP, +60 Tower HP & +5 Tower Dmg.',
  },
  WAR_FORGE_BLADES: {
    id: 'WAR_FORGE_BLADES',
    name: 'War Forge Armory Boost',
    category: 'ARMY',
    wood: 0,
    iron: 0,
    coal: 35,
    gold: 45,
    maxLevel: 3,
    requiredTier: 2,
    requiredStructure: StructureType.BLACKSMITH,
    description: '+3 Troop Attack & +15% Tower/Insert fire rate.',
  },
  SOVEREIGN_PLATING: {
    id: 'SOVEREIGN_PLATING',
    name: 'Royal Bastion Plating',
    category: 'LEGION',
    wood: 0,
    iron: 0,
    coal: 30,
    gold: 40,
    maxLevel: 3,
    requiredTier: 2,
    requiredStructure: StructureType.CASTLE,
    description: '+1 Troop Armor, +20 Max HP & +12% Wall/Keep defense.',
  },
};

export const WAVE_CONFIG: {
  intervalMs: number;
  victoryWaveMilestone: number;
  waves: WaveDefinition[];
} = {
  intervalMs: 60000,
  victoryWaveMilestone: 5,
  waves: [
    { wave: 1, grunts: 2, raiders: 0, label: 'Scouting Party' },
    { wave: 2, grunts: 3, raiders: 0, label: 'Warband' },
    { wave: 3, grunts: 3, raiders: 1, label: 'Ironjaw Raiders' },
    { wave: 4, grunts: 4, raiders: 2, label: 'Siege Host' },
    { wave: 5, grunts: 5, raiders: 3, label: 'Warchief Assault' },
  ],
};

export const THREAT_FLANK_INFO: Record<ThreatFlank, { label: string; short: string; riverY: number; arrowLabel: string }> = {
  NORTH: { label: 'North Ford', short: 'N', riverY: 19, arrowLabel: 'NE' },
  BRIDGE: { label: 'Center Bridge', short: 'Bridge', riverY: 30, arrowLabel: 'E' },
  SOUTH: { label: 'South Ford', short: 'S', riverY: 41, arrowLabel: 'SE' },
};

export const WAVE_ARCHETYPE_INFO: Record<WaveArchetype, { label: string; short: string; color: string }> = {
  BALANCED: { label: 'Warband', short: 'Warband', color: '#f87171' },
  FLANKERS: { label: 'Fast Flankers', short: 'Flank', color: '#fb923c' },
  SIEGE_BREAKERS: { label: 'Siege Breakers', short: 'Siege', color: '#facc15' },
  RANGED_HARASS: { label: 'Death Coven', short: 'Magic', color: '#c084fc' },
};

export const RESOURCE_PRIORITY_META: Record<
  ResourcePriority,
  { label: string; short: string; desc: string }
> = {
  BALANCED: { label: 'Balanced', short: 'Bal', desc: 'Even split across Wood, Iron, Coal, Gold' },
  WOOD: { label: 'Timber Focus', short: 'Wood', desc: 'Bias workers to Forest timber' },
  IRON: { label: 'Iron Focus', short: 'Iron', desc: 'Bias workers to Iron outcrops' },
  GOLD: { label: 'Gold Focus', short: 'Gold', desc: 'Bias workers to Gold veins' },
  TECH_RUSH: { label: 'Tech Rush', short: 'Tech', desc: 'Auto-prioritize Iron/Coal needed for Keep upgrades' },
  MAX_ARMY: { label: 'Max Army', short: 'Army', desc: 'Fuel continuous Barracks/Stables unit training' },
  FORTIFY: { label: 'Fortify Before Raid', short: 'Fort', desc: 'Shift to Wood/Iron when Raid <20s or walls damaged' },
};

export const DOCTRINE_REGISTRY: Record<DoctrineId, DoctrineDefinition> = {
  T2_GUILD_LABOR: {
    id: 'T2_GUILD_LABOR',
    tier: 2,
    name: 'Guild Labor',
    bonusText: '+25% Harvest Yield & Speed',
    tradeoffText: '-10% Keep Max HP',
    harvestMult: 1.25,
    keepHpMult: 0.9,
  },
  T2_BASTION_MASONRY: {
    id: 'T2_BASTION_MASONRY',
    tier: 2,
    name: 'Bastion Masonry',
    bonusText: '+30% Wall & Keep HP',
    tradeoffText: '+15% Build Time',
    keepHpMult: 1.3,
    wallHpMult: 1.3,
    buildTimeMult: 1.15,
  },
  T2_WAR_MUSTERING: {
    id: 'T2_WAR_MUSTERING',
    tier: 2,
    name: 'War Mustering',
    bonusText: '-15% Troop Cost',
    tradeoffText: '-10% Harvest Yield',
    troopCostMult: 0.85,
    harvestMult: 0.9,
  },
  T3_DEEP_VEINS: {
    id: 'T3_DEEP_VEINS',
    tier: 3,
    name: 'Deep Vein Charter',
    bonusText: '+20% Harvest & +15% Build Speed',
    tradeoffText: '+10% Troop Cost',
    harvestMult: 1.2,
    buildTimeMult: 0.85,
    troopCostMult: 1.1,
  },
  T3_SHIELD_DOCTRINE: {
    id: 'T3_SHIELD_DOCTRINE',
    tier: 3,
    name: 'Shieldwall Doctrine',
    bonusText: '+2 Troop Armor & +20% Tower Dmg',
    tradeoffText: '-8% Move Speed',
    troopArmorBonus: 2,
    towerDmgMult: 1.2,
    moveSpeedMult: 0.92,
  },
  T3_VANGUARD_TEMPO: {
    id: 'T3_VANGUARD_TEMPO',
    tier: 3,
    name: 'Vanguard Tempo',
    bonusText: '+14% Move Speed & +3 Attack',
    tradeoffText: '-12% Wall HP',
    moveSpeedMult: 1.14,
    troopDmgBonus: 3,
    wallHpMult: 0.88,
  },
  T4_ROYAL_FOUNDRY_OPS: {
    id: 'T4_ROYAL_FOUNDRY_OPS',
    tier: 4,
    name: 'Royal Foundry Guild',
    bonusText: '+25% Harvest & +25% Tower Dmg',
    tradeoffText: '-10% Move Speed',
    harvestMult: 1.25,
    towerDmgMult: 1.25,
    moveSpeedMult: 0.9,
  },
  T4_IRON_CITADEL: {
    id: 'T4_IRON_CITADEL',
    tier: 4,
    name: 'Iron Citadel',
    bonusText: '+35% Keep & Wall HP, +2 Armor',
    tradeoffText: '-10% Harvest Yield',
    keepHpMult: 1.35,
    wallHpMult: 1.35,
    troopArmorBonus: 2,
    harvestMult: 0.9,
  },
  T4_CRUSADER_HOST: {
    id: 'T4_CRUSADER_HOST',
    tier: 4,
    name: 'Crusader Host',
    bonusText: '+6 Troop Attack & -12% Troop Cost',
    tradeoffText: '-15% Keep HP',
    troopDmgBonus: 6,
    troopCostMult: 0.88,
    keepHpMult: 0.85,
  },
  T5_SOVEREIGN_BOUNTY: {
    id: 'T5_SOVEREIGN_BOUNTY',
    tier: 5,
    name: 'Sovereign Bounty',
    bonusText: '+30% Harvest & -15% Troop Cost',
    tradeoffText: '-12% Wall HP',
    harvestMult: 1.3,
    troopCostMult: 0.85,
    wallHpMult: 0.88,
  },
  T5_BULWARK_ETERNAL: {
    id: 'T5_BULWARK_ETERNAL',
    tier: 5,
    name: 'Eternal Bulwark',
    bonusText: '+40% Keep/Wall HP & +35% Tower Dmg',
    tradeoffText: '+12% Troop Cost',
    keepHpMult: 1.4,
    wallHpMult: 1.4,
    towerDmgMult: 1.35,
    troopCostMult: 1.12,
  },
  T5_GRAND_CRUSADE: {
    id: 'T5_GRAND_CRUSADE',
    tier: 5,
    name: 'Grand Crusade',
    bonusText: '+8 Attack, +15% Speed & +2 Armor',
    tradeoffText: '-15% Harvest Yield',
    troopDmgBonus: 8,
    moveSpeedMult: 1.15,
    troopArmorBonus: 2,
    harvestMult: 0.85,
  },
};

export const DOCTRINES_BY_TIER: Record<number, DoctrineId[]> = {
  2: ['T2_GUILD_LABOR', 'T2_BASTION_MASONRY', 'T2_WAR_MUSTERING'],
  3: ['T3_DEEP_VEINS', 'T3_SHIELD_DOCTRINE', 'T3_VANGUARD_TEMPO'],
  4: ['T4_ROYAL_FOUNDRY_OPS', 'T4_IRON_CITADEL', 'T4_CRUSADER_HOST'],
  5: ['T5_SOVEREIGN_BOUNTY', 'T5_BULWARK_ETERNAL', 'T5_GRAND_CRUSADE'],
};

export const HERO_CONFIG = {
  title: 'Sovereign Vanguard',
  maxStamina: 100,
  staminaCostPerHex: 7.5,
  idleRegenPerSec: 16,
  guardRegenPerSec: 25,
  homeRegenPerSec: 22,
  auraRadius: 4.2,
  relicCap: 3,
  scrollCap: 3,
  scrollCooldownMs: 6000,
  relicSalvageGold: 65,
  scoutBonusGold: 25,
  scoutBonusWood: 15,
};

export const HERO_STANCE_META: Record<
  HeroStance,
  { id: HeroStance; label: string; short: string; color: string; desc: string }
> = {
  EXPLORE: {
    id: 'EXPLORE',
    label: 'Explore',
    short: 'SCT',
    color: '#2dd4bf',
    desc: 'Solo Vanguard sprint: +18% move speed, +1 sight, decouples from Legion 1 for scouting.',
  },
  ESCORT: {
    id: 'ESCORT',
    label: 'Escort',
    short: 'ESC',
    color: '#fbbf24',
    desc: 'Leads Legion 1 in formation and grants +15% Attack & +20% XP aura to nearby troops.',
  },
  GUARD: {
    id: 'GUARD',
    label: 'Guard',
    short: 'GRD',
    color: '#38bdf8',
    desc: 'Anchors position: faster stamina & HP regen and +25% harvest/build aura for nearby workers.',
  },
};

export const SHRINE_DEFINITIONS: Record<
  ShrineKind,
  { id: ShrineKind; label: string; shortDesc: string; color: string; durationMs: number }
> = {
  VALOR: {
    id: 'VALOR',
    label: 'Shrine of Valor',
    shortDesc: '+6 Hero Dmg & +20% Army Attack Aura',
    color: '#f87171',
    durationMs: 45000,
  },
  AEGIS: {
    id: 'AEGIS',
    label: 'Aegis Totem',
    shortDesc: '+2 Hero Armor, +80 HP Heal & +1 Aura Armor',
    color: '#38bdf8',
    durationMs: 45000,
  },
  SWIFTNESS: {
    id: 'SWIFTNESS',
    label: 'Wind Shrine',
    shortDesc: '+25% Hero Speed & +50% Stamina Regen',
    color: '#2dd4bf',
    durationMs: 45000,
  },
  PROSPERITY: {
    id: 'PROSPERITY',
    label: 'Harvest Totem',
    shortDesc: '+35% Nearby Worker Harvest & Build Speed',
    color: '#4ade80',
    durationMs: 45000,
  },
};

export const RELIC_DEFINITIONS: Record<
  RelicId,
  { id: RelicId; name: string; shortName: string; shortDesc: string; color: string }
> = {
  HAUL_MAGNET: {
    id: 'HAUL_MAGNET',
    name: 'Lodestone Band',
    shortName: 'Magnet',
    shortDesc: '2.2 hex pickup magnet · Nearby workers +15% haul & harvest speed',
    color: '#fbbf24',
  },
  VETERAN_CODEX: {
    id: 'VETERAN_CODEX',
    name: 'Tome of Lineage',
    shortName: 'Codex',
    shortDesc: '+45% Battle Lineage XP for Hero and nearby squads',
    color: '#c084fc',
  },
  SIEGE_SIGIL: {
    id: 'SIEGE_SIGIL',
    name: 'Bastion Breaker Sigil',
    shortName: 'Siege',
    shortDesc: '+3 Hero Attack & +25% damage vs Orc structures',
    color: '#f87171',
  },
  WATCHER_LENS: {
    id: 'WATCHER_LENS',
    name: 'Eagle-Eye Astrolabe',
    shortName: 'Lens',
    shortDesc: '+2 Hero sight · Auto-reveals raid wave army & +35% scout bounty',
    color: '#38bdf8',
  },
};

export const SCROLL_DEFINITIONS: Record<
  ScrollId,
  { id: ScrollId; name: string; shortName: string; shortDesc: string; color: string }
> = {
  RALLY_PULSE: {
    id: 'RALLY_PULSE',
    name: 'Scroll of Valor',
    shortName: 'Rally',
    shortDesc: 'Heals Hero & allies (+45 HP), +45 Stamina & Battle Fever',
    color: '#fbbf24',
  },
  FROST_NOVA: {
    id: 'FROST_NOVA',
    name: 'Frost Shockwave',
    shortName: 'Frost',
    shortDesc: '38 dmg & 4.5s slow to all enemies within 4 hexes of Hero',
    color: '#38bdf8',
  },
  WORKER_SURGE: {
    id: 'WORKER_SURGE',
    name: 'Guild Decree',
    shortName: 'Surge',
    shortDesc: 'Grants +15W +15Fe & completes nearby worker harvest loads',
    color: '#4ade80',
  },
};

export const CITY_CHARTER_META: Record<
  CityCharterId,
  {
    id: CityCharterId;
    label: string;
    short: string;
    color: string;
    desc: string;
    tradeGoldBonus: number;
    harvestBonusPct: number;
    defenseBonusPct: number;
    wood: number;
    iron: number;
    gold: number;
  }
> = {
  CAPITAL: {
    id: 'CAPITAL',
    label: 'Royal Capital',
    short: 'Capital',
    color: '#fbbf24',
    desc: 'Heart of the Realm · Anchors road trade network',
    tradeGoldBonus: 0,
    harvestBonusPct: 0,
    defenseBonusPct: 10,
    wood: 0,
    iron: 0,
    gold: 0,
  },
  TRADE_HUB: {
    id: 'TRADE_HUB',
    label: 'Merchant Charter',
    short: 'Trade Hub',
    color: '#38bdf8',
    desc: '+18 Au & +8 W caravan income every 12s when road-linked to Capital',
    tradeGoldBonus: 18,
    harvestBonusPct: 10,
    defenseBonusPct: 0,
    wood: 30,
    iron: 15,
    gold: 20,
  },
  BORDER_FORTRESS: {
    id: 'BORDER_FORTRESS',
    label: 'Bastion Charter',
    short: 'Fortress',
    color: '#f87171',
    desc: '+40% City HP, +35% Keep Turret Dmg & local garrison militia',
    tradeGoldBonus: 8,
    harvestBonusPct: 0,
    defenseBonusPct: 40,
    wood: 35,
    iron: 35,
    gold: 20,
  },
  MINING_COLONY: {
    id: 'MINING_COLONY',
    label: 'Guild Colony',
    short: 'Mining',
    color: '#4ade80',
    desc: '+25% local resource yield & +10 Iron/Coal shipment every 14s',
    tradeGoldBonus: 10,
    harvestBonusPct: 25,
    defenseBonusPct: 10,
    wood: 35,
    iron: 20,
    gold: 25,
  },
};

export interface HeroCatalogEntry {
  archetype: HeroArchetypeId;
  name: string;
  title: string;
  shortRole: string;
  color: string;
  cost: { wood: number; iron: number; coal: number; gold: number };
  baseHp: number;
  baseDmg: number;
  baseArmor: number;
  range: number;
  speed: number;
  sight: number;
  powerName: string;
  powerDesc: string;
  powerCooldownMs: number;
  tacticName: string;
  tacticDesc: string;
}

export const HERO_CATALOG: Record<HeroArchetypeId, HeroCatalogEntry> = {
  VANGUARD: {
    archetype: 'VANGUARD',
    name: 'Sir Aldric',
    title: 'Sovereign Vanguard',
    shortRole: 'Paladin',
    color: '#fbbf24',
    cost: { wood: 0, iron: 0, coal: 0, gold: 0 },
    baseHp: 460,
    baseDmg: 30,
    baseArmor: 4,
    range: 1.65,
    speed: 4.5,
    sight: 6,
    powerName: 'Solar Aegis',
    powerDesc: 'Shockwave deals AoE damage & shields + heals nearby Legion troops.',
    powerCooldownMs: 14000,
    tacticName: 'Shieldbreak Charge',
    tacticDesc: 'Legion gains +12%/22%/34% Attack & +1/2/3 Armor + opening charge strike.',
  },
  PYROMANCER: {
    archetype: 'PYROMANCER',
    name: 'Lady Lyra',
    title: 'Sunfire Pyromancer',
    shortRole: 'Fire Mage',
    color: '#f97316',
    cost: { wood: 40, iron: 15, coal: 30, gold: 85 },
    baseHp: 350,
    baseDmg: 34,
    baseArmor: 2,
    range: 3.4,
    speed: 4.3,
    sight: 6,
    powerName: 'Meteor Rain',
    powerDesc: 'Calls down blazing meteors leaving real fire zones that burn raiders.',
    powerCooldownMs: 16000,
    tacticName: 'Blazing Volley',
    tacticDesc: 'Legion attacks ignite enemies with real fire (Burn DoT) & +10%/18%/28% Fire Dmg.',
  },
  RANGER: {
    archetype: 'RANGER',
    name: 'Lord Kaelen',
    title: 'Stormwind Ranger',
    shortRole: 'Marksman',
    color: '#2dd4bf',
    cost: { wood: 50, iron: 25, coal: 0, gold: 80 },
    baseHp: 370,
    baseDmg: 32,
    baseArmor: 2,
    range: 3.8,
    speed: 5.0,
    sight: 7,
    powerName: 'Tempest Volley',
    powerDesc: 'Fires storm-tipped arrows across 4.5 hexes & surges Legion speed.',
    powerCooldownMs: 13500,
    tacticName: 'Tempest Flank',
    tacticDesc: 'Legion gains +12%/22%/34% Move Speed, +1 Sight & +15%/25%/35% Crit chance.',
  },
  WARLORD: {
    archetype: 'WARLORD',
    name: 'Thane Brann',
    title: 'Siege Warlord',
    shortRole: 'Juggernaut',
    color: '#c084fc',
    cost: { wood: 35, iron: 55, coal: 25, gold: 105 },
    baseHp: 560,
    baseDmg: 38,
    baseArmor: 5,
    range: 1.75,
    speed: 4.0,
    sight: 6,
    powerName: 'Earthshatter Slam',
    powerDesc: 'Shatters terrain with ember fissures, massive siege AoE & stuns raiders.',
    powerCooldownMs: 15500,
    tacticName: 'Siege Bastion',
    tacticDesc: 'Legion deals +20%/35%/50% Building/Boss Dmg & regenerates HP in combat.',
  },
};

export const HERO_UPGRADE_COSTS: { level: number; wood: number; iron: number; coal: number; gold: number }[] = [
  { level: 2, wood: 25, iron: 25, coal: 15, gold: 45 },
  { level: 3, wood: 40, iron: 45, coal: 30, gold: 80 },
];

export const hexToScreen = (col: number, row: number, z: number = 0) => {
  const x = (col + (Math.round(row) % 2) * 0.5) * TILE_WIDTH;
  const y = row * VERT_DIST - z * ELEVATION_SCALE;
  return { x, y };
};

export const screenToHex = (x: number, y: number) => {
  const approxRow = Math.round(y / VERT_DIST);
  const approxCol = Math.round(x / TILE_WIDTH - (Math.abs(approxRow) % 2) * 0.5);
  return { x: approxCol, y: approxRow };
};
