import {
  AI_ID,
  ENTITY_DEFINITIONS,
  GRID_SIZE,
  PLAYER_ID,
  THREAT_FLANK_INFO,
  WAVE_ARCHETYPE_INFO,
  WAVE_CONFIG,
} from '../constants';
import {
  Coordinates,
  GameStats,
  OrcSquadObjective,
  ResourceType,
  StructureType,
  TerrainType,
  ThreatFlank,
  Tile,
  Unit,
  UnitAction,
  UnitClass,
  UnitType,
  WaveArchetype,
} from '../types';
import { findPath, getHexNeighbors, hexDistance } from './Pathfinding';

export interface OrcEngineBridge {
  tiles: Tile[];
  units: Unit[];
  stats: GameStats;
  spawnUnit: (
    x: number,
    y: number,
    type: UnitType,
    ownerId: number,
    requestedClass?: UnitClass,
    markAsNew?: boolean
  ) => Unit;
  moveUnit: (
    unitId: string,
    tx: number,
    ty: number,
    targetUnitId?: string,
    marchTarget?: Coordinates,
    attackMove?: boolean
  ) => void;
  spawnParticle: (
    gx: number,
    gy: number,
    color: string,
    text?: string,
    type?: 'SMOKE' | 'DUST' | 'MUZZLE' | 'TEXT' | 'EXPLOSION' | 'SPARK'
  ) => void;
  log: (text: string, color?: string) => void;
  findNearestDropOff: (x: number, y: number, ownerId: number) => Coordinates | null;
  rebuildSettlementNetwork?: () => void;
  spawnWavePickupRefresh?: (waveNumber: number) => void;
}

export class OrcKingdomAI {
  private econTickTimer = 0;
  private peonTimer = 0;
  private musterTimer = 0;
  private exploreTimer = 0;
  private stagingPos: Coordinates = { x: 43, y: 30 };

  reset() {
    this.econTickTimer = 0;
    this.peonTimer = 0;
    this.musterTimer = 0;
    this.exploreTimer = 0;
    this.stagingPos = { x: 43, y: 30 };
  }

  /**
   * Measures the player's real-time gaming capacity (economy, tech, army, aggression)
   * so Orc build-up & Keep evolution adaptively span 1 to 3 minutes (60s–180s).
   */
  private computePlayerCapacity(bridge: OrcEngineBridge): number {
    const { stats } = bridge;
    const upgradeLevels = Object.values(stats.upgrades).reduce((sum, lvl) => sum + (lvl || 0), 0);
    const techBuildings =
      stats.barracksCount +
      stats.workshopCount +
      stats.blacksmithCount +
      stats.stablesCount +
      stats.lumberMillCount;

    const score =
      (stats.castleLevel - 1) * 0.24 +
      Math.min(8, stats.workerCount) * 0.04 +
      Math.min(10, stats.militaryCount) * 0.03 +
      Math.min(600, stats.totalResourcesDelivered) / 1600 +
      techBuildings * 0.06 +
      upgradeLevels * 0.05 +
      stats.outpostsCleared * 0.12;

    return Math.max(0.75, Math.min(1.55, 0.72 + score));
  }

  private isEnemyStructureActive(tiles: Tile[], sType: StructureType): boolean {
    return tiles.some(
      (t) => t.ownerId === AI_ID && t.structureType === sType && !t.underConstruction
    );
  }

  private recomputeOrcSupplyAndCounts(bridge: OrcEngineBridge) {
    const { tiles, units, stats } = bridge;
    let peons = 0;
    let army = 0;
    let supplyUsed = 0;
    for (const u of units) {
      if (u.ownerId === AI_ID && u.health > 0 && !u.isBoss) {
        supplyUsed += u.supplyCost;
        if (u.unitClass === UnitClass.ORC_PEON) peons++;
        else army++;
      }
    }
    let farms = 0;
    for (const t of tiles) {
      if (t.ownerId === AI_ID && !t.underConstruction && t.structureType === StructureType.ENEMY_FARM) {
        farms++;
      }
    }
    stats.enemyPeonCount = peons;
    stats.enemyArmyCount = army;
    stats.enemySupplyUsed = supplyUsed;
    stats.enemySupplyMax = 8 + farms * 5 + (stats.enemyTier - 1) * 4;
  }

  private findEasternResource(
    tiles: Tile[],
    units: Unit[],
    fromX: number,
    fromY: number,
    resType?: ResourceType
  ): Tile | null {
    let best: Tile | null = null;
    let bestScore = 9999;
    for (const t of tiles) {
      if (t.resourceAmount > 0 && t.resourceType !== ResourceType.NONE && t.x >= 24) {
        if (resType && t.resourceType !== resType) continue;
        const d = hexDistance({ x: fromX, y: fromY }, { x: t.x, y: t.y });
        if (d > 30) continue;
        const assignedCount = units.filter(
          (u) =>
            u.ownerId === AI_ID &&
            u.unitClass === UnitClass.ORC_PEON &&
            u.health > 0 &&
            u.assignedResourcePos?.x === t.x &&
            u.assignedResourcePos?.y === t.y
        ).length;
        const superBonus = t.isSuperMineral ? -0.8 : 0;
        const score = d + assignedCount * 2.5 + (t.x < 32 ? 6 : 0) + superBonus;
        if (score < bestScore) {
          bestScore = score;
          best = t;
        }
      }
    }
    return best;
  }

