import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import GameCanvas from './components/GameCanvas';
import HUD, { ActiveDrawer } from './components/UI/HUD';
import { GameEngine } from './engine/Engine';
import { soundFX } from './engine/Audio';
import {
  GameStats,
  StructureType,
  UnitClass,
  Camera,
  GamePhase,
  Tile,
  Unit,
  UnitAction,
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
} from './types';
import { GRID_SIZE, PLAYER_ID, hexToScreen } from './constants';

const SAVE_STORAGE_KEY = 'sovereign_pixel_save_v1';

const getInitialCamera = (): Camera => {
  const center = hexToScreen(13, 30, 1);
  return { x: center.x, y: center.y, zoom: 1.5 };
};

function App() {
  const engineRef = useRef<GameEngine>(new GameEngine());

  const [stats, setStats] = useState<GameStats>({ ...engineRef.current.stats });
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>('NONE');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [selectedTile, setSelectedTile] = useState<Tile | null>(null);
  const [selectedStructure, setSelectedStructure] = useState<Tile | null>(null);
  const [legionMode, setLegionMode] = useState(false);
  const [commandMode, setCommandMode] = useState<CommandMode>('DEFAULT');
  const [buildMode, setBuildMode] = useState<StructureType>(StructureType.NONE);
  const [trapMode, setTrapMode] = useState<TrapType>('NONE');
  const [showGrid, setShowGrid] = useState(false);
  const [muted, setMuted] = useState(false);
  const [camera, setCamera] = useState<Camera>(getInitialCamera);
  const [hasSavedGame, setHasSavedGame] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && Boolean(window.localStorage.getItem(SAVE_STORAGE_KEY));
    } catch {
      return false;
    }
  });
  const [savedFlashText, setSavedFlashText] = useState<string | null>(null);
  const savedFlashTimerRef = useRef<number | null>(null);
  const [veteranCycleIndex, setVeteranCycleIndex] = useState(0);

  const selectedUnit = useMemo(() => {
    return engineRef.current.units.find((u) => u.id === selectedUnitId);
  }, [selectedUnitId, stats]);

  const handleJumpTo = useCallback((x: number, y: number) => {
    const pos = hexToScreen(x, y, 1);
    setCamera((prev) => ({ ...prev, x: pos.x, y: pos.y }));
  }, []);

  const handleZoomChange = useCallback((delta: number) => {
    setCamera((prev) => ({
      ...prev,
      zoom: Math.min(4.2, Math.max(0.7, prev.zoom + delta)),
    }));
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setActiveDrawer('NONE');
    setSelectedUnitId(null);
    setSelectedTile(null);
    setSelectedStructure(null);
    setLegionMode(false);
    setCommandMode('DEFAULT');
  }, []);

  const markSeen = useCallback((unitId: string) => {
    if (typeof engineRef.current.markUnitSeen === 'function') {
      engineRef.current.markUnitSeen(unitId);
    } else {
      const unit = engineRef.current.units.find((u) => u.id === unitId);
      if (unit) unit.isNew = false;
    }
  }, []);

  const handleSelectUnit = useCallback(
    (unitId: string | null, openDrawer: boolean = false) => {
      if (unitId) {
        markSeen(unitId);
        const u = engineRef.current.units.find((item) => item.id === unitId);
        if (u?.heroId && typeof engineRef.current.selectHero === 'function') {
          engineRef.current.selectHero(u.heroId);
        }
        setStats({ ...engineRef.current.stats });
      }
      setSelectedUnitId(unitId);
      setSelectedTile(null);
      setSelectedStructure(null);
      setLegionMode(false);
      setCommandMode('DEFAULT');
      setActiveDrawer(openDrawer && unitId ? 'UNIT' : 'NONE');
    },
    [markSeen]
  );

  const handleSelectUnitPill = useCallback(
    (unit: Unit, openDrawer: boolean = false) => {
      markSeen(unit.id);
      if (unit.heroId && typeof engineRef.current.selectHero === 'function') {
        engineRef.current.selectHero(unit.heroId);
      }
      setSelectedUnitId(unit.id);
      setSelectedTile(null);
      setSelectedStructure(null);
      setLegionMode(false);
      setCommandMode('DEFAULT');
      setActiveDrawer(openDrawer ? 'UNIT' : 'NONE');
      handleJumpTo(unit.x, unit.y);
      setStats({ ...engineRef.current.stats });
    },
    [handleJumpTo, markSeen]
  );

  const handleSelectLegion = useCallback(
    (openDrawer: boolean = false) => {
      const hero =
        typeof engineRef.current.getHeroUnit === 'function'
          ? engineRef.current.getHeroUnit()
          : engineRef.current.units.find((u) => u.ownerId === PLAYER_ID && u.type === 0);
      if (!hero) return;
      if (hero.heroId && typeof engineRef.current.selectHero === 'function') {
        engineRef.current.selectHero(hero.heroId);
      }
      if (!engineRef.current.stats.legionFormed && typeof engineRef.current.rallyLegion === 'function') {
        engineRef.current.rallyLegion();
      }
      setSelectedUnitId(hero.id);
      setSelectedTile(null);
      setSelectedStructure(null);
      setLegionMode(true);
      setCommandMode('DEFAULT');
      setActiveDrawer(openDrawer ? 'UNIT' : 'NONE');
      handleJumpTo(hero.x, hero.y);
      setStats({ ...engineRef.current.stats });
    },
    [handleJumpTo]
  );

  const handleToggleLegionFormed = useCallback(() => {
    if (typeof engineRef.current.toggleLegionFormed === 'function') {
      engineRef.current.toggleLegionFormed();
      setLegionMode(engineRef.current.stats.legionFormed);
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleRallyLegion = useCallback(() => {
    if (typeof engineRef.current.rallyLegion === 'function') {
      engineRef.current.rallyLegion();
      setLegionMode(true);
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleToggleLegionAutoJoin = useCallback(() => {
    if (typeof engineRef.current.toggleLegionAutoJoin === 'function') {
      engineRef.current.toggleLegionAutoJoin();
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleTriggerFocusVolley = useCallback(() => {
    if (typeof engineRef.current.triggerLegionFocusVolley === 'function') {
      engineRef.current.triggerLegionFocusVolley();
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleTriggerWarCry = useCallback(() => {
    if (typeof engineRef.current.triggerWarCry === 'function') {
      engineRef.current.triggerWarCry();
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleSelectHero = useCallback(
    (heroId?: string, openDrawer: boolean = false) => {
      if (heroId && typeof engineRef.current.selectHero === 'function') {
        engineRef.current.selectHero(heroId);
      }
      const hero =
        typeof engineRef.current.getHeroUnit === 'function'
          ? engineRef.current.getHeroUnit(heroId)
          : engineRef.current.units.find((u) => u.ownerId === PLAYER_ID && u.type === 0);
      if (!hero) return;
      setSelectedUnitId(hero.id);
      setSelectedTile(null);
      setSelectedStructure(null);
      setLegionMode(false);
      setCommandMode('DEFAULT');
      setActiveDrawer(openDrawer ? 'UNIT' : 'NONE');
      handleJumpTo(hero.x, hero.y);
      setStats({ ...engineRef.current.stats });
    },
    [handleJumpTo]
  );

  const handleBuyHero = useCallback(
    (archetype: HeroArchetypeId) => {
      if (engineRef.current.buyHero(archetype)) {
        const hero = engineRef.current.getHeroUnit();
        if (hero) {
          setSelectedUnitId(hero.id);
          handleJumpTo(hero.x, hero.y);
        }
      }
      setStats({ ...engineRef.current.stats });
    },
    [handleJumpTo]
  );

  const handleUpgradeHeroPower = useCallback((heroId?: string) => {
    const targetId = heroId || engineRef.current.stats.activeHeroId;
    if (targetId) {
      engineRef.current.upgradeHeroPower(targetId);
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleUpgradeHeroTactic = useCallback((heroId?: string) => {
    const targetId = heroId || engineRef.current.stats.activeHeroId;
    if (targetId) {
      engineRef.current.upgradeHeroTactic(targetId);
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleTriggerHeroPower = useCallback((heroId?: string) => {
    engineRef.current.triggerHeroPower(heroId);
    setStats({ ...engineRef.current.stats });
  }, []);

  const handleSetHeroStance = useCallback((stance: HeroStance) => {
    engineRef.current.setHeroStance(stance);
    setStats({ ...engineRef.current.stats });
  }, []);

  const handleUseHeroScroll = useCallback((slotIdx: number) => {
    if (engineRef.current.useHeroScroll(slotIdx)) {
      setStats({ ...engineRef.current.stats });
    } else {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleResolvePendingRelic = useCallback((replaceSlotIdx: number | null) => {
    if (engineRef.current.resolvePendingRelic(replaceSlotIdx)) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleSendHeroTo = useCallback(
    (x: number, y: number, attackMove: boolean = false) => {
      if (engineRef.current.sendHeroTo(x, y, attackMove)) {
        handleCloseDrawer();
        setStats({ ...engineRef.current.stats });
      }
    },
    [handleCloseDrawer]
  );

  const handleSelectLegionGroup = useCallback(
    (groupId: number, openDrawer: boolean = false) => {
      engineRef.current.selectActiveLegion(groupId);
      const leader =
        engineRef.current.getLegionLeader(groupId) ||
        engineRef.current.getHeroUnit();
      if (leader?.heroId) {
        engineRef.current.selectHero(leader.heroId);
      }
      if (groupId <= 1 && !engineRef.current.stats.legionFormed) {
        engineRef.current.rallyLegion();
      }
      setSelectedUnitId(leader ? leader.id : null);
      setSelectedTile(null);
      setSelectedStructure(null);
      setLegionMode(true);
      setCommandMode('DEFAULT');
      setActiveDrawer(openDrawer && leader ? 'UNIT' : 'NONE');
      if (leader) handleJumpTo(leader.x, leader.y);
      setStats({ ...engineRef.current.stats });
    },
    [handleJumpTo]
  );

  const handleFormNewLegion = useCallback(() => {
    const gid = engineRef.current.formNewLegionFromSolo();
    const leader = engineRef.current.getLegionLeader(gid) || engineRef.current.getHeroUnit();
    setSelectedUnitId(leader ? leader.id : null);
    setSelectedTile(null);
    setSelectedStructure(null);
    setLegionMode(true);
    setCommandMode('DEFAULT');
    if (leader) handleJumpTo(leader.x, leader.y);
    setStats({ ...engineRef.current.stats });
  }, [handleJumpTo]);

  const handleAssignUnitLegionGroup = useCallback((unitId: string, groupId: number) => {
    engineRef.current.assignUnitToLegion(unitId, groupId);
    setStats({ ...engineRef.current.stats });
  }, []);

  const handleToggleRallyAll = useCallback(() => {
    setCommandMode((prev) => (prev === 'RALLY_ALL' ? 'DEFAULT' : 'RALLY_ALL'));
    setBuildMode(StructureType.NONE);
    setTrapMode('NONE');
  }, []);

  const handleToggleDefendBase = useCallback(() => {
    if (typeof engineRef.current.toggleDefendBase === 'function') {
      engineRef.current.toggleDefendBase();
      setCommandMode('DEFAULT');
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleSetResourcePriority = useCallback((priority: ResourcePriority) => {
    if (typeof engineRef.current.setResourcePriority === 'function') {
      engineRef.current.setResourcePriority(priority);
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleToggleAttackMove = useCallback(() => {
    setCommandMode((prev) => (prev === 'ATTACK_MOVE' ? 'DEFAULT' : 'ATTACK_MOVE'));
  }, []);

  const handleClearCommandMode = useCallback(() => {
    setCommandMode('DEFAULT');
  }, []);

  const handleToggleUnitLegion = useCallback((unitId: string) => {
    const unit = engineRef.current.units.find((u) => u.id === unitId);
    if (unit && typeof engineRef.current.setUnitLegionMembership === 'function') {
      engineRef.current.setUnitLegionMembership(unitId, !unit.inLegion);
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleSelectTile = useCallback((tile: Tile | null) => {
    setSelectedUnitId(null);
    setSelectedStructure(null);
    setLegionMode(false);
    setSelectedTile(tile);
    setActiveDrawer(tile ? 'TILE' : 'NONE');
  }, []);

  const handleSelectStructure = useCallback((tile: Tile | null) => {
    setSelectedUnitId(null);
    setSelectedTile(null);
    setLegionMode(false);
    setSelectedStructure(tile);
    if (!tile) {
      setActiveDrawer('NONE');
    } else if (tile.structureType === StructureType.CASTLE) {
      if (tile.ownerId === PLAYER_ID) {
        const city = engineRef.current.getCityAt(tile.x, tile.y);
        if (city) {
          engineRef.current.selectCity(city.id);
          setStats({ ...engineRef.current.stats });
        }
      }
      setActiveDrawer('CASTLE');
    } else {
      setActiveDrawer('STRUCTURE');
    }
  }, []);

  const handleSetDrawer = useCallback((drawer: ActiveDrawer) => {
    if (
      drawer === 'CASTLE' ||
      drawer === 'UPGRADES' ||
      drawer === 'OPS' ||
      drawer === 'HEROES' ||
      drawer === 'NONE'
    ) {
      setSelectedUnitId(null);
      setSelectedTile(null);
      setSelectedStructure(null);
      setLegionMode(false);
      setCommandMode('DEFAULT');
    }
    setActiveDrawer(drawer);
  }, []);

  const handleStartGame = useCallback(() => {
    engineRef.current.stats.phase = GamePhase.PLACE_CASTLE;
    const center = hexToScreen(13, 30, 1);
    setCamera({ x: center.x, y: center.y, zoom: 1.5 });
    setStats({ ...engineRef.current.stats });
  }, []);

  const handleQuickPlaceCastle = useCallback(() => {
    if (engineRef.current.placePlayerCastle(13, 30)) {
      handleJumpTo(13, 30);
      setActiveDrawer('NONE');
      setStats({ ...engineRef.current.stats });
    }
  }, [handleJumpTo]);

  const handleRestart = useCallback(() => {
    engineRef.current.resetState(GamePhase.PLACE_CASTLE);
    setSelectedUnitId(null);
    setSelectedTile(null);
    setSelectedStructure(null);
    setLegionMode(false);
    setCommandMode('DEFAULT');
    setActiveDrawer('NONE');
    setBuildMode(StructureType.NONE);
    setTrapMode('NONE');
    setCamera(getInitialCamera());
    setStats({ ...engineRef.current.stats });
  }, []);

  const handleTrainUnit = useCallback((unitClass: UnitClass) => {
    if (engineRef.current.trainUnit(unitClass)) {
      setStats({ ...engineRef.current.stats });
    } else {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleResearchUpgrade = useCallback((id: UpgradeId) => {
    if (engineRef.current.researchUpgrade(id)) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleAutoMine = useCallback(() => {
    engineRef.current.sendIdleWorkersToAutoMine();
    setStats({ ...engineRef.current.stats });
  }, []);

  const handleCycleWorker = useCallback(() => {
    const workers = engineRef.current.units.filter(
      (u) => u.ownerId === PLAYER_ID && u.unitClass === UnitClass.WORKER
    );
    if (workers.length === 0) return;
    const idleFirst = workers.find((w) => w.action === UnitAction.IDLE);
    const currentIdx = workers.findIndex((w) => w.id === selectedUnitId);
    const chosen =
      idleFirst && idleFirst.id !== selectedUnitId
        ? idleFirst
        : workers[(currentIdx + 1) % workers.length];
    handleSelectUnit(chosen.id, false);
    handleJumpTo(chosen.x, chosen.y);
  }, [handleJumpTo, handleSelectUnit, selectedUnitId]);

  const handleUpgradeCastle = useCallback(() => {
    if (engineRef.current.upgradeCastle()) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleSelectCity = useCallback(
    (cityId: string) => {
      if (engineRef.current.selectCity(cityId)) {
        const city = engineRef.current.stats.cities?.find((c) => c.id === cityId);
        if (city) handleJumpTo(city.x, city.y);
        setStats({ ...engineRef.current.stats });
      }
    },
    [handleJumpTo]
  );

  const handleUpgradeCity = useCallback((cityId?: string) => {
    if (engineRef.current.upgradeCastle(cityId)) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleSetCityCharter = useCallback((cityId: string, charter: CityCharterId) => {
    if (engineRef.current.setCityCharter(cityId, charter)) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleFoundSecondCity = useCallback(() => {
    setCommandMode('DEFAULT');
    setTrapMode('NONE');
    setBuildMode(StructureType.CASTLE);
    setActiveDrawer('NONE');
  }, []);

  const handleSetLegionFormation = useCallback((groupId: number, formationId: LegionFormationId) => {
    if (engineRef.current.setLegionFormation(groupId, formationId)) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleReinforceLegion = useCallback((groupId: number) => {
    if (engineRef.current.reinforceLegion(groupId) > 0) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleUpgradePerimeter = useCallback((x: number, y: number) => {
    if (engineRef.current.upgradeTilePerimeter(x, y)) {
      const updated = engineRef.current.tiles[y * GRID_SIZE + x];
      if (updated) {
        setSelectedTile((prev) => (prev && prev.x === x && prev.y === y ? { ...updated } : prev));
        setSelectedStructure((prev) =>
          prev && prev.x === x && prev.y === y ? { ...updated } : prev
        );
      }
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleUpgradeTowerInsert = useCallback((x: number, y: number) => {
    if (engineRef.current.addOrUpgradeTowerInsert(x, y)) {
      const updated = engineRef.current.tiles[y * GRID_SIZE + x];
      if (updated) {
        setSelectedTile((prev) => (prev && prev.x === x && prev.y === y ? { ...updated } : prev));
        setSelectedStructure((prev) =>
          prev && prev.x === x && prev.y === y ? { ...updated } : prev
        );
      }
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleReinforceSettlement = useCallback(() => {
    if (typeof engineRef.current.reinforceAndRepairSettlement === 'function') {
      engineRef.current.reinforceAndRepairSettlement();
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleCounterAttackEast = useCallback(() => {
    if (typeof engineRef.current.launchCounterAttackEast === 'function') {
      engineRef.current.launchCounterAttackEast();
      setCommandMode('DEFAULT');
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleUpgradeCastleWindow = useCallback((slot: CastleWindowSlot) => {
    if (typeof engineRef.current.upgradeCastleWindow === 'function') {
      engineRef.current.upgradeCastleWindow(slot);
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleToggleGateLockdown = useCallback(() => {
    if (typeof engineRef.current.toggleGateLockdown === 'function') {
      engineRef.current.toggleGateLockdown();
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleToggleMilitiaWatch = useCallback(() => {
    if (typeof engineRef.current.toggleMilitiaWatch === 'function') {
      engineRef.current.toggleMilitiaWatch();
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleToggleCitadelBeacon = useCallback(() => {
    if (typeof engineRef.current.toggleCitadelBeacon === 'function') {
      engineRef.current.toggleCitadelBeacon();
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleUpgradeCastleWing = useCallback((wingId: CastleWingId) => {
    if (typeof engineRef.current.upgradeCastleWing === 'function') {
      engineRef.current.upgradeCastleWing(wingId);
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundFX.muted = next;
      return next;
    });
  }, []);

  const handleChooseDoctrine = useCallback((id: DoctrineId) => {
    if (engineRef.current.chooseDoctrine(id)) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleToggleTelemetry = useCallback(() => {
    engineRef.current.stats.showTelemetry = !engineRef.current.stats.showTelemetry;
    setStats({ ...engineRef.current.stats });
  }, []);

  const handleReplaceNode = useCallback((x?: number, y?: number) => {
    if (engineRef.current.replaceDepletedNode(x, y)) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleRecallWounded = useCallback(() => {
    if (engineRef.current.recallWoundedUnits() > 0) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleCycleVeteran = useCallback(() => {
    const vets = engineRef.current.units
      .filter(
        (u) =>
          u.ownerId === PLAYER_ID &&
          u.unitClass !== UnitClass.WORKER &&
          u.health > 0 &&
          (u.kills >= 2 || (u.lineageTier || 1) >= 2 || (u.veterancy || 0) >= 1)
      )
      .sort((a, b) => (b.lineageTier || 1) * 10 + b.kills - ((a.lineageTier || 1) * 10 + a.kills));
    if (vets.length === 0) return;
    const idx = veteranCycleIndex % vets.length;
    const chosen = vets[idx];
    setVeteranCycleIndex((idx + 1) % vets.length);
    handleSelectUnit(chosen.id, false);
    handleJumpTo(chosen.x, chosen.y);
  }, [handleJumpTo, handleSelectUnit, veteranCycleIndex]);

  const handleQueueForwardDepot = useCallback(
    (x?: number, y?: number) => {
      const pos = engineRef.current.queueForwardDepotNear(x, y);
      if (pos) {
        handleJumpTo(pos.x, pos.y);
      } else {
        if (x !== undefined && y !== undefined) handleJumpTo(x, y);
        setBuildMode(StructureType.STORAGE_DEPOT);
      }
      setStats({ ...engineRef.current.stats });
    },
    [handleJumpTo]
  );

  const handleTransmute = useCallback((kind: 'WOOD' | 'ORE') => {
    if (engineRef.current.transmuteResources(kind)) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleActivateOvercharge = useCallback(() => {
    if (engineRef.current.activateBastionOvercharge()) {
      setStats({ ...engineRef.current.stats });
    }
  }, []);

  const handleSaveGame = useCallback(() => {
    try {
      const payload = engineRef.current.serializeState();
      window.localStorage.setItem(SAVE_STORAGE_KEY, payload);
      setHasSavedGame(true);
      const hhmm = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      setSavedFlashText(`Saved ✓ ${hhmm}`);
      if (savedFlashTimerRef.current !== null) {
        window.clearTimeout(savedFlashTimerRef.current);
      }
      savedFlashTimerRef.current = window.setTimeout(() => {
        setSavedFlashText(null);
      }, 3000);
      engineRef.current.log('Campaign checkpoint saved.', '#38bdf8');
      soundFX.playCommand();
      setStats({ ...engineRef.current.stats });
    } catch {
      engineRef.current.log('Could not save checkpoint (storage full).', '#f87171');
    }
  }, []);

  const handleLoadGame = useCallback(() => {
    try {
      const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return;
      if (engineRef.current.loadSerializedState(raw)) {
        const keep = engineRef.current.stats.castlePos;
        if (keep) {
          handleJumpTo(keep.x, keep.y);
        }
        setSelectedUnitId(null);
        setSelectedTile(null);
        setSelectedStructure(null);
        setLegionMode(false);
        setCommandMode('DEFAULT');
        setActiveDrawer('NONE');
        setBuildMode(StructureType.NONE);
        setTrapMode('NONE');
        setStats({ ...engineRef.current.stats });
      }
    } catch {
      // Ignore corrupt save
    }
  }, [handleJumpTo]);

  useEffect(() => {
    const id = setInterval(() => {
      const s = engineRef.current.stats;
      if (s.phase === GamePhase.PLAYING && !s.gameOver && !s.victory) {
        try {
          window.localStorage.setItem(SAVE_STORAGE_KEY, engineRef.current.serializeState());
          setHasSavedGame(true);
        } catch {
          // Ignore quota issues
        }
      }
    }, 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const panStep = 40 / camera.zoom;
      if (e.key === 'Escape') {
        setBuildMode(StructureType.NONE);
        setTrapMode('NONE');
        if (commandMode === 'ATTACK_MOVE' || commandMode === 'RALLY_ALL') {
          setCommandMode('DEFAULT');
        } else {
          handleCloseDrawer();
        }
      } else if (e.key === 'f' || e.key === 'F' || e.key === 'x' || e.key === 'X') {
        if ((selectedUnit && selectedUnit.unitClass !== UnitClass.WORKER) || legionMode) {
          setCommandMode((prev) => (prev === 'ATTACK_MOVE' ? 'DEFAULT' : 'ATTACK_MOVE'));
        }
      } else if (e.key === 'r' || e.key === 'R') {
        if ((selectedUnit && selectedUnit.unitClass !== UnitClass.WORKER) || legionMode) {
          handleTriggerWarCry();
        }
      } else if (e.key === 'q' || e.key === 'Q') {
        handleTriggerHeroPower();
      } else if (e.key === '1' || e.key === '2' || e.key === '3') {
        handleSelectLegionGroup(Number(e.key), false);
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        setCamera((prev) => ({ ...prev, y: prev.y - panStep }));
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        setCamera((prev) => ({ ...prev, y: prev.y + panStep }));
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        setCamera((prev) => ({ ...prev, x: prev.x - panStep }));
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        setCamera((prev) => ({ ...prev, x: prev.x + panStep }));
      } else if (e.key === 'h' || e.key === 'H') {
        handleSelectHero(undefined, false);
      } else if (e.key === ' ') {
        e.preventDefault();
        const pos = engineRef.current.stats.castlePos;
        if (pos) handleJumpTo(pos.x, pos.y);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    camera.zoom,
    commandMode,
    handleCloseDrawer,
    handleJumpTo,
    handleSelectHero,
    handleSelectLegionGroup,
    handleTriggerHeroPower,
    handleTriggerWarCry,
    legionMode,
    selectedUnit,
  ]);

  return (
    <div className="relative w-full h-screen bg-[#060d18] overflow-hidden select-none">
      <GameCanvas
        engine={engineRef.current}
        selectedUnitId={selectedUnitId}
        legionMode={legionMode}
        commandMode={commandMode}
        onClearCommandMode={handleClearCommandMode}
        onSelectUnit={handleSelectUnit}
        onSelectTile={handleSelectTile}
        onSelectStructure={handleSelectStructure}
        onStatsUpdate={setStats}
        buildMode={buildMode}
        onBuildComplete={() => setBuildMode(StructureType.NONE)}
        trapMode={trapMode}
        onTrapComplete={() => setTrapMode('NONE')}
        showGrid={showGrid}
        camera={camera}
        setCamera={setCamera}
      />

      <HUD
        engine={engineRef.current}
        stats={stats}
        activeDrawer={activeDrawer}
        selectedUnit={selectedUnit}
        selectedTile={selectedTile}
        selectedStructure={selectedStructure}
        legionMode={legionMode}
        commandMode={commandMode}
        onSetDrawer={handleSetDrawer}
        onCloseDrawer={handleCloseDrawer}
        onSelectUnitPill={handleSelectUnitPill}
        onSelectLegion={handleSelectLegion}
        onSelectLegionGroup={handleSelectLegionGroup}
        onFormNewLegion={handleFormNewLegion}
        onAssignUnitLegionGroup={handleAssignUnitLegionGroup}
        onSelectHero={handleSelectHero}
        onSetHeroStance={handleSetHeroStance}
        onUseHeroScroll={handleUseHeroScroll}
        onResolvePendingRelic={handleResolvePendingRelic}
        onSendHeroTo={handleSendHeroTo}
        onRallyLegion={handleRallyLegion}
        onToggleLegionFormed={handleToggleLegionFormed}
        onToggleLegionAutoJoin={handleToggleLegionAutoJoin}
        onTriggerFocusVolley={handleTriggerFocusVolley}
        onTriggerWarCry={handleTriggerWarCry}
        onToggleAttackMove={handleToggleAttackMove}
        onToggleRallyAll={handleToggleRallyAll}
        onToggleDefendBase={handleToggleDefendBase}
        onSetResourcePriority={handleSetResourcePriority}
        onClearCommandMode={handleClearCommandMode}
        onToggleUnitLegion={handleToggleUnitLegion}
        onTrainUnit={handleTrainUnit}
        onResearchUpgrade={handleResearchUpgrade}
        onAutoMine={handleAutoMine}
        onCycleWorker={handleCycleWorker}
        onUpgradeCastle={handleUpgradeCastle}
        onUpgradePerimeter={handleUpgradePerimeter}
        onUpgradeTowerInsert={handleUpgradeTowerInsert}
        onReinforceSettlement={handleReinforceSettlement}
        onCounterAttackEast={handleCounterAttackEast}
        onUpgradeCastleWindow={handleUpgradeCastleWindow}
        onUpgradeCastleWing={handleUpgradeCastleWing}
        onToggleGateLockdown={handleToggleGateLockdown}
        onToggleMilitiaWatch={handleToggleMilitiaWatch}
        onToggleCitadelBeacon={handleToggleCitadelBeacon}
        onStartGame={handleStartGame}
        onQuickPlaceCastle={handleQuickPlaceCastle}
        onRestart={handleRestart}
        buildMode={buildMode}
        onSetBuildMode={(s) => {
          setCommandMode('DEFAULT');
          setTrapMode('NONE');
          setBuildMode(s);
        }}
        trapMode={trapMode}
        onSetTrapMode={(t) => {
          setCommandMode('DEFAULT');
          setBuildMode(StructureType.NONE);
          setTrapMode(t);
        }}
        showGrid={showGrid}
        onToggleGrid={() => setShowGrid((g) => !g)}
        muted={muted}
        onToggleMute={handleToggleMute}
        onZoomChange={handleZoomChange}
        onJumpTo={handleJumpTo}
        hasSavedGame={hasSavedGame}
        savedFlashText={savedFlashText}
        onSaveGame={handleSaveGame}
        onLoadGame={handleLoadGame}
        onChooseDoctrine={handleChooseDoctrine}
        onToggleTelemetry={handleToggleTelemetry}
        onReplaceNode={handleReplaceNode}
        onRecallWounded={handleRecallWounded}
        onCycleVeteran={handleCycleVeteran}
        onQueueForwardDepot={handleQueueForwardDepot}
        onTransmute={handleTransmute}
        onActivateOvercharge={handleActivateOvercharge}
        onSelectCity={handleSelectCity}
        onUpgradeCity={handleUpgradeCity}
        onSetCityCharter={handleSetCityCharter}
        onFoundSecondCity={handleFoundSecondCity}
        onBuyHero={handleBuyHero}
        onUpgradeHeroPower={handleUpgradeHeroPower}
        onUpgradeHeroTactic={handleUpgradeHeroTactic}
        onTriggerHeroPower={handleTriggerHeroPower}
        onSetLegionFormation={handleSetLegionFormation}
        onReinforceLegion={handleReinforceLegion}
      />
    </div>
  );
}

export default App;