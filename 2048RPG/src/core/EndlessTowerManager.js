// EndlessTowerManager.js: Phase 1 Core Engine for Endless Tower Mode (C-STORY-220)
import { Board } from './Board.js';
import { MoveEngine } from './MoveEngine.js';
import { Spawner } from './Spawner.js';
import { Tile } from './Tile.js';
import { BASE_STAT_TIERS, CHARACTER_SKILL_CONFIGS, TileType, getGameNow, getEditionStorageKey, readEditionStorageItem } from './Constants.js';

export const ENDLESS_GOLD_SPAWN_INTERVAL = 12;
export const ENDLESS_GOLD_SPAWN_VALUE = 4;
export const ENDLESS_MAX_BOSS_VALUE = 524288;
export const ENDLESS_DEFAULT_DAILY_LIMIT = 1;
export const ENDLESS_FINAL_LOCK_TIER_INDEX = 41; // Tier 42 (0-based 41): [256, 512, 1024], eliminates 128
export const ENDLESS_CHECKPOINT_INTERVAL = 300;

const ENDLESS_STORAGE_BASE = 'rpg2048_endless_tower_v1';
const ENDLESS_STORAGE_KEY = getEditionStorageKey(ENDLESS_STORAGE_BASE);

/**
 * Generates the monster wave specification for a 1-based wave index.
 * W1: [2], W2..W37: alternating normal & split from 4 up to 524288 split,
 * W38+: dual-boss endgame (524288 alternating normal/split + secondary monster from 128).
 */
export function getEndlessWaveConfig(wave) {
  const w = Math.max(1, Math.floor(Number(wave) || 1));
  if (w === 1) {
    return {
      wave: 1,
      isDualBoss: false,
      hasSplit: false,
      monsters: [{ value: 2, splitOnDeath: false }]
    };
  }
  if (w <= 37) {
    const exp = Math.floor(w / 2) + 1;
    const val = Math.pow(2, exp);
    const isSplit = w % 2 === 1;
    return {
      wave: w,
      isDualBoss: false,
      hasSplit: isSplit,
      monsters: [{
        value: val,
        splitOnDeath: isSplit,
        splitValue: isSplit ? Math.max(2, Math.floor(val / 2)) : 0,
        splitCount: isSplit ? 2 : 0
      }]
    };
  }
  // W38+: Dual-monster endgame with 524,288 cap + secondary monster climbing from 128
  const mainSplit = w % 2 === 1;
  const subOffset = w - 38;
  const subExp = Math.min(19, 7 + Math.floor(subOffset / 2)); // 2^7 = 128 up to 2^19 = 524288
  const subVal = Math.pow(2, subExp);
  const subSplit = subOffset % 2 === 1;
  return {
    wave: w,
    isDualBoss: true,
    hasSplit: mainSplit || subSplit,
    monsters: [
      {
        value: ENDLESS_MAX_BOSS_VALUE,
        splitOnDeath: mainSplit,
        splitValue: mainSplit ? Math.floor(ENDLESS_MAX_BOSS_VALUE / 2) : 0,
        splitCount: mainSplit ? 2 : 0
      },
      {
        value: subVal,
        splitOnDeath: subSplit,
        splitValue: subSplit ? Math.max(2, Math.floor(subVal / 2)) : 0,
        splitCount: subSplit ? 2 : 0
      }
    ]
  };
}

export class EndlessTowerManager {
  constructor(options = {}) {
    this.storageKey = options.storageKey || ENDLESS_STORAGE_KEY;
    this.checkpointInterval = Math.max(1, Number(options.checkpointInterval) || ENDLESS_CHECKPOINT_INTERVAL);
    this.board = new Board(5);
    this.moveEngine = new MoveEngine(this.board);
    this.spawner = new Spawner(this.board);

    this.dailyLimit = ENDLESS_DEFAULT_DAILY_LIMIT;
    this.unlimitedTestMode = true; // Default ON per spec so testing is unrestricted
    this.attemptsUsedToday = 0;
    this.lastAttemptDateKey = this._getTodayKey();
    this.clearedToday = false;
    this.bestWave = 0;
    this.bestSteps = 0;
    this._runStartBestWave = 0;
    this.lastRunSummary = null;
    this.totalRuns = 0;
    this.totalCheckpointCompletions = 0;
    this.checkpoint = null;

    this._resetRunState();
    this.loadProgress();
  }

