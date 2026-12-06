// AchievementManager.js: 終局階梯式「🏅 成就」系統 (Phase 2 Tiered Achievements)
// Single Source of Truth: reads live progress directly from DailyChallengeManager, CareerStatsManager, and StageManager.

import { getEditionStorageKey, getEditionProfile, MAX_ITEM_STACK } from './Constants.js';

const STORAGE_KEY_BASE = 'rpg_2048_achievements_v1';

export const ACHIEVEMENT_FAMILIES = [
  // 1. 每日挑戰連擊 (8 階，延伸至 1 年)
  {
    familyId: 'daily_streak',
    category: 'daily',
    icon: '🔥',
    metric: 'dailyBestStreak',
    tiers: [
      { id: 'ach_daily_streak_3',   title: '三日不懈',     desc: '每日挑戰最長連續紀錄達 3 天',     target: 3,   rewardGold: 300,   rewardItem: null },
      { id: 'ach_daily_streak_7',   title: '週冠挑戰者',   desc: '每日挑戰最長連續紀錄達 7 天',     target: 7,   rewardGold: 800,   rewardItem: 'undo' },
      { id: 'ach_daily_streak_14',  title: '雙週遠征家',   desc: '每日挑戰最長連續紀錄達 14 天',    target: 14,  rewardGold: 1500,  rewardItem: 'hammer' },
      { id: 'ach_daily_streak_30',  icon: '👑', title: '月度傳奇',     desc: '每日挑戰最長連續紀錄達 30 天',    target: 30,  rewardGold: 3500,  rewardItem: 'snipe' },
      { id: 'ach_daily_streak_60',  icon: '🏆', title: '雙月不滅聖火', desc: '每日挑戰最長連續紀錄達 60 天',    target: 60,  rewardGold: 8000,  rewardItem: 'snipe' },
      { id: 'ach_daily_streak_90',  icon: '🏆', title: '一季長明燈',   desc: '每日挑戰最長連續紀錄達 90 天',    target: 90,  rewardGold: 15000, rewardItem: 'snipe' },
      { id: 'ach_daily_streak_180', icon: '👑', title: '半年守護者',   desc: '每日挑戰最長連續紀錄達 180 天',   target: 180, rewardGold: 30000, rewardItem: 'snipe' },
      { id: 'ach_daily_streak_365', icon: '🌟', title: '週年永恆傳說', desc: '每日挑戰最長連續紀錄達 365 天',   target: 365, rewardGold: 60000, rewardItem: 'snipe' }
    ]
  },

  // 2. 主線關卡推進 (每 50 關一坎；V2 為 7 階至 350 關，V3 為 10 階至 500 關)
  {
    familyId: 'main_stage',
    category: 'stage',
    icon: '🗺️',
    metric: 'highestStage',
    tiers: [
      { id: 'ach_stage_50',  title: '邊境守護者', desc: '主線最高通關達 Stage 50',  target: 50,  rewardGold: 800,   rewardItem: null },
      { id: 'ach_stage_100', icon: '🏰', title: '百關破陣王', desc: '主線最高通關達 Stage 100', target: 100, rewardGold: 2000,  rewardItem: 'undo' },
      { id: 'ach_stage_150', title: '荒漠征伐者', desc: '主線最高通關達 Stage 150', target: 150, rewardGold: 3500,  rewardItem: 'hammer' },
      { id: 'ach_stage_200', icon: '⚔️', title: '遠征大元帥', desc: '主線最高通關達 Stage 200', target: 200, rewardGold: 6000,  rewardItem: 'snipe' },
      { id: 'ach_stage_250', title: '黑曜破龍手', desc: '主線最高通關達 Stage 250', target: 250, rewardGold: 9000,  rewardItem: 'snipe' },
      { id: 'ach_stage_300', title: '深淵征服者', desc: '主線最高通關達 Stage 300', target: 300, rewardGold: 12000, rewardItem: 'snipe' },
      { id: 'ach_stage_350', icon: '👑', title: '王國終焉傳說', desc: '主線最高通關達 Stage 350', target: 350, rewardGold: 18000, rewardItem: 'snipe' },
      { id: 'ach_stage_400', title: '神域踏破者', desc: '主線最高通關達 Stage 400', target: 400, rewardGold: 25000, rewardItem: 'snipe', minStageMode: '500' },
      { id: 'ach_stage_450', title: '混沌開拓者', desc: '主線最高通關達 Stage 450', target: 450, rewardGold: 35000, rewardItem: 'snipe', minStageMode: '500' },
      { id: 'ach_stage_500', icon: '👑', title: '萬古創世至尊', desc: '主線通關全 500 關',      target: 500, rewardGold: 50000, rewardItem: 'snipe', minStageMode: '500' }
    ]
  },

  // 3. 鐵匠鋪大突破 (11 階全覆蓋：Tier 6 ~ Tier 66)
  {
    familyId: 'forge_breakthrough',
    category: 'camp',
    icon: '⚒️',
    metric: 'baseStatTier',
    tiers: [
      { id: 'ach_forge_tier_6',  title: '白銀軍備突破',   desc: '鐵匠鋪達成 Tier 6【大突破】白銀軍備',     target: 6,  rewardGold: 500,    rewardItem: null },
      { id: 'ach_forge_tier_12', title: '黃金領主突破',   desc: '鐵匠鋪達成 Tier 12【大突破】黃金領主',    target: 12, rewardGold: 1500,   rewardItem: null },
      { id: 'ach_forge_tier_18', title: '屠龍戰狂突破',   desc: '鐵匠鋪達成 Tier 18【大突破】屠龍戰狂',    target: 18, rewardGold: 3500,   rewardItem: 'undo' },
      { id: 'ach_forge_tier_24', title: '創世星辰突破',   desc: '鐵匠鋪達成 Tier 24【大突破】創世星辰',    target: 24, rewardGold: 8000,   rewardItem: 'hammer' },
      { id: 'ach_forge_tier_30', title: '蒼穹霸主突破',   desc: '鐵匠鋪達成 Tier 30【大突破】蒼穹霸主',    target: 30, rewardGold: 15000,  rewardItem: 'snipe' },
      { id: 'ach_forge_tier_36', title: '不朽神王突破',   desc: '鐵匠鋪達成 Tier 36【大突破】不朽神王',    target: 36, rewardGold: 25000,  rewardItem: 'snipe' },
      { id: 'ach_forge_tier_42', title: '次元主宰突破',   desc: '鐵匠鋪達成 Tier 42【大突破】次元主宰',    target: 42, rewardGold: 40000,  rewardItem: 'snipe' },
      { id: 'ach_forge_tier_48', title: '創世神話突破',   desc: '鐵匠鋪達成 Tier 48【大突破】創世神話',    target: 48, rewardGold: 60000,  rewardItem: 'snipe' },
      { id: 'ach_forge_tier_54', title: '始源主宰突破',   desc: '鐵匠鋪達成 Tier 54【大突破】始源主宰',    target: 54, rewardGold: 80000,  rewardItem: 'snipe' },
      { id: 'ach_forge_tier_60', title: '創世聖皇突破',   desc: '鐵匠鋪達成 Tier 60【大突破】創世聖皇',    target: 60, rewardGold: 100000, rewardItem: 'snipe' },
      { id: 'ach_forge_tier_66', icon: '👑', title: '萬古終焉天尊', desc: '鐵匠鋪達成 Tier 66【大突破】萬古終焉天尊', target: 66, rewardGold: 150000, rewardItem: 'snipe' }
    ]
  },

  // 4. 裝備轉蛋次數 (7 階，覆蓋至 2,000 抽)
  {
    familyId: 'gacha_pulls',
    category: 'camp',
    icon: '🎰',
    metric: 'totalGachaPulls',
    tiers: [
      { id: 'ach_gacha_10',   title: '初試手氣',     desc: '裝備轉蛋累計達 10 抽',    target: 10,   rewardGold: 400,   rewardItem: null },
      { id: 'ach_gacha_50',   title: '皇家收藏家',   desc: '裝備轉蛋累計達 50 抽',    target: 50,   rewardGold: 1500,  rewardItem: 'undo' },
      { id: 'ach_gacha_150',  title: '神兵鑑賞家',   desc: '裝備轉蛋累計達 150 抽',   target: 150,  rewardGold: 3500,  rewardItem: 'hammer' },
      { id: 'ach_gacha_400',  title: '秘寶大買家',   desc: '裝備轉蛋累計達 400 抽',   target: 400,  rewardGold: 8000,  rewardItem: 'snipe' },
      { id: 'ach_gacha_800',  title: '星輝軍火庫',   desc: '裝備轉蛋累計達 800 抽',   target: 800,  rewardGold: 15000, rewardItem: 'snipe' },
      { id: 'ach_gacha_1500', title: '千抽傳奇匠',   desc: '裝備轉蛋累計達 1,500 抽', target: 1500, rewardGold: 30000, rewardItem: 'snipe' },
      { id: 'ach_gacha_2000', icon: '👑', title: '萬象神裝主', desc: '裝備轉蛋累計達 2,000 抽', target: 2000, rewardGold: 50000, rewardItem: 'snipe' }
    ]
  },

  // 5. 歷史最高英雄戰力 (8 階，覆蓋至 524,288 終局)
  {
    familyId: 'hero_power',
    category: 'combat',
    icon: '🌟',
    metric: 'highestHeroPower',
    tiers: [
      { id: 'ach_power_64',     title: '初露鋒芒',       desc: '歷史最高英雄戰力達 64',      target: 64,     rewardGold: 250,   rewardItem: null },
      { id: 'ach_power_256',    icon: '✨', title: '覺醒之刃',   desc: '歷史最高英雄戰力達 256',     target: 256,    rewardGold: 600,   rewardItem: null },
      { id: 'ach_power_1024',   title: '千鈞戰神',       desc: '歷史最高英雄戰力達 1,024',   target: 1024,   rewardGold: 1500,  rewardItem: 'undo' },
      { id: 'ach_power_2048',   title: '2048 傳奇勇者',  desc: '歷史最高英雄戰力達 2,048',   target: 2048,   rewardGold: 3000,  rewardItem: 'snipe' },
      { id: 'ach_power_8192',   title: '破曉聖騎士',     desc: '歷史最高英雄戰力達 8,192',   target: 8192,   rewardGold: 8000,  rewardItem: 'snipe' },
      { id: 'ach_power_32768',  title: '蒼穹戰尊',       desc: '歷史最高英雄戰力達 32,768',  target: 32768,  rewardGold: 18000, rewardItem: 'snipe' },
      { id: 'ach_power_131072', title: '太古神威',       desc: '歷史最高英雄戰力達 131,072', target: 131072, rewardGold: 35000, rewardItem: 'snipe' },
      { id: 'ach_power_524288', icon: '👑', title: '52萬創世極限', desc: '歷史最高英雄戰力達 524,288', target: 524288, rewardGold: 70000, rewardItem: 'snipe' }
    ]
  },

  // 6. 累計斬殺魔物 (7 階，覆蓋至 50,000 隻)
  {
    familyId: 'monsters_slain',
    category: 'combat',
    icon: '👾',
    metric: 'totalMonstersSlain',
    tiers: [
      { id: 'ach_kills_50',    title: '魔物獵人',     desc: '累計斬殺 50 隻魔物',     target: 50,    rewardGold: 300,   rewardItem: null },
      { id: 'ach_kills_300',   title: '無雙斬將',     desc: '累計斬殺 300 隻魔物',    target: 300,   rewardGold: 1000,  rewardItem: 'hammer' },
      { id: 'ach_kills_1000',  icon: '💀', title: '千敵屠戮者', desc: '累計斬殺 1,000 隻魔物',  target: 1000,  rewardGold: 2500,  rewardItem: 'snipe' },
      { id: 'ach_kills_3000',  title: '荒野清道夫',   desc: '累計斬殺 3,000 隻魔物',  target: 3000,  rewardGold: 5000,  rewardItem: 'snipe' },
      { id: 'ach_kills_8000',  title: '深淵收割者',   desc: '累計斬殺 8,000 隻魔物',  target: 8000,  rewardGold: 10000, rewardItem: 'snipe' },
      { id: 'ach_kills_20000', title: '萬魔誅滅者',   desc: '累計斬殺 20,000 隻魔物', target: 20000, rewardGold: 20000, rewardItem: 'snipe' },
      { id: 'ach_kills_50000', icon: '👑', title: '終焉淨化神', desc: '累計斬殺 50,000 隻魔物', target: 50000, rewardGold: 40000, rewardItem: 'snipe' }
    ]
  },

  // 7. 累計討伐首領 (7 階，覆蓋至 500 隻)
  {
    familyId: 'bosses_slain',
    category: 'combat',
    icon: '👹',
    metric: 'totalBossesSlain',
    tiers: [
      { id: 'ach_boss_5',   title: '初戰領主',   desc: '累計討伐首領 5 次',   target: 5,   rewardGold: 400,   rewardItem: null },
      { id: 'ach_boss_20',  title: '首領剋星',   desc: '累計討伐首領 20 次',  target: 20,  rewardGold: 1000,  rewardItem: null },
      { id: 'ach_boss_50',  title: '霸主獵殺者', desc: '累計討伐首領 50 次',  target: 50,  rewardGold: 2500,  rewardItem: 'hammer' },
      { id: 'ach_boss_100', title: '百王斬首官', desc: '累計討伐首領 100 次', target: 100, rewardGold: 5000,  rewardItem: 'snipe' },
      { id: 'ach_boss_200', title: '古龍鎮壓者', desc: '累計討伐首領 200 次', target: 200, rewardGold: 10000, rewardItem: 'snipe' },
      { id: 'ach_boss_350', title: '魔神討伐軍', desc: '累計討伐首領 350 次', target: 350, rewardGold: 20000, rewardItem: 'snipe' },
      { id: 'ach_boss_500', icon: '👑', title: '諸神終結者', desc: '累計討伐首領 500 次', target: 500, rewardGold: 35000, rewardItem: 'snipe' }
    ]
  },

  // 8. 累計合成次數 (10 階，覆蓋至 100,000 次)
  {
    familyId: 'total_merges',
    category: 'combat',
    icon: '🔄',
    metric: 'totalMerges',
    tiers: [
      { id: 'ach_merge_100',    title: '合成學徒',   desc: '累計合成方塊達 100 次',     target: 100,    rewardGold: 250,   rewardItem: null },
      { id: 'ach_merge_500',    title: '戰術整編師', desc: '累計合成方塊達 500 次',     target: 500,    rewardGold: 600,   rewardItem: null },
      { id: 'ach_merge_2500',   title: '鍊金大師',   desc: '累計合成方塊達 2,500 次',   target: 2500,   rewardGold: 1200,  rewardItem: 'undo' },
      { id: 'ach_merge_10000',  title: '萬次融合手', desc: '累計合成方塊達 10,000 次',  target: 10000,  rewardGold: 2500,  rewardItem: 'hammer' },
      { id: 'ach_merge_20000',  title: '疾風推盤手', desc: '累計合成方塊達 20,000 次',  target: 20000,  rewardGold: 4500,  rewardItem: 'snipe' },
      { id: 'ach_merge_30000',  title: '矩陣構築師', desc: '累計合成方塊達 30,000 次',  target: 30000,  rewardGold: 7000,  rewardItem: 'snipe' },
      { id: 'ach_merge_40000',  title: '千錘百鍊',   desc: '累計合成方塊達 40,000 次',  target: 40000,  rewardGold: 10000, rewardItem: 'snipe' },
      { id: 'ach_merge_50000',  title: '神手匠師',   desc: '累計合成方塊達 50,000 次',  target: 50000,  rewardGold: 14000, rewardItem: 'snipe' },
      { id: 'ach_merge_70000',  title: '空間折疊者', desc: '累計合成方塊達 70,000 次',  target: 70000,  rewardGold: 20000, rewardItem: 'snipe' },
      { id: 'ach_merge_100000', icon: '👑', title: '十萬合成宗師', desc: '累計合成方塊達 100,000 次', target: 100000, rewardGold: 30000, rewardItem: 'snipe' }
    ]
  },

  // 9. 累計金幣收銀次數 (10 階，僅計算主動點擊收銀，覆蓋至 5,000 次)
  {
    familyId: 'gold_cashouts',
    category: 'combat',
    icon: '🪙',
    metric: 'totalGoldCashouts',
    tiers: [
      { id: 'ach_cashout_50',   title: '零錢袋',     desc: '戰鬥中手動點擊收銀達 50 次',    target: 50,   rewardGold: 250,   rewardItem: null },
      { id: 'ach_cashout_150',  title: '精打細算',   desc: '戰鬥中手動點擊收銀達 150 次',   target: 150,  rewardGold: 500,   rewardItem: null },
      { id: 'ach_cashout_300',  title: '王國掌櫃',   desc: '戰鬥中手動點擊收銀達 300 次',   target: 300,  rewardGold: 900,   rewardItem: null },
      { id: 'ach_cashout_500',  title: '金庫管理員', desc: '戰鬥中手動點擊收銀達 500 次',   target: 500,  rewardGold: 1500,  rewardItem: 'undo' },
      { id: 'ach_cashout_1000', title: '千金入袋',   desc: '戰鬥中手動點擊收銀達 1,000 次', target: 1000, rewardGold: 2500,  rewardItem: 'hammer' },
      { id: 'ach_cashout_1500', title: '富甲一方',   desc: '戰鬥中手動點擊收銀達 1,500 次', target: 1500, rewardGold: 4000,  rewardItem: 'snipe' },
      { id: 'ach_cashout_2000', title: '商會巨擘',   desc: '戰鬥中手動點擊收銀達 2,000 次', target: 2000, rewardGold: 6000,  rewardItem: 'snipe' },
      { id: 'ach_cashout_3000', title: '黃金大亨',   desc: '戰鬥中手動點擊收銀達 3,000 次', target: 3000, rewardGold: 9000,  rewardItem: 'snipe' },
      { id: 'ach_cashout_4000', title: '國庫柱石',   desc: '戰鬥中手動點擊收銀達 4,000 次', target: 4000, rewardGold: 13000, rewardItem: 'snipe' },
      { id: 'ach_cashout_5000', icon: '👑', title: '點金聖手', desc: '戰鬥中手動點擊收銀達 5,000 次', target: 5000, rewardGold: 20000, rewardItem: 'snipe' }
    ]
  },

  // 10. 累計技能施放次數 (6 階，覆蓋至 2,000 次)
  {
    familyId: 'skills_used',
    category: 'combat',
    icon: '⚡',
    metric: 'totalSkillsUsed',
    tiers: [
      { id: 'ach_skill_20',   title: '戰技初醒',   desc: '累計施放職業技能達 20 次',    target: 20,   rewardGold: 300,   rewardItem: null },
      { id: 'ach_skill_100',  title: '奧義連發',   desc: '累計施放職業技能達 100 次',   target: 100,  rewardGold: 1000,  rewardItem: 'undo' },
      { id: 'ach_skill_300',  title: '戰場指揮官', desc: '累計施放職業技能達 300 次',   target: 300,  rewardGold: 2500,  rewardItem: 'hammer' },
      { id: 'ach_skill_600',  title: '秘法宗師',   desc: '累計施放職業技能達 600 次',   target: 600,  rewardGold: 5000,  rewardItem: 'snipe' },
      { id: 'ach_skill_1200', title: '千技破陣',   desc: '累計施放職業技能達 1,200 次', target: 1200, rewardGold: 10000, rewardItem: 'snipe' },
      { id: 'ach_skill_2000', icon: '👑', title: '極限覺醒者', desc: '累計施放職業技能達 2,000 次', target: 2000, rewardGold: 20000, rewardItem: 'snipe' }
    ]
  }
];

