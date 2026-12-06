// TacticalTrialManager.js: 「🧩 戰術試煉所」進度與題庫管理器 (C-STORY-182)
// Persists cleared trial IDs independently by unique trial.id so future 30~50+ stage expansions never break saves.

import { getEditionStorageKey } from './Constants.js';
import { TACTICAL_TRIALS, TRIAL_CATEGORIES } from './TacticalTrialConfigs.js';

const STORAGE_KEY_BASE = 'rpg_2048_tactical_trials_v1';

export class TacticalTrialManager {
  constructor(customStorageKey = null) {
    this.storageKey = customStorageKey || getEditionStorageKey(STORAGE_KEY_BASE);
    this.clearedIds = new Set();
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.clearedIds)) {
          this.clearedIds = new Set(parsed.clearedIds);
        }
      }
    } catch (e) {
      this.clearedIds = new Set();
    }
  }

  save() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify({
        version: 1,
        clearedIds: Array.from(this.clearedIds)
      }));
    } catch (e) {}
  }

  reset() {
    this.clearedIds = new Set();
    this.save();
    try {
      localStorage.removeItem(this.storageKey);
    } catch (e) {}
  }

  getCategories() {
    return TRIAL_CATEGORIES;
  }

  getTrialById(trialId) {
    return TACTICAL_TRIALS.find(t => t.id === trialId) || null;
  }

  getTrialList(category = 'all', customTrials = null) {
    const source = Array.isArray(customTrials) ? customTrials : TACTICAL_TRIALS;
    const filtered = (category && category !== 'all')
      ? source.filter(t => t.category === category)
      : source;
    return filtered.map(t => ({
      ...t,
      cleared: this.clearedIds.has(t.id)
    }));
  }

  getSummary(customTrials = null) {
    const source = Array.isArray(customTrials) ? customTrials : TACTICAL_TRIALS;
    const total = source.length;
    const cleared = source.filter(t => this.clearedIds.has(t.id)).length;
    return {
      total,
      cleared,
      hasUncleared: cleared < total
    };
  }

  recordTrialClear(trialId) {
    const trial = this.getTrialById(trialId);
    if (!trial) return { success: false, isFirstClear: false, rewardGold: 0, rewardItem: null };
    const isFirstClear = !this.clearedIds.has(trialId);
    if (isFirstClear) {
      this.clearedIds.add(trialId);
      this.save();
    }
    return {
      success: true,
      isFirstClear,
      rewardGold: isFirstClear ? (trial.rewardGold || 0) : 0,
      rewardItem: isFirstClear ? (trial.rewardItem || null) : null
    };
  }

  buildStageConfig(trialId) {
    const trial = this.getTrialById(trialId);
    if (!trial) return null;
    return {
      id: `trial_${trial.id}`,
      trialId: trial.id,
      chapter: 0,
      name: trial.title,
      subtitle: '🧩 戰術試煉',
      desc: trial.desc,
      hint: trial.hint,
      isPracticePuzzle: true,
      disableRandomSpawn: !!trial.disableRandomSpawn,
      maxTurns: (typeof trial.maxTurns === 'number' && trial.maxTurns > 0) ? trial.maxTurns : null,
      fixedHeroPower: trial.fixedHeroPower || 8,
      readySkill: !!trial.readySkill,
      presetItems: trial.presetItems ? { ...trial.presetItems } : null,
      presetBoard: JSON.parse(JSON.stringify(trial.presetBoard || [])),
      rewardGold: trial.rewardGold || 0,
      rewardItem: trial.rewardItem || null,
      goldCap: 0,
      goldBaseValue: 4,
      monsters: [],
      waves: []
    };
  }
}