  private findBuildHexNearKeep(
    tiles: Tile[],
    keep: Coordinates,
    minR = 2,
    maxR = 5,
    minX = 32
  ): Tile | null {
    const candidates: Tile[] = [];
    for (let dy = -maxR; dy <= maxR; dy++) {
      for (let dx = -maxR; dx <= maxR; dx++) {
        const x = keep.x + dx;
        const y = keep.y + dy;
        if (x < minX || x >= GRID_SIZE - 2 || y < 4 || y >= GRID_SIZE - 4) continue;
        const t = tiles[y * GRID_SIZE + x];
        if (!t) continue;
        const d = hexDistance(keep, { x, y });
        if (d < minR || d > maxR) continue;
        if (
          t.structureType === StructureType.NONE &&
          t.resourceType === ResourceType.NONE &&
          !t.pickup &&
          (t.terrain === TerrainType.GRASS || t.terrain === TerrainType.BASE)
        ) {
          candidates.push(t);
        }
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort(
      (a, b) =>
        hexDistance(keep, { x: a.x, y: a.y }) - hexDistance(keep, { x: b.x, y: b.y })
    );
    return candidates[0];
  }

  private placeOrcStructure(
    bridge: OrcEngineBridge,
    tile: Tile,
    sType: StructureType
  ): boolean {
    const def = ENTITY_DEFINITIONS.structures[sType];
    if (!def) return false;
    if (
      bridge.stats.enemyWood < def.wood ||
      bridge.stats.enemyIron < def.iron ||
      bridge.stats.enemyGold < def.gold
    ) {
      return false;
    }

    bridge.stats.enemyWood -= def.wood;
    bridge.stats.enemyIron -= def.iron;
    bridge.stats.enemyGold -= def.gold;

    const fortifyHp = (bridge.stats.enemyUpgrades.fortify || 0) * 40;
    tile.structureType = sType;
    tile.structureMaxHealth = def.maxHealth + fortifyHp;
    tile.structureHealth = tile.structureMaxHealth;
    tile.ownerId = AI_ID;
    tile.underConstruction = false;
    tile.constructionProgress = 1;
    tile.isScorched = true;

    for (const n of getHexNeighbors(tile.x, tile.y)) {
      const nt = bridge.tiles[n.y * GRID_SIZE + n.x];
      if (nt && nt.terrain !== TerrainType.VOID && nt.ownerId === 0) {
        nt.ownerId = AI_ID;
      }
    }

    bridge.rebuildSettlementNetwork?.();
    bridge.spawnParticle(tile.x, tile.y, '#ef4444', `${def.name.toUpperCase()}`, 'TEXT');
    return true;
  }

  private countEnemyStructures(tiles: Tile[], sType: StructureType): number {
    return tiles.filter(
      (t) => t.ownerId === AI_ID && t.structureType === sType && !t.underConstruction
    ).length;
  }

  private findOrcWallSlot(tiles: Tile[], keep: Coordinates): Tile | null {
    // Place defensive Orc walls on western Keep flanks plus forward Outpost approaches
    const wallSlots: Coordinates[] = [
      { x: keep.x - 4, y: keep.y - 1 },
      { x: keep.x - 4, y: keep.y + 1 },
      { x: keep.x - 3, y: keep.y - 2 },
      { x: keep.x - 3, y: keep.y + 2 },
      { x: keep.x - 4, y: keep.y - 2 },
      { x: keep.x - 4, y: keep.y + 2 },
    ];
    for (const t of tiles) {
      if (t.ownerId === AI_ID && t.structureType === StructureType.ENEMY_OUTPOST && !t.underConstruction) {
        wallSlots.push({ x: t.x - 1, y: t.y - 1 }, { x: t.x - 1, y: t.y + 1 }, { x: t.x - 2, y: t.y });
      }
    }
    for (const pos of wallSlots) {
      if (pos.x < 30 || pos.x >= GRID_SIZE - 2 || pos.y < 3 || pos.y >= GRID_SIZE - 3) continue;
      const t = tiles[pos.y * GRID_SIZE + pos.x];
      if (
        t &&
        t.structureType === StructureType.NONE &&
        t.resourceType === ResourceType.NONE &&
        t.terrain !== TerrainType.VOID &&
        t.terrain !== TerrainType.WATER
      ) {
        return t;
      }
    }
    return null;
  }

  private chooseNeededResourceType(stats: GameStats, unitNumber: number): ResourceType {
    if (stats.enemyWood < 55) return ResourceType.WOOD;
    if (stats.enemyIron < 30) return ResourceType.IRON;
    if (stats.enemyTier >= 2 && stats.enemyGold < 30) return ResourceType.GOLD;
    if (stats.enemyTier >= 2 && stats.enemyCoal < 15) return ResourceType.COAL;

    const cycle: ResourceType[] = [
      ResourceType.WOOD,
      ResourceType.IRON,
      ResourceType.WOOD,
      ResourceType.GOLD,
      ResourceType.COAL,
    ];
    return cycle[unitNumber % cycle.length];
  }

  private updateOrcPeons(bridge: OrcEngineBridge, dt: number, capacityFactor: number) {
    this.peonTimer += dt;
    const now = performance.now();
    const { tiles, units, stats } = bridge;

    const harvestInterval = Math.max(650, Math.round(1060 / (0.85 + capacityFactor * 0.25)));
    const harvestStep = Math.max(4, Math.round(6 * (0.9 + capacityFactor * 0.25)));

    for (const u of units) {
      if (u.ownerId !== AI_ID || u.unitClass !== UnitClass.ORC_PEON || u.health <= 0) continue;

      if (u.path.length === 0) {
        if (u.action === UnitAction.IDLE) {
          const pick = this.chooseNeededResourceType(stats, u.unitNumber);
          const targetTile =
            this.findEasternResource(tiles, units, Math.round(u.x), Math.round(u.y), pick) ||
            this.findEasternResource(tiles, units, Math.round(u.x), Math.round(u.y));
          if (targetTile) {
            u.assignedResourcePos = { x: targetTile.x, y: targetTile.y };
            u.preferredResourceType = targetTile.resourceType;
            u.action = UnitAction.MOVING_TO_RESOURCE;
            u.path = findPath(
              Math.round(u.x),
              Math.round(u.y),
              targetTile.x,
              targetTile.y,
              tiles,
              false,
              AI_ID
            );
          }
        } else if (u.action === UnitAction.MOVING_TO_RESOURCE) {
          const rx = u.assignedResourcePos?.x ?? Math.round(u.x);
          const ry = u.assignedResourcePos?.y ?? Math.round(u.y);
          const tile = tiles[ry * GRID_SIZE + rx];
          if (tile && tile.resourceAmount > 0 && Math.hypot(u.x - rx, u.y - ry) <= 1.9) {
            u.action = UnitAction.HARVESTING;
            u.harvestProgress = 0;
            u.lastActionTime = now;
          } else {
            const nextRes = this.findEasternResource(tiles, units, Math.round(u.x), Math.round(u.y));
            if (nextRes) {
              u.assignedResourcePos = { x: nextRes.x, y: nextRes.y };
              u.path = findPath(
                Math.round(u.x),
                Math.round(u.y),
                nextRes.x,
                nextRes.y,
                tiles,
                false,
                AI_ID
              );
            } else {
              u.action = UnitAction.IDLE;
            }
          }
        } else if (u.action === UnitAction.RETURNING) {
          const drop = bridge.findNearestDropOff(u.x, u.y, AI_ID) || stats.enemyCastlePos;
          if (Math.hypot(u.x - drop.x, u.y - drop.y) <= 2.4) {
            if (u.carryAmount > 0) {
              if (u.carryType === ResourceType.WOOD) stats.enemyWood += u.carryAmount;
              else if (u.carryType === ResourceType.IRON) stats.enemyIron += u.carryAmount;
              else if (u.carryType === ResourceType.COAL) stats.enemyCoal += u.carryAmount;
              else if (u.carryType === ResourceType.GOLD) stats.enemyGold += u.carryAmount;
            }
            u.carryAmount = 0;
            u.carryType = ResourceType.NONE;
            u.action = UnitAction.IDLE;
          } else {
            u.path = findPath(
              Math.round(u.x),
              Math.round(u.y),
              drop.x,
              drop.y,
              tiles,
              false,
              AI_ID
            );
          }
        }
      }

      if (u.action === UnitAction.HARVESTING) {
        const rx = u.assignedResourcePos?.x ?? Math.round(u.x);
        const ry = u.assignedResourcePos?.y ?? Math.round(u.y);
        const tile = tiles[ry * GRID_SIZE + rx];
        if (!tile || tile.resourceAmount <= 0 || tile.resourceType === ResourceType.NONE) {
          u.action = u.carryAmount > 0 ? UnitAction.RETURNING : UnitAction.IDLE;
          continue;
        }
        u.harvestProgress = Math.min(1, (now - u.lastActionTime) / harvestInterval);
        if (now - u.lastActionTime >= harvestInterval) {
          u.lastActionTime = now;
          u.harvestProgress = 0;
          const amt = Math.min(harvestStep, tile.resourceAmount, 18 - u.carryAmount);
          if (amt > 0) {
            u.carryAmount += amt;
            u.carryType = tile.resourceType;
            tile.resourceAmount -= amt;
          }
          if (u.carryAmount >= 18 || tile.resourceAmount <= 0) {
            u.action = UnitAction.RETURNING;
            const drop = bridge.findNearestDropOff(u.x, u.y, AI_ID) || stats.enemyCastlePos;
            u.path = findPath(
              Math.round(u.x),
              Math.round(u.y),
              drop.x,
              drop.y,
              tiles,
              false,
              AI_ID
            );
          }
        }
      }
    }
  }

  private runOrcDevelopmentAndUpgrades(bridge: OrcEngineBridge, capacityFactor: number) {
    const { tiles, stats } = bridge;
    const keep = stats.enemyCastlePos;
    this.recomputeOrcSupplyAndCounts(bridge);

    // 1. Expand Peon workforce (4 at Tier 1, 5 at Tier 2, 6 at Tier 3)
    const desiredPeons = stats.enemyTier >= 3 ? 6 : stats.enemyTier === 2 ? 5 : 4;
    if (
      stats.enemyPeonCount < desiredPeons &&
      stats.enemyWood >= 25 &&
      stats.enemySupplyUsed < stats.enemySupplyMax
    ) {
      stats.enemyWood -= 25;
      const peon = bridge.spawnUnit(keep.x - 1, keep.y, UnitType.MINION, AI_ID, UnitClass.ORC_PEON);
      peon.homePos = { ...keep };
      this.recomputeOrcSupplyAndCounts(bridge);
      return;
    }

    // 2. Build Orc Barracks organically before mustering combat troops
    const hasBarracks = this.isEnemyStructureActive(tiles, StructureType.ENEMY_BARRACKS);
    if (!hasBarracks && stats.enemyWood >= 50 && stats.enemyIron >= 25) {
      const bTile = tiles[stats.enemyBarracksPos.y * GRID_SIZE + stats.enemyBarracksPos.x];
      const targetTile =
        bTile && bTile.structureType === StructureType.NONE
          ? bTile
          : this.findBuildHexNearKeep(tiles, keep, 2, 3);
      if (targetTile && this.placeOrcStructure(bridge, targetTile, StructureType.ENEMY_BARRACKS)) {
        bridge.log('Scouts spot an Orc Barracks rising in the east.', '#fca5a5');
        return;
      }
    }

    // 3. Build Orc Burrow (+5 Supply) when near supply cap
    if (stats.enemySupplyUsed >= stats.enemySupplyMax - 2 && stats.enemyWood >= 35) {
      const hex = this.findBuildHexNearKeep(tiles, keep, 2, 4);
      if (hex && this.placeOrcStructure(bridge, hex, StructureType.ENEMY_FARM)) {
        this.recomputeOrcSupplyAndCounts(bridge);
        return;
      }
    }

    // 4. Natural Keep Evolution gated by both economy stockpiles AND real prerequisite structures
    const tier2UnlockSec = Math.round(72 / capacityFactor);
    const tier3UnlockSec = Math.round(145 / capacityFactor);
    const farmCount = this.countEnemyStructures(tiles, StructureType.ENEMY_FARM);
    const hasForge = this.isEnemyStructureActive(tiles, StructureType.ENEMY_FORGE);

    if (
      stats.enemyTier === 1 &&
      hasBarracks &&
      farmCount >= 1 &&
      stats.elapsedSeconds >= tier2UnlockSec &&
      stats.enemyWood >= 65 &&
      stats.enemyIron >= 30
    ) {
      stats.enemyWood -= 65;
      stats.enemyIron -= 30;
      stats.enemyTier = 2;
      stats.maxEnemyBaseHealth += 220;
      stats.enemyBaseHealth = Math.min(stats.maxEnemyBaseHealth, stats.enemyBaseHealth + 220);
      bridge.spawnParticle(keep.x, keep.y, '#f87171', 'ORC STRONGHOLD T2', 'TEXT');
      bridge.log('Scouts report: Orc Keep evolved into Tier 2 Stronghold!', '#f87171');
      return;
    }

    if (
      stats.enemyTier === 2 &&
      hasForge &&
      farmCount >= 2 &&
      stats.elapsedSeconds >= tier3UnlockSec &&
      stats.enemyWood >= 100 &&
      stats.enemyIron >= 55 &&
      stats.enemyGold >= 25
    ) {
      stats.enemyWood -= 100;
      stats.enemyIron -= 55;
      stats.enemyGold -= 25;
      stats.enemyTier = 3;
      stats.maxEnemyBaseHealth += 280;
      stats.enemyBaseHealth = Math.min(stats.maxEnemyBaseHealth, stats.enemyBaseHealth + 280);
      bridge.spawnParticle(keep.x, keep.y, '#ef4444', 'ORC FORTRESS T3', 'TEXT');
      bridge.log('Alert: Orc Kingdom ascended to Tier 3 Fortress!', '#ef4444');
      return;
    }

    // 5. Build Orc Watchtower (1 at Tier 1, 2 at Tier 2, 3 at Tier 3)
    const desiredTowers = stats.enemyTier >= 3 ? 3 : stats.enemyTier === 2 ? 2 : 1;
    const towerCount = tiles.filter(
      (t) => t.ownerId === AI_ID && t.structureType === StructureType.ENEMY_TOWER
    ).length;
    if (towerCount < desiredTowers && stats.enemyWood >= 40 && stats.enemyIron >= 20) {
      const preferredSlots = [
        { x: 45, y: 28 },
        { x: 45, y: 32 },
        { x: 38, y: 25 },
      ];
      for (const s of preferredSlots) {
        const t = tiles[s.y * GRID_SIZE + s.x];
        if (
          t &&
          t.structureType === StructureType.NONE &&
          t.terrain !== TerrainType.VOID &&
          t.terrain !== TerrainType.WATER
        ) {
          if (this.placeOrcStructure(bridge, t, StructureType.ENEMY_TOWER)) return;
        }
      }
    }

    // 5b. Forward Resource Expansion Camp (Outpost + Burrow + Tower near outer ore/timber)
    const localResCount = tiles.filter(
      (t) =>
        t.resourceAmount > 0 &&
        t.resourceType !== ResourceType.NONE &&
        hexDistance(keep, { x: t.x, y: t.y }) <= 8
    ).length;
    const outpostCount = this.countEnemyStructures(tiles, StructureType.ENEMY_OUTPOST);
    if (
      (stats.enemyTier >= 2 || localResCount < 4) &&
      outpostCount < 3 &&
      stats.enemyWood >= 65 &&
      stats.enemyIron >= 30
    ) {
      const expansionAnchors: Coordinates[] = [
        { x: 39, y: 23 },
        { x: 39, y: 37 },
        { x: 34, y: 29 },
      ];
      for (const anchor of expansionAnchors) {
        const tooClose = tiles.some(
          (t) =>
            t.ownerId === AI_ID &&
            (t.structureType === StructureType.ENEMY_OUTPOST || t.structureType === StructureType.ENEMY_KEEP) &&
            hexDistance(anchor, { x: t.x, y: t.y }) <= 4
        );
        if (tooClose) continue;
        const spot = this.findBuildHexNearKeep(tiles, anchor, 0, 3, 30);
        if (spot) {
          stats.enemyWood -= 65;
          stats.enemyIron -= 30;
          const opDef = ENTITY_DEFINITIONS.structures[StructureType.ENEMY_OUTPOST];
          spot.structureType = StructureType.ENEMY_OUTPOST;
          spot.structureMaxHealth = opDef?.maxHealth || 300;
          spot.structureHealth = spot.structureMaxHealth;
          spot.ownerId = AI_ID;
          spot.underConstruction = false;
          spot.constructionProgress = 1;
          spot.isScorched = true;
          for (const n of getHexNeighbors(spot.x, spot.y)) {
            const nt = tiles[n.y * GRID_SIZE + n.x];
            if (nt && nt.terrain !== TerrainType.VOID && nt.ownerId === 0) {
              nt.ownerId = AI_ID;
            }
          }
          bridge.rebuildSettlementNetwork?.();
          bridge.spawnParticle(spot.x, spot.y, '#f97316', 'ORC EXPANSION CAMP', 'TEXT');
          bridge.log('Orc Peons established a forward resource Outpost in the east.', '#fca5a5');
          // Fortify the new forward camp with an auxiliary Burrow if affordable
          const farmHex = this.findBuildHexNearKeep(tiles, { x: spot.x, y: spot.y }, 1, 2, 29);
          if (farmHex && stats.enemyWood >= 35) {
            this.placeOrcStructure(bridge, farmHex, StructureType.ENEMY_FARM);
          }
          return;
        }
      }
    }

    // 6. Build Orc War Forge (at Tier 2+) & Linked Defensive Stone Walls (2 / 5 / 8)
    if (
      stats.enemyTier >= 2 &&
      !hasForge &&
      stats.enemyWood >= 50 &&
      stats.enemyIron >= 25
    ) {
      const hex = this.findBuildHexNearKeep(tiles, keep, 2, 4);
      if (hex && this.placeOrcStructure(bridge, hex, StructureType.ENEMY_FORGE)) {
        return;
      }
    }

    const orcWallCount = this.countEnemyStructures(tiles, StructureType.STONE_WALL);
    const desiredOrcWalls = stats.enemyTier >= 3 ? 8 : stats.enemyTier >= 2 ? 5 : 2;
    if (orcWallCount < desiredOrcWalls && stats.enemyWood >= 20 && stats.enemyIron >= 15) {
      const wallHex = this.findOrcWallSlot(tiles, keep);
      if (wallHex && this.placeOrcStructure(bridge, wallHex, StructureType.STONE_WALL)) {
        return;
      }
    }

    // 7. Research Orc Systems Upgrades
    if (hasForge && stats.enemyUpgrades.weapons < 3 && stats.enemyIron >= 30 && stats.enemyGold >= 15) {
      stats.enemyIron -= 30;
      stats.enemyGold -= 15;
      stats.enemyUpgrades.weapons++;
      bridge.units.forEach((u) => {
        if (u.ownerId === AI_ID && u.unitClass !== UnitClass.ORC_PEON && !u.isBoss) {
          u.damage += 2;
          u.armor += 1;
        }
      });
      bridge.spawnParticle(keep.x, keep.y, '#f87171', `ORC FORGE +${stats.enemyUpgrades.weapons}`, 'TEXT');
      return;
    }
    if (hasForge && stats.enemyUpgrades.bloodlust < 2 && stats.enemyGold >= 30 && stats.enemyCoal >= 15) {
      stats.enemyGold -= 30;
      stats.enemyCoal -= 15;
      stats.enemyUpgrades.bloodlust++;
      bridge.spawnParticle(keep.x, keep.y, '#f87171', 'ORC BLOODLUST DRUMS', 'TEXT');
      return;
    }
    if (stats.enemyUpgrades.fortify < 2 && stats.enemyWood >= 40 && stats.enemyIron >= 25) {
      stats.enemyWood -= 40;
      stats.enemyIron -= 25;
      stats.enemyUpgrades.fortify++;
      stats.maxEnemyBaseHealth += 100;
      stats.enemyBaseHealth = Math.min(stats.maxEnemyBaseHealth, stats.enemyBaseHealth + 100);
      return;
    }

    // 8. Train Combat Units ONLY when an active Orc Barracks exists
    if (!hasBarracks) return;

    const barracksTile = tiles.find(
      (t) => t.ownerId === AI_ID && t.structureType === StructureType.ENEMY_BARRACKS && !t.underConstruction
    );
    const spawnOrigin = barracksTile ? { x: barracksTile.x, y: barracksTile.y } : stats.enemyBarracksPos;
    const maxArmyCap = Math.min(14, Math.round((4 + stats.waveCount * 2 + stats.enemyTier * 2) * (0.85 + capacityFactor * 0.25)));

    const warlord = bridge.units.find(
      (u) => u.ownerId === AI_ID && u.type === UnitType.RIVAL_HERO && u.health > 0
    );

    if (stats.enemyArmyCount < maxArmyCap && stats.enemySupplyUsed < stats.enemySupplyMax) {
      let chosen: UnitClass | null = null;
      const roll = Math.random();
      const arch = stats.nextWaveArchetype || 'BALANCED';
      const shamanThreshold = arch === 'RANGED_HARASS' ? 0.52 : 0.24;
      const ogreThreshold = arch === 'SIEGE_BREAKERS' ? 0.72 : arch === 'FLANKERS' ? 0.38 : 0.5;
      const berserkThreshold = arch === 'FLANKERS' ? 0.85 : 0.72;

      if (hasForge && stats.enemyTier >= 2 && stats.enemyGold >= 25 && stats.enemyWood >= 30 && roll < shamanThreshold) {
        chosen = UnitClass.ORC_SHAMAN;
      } else if (stats.enemyTier >= 2 && stats.enemyWood >= 40 && stats.enemyIron >= 25 && stats.enemyGold >= 15 && roll < ogreThreshold) {
        chosen = UnitClass.ORC_RAIDER;
      } else if (stats.enemyWood >= 35 && stats.enemyIron >= 20 && stats.enemyGold >= 10 && roll < berserkThreshold) {
        chosen = UnitClass.ORC_BERSERKER;
      } else if (stats.enemyWood >= 30 && stats.enemyIron >= 15) {
        chosen = UnitClass.ORC_GRUNT;
      }

      if (chosen !== null) {
        const def = ENTITY_DEFINITIONS.units[chosen];
        stats.enemyWood -= def.wood;
        stats.enemyIron -= def.iron;
        stats.enemyCoal -= def.coal;
        stats.enemyGold -= def.gold;

        const spawned = bridge.spawnUnit(
          spawnOrigin.x - 1,
          spawnOrigin.y + ((stats.enemyArmyCount % 3) - 1),
          UnitType.MINION,
          AI_ID,
          chosen
        );
        spawned.damage += stats.enemyUpgrades.weapons * 2;
        spawned.armor += stats.enemyUpgrades.weapons;
        spawned.isAssaultUnit = false;
        if (warlord) {
          spawned.leaderId = warlord.id;
        }

        // Stage newly trained fighter around Orc Warlord or Staging Ground inside homeland
        const anchor = warlord ? { x: Math.round(warlord.x), y: Math.round(warlord.y) } : this.stagingPos;
        const rallyX = anchor.x + ((stats.enemyArmyCount % 3) - 1);
        const rallyY = anchor.y + ((Math.floor(stats.enemyArmyCount / 3) % 3) - 1);
        spawned.homePos = { ...this.stagingPos };
        bridge.moveUnit(spawned.id, rallyX, rallyY);
        this.recomputeOrcSupplyAndCounts(bridge);
      }
    }
  }

  private pickTargetForObjective(
    bridge: OrcEngineBridge,
    objective: OrcSquadObjective
  ): Coordinates {
    const { tiles, units, stats } = bridge;
    const playerKeep = stats.castlePos || { x: 13, y: 30 };

    if (objective === 'GARRISON') {
      return { ...stats.enemyCastlePos };
    }

    if (objective === 'SCOUT_HARASS') {
      // Harass exposed player gatherers or outer Depots/Lumber Mills first
      const exposedWorker = units
        .filter((u) => u.ownerId === PLAYER_ID && u.unitClass === UnitClass.WORKER && u.health > 0)
        .sort((a, b) => b.x - a.x)[0];
      if (exposedWorker && exposedWorker.x >= 15) {
        return { x: Math.round(exposedWorker.x), y: Math.round(exposedWorker.y) };
      }
      const ecoStruct = tiles
        .filter(
          (t) =>
            t.ownerId === PLAYER_ID &&
            (t.structureType === StructureType.STORAGE_DEPOT ||
              t.structureType === StructureType.LUMBER_MILL)
        )
        .sort((a, b) => b.x - a.x)[0];
      if (ecoStruct) return { x: ecoStruct.x, y: ecoStruct.y };
    }

    if (objective === 'FLANK_TOWER') {
      const outerDefense = tiles
        .filter(
          (t) =>
            t.ownerId === PLAYER_ID &&
            (t.structureType === StructureType.TOWER ||
              t.structureType === StructureType.STONE_WALL ||
              ((t.outerEdgeMask || 0) > 0 && (t.perimeterHealth || 0) > 0))
        )
        .sort((a, b) => b.x - a.x)[0];
      if (outerDefense) return { x: outerDefense.x, y: outerDefense.y };
    }

    if (objective === 'CONTEST_RESOURCE') {
      const contestedFlag = tiles
        .filter((t) => t.terrain === TerrainType.FLAG && t.ownerId !== AI_ID)
        .sort((a, b) => b.x - a.x)[0];
      if (contestedFlag) return { x: contestedFlag.x, y: contestedFlag.y };
    }

    if (objective === 'RAZING_OUTPOST') {
      const milStruct = tiles
        .filter(
          (t) =>
            t.ownerId === PLAYER_ID &&
            (t.structureType === StructureType.BARRACKS ||
              t.structureType === StructureType.STABLES ||
              t.structureType === StructureType.BLACKSMITH)
        )
        .sort((a, b) => b.x - a.x)[0];
      if (milStruct) return { x: milStruct.x, y: milStruct.y };
    }

    return playerKeep;
  }

  /**
   * Dispatches ONLY warriors actually trained & staged by the Orc economy,
   * split into objective-driven tactical squads rather than a single blind blob.
   */
  launchStructuredAssault(bridge: OrcEngineBridge) {
    const { units, stats } = bridge;
    stats.waveCount++;
    const waveIdx = Math.min(WAVE_CONFIG.waves.length - 1, stats.waveCount - 1);
    const cfg = WAVE_CONFIG.waves[waveIdx];

    // Eligible homeland staging warriors (exclude Peons and static Outpost sentries at x < 36)
    const stagedWarriors = units.filter(
      (u) =>
        u.ownerId === AI_ID &&
        u.unitClass !== UnitClass.ORC_PEON &&
        !u.isBoss &&
        !u.isChestGuardian &&
        u.health > 0 &&
        !u.isAssaultUnit &&
        u.x >= 36
    );

    if (stagedWarriors.length === 0) {
      stats.enemyPhase = 'ECONOMY';
      bridge.log(
        `Orc Warband ${stats.waveCount} delayed — Orc economy lacks trained warriors!`,
        '#93c5fd'
      );
      return;
    }

    // Reserve 1–2 fighters as homeland GARRISON when >= 4 warriors are staged
    const garrisonReserve = stagedWarriors.length >= 5 ? 2 : stagedWarriors.length >= 3 ? 1 : 0;
    const assaultGroup = stagedWarriors.slice(0, stagedWarriors.length - garrisonReserve);
    const garrisonGroup = stagedWarriors.slice(stagedWarriors.length - garrisonReserve);

    for (const g of garrisonGroup) {
      g.squadId = `w${stats.waveCount}-gar`;
      g.squadObjective = 'GARRISON';
      g.isAssaultUnit = false;
    }

    const warlord = assaultGroup.find((w) => w.type === UnitType.RIVAL_HERO);
    stats.enemyPhase = 'ASSAULT';

    // Build tactical squads from assaultGroup tailored to telegraphed wave archetype
    const arch = stats.nextWaveArchetype || 'BALANCED';
    const flank = stats.nextWaveFlank || 'BRIDGE';
    const flankY = THREAT_FLANK_INFO[flank].riverY;

    const missionRotation: OrcSquadObjective[] =
      arch === 'FLANKERS'
        ? ['SCOUT_HARASS', 'CONTEST_RESOURCE', 'RAZING_OUTPOST']
        : arch === 'SIEGE_BREAKERS'
        ? ['FLANK_TOWER', 'SIEGE_KEEP', 'RAZING_OUTPOST']
        : arch === 'RANGED_HARASS'
        ? ['SCOUT_HARASS', 'FLANK_TOWER', 'SIEGE_KEEP']
        : stats.waveCount <= 1
        ? ['SCOUT_HARASS', 'CONTEST_RESOURCE']
        : stats.waveCount === 2
        ? ['SCOUT_HARASS', 'FLANK_TOWER', 'CONTEST_RESOURCE']
        : ['FLANK_TOWER', 'SCOUT_HARASS', 'RAZING_OUTPOST', 'SIEGE_KEEP'];

    const squadCount = assaultGroup.length >= 6 ? 3 : assaultGroup.length >= 3 ? 2 : 1;
    const squadSummary: string[] = [];

    for (let s = 0; s < squadCount; s++) {
      const objective =
        s === 0 && warlord && stats.waveCount >= 3
          ? 'SIEGE_KEEP'
          : missionRotation[(stats.waveCount + s) % missionRotation.length];
      const squadMembers = assaultGroup.filter((_, idx) => idx % squadCount === s);
      if (squadMembers.length === 0) continue;

      const squadId = `w${stats.waveCount}-s${s + 1}`;
      const target = this.pickTargetForObjective(bridge, objective);
      const squadLead = squadMembers.find((m) => m.type === UnitType.RIVAL_HERO) || squadMembers[0];

      squadMembers.forEach((w, idx) => {
        const spreadX = Math.max(2, Math.min(GRID_SIZE - 2, target.x + ((idx % 3) - 1)));
        const spreadY = Math.max(2, Math.min(GRID_SIZE - 2, target.y + (Math.floor(idx / 3) - 1)));
        w.isAssaultUnit = true;
        w.squadId = squadId;
        w.squadObjective = objective;
        w.marchTarget = { x: target.x, y: target.y };
        if (w.id !== squadLead.id) {
          w.leaderId = squadLead.id;
        }
        // Route eastern raiders through the telegraphed river crossing first before pivoting
        if (w.x > 29) {
          const crossY = Math.max(3, Math.min(GRID_SIZE - 4, flankY + ((idx % 3) - 1)));
          bridge.moveUnit(w.id, 26, crossY, undefined, { x: spreadX, y: spreadY }, true);
        } else {
          bridge.moveUnit(w.id, spreadX, spreadY, undefined, { x: spreadX, y: spreadY }, true);
        }
      });

      const objLabel =
        objective === 'SCOUT_HARASS'
          ? 'Harass'
          : objective === 'FLANK_TOWER'
          ? 'Wall Breach'
          : objective === 'CONTEST_RESOURCE'
          ? 'Flag Raid'
          : objective === 'RAZING_OUTPOST'
          ? 'Flank Raze'
          : 'Keep Siege';
      squadSummary.push(`${squadMembers.length} ${objLabel}`);
    }

    const archInfo = WAVE_ARCHETYPE_INFO[arch];
    bridge.log(
      `Orc Wave ${stats.waveCount} (${archInfo.label} via ${THREAT_FLANK_INFO[flank].label}): ${squadSummary.join(' · ')}!`,
      '#f87171'
    );

    // Roll next wave telegraph (flank + archetype)
    const flanks: ThreatFlank[] = ['NORTH', 'BRIDGE', 'SOUTH'];
    const nextFlank = flanks[(stats.waveCount + (stats.enemyTier >= 2 ? 1 : 0) + Math.floor(Math.random() * 2)) % flanks.length];
    const archetypes: WaveArchetype[] =
      stats.enemyTier >= 2
        ? ['BALANCED', 'FLANKERS', 'SIEGE_BREAKERS', 'RANGED_HARASS']
        : ['BALANCED', 'FLANKERS'];
    stats.nextWaveFlank = nextFlank;
    stats.nextWaveArchetype = archetypes[(stats.waveCount + 1) % archetypes.length];
    if (stats.hero) {
      stats.hero.scoutedWaveSummary = null;
    }
    bridge.spawnWavePickupRefresh?.(stats.waveCount);
  }

  /**
   * Called on a staggered cadence by daemon-15-orc-evolution
   */
  stepEvolution(bridge: OrcEngineBridge, capacityFactor?: number) {
    const cap = capacityFactor ?? this.computePlayerCapacity(bridge);
    this.runOrcDevelopmentAndUpgrades(bridge, cap);
  }

  /**
   * Called on a staggered cadence by daemon-16-orc-squad-director
   */
  stepSquadDirectives(bridge: OrcEngineBridge) {
    const now = performance.now();
    const { units, tiles, stats } = bridge;

    // Cast Bloodlust from Orc Shamans onto nearby fighting Orcs
    for (const s of units) {
      if (s.ownerId !== AI_ID || s.unitClass !== UnitClass.ORC_SHAMAN || s.health <= 0) continue;
      if (now - s.lastActionTime > 4500) {
        const nearbyEnemy = units.some(
          (p) =>
            p.ownerId === PLAYER_ID &&
            hexDistance({ x: Math.round(s.x), y: Math.round(s.y) }, { x: Math.round(p.x), y: Math.round(p.y) }) <= 5
        );
        if (nearbyEnemy) {
          const ally = units.find(
            (a) =>
              a.ownerId === AI_ID &&
              a.unitClass !== UnitClass.ORC_PEON &&
              (a.bloodlustUntil || 0) < now &&
              hexDistance({ x: Math.round(s.x), y: Math.round(s.y) }, { x: Math.round(a.x), y: Math.round(a.y) }) <= 4
          );
          if (ally) {
            s.lastActionTime = now;
            ally.bloodlustUntil = now + 6000;
            bridge.spawnParticle(ally.x, ally.y, '#ef4444', 'BLOODLUST!', 'TEXT');
          }
        }
      }
    }

    const keep = stats.enemyCastlePos;
    const intrudersNearKeep = units.filter(
      (p) =>
        p.ownerId === PLAYER_ID &&
        hexDistance({ x: Math.round(p.x), y: Math.round(p.y) }, keep) <= 9
    );

    const warlord = units.find(
      (w) => w.ownerId === AI_ID && w.type === UnitType.RIVAL_HERO && w.health > 0
    );

    let activeAssaultCount = 0;
    const squadIds = new Set<string>();
    for (const u of units) {
      if (u.ownerId !== AI_ID || u.unitClass === UnitClass.ORC_PEON || u.isBoss || u.isChestGuardian || u.health <= 0) continue;
      if (u.isAssaultUnit) {
        activeAssaultCount++;
        if (u.squadId) squadIds.add(u.squadId);
      }

      if (!u.leaderId && warlord && u.id !== warlord.id && u.x >= 36 && !u.isAssaultUnit) {
        u.leaderId = warlord.id;
      }

      if (u.path.length === 0) {
        const home = u.homePos || keep;
        const distFromHome = hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, home);

        // 1. Intercept nearby player units within local sight (or wider if part of assault)
        const interceptRadius = u.isAssaultUnit ? 5.5 : 4.5;
        const nearPlayer = units.find(
          (p) =>
            p.ownerId === PLAYER_ID &&
            hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, { x: Math.round(p.x), y: Math.round(p.y) }) <=
              interceptRadius
        );
        if (nearPlayer && (u.isAssaultUnit || distFromHome <= 6)) {
          bridge.moveUnit(
            u.id,
            Math.round(nearPlayer.x),
            Math.round(nearPlayer.y),
            nearPlayer.id,
            u.marchTarget,
            u.isAssaultUnit
          );
          continue;
        }

        // 2. Homeland Keep defense for non-assault eastern Orcs
        if (!u.isAssaultUnit && u.x >= 36 && intrudersNearKeep.length > 0) {
          const intr = intrudersNearKeep[0];
          bridge.moveUnit(u.id, Math.round(intr.x), Math.round(intr.y), intr.id);
          continue;
        }

        // 3. Squad objective continuation
        if (u.isAssaultUnit) {
          const objective: OrcSquadObjective = u.squadObjective || 'SIEGE_KEEP';
          const objTarget = this.pickTargetForObjective(bridge, objective);
          const dObj = hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, objTarget);

          const nearStruct = tiles.find(
            (t) =>
              t.ownerId === PLAYER_ID &&
              (t.structureType !== StructureType.NONE || ((t.perimeterDefenseLevel || 0) > 0 && (t.perimeterHealth || 0) > 0)) &&
              hexDistance({ x: Math.round(u.x), y: Math.round(u.y) }, { x: t.x, y: t.y }) <= 4.5
          );
          if (nearStruct && objective !== 'SCOUT_HARASS') {
            bridge.moveUnit(u.id, nearStruct.x, nearStruct.y, undefined, u.marchTarget, true);
          } else if (dObj > 1.8) {
            bridge.moveUnit(u.id, objTarget.x, objTarget.y, undefined, objTarget, true);
          } else {
            // Re-assign cleared squad toward Keep siege
            u.squadObjective = 'SIEGE_KEEP';
            const fallback = stats.castlePos || { x: 13, y: 30 };
            bridge.moveUnit(u.id, fallback.x, fallback.y, undefined, fallback, true);
          }
        } else if (warlord && u.id !== warlord.id && u.x >= 36 && !warlord.isAssaultUnit) {
          const dLead = hexDistance(
            { x: Math.round(u.x), y: Math.round(u.y) },
            { x: Math.round(warlord.x), y: Math.round(warlord.y) }
          );
          if (dLead > 3.2) {
            bridge.moveUnit(u.id, Math.round(warlord.x), Math.round(warlord.y));
          }
        } else if (distFromHome > 3.5) {
          bridge.moveUnit(u.id, home.x, home.y);
        }
      }
    }

