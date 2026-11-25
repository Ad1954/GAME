// AchievementManager.js: 生涯與每日連勝「🏅 成就」系統 (C-STORY-178 / 課題 4)
// Single Source of Truth: reads live progress directly from DailyChallengeManager, CareerStatsManager, and StageManager.

import { getEditionStorageKey, MAX_ITEM_STACK } from './Constants.js';

const STORAGE_KEY_BASE = 'rpg_2048_achievements_v1';

export const ACHIEVEMENT_DEFS = [
  // 1. 每日挑戰連勝成就 (Flow Free Motivation)
  { id: 'ach_daily_streak_3',   category: 'daily',  icon: '🔥', title: '三日不懈',     desc: '每日挑戰最長連續紀錄達 3 天',     target: 3,      rewardGold: 300,   rewardItem: null,     metric: 'dailyBestStreak' },
  { id: 'ach_daily_streak_7',   category: 'daily',  icon: '🔥', title: '週冠挑戰者',   desc: '每日挑戰最長連續紀錄達 7 天',     target: 7,      rewardGold: 800,   rewardItem: 'undo',   metric: 'dailyBestStreak' },
  { id: 'ach_daily_streak_14',  category: 'daily',  icon: '🔥', title: '雙週遠征家',   desc: '每日挑戰最長連續紀錄達 14 天',    target: 14,     rewardGold: 1500,  rewardItem: 'hammer', metric: 'dailyBestStreak' },
  { id: 'ach_daily_streak_30',  category: 'daily',  icon: '👑', title: '月度傳奇',     desc: '每日挑戰最長連續紀錄達 30 天',    target: 30,     rewardGold: 3500,  rewardItem: 'snipe',  metric: 'dailyBestStreak' },
  { id: 'ach_daily_streak_60',  category: 'daily',  icon: '🏆', title: '雙月不滅聖火', desc: '每日挑戰最長連續紀錄達 60 天',    target: 60,     rewardGold: 8000,  rewardItem: 'snipe',  metric: 'dailyBestStreak' },

  // 2. 主線推進成就
  { id: 'ach_stage_10',         category: 'stage',  icon: '🗺️', title: '初出茅廬',     desc: '主線最高通關達 Stage 10',         target: 10,     rewardGold: 400,   rewardItem: null,     metric: 'highestStage' },
  { id: 'ach_stage_50',         category: 'stage',  icon: '🗺️', title: '邊境守護者',   desc: '主線最高通關達 Stage 50',         target: 50,     rewardGold: 1200,  rewardItem: 'undo',   metric: 'highestStage' },
  { id: 'ach_stage_100',        category: 'stage',  icon: '🏰', title: '百關破陣王',   desc: '主線最高通關達 Stage 100',        target: 100,    rewardGold: 3000,  rewardItem: 'hammer', metric: 'highestStage' },
  { id: 'ach_stage_200',        category: 'stage',  icon: '⚔️', title: '遠征大元帥',   desc: '主線最高通關達 Stage 200',        target: 200,    rewardGold: 6000,  rewardItem: 'snipe',  metric: 'highestStage' },
  { id: 'ach_stage_350',        category: 'stage',  icon: '👑', title: '王國終焉傳說', desc: '主線通關全 350 關',               target: 350,    rewardGold: 15000, rewardItem: 'snipe',  metric: 'highestStage' },

  // 3. 戰場討伐與戰力成就
  { id: 'ach_kills_50',         category: 'combat', icon: '👾', title: '魔物獵人',     desc: '累計斬殺 50 隻魔物',              target: 50,     rewardGold: 300,   rewardItem: null,     metric: 'totalMonstersSlain' },
  { id: 'ach_kills_300',        category: 'combat', icon: '👾', title: '無雙斬將',     desc: '累計斬殺 300 隻魔物',             target: 300,    rewardGold: 1000,  rewardItem: 'hammer', metric: 'totalMonstersSlain' },
  { id: 'ach_kills_1000',       category: 'combat', icon: '💀', title: '千敵屠戮者',   desc: '累計斬殺 1,000 隻魔物',           target: 1000,   rewardGold: 2500,  rewardItem: 'snipe',  metric: 'totalMonstersSlain' },
  { id: 'ach_boss_20',          category: 'combat', icon: '👹', title: '首領剋星',     desc: '累計討伐首領 20 次',              target: 20,     rewardGold: 1000,  rewardItem: null,     metric: 'totalBossesSlain' },
  { id: 'ach_power_256',        category: 'combat', icon: '✨', title: '覺醒之刃',     desc: '歷史最高英雄戰力達 256',          target: 256,    rewardGold: 600,   rewardItem: null,     metric: 'highestHeroPower' },
  { id: 'ach_power_2048',       category: 'combat', icon: '🌟', title: '2048 傳奇勇者', desc: '歷史最高英雄戰力達 2,048',        target: 2048,   rewardGold: 2500,  rewardItem: 'snipe',  metric: 'highestHeroPower' },

  // 4. 營地養成成就
  { id: 'ach_gacha_10',         category: 'camp',   icon: '🎰', title: '初試手氣',     desc: '裝備轉蛋累計達 10 抽',            target: 10,     rewardGold: 400,   rewardItem: null,     metric: 'totalGachaPulls' },
  { id: 'ach_gacha_50',         category: 'camp',   icon: '🎰', title: '皇家收藏家',   desc: '裝備轉蛋累計達 50 抽',            target: 50,     rewardGold: 1500,  rewardItem: 'undo',   metric: 'totalGachaPulls' },
  { id: 'ach_forge_10',         category: 'camp',   icon: '⚒️', title: '精工鍛造師',   desc: '鐵匠鋪強化累計達 10 次',          target: 10,     rewardGold: 800,   rewardItem: null,     metric: 'forgeUpgrades' }
];

