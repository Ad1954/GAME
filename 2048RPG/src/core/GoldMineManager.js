// GoldMineManager.js: 5x5 Gold Mine (Mode 6 Dynamic Tiered Spawning) + Daily 2-Attempt Limit (C-STORY-192)
// Strictly edition-isolated via getEditionStorageKey() and aligned with C-LAB-15 calibrated tiers.

import { Board } from './Board.js';
import { TileType, getEditionStorageKey, getGameNow } from './Constants.js';
import { getTodayDateKey } from './DailyChallengeManager.js';

export const GOLD_MINE_DAILY_LIMIT = 1;
export const GOLD_MINE_UNLOCK_STAGE = 20; // Unlocks upon reaching Stage 20
export const GOLD_MINE_MAX_STEPS = 100;

const STORAGE_KEY_BASE = 'rpg_2048_gold_mine_v1';
const TILE_TIERS = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];

export const GOLD_MINE_STAGE_TIERS = [
  { id: 's20',  minStage: 20,  maxStage: 49,   label: 'Stage 20~49',   tileCount: 16, startSum: 320,  dist: { 2: 0, 4: 4, 8: 4, 16: 3, 32: 3, 64: 2, 128: 0, 256: 0, 512: 0, 1024: 0 } },
  { id: 's50',  minStage: 50,  maxStage: 99,   label: 'Stage 50~99',   tileCount: 18, startSum: 1136, dist: { 2: 0, 4: 2, 8: 3, 16: 3, 32: 3, 64: 3, 128: 2, 256: 2, 512: 0, 1024: 0 } },
  { id: 's100', minStage: 100, maxStage: 149,  label: 'Stage 100~149', tileCount: 19, startSum: 1384, dist: { 2: 0, 4: 2, 8: 2, 16: 3, 32: 3, 64: 3, 128: 4, 256: 2, 512: 0, 1024: 0 } },
  { id: 's150', minStage: 150, maxStage: 199,  label: 'Stage 150~199', tileCount: 20, startSum: 2024, dist: { 2: 0, 4: 2, 8: 2, 16: 3, 32: 3, 64: 3, 128: 3, 256: 3, 512: 1, 1024: 0 } },
  { id: 's200', minStage: 200, maxStage: 249,  label: 'Stage 200~249', tileCount: 19, startSum: 2392, dist: { 2: 0, 4: 2, 8: 2, 16: 2, 32: 3, 64: 3, 128: 2, 256: 3, 512: 2, 1024: 0 } },
  { id: 's250', minStage: 250, maxStage: 299,  label: 'Stage 250~299', tileCount: 20, startSum: 3128, dist: { 2: 0, 4: 2, 8: 2, 16: 2, 32: 2, 64: 3, 128: 2, 256: 4, 512: 3, 1024: 0 } },
  { id: 's300', minStage: 300, maxStage: 349,  label: 'Stage 300~349', tileCount: 20, startSum: 4140, dist: { 2: 0, 4: 1, 8: 1, 16: 2, 32: 2, 64: 3, 128: 2, 256: 4, 512: 5, 1024: 0 } },
  { id: 's350', minStage: 350, maxStage: 9999, label: 'Stage 350+',    tileCount: 20, startSum: 5016, dist: { 2: 0, 4: 0, 8: 1, 16: 1, 32: 2, 64: 3, 128: 3, 256: 5, 512: 4, 1024: 1 } }
];

export function getGoldMineTierForStage(unlockedStageId = 1) {
  const unlockedNum = Math.max(1, Number(unlockedStageId) || 1);
  const maxPassedStage = Math.max(0, unlockedNum - 1);
  const unlocked = unlockedNum >= GOLD_MINE_UNLOCK_STAGE;
  if (!unlocked) {
    return {
      unlocked: false,
      unlockedStageId: unlockedNum,
      maxPassedStage,
      tier: GOLD_MINE_STAGE_TIERS[0],
      nextTier: GOLD_MINE_STAGE_TIERS[0]
    };
  }
  let idx = GOLD_MINE_STAGE_TIERS.findIndex(t => unlockedNum >= t.minStage && unlockedNum <= t.maxStage);
  if (idx === -1) idx = GOLD_MINE_STAGE_TIERS.length - 1;
  return {
    unlocked: true,
    unlockedStageId: unlockedNum,
    maxPassedStage,
    tier: GOLD_MINE_STAGE_TIERS[idx],
    nextTier: GOLD_MINE_STAGE_TIERS[idx + 1] || null
  };
}

