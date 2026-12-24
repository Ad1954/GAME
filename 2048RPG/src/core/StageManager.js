// StageManager.js: Master Controller for Single-Stage Flow, Progression, and State in Commercial Edition

import { Board } from './Board.js';
import { MoveEngine } from './MoveEngine.js';
import { Spawner } from './Spawner.js';
import { GameEventBus } from './GameEventBus.js';
import { GachaEngine } from './GachaEngine.js';
import { InventoryManager } from './InventoryManager.js';
import { TutorialManager } from './TutorialManager.js';
import { TelemetryLogger } from './TelemetryLogger.js';
import { CareerStatsManager } from './CareerStatsManager.js';
import { DailyChallengeManager } from './DailyChallengeManager.js';
import { AchievementManager } from './AchievementManager.js';
import { TacticalTrialManager } from './TacticalTrialManager.js';
import { GoldMineManager } from './GoldMineManager.js';
import { 
  Events, 
  STAGE_CONFIGS, 
  BEGINNER_TRAINING_STAGES,
  getStageConfigById,
  BOARD_SIZE, 
  BASE_STAT_TIERS, 
  CHAPTER_CONFIGS, 
  MAX_ITEM_STACK, 
  getWarehouseUpgradeConfig,
  MAX_STAMINA,
  STAMINA_RECOVERY_INTERVAL_MS,
  INTERSTITIAL_AD_INTERVAL,
  DAILY_AD_GOLD_REWARD,
  DAILY_AD_MAX_COUNT,
  CURRENT_GAME_VERSION,
  TileType,
  CharacterClass,
  CHARACTER_SKILL_CONFIGS,
  getEditionProfile,
  getEditionStorageKey,
  readEditionStorageItem,
  removeEditionStorageItem,
  getDailyEconomyScaling,
  getGameNow,
  resetDevDayOffset
} from './Constants.js';

const SAVE_KEY = getEditionProfile().saveKey || '2048RPG_Commercial_Save_v1';
const ACTIVE_BATTLE_KEY = getEditionStorageKey('2048RPG_Commercial_Active_Battle_v1');
const DAILY_LOOP_KEY = getEditionStorageKey('2048RPG_DailyLoop_Save_v1');

export class StageManager {
  constructor(eventBus = new GameEventBus()) {
    this.eventBus = eventBus;
    this.saveVersion = CURRENT_GAME_VERSION;
    this.board = new Board(BOARD_SIZE);
    this.moveEngine = new MoveEngine(this.board);
    this.spawner = new Spawner(this.board);
    this.gachaEngine = new GachaEngine();
    this.inventory = new InventoryManager();
    this.tutorialManager = new TutorialManager(this);
    this.telemetry = new TelemetryLogger();
    this.careerStats = new CareerStatsManager();
    this.dailyChallenge = new DailyChallengeManager();
    this.achievements = new AchievementManager();
    this.tacticalTrials = new TacticalTrialManager();
    this.goldMine = new GoldMineManager(this);
    this.trainingSkipped = false;
    this.unlockedTrainingIndex = 1;
    this.armoryIntroGuided = false;
    this.forgeBreakthroughGuided = false;
    this._trialItemsBackup = null;

    // Auto-capture battle item & character skill telemetry + career stats
    this.eventBus.on(Events.ITEM_USED, (payload) => {
      if (this.careerStats && payload && payload.itemType) {
        this.careerStats.recordItemUsed(payload.itemType);
      }
      if (!this.telemetry) return;
      const itype = payload && payload.itemType ? String(payload.itemType).toUpperCase() : 'UNKNOWN';
      const target = (payload && typeof payload.r === 'number' && typeof payload.c === 'number')
        ? { r: payload.r, c: payload.c } : null;
      this.telemetry.recordBattleAction({
        action: `ITEM_${itype}`,
        turn: this.turnCount,
        target,
        board: this.board,
        detail: payload ? { itemType: payload.itemType } : null
      });
    });
    this.eventBus.on(Events.SKILL_USED, (payload) => {
      if (this.careerStats) {
        this.careerStats.recordSkillUsed();
      }
      if (!this.telemetry) return;
      this.telemetry.recordBattleAction({
        action: 'SKILL_USED',
        turn: this.turnCount,
        target: null,
        board: this.board,
        detail: payload ? { character: payload.character || this.selectedCharacter, isAutoRescue: !!payload.isAutoRescue } : null
      });
    });

    // Player Profile State
    this.gold = 1500;
    this.battleStartGold = 1500;
    this.unlockedStageId = 1;
    this.lastChallengedStageId = 1; // C-STORY-039: Track latest challenged stage
    this.clearedStages = {}; // { [stageId]: { stars: number, clearedCount: number } }
    this.gachaExp = 0; // Total pulls
    this.gachaLevel = 1;
    this.warehouseExpansionLevel = 0; // Warehouse capacity upgrades (C-STORY-022)

    // Stamina & Monetization Privileges (C-STORY-026)
    this.stamina = MAX_STAMINA;
    this.maxStamina = MAX_STAMINA;
    this.lastStaminaRecoverTime = Date.now();
    this.hasNoAdsPass = false;
    this.hasUnlimitedStamina = false;
    this.battleCountForAd = 0;
    this.dailyAdRemain = DAILY_AD_MAX_COUNT;
    this.lastDailyAdDate = getGameNow().toDateString();

    // Base Stat Tier Tech State (C-STORY-008)
    this.baseTier = 1;
    this.stageGoldEarned = 0;
    this.pendingWaves = [];

    // Emergency Items State (C-STORY-007)
    this.items = { undo: 0, hammer: 0, snipe: 0 };
    this.history = []; // Battle state snapshots

    // Character Class & Special Skills (C-STORY-093)
    this.selectedCharacter = CharacterClass.WARRIOR;
    this.characterLevels = { warrior: 0, archer: 0, merchant: 0 };
    this.skillChargeTurns = 0;
    this.isSkillReady = false;

    // Active Combat State
    this.currentStageConfig = null;
    this.isInBattle = false;
    this.isVictory = false;
    this.isGameOver = false;
    this.turnCount = 0;
    this.monstersKilled = 0;
    this.nextTilePreview = null; // C-STORY-041: Next Tile Preview { type, value }

    // Load persistent profile
    this.loadSaveData();
  }

  // C-STORY-041: Compute upcoming tile type and value for next turn
  rollNextTilePreview() {
    if (!this.isInBattle) {
      this.nextTilePreview = null;
      return null;
    }
    const nextTurn = this.turnCount + 1;
    // Check if next turn is scheduled for a Gold Drop
    if (nextTurn === this.nextGoldDropTurn) {
      let spawnVal = 0;
      if (this.remainingGoldBudget >= this.currentGoldValue) {
        spawnVal = this.currentGoldValue;
      } else if (this.remainingGoldBudget >= 4) {
        spawnVal = 4;
      }
      if (spawnVal > 0) {
        this.nextTilePreview = { type: TileType.GOLD, value: spawnVal };
        return this.nextTilePreview;
      }
    }
    // Otherwise it will be Equipment based on Base Stat Tier (or fixedBaseTier in Fair-Mode Daily Challenge)
    let tierConfig = this.getBaseTierConfig();
    if (this.currentStageConfig && this.currentStageConfig.isDailyChallenge && this.currentStageConfig.fixedBaseTier) {
      tierConfig = BASE_STAT_TIERS.find(t => t.tier === this.currentStageConfig.fixedBaseTier) || tierConfig;
    }
    const eqVal = this.spawner ? this.spawner.calculateTurnEquipmentValue(tierConfig) : 2;
    this.nextTilePreview = { type: TileType.EQUIPMENT, value: eqVal };
    return this.nextTilePreview;
  }

  // Load from localStorage
  loadSaveData() {
    try {
      const data = localStorage.getItem(SAVE_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        this.gold = typeof parsed.gold === 'number' ? parsed.gold : 1500;
        this.saveVersion = parsed.saveVersion || 'v1.0.0';
        if (this.saveVersion !== CURRENT_GAME_VERSION) {
          console.log(`[VersionMigration] Upgrading save version from ${this.saveVersion} to ${CURRENT_GAME_VERSION}`);
          this.saveVersion = CURRENT_GAME_VERSION;
        }
        this.unlockedStageId = parsed.unlockedStageId || 1;
        this.lastChallengedStageId = parsed.lastChallengedStageId || this.unlockedStageId || 1;
        this.clearedStages = parsed.clearedStages || {};
        this.gachaExp = typeof parsed.gachaExp === 'number' ? parsed.gachaExp : 0;
        this.gachaLevel = this.gachaEngine.calculateLevel(this.gachaExp);
        this.baseTier = typeof parsed.baseTier === 'number' ? parsed.baseTier : 1;
        this.warehouseExpansionLevel = typeof parsed.warehouseExpansionLevel === 'number' ? parsed.warehouseExpansionLevel : 0;
        this.trainingSkipped = !!parsed.trainingSkipped;
        const legacyPassedStage1 = (this.unlockedStageId >= 2 || !!this.clearedStages[1]);
        const legacyPassedStage5 = (this.unlockedStageId >= 6 || !!this.clearedStages[5]);
        this.unlockedTrainingIndex = typeof parsed.unlockedTrainingIndex === 'number'
          ? parsed.unlockedTrainingIndex
          : ((this.trainingSkipped || legacyPassedStage1) ? 10 : 1);
        this.armoryIntroGuided = typeof parsed.armoryIntroGuided === 'boolean'
          ? parsed.armoryIntroGuided
          : legacyPassedStage5;
        this.forgeBreakthroughGuided = !!parsed.forgeBreakthroughGuided;

        // Stamina & Privileges (C-STORY-026)
        this.stamina = typeof parsed.stamina === 'number' ? parsed.stamina : MAX_STAMINA;
        this.lastStaminaRecoverTime = typeof parsed.lastStaminaRecoverTime === 'number' ? parsed.lastStaminaRecoverTime : Date.now();
        this.hasNoAdsPass = !!parsed.hasNoAdsPass;
        this.hasUnlimitedStamina = !!parsed.hasUnlimitedStamina;
        this.battleCountForAd = typeof parsed.battleCountForAd === 'number' ? parsed.battleCountForAd : 0;
        this.dailyAdRemain = typeof parsed.dailyAdRemain === 'number' ? parsed.dailyAdRemain : DAILY_AD_MAX_COUNT;
        this.lastDailyAdDate = parsed.lastDailyAdDate || getGameNow().toDateString();

        if (getGameNow().toDateString() !== this.lastDailyAdDate) {
          this.dailyAdRemain = DAILY_AD_MAX_COUNT;
          this.lastDailyAdDate = getGameNow().toDateString();
        }

        if (parsed.items) {
          this.items = {
            undo: Math.min(MAX_ITEM_STACK, typeof parsed.items.undo === 'number' ? parsed.items.undo : 0),
            hammer: Math.min(MAX_ITEM_STACK, typeof parsed.items.hammer === 'number' ? parsed.items.hammer : 0),
            snipe: Math.min(MAX_ITEM_STACK, typeof parsed.items.snipe === 'number' ? parsed.items.snipe : 0)
          };
        } else {
          this.items = { undo: 0, hammer: 0, snipe: 0 };
        }

        // Character Class & Skills (C-STORY-093)
        if (parsed.selectedCharacter && CHARACTER_SKILL_CONFIGS[parsed.selectedCharacter]) {
          this.selectedCharacter = parsed.selectedCharacter;
        }
        if (parsed.characterLevels) {
          this.characterLevels = {
            warrior: typeof parsed.characterLevels.warrior === 'number' ? parsed.characterLevels.warrior : 0,
            archer: typeof parsed.characterLevels.archer === 'number' ? parsed.characterLevels.archer : 0,
            merchant: typeof parsed.characterLevels.merchant === 'number' ? parsed.characterLevels.merchant : 0
          };
        }

        if (parsed.inventory) {
          this.inventory.deserialize(parsed.inventory);
        }
        this.inventory.setCapacity(24 + this.warehouseExpansionLevel * 4);
        this.checkStaminaRecovery(false);
      }
    } catch (e) {
      console.warn('Failed to load save data, using defaults', e);
    }
  }

