// TacticalTrialConfigs.js: 《風塵英雄》風格「🧩 戰術試煉所」資料驅動題庫 (C-STORY-182)
// Designed to easily scale to 30~50+ puzzle & tactical stages without touching engine code.

import { TileType } from './Constants.js';

export const TRIAL_CATEGORIES = [
  { id: 'all',     label: '全部' },
  { id: 'basic',   label: '基礎走位' },
  { id: 'economy', label: '金幣騰空' },
  { id: 'combat',  label: '戰鬥策略' },
  { id: 'skill',   label: '技能道具' }
];

export const TACTICAL_TRIALS = [
  {
    id: 'trial_01_corner',
    order: 1,
    category: 'basic',
    difficulty: 1,
    icon: '📐',
    title: '第一課：角落蓄力術',
    desc: '保持最高戰力英雄於角落，連續吃下裝備合出 32 斬殺首領！',
    hint: '💡 思路：先「向左」吃掉 8 裝備升到 16，再「向上」吃掉 16 裝備升到 32，最後一擊斬殺魔物！',
    maxTurns: 3,
    disableRandomSpawn: true,
    fixedHeroPower: 8,
    rewardGold: 150,
    rewardItem: null,
    presetBoard: [
      { r: 4, c: 2, type: TileType.HERO, value: 8 },
      { r: 4, c: 0, type: TileType.EQUIPMENT, value: 8 },
      { r: 2, c: 0, type: TileType.EQUIPMENT, value: 16 },
      { r: 0, c: 0, type: TileType.MONSTER, value: 32 }
    ]
  },
  {
    id: 'trial_02_gold_gap',
    order: 2,
    category: 'economy',
    difficulty: 2,
    icon: '🪙',
    title: '第二課：金幣騰空術',
    desc: '金幣擋在英雄與魔物之間！如何在僅有 1 步的限制下直搗黃龍？',
    hint: '💡 思路：點擊場上金幣直接收銀不消耗步數！先點收金幣 (8) 騰出通道，再「向上」直接斬殺！',
    maxTurns: 1,
    disableRandomSpawn: true,
    fixedHeroPower: 16,
    rewardGold: 150,
    rewardItem: null,
    presetBoard: [
      { r: 4, c: 2, type: TileType.HERO, value: 16 },
      { r: 2, c: 2, type: TileType.GOLD, value: 8 },
      { r: 0, c: 2, type: TileType.MONSTER, value: 16 }
    ]
  },
  {
    id: 'trial_03_anti_merge',
    order: 3,
    category: 'combat',
    difficulty: 2,
    icon: '⚔️',
    title: '第三課：借力防合體',
    desc: '兩隻同階魔物 (8) 即將合體變強！運用走位錯開牠們並逐一擊破（不限步數，過關即勝）。',
    hint: '💡 思路：若一開始「向左」或「向右」會讓兩隻 8 合體成 16！先「向上」或「向下」錯開再各個擊破。',
    maxTurns: null,
    disableRandomSpawn: false,
    fixedHeroPower: 16,
    rewardGold: 200,
    rewardItem: 'undo',
    presetBoard: [
      { r: 4, c: 2, type: TileType.HERO, value: 16 },
      { r: 3, c: 2, type: TileType.EQUIPMENT, value: 4 },
      { r: 1, c: 1, type: TileType.MONSTER, value: 8 },
      { r: 1, c: 2, type: TileType.MONSTER, value: 8 }
    ]
  },
  {
    id: 'trial_04_combat_order',
    order: 4,
    category: 'combat',
    difficulty: 3,
    icon: '🧠',
    title: '第四課：減半回血順序',
    desc: '英雄斬殺魔物後戰力會減半！算準「減半後剛好吃裝翻倍」的 3 步破局順序。',
    hint: '💡 思路：1.「向上」斬殺 16 魔物（戰力減半變 8）→ 2.「向右」吃掉 8 裝備回升 16 → 3.「向右」斬殺第二隻 16！',
    maxTurns: 3,
    disableRandomSpawn: true,
    fixedHeroPower: 16,
    rewardGold: 250,
    rewardItem: null,
    presetBoard: [
      { r: 4, c: 0, type: TileType.HERO, value: 16 },
      { r: 0, c: 0, type: TileType.MONSTER, value: 16 },
      { r: 0, c: 2, type: TileType.EQUIPMENT, value: 8 },
      { r: 0, c: 4, type: TileType.MONSTER, value: 16 }
    ]
  },
  {
    id: 'trial_05_skill_rescue',
    order: 5,
    category: 'skill',
    difficulty: 3,
    icon: '⚡',
    title: '第五課：絕境道具翻盤',
    desc: '高階裝備擋死通道且僅剩 1 步！直接滑動必敗，唯有使用「破壞戰鎚」敲開通道或發動職業技能才能翻盤！',
    hint: '💡 思路：點擊右側「🔨 破壞戰鎚」敲掉擋在中間的 64 號裝備再「向上」斬殺，或直接發動職業技能一擊清場！',
    maxTurns: 1,
    disableRandomSpawn: true,
    fixedHeroPower: 32,
    readySkill: true,
    presetItems: { hammer: 1 },
    rewardGold: 300,
    rewardItem: 'hammer',
    presetBoard: [
      { r: 4, c: 0, type: TileType.HERO, value: 32 },
      { r: 4, c: 1, type: TileType.EQUIPMENT, value: 64 },
      { r: 2, c: 0, type: TileType.EQUIPMENT, value: 64 },
      { r: 0, c: 0, type: TileType.MONSTER, value: 32 }
    ]
  }
];