  _getTodayKey() {
    const now = getGameNow();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  _syncDateRollover() {
    const today = this._getTodayKey();
    if (this.lastAttemptDateKey !== today) {
      this.lastAttemptDateKey = today;
      this.attemptsUsedToday = 0;
      this.clearedToday = false;
      this.saveProgress();
    }
  }

  _resetRunState() {
    this.isRunActive = false;
    this.isGameOver = false;
    this.currentWave = 1;
    this.stepsUsed = 0;
    this.goldStepsCounter = 0;
    this.techTierIndex = 0;
    this.techLocked = false;
    this.goldEarned = 0;
    this.monstersKilled = 0;
    this.nextEquipmentValue = 2;
    this.items = { undo: 1, hammer: 1, snipe: 1 };
    this.history = [];
    this.lastUpgradeEvent = null;
    this.lastSupplyItem = null;
    this.pendingCheckpointPrompt = false;
    this.checkpointStage = 0;
    this.skillCharge = 0;
    this.heroClassId = 'warrior';
    this.heroSkillLevel = 0;
    this.elapsedMs = 0;
    this._activeTimerStartMs = null;
  }

  startActiveTimer(nowMs = Date.now()) {
    if (this.isRunActive && !this.isGameOver && !this.pendingCheckpointPrompt && this._activeTimerStartMs === null) {
      this._activeTimerStartMs = nowMs;
    }
  }

  pauseActiveTimer(nowMs = Date.now()) {
    if (this._activeTimerStartMs !== null) {
      this.elapsedMs += Math.max(0, nowMs - this._activeTimerStartMs);
      this._activeTimerStartMs = null;
    }
  }

  getElapsedMs(nowMs = Date.now()) {
    const runningDelta = this._activeTimerStartMs !== null
      ? Math.max(0, nowMs - this._activeTimerStartMs)
      : 0;
    return this.elapsedMs + runningDelta;
  }

  setHeroProfile(classId = 'warrior', skillLevel = 0) {
    this.heroClassId = classId || 'warrior';
    this.heroSkillLevel = Number(skillLevel) || 0;
  }

  _inBounds(r, c) {
    return r >= 0 && r < this.board.size && c >= 0 && c < this.board.size;
  }

  canEffectivelyPassiveRescue(classId = this.heroClassId) {
    const hero = this.board.getHero();
    if (!hero) return false;
    if (classId === 'warrior') {
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      return dirs.some(([dr, dc]) => {
        const nr = hero.r + dr;
        const nc = hero.c + dc;
        if (!this._inBounds(nr, nc)) return false;
        const t = this.board.getTile(nr, nc);
        return !!(t && (t.isEquipment() || t.isGold()));
      });
    }
    if (classId === 'merchant') {
      for (let r = 0; r < this.board.size; r++) {
        for (let c = 0; c < this.board.size; c++) {
          const t = this.board.getTile(r, c);
          if (t && (t.isGold() || t.isEquipment())) return true;
        }
      }
    }
    return false;
  }

  loadProgress() {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = this.storageKey === ENDLESS_STORAGE_KEY
        ? readEditionStorageItem(ENDLESS_STORAGE_BASE)
        : localStorage.getItem(this.storageKey);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.unlimitedTestMode === 'boolean') this.unlimitedTestMode = data.unlimitedTestMode;
      if (typeof data.attemptsUsedToday === 'number') this.attemptsUsedToday = data.attemptsUsedToday;
      if (typeof data.lastAttemptDateKey === 'string') this.lastAttemptDateKey = data.lastAttemptDateKey;
      if (typeof data.clearedToday === 'boolean') this.clearedToday = data.clearedToday;
      if (typeof data.bestWave === 'number') this.bestWave = data.bestWave;
      if (typeof data.bestSteps === 'number') this.bestSteps = data.bestSteps;
      if (typeof data.totalRuns === 'number') this.totalRuns = data.totalRuns;
      if (typeof data.totalCheckpointCompletions === 'number') this.totalCheckpointCompletions = data.totalCheckpointCompletions;
      if (data.checkpoint && Array.isArray(data.checkpoint.tiles)) this.checkpoint = data.checkpoint;
      this._syncDateRollover();
    } catch (_) {
      // Ignore malformed storage
    }
  }

  saveProgress() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(this.storageKey, JSON.stringify({
        unlimitedTestMode: this.unlimitedTestMode,
        attemptsUsedToday: this.attemptsUsedToday,
        lastAttemptDateKey: this.lastAttemptDateKey,
        clearedToday: this.clearedToday,
        bestWave: this.bestWave,
        bestSteps: this.bestSteps,
        totalRuns: this.totalRuns,
        totalCheckpointCompletions: this.totalCheckpointCompletions,
        checkpoint: this.checkpoint
      }));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  setUnlimitedTestMode(enabled) {
    this.unlimitedTestMode = !!enabled;
    this.saveProgress();
  }

  getStatus() {
    this._syncDateRollover();
    const remainingAttempts = Math.max(0, this.dailyLimit - this.attemptsUsedToday);
    const tierCfg = BASE_STAT_TIERS[this.techTierIndex] || BASE_STAT_TIERS[0];
    return {
      todayKey: this.lastAttemptDateKey,
      dailyLimit: this.dailyLimit,
      attemptsUsedToday: this.attemptsUsedToday,
      remainingAttempts,
      unlimitedTestMode: this.unlimitedTestMode,
      isClearedToday: !this.unlimitedTestMode && this.clearedToday && remainingAttempts <= 0,
      bestWave: this.bestWave,
      bestSteps: this.bestSteps,
      totalRuns: this.totalRuns,
      currentWave: this.currentWave,
      stepsUsed: this.stepsUsed,
      techTier: tierCfg,
      techLocked: this.techLocked,
      hasCheckpoint: !!this.checkpoint,
      checkpoint: this.checkpoint,
      pendingCheckpointPrompt: this.pendingCheckpointPrompt,
      checkpointStage: this.checkpointStage,
      totalCheckpointCompletions: this.totalCheckpointCompletions
    };
  }

  getCurrentTechTier() {
    return BASE_STAT_TIERS[this.techTierIndex] || BASE_STAT_TIERS[0];
  }

  startRun() {
    this._syncDateRollover();
    if (!this.unlimitedTestMode && this.attemptsUsedToday >= this.dailyLimit) {
      return { success: false, reason: '今日無限塔挑戰次數已用畢，請明日再戰！' };
    }

    this._preRunSnapshot = {
      attemptsUsedToday: this.attemptsUsedToday,
      clearedToday: this.clearedToday,
      bestWave: this.bestWave,
      bestSteps: this.bestSteps,
      totalRuns: this.totalRuns,
      totalCheckpointCompletions: this.totalCheckpointCompletions,
      checkpoint: this.checkpoint ? JSON.parse(JSON.stringify(this.checkpoint)) : null
    };

    this._runStartBestWave = this.bestWave || 0;
    this.lastRunSummary = null;
    this._resetRunState();
    this.board.clear();
    this.isRunActive = true;
    this.startActiveTimer();
    if (!this.unlimitedTestMode) {
      this.attemptsUsedToday += 1;
    }
    this.totalRuns += 1;
    this.saveProgress();

    // Fair start: Hero = 2, Wave 1 monster = 2, plus 2 starter gear tiles
    this.spawner.spawnHero(2, { r: 4, c: 2 });
    this._spawnWaveMonsters(1);
    this.spawner.spawnEquipment(2);
    this.spawner.spawnEquipment(2);
    this.nextEquipmentValue = this.spawner.calculateTurnEquipmentValue(this.getCurrentTechTier());

    return {
      success: true,
      wave: this.currentWave,
      techTier: this.getCurrentTechTier()
    };
  }

  _spawnWaveMonsters(wave) {
    const cfg = getEndlessWaveConfig(wave);
    const spawned = [];
    for (const mSpec of cfg.monsters) {
      const cell = this._findSpawnCellPreferEmpty();
      if (!cell) break;
      const tile = this.spawner.spawnMonster(mSpec.value, cell, {
        splitOnDeath: !!mSpec.splitOnDeath,
        splitValue: mSpec.splitValue || 0,
        splitCount: mSpec.splitCount || 0
      });
      spawned.push(tile);
    }
    return spawned;
  }

  _findSpawnCellPreferEmpty() {
    const empty = this.board.getEmptyCells();
    if (empty.length > 0) {
      return empty[Math.floor(Math.random() * empty.length)];
    }
    return this._findSmallestTileCell(TileType.EQUIPMENT) || this._findSmallestTileCell(TileType.GOLD);
  }

  _findSmallestTileCell(tileType) {
    let best = null;
    for (let r = 0; r < this.board.size; r++) {
      for (let c = 0; c < this.board.size; c++) {
        const t = this.board.getTile(r, c);
        if (t && t.type === tileType) {
          if (!best || t.value < best.value) {
            best = { r, c, value: t.value };
          }
        }
      }
    }
    return best ? { r: best.r, c: best.c } : null;
  }

  /**
   * Anti-deadlock split spawning: when empty cells are insufficient,
   * replaces the smallest equipment tile (then gold) instead of causing instant board lock.
   */
  _spawnSplitChildren(slainMonster) {
    if (!slainMonster || !slainMonster.splitOnDeath) return [];
    const count = slainMonster.splitCount || 2;
    const val = slainMonster.splitValue || Math.max(2, Math.floor(slainMonster.value / 2));
    const spawned = [];
    for (let i = 0; i < count; i++) {
      const target = this._findSpawnCellPreferEmpty();
      if (target) {
        const child = this.spawner.spawnMonster(val, target, { splitOnDeath: false });
        spawned.push(child);
      }
    }
    return spawned;
  }

  /**
   * Advances blacksmith tech tier by 1 per cleared wave until endgame lock.
   * Major breakthroughs convert all eliminated equipment tiles 1:1 into gold tiles.
   */
  _advanceTechTierAfterWave(clearedWave) {
    if (this.techLocked) return null;
    const prevTier = this.getCurrentTechTier();
    if (this.techTierIndex >= BASE_STAT_TIERS.length - 1) {
      this.techLocked = true;
      return null;
    }

    this.techTierIndex += 1;
    const nextTier = this.getCurrentTechTier();
    let upgradeEvent = null;

    if (nextTier.isMajor) {
      const eliminatedVal = prevTier.baseRange[0];
      const convertedTiles = [];
      for (let r = 0; r < this.board.size; r++) {
        for (let c = 0; c < this.board.size; c++) {
          const t = this.board.getTile(r, c);
          if (t && t.isEquipment() && t.value <= eliminatedVal) {
            this.board.setTile(r, c, new Tile(t.value, TileType.GOLD, r, c));
            convertedTiles.push({ r, c, value: t.value });
          }
        }
      }
      upgradeEvent = {
        tier: nextTier.tier,
        tierName: nextTier.name,
        eliminatedVal,
        fromRange: prevTier.baseRange.slice(),
        toRange: nextTier.baseRange.slice(),
        convertedTiles
      };
      // Lock tech after completing the final allowed elimination inside 524,288+ endgame
      if (clearedWave >= 36 || this.techTierIndex >= ENDLESS_FINAL_LOCK_TIER_INDEX) {
        if (this.techTierIndex >= ENDLESS_FINAL_LOCK_TIER_INDEX) {
          this.techLocked = true;
        }
      }
    }

    return upgradeEvent;
  }

  _grantRandomSupplyItem() {
    const keys = ['undo', 'hammer', 'snipe'];
    const picked = keys[Math.floor(Math.random() * keys.length)];
    this.items[picked] = (this.items[picked] || 0) + 1;
    return picked;
  }

  performMove(dir, options = {}) {
    if (!this.isRunActive || this.isGameOver) return { moved: false };
    if (this.pendingCheckpointPrompt) {
      return { moved: false, blockedByCheckpoint: true, checkpointStage: this.checkpointStage };
    }
    const normalizedDir = typeof dir === 'string' ? dir.toUpperCase() : dir;

    const snapshot = this._captureHistorySnapshot();
    const res = this.moveEngine.move(normalizedDir);
    if (!res || !res.moved) return { moved: false };

    this.history.push(snapshot);
    if (this.history.length > 20) this.history.shift();

    this.stepsUsed += 1;
    this.goldStepsCounter += 1;
    this.skillCharge += 10 + (res.merges || 0) * 15 + (res.kills || 0) * 25;
    if (res.goldEarned > 0) this.goldEarned += res.goldEarned;
    if (res.kills > 0) this.monstersKilled += res.kills;

    // Handle slain split monsters (with anti-deadlock equipment replacement)
    const splitChildren = [];
    if (res.slainMonsters && res.slainMonsters.length > 0) {
      for (const m of res.slainMonsters) {
        if (m.splitOnDeath) {
          splitChildren.push(...this._spawnSplitChildren(m));
        }
      }
    }

    // Single-tile natural spawn (aligned with Main Stage): gold turn spawns ONLY gold; otherwise spawn equipment
    let goldTileSpawned = null;
    if (this.goldStepsCounter >= ENDLESS_GOLD_SPAWN_INTERVAL) {
      this.goldStepsCounter = 0;
      goldTileSpawned = this.spawner.spawnGold(ENDLESS_GOLD_SPAWN_VALUE, null, {
        direction: normalizedDir,
        movedLines: res.movedLines,
      });
    } else {
      this.spawner.spawnEquipment(this.nextEquipmentValue, null, {
        direction: normalizedDir,
        movedLines: res.movedLines,
      });
    }

    // Wave clear -> advance tech tier, grant split-wave item supply, spawn next wave
    let waveCleared = false;
    let upgradeEvent = null;
    let suppliedItem = null;
    if (this.board.getMonsters().length === 0) {
      waveCleared = true;
      const clearedWave = this.currentWave;
      const clearedCfg = getEndlessWaveConfig(clearedWave);
      if (clearedCfg.hasSplit) {
        suppliedItem = this._grantRandomSupplyItem();
      }
      upgradeEvent = this._advanceTechTierAfterWave(clearedWave);
      this.currentWave += 1;
      this._spawnWaveMonsters(this.currentWave);
    }

    this.lastUpgradeEvent = upgradeEvent;
    this.lastSupplyItem = suppliedItem;
    this.nextEquipmentValue = this.spawner.calculateTurnEquipmentValue(this.getCurrentTechTier());

    if (this.currentWave > this.bestWave) this.bestWave = this.currentWave;
    if (this.stepsUsed > this.bestSteps) this.bestSteps = this.stepsUsed;

    const classId = (options && options.classId) || this.heroClassId || 'warrior';
    const skillLevel = (options && options.skillLevel !== undefined) ? options.skillLevel : (this.heroSkillLevel || 0);
    let autoRescue = false;
    let skillVfx = null;

    if (!this.moveEngine.canMove()) {
      const skillCfg = CHARACTER_SKILL_CONFIGS[classId];
      const skSt = this.getSkillState(classId, skillLevel);
      if (skSt.ready && skillCfg && skillCfg.passiveRescue && this.canEffectivelyPassiveRescue(classId)) {
        const rescueRes = this.castSkill(classId, skillLevel);
        if (rescueRes && rescueRes.success) {
          autoRescue = true;
          skillVfx = rescueRes.skillVfx || null;
          if (rescueRes.upgradeEvent) upgradeEvent = rescueRes.upgradeEvent;
          if (rescueRes.suppliedItem) suppliedItem = rescueRes.suppliedItem;
        }
      }
    }

    const deadlocked = !this.canMakeAnyMove();
    let checkpointTriggered = false;
    let sweptGoldOnFinish = 0;
    if (deadlocked) {
      const finishRes = this.finishRun('💀 盤面已無可行步數，挑戰結束');
      sweptGoldOnFinish = finishRes.boardGoldSwept || 0;
    } else {
      if (this.stepsUsed > 0 && this.stepsUsed % this.checkpointInterval === 0) {
        this.pendingCheckpointPrompt = true;
        this.checkpointStage = 1;
        checkpointTriggered = true;
        this.pauseActiveTimer();
      }
      this.saveProgress();
    }

    return {
      moved: true,
      moves: res.moves || [],
      vfxEvents: res.vfxEvents || [],
      stepsUsed: this.stepsUsed,
      currentWave: this.currentWave,
      waveCleared,
      splitChildren,
      goldTileSpawned,
      upgradeEvent,
      suppliedItem,
      autoRescue,
      skillVfx,
      goldEarned: (res.goldEarned || 0) + sweptGoldOnFinish,
      gameOver: this.isGameOver,
      checkpointTriggered,
      checkpointSteps: checkpointTriggered ? this.stepsUsed : 0
    };
  }

  hasCheckpoint() {
    return !!(this.checkpoint && Array.isArray(this.checkpoint.tiles));
  }

  resolveCheckpointSave(shouldSave) {
    if (!this.pendingCheckpointPrompt || this.checkpointStage !== 1) {
      return { success: false };
    }
    if (shouldSave) {
      this.pauseActiveTimer();
      const snap = this._captureHistorySnapshot();
      snap.savedAt = Date.now();
      this.checkpoint = snap; // Overwrite single checkpoint slot
      if (this.currentWave > this.bestWave) this.bestWave = this.currentWave;
      if (this.stepsUsed > this.bestSteps) this.bestSteps = this.stepsUsed;
      this.saveProgress();
    }
    this.checkpointStage = 2;
    return {
      success: true,
      saved: !!shouldSave,
      checkpointStage: this.checkpointStage,
      hasCheckpoint: this.hasCheckpoint()
    };
  }

  resolveCheckpointExit(shouldExit) {
    if (!this.pendingCheckpointPrompt || this.checkpointStage !== 2) {
      return { success: false };
    }
    this.pendingCheckpointPrompt = false;
    this.checkpointStage = 0;

    if (shouldExit) {
      this.pauseActiveTimer();
      this.isRunActive = false;
      this.isGameOver = false;
      this.totalCheckpointCompletions += 1;
      if (this.currentWave > this.bestWave) this.bestWave = this.currentWave;
      if (this.stepsUsed > this.bestSteps) this.bestSteps = this.stepsUsed;
      if (!this.unlimitedTestMode) {
        this.clearedToday = true;
      }
      this.saveProgress();
      return {
        success: true,
        exited: true,
        completedRunForQuest: true,
        hasCheckpoint: this.hasCheckpoint()
      };
    }

    this.startActiveTimer();
    this.saveProgress();
    return {
      success: true,
      exited: false,
      completedRunForQuest: false,
      hasCheckpoint: this.hasCheckpoint()
    };
  }

  resumeFromCheckpoint() {
    if (!this.hasCheckpoint()) {
      return { success: false, reason: '目前無可接續的進度紀錄' };
    }
    this._preRunSnapshot = {
      attemptsUsedToday: this.attemptsUsedToday,
      clearedToday: this.clearedToday,
      bestWave: this.bestWave,
      bestSteps: this.bestSteps,
      totalRuns: this.totalRuns,
      totalCheckpointCompletions: this.totalCheckpointCompletions,
      checkpoint: this.checkpoint ? JSON.parse(JSON.stringify(this.checkpoint)) : null
    };
    const snap = this.checkpoint;
    this._runStartBestWave = this.bestWave || 0;
    this.lastRunSummary = null;
    this._resetRunState();
    this.board.clear();
    for (const t of snap.tiles) {
      const tile = new Tile(t.value, t.type, t.r, t.c, {
        splitOnDeath: !!t.splitOnDeath,
        splitValue: t.splitValue || 0,
        splitCount: t.splitCount || 0
      });
      this.board.setTile(t.r, t.c, tile);
    }
    this.currentWave = snap.currentWave || 1;
    this.stepsUsed = snap.stepsUsed || 0;
    this.goldStepsCounter = snap.goldStepsCounter || 0;
    this.techTierIndex = snap.techTierIndex || 0;
    this.techLocked = !!snap.techLocked;
    this.goldEarned = snap.goldEarned || 0;
    this.monstersKilled = snap.monstersKilled || 0;
    this.nextEquipmentValue = snap.nextEquipmentValue || 2;
    this.items = snap.items ? { ...snap.items } : { undo: 1, hammer: 1, snipe: 1 };
    this.skillCharge = snap.skillCharge || 0;
    this.elapsedMs = Math.max(0, Number(snap.elapsedMs) || 0);
    this.isRunActive = true;
    this.isGameOver = false;
    this.startActiveTimer();
    this.saveProgress();
    return {
      success: true,
      wave: this.currentWave,
      stepsUsed: this.stepsUsed
    };
  }

  restartFromBeginning() {
    this.checkpoint = null;
    this.saveProgress();
    return this.startRun();
  }

  cashOutGoldAt(r, c) {
    if (!this.isRunActive || this.isGameOver) return { success: false };
    const t = this.board.getTile(r, c);
    if (!t || !t.isGold()) return { success: false };
    this.board.removeTile(r, c);
    this.goldEarned += t.value;
    this.saveProgress();
    return { success: true, goldEarned: t.value };
  }

  canMakeAnyMove() {
    if (this.board.getEmptyCells().length > 0) return true;
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1]
    ];
    for (let r = 0; r < this.board.size; r++) {
      for (let c = 0; c < this.board.size; c++) {
        const t = this.board.getTile(r, c);
        if (!t) return true;
        if (t.isGold()) return true; // Tap to cash out frees a space
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (!this._inBounds(nr, nc)) continue;
          const nt = this.board.getTile(nr, nc);
          if (!nt) return true;
          if (t.type === nt.type && t.value === nt.value) return true;
          if (t.isHero() && nt.isEquipment() && t.value === nt.value) return true;
          if (t.isHero() && nt.isMonster() && t.value >= nt.value) return true;
        }
      }
    }
    return false;
  }

  _captureHistorySnapshot() {
    const tiles = [];
    for (let r = 0; r < this.board.size; r++) {
      for (let c = 0; c < this.board.size; c++) {
        const t = this.board.getTile(r, c);
        if (t) {
          tiles.push({
            r, c,
            type: t.type,
            value: t.value,
            splitOnDeath: !!t.splitOnDeath,
            splitValue: t.splitValue || 0,
            splitCount: t.splitCount || 0
          });
        }
      }
    }
    return {
      tiles,
      currentWave: this.currentWave,
      stepsUsed: this.stepsUsed,
      goldStepsCounter: this.goldStepsCounter,
      techTierIndex: this.techTierIndex,
      techLocked: this.techLocked,
      goldEarned: this.goldEarned,
      monstersKilled: this.monstersKilled,
      nextEquipmentValue: this.nextEquipmentValue,
      items: { ...this.items },
      skillCharge: this.skillCharge,
      elapsedMs: this.getElapsedMs()
    };
  }

  getSkillState(classId = 'warrior', skillLevel = 0) {
    const cfg = CHARACTER_SKILL_CONFIGS[classId] || CHARACTER_SKILL_CONFIGS.warrior;
    const lvl = Math.max(0, Math.min((cfg.cooldowns || [500]).length - 1, Number(skillLevel) || 0));
    const maxCharge = (cfg.cooldowns && cfg.cooldowns[lvl]) || 500;
    const charge = Math.min(maxCharge, this.skillCharge);
    return {
      classId: cfg.id,
      skillName: cfg.skillName,
      avatar: cfg.avatar,
      charge,
      maxCharge,
      ready: charge >= maxCharge
    };
  }

  _handlePostActionWaveClear() {
    let waveCleared = false;
    let upgradeEvent = null;
    let suppliedItem = null;
    if (this.board.getMonsters().length === 0) {
      waveCleared = true;
      const clearedWave = this.currentWave;
      const clearedCfg = getEndlessWaveConfig(clearedWave);
      if (clearedCfg.hasSplit) {
        suppliedItem = this._grantRandomSupplyItem();
      }
      upgradeEvent = this._advanceTechTierAfterWave(clearedWave);
      this.currentWave += 1;
      this._spawnWaveMonsters(this.currentWave);
      this.nextEquipmentValue = this.spawner.calculateTurnEquipmentValue(this.getCurrentTechTier());
    }
    this.lastUpgradeEvent = upgradeEvent;
    this.lastSupplyItem = suppliedItem;
    if (this.currentWave > this.bestWave) this.bestWave = this.currentWave;
    return { waveCleared, upgradeEvent, suppliedItem };
  }

  castSkill(classId = 'warrior', skillLevel = 0) {
    if (!this.isRunActive || this.isGameOver || this.pendingCheckpointPrompt) {
      return { success: false, reason: '目前無法施放技能' };
    }
    const st = this.getSkillState(classId, skillLevel);
    if (!st.ready) return { success: false, reason: '技能充能尚未就緒' };

    const hero = this.board.getHero();
    if (!hero) return { success: false, reason: '找不到英雄' };

    let affected = 0;
    const targetCoords = [];
    let targetMonster = null;
    if (st.classId === 'archer') {
      const monsters = this.board.getMonsters();
      if (monsters.length === 0) return { success: false, reason: '場上沒有魔物' };
      monsters.sort((a, b) => b.value - a.value);
      const target = monsters[0];
      targetMonster = { r: target.r, c: target.c };
      if (target.value <= 2) {
        this.board.removeTile(target.r, target.c);
        this.monstersKilled += 1;
        if (target.splitOnDeath) this._spawnSplitChildren(target);
      } else {
        const newVal = Math.max(2, Math.floor(target.value / 2));
        target.value = newVal;
        if (target.splitOnDeath) {
          if (newVal <= 2) {
            target.splitOnDeath = false;
            target.splitValue = 0;
          } else if (target.splitValue > 0) {
            target.splitValue = Math.max(2, Math.floor(target.splitValue / 2));
          }
        }
      }
      affected = 1;
    } else if (st.classId === 'merchant') {
      for (let r = 0; r < this.board.size; r++) {
        for (let c = 0; c < this.board.size; c++) {
          const t = this.board.getTile(r, c);
          if (t && t.isGold()) {
            this.goldEarned += t.value;
            this.board.removeTile(r, c);
            targetCoords.push({ r, c });
            affected++;
          }
        }
      }
      if (affected === 0) {
        // Fallback: convert smallest equipment tile to gold
        const eqCell = this._findSmallestTileCell(TileType.EQUIPMENT);
        if (eqCell) {
          const eq = this.board.getTile(eqCell.r, eqCell.c);
          this.board.setTile(eqCell.r, eqCell.c, new Tile(eq.value, TileType.GOLD, eqCell.r, eqCell.c));
          targetCoords.push({ r: eqCell.r, c: eqCell.c });
          affected = 1;
        }
      }
    } else {
      // Warrior: shatter non-monster tiles in 4 orthogonal neighbors around Hero
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (const [dr, dc] of dirs) {
        const nr = hero.r + dr;
        const nc = hero.c + dc;
        if (!this._inBounds(nr, nc)) continue;
        const t = this.board.getTile(nr, nc);
        if (t && (t.isEquipment() || t.isGold())) {
          if (t.isGold()) this.goldEarned += t.value;
          this.board.removeTile(nr, nc);
          targetCoords.push({ r: nr, c: nc });
          affected++;
        }
      }
    }

    this.skillCharge = 0;
    const waveRes = this._handlePostActionWaveClear();
    this.saveProgress();
    return {
      success: true,
      classId: st.classId,
      affected,
      skillVfx: {
        classId: st.classId,
        heroR: hero.r,
        heroC: hero.c,
        targetCoords,
        targetMonster
      },
      ...waveRes
    };
  }

  isNextSpawnGold() {
    return this.goldStepsCounter >= ENDLESS_GOLD_SPAWN_INTERVAL - 1;
  }

  useUndo() {
    if (!this.isRunActive || this.isGameOver || this.pendingCheckpointPrompt) return { success: false };
    if ((this.items.undo || 0) <= 0 || this.history.length === 0) return { success: false };
    const snap = this.history.pop();
    this.items.undo -= 1;
    this.board.clear();
    for (const t of snap.tiles) {
      this.board.setTile(t.r, t.c, new Tile(t.value, t.type, t.r, t.c, {
        splitOnDeath: !!t.splitOnDeath,
        splitValue: t.splitValue || 0,
        splitCount: t.splitCount || 0
      }));
    }
    this.currentWave = snap.currentWave;
    this.stepsUsed = snap.stepsUsed;
    this.goldStepsCounter = snap.goldStepsCounter;
    this.techTierIndex = snap.techTierIndex;
    this.techLocked = snap.techLocked;
    this.goldEarned = snap.goldEarned;
    this.monstersKilled = snap.monstersKilled;
    this.nextEquipmentValue = snap.nextEquipmentValue;
    this.skillCharge = snap.skillCharge || 0;
    this.saveProgress();
    return { success: true };
  }

  useHammer(r, c) {
    if (!this.isRunActive || this.isGameOver || this.pendingCheckpointPrompt) return { success: false };
    if ((this.items.hammer || 0) <= 0) return { success: false };
    const t = this.board.getTile(r, c);
    if (!t || t.isHero()) return { success: false };
    this.items.hammer -= 1;
    this.board.removeTile(r, c);
    if (t.isMonster()) {
      this.monstersKilled += 1;
      if (t.splitOnDeath) this._spawnSplitChildren(t);
    }
    const waveRes = this._handlePostActionWaveClear();
    this.saveProgress();
    return { success: true, ...waveRes };
  }

  useSnipe(r, c) {
    if (!this.isRunActive || this.isGameOver || this.pendingCheckpointPrompt) return { success: false };
    if ((this.items.snipe || 0) <= 0) return { success: false };
    const t = this.board.getTile(r, c);
    const hero = this.board.getHero();
    if (!t || !t.isMonster() || !hero || t.value >= hero.value) return { success: false };
    this.items.snipe -= 1;
    this.board.removeTile(r, c);
    this.monstersKilled += 1;
    if (t.splitOnDeath) this._spawnSplitChildren(t);
    const waveRes = this._handlePostActionWaveClear();
    this.saveProgress();
    return { success: true, ...waveRes };
  }

  abandonRun() {
    if (!this.isRunActive && !this.isGameOver) return { abandoned: false, goldToRollback: 0 };
    const goldToRollback = this.goldEarned || 0;
    this.pauseActiveTimer();
    this.elapsedMs = 0;
    this.isRunActive = false;
    this.isGameOver = false;
    this.pendingCheckpointPrompt = false;
    this.checkpointStage = 0;
    if (this._preRunSnapshot) {
      this.attemptsUsedToday = this._preRunSnapshot.attemptsUsedToday;
      this.clearedToday = this._preRunSnapshot.clearedToday;
      this.bestWave = this._preRunSnapshot.bestWave;
      this.bestSteps = this._preRunSnapshot.bestSteps;
      this.totalRuns = this._preRunSnapshot.totalRuns;
      this.totalCheckpointCompletions = this._preRunSnapshot.totalCheckpointCompletions;
      this.checkpoint = this._preRunSnapshot.checkpoint;
      this._preRunSnapshot = null;
    }
    this.goldEarned = 0;
    this.saveProgress();
    return { abandoned: true, goldToRollback };
  }

  finishRun(reason = '挑戰結束') {
    this.pauseActiveTimer();
    this.isRunActive = false;
    this.isGameOver = true;
    this.pendingCheckpointPrompt = false;
    this.checkpointStage = 0;
    this.checkpoint = null; // Defeat clears checkpoint so player cannot S/L farm
    if (!this.unlimitedTestMode) {
      this.clearedToday = true;
    }

    // Sweep remaining board gold tiles 1:1 (combat-earned only, no clear bonus)
    let boardGoldSwept = 0;
    for (let r = 0; r < this.board.size; r++) {
      for (let c = 0; c < this.board.size; c++) {
        const t = this.board.getTile(r, c);
        if (t && t.isGold()) {
          boardGoldSwept += t.value;
          this.board.setTile(r, c, null);
        }
      }
    }
    this.goldEarned = (this.goldEarned || 0) + boardGoldSwept;

    const prevBestWave = typeof this._runStartBestWave === 'number' ? this._runStartBestWave : this.bestWave;
    if (this.currentWave > this.bestWave) this.bestWave = this.currentWave;
    if (this.stepsUsed > this.bestSteps) this.bestSteps = this.stepsUsed;
    const isNewRecord = this.currentWave > prevBestWave;
    this.saveProgress();

    this.lastRunSummary = {
      reason,
      wave: this.currentWave,
      stepsUsed: this.stepsUsed,
      goldEarned: this.goldEarned,
      boardGoldSwept,
      prevBestWave,
      bestWave: this.bestWave,
      isNewRecord,
      elapsedMs: this.elapsedMs
    };
    return this.lastRunSummary;
  }
}