    stats.activeSquadCount = squadIds.size;
    if (activeAssaultCount > 0) {
      stats.enemyPhase = 'ASSAULT';
    } else if (stats.enemyArmyCount >= 3) {
      stats.enemyPhase = 'MUSTERING';
    } else {
      stats.enemyPhase = 'ECONOMY';
    }
  }

  private dispatchExplorationScouts(bridge: OrcEngineBridge) {
    const { tiles, units, stats } = bridge;
    if (stats.enemyArmyCount < 3 || stats.elapsedSeconds < 35) return;

    const idleScouts = units
      .filter(
        (u) =>
          u.ownerId === AI_ID &&
          u.unitClass !== UnitClass.ORC_PEON &&
          !u.isBoss &&
          !u.isChestGuardian &&
          !u.isAssaultUnit &&
          u.health > 0 &&
          u.x >= 36 &&
          (u.unitClass === UnitClass.ORC_RAIDER || u.unitClass === UnitClass.ORC_BERSERKER || u.unitClass === UnitClass.ORC_GRUNT)
      )
      .slice(0, 2);
    if (idleScouts.length === 0) return;

    const flagTarget = tiles.find((t) => t.terrain === TerrainType.FLAG && !t.flagClaimed && t.ownerId !== AI_ID);
    const frontierWorker = units.find(
      (u) => u.ownerId === PLAYER_ID && u.unitClass === UnitClass.WORKER && u.health > 0 && u.x >= 16
    );
    const target: Coordinates = flagTarget
      ? { x: flagTarget.x, y: flagTarget.y }
      : frontierWorker
      ? { x: Math.round(frontierWorker.x), y: Math.round(frontierWorker.y) }
      : { x: 25, y: 24 + (stats.waveCount % 3) * 6 };

    idleScouts.forEach((s, idx) => {
      s.isAssaultUnit = true;
      s.squadId = `scout-${stats.elapsedSeconds}`;
      s.squadObjective = flagTarget ? 'CONTEST_RESOURCE' : 'SCOUT_HARASS';
      s.marchTarget = target;
      const sx = Math.max(2, Math.min(GRID_SIZE - 2, target.x + (idx === 0 ? 0 : 1)));
      const sy = Math.max(2, Math.min(GRID_SIZE - 2, target.y + (idx === 0 ? 0 : 1)));
      bridge.moveUnit(s.id, sx, sy, undefined, target, true);
    });
  }

  update(bridge: OrcEngineBridge, dt: number) {
    const capacityFactor = this.computePlayerCapacity(bridge);
    this.updateOrcPeons(bridge, dt, capacityFactor);

    // Minimal Keep trickle + real Peon deliveries drive Orc socio-economic progression
    this.econTickTimer += dt;
    if (this.econTickTimer >= 2200) {
      this.econTickTimer = 0;
      bridge.stats.enemyWood += Math.round(3 * capacityFactor);
      bridge.stats.enemyIron += Math.round(1.5 * capacityFactor);
      bridge.stats.enemyGold += Math.round(1.5 * capacityFactor);
      this.runOrcDevelopmentAndUpgrades(bridge, capacityFactor);
    }

    this.exploreTimer += dt;
    if (this.exploreTimer >= 24000) {
      this.exploreTimer = 0;
      this.dispatchExplorationScouts(bridge);
    }

    this.musterTimer += dt;
    if (this.musterTimer >= 900) {
      this.musterTimer = 0;
      this.stepSquadDirectives(bridge);
    }
  }
}
