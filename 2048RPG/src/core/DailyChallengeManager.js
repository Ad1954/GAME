// DailyChallengeManager.js: 《Flow Free》極簡每日挑戰（溫和倒扣連勝制 + 每日 2 關公平競技 + dailyMult 獎勵）(C-STORY-178 / 課題 4)
// Strictly edition-isolated via getEditionStorageKey().

import { getEditionStorageKey, CHAPTER_CONFIGS, getDailyEconomyScaling, getGameNow } from './Constants.js';

const STORAGE_KEY_BASE = 'rpg_2048_daily_challenge_v1';

export function getTodayDateKey(dateObj = getGameNow()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffCalendarDays(dateKeyLater, dateKeyEarlier) {
  if (!dateKeyLater || !dateKeyEarlier) return 0;
  const [y1, m1, d1] = dateKeyLater.split('-').map(Number);
  const [y2, m2, d2] = dateKeyEarlier.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t1 - t2) / 86400000);
}

export function formatChineseDateWithWeekday(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return `${m}月${d}日 ${weekdays[dt.getDay()]}`;
}

function hashDateKey(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function createDefaultState() {
  return {
    version: 2,
    streakAtLastClear: 0,
    bestStreakDays: 0,
    totalClearedDays: 0,
    lastClearedDate: null,
    clearedDates: [],        // Full-day completions (both slot 1 & 2 cleared)
    clearedSlotsByDate: {}   // { 'YYYY-MM-DD': [1] or [1, 2] }
  };
}

// Slot 1: Warm-up Fair Stages (300 * dailyMult) — 6-day native-chapter rotation (Ch1~Ch4), boss = 4x Hero
const SLOT_1_PRESETS = [
  {
    chapter: 1,
    fixedHeroPower: 8,
    fixedBaseTier: 2,
    starterEquipment: [2, 4, 8],
    monsters: [8, 16, 32],
    waves: [],
    bossValue: 32,
    goldPool: 120
  },
  {
    chapter: 2,
    fixedHeroPower: 8,
    fixedBaseTier: 2,
    starterEquipment: [4, 4, 8],
    monsters: [16, 16, 32],
    waves: [],
    bossValue: 32,
    goldPool: 130
  },
  {
    chapter: 3,
    fixedHeroPower: 16,
    fixedBaseTier: 6,
    starterEquipment: [4, 8, 16],
    monsters: [16, 32, 64],
    waves: [],
    bossValue: 64,
    goldPool: 140
  },
  {
    chapter: 4,
    fixedHeroPower: 64,
    fixedBaseTier: 18,
    starterEquipment: [16, 32, 64],
    monsters: [64, 128, 256],
    waves: [],
    bossValue: 256,
    goldPool: 150
  },
  {
    chapter: 2,
    fixedHeroPower: 16,
    fixedBaseTier: 6,
    starterEquipment: [4, 8, 16],
    monsters: [16, 32, 64],
    waves: [],
    bossValue: 64,
    goldPool: 140
  },
  {
    chapter: 3,
    fixedHeroPower: 32,
    fixedBaseTier: 12,
    starterEquipment: [8, 16, 32],
    monsters: [64, 64, 128],
    waves: [],
    bossValue: 128,
    goldPool: 145
  }
];

// Slot 2: Standard Challenge Fair Stages (500 * dailyMult) — 6-day native-chapter rotation (Ch2~Ch5):
// Guaranteed: distinct chapter from Slot 1, bossValue > Slot 1 bossValue, BOSS always spawns on Turn 0, waves contain minions only (< bossValue)!
const SLOT_2_PRESETS = [
  {
    chapter: 2,
    fixedHeroPower: 16,
    fixedBaseTier: 6,
    starterEquipment: [4, 8, 16],
    monsters: [16, 32, 64],
    waves: [{ turn: 16, monsters: [16, 32] }],
    bossValue: 64,
    goldPool: 180
  },
  {
    chapter: 3,
    fixedHeroPower: 32,
    fixedBaseTier: 12,
    starterEquipment: [8, 16, 32],
    monsters: [64, 64, 128],
    waves: [{ turn: 16, monsters: [64, 64] }],
    bossValue: 128,
    goldPool: 190
  },
  {
    chapter: 4,
    fixedHeroPower: 64,
    fixedBaseTier: 18,
    starterEquipment: [16, 32, 64],
    monsters: [64, 128, 256],
    waves: [{ turn: 16, monsters: [64, 128] }],
    bossValue: 256,
    goldPool: 200
  },
  {
    chapter: 2,
    fixedHeroPower: 128,
    fixedBaseTier: 24,
    starterEquipment: [32, 64, 128],
    monsters: [128, 256, 512],
    waves: [{ turn: 16, monsters: [128, 256] }],
    bossValue: 512,
    goldPool: 210
  },
  {
    chapter: 5,
    fixedHeroPower: 256,
    fixedBaseTier: 30,
    starterEquipment: [64, 128, 256],
    monsters: [256, 512, 1024],
    waves: [{ turn: 16, monsters: [256, 512] }],
    bossValue: 1024,
    goldPool: 220
  },
  {
    chapter: 4,
    fixedHeroPower: 128,
    fixedBaseTier: 24,
    starterEquipment: [32, 64, 128],
    monsters: [128, 256, 512],
    waves: [{ turn: 16, monsters: [128, 256] }],
    bossValue: 512,
    goldPool: 210
  }
];

export class DailyChallengeManager {
  constructor(customStorageKey = null) {
    this.storageKey = customStorageKey || getEditionStorageKey(STORAGE_KEY_BASE);
    this.state = createDefaultState();
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const def = createDefaultState();
          this.state = {
            ...def,
            ...parsed,
            clearedDates: Array.isArray(parsed.clearedDates) ? parsed.clearedDates : [],
            clearedSlotsByDate: (parsed.clearedSlotsByDate && typeof parsed.clearedSlotsByDate === 'object')
              ? parsed.clearedSlotsByDate
              : {}
          };
        }
      }
    } catch (e) {
      this.state = createDefaultState();
    }
  }

  save() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.state));
    } catch (e) {}
  }

  reset() {
    this.state = createDefaultState();
    this.save();
    try {
      localStorage.removeItem(this.storageKey);
    } catch (e) {}
  }

  getClearedSlots(dateKey = getTodayDateKey()) {
    const arr = this.state.clearedSlotsByDate && this.state.clearedSlotsByDate[dateKey];
    if (Array.isArray(arr)) return arr;
    // Backward compatibility: if dateKey was already in clearedDates from v1, treat both slots cleared
    if (this.state.clearedDates.includes(dateKey)) return [1, 2];
    return [];
  }

  /**
   * Compute Flow Free style gentle-decay streak on `todayKey` (idempotent, never double-decays).
   * Missing N full days reduces streak by N (min 0), rather than resetting to 0.
   */
  getStatus(todayKey = getTodayDateKey()) {
    const s = this.state;
    const clearedSlotsToday = this.getClearedSlots(todayKey);
    const isClearedToday = (s.lastClearedDate === todayKey)
      || s.clearedDates.includes(todayKey)
      || (clearedSlotsToday.includes(1) && clearedSlotsToday.includes(2));

    let effectiveStreak = 0;
    let missedDays = 0;

    if (s.lastClearedDate) {
      if (isClearedToday) {
        effectiveStreak = s.streakAtLastClear;
        missedDays = 0;
      } else {
        const gap = diffCalendarDays(todayKey, s.lastClearedDate);
        if (gap <= 1) {
          effectiveStreak = s.streakAtLastClear;
          missedDays = 0;
        } else {
          missedDays = gap - 1;
          effectiveStreak = Math.max(0, s.streakAtLastClear - missedDays);
        }
      }
    }

    return {
      todayKey,
      dateLabel: formatChineseDateWithWeekday(todayKey),
      isClearedToday,
      clearedSlotsToday,
      streakDays: effectiveStreak,
      rawStreakBeforeDecay: s.streakAtLastClear,
      missedDays,
      bestStreakDays: s.bestStreakDays,
      totalClearedDays: s.totalClearedDays
    };
  }

  /**
   * Generate deterministic Fair-Mode (Option A) daily stage config for slot 1 or 2.
   * Reward scales cleanly with main progression dailyMult (Slot 1: 300 * dailyMult, Slot 2: 500 * dailyMult).
   */
  generateDailyStageConfig(todayKey = getTodayDateKey(), slotIndex = 1, unlockedStageId = 1) {
    const slot = slotIndex === 2 ? 2 : 1;
    const [y, m, d] = String(todayKey).split('-').map(Number);
    const dayIndex = (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d))
      ? Math.floor(Date.UTC(y, m - 1, d) / 86400000)
      : hashDateKey(String(todayKey));
    const presets = slot === 2 ? SLOT_2_PRESETS : SLOT_1_PRESETS;
    const presetIdx = ((dayIndex % presets.length) + presets.length) % presets.length;
    const preset = presets[presetIdx];
    const chapterId = preset.chapter || 1;

    const scaling = typeof getDailyEconomyScaling === 'function' ? getDailyEconomyScaling(unlockedStageId) : { dailyMult: 1.0 };
    const mult = scaling.dailyMult || 1.0;
    const baseReward = slot === 2 ? 500 : 300;
    const rewardGold = Math.round(baseReward * mult);

    return {
      id: 90000 + slot, // Dedicated virtual IDs (90001 / 90002), never collide with main stages
      isDailyChallenge: true,
      dailyDateKey: todayKey,
      dailySlotIndex: slot,
      chapter: chapterId,
      name: `🔥 每日挑戰 #${slot}`,
      fixedHeroPower: preset.fixedHeroPower,
      fixedBaseTier: preset.fixedBaseTier,
      starterEquipment: [...preset.starterEquipment],
      monsters: [...preset.monsters],
      waves: preset.waves.map(w => ({ turn: w.turn, monsters: [...w.monsters] })),
      bossValue: preset.bossValue,
      goldPool: preset.goldPool,
      rewardGold,
      repeatRewardGold: 0,
      firstClearGold: rewardGold
    };
  }

  /**
   * Record clearing slot 1 or 2 on `todayKey`.
   * Pays slot reward on first clear of that slot; increments streak & totalClearedDays once BOTH slots 1 & 2 are cleared!
   */
  recordDailySlotClear(todayKey = getTodayDateKey(), slotIndex = 1, unlockedStageId = 1) {
    const slot = slotIndex === 2 ? 2 : 1;
    const statusBefore = this.getStatus(todayKey);
    const existingSlots = [...this.getClearedSlots(todayKey)];

    if (existingSlots.includes(slot)) {
      return {
        alreadyCleared: true,
        slotIndex: slot,
        rewardGold: 0,
        dayCompletedNow: false,
        streakDays: statusBefore.streakDays,
        bestStreakDays: statusBefore.bestStreakDays,
        totalClearedDays: statusBefore.totalClearedDays
      };
    }

    existingSlots.push(slot);
    existingSlots.sort((a, b) => a - b);
    this.state.clearedSlotsByDate[todayKey] = existingSlots;

    // Keep clearedSlotsByDate tidy (recent 30 keys)
    const keys = Object.keys(this.state.clearedSlotsByDate).sort();
    if (keys.length > 30) {
      keys.slice(0, keys.length - 30).forEach(k => delete this.state.clearedSlotsByDate[k]);
    }

    const cfg = this.generateDailyStageConfig(todayKey, slot, unlockedStageId);
    const rewardGold = cfg.rewardGold;

    let dayCompletedNow = false;
    let newStreak = statusBefore.streakDays;

    if (existingSlots.includes(1) && existingSlots.includes(2) && !this.state.clearedDates.includes(todayKey)) {
      dayCompletedNow = true;
      newStreak = statusBefore.streakDays + 1;
      this.state.streakAtLastClear = newStreak;
      this.state.lastClearedDate = todayKey;
      this.state.totalClearedDays += 1;
      if (newStreak > this.state.bestStreakDays) {
        this.state.bestStreakDays = newStreak;
      }
      this.state.clearedDates.push(todayKey);
      if (this.state.clearedDates.length > 90) {
        this.state.clearedDates = this.state.clearedDates.slice(-90);
      }
    }

    this.save();

    return {
      alreadyCleared: false,
      slotIndex: slot,
      rewardGold,
      dayCompletedNow,
      streakDays: newStreak,
      bestStreakDays: this.state.bestStreakDays,
      totalClearedDays: this.state.totalClearedDays
    };
  }

  /**
   * Convenience helper: completes both daily slots for `todayKey` (useful for tests & full-day simulation).
   */
  recordDailyClear(todayKey = getTodayDateKey(), unlockedStageId = 1) {
    const r1 = this.recordDailySlotClear(todayKey, 1, unlockedStageId);
    const r2 = this.recordDailySlotClear(todayKey, 2, unlockedStageId);
    return {
      alreadyCleared: r1.alreadyCleared && r2.alreadyCleared,
      rewardGold: (r1.rewardGold || 0) + (r2.rewardGold || 0),
      dayCompletedNow: r1.dayCompletedNow || r2.dayCompletedNow,
      streakDays: r2.streakDays,
      bestStreakDays: r2.bestStreakDays,
      totalClearedDays: r2.totalClearedDays
    };
  }
}