export function getMode6SpawnTier(maxTile) {
  if (maxTile >= 8192) return [32, 64, 128, 256];
  if (maxTile >= 4096) return [16, 32, 64, 128];
  if (maxTile >= 2048) return [8, 16, 32, 64];
  if (maxTile >= 1024) return [4, 8, 16, 32];
  return [2, 4, 8, 16];
}

export function pickMode6SpawnValue(maxTile) {
  const vals = getMode6SpawnTier(maxTile);
  const weights = [40, 30, 20, 10];
  let r = Math.random() * 100;
  for (let i = 0; i < vals.length; i++) {
    r -= weights[i];
    if (r <= 0) return vals[i];
  }
  return vals[0];
}

function countAdjPairsInFlat(grid) {
  let pairs = 0;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const v = grid[r * 5 + c];
      if (!v) continue;
      if (r + 1 < 5 && grid[(r + 1) * 5 + c] === v) pairs++;
      if (c + 1 < 5 && grid[r * 5 + (c + 1)] === v) pairs++;
    }
  }
  return pairs;
}

export function buildGoldMineInitialGrid(dist) {
  const list = [];
  for (const t of TILE_TIERS) {
    const c = Math.max(0, Math.floor((dist && dist[t]) || 0));
    for (let i = 0; i < c; i++) list.push(t);
  }
  while (list.length < 25) list.push(0);
  if (list.length > 25) list.length = 25;

  const shuffleOnce = () => {
    const cand = list.slice();
    for (let i = cand.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cand[i], cand[j]] = [cand[j], cand[i]];
    }
    return cand;
  };

  let best = shuffleOnce();
  let bestAdj = countAdjPairsInFlat(best);
  if (bestAdj <= 5) return best;
  for (let attempt = 0; attempt < 300; attempt++) {
    const cand = shuffleOnce();
    const adj = countAdjPairsInFlat(cand);
    if (adj < bestAdj) {
      bestAdj = adj;
      best = cand;
    }
    if (adj <= 5) break;
  }
  return best;
}

function slideLine(line) {
  const nz = [];
  for (let idx = 0; idx < line.length; idx++) {
    if (line[idx] > 0) nz.push({ val: line[idx], origIdx: idx });
  }
  const out = [];
  const mergedValues = [];
  const lineMoves = [];
  for (let i = 0; i < nz.length; i++) {
    const destIdx = out.length;
    if (i + 1 < nz.length && nz[i].val === nz[i + 1].val) {
      const merged = nz[i].val * 2;
      out.push(merged);
      mergedValues.push(merged);
      lineMoves.push({ fromIdx: nz[i].origIdx, toIdx: destIdx });
      lineMoves.push({ fromIdx: nz[i + 1].origIdx, toIdx: destIdx });
      i++;
    } else {
      out.push(nz[i].val);
      lineMoves.push({ fromIdx: nz[i].origIdx, toIdx: destIdx });
    }
  }
  while (out.length < 5) out.push(0);
  const changed = out.some((v, idx) => v !== line[idx]);
  return { line: out, changed, mergedValues, lineMoves };
}

export function simulateGoldMineMove(mat, dir) {
  const next = Array.from({ length: 5 }, () => Array(5).fill(0));
  let anyChanged = false;
  const allMerged = [];
  const moves = [];

  for (let i = 0; i < 5; i++) {
    let line = [];
    if (dir === 'left' || dir === 'right') {
      line = mat[i].slice();
      if (dir === 'right') line.reverse();
      const res = slideLine(line);
      if (res.changed) anyChanged = true;
      allMerged.push(...res.mergedValues);
      for (const m of res.lineMoves) {
        const fc = dir === 'right' ? (4 - m.fromIdx) : m.fromIdx;
        const tc = dir === 'right' ? (4 - m.toIdx) : m.toIdx;
        if (fc !== tc) moves.push({ from: { r: i, c: fc }, to: { r: i, c: tc } });
      }
      const finalLine = dir === 'right' ? res.line.reverse() : res.line;
      next[i] = finalLine;
    } else {
      for (let r = 0; r < 5; r++) line.push(mat[r][i]);
      if (dir === 'down') line.reverse();
      const res = slideLine(line);
      if (res.changed) anyChanged = true;
      allMerged.push(...res.mergedValues);
      for (const m of res.lineMoves) {
        const fr = dir === 'down' ? (4 - m.fromIdx) : m.fromIdx;
        const tr = dir === 'down' ? (4 - m.toIdx) : m.toIdx;
        if (fr !== tr) moves.push({ from: { r: fr, c: i }, to: { r: tr, c: i } });
      }
      const finalLine = dir === 'down' ? res.line.reverse() : res.line;
      for (let r = 0; r < 5; r++) next[r][i] = finalLine[r];
    }
  }

  return { next, changed: anyChanged, allMerged, moves };
}