  // Save to localStorage
  saveData() {
    try {
      const payload = {
        saveVersion: this.saveVersion || CURRENT_GAME_VERSION,
        gold: this.gold,
        unlockedStageId: this.unlockedStageId,
        lastChallengedStageId: this.lastChallengedStageId || 1,
        clearedStages: this.clearedStages,
        gachaExp: this.gachaExp,
        inventory: this.inventory.serialize(),
        items: this.items,
        baseTier: this.baseTier,
        warehouseExpansionLevel: this.warehouseExpansionLevel,
        trainingSkipped: this.trainingSkipped,
        unlockedTrainingIndex: this.unlockedTrainingIndex,
        armoryIntroGuided: this.armoryIntroGuided,
        forgeBreakthroughGuided: this.forgeBreakthroughGuided,
        selectedCharacter: this.selectedCharacter,
        characterLevels: this.characterLevels,
        stamina: this.stamina,
        lastStaminaRecoverTime: this.lastStaminaRecoverTime,
        hasNoAdsPass: this.hasNoAdsPass,
        hasUnlimitedStamina: this.hasUnlimitedStamina,
        battleCountForAd: this.battleCountForAd,
        dailyAdRemain: this.dailyAdRemain,
        lastDailyAdDate: this.lastDailyAdDate
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch (e) {
      console.warn('Failed to write save data', e);
    }
  }

  // Reset all save data
  resetSaveData() {
    this.saveVersion = CURRENT_GAME_VERSION;
    this.gold = 1500;
    this.unlockedStageId = 1;
    this.lastChallengedStageId = 1;
    this.clearedStages = {};
    this.gachaExp = 0;
    this.gachaLevel = 1;
    this.baseTier = 1;
    this.warehouseExpansionLevel = 0;
    this.trainingSkipped = false;
    this.unlockedTrainingIndex = 1;
    this.armoryIntroGuided = false;
    this.forgeBreakthroughGuided = false;
    this._trialItemsBackup = null;
    this.selectedCharacter = CharacterClass.WARRIOR;
    this.characterLevels = { warrior: 0, archer: 0, merchant: 0 };
    this.skillChargeTurns = 0;
    this.isSkillReady = false;
    this.stamina = MAX_STAMINA;
    this.maxStamina = MAX_STAMINA;
    this.lastStaminaRecoverTime = Date.now();
    this.hasNoAdsPass = false;
    this.hasUnlimitedStamina = false;
    this.battleCountForAd = 0;
    resetDevDayOffset();
    this.dailyAdRemain = DAILY_AD_MAX_COUNT;
    this.lastDailyAdDate = getGameNow().toDateString();
    this.items = { undo: 0, hammer: 0, snipe: 0 };
    this.history = [];
    this.inventory = new InventoryManager();
    try {
      localStorage.removeItem(SAVE_KEY);
      removeEditionStorageItem('2048RPG_Tutorial_Completed');
      localStorage.removeItem(DAILY_LOOP_KEY);
      if (this.dailyLoopManager) {
        this.dailyLoopManager.resetAll();
      }
      if (this.careerStats) {
        this.careerStats.reset();
        localStorage.removeItem(this.careerStats.storageKey);
      }
      if (this.dailyChallenge) {
        this.dailyChallenge.reset();
      }
      if (this.achievements) {
        this.achievements.reset();
      }
      if (this.tacticalTrials) {
        this.tacticalTrials.reset();
      }
      if (this.goldMine) {
        this.goldMine.reset();
      }
      if (this.tutorialManager) {
        this.tutorialManager.isCompleted = false;
      }
    } catch (e) {
      // ignore
    }
    this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
    this.eventBus.emit(Events.INVENTORY_CHANGED, { items: this.inventory.items });
    this.eventBus.emit(Events.ITEMS_CHANGED, { items: this.items });
    this.eventBus.emit(Events.BASE_TIER_UPGRADED, { tier: this.baseTier, tierConfig: this.getBaseTierConfig() });
    this.eventBus.emit(Events.EQUIPMENT_CHANGED, { equippedItem: null });
    this.eventBus.emit(Events.STAMINA_CHANGED, {
      stamina: this.stamina,
      maxStamina: this.maxStamina,
      hasUnlimitedStamina: this.hasUnlimitedStamina
    });
    this.eventBus.emit(Events.PRIVILEGE_CHANGED, {
      hasNoAdsPass: this.hasNoAdsPass,
      hasUnlimitedStamina: this.hasUnlimitedStamina
    });
  }

  // Claim Free Test Emergency Items (C-STORY-007, C-STORY-022 Max 999)
  claimTestItems(count = 5) {
    this.items.undo = Math.min(MAX_ITEM_STACK, (this.items.undo || 0) + count);
    this.items.hammer = Math.min(MAX_ITEM_STACK, (this.items.hammer || 0) + count);
    this.items.snipe = Math.min(MAX_ITEM_STACK, (this.items.snipe || 0) + count);
    this.saveData();
    this.eventBus.emit(Events.ITEMS_CHANGED, { items: this.items, delta: count });
    return { ...this.items };
  }

  getItemCount(type) {
    return this.items[type] || 0;
  }

  // Add Gold (C-STORY-101)
  addGold(amount = 0) {
    if (amount <= 0) return this.gold;
    this.gold += amount;
    this.saveData();
    if (this.eventBus) {
      this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold, delta: amount });
    }
    return this.gold;
  }

  // Add Item (C-STORY-101)
  addItem(type, count = 1) {
    if (!type || count <= 0) return;
    this.items[type] = Math.min(MAX_ITEM_STACK, (this.items[type] || 0) + count);
    this.saveData();
    if (this.eventBus) {
      this.eventBus.emit(Events.ITEMS_CHANGED, { items: this.items, itemType: type, delta: count });
    }
    return this.items[type];
  }

  // Warehouse Expansion (C-STORY-022)
  getWarehouseConfig() {
    return getWarehouseUpgradeConfig(this.warehouseExpansionLevel);
  }

  upgradeWarehouse() {
    const config = this.getWarehouseConfig();
    if (this.gold < config.cost) {
      return { success: false, reason: `金幣不足！擴充需要 ${config.cost} 🪙（持有: ${this.gold} 🪙）` };
    }

    const goldBefore = this.gold;
    this.gold -= config.cost;
    this.warehouseExpansionLevel++;
    this.inventory.upgradeCapacity(4);
    this.saveData();

    this.telemetry.recordTownAction({
      action: 'WAREHOUSE_UPGRADE',
      goldBefore,
      goldAfter: this.gold,
      techTier: this.baseTier,
      equippedPower: this.inventory.getEquippedPower(),
      detail: { level: this.warehouseExpansionLevel, newCapacity: this.inventory.maxCapacity, cost: config.cost }
    });
    if (this.careerStats) this.careerStats.recordWarehouseUpgrade();

    this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
    this.eventBus.emit(Events.WAREHOUSE_EXPANDED, {
      level: this.warehouseExpansionLevel,
      newCapacity: this.inventory.maxCapacity,
      cost: config.cost
    });
    this.eventBus.emit(Events.INVENTORY_CHANGED, { items: this.inventory.items });

    return {
      success: true,
      level: this.warehouseExpansionLevel,
      newCapacity: this.inventory.maxCapacity,
      cost: config.cost
    };
  }

  // Base Stat Tier Methods (C-STORY-008 & C-STORY-106)
  getBaseTierConfig() {
    return BASE_STAT_TIERS.find(t => t.tier === this.baseTier) || BASE_STAT_TIERS[0];
  }

  getNextBaseTierConfig() {
    return BASE_STAT_TIERS.find(t => t.tier === this.baseTier + 1) || null;
  }

  getHighestOwnedOrEquippedWeapon() {
    const equippedVal = this.inventory && this.inventory.equippedItem ? (this.inventory.equippedItem.value || 0) : 0;
    const invItems = (this.inventory && Array.isArray(this.inventory.items)) ? this.inventory.items : [];
    const maxInvVal = invItems.length > 0 ? Math.max(...invItems.map(it => it.value || 0)) : 0;
    return Math.max(equippedVal, maxInvVal);
  }

  upgradeBaseTier() {
    const next = this.getNextBaseTierConfig();
    if (!next) {
      const maxT = BASE_STAT_TIERS.length > 0 ? BASE_STAT_TIERS[BASE_STAT_TIERS.length - 1].tier : 66;
      return { success: false, reason: `王國軍備科技已達最高階級 (Tier ${maxT})！` };
    }
    // Check gear gate requirement (C-STORY-024 & C-STORY-106: checks both equipped & inventory items)
    const highestGearVal = this.getHighestOwnedOrEquippedWeapon();
    if (next.minEquippedWeapon && (!highestGearVal || highestGearVal < next.minEquippedWeapon)) {
      return {
        success: false,
        reason: `裝備實力不足！需先持有或穿戴 Tier ${next.minEquippedWeapon} 以上的裝備，王國工坊才能研發此項大突破科技！`
      };
    }
    if (this.gold < next.cost) {
      return { success: false, reason: `金幣不足！升級需要 ${next.cost} 🪙（持有: ${this.gold} 🪙）` };
    }

    const goldBefore = this.gold;
    this.gold -= next.cost;
    this.baseTier = next.tier;
    this.saveData();

    this.telemetry.recordTownAction({
      action: 'FORGE_UPGRADE',
      goldBefore,
      goldAfter: this.gold,
      techTier: this.baseTier,
      equippedPower: this.inventory.getEquippedPower(),
      detail: { tier: this.baseTier, name: next.name, cost: next.cost, isMajor: !!next.isMajor }
    });
    if (this.careerStats) this.careerStats.recordForgeUpgrade();

    this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
    this.eventBus.emit(Events.BASE_TIER_UPGRADED, {
      tier: this.baseTier,
      tierConfig: next,
      isMajor: next.isMajor
    });

    return { success: true, tier: this.baseTier, tierConfig: next };
  }