export class AchievementManager {
  constructor(customStorageKey = null) {
    this.storageKey = customStorageKey || getEditionStorageKey(STORAGE_KEY_BASE);
    this.claimedIds = new Set();
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.claimedIds)) {
          this.claimedIds = new Set(parsed.claimedIds);
        }
      }
    } catch (e) {
      this.claimedIds = new Set();
    }
  }

  save() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify({
        version: 1,
        claimedIds: Array.from(this.claimedIds)
      }));
    } catch (e) {}
  }

  reset() {
    this.claimedIds = new Set();
    this.save();
    try {
      localStorage.removeItem(this.storageKey);
    } catch (e) {}
  }

  getMetricValue(metric, stageManager) {
    if (!stageManager) return 0;
    const career = stageManager.careerStats ? stageManager.careerStats.getSummary() : {};
    const daily = stageManager.dailyChallenge ? stageManager.dailyChallenge.getStatus() : {};
    switch (metric) {
      case 'dailyBestStreak':    return daily.bestStreakDays || 0;
      case 'highestStage':       return Math.max(career.highestStageCleared || 0, Math.max(0, (stageManager.unlockedStageId || 1) - 1));
      case 'totalMonstersSlain': return career.totalMonstersSlain || 0;
      case 'totalBossesSlain':   return career.totalBossesSlain || 0;
      case 'highestHeroPower':   return career.highestHeroPower || 0;
      case 'totalGachaPulls':    return career.totalGachaPulls || 0;
      case 'forgeUpgrades':      return career.forgeUpgrades || 0;
      default: return 0;
    }
  }

  getAchievementList(stageManager) {
    return ACHIEVEMENT_DEFS.map(def => {
      const progress = this.getMetricValue(def.metric, stageManager);
      const completed = progress >= def.target;
      const claimed = this.claimedIds.has(def.id);
      return {
        ...def,
        progress: Math.min(progress, def.target),
        rawProgress: progress,
        completed,
        claimed,
        claimable: completed && !claimed
      };
    });
  }

  hasClaimable(stageManager) {
    return this.getAchievementList(stageManager).some(a => a.claimable);
  }

  claimAchievement(achievementId, stageManager) {
    const list = this.getAchievementList(stageManager);
    const ach = list.find(a => a.id === achievementId);
    if (!ach) return { success: false, reason: '找不到此成就' };
    if (!ach.completed) return { success: false, reason: '成就條件尚未達成' };
    if (ach.claimed) return { success: false, reason: '此成就獎勵已領取' };

    this.claimedIds.add(ach.id);
    this.save();

    if (stageManager) {
      if (ach.rewardGold > 0) {
        stageManager.gold += ach.rewardGold;
      }
      if (ach.rewardItem && stageManager.items) {
        stageManager.items[ach.rewardItem] = Math.min(MAX_ITEM_STACK, (stageManager.items[ach.rewardItem] || 0) + 1);
      }
      if (typeof stageManager.saveData === 'function') {
        stageManager.saveData();
      }
    }

    return {
      success: true,
      achievement: ach,
      rewardGold: ach.rewardGold,
      rewardItem: ach.rewardItem
    };
  }
}