export function canAnySlideOrMerge(mat) {
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const v = mat[r][c];
      if (v === 0) return true;
      if (r + 1 < 5 && mat[r + 1][c] === v) return true;
      if (c + 1 < 5 && mat[r][c + 1] === v) return true;
    }
  }
  return false;
}

function createDefaultState(todayKey = getTodayDateKey(getGameNow())) {
  return {
    version: 1,
    dateKey: todayKey,
    attemptsUsedToday: 0,
    unlimitedTestMode: false,
    totalRuns: 0,
    bestPayout: 0,
    totalGoldEarned: 0
  };
}

export class GoldMineManager {
  constructor(stageManager = null) {
    this.stageManager = stageManager;
    this.storageKey = getEditionStorageKey(STORAGE_KEY_BASE);
    this.state = createDefaultState();
    this.load();

    // Active 5x5 run state
    this.board = new Board(5);
    this.isRunActive = false;
    this.isGameOver = false;
    this.activeTier = null;
    this.maxSteps = GOLD_MINE_MAX_STEPS;
    this.stepsUsed = 0;
    this.mergeCount = 0;
    this.mergeGold = 0;
    this.clickedGold = 0;
    this.clickCashoutCount = 0;
    this.nextSpawnValue = null;
    this.lastResult = null;
  }

