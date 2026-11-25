// CareerStatsManager.js: 《Threes!》風格生涯「冒險足跡」統計核心 (C-STORY-177 / 課題 5)
// Strictly edition-isolated via getEditionStorageKey() so V1/V2/V3 records never collide.

import { getEditionStorageKey, TileType } from './Constants.js';

const STORAGE_KEY_BASE = 'rpg_2048_career_stats_v1';

function createDefaultStats() {
  return {
    version: 1,
    // Tab 1: 戰績總覽
    totalBattles: 0,
    wins: 0,
    defeats: 0,
    retreats: 0,
    currentWinStreak: 0,
    bestWinStreak: 0,
    highestStageCleared: 0,
    fastestVictoryTurns: null,
    fastestVictoryStageId: null,
    stageBestTurns: {},
    totalPlayTimeSec: 0,

    // Tab 2: 戰鬥操作
    totalMonstersSlain: 0,
    totalBossesSlain: 0,
    highestHeroPower: 0,
    totalMerges: 0,
    totalSwipes: 0,
    swipesByDir: {
      UP: 0,
      DOWN: 0,
      LEFT: 0,
      RIGHT: 0
    },
    totalSkillsUsed: 0,
    itemsUsed: {
      undo: 0,
      hammer: 0,
      snipe: 0
    },

    // Tab 3: 營地經濟
    totalGoldEarned: 0,
    highestSingleBattleGold: 0,
    totalGoldCashouts: 0,
    totalGachaPulls: 0,
    forgeUpgrades: 0,
    warehouseUpgrades: 0
  };
}