  // Claim 10,000 Free Test Gold
  claimTestGold(amount = 10000) {
    this.gold += amount;
    this.saveData();
    this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold, delta: amount });
    return this.gold;
  }

  // Pull Gacha (1 or 10 times)
  pullGacha(times = 1) {
    const cost = (times === 10) ? 1000 : (times * 100);
    if (this.gold < cost) {
      return { success: false, reason: '金幣不足，請先領取測試金幣或通關獲取！' };
    }
    if (!this.inventory.canAdd(times)) {
      return { success: false, reason: '裝備背包已滿，請先進行合成整理！' };
    }

    const goldBefore = this.gold;
    this.gold -= cost;
    const oldLevel = this.gachaLevel;
    this.gachaExp += times;
    this.gachaLevel = this.gachaEngine.calculateLevel(this.gachaExp);
    const levelUp = this.gachaLevel > oldLevel;

    // Roll items
    const rolledValues = this.gachaEngine.rollMulti(this.gachaLevel, times);
    const addedItems = this.inventory.addItems(rolledValues);

    // Roll bonus emergency items: Exactly 1 for 10-pull, 0 for 1-pull (C-STORY-037)
    const bonusItems = [];
    if (times === 10) {
      const bonus = this.gachaEngine.rollBonusItemForTenPull();
      if (bonus) {
        bonusItems.push(bonus);
        this.items[bonus.type] = Math.min(MAX_ITEM_STACK, (this.items[bonus.type] || 0) + 1);
      }
    }
    if (bonusItems.length > 0) {
      this.eventBus.emit(Events.ITEMS_CHANGED, { items: this.items });
    }

    this.saveData();
    this.telemetry.recordTownAction({
      action: 'GACHA_PULL',
      goldBefore,
      goldAfter: this.gold,
      techTier: this.baseTier,
      equippedPower: this.inventory.getEquippedPower(),
      detail: { times, cost, rolledValues, bonusItems: bonusItems.map(b => b.type), gachaLevel: this.gachaLevel }
    });
    if (this.careerStats) this.careerStats.recordGachaPull(times);
    this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
    this.eventBus.emit(Events.INVENTORY_CHANGED, { items: this.inventory.items });
    this.eventBus.emit(Events.GACHA_PULLED, {
      items: addedItems,
      bonusItems,
      exp: this.gachaExp,
      level: this.gachaLevel,
      levelUp
    });
    if (levelUp) {
      this.eventBus.emit(Events.GACHA_LEVEL_UP, { level: this.gachaLevel });
    }

    return {
      success: true,
      items: addedItems,
      bonusItems,
      cost,
      level: this.gachaLevel,
      exp: this.gachaExp,
      levelUp
    };
  }

  // Batch Auto-Merge items in inventory
  batchAutoMerge() {
    const result = this.inventory.batchAutoMerge();
    this.saveData();
    if (result && result.mergedCount > 0) {
      this.telemetry.recordTownAction({
        action: 'BATCH_AUTO_MERGE',
        goldBefore: this.gold,
        goldAfter: this.gold,
        techTier: this.baseTier,
        equippedPower: this.inventory.getEquippedPower(),
        detail: { mergedCount: result.mergedCount }
      });
    }
    this.eventBus.emit(Events.INVENTORY_CHANGED, { items: this.inventory.items });
    if (result && result.mergedCount > 0) {
      this.eventBus.emit(Events.TILE_MERGED, { count: result.mergedCount, source: 'inventory_auto' });
    }
    return result;
  }

  // Equip item
  equipItem(itemId) {
    const prevPower = this.inventory.getEquippedPower();
    const res = this.inventory.equip(itemId);
    if (res.success) {
      this.saveData();
      this.telemetry.recordTownAction({
        action: 'EQUIP_CHANGE',
        goldBefore: this.gold,
        goldAfter: this.gold,
        techTier: this.baseTier,
        equippedPower: this.inventory.getEquippedPower(),
        detail: { prevPower, newPower: this.inventory.getEquippedPower(), itemId }
      });
      this.eventBus.emit(Events.EQUIPMENT_CHANGED, { equippedItem: this.inventory.equippedItem });
      this.eventBus.emit(Events.INVENTORY_CHANGED, { items: this.inventory.items });
    }
    return res;
  }

  // Unequip item
  unequipItem() {
    const prevPower = this.inventory.getEquippedPower();
    const res = this.inventory.unequip();
    if (res.success) {
      this.saveData();
      this.telemetry.recordTownAction({
        action: 'EQUIP_UNEQUIP',
        goldBefore: this.gold,
        goldAfter: this.gold,
        techTier: this.baseTier,
        equippedPower: this.inventory.getEquippedPower(),
        detail: { prevPower }
      });
      this.eventBus.emit(Events.EQUIPMENT_CHANGED, { equippedItem: null });
      this.eventBus.emit(Events.INVENTORY_CHANGED, { items: this.inventory.items });
    }
    return res;
  }

  // Manual fusion
  manualMergeItems(id1, id2) {
    const res = this.inventory.mergeItems(id1, id2);
    if (res.success) {
      this.saveData();
      this.telemetry.recordTownAction({
        action: 'EQUIP_MERGE',
        goldBefore: this.gold,
        goldAfter: this.gold,
        techTier: this.baseTier,
        equippedPower: this.inventory.getEquippedPower(),
        detail: { newItemValue: res.newItem ? res.newItem.value : null }
      });
      this.eventBus.emit(Events.INVENTORY_CHANGED, { items: this.inventory.items });
      this.eventBus.emit(Events.TILE_MERGED, { count: 1, source: 'inventory_manual' });
    }
    return res;
  }

  // ==========================================
  // C-STORY-026: STAMINA & AD MONETIZATION
  // ==========================================
  checkStaminaRecovery(emit = true) {
    if (this.hasUnlimitedStamina) {
      this.stamina = this.maxStamina;
      return { recovered: 0, stamina: this.stamina };
    }
    if (this.stamina >= this.maxStamina) {
      this.lastStaminaRecoverTime = Date.now();
      return { recovered: 0, stamina: this.stamina };
    }

    const now = Date.now();
    const elapsed = now - this.lastStaminaRecoverTime;
    const recoveredPoints = Math.floor(elapsed / STAMINA_RECOVERY_INTERVAL_MS);

    if (recoveredPoints > 0) {
      this.stamina = Math.min(this.maxStamina, this.stamina + recoveredPoints);
      this.lastStaminaRecoverTime += recoveredPoints * STAMINA_RECOVERY_INTERVAL_MS;
      if (this.stamina >= this.maxStamina) {
        this.lastStaminaRecoverTime = now;
      }
      this.saveData();
      if (emit) {
        this.eventBus.emit(Events.STAMINA_CHANGED, {
          stamina: this.stamina,
          maxStamina: this.maxStamina,
          hasUnlimitedStamina: this.hasUnlimitedStamina
        });
      }
    }

    return { recovered: recoveredPoints, stamina: this.stamina };
  }

  getStaminaRecoveryRemainingMs() {
    if (this.hasUnlimitedStamina || this.stamina >= this.maxStamina) return 0;
    const elapsed = Math.max(0, Date.now() - (this.lastStaminaRecoverTime || Date.now()));
    const rem = STAMINA_RECOVERY_INTERVAL_MS - (elapsed % STAMINA_RECOVERY_INTERVAL_MS);
    return rem === 0 ? STAMINA_RECOVERY_INTERVAL_MS : rem;
  }

  canStartStage() {
    this.checkStaminaRecovery(true);
    return this.hasUnlimitedStamina || this.stamina > 0;
  }

  consumeStaminaOnDefeat() {
    if (this.currentStageConfig && this.currentStageConfig.isPracticePuzzle) return;
    if (this.hasUnlimitedStamina) return;
    if (this.stamina === this.maxStamina) {
      this.lastStaminaRecoverTime = Date.now();
    }
    this.stamina = Math.max(0, this.stamina - 1);
    this.saveData();
    this.eventBus.emit(Events.STAMINA_CHANGED, {
      stamina: this.stamina,
      maxStamina: this.maxStamina,
      hasUnlimitedStamina: this.hasUnlimitedStamina
    });
  }

  refillStamina(amount = MAX_STAMINA) {
    this.stamina = Math.min(this.maxStamina, this.stamina + amount);
    if (this.stamina >= this.maxStamina) {
      this.lastStaminaRecoverTime = Date.now();
    }
    this.saveData();
    this.eventBus.emit(Events.STAMINA_CHANGED, {
      stamina: this.stamina,
      maxStamina: this.maxStamina,
      hasUnlimitedStamina: this.hasUnlimitedStamina
    });
  }

  recordBattleEnd() {
    this.battleCountForAd++;
    this.saveData();
    const triggerAd = !this.hasNoAdsPass && (this.battleCountForAd % INTERSTITIAL_AD_INTERVAL === 0);
    return { triggerAd, count: this.battleCountForAd };
  }

  buyNoAdsPass() {
    this.hasNoAdsPass = true;
    this.saveData();
    this.eventBus.emit(Events.PRIVILEGE_CHANGED, {
      hasNoAdsPass: this.hasNoAdsPass,
      hasUnlimitedStamina: this.hasUnlimitedStamina
    });
    return { success: true };
  }

  buyUnlimitedStaminaPass() {
    this.hasUnlimitedStamina = true;
    this.stamina = this.maxStamina;
    this.saveData();
    this.eventBus.emit(Events.PRIVILEGE_CHANGED, {
      hasNoAdsPass: this.hasNoAdsPass,
      hasUnlimitedStamina: this.hasUnlimitedStamina
    });
    this.eventBus.emit(Events.STAMINA_CHANGED, {
      stamina: this.stamina,
      maxStamina: this.maxStamina,
      hasUnlimitedStamina: this.hasUnlimitedStamina
    });
    return { success: true };
  }

  refreshDailyAdQuota() {
    const today = getGameNow().toDateString();
    if (today !== this.lastDailyAdDate) {
      this.dailyAdRemain = DAILY_AD_MAX_COUNT;
      this.lastDailyAdDate = today;
      this.saveData();
      return true;
    }
    return false;
  }

  claimDailyAdGold() {
    this.refreshDailyAdQuota();

    if (this.dailyAdRemain <= 0) {
      return { success: false, reason: '今日福利廣告獎勵已全數領取完畢！' };
    }

    const goldBefore = this.gold;
    const scaling = getDailyEconomyScaling(this.unlockedStageId);
    const scaledReward = Math.round(DAILY_AD_GOLD_REWARD * scaling.dailyMult);
    this.dailyAdRemain--;
    this.claimTestGold(scaledReward);
    this.saveData();

    this.telemetry.recordTownAction({
      action: 'AD_GOLD_REWARD',
      goldBefore,
      goldAfter: this.gold,
      techTier: this.baseTier,
      equippedPower: this.inventory.getEquippedPower(),
      detail: { reward: scaledReward, mult: scaling.dailyMult, remain: this.dailyAdRemain }
    });

    return {
      success: true,
      reward: scaledReward,
      mult: scaling.dailyMult,
      remain: this.dailyAdRemain,
      totalGold: this.gold
    };
  }

  // Starts a Fair-Mode (Option A) Daily Challenge Stage (slot 1 or 2; same stamina rule as main stages: victory costs 0, defeat costs 1; locked once cleared today)
  startDailyChallenge(slotIndex = 1, dateKey) {
    if (!this.dailyChallenge) return null;
    const slot = slotIndex === 2 ? 2 : 1;
    const clearedSlots = this.dailyChallenge.getClearedSlots(dateKey);
    if (clearedSlots.includes(slot)) {
      return null;
    }
    const config = this.dailyChallenge.generateDailyStageConfig(dateKey, slot, this.unlockedStageId);
    return this._startCustomStageConfig(config, config.fixedHeroPower || 8);
  }

  _startCustomStageConfig(config, actualHeroPower) {
    if (!config) return null;
    this.currentStageConfig = config;
    this.isInBattle = true;
    this.isVictory = false;
    this.isGameOver = false;
    this.turnCount = 0;
    this.monstersKilled = 0;
    this.stageGoldEarned = 0;
    this.inBattleGold = 0;
    this.battleStartGold = this.gold;
    if (this.tutorialManager) {
      this.tutorialManager.isActive = false;
    }

    const budget = config.goldPool || 160;
    this.goldSpawnBudget = budget;
    this.remainingGoldBudget = budget;
    this.currentGoldValue = 8;
    this.goldDropsCount = 0;
    this.goldDropInterval = 8;
    this.nextGoldDropTurn = 8;

    this.pendingWaves = (config.waves && Array.isArray(config.waves))
      ? JSON.parse(JSON.stringify(config.waves))
      : [];
    this.history = [];

    this.board.clear();
    this.moveEngine = new MoveEngine(this.board);
    this.spawner = new Spawner(this.board);

    const heroCol = Math.floor(Math.random() * 5);
    this.spawner.spawnHero(actualHeroPower, { r: 4, c: heroCol });

    if (config.monsters && config.monsters.length > 0) {
      const positions = this.getRandomPlacementPositions(config.monsters.length);
      config.monsters.forEach((mDef, idx) => {
        const pos = positions[idx] || { r: 0, c: 2 };
        if (typeof mDef === 'object' && mDef !== null) {
          this.spawner.spawnMonster(mDef.value, pos, mDef);
        } else {
          this.spawner.spawnMonster(mDef, pos);
        }
      });
    }

    if (config.starterEquipment && config.starterEquipment.length > 0) {
      config.starterEquipment.forEach(eqVal => {
        const empty = this.board.getEmptyCells();
        if (empty.length > 0) {
          const cell = empty[Math.floor(Math.random() * empty.length)];
          this.spawner.spawnEquipment(eqVal, cell);
        }
      });
    }

    this.rollNextTilePreview();

    const maxCd = this.getCharacterSkillCooldown();
    let instantReady = true;
    if (typeof localStorage !== 'undefined') {
      try {
        instantReady = (readEditionStorageItem('rpg_2048_instant_skill_ready') !== 'false');
      } catch (e) {}
    }
    this.skillChargeTurns = instantReady ? maxCd : 0;
    this.isSkillReady = instantReady;
    this.eventBus.emit(Events.SKILL_CHARGE_CHANGED, {
      character: this.selectedCharacter,
      chargeTurns: this.skillChargeTurns,
      maxTurns: maxCd,
      isReady: this.isSkillReady
    });

    if (this.careerStats) this.careerStats.recordBattleStart(config.id);
    this.emitState();
    return config;
  }

  skipTrainingZone() {
    this.trainingSkipped = true;
    this.unlockedTrainingIndex = 10;
    this.unlockedStageId = Math.max(1, this.unlockedStageId || 1);
    this.lastChallengedStageId = Math.max(1, this.unlockedStageId || 1);
    this.saveData();
    this.eventBus.emit(Events.STAGE_UNLOCKED, { stageId: this.unlockedStageId, trainingSkipped: true });
    return { success: true, unlockedStageId: this.unlockedStageId };
  }

  isGearUnlocked() {
    if (!this.isArmoryUnlocked()) return false;
    return !!(
      this.armoryIntroGuided ||
      (this.gachaExp || 0) >= 10 ||
      (this.inventory && Array.isArray(this.inventory.items) && this.inventory.items.length > 0) ||
      (this.unlockedStageId || 1) >= 2
    );
  }

  markArmoryIntroGuided() {
    this.armoryIntroGuided = true;
    this.saveData();
  }

  isArmoryUnlocked() {
    return !!(
      this.trainingSkipped ||
      (this.unlockedTrainingIndex || 1) >= 6 ||
      (this.unlockedStageId || 1) >= 2 ||
      (this.clearedStages && (this.clearedStages['T5'] || this.clearedStages[1]))
    );
  }

  markForgeBreakthroughGuided() {
    this.forgeBreakthroughGuided = true;
    this.saveData();
  }

  _restoreTrialItemsBackup() {
    if (this._trialItemsBackup) {
      this.items = { ...this._trialItemsBackup };
      this._trialItemsBackup = null;
      this.eventBus.emit(Events.ITEMS_CHANGED, { items: this.items });
    }
  }

  startTacticalTrial(trialId) {
    if (!this.tacticalTrials) return null;
    const config = this.tacticalTrials.buildStageConfig(trialId);
    if (!config) return null;

    this._restoreTrialItemsBackup();
    if (config.presetItems) {
      this._trialItemsBackup = { ...this.items };
      this.items = {
        undo: config.presetItems.undo || 0,
        hammer: config.presetItems.hammer || 0,
        snipe: config.presetItems.snipe || 0
      };
      this.eventBus.emit(Events.ITEMS_CHANGED, { items: this.items });
    }

    this.currentStageConfig = config;
    this.isInBattle = true;
    this.isVictory = false;
    this.isGameOver = false;
    this.turnCount = 0;
    this.monstersKilled = 0;
    this.stageGoldEarned = 0;
    this.inBattleGold = 0;
    this.battleStartGold = this.gold;
    if (this.tutorialManager) {
      this.tutorialManager.isActive = false;
    }

    this.goldSpawnBudget = 0;
    this.remainingGoldBudget = 0;
    this.currentGoldValue = 4;
    this.goldDropsCount = 0;
    this.goldDropInterval = 8;
    this.nextGoldDropTurn = Infinity;
    this.pendingWaves = [];
    this.history = [];

    this.board.clear();
    this.moveEngine = new MoveEngine(this.board);
    this.spawner = new Spawner(this.board);

    for (const cell of (config.presetBoard || [])) {
      const pos = { r: cell.r, c: cell.c };
      if (cell.type === TileType.HERO) this.spawner.spawnHero(cell.value, pos);
      else if (cell.type === TileType.MONSTER) this.spawner.spawnMonster(cell.value, pos);
      else if (cell.type === TileType.EQUIPMENT) this.spawner.spawnEquipment(cell.value, pos);
      else if (cell.type === TileType.GOLD) this.spawner.spawnGold(cell.value, pos);
    }

    if (config.disableRandomSpawn) {
      this.nextTilePreview = null;
      this.eventBus.emit(Events.NEXT_TILE_CHANGED, { nextTile: null });
    } else {
      this.rollNextTilePreview();
    }

    const maxCd = this.getCharacterSkillCooldown();
    this.skillChargeTurns = config.readySkill ? maxCd : 0;
    this.isSkillReady = !!config.readySkill;
    this.eventBus.emit(Events.SKILL_CHARGE_CHANGED, {
      character: this.selectedCharacter,
      chargeTurns: this.skillChargeTurns,
      maxTurns: maxCd,
      isReady: this.isSkillReady
    });

    this.emitState();
    return config;
  }

  // Starts a specific stage
  startStage(stageId, heroPower) {
    if (!this.canStartStage()) {
      return null;
    }
    this._restoreTrialItemsBackup();
    const config = getStageConfigById(stageId);
    if (!config) return null;

    // Use passed heroPower if provided, otherwise inherit from equipped item or default to 2
    const actualHeroPower = (heroPower !== undefined) ? heroPower : this.inventory.getEquippedPower();

    this.currentStageConfig = config;
    this.lastChallengedStageId = stageId;
    this.saveData();
    this.isInBattle = true;
    this.isVictory = false;
    this.isGameOver = false;
    this.turnCount = 0;
    this.monstersKilled = 0;
    this.stageGoldEarned = 0;
    this.inBattleGold = 0;
    this.battleStartGold = this.gold; // Snapshot for abandon rewards rollback (C-STORY-033)
    if (this.tutorialManager) {
      this.tutorialManager.isActive = false;
    }

    // Rich vein decay & dynamic interval budget (C-STORY-019)
    const budget = (config && config.goldSpawnBudget !== undefined) 
      ? config.goldSpawnBudget 
      : ((config && config.goldCap !== undefined) ? config.goldCap : 20);
    this.goldSpawnBudget = budget;
    this.remainingGoldBudget = budget;

    // Minimum gold base value is strictly 4 (no micro-chips < 4) (C-STORY-019)
    const richVal = Math.max(4, (config && config.goldBaseValue !== undefined) ? config.goldBaseValue : 4);
    this.currentGoldValue = richVal;
    this.goldDropsCount = 0;
    this.goldDropInterval = 8;
    this.nextGoldDropTurn = 8;

    this.pendingWaves = (config.waves && Array.isArray(config.waves)) 
      ? JSON.parse(JSON.stringify(config.waves)) 
      : [];
    this.history = [];

    // Reset board
    this.board.clear();
    this.moveEngine = new MoveEngine(this.board);
    this.spawner = new Spawner(this.board);

    // 1. Spawn Hero at random position on bottom row (4, 0~4) (C-STORY-009)
    const heroCol = Math.floor(Math.random() * 5);
    this.spawner.spawnHero(actualHeroPower, { r: 4, c: heroCol });

    // 2. Spawn Monsters randomly across upper rows (0~2) based on stage config (C-STORY-009)
    if (config.monsters && config.monsters.length > 0) {
      const positions = this.getRandomPlacementPositions(config.monsters.length);
      config.monsters.forEach((mDef, idx) => {
        const pos = positions[idx] || { r: 0, c: 2 };
        if (typeof mDef === 'object' && mDef !== null) {
          this.spawner.spawnMonster(mDef.value, pos, mDef);
        } else {
          this.spawner.spawnMonster(mDef, pos);
        }
      });
    }

    // 3. Spawn Starter Equipment
    if (config.starterEquipment && config.starterEquipment.length > 0) {
      config.starterEquipment.forEach(eqVal => {
        const empty = this.board.getEmptyCells();
        if (empty.length > 0) {
          const cell = empty[Math.floor(Math.random() * empty.length)];
          this.spawner.spawnEquipment(eqVal, cell);
        }
      });
    }

    // 4. Initial Next Tile Preview (C-STORY-041)
    this.rollNextTilePreview();

    // 5. Initial Character Skill Charge State (Default: Instant Ready at battle start; set localStorage 'false' to disable)
    const maxCd = this.getCharacterSkillCooldown();
    let instantReady = true;
    if (typeof localStorage !== 'undefined') {
      try {
        instantReady = (readEditionStorageItem('rpg_2048_instant_skill_ready') !== 'false');
      } catch (e) {}
    }

    if (instantReady) {
      this.skillChargeTurns = maxCd;
      this.isSkillReady = true;
    } else {
      this.skillChargeTurns = 0;
      this.isSkillReady = false;
    }

    this.eventBus.emit(Events.SKILL_CHARGE_CHANGED, {
      character: this.selectedCharacter,
      chargeTurns: this.skillChargeTurns,
      maxTurns: maxCd,
      isReady: this.isSkillReady
    });

    this.telemetry.startBattle({
      stageId: config.id,
      stageName: config.name,
      board: this.board,
      techTier: this.baseTier,
      equippedPower: this.inventory.getEquippedPower(),
      heroStartPower: actualHeroPower,
      goldBefore: this.gold,
      characterClass: this.selectedCharacter
    });
    if (this.careerStats) this.careerStats.recordBattleStart(config.id);

    this.emitState();
    return config;
  }

  // Start Stage 0 Tutorial
  startTutorialStage() {
    this.currentStageConfig = {
      id: 0,
      name: '序章：王國英雄試煉 (教學)',
      chapter: 0,
      rewardGold: 50,
      goldCap: 50,
      recPower: 2,
      monsters: []
    };
    this.isInBattle = true;
    this.isVictory = false;
    this.isGameOver = false;
    this.turnCount = 0;
    this.monstersKilled = 0;
    this.stageGoldEarned = 0;
    this.inBattleGold = 0;
    this.battleStartGold = this.gold; // Snapshot for abandon rewards rollback (C-STORY-033)
    this.goldSpawnBudget = 50;
    this.remainingGoldBudget = 50;
    this.currentGoldValue = 4;
    this.nextGoldDropTurn = Infinity; // Tutorial handles gold directly via steps
    this.history = [];

    this.board.clear();
    this.moveEngine = new MoveEngine(this.board);
    this.spawner = new Spawner(this.board);

    this.tutorialManager.startTutorial();
    return this.currentStageConfig;
  }

  // Random Placement Positions in upper region (rows 0~2, cols 0~4) (C-STORY-009)
  getRandomPlacementPositions(count) {
    const candidates = [];
    for (let r = 0; r <= 2; r++) {
      for (let c = 0; c < 5; c++) {
        candidates.push({ r, c });
      }
    }
    // Fisher-Yates shuffle
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    return candidates.slice(0, count);
  }

  // Fast-Forward Stage Progress with full first-clear rewards + 30G per stage compensation (C-STORY-009)
  fastForwardToStage(targetStageId) {
    targetStageId = Math.max(1, Math.min(350, parseInt(targetStageId, 10) || 1));
    let firstClearSum = 0;
    const preStagesCount = targetStageId - 1;

    for (let sId = 1; sId < targetStageId; sId++) {
      const cfg = STAGE_CONFIGS.find(s => s.id === sId);
      if (cfg) {
        if (!this.clearedStages[sId]) {
          firstClearSum += (cfg.rewardGold || 100);
        }
        this.clearedStages[sId] = { stars: 3, clearedCount: 1 };
      }
    }

    const inCombatSum = preStagesCount * 30;
    const totalAwarded = firstClearSum + inCombatSum;
    this.gold += totalAwarded;

    if (targetStageId > this.unlockedStageId) {
      this.unlockedStageId = targetStageId;
    }

    this.saveData();
    this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
    this.eventBus.emit(Events.STAGE_UNLOCKED, { stageId: this.unlockedStageId });
    this.eventBus.emit(Events.STAGE_FAST_FORWARD, {
      targetStageId,
      preStagesCount,
      firstClearSum,
      inCombatSum,
      totalAwarded,
      totalGold: this.gold
    });

    return {
      success: true,
      targetStageId,
      preStagesCount,
      firstClearSum,
      inCombatSum,
      totalAwarded,
      totalGold: this.gold
    };
  }

  // Check if a chapter is unlocked (C-STORY-006 & C-STORY-008: 8 Chapters, C-STORY-032: Chapter 0)
  isChapterUnlocked(chapterId) {
    if (chapterId === 0 || chapterId === 1) return true;
    const chConfig = CHAPTER_CONFIGS.find(c => c.id === chapterId);
    if (!chConfig) return false;
    const prevCh = CHAPTER_CONFIGS.find(c => c.id === chapterId - 1);
    if (!prevCh) return true;
    const requiredStageId = prevCh.range[1];
    return !!this.clearedStages[requiredStageId] || this.unlockedStageId > requiredStageId;
  }

  getMonsterPlacementPositions(count) {
    if (count === 1) {
      return [{ r: 0, c: 2 }];
    } else if (count === 2) {
      return [{ r: 0, c: 1 }, { r: 0, c: 3 }];
    } else if (count === 3) {
      return [{ r: 0, c: 1 }, { r: 0, c: 3 }, { r: 1, c: 2 }];
    } else if (count === 4) {
      return [
        { r: 0, c: 1 },
        { r: 0, c: 3 },
        { r: 1, c: 1 },
        { r: 1, c: 3 }
      ];
    } else if (count === 5) {
      return [
        { r: 0, c: 0 }, { r: 0, c: 2 }, { r: 0, c: 4 },
        { r: 1, c: 1 }, { r: 1, c: 3 }
      ];
    } else {
      return [
        { r: 0, c: 0 }, { r: 0, c: 2 }, { r: 0, c: 4 },
        { r: 1, c: 0 }, { r: 1, c: 2 }, { r: 1, c: 4 }
      ].slice(0, count);
    }
  }

  // Spawn incoming wave monsters
  spawnWaveMonsters(monsters) {
    if (!monsters || !Array.isArray(monsters)) return;
    monsters.forEach(mDef => {
      const empty = this.board.getEmptyCells();
      if (empty.length > 0) {
        const cell = empty[Math.floor(Math.random() * empty.length)];
        if (typeof mDef === 'object' && mDef !== null) {
          this.spawner.spawnMonster(mDef.value, cell, mDef);
        } else {
          this.spawner.spawnMonster(mDef, cell);
        }
      }
    });
    this.eventBus.emit(Events.MONSTER_WAVE_SPAWNED, { monsters });
  }

  // Handle player swipe
  handleMove(direction, options = {}) {
    if (!this.isInBattle || this.isVictory || this.isGameOver) {
      return { moved: false };
    }

    // Tutorial restriction check (C-STORY-030)
    if (this.tutorialManager && this.tutorialManager.isActive) {
      if (!this.tutorialManager.isDirectionAllowed(direction)) {
        return { moved: false, reason: 'TUTORIAL_RESTRICTED' };
      }
    }

    const snapshot = this.createBattleSnapshot();
    const result = this.moveEngine.move(direction);

    if (result.moved) {
      if (this.tutorialManager && this.tutorialManager.isActive) {
        const delay = (options.tutorialDelayMs !== undefined) ? options.tutorialDelayMs : 1000;
        this.tutorialManager.onMoveExecuted(direction, result, delay);
        this.turnCount++;

        // Accrue monster kills in tutorial (C-STORY-033)
        if (result.kills > 0) {
          this.monstersKilled += result.kills;
          this.eventBus.emit(Events.MONSTER_KILLED, { kills: result.kills });
        }

        // Accrue tile merges in tutorial (C-STORY-107)
        if (result.merges > 0) {
          this.eventBus.emit(Events.TILE_MERGED, { count: result.merges, source: 'board_tutorial' });
        }

        // Accrue gold merged rewards in tutorial (C-STORY-033)
        if (result.goldEarned && result.goldEarned > 0) {
          const actualEarned = result.goldEarned;
          this.stageGoldEarned += actualEarned;
          this.inBattleGold = (this.inBattleGold || 0) + actualEarned;
          this.gold += actualEarned;
          this.saveData();
          this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
          this.eventBus.emit(Events.GOLD_MERGED, {
            amount: actualEarned,
            totalGold: this.gold,
            stageGoldEarned: this.stageGoldEarned
          });
        }

        this.emitState({ moves: result.moves, vfxEvents: result.vfxEvents });
        return result;
      }
      this.history.push(snapshot);
      this.turnCount++;

      // Advance Character Skill Charge (C-STORY-093)
      if (!this.isSkillReady) {
        this.skillChargeTurns++;
        const maxCd = this.getCharacterSkillCooldown();
        if (this.skillChargeTurns >= maxCd) {
          this.skillChargeTurns = maxCd;
          this.isSkillReady = true;
        }
        this.eventBus.emit(Events.SKILL_CHARGE_CHANGED, {
          character: this.selectedCharacter,
          chargeTurns: this.skillChargeTurns,
          maxTurns: maxCd,
          isReady: this.isSkillReady
        });
      }
      if (result.kills > 0) {
        this.monstersKilled += result.kills;
        this.eventBus.emit(Events.MONSTER_KILLED, { kills: result.kills });

        // Handle Splitting Monsters (C-STORY-006)
        if (result.slainMonsters && result.slainMonsters.length > 0) {
          result.slainMonsters.forEach(m => {
            if (m.splitOnDeath) {
              const count = m.splitCount || 2;
              const val = m.splitValue || (m.value >= 32 ? Math.floor(m.value / 4) : 16);
              for (let i = 0; i < count; i++) {
                const empty = this.board.getEmptyCells();
                if (empty.length > 0) {
                  const cell = empty[Math.floor(Math.random() * empty.length)];
                  this.spawner.spawnMonster(val, cell, { splitOnDeath: false });
                }
              }
            }
          });
        }
      }

      // Accrue tile merges in combat (C-STORY-107)
      if (result.merges > 0) {
        this.eventBus.emit(Events.TILE_MERGED, { count: result.merges, source: 'board' });
      }
      if (this.careerStats && (!this.currentStageConfig || this.currentStageConfig.id !== 0)) {
        this.careerStats.recordMove(direction, result, this.board, this.currentStageConfig);
      }

      // Check Gold merged cash-out rewards (100% full payout, no clamping) (C-STORY-017)
      if (result.goldEarned && result.goldEarned > 0) {
        const actualEarned = result.goldEarned;
        this.stageGoldEarned += actualEarned;
        this.inBattleGold = (this.inBattleGold || 0) + actualEarned;
        this.gold += actualEarned;
        this.saveData();
        this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
        this.eventBus.emit(Events.GOLD_MERGED, { 
          amount: actualEarned, 
          totalGold: this.gold,
          stageGoldEarned: this.stageGoldEarned
        });
      }

      // Check Victory Condition FIRST (Rule B: clearing all monsters before reinforcement turn grants immediate speed-kill victory!
      // If stageConfig.forceSpawnNextWaveOnClear is true [reserved for Endless Tower], immediately pull next wave instead.)
      const forceNextWave = !!(this.currentStageConfig && this.currentStageConfig.forceSpawnNextWaveOnClear);
      const remainingMonsters = this.board.getMonsters();
      if (remainingMonsters.length === 0) {
        if (forceNextWave && this.pendingWaves && this.pendingWaves.length > 0) {
          const nextWave = this.pendingWaves.shift();
          this.spawnWaveMonsters(nextWave.monsters || nextWave);
          this.telemetry.recordMove({
            turn: this.turnCount,
            direction,
            spawnedTile: null,
            kills: result.kills || 0,
            merges: result.merges || 0,
            goldEarned: result.goldEarned || 0,
            board: this.board,
            extra: { waveSpawned: true }
          });
          this.emitState();
          return result;
        } else {
          this.pendingWaves = [];
          this.telemetry.recordMove({
            turn: this.turnCount,
            direction,
            spawnedTile: null,
            kills: result.kills || 0,
            merges: result.merges || 0,
            goldEarned: result.goldEarned || 0,
            board: this.board,
            extra: { winningMove: true }
          });
          this.handleVictory({ moves: result.moves, vfxEvents: result.vfxEvents });
          return result;
        }
      }

      // Check turn-based wave reinforcements when monsters are still alive on board (C-STORY-008)
      if (this.pendingWaves && this.pendingWaves.length > 0) {
        for (let i = this.pendingWaves.length - 1; i >= 0; i--) {
          const wave = this.pendingWaves[i];
          if (wave.turn && this.turnCount >= wave.turn) {
            this.spawnWaveMonsters(wave.monsters || wave);
            this.pendingWaves.splice(i, 1);
          }
        }
      }

      // Tactical Trial turn limit check (C-STORY-182)
      const maxTurnsLimit = (this.currentStageConfig && typeof this.currentStageConfig.maxTurns === 'number')
        ? this.currentStageConfig.maxTurns : null;
      if (maxTurnsLimit !== null && this.turnCount >= maxTurnsLimit) {
        this.handleDefeat('已達試煉步數上限！');
        return result;
      }

      // C-STORY-041: Spawn tile strictly according to nextTilePreview (skip when disableRandomSpawn is active)
      let spawnedTile = null;
      if (this.currentStageConfig && this.currentStageConfig.disableRandomSpawn) {
        this.nextTilePreview = null;
      } else {
        let currentDrop = this.nextTilePreview;
      
        // Safety synchronization: if this turn is the scheduled gold drop turn and preview wasn't rolled as gold
        if (this.turnCount > 0 && this.turnCount === this.nextGoldDropTurn && (!currentDrop || currentDrop.type !== TileType.GOLD)) {
          let spawnVal = 0;
          if (this.remainingGoldBudget >= this.currentGoldValue) {
            spawnVal = this.currentGoldValue;
          } else if (this.remainingGoldBudget >= 4) {
            spawnVal = 4;
          }
          if (spawnVal > 0) {
            currentDrop = { type: TileType.GOLD, value: spawnVal };
          }
        }

        if (!currentDrop) {
          currentDrop = { type: TileType.EQUIPMENT, value: 2 };
        }

        if (currentDrop.type === TileType.GOLD) {
          spawnedTile = this.spawner.spawnGold(currentDrop.value, null, {
            direction,
            movedLines: result.movedLines,
          });
          this.remainingGoldBudget -= currentDrop.value;
          this.goldDropsCount++;

          // Rich vein decay: Every 4 drops, drop 1 tier (halve value down to min 4) (C-STORY-019 / C-STORY-029)
          if (this.goldDropsCount % 4 === 0) {
            this.currentGoldValue = Math.max(4, Math.floor(this.currentGoldValue / 2));
          }

          // Dynamic pacing: After initial 8 rich drops, each drop increases interval by 2 turns (capped at 16) (C-STORY-029)
          if (this.goldDropsCount >= 8) {
            this.goldDropInterval = Math.min(16, this.goldDropInterval + 2);
          }
          this.nextGoldDropTurn = this.turnCount + this.goldDropInterval;
        } else {
          // Spawn equipment strictly using the preview value
          spawnedTile = this.spawner.spawnEquipment(currentDrop.value, null, {
            direction,
            movedLines: result.movedLines,
          });
          if (this.turnCount > 0 && this.turnCount === this.nextGoldDropTurn) {
            // If gold was scheduled but budget was exhausted or skipped
            this.nextGoldDropTurn = Infinity;
          }
        }

        // Roll upcoming tile preview for the next turn
        this.rollNextTilePreview();
      }

      this.telemetry.recordMove({
        turn: this.turnCount,
        direction,
        spawnedTile,
        kills: result.kills || 0,
        merges: result.merges || 0,
        goldEarned: result.goldEarned || 0,
        board: this.board
      });

      // Check Defeat Condition: Deadlock
      if (!this.moveEngine.canMove()) {
        const skillCfg = CHARACTER_SKILL_CONFIGS[this.selectedCharacter];
        if (this.isSkillReady && skillCfg && skillCfg.passiveRescue && this.canEffectivelyPassiveRescue()) {
          const rescueRes = this.triggerCharacterSkill(true);
          if (rescueRes.success && this.moveEngine.canMove()) {
            this.emitState({ moves: result.moves, vfxEvents: result.vfxEvents, autoRescue: true });
            return result;
          }
        }
        this.handleDefeat();
        return result;
      }

      this.emitState({ moves: result.moves, vfxEvents: result.vfxEvents });
      this.saveActiveBattleSnapshot();
    }

    return result;
  }

  // Tap-to-Cash-Out Gold Tile directly from board (100% full cash out, C-STORY-017)
  cashOutGoldTile(r, c) {
    if (!this.isInBattle || this.isVictory || this.isGameOver) return { success: false, reason: '戰鬥已結束' };
    const tile = this.board.getTile(r, c);
    if (!tile || !tile.isGold()) return { success: false, reason: '非黃金方塊' };

    const amount = tile.value;
    this.stageGoldEarned += amount;
    this.inBattleGold = (this.inBattleGold || 0) + amount;
    this.gold += amount;

    if (this.tutorialManager && this.tutorialManager.isActive) {
      this.tutorialManager.onCellTapped(r, c, tile);
    }

    this.board.removeTile(r, c);
    this.saveData();

    this.telemetry.recordBattleAction({
      action: 'GOLD_CASHOUT',
      turn: this.turnCount,
      target: { r, c },
      goldEarned: amount,
      board: this.board
    });
    if (this.careerStats && (!this.currentStageConfig || this.currentStageConfig.id !== 0)) {
      this.careerStats.recordGoldCashout(amount);
    }

    this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
    this.eventBus.emit(Events.GOLD_CASHED_OUT, { 
      r, c, amount, 
      totalGold: this.gold, 
      stageGoldEarned: this.stageGoldEarned
    });
    this.emitState();
    return { success: true, amount };
  }

  createBattleSnapshot() {
    return {
      board: this.board.clone(),
      turnCount: this.turnCount,
      monstersKilled: this.monstersKilled,
      gold: this.gold,
      stageGoldEarned: this.stageGoldEarned,
      inBattleGold: this.inBattleGold || 0,
      remainingGoldBudget: this.remainingGoldBudget,
      currentGoldValue: this.currentGoldValue,
      goldDropsCount: this.goldDropsCount,
      goldDropInterval: this.goldDropInterval,
      nextGoldDropTurn: this.nextGoldDropTurn,
      nextTilePreview: this.nextTilePreview ? { ...this.nextTilePreview } : null, // C-STORY-041
      skillChargeTurns: this.skillChargeTurns,
      isSkillReady: this.isSkillReady
    };
  }

  // Use Undo Hourglass Item (C-STORY-007)
  useUndoItem() {
    if (!this.isInBattle || this.isVictory || this.isGameOver) {
      return { success: false, reason: '戰鬥已結束或未在戰鬥中' };
    }
    if ((this.items.undo || 0) <= 0) {
      return { success: false, reason: '時光沙漏數量不足' };
    }
    if (!this.history || this.history.length === 0) {
      return { success: false, reason: '開局尚未移動，無法回溯' };
    }

    this.items.undo--;
    const snapshot = this.history.pop();
    this.board = snapshot.board.clone();
    this.moveEngine = new MoveEngine(this.board);
    this.spawner = new Spawner(this.board);
    this.turnCount = snapshot.turnCount;
    this.monstersKilled = snapshot.monstersKilled;
    this.gold = snapshot.gold;
    this.stageGoldEarned = snapshot.stageGoldEarned || 0;
    this.inBattleGold = snapshot.inBattleGold !== undefined ? snapshot.inBattleGold : 0;
    this.remainingGoldBudget = snapshot.remainingGoldBudget !== undefined ? snapshot.remainingGoldBudget : this.remainingGoldBudget;
    this.currentGoldValue = snapshot.currentGoldValue !== undefined ? snapshot.currentGoldValue : this.currentGoldValue;
    this.goldDropsCount = snapshot.goldDropsCount !== undefined ? snapshot.goldDropsCount : this.goldDropsCount;
    this.goldDropInterval = snapshot.goldDropInterval !== undefined ? snapshot.goldDropInterval : this.goldDropInterval;
    this.nextGoldDropTurn = snapshot.nextGoldDropTurn !== undefined ? snapshot.nextGoldDropTurn : this.nextGoldDropTurn;
    this.nextTilePreview = snapshot.nextTilePreview ? { ...snapshot.nextTilePreview } : null; // C-STORY-041
    this.skillChargeTurns = snapshot.skillChargeTurns !== undefined ? snapshot.skillChargeTurns : this.skillChargeTurns;
    this.isSkillReady = snapshot.isSkillReady !== undefined ? snapshot.isSkillReady : this.isSkillReady;

    this.saveData();
    this.eventBus.emit(Events.ITEMS_CHANGED, { items: this.items });
    this.eventBus.emit(Events.ITEM_USED, { itemType: 'undo' });
    this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
    this.eventBus.emit(Events.SKILL_CHARGE_CHANGED, {
      character: this.selectedCharacter,
      chargeTurns: this.skillChargeTurns,
      maxTurns: this.getCharacterSkillCooldown(),
      isReady: this.isSkillReady
    });
    this.emitState();

    return { success: true, remaining: this.items.undo };
  }

  // Use Hammer Item (C-STORY-007 & C-STORY-108)
  useHammerItem(r, c) {
    if (!this.isInBattle || this.isVictory || this.isGameOver) {
      return { success: false, reason: '戰鬥已結束或未在戰鬥中' };
    }
    if ((this.items.hammer || 0) <= 0) {
      return { success: false, reason: '破壞戰槌數量不足' };
    }
    const tile = this.board.getTile(r, c);
    if (!tile) {
      return { success: false, reason: '該格子為空格，無法破壞' };
    }
    if (tile.isHero()) {
      return { success: false, reason: '無法破壞英雄方塊！' };
    }
    if (tile.isMonster()) {
      return { success: false, reason: '破壞戰槌無法破壞魔物！請使用精準重弩或進行戰鬥消滅。' };
    }

    // Smart Cash-Out if Gold tile: collect gold directly without consuming hammer (C-STORY-108)
    if (tile.isGold()) {
      const cashRes = this.cashOutGoldTile(r, c);
      return {
        success: true,
        action: 'cash_out',
        amount: cashRes.amount,
        remaining: this.items.hammer,
        hammerConsumed: false
      };
    }

    // Smashes Equipment: consumes 1 hammer
    this.items.hammer--;
    const destroyed = this.board.removeTile(r, c);

    this.saveData();
    this.eventBus.emit(Events.ITEMS_CHANGED, { items: this.items });
    this.eventBus.emit(Events.ITEM_USED, { itemType: 'hammer', r, c, tile: destroyed });

    this.emitState();

    return {
      success: true,
      action: 'smash_equipment',
      remaining: this.items.hammer,
      destroyedTile: destroyed,
      hammerConsumed: true
    };
  }

  // Use Snipe Crossbow Item (C-STORY-007)
  useSnipeItem(r, c) {
    if (!this.isInBattle || this.isVictory || this.isGameOver) {
      return { success: false, reason: '戰鬥已結束或未在戰鬥中' };
    }
    if ((this.items.snipe || 0) <= 0) {
      return { success: false, reason: '精準重弩數量不足' };
    }
    const tile = this.board.getTile(r, c);
    if (!tile || !tile.isMonster()) {
      return { success: false, reason: '目標非魔物，重弩僅能瞄準魔物！' };
    }
    const hero = this.board.getHero();
    if (!hero) {
      return { success: false, reason: '場上無英雄方塊' };
    }

    this.items.snipe--;
    const slain = this.board.removeTile(r, c);
    this.monstersKilled++;
    this.eventBus.emit(Events.MONSTER_KILLED, { kills: 1 });

    // Handle Splitting Monsters if applicable
    if (slain.splitOnDeath) {
      const count = slain.splitCount || 2;
      const val = slain.splitValue || (slain.value >= 32 ? Math.floor(slain.value / 4) : 16);
      for (let i = 0; i < count; i++) {
        const empty = this.board.getEmptyCells();
        if (empty.length > 0) {
          const cell = empty[Math.floor(Math.random() * empty.length)];
          this.spawner.spawnMonster(val, cell, { splitOnDeath: false });
        }
      }
    }

    this.saveData();
    this.eventBus.emit(Events.ITEMS_CHANGED, { items: this.items });
    this.eventBus.emit(Events.ITEM_USED, { itemType: 'snipe', r, c, slain });

    const remainingMonsters = this.board.getMonsters();
    if (remainingMonsters.length === 0) {
      const forceNextWave = !!(this.currentStageConfig && this.currentStageConfig.forceSpawnNextWaveOnClear);
      if (forceNextWave && this.pendingWaves && this.pendingWaves.length > 0) {
        const nextWave = this.pendingWaves.shift();
        this.spawnWaveMonsters(nextWave.monsters || nextWave);
        this.emitState();
      } else {
        this.pendingWaves = [];
        this.handleVictory();
      }
    } else {
      this.emitState();
    }

    return { success: true, remaining: this.items.snipe, slainMonster: slain };
  }

  
  // ==========================================
  // C-STORY-176 & C-STORY-177: ACTIVE BATTLE STATE PERSISTENCE (AUTO-RESUME)
  // ==========================================
  saveActiveBattleSnapshot() {
    if (!this.isInBattle || this.isVictory || this.isGameOver || !this.currentStageConfig || this.currentStageConfig.id === 0 || this.currentStageConfig.isPracticePuzzle) {
      return false;
    }
    try {
      const serializedTiles = [];
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const tile = this.board.getTile(r, c);
          if (tile) {
            serializedTiles.push({
              r, c,
              type: tile.type,
              value: tile.value,
              id: tile.id,
              splitOnDeath: !!tile.splitOnDeath,
              splitValue: tile.splitValue || 0,
              splitCount: tile.splitCount || 0
            });
          }
        }
      }
      const payload = {
        timestamp: Date.now(),
        stageId: this.currentStageConfig.id,
        stageConfig: this.currentStageConfig,
        turnCount: this.turnCount,
        monstersKilled: this.monstersKilled,
        stageGoldEarned: this.stageGoldEarned,
        inBattleGold: this.inBattleGold || 0,
        battleStartGold: this.battleStartGold || this.gold,
        goldSpawnBudget: this.goldSpawnBudget,
        remainingGoldBudget: this.remainingGoldBudget,
        currentGoldValue: this.currentGoldValue,
        goldDropsCount: this.goldDropsCount,
        goldDropInterval: this.goldDropInterval,
        nextGoldDropTurn: this.nextGoldDropTurn,
        nextTilePreview: this.nextTilePreview,
        skillChargeTurns: this.skillChargeTurns,
        isSkillReady: this.isSkillReady,
        selectedCharacter: this.selectedCharacter,
        tiles: serializedTiles,
        pendingWaves: this.pendingWaves || []
      };
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ACTIVE_BATTLE_KEY, JSON.stringify(payload));
      }
      return true;
    } catch (e) {
      console.warn('Failed to save active battle snapshot', e);
      return false;
    }
  }

  hasActiveBattleSnapshot() {
    try {
      if (typeof localStorage === 'undefined') return false;
      const raw = localStorage.getItem(ACTIVE_BATTLE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      return !!(data && data.stageId !== undefined && data.tiles && data.tiles.length > 0);
    } catch (e) {
      return false;
    }
  }

  getActiveBattleSnapshot() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(ACTIVE_BATTLE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  clearActiveBattleSnapshot() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(ACTIVE_BATTLE_KEY);
      }
    } catch (e) {}
  }

  resumeActiveBattle() {
    const snap = this.getActiveBattleSnapshot();
    if (!snap) return { success: false, reason: '無進行中的戰鬥快照' };

    this.currentStageConfig = snap.stageConfig;
    this.isInBattle = true;
    this.isVictory = false;
    this.isGameOver = false;
    this.turnCount = snap.turnCount || 0;
    this.monstersKilled = snap.monstersKilled || 0;
    this.stageGoldEarned = snap.stageGoldEarned || 0;
    this.inBattleGold = snap.inBattleGold || 0;
    this.battleStartGold = snap.battleStartGold || this.gold;
    this.goldSpawnBudget = snap.goldSpawnBudget;
    this.remainingGoldBudget = snap.remainingGoldBudget;
    this.currentGoldValue = snap.currentGoldValue;
    this.goldDropsCount = snap.goldDropsCount || 0;
    this.goldDropInterval = snap.goldDropInterval || 4;
    this.nextGoldDropTurn = snap.nextGoldDropTurn;
    this.nextTilePreview = snap.nextTilePreview;
    this.skillChargeTurns = snap.skillChargeTurns || 0;
    this.isSkillReady = !!snap.isSkillReady;
    this.pendingWaves = snap.pendingWaves || [];

    // Reconstruct Board
    this.board = new Board(BOARD_SIZE);
    this.moveEngine = new MoveEngine(this.board);
    this.spawner = new Spawner(this.board);

    if (snap.tiles && Array.isArray(snap.tiles)) {
      for (const t of snap.tiles) {
        const tile = new Tile(t.type, t.value, t.id);
        if (t.splitOnDeath) {
          tile.splitOnDeath = true;
          tile.splitValue = t.splitValue;
          tile.splitCount = t.splitCount;
        }
        this.board.setTile(t.r, t.c, tile);
      }
    }

    this.history = [];
    this.emitState();
    this.eventBus.emit(Events.BATTLE_RESUMED, { stageId: snap.stageId, turnCount: this.turnCount });
    return { success: true, stageId: snap.stageId, turnCount: this.turnCount };
  }

  handleVictory(extraState = {}) {
    if (this.currentStageConfig && this.currentStageConfig.id === 9999 && typeof window !== 'undefined' && window.__THREES_TUTORIAL_SANDBOX__) {
      this.emitState(extraState);
      return;
    }
    this.isVictory = true;
    this.isInBattle = false;

    const currentId = this.currentStageConfig.id;
    const isDailyChallenge = !!(this.currentStageConfig && this.currentStageConfig.isDailyChallenge);
    const isPracticePuzzle = !!(this.currentStageConfig && this.currentStageConfig.isPracticePuzzle);
    this._restoreTrialItemsBackup();

    let dailyClearRes = null;
    if (isDailyChallenge && this.dailyChallenge) {
      dailyClearRes = this.dailyChallenge.recordDailySlotClear(
        this.currentStageConfig.dailyDateKey,
        this.currentStageConfig.dailySlotIndex || 1,
        this.unlockedStageId
      );
    }
    let trialClearRes = null;
    if (isPracticePuzzle && this.tacticalTrials && this.currentStageConfig.trialId) {
      trialClearRes = this.tacticalTrials.recordTrialClear(this.currentStageConfig.trialId);
      if (trialClearRes && trialClearRes.rewardItem && this.items) {
        this.items[trialClearRes.rewardItem] = Math.min(MAX_ITEM_STACK, (this.items[trialClearRes.rewardItem] || 0) + 1);
        this.eventBus.emit(Events.ITEMS_CHANGED, { items: this.items });
      }
    }
    const isFirstClear = isDailyChallenge
      ? !!(dailyClearRes && !dailyClearRes.alreadyCleared && dailyClearRes.rewardGold > 0)
      : isPracticePuzzle
        ? !!(trialClearRes && trialClearRes.isFirstClear)
        : !this.clearedStages[currentId];
    // First-clear reward is only awarded on initial victory (or first daily challenge / tactical trial clear)
    const baseReward = isDailyChallenge
      ? (dailyClearRes ? dailyClearRes.rewardGold : 0)
      : isPracticePuzzle
        ? (trialClearRes ? trialClearRes.rewardGold : 0)
        : (isFirstClear ? (this.currentStageConfig.rewardGold || 100) : 0);
    const cap = (this.currentStageConfig && this.currentStageConfig.goldCap) ? this.currentStageConfig.goldCap : this.goldSpawnBudget;

    // Auto-Sweep remaining gold tiles from the battlefield (100% full sweep, C-STORY-017 & C-STORY-154 VFX)
    const remainingGoldTiles = this.board.getAllTiles().filter(t => t.isGold());
    let sweepGold = 0;
    const sweptGoldVfx = [];
    remainingGoldTiles.forEach(t => {
      sweepGold += t.value;
      sweptGoldVfx.push({ type: 'gold_merge', r: t.r, c: t.c, value: t.value });
      this.board.removeTile(t.r, t.c);
    });
    this.stageGoldEarned += sweepGold;

    const inBattleGold = this.inBattleGold || 0;
    const totalEarned = baseReward + inBattleGold + sweepGold;
    this.gold += totalEarned - inBattleGold; // inBattleGold already credited during combat!

    // Record clear & unlock next stage (never pollute main progression for Daily Challenge or Tactical Trials)
    if (!isDailyChallenge && !isPracticePuzzle) {
      if (isFirstClear || typeof this.clearedStages[currentId] !== 'object') {
        this.clearedStages[currentId] = { stars: 3, clearedCount: isFirstClear ? 1 : 2 };
      } else {
        this.clearedStages[currentId].clearedCount = (this.clearedStages[currentId].clearedCount || 1) + 1;
      }

      if (currentId === 0) {
        if (this.tutorialManager) {
          this.tutorialManager.setCompleted(true);
        }
      } else if (this.currentStageConfig && this.currentStageConfig.isBeginnerTraining) {
        const tIdx = this.currentStageConfig.trainingIndex || 1;
        if (tIdx < BEGINNER_TRAINING_STAGES.length) {
          if (tIdx >= (this.unlockedTrainingIndex || 1)) {
            this.unlockedTrainingIndex = tIdx + 1;
          }
          this.eventBus.emit(Events.STAGE_UNLOCKED, { stageId: `T${this.unlockedTrainingIndex}`, isBeginnerTraining: true });
        } else {
          this.unlockedTrainingIndex = BEGINNER_TRAINING_STAGES.length;
          this.unlockedStageId = Math.max(1, this.unlockedStageId || 1);
          this.eventBus.emit(Events.STAGE_UNLOCKED, { stageId: 1 });
        }
      } else {
        if (currentId >= this.unlockedStageId && currentId < STAGE_CONFIGS.length) {
          this.unlockedStageId = currentId + 1;
          this.eventBus.emit(Events.STAGE_UNLOCKED, { stageId: this.unlockedStageId });
        }
      }
    }

    this.saveData();

    // Emit final board state first (including swept gold coin pop VFX) before victory settlement (C-STORY-153 & C-STORY-154)
    const mergedVfxEvents = [...(extraState.vfxEvents || []), ...sweptGoldVfx];
    this.emitState({ ...extraState, vfxEvents: mergedVfxEvents });
    this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
    this.clearActiveBattleSnapshot();
    this.telemetry.endBattle({
      outcome: 'VICTORY',
      turns: this.turnCount,
      firstClearGold: baseReward,
      inBattleGold,
      sweepGold,
      totalGoldEarned: totalEarned,
      goldAfter: this.gold,
      board: this.board
    });
    if (this.careerStats && !isDailyChallenge && !isPracticePuzzle) {
      this.careerStats.recordBattleEnd('VICTORY', {
        stageId: this.currentStageConfig ? this.currentStageConfig.id : 1,
        turns: this.turnCount,
        goldEarned: totalEarned
      });
    }
    this.eventBus.emit(Events.STAGE_VICTORY, {
      stage: this.currentStageConfig,
      turns: this.turnCount,
      rewardGold: baseReward,
      rewardItem: (trialClearRes && trialClearRes.rewardItem) ? trialClearRes.rewardItem : null,
      inBattleGold: inBattleGold,
      sweepGold: sweepGold,
      sweptGoldVfx: sweptGoldVfx,
      totalEarned: totalEarned,
      totalGold: this.gold,
      stageGoldEarned: this.stageGoldEarned,
      goldCap: cap,
      isFirstClear: isFirstClear
    });
  }

  handleDefeat(defeatReason = null) {
    this.isGameOver = true;
    this.isInBattle = false;
    this._restoreTrialItemsBackup();
    this.consumeStaminaOnDefeat();

    this.clearActiveBattleSnapshot();
    this.telemetry.endBattle({
      outcome: 'DEFEAT',
      turns: this.turnCount,
      firstClearGold: 0,
      inBattleGold: this.inBattleGold || 0,
      sweepGold: 0,
      totalGoldEarned: this.inBattleGold || 0,
      goldAfter: this.gold,
      board: this.board
    });
    const isPracticePuzzle = !!(this.currentStageConfig && this.currentStageConfig.isPracticePuzzle);
    if (this.careerStats && !isPracticePuzzle) {
      this.careerStats.recordBattleEnd('DEFEAT', {
        stageId: this.currentStageConfig ? this.currentStageConfig.id : 1,
        turns: this.turnCount,
        goldEarned: this.inBattleGold || 0
      });
    }
    this.eventBus.emit(Events.STAGE_DEFEAT, {
      stage: this.currentStageConfig,
      turns: this.turnCount,
      monstersKilled: this.monstersKilled,
      inBattleGold: this.inBattleGold || 0,
      reason: defeatReason
    });
    this.emitState();
  }

  // Abandon Battle Rewards upon quitting/exiting combat mid-game (C-STORY-033)
  abandonBattleRewards() {
    this._restoreTrialItemsBackup();
    this.clearActiveBattleSnapshot();
    if (this.isInBattle && !this.isVictory && !this.isGameOver) {
      if (this.battleStartGold !== undefined) {
        this.gold = this.battleStartGold;
      } else if (this.inBattleGold > 0) {
        this.gold = Math.max(0, this.gold - this.inBattleGold);
      }
      this.inBattleGold = 0;
      this.stageGoldEarned = 0;
      this.saveData();
      this.telemetry.endBattle({
        outcome: 'RETREAT',
        turns: this.turnCount,
        firstClearGold: 0,
        inBattleGold: 0,
        sweepGold: 0,
        totalGoldEarned: 0,
        goldAfter: this.gold,
        board: this.board
      });
      if (this.careerStats) {
        this.careerStats.recordBattleEnd('RETREAT', {
          stageId: this.currentStageConfig ? this.currentStageConfig.id : 1,
          turns: this.turnCount,
          goldEarned: 0
        });
      }
      this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
    }
  }

  // C-STORY-093: Character Class & Special Skills Management
  getSelectedCharacter() {
    return this.selectedCharacter || CharacterClass.WARRIOR;
  }

  selectCharacter(classId) {
    if (!CHARACTER_SKILL_CONFIGS[classId]) {
      return { success: false, reason: '未知的職業類型' };
    }
    this.selectedCharacter = classId;
    this.saveData();
    this.eventBus.emit(Events.CHARACTER_CHANGED, {
      selectedCharacter: this.selectedCharacter,
      config: CHARACTER_SKILL_CONFIGS[this.selectedCharacter],
      level: this.getCharacterSkillLevel()
    });
    return { success: true, selectedCharacter: this.selectedCharacter };
  }

  getCharacterSkillLevel(classId = this.selectedCharacter) {
    if (!this.characterLevels) this.characterLevels = { warrior: 0, archer: 0, merchant: 0 };
    return typeof this.characterLevels[classId] === 'number' ? this.characterLevels[classId] : 0;
  }

  getCharacterSkillCooldown(classId = this.selectedCharacter) {
    const cfg = CHARACTER_SKILL_CONFIGS[classId];
    if (!cfg) return 500;
    const lvl = this.getCharacterSkillLevel(classId);
    return cfg.cooldowns[Math.min(lvl, cfg.cooldowns.length - 1)] || 500;
  }

  getCharacterUpgradeInfo(classId = this.selectedCharacter) {
    const cfg = CHARACTER_SKILL_CONFIGS[classId];
    const lvl = this.getCharacterSkillLevel(classId);
    const maxLevel = cfg && Array.isArray(cfg.costs) ? cfg.costs.length - 1 : 4;
    const isMax = lvl >= maxLevel;
    const nextCost = (!isMax && cfg && cfg.costs) ? cfg.costs[lvl + 1] : 0;
    const currentCooldown = cfg && cfg.cooldowns ? cfg.cooldowns[Math.min(lvl, cfg.cooldowns.length - 1)] : 500;
    const nextCooldown = (!isMax && cfg && cfg.cooldowns) ? cfg.cooldowns[lvl + 1] : currentCooldown;
    return {
      classId,
      level: lvl,
      displayLevel: lvl + 1,
      maxLevel,
      isMax,
      nextCost,
      currentCooldown,
      nextCooldown
    };
  }

  upgradeCharacterSkill(classId = this.selectedCharacter) {
    const cfg = CHARACTER_SKILL_CONFIGS[classId];
    if (!cfg) return { success: false, reason: '未知的職業類型' };
    const curLevel = this.getCharacterSkillLevel(classId);
    if (curLevel >= 4) {
      return { success: false, reason: '此職業技能已達最高等級 (Lv.4)' };
    }
    const nextLevel = curLevel + 1;
    const cost = cfg.costs[nextLevel];
    if (this.gold < cost) {
      return { success: false, reason: `金幣不足！升級至 Lv.${nextLevel} 需要 ${cost.toLocaleString()} 金幣` };
    }

    const goldBefore = this.gold;
    this.gold -= cost;
    this.characterLevels[classId] = nextLevel;
    this.saveData();

    this.telemetry.recordTownAction({
      action: 'SKILL_UPGRADE',
      goldBefore,
      goldAfter: this.gold,
      techTier: this.baseTier,
      equippedPower: this.inventory.getEquippedPower(),
      detail: { classId, level: nextLevel, cost }
    });

    this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
    this.eventBus.emit(Events.SKILL_UPGRADED, {
      classId,
      level: nextLevel,
      cooldown: cfg.cooldowns[nextLevel],
      remainingGold: this.gold
    });

    return {
      success: true,
      classId,
      level: nextLevel,
      cooldown: cfg.cooldowns[nextLevel],
      remainingGold: this.gold
    };
  }

  // C-STORY-099: Smart Passive Rescue Pre-condition Check (Only trigger when effective tile clearance is guaranteed)
  canEffectivelyPassiveRescue() {
    const classId = this.selectedCharacter;
    if (!this.board) return false;

    if (classId === CharacterClass.WARRIOR) {
      const hero = this.board.getHero();
      if (!hero) return false;
      const hr = (hero.r !== undefined) ? hero.r : hero.row;
      const hc = (hero.c !== undefined) ? hero.c : hero.col;
      const crossOffsets = [{ r: -1, c: 0 }, { r: 1, c: 0 }, { r: 0, c: -1 }, { r: 0, c: 1 }];
      let canDestroyAny = false;
      crossOffsets.forEach(off => {
        const nr = hr + off.r;
        const nc = hc + off.c;
        if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE) {
          const t = this.board.getTile(nr, nc);
          if (t && (t.isEquipment() || t.isGold())) {
            canDestroyAny = true;
          }
        }
      });
      return canDestroyAny;
    }

    if (classId === CharacterClass.ARCHER) {
      const monsters = this.board.getMonsters();
      if (!monsters || monsters.length === 0) return false;
      let maxVal = -1;
      monsters.forEach(m => { if (m.value > maxVal) maxVal = m.value; });
      // 弓箭手瀕死自救智慧門檻：僅在最強魔物為數字 2（可一擊秒殺騰空格子）時觸發；大於 2 則保留能量
      return maxVal === 2;
    }

    if (classId === CharacterClass.MERCHANT) {
      let hasGold = false;
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const t = this.board.getTile(r, c);
          if (t && t.isGold()) {
            hasGold = true;
            break;
          }
        }
        if (hasGold) break;
      }
      return hasGold;
    }

    return false;
  }

  triggerCharacterSkill(isAutoRescue = false) {
    if (!this.isInBattle || this.isVictory || this.isGameOver) {
      return { success: false, reason: '戰鬥已結束或未在戰鬥中' };
    }
    if (!this.isSkillReady) {
      return { success: false, reason: '技能尚未充能完畢' };
    }

    const classId = this.selectedCharacter;
    const cfg = CHARACTER_SKILL_CONFIGS[classId];
    if (!cfg) {
      return { success: false, reason: '無效的職業設定' };
    }

    // 1. WARRIOR: Cross Breaker
    if (classId === CharacterClass.WARRIOR) {
      const hero = this.board.getHero();
      if (!hero) {
        return { success: false, reason: '場上無英雄方塊' };
      }
      const destroyedTiles = [];
      const crossOffsets = [
        { r: -1, c: 0 },
        { r: 1, c: 0 },
        { r: 0, c: -1 },
        { r: 0, c: 1 }
      ];

      const hr = (hero.r !== undefined) ? hero.r : hero.row;
      const hc = (hero.c !== undefined) ? hero.c : hero.col;

      crossOffsets.forEach(off => {
        const nr = hr + off.r;
        const nc = hc + off.c;
        if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE) {
          const t = this.board.getTile(nr, nc);
          // Destroys equipment and gold, does NOT destroy monsters
          if (t && (t.isEquipment() || t.isGold())) {
            const removed = this.board.removeTile(nr, nc);
            destroyedTiles.push(removed);
          }
        }
      });

      this.skillChargeTurns = 0;
      this.isSkillReady = false;
      this.emitState();
      this.eventBus.emit(Events.SKILL_USED, {
        classId,
        skillName: cfg.skillName,
        destroyedTiles,
        isAutoRescue
      });
      this.eventBus.emit(Events.SKILL_CHARGE_CHANGED, {
        character: this.selectedCharacter,
        chargeTurns: 0,
        maxTurns: this.getCharacterSkillCooldown(),
        isReady: false
      });
      return { success: true, classId, skillName: cfg.skillName, destroyedTiles };
    }

    // 2. ARCHER: Armor Piercing Arrow
    if (classId === CharacterClass.ARCHER) {
      const monsters = this.board.getMonsters();
      if (!monsters || monsters.length === 0) {
        return { success: false, reason: '場上無魔物目標' };
      }

      // Find max monster value
      let maxVal = -1;
      monsters.forEach(m => {
        if (m.value > maxVal) maxVal = m.value;
      });
      const candidates = monsters.filter(m => m.value === maxVal);
      const targetMonster = candidates[Math.floor(Math.random() * candidates.length)];

      let action = 'halved';
      let originalVal = targetMonster.value;
      let newVal = originalVal;

      if (originalVal >= 4) {
        newVal = Math.floor(originalVal / 2);
        targetMonster.value = newVal;
        if (targetMonster.splitOnDeath) {
          if (newVal <= 2) {
            targetMonster.splitOnDeath = false;
            targetMonster.splitValue = 0;
          } else if (targetMonster.splitValue > 0) {
            targetMonster.splitValue = Math.max(2, Math.floor(targetMonster.splitValue / 2));
          }
        }
        action = 'halved';
      } else if (originalVal === 2) {
        const mr = (targetMonster.r !== undefined) ? targetMonster.r : targetMonster.row;
        const mc = (targetMonster.c !== undefined) ? targetMonster.c : targetMonster.col;
        this.board.removeTile(mr, mc);
        this.monstersKilled++;
        this.eventBus.emit(Events.MONSTER_KILLED, { kills: 1 });
        action = 'slain';
        newVal = 0;
      }

      this.skillChargeTurns = 0;
      this.isSkillReady = false;

      const remainingMonsters = this.board.getMonsters();
      if (remainingMonsters.length === 0) {
        const forceNextWave = !!(this.currentStageConfig && this.currentStageConfig.forceSpawnNextWaveOnClear);
        if (forceNextWave && this.pendingWaves && this.pendingWaves.length > 0) {
          const nextWave = this.pendingWaves.shift();
          this.spawnWaveMonsters(nextWave.monsters || nextWave);
          this.emitState();
        } else {
          this.pendingWaves = [];
          this.handleVictory();
        }
      } else {
        this.emitState();
      }

      this.eventBus.emit(Events.SKILL_USED, {
        classId,
        skillName: cfg.skillName,
        targetMonster,
        originalVal,
        newVal,
        action,
        isAutoRescue
      });
      this.eventBus.emit(Events.SKILL_CHARGE_CHANGED, {
        character: this.selectedCharacter,
        chargeTurns: 0,
        maxTurns: this.getCharacterSkillCooldown(),
        isReady: false
      });

      return { success: true, classId, skillName: cfg.skillName, targetMonster, action, originalVal, newVal };
    }

    // 3. MERCHANT: Golden Emergency
    if (classId === CharacterClass.MERCHANT) {
      const goldTiles = [];
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const t = this.board.getTile(r, c);
          if (t && t.isGold()) {
            goldTiles.push({ r, c, tile: t });
          }
        }
      }

      if (goldTiles.length === 0) {
        return { success: false, reason: '場上無金幣可供回收' };
      }

      let totalCashed = 0;
      goldTiles.forEach(item => {
        const removed = this.board.removeTile(item.r, item.c);
        totalCashed += removed.value;
      });

      this.stageGoldEarned += totalCashed;
      this.inBattleGold = (this.inBattleGold || 0) + totalCashed;
      this.gold += totalCashed;
      this.saveData();

      this.skillChargeTurns = 0;
      this.isSkillReady = false;

      this.eventBus.emit(Events.GOLD_CHANGED, { gold: this.gold });
      this.eventBus.emit(Events.GOLD_CASHED_OUT, {
        amount: totalCashed,
        totalGold: this.gold,
        stageGoldEarned: this.stageGoldEarned
      });

      this.emitState();

      const cashedCoords = goldTiles.map(item => ({ r: item.r, c: item.c }));
      this.eventBus.emit(Events.SKILL_USED, {
        classId,
        skillName: cfg.skillName,
        totalCashed,
        cashedCoords,
        isAutoRescue
      });
      this.eventBus.emit(Events.SKILL_CHARGE_CHANGED, {
        character: this.selectedCharacter,
        chargeTurns: 0,
        maxTurns: this.getCharacterSkillCooldown(),
        isReady: false
      });

      return { success: true, classId, skillName: cfg.skillName, totalCashed };
    }

    return { success: false, reason: '未知的技能類型' };
  }

  emitState(extra = {}) {
    const cap = (this.currentStageConfig && this.currentStageConfig.goldCap) ? this.currentStageConfig.goldCap : 0;
    this.eventBus.emit(Events.BOARD_CHANGED, {
      board: this.board,
      currentStage: this.currentStageConfig,
      isInBattle: this.isInBattle,
      isVictory: this.isVictory,
      isGameOver: this.isGameOver,
      turnCount: this.turnCount,
      monstersRemaining: this.board.getMonsters().length,
      gold: this.gold,
      unlockedStageId: this.unlockedStageId,
      items: this.items,
      baseTier: this.baseTier,
      baseTierConfig: this.getBaseTierConfig(),
      stageGoldEarned: this.stageGoldEarned,
      goldCap: cap,
      nextTilePreview: this.nextTilePreview || null, // C-STORY-041
      selectedCharacter: this.selectedCharacter,
      skillChargeTurns: this.skillChargeTurns,
      skillMaxTurns: this.getCharacterSkillCooldown(),
      isSkillReady: this.isSkillReady,
      moves: extra.moves || null,
      vfxEvents: extra.vfxEvents || null
    });
  }
}