  load() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.state = {
            version: 1,
            dateKey: parsed.dateKey || getTodayDateKey(getGameNow()),
            attemptsUsedToday: Math.max(0, Number(parsed.attemptsUsedToday) || 0),
            unlimitedTestMode: !!parsed.unlimitedTestMode,
            totalRuns: Math.max(0, Number(parsed.totalRuns) || 0),
            bestPayout: Math.max(0, Number(parsed.bestPayout) || 0),
            totalGoldEarned: Math.max(0, Number(parsed.totalGoldEarned) || 0)
          };
        }
      }
    } catch (e) {
      this.state = createDefaultState();
    }
    this.syncDateReset();
  }

  save() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.state));
    } catch (e) {}
  }

  reset() {
    this.state = createDefaultState();
    this.isRunActive = false;
    this.isGameOver = false;
    this.activeTier = null;
    this.stepsUsed = 0;
    this.mergeCount = 0;
    this.mergeGold = 0;
    this.clickedGold = 0;
    this.clickCashoutCount = 0;
    this.nextSpawnValue = null;
    this.lastResult = null;
    this.board.clear();
    this.save();
    try {
      localStorage.removeItem(this.storageKey);
    } catch (e) {}
  }

  syncDateReset(todayKey = getTodayDateKey(getGameNow())) {
    if (this.state.dateKey !== todayKey) {
      this.state.dateKey = todayKey;
      this.state.attemptsUsedToday = 0;
      this.save();
      return true;
    }
    return false;
  }

  setUnlimitedTestMode(enabled) {
    this.state.unlimitedTestMode = !!enabled;
    this.save();
    return this.state.unlimitedTestMode;
  }

  getStatus(unlockedStageId = null) {
    this.syncDateReset();
    const stId = unlockedStageId !== null
      ? unlockedStageId
      : (this.stageManager ? (this.stageManager.unlockedStageId || 1) : 1);
    const tierInfo = getGoldMineTierForStage(stId);
    const unlimitedTestMode = !!this.state.unlimitedTestMode;
    const used = Math.min(GOLD_MINE_DAILY_LIMIT, this.state.attemptsUsedToday);
    const remaining = unlimitedTestMode ? Infinity : Math.max(0, GOLD_MINE_DAILY_LIMIT - used);
    const isClearedToday = !unlimitedTestMode && used >= GOLD_MINE_DAILY_LIMIT;
    return {
      todayKey: this.state.dateKey,
      dailyLimit: GOLD_MINE_DAILY_LIMIT,
      attemptsUsedToday: used,
      remainingAttempts: remaining,
      unlimitedTestMode,
      isClearedToday,
      unlocked: tierInfo.unlocked,
      unlockedStageId: tierInfo.unlockedStageId,
      requiredPassedStage: 20,
      requiredUnlockStage: GOLD_MINE_UNLOCK_STAGE,
      maxPassedStage: tierInfo.maxPassedStage,
      tier: tierInfo.tier,
      nextTier: tierInfo.nextTier,
      totalRuns: this.state.totalRuns,
      bestPayout: this.state.bestPayout,
      totalGoldEarned: this.state.totalGoldEarned,
      isRunActive: this.isRunActive,
      isGameOver: this.isGameOver
    };
  }

  getBoardMatrix() {
    const mat = Array.from({ length: 5 }, () => Array(5).fill(0));
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const t = this.board.getTile(r, c);
        mat[r][c] = t ? t.value : 0;
      }
    }
    return mat;
  }

  getBoardStats() {
    const tiles = this.board.getAllTiles();
    let maxTile = 0;
    let goldOnBoard = 0;
    for (const t of tiles) {
      if (t.value > maxTile) maxTile = t.value;
      goldOnBoard += t.value;
    }
    return {
      tilesCount: tiles.length,
      maxTile,
      goldOnBoard,
      spawnTier: getMode6SpawnTier(maxTile),
      nextSpawnValue: this.nextSpawnValue,
      totalCurrentGold: goldOnBoard + this.mergeGold + this.clickedGold
    };
  }

  startRun(unlockedStageId = null) {
    const status = this.getStatus(unlockedStageId);
    if (!status.unlocked) {
      return { success: false, reason: '解鎖主線第 20 關即可開放「金礦坑」！' };
    }
    if (!status.unlimitedTestMode && status.remainingAttempts <= 0) {
      return { success: false, reason: `今日採礦次數已達上限（${GOLD_MINE_DAILY_LIMIT}/${GOLD_MINE_DAILY_LIMIT}），明日再來！` };
    }

    // Snapshot pre-run state so abandoning mid-run rolls back attempts and stats cleanly
    this._preRunSnapshot = {
      attemptsUsedToday: this.state.attemptsUsedToday,
      totalRuns: this.state.totalRuns,
      bestPayout: this.state.bestPayout,
      totalGoldEarned: this.state.totalGoldEarned
    };

    // Consume 1 attempt immediately in normal mode to prevent mid-run refresh reroll exploits
    if (!status.unlimitedTestMode) {
      this.state.attemptsUsedToday += 1;
    }
    this.state.totalRuns += 1;
    this.save();

    this.activeTier = status.tier;
    this.maxSteps = GOLD_MINE_MAX_STEPS;
    this.stepsUsed = 0;
    this.mergeCount = 0;
    this.mergeGold = 0;
    this.clickedGold = 0;
    this.clickCashoutCount = 0;
    this.isRunActive = true;
    this.isGameOver = false;
    this.lastResult = null;

    const flatGrid = buildGoldMineInitialGrid(this.activeTier.dist);
    this.board.clear();
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const val = flatGrid[r * 5 + c];
        if (val > 0) {
          this.board.setTile(r, c, { type: TileType.GOLD, value: val });
        }
      }
    }

    this.nextSpawnValue = pickMode6SpawnValue(this.getBoardStats().maxTile);
    return { success: true, tier: this.activeTier, stats: this.getBoardStats() };
  }

  performMove(dir) {
    if (!this.isRunActive || this.isGameOver) {
      return { moved: false };
    }
    const normalizedDir = typeof dir === 'string' ? dir.toLowerCase() : dir;
    const prev = this.getBoardMatrix();
    const { next, changed, allMerged, moves } = simulateGoldMineMove(prev, normalizedDir);
    if (!changed) {
      return { moved: false };
    }

    this.board.clear();
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (next[r][c] > 0) {
          this.board.setTile(r, c, { type: TileType.GOLD, value: next[r][c] });
        }
      }
    }

    this.stepsUsed += 1;
    let stepMergeGold = 0;
    for (const mv of allMerged) {
      this.mergeCount += 1;
      this.mergeGold += mv;
      stepMergeGold += mv;
    }

    let spawnedTile = null;
    const empties = this.board.getEmptyCells();
    if (empties.length > 0) {
      const pick = empties[Math.floor(Math.random() * empties.length)];
      const curMax = this.getBoardStats().maxTile;
      const spawnVal = this.nextSpawnValue || pickMode6SpawnValue(curMax);
      this.board.setTile(pick.r, pick.c, { type: TileType.GOLD, value: spawnVal });
      spawnedTile = { r: pick.r, c: pick.c, value: spawnVal };
      this.nextSpawnValue = pickMode6SpawnValue(this.getBoardStats().maxTile);
    }

    const result = this.checkEndConditions();
    return {
      moved: true,
      moves: moves || [],
      stepMergeGold,
      mergedValues: allMerged,
      spawnedTile,
      ended: !!result,
      result
    };
  }

  clickCashoutCell(r, c) {
    if (!this.isRunActive || this.isGameOver) {
      return { cashed: false };
    }
    const tile = this.board.getTile(r, c);
    if (!tile || !tile.value) {
      return { cashed: false };
    }
    const val = tile.value;
    this.board.setTile(r, c, null);
    this.clickedGold += val;
    this.clickCashoutCount += 1;
    return { cashed: true, value: val, r, c };
  }

  checkEndConditions() {
    if (!this.isRunActive || this.isGameOver) return null;
    const stepsLeft = Math.max(0, this.maxSteps - this.stepsUsed);
    if (stepsLeft <= 0) {
      return this.finishRun('⏳ 步數已用盡，結算本局採礦收益');
    }
    if (!canAnySlideOrMerge(this.getBoardMatrix())) {
      return this.finishRun('🧱 盤面已滿且無法再滑動合併，結算本局收益');
    }
    return null;
  }

  abandonRun() {
    if (!this.isRunActive && !this.isGameOver) return { abandoned: false };
    this.isRunActive = false;
    this.isGameOver = false;
    this.lastResult = null;
    if (this._preRunSnapshot) {
      this.state.attemptsUsedToday = this._preRunSnapshot.attemptsUsedToday;
      this.state.totalRuns = this._preRunSnapshot.totalRuns;
      this.state.bestPayout = this._preRunSnapshot.bestPayout;
      this.state.totalGoldEarned = this._preRunSnapshot.totalGoldEarned;
      this._preRunSnapshot = null;
      this.save();
    }
    return { abandoned: true };
  }

  finishRun(reason = '⛏️ 採礦結算完成') {
    if (this.isGameOver && this.lastResult) return this.lastResult;
    this.isGameOver = true;
    this.isRunActive = false;

    const stats = this.getBoardStats();
    const boardGold = stats.goldOnBoard;
    const totalPayout = boardGold + this.mergeGold + this.clickedGold;
    const goldPerStep = Number((totalPayout / Math.max(1, this.stepsUsed)).toFixed(1));

    if (totalPayout > this.state.bestPayout) {
      this.state.bestPayout = totalPayout;
    }
    this.state.totalGoldEarned += totalPayout;
    this.save();

    if (this.stageManager && totalPayout > 0) {
      const goldBefore = this.stageManager.gold;
      this.stageManager.addGold(totalPayout);
      if (this.stageManager.telemetry) {
        this.stageManager.telemetry.recordTownAction({
          action: 'GOLD_MINE_PAYOUT',
          goldBefore,
          goldAfter: this.stageManager.gold,
          techTier: this.stageManager.baseTier,
          equippedPower: this.stageManager.inventory ? this.stageManager.inventory.getEquippedPower() : 0,
          detail: {
            tierId: this.activeTier ? this.activeTier.id : null,
            stepsUsed: this.stepsUsed,
            maxTile: stats.maxTile,
            boardGold,
            mergeGold: this.mergeGold,
            clickedGold: this.clickedGold,
            totalPayout
          }
        });
      }
    }

    this.lastResult = {
      reason,
      tierLabel: this.activeTier ? this.activeTier.label : '',
      stepsUsed: this.stepsUsed,
      maxSteps: this.maxSteps,
      maxTile: stats.maxTile,
      mergeCount: this.mergeCount,
      boardGold,
      mergeGold: this.mergeGold,
      clickedGold: this.clickedGold,
      clickCashoutCount: this.clickCashoutCount,
      totalPayout,
      goldPerStep
    };
    return this.lastResult;
  }
}