export class CareerStatsManager {
  constructor(customStorageKey = null) {
    this.storageKey = customStorageKey || getEditionStorageKey(STORAGE_KEY_BASE);
    this.stats = createDefaultStats();
    this._battleStartTimeMs = null;
    this._activeBattleRecorded = false;
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const def = createDefaultStats();
          this.stats = {
            ...def,
            ...parsed,
            stageBestTurns: { ...(parsed.stageBestTurns || {}) },
            swipesByDir: { ...def.swipesByDir, ...(parsed.swipesByDir || {}) },
            itemsUsed: { ...def.itemsUsed, ...(parsed.itemsUsed || {}) }
          };
        }
      }
    } catch (e) {
      this.stats = createDefaultStats();
    }
  }

  save() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.stats));
    } catch (e) {}
  }

  reset() {
    this.stats = createDefaultStats();
    this._battleStartTimeMs = null;
    this._activeBattleRecorded = false;
    this.save();
  }

  /**
   * Backfill existing player progression baseline (highest unlocked stage / equipped gear)
   * without ever overwriting higher recorded stats.
   */
  syncBaseline(stageManager) {
    if (!stageManager) return;
    const clearedEstimate = Math.max(0, (stageManager.unlockedStageId || 1) - 1);
    if (clearedEstimate > this.stats.highestStageCleared) {
      this.stats.highestStageCleared = clearedEstimate;
    }
    const baseHero = stageManager.getHeroBaseValue ? stageManager.getHeroBaseValue() : 0;
    if (baseHero > this.stats.highestHeroPower) {
      this.stats.highestHeroPower = baseHero;
    }
    this.save();
  }

  recordBattleStart(stageId) {
    if (stageId === 0) {
      this._battleStartTimeMs = null;
      this._activeBattleRecorded = false;
      return;
    }
    this._battleStartTimeMs = Date.now();
    this._activeBattleRecorded = true;
  }

  recordMove(direction, moveResult, board, stageConfig = null) {
    if (!moveResult || !moveResult.moved) return;
    this.stats.totalSwipes += 1;
    const dirKey = String(direction || '').toUpperCase();
    if (this.stats.swipesByDir[dirKey] !== undefined) {
      this.stats.swipesByDir[dirKey] += 1;
    }

    if (typeof moveResult.merges === 'number' && moveResult.merges > 0) {
      this.stats.totalMerges += moveResult.merges;
    }
    if (typeof moveResult.kills === 'number' && moveResult.kills > 0) {
      this.stats.totalMonstersSlain += moveResult.kills;
    }

    // Track highest Hero Power reached on board
    if (board && Array.isArray(board.grid)) {
      for (let r = 0; r < board.size; r++) {
        for (let c = 0; c < board.size; c++) {
          const t = board.grid[r][c];
          if (t && t.type === TileType.HERO && t.value > this.stats.highestHeroPower) {
            this.stats.highestHeroPower = t.value;
          }
        }
      }
    }
    this.save();
  }

  recordMonsterSlainExternal(count = 1, isBoss = false) {
    if (count > 0) this.stats.totalMonstersSlain += count;
    if (isBoss) this.stats.totalBossesSlain += 1;
    this.save();
  }

  recordBattleEnd(outcome, { stageId = 1, turns = 0, goldEarned = 0, durationSec = null } = {}) {
    if (stageId === 0) return; // Ignore tutorial Stage 0
    const normalized = String(outcome || '').toUpperCase();

    this.stats.totalBattles += 1;
    if (normalized === 'VICTORY') {
      this.stats.wins += 1;
      this.stats.totalBossesSlain += 1;
      this.stats.currentWinStreak += 1;
      if (this.stats.currentWinStreak > this.stats.bestWinStreak) {
        this.stats.bestWinStreak = this.stats.currentWinStreak;
      }
      if (stageId > this.stats.highestStageCleared) {
        this.stats.highestStageCleared = stageId;
      }
      if (turns > 0) {
        if (!this.stats.stageBestTurns || typeof this.stats.stageBestTurns !== 'object') {
          this.stats.stageBestTurns = {};
        }
        const prevStageBest = this.stats.stageBestTurns[stageId];
        if (prevStageBest === undefined || turns < prevStageBest) {
          this.stats.stageBestTurns[stageId] = turns;
        }

        // Tie-breaker: if two stages share the same fastest turns, prefer the higher stageId
        if (
          this.stats.fastestVictoryTurns === null ||
          turns < this.stats.fastestVictoryTurns ||
          (turns === this.stats.fastestVictoryTurns && stageId > (this.stats.fastestVictoryStageId || 0))
        ) {
          this.stats.fastestVictoryTurns = turns;
          this.stats.fastestVictoryStageId = stageId;
        }
      }
    } else if (normalized === 'DEFEAT') {
      this.stats.defeats += 1;
      this.stats.currentWinStreak = 0;
    } else if (normalized === 'RETREAT') {
      this.stats.retreats += 1;
      this.stats.currentWinStreak = 0;
    }

    const earned = Math.max(0, Math.floor(goldEarned || 0));
    if (earned > 0) {
      this.stats.totalGoldEarned += earned;
      if (earned > this.stats.highestSingleBattleGold) {
        this.stats.highestSingleBattleGold = earned;
      }
    }

    let elapsed = durationSec;
    if (elapsed === null && this._battleStartTimeMs) {
      elapsed = Math.max(1, Math.round((Date.now() - this._battleStartTimeMs) / 1000));
    }
    if (elapsed && elapsed > 0) {
      // Cap single-battle elapsed at 2 hours to avoid overnight idle skew
      this.stats.totalPlayTimeSec += Math.min(7200, Math.floor(elapsed));
    }
    this._battleStartTimeMs = null;
    this._activeBattleRecorded = false;
    this.save();
  }

  recordGoldCashout(amount = 0) {
    this.stats.totalGoldCashouts += 1;
    const val = Math.max(0, Math.floor(amount || 0));
    if (val > 0) {
      this.stats.totalGoldEarned += val;
    }
    this.save();
  }

  recordSkillUsed() {
    this.stats.totalSkillsUsed += 1;
    this.save();
  }

  recordItemUsed(itemType) {
    const key = String(itemType || '').toLowerCase();
    if (this.stats.itemsUsed[key] !== undefined) {
      this.stats.itemsUsed[key] += 1;
      this.save();
    }
  }

  recordGachaPull(count = 1) {
    this.stats.totalGachaPulls += Math.max(1, Math.floor(count || 1));
    this.save();
  }

  recordForgeUpgrade() {
    this.stats.forgeUpgrades += 1;
    this.save();
  }

  recordWarehouseUpgrade() {
    this.stats.warehouseUpgrades += 1;
    this.save();
  }

  getSummary() {
    const s = this.stats;
    const winRate = s.totalBattles > 0 ? Math.round((s.wins / s.totalBattles) * 1000) / 10 : 0;
    const totalDir = Math.max(
      1,
      s.swipesByDir.UP + s.swipesByDir.DOWN + s.swipesByDir.LEFT + s.swipesByDir.RIGHT
    );
    const dirPct = {
      UP: s.totalSwipes > 0 ? Math.round((s.swipesByDir.UP / totalDir) * 100) : 0,
      DOWN: s.totalSwipes > 0 ? Math.round((s.swipesByDir.DOWN / totalDir) * 100) : 0,
      LEFT: s.totalSwipes > 0 ? Math.round((s.swipesByDir.LEFT / totalDir) * 100) : 0,
      RIGHT: s.totalSwipes > 0 ? Math.round((s.swipesByDir.RIGHT / totalDir) * 100) : 0
    };

    const totalSec = s.totalPlayTimeSec || 0;
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    let playTimeFormatted = '0 分';
    if (hrs > 0) playTimeFormatted = `${hrs} 小時 ${mins} 分`;
    else if (mins > 0) playTimeFormatted = `${mins} 分 ${secs} 秒`;
    else if (secs > 0) playTimeFormatted = `${secs} 秒`;

    return {
      ...s,
      winRate,
      dirPct,
      playTimeFormatted
    };
  }
}