export function getAchievementDefs(stageMode = null) {
  const mode = stageMode || getEditionProfile().stageMode;
  const defs = [];
  for (const fam of ACHIEVEMENT_FAMILIES) {
    const visibleTiers = fam.tiers.filter(t => !t.minStageMode || t.minStageMode === mode);
    const totalTiers = visibleTiers.length;
    visibleTiers.forEach((tier, idx) => {
      defs.push({
        id: tier.id,
        familyId: fam.familyId,
        category: fam.category,
        icon: tier.icon || fam.icon,
        title: tier.title,
        desc: tier.desc,
        target: tier.target,
        rewardGold: tier.rewardGold,
        rewardItem: tier.rewardItem || null,
        metric: fam.metric,
        tierIndex: idx + 1,
        totalTiers
      });
    });
  }
  return defs;
}

export const ACHIEVEMENT_DEFS = getAchievementDefs();

export class AchievementManager {
  constructor(customStorageKey = null) {
    this.storageKey = customStorageKey || getEditionStorageKey(STORAGE_KEY_BASE);
    this.claimedIds = new Set();
    this.hideClaimed = false;
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed.claimedIds)) {
            this.claimedIds = new Set(parsed.claimedIds);
          }
          if (typeof parsed.hideClaimed === 'boolean') {
            this.hideClaimed = parsed.hideClaimed;
          }
        }
      }
    } catch (e) {
      this.claimedIds = new Set();
      this.hideClaimed = false;
    }
  }

  save() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify({
        version: 2,
        claimedIds: Array.from(this.claimedIds),
        hideClaimed: this.hideClaimed
      }));
    } catch (e) {}
  }

  reset() {
    this.claimedIds = new Set();
    this.hideClaimed = false;
    this.save();
    try {
      localStorage.removeItem(this.storageKey);
    } catch (e) {}
  }

  setHideClaimed(hide) {
    this.hideClaimed = !!hide;
    this.save();
    return this.hideClaimed;
  }

  getMetricValue(metric, stageManager) {
    if (!stageManager) return 0;
    const career = stageManager.careerStats ? stageManager.careerStats.getSummary() : {};
    const daily = stageManager.dailyChallenge ? stageManager.dailyChallenge.getStatus() : {};
    switch (metric) {
      case 'dailyBestStreak':    return daily.bestStreakDays || 0;
      case 'highestStage':       return Math.max(career.highestStageCleared || 0, Math.max(0, (stageManager.unlockedStageId || 1) - 1));
      case 'baseStatTier':       return stageManager.baseStatTier || 1;
      case 'totalGachaPulls':    return career.totalGachaPulls || 0;
      case 'highestHeroPower':   return career.highestHeroPower || 0;
      case 'totalMonstersSlain': return career.totalMonstersSlain || 0;
      case 'totalBossesSlain':   return career.totalBossesSlain || 0;
      case 'totalMerges':        return career.totalMerges || 0;
      case 'totalGoldCashouts':  return career.totalGoldCashouts || 0;
      case 'totalSkillsUsed':    return career.totalSkillsUsed || 0;
      case 'forgeUpgrades':      return career.forgeUpgrades || 0;
      default: return 0;
    }
  }

  getAchievementList(stageManager, stageMode = null) {
    const defs = stageMode ? getAchievementDefs(stageMode) : getAchievementDefs();
    return defs.map(def => {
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

  /**
   * 階梯成就顯示清單：
   * - 每個家族中，已達成 (completed) 的所有階梯皆攤開顯示
   * - 每個家族中，未達成 (!completed) 的階梯僅顯示最靠近的一條
   * - 若 hideClaimed 為 true，則隱藏已領取 (claimed) 的條目（保留可領取與進行中）
   */
  getDisplayAchievementList(stageManager, options = {}) {
    const hideClaimed = (typeof options.hideClaimed === 'boolean') ? options.hideClaimed : this.hideClaimed;
    const all = this.getAchievementList(stageManager, options.stageMode || null);

    const familyMap = new Map();
    for (const item of all) {
      if (!familyMap.has(item.familyId)) {
        familyMap.set(item.familyId, []);
      }
      familyMap.get(item.familyId).push(item);
    }

    const visible = [];
    let hiddenClaimedCount = 0;

    for (const tiers of familyMap.values()) {
      let nextPendingAdded = false;
      for (const item of tiers) {
        if (item.completed) {
          if (item.claimed && hideClaimed) {
            hiddenClaimedCount++;
            continue;
          }
          visible.push(item);
        } else if (!nextPendingAdded) {
          visible.push(item);
          nextPendingAdded = true;
        }
      }
    }

    // 排序：可領取 ＞ 進行中 ＞ 已領取
    visible.sort((a, b) => {
      if (a.claimable !== b.claimable) return a.claimable ? -1 : 1;
      if (a.claimed !== b.claimed) return a.claimed ? 1 : -1;
      return 0;
    });

    return { items: visible, hiddenClaimedCount };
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
