// main_v2.js: Real Integrated Controller & Core App Router (C-STORY-139 / C-STORY-140)
import { GameEventBus } from './src/core/GameEventBus.js';
import { StageManager } from './src/core/StageManager.js';
import { ViewRenderer } from './src/presentation/ViewRenderer.js';
import { AudioEffects } from './src/presentation/AudioEffects.js';
import { CombatVfxEngine } from './src/presentation/CombatVfxEngine.js';
import { DailyLoopManager } from './src/core/DailyLoopManager.js';
import { GachaEngine } from './src/core/GachaEngine.js';
import { InventoryManager } from './src/core/InventoryManager.js';
import { TutorialOverlay } from './src/presentation/TutorialOverlay.js';
import { ReplayView } from './src/presentation/ReplayView.js';
import { SmartHintEngine } from './src/core/SmartHintEngine.js';
import { CareerStatsView } from './src/presentation/CareerStatsView.js';
import { DailyChallengeView } from './src/presentation/DailyChallengeView.js';
import { GoldMineView } from './src/presentation/GoldMineView.js';
import { EndlessTowerManager } from './src/core/EndlessTowerManager.js';
import { EndlessTowerView } from './src/presentation/EndlessTowerView.js';
import { fitBoardToContainer } from './src/presentation/SharedCombatUI.js';
import { ThreesTutorialRunner } from './tutorial_v2_threes.js';
import {
  Direction, TileType, STAGE_CONFIGS, STAGE_0_CONFIG, BEGINNER_TRAINING_STAGES, Events,
  MONSTER_THEMES, HERO_THEMES, EQUIPMENT_THEMES, CHAPTER_CONFIGS, CHAPTER_MONSTER_POOLS,
  DEFEAT_TACTICAL_TIPS, getEquipmentImagePath, getMonsterImagePath,
  getHeroImagePath, getMonsterThemeByChapter, getTileTheme, CharacterClass, CHARACTER_SKILL_CONFIGS,
  DAILY_SIGNIN_REWARDS, DAILY_QUEST_CONFIGS, DAILY_ACTIVITY_CHEST_CONFIG, BASE_STAT_TIERS,
  getEditionStorageKey, getDailyEconomyScaling, EVENT_STAGE_TIERS,
  getDevDayOffset, advanceDevDay, resetDevDayOffset, getGameNow,
  getEditionProfile, getActiveMoveMode, setDevMoveMode, getActiveSpawnMode, setDevSpawnMode,
  readEditionStorageItem
} from './src/core/Constants.js';

class AppRouter {
  constructor() {
    this.state = 'LOBBY'; // 'LOBBY' | 'COMBAT'
    this.STAGE_CONFIGS = STAGE_CONFIGS;
    this.STAGE_0_CONFIG = STAGE_0_CONFIG;
    this.BEGINNER_TRAINING_STAGES = BEGINNER_TRAINING_STAGES;
    this.CHAPTER_CONFIGS = CHAPTER_CONFIGS;
    this.CHAPTER_MONSTER_POOLS = CHAPTER_MONSTER_POOLS;
    this.DAILY_QUEST_CONFIGS = DAILY_QUEST_CONFIGS;
    this.MONSTER_THEMES = MONSTER_THEMES;
    this.HERO_THEMES = HERO_THEMES;
    this.EQUIPMENT_THEMES = EQUIPMENT_THEMES;
    this.getMonsterThemeByChapter = getMonsterThemeByChapter;
    this.getMonsterImagePath = getMonsterImagePath;
    this.getEquipmentImagePath = getEquipmentImagePath;
    this.getHeroImagePath = getHeroImagePath;
    this.getTileTheme = getTileTheme;
    this.DAILY_SIGNIN_REWARDS = DAILY_SIGNIN_REWARDS;
    this.DAILY_QUEST_CONFIGS = DAILY_QUEST_CONFIGS;
    this.DAILY_ACTIVITY_CHEST_CONFIG = DAILY_ACTIVITY_CHEST_CONFIG;
    this.BASE_STAT_TIERS = BASE_STAT_TIERS;
    this.getDailyEconomyScaling = getDailyEconomyScaling;
    this.EVENT_STAGE_TIERS = EVENT_STAGE_TIERS;
    this.eventBus = new GameEventBus();
    this.stageManager = new StageManager(this.eventBus);
    this.replayView = new ReplayView(this.stageManager.telemetry);
    this.idleHintTimer = null;
    this.IDLE_HINT_MS = 8000;

    // Auto-reset 10s Smart Hint timer on any combat state change, and stop on Victory/Defeat
    this.eventBus.on(Events.BOARD_CHANGED, () => {
      if (this.state === 'COMBAT' && this.stageManager.isInBattle && !this.stageManager.isVictory && !this.stageManager.isGameOver) {
        this.resetIdleHintTimer();
      } else {
        this.stopIdleHintTimer();
      }
    });
    this.eventBus.on(Events.STAGE_VICTORY, () => this.stopIdleHintTimer());
    this.eventBus.on(Events.STAGE_DEFEAT, () => this.stopIdleHintTimer());
    this.audio = new AudioEffects();
    this.dailyLoopManager = new DailyLoopManager(this.eventBus, this.stageManager);
    this.stageManager.dailyLoopManager = this.dailyLoopManager;

    // Out-of-Combat Inventory Manager (C-STORY-139)
    this.initInventoryManager();

    this.isSliding = false;
    this.isSkillExecuting = false;
    this.currentAimingItem = null;

    // Active visual settings
    this.activeThemeSkin = readEditionStorageItem('rpg_2048_theme_skin') || 'kingdom';
    this.activeIconStyle = readEditionStorageItem('rpg_2048_icon_style') || 'style_e_clay';

    // DOM References
    this.lobbyWrapper = document.getElementById('lobby-wrapper');
    this.combatOverlay = document.getElementById('combat-overlay');
    this.boardGridEl = document.getElementById('battle-board');
    const vfxCanvas = document.getElementById('combat-vfx-canvas');

    // Presentation Engines
    if (this.boardGridEl) {
      this.viewRenderer = new ViewRenderer(this.boardGridEl);
      this.viewRenderer.setThemeSkin(this.activeThemeSkin);
      this.viewRenderer.setIconStyle(this.activeIconStyle);
      this.viewRenderer.setHeroClass(this.stageManager ? this.stageManager.getSelectedCharacter() : 'warrior');
    }
    if (vfxCanvas && this.boardGridEl) {
      this.vfxEngine = new CombatVfxEngine(vfxCanvas, this.boardGridEl);
    }

    // Tutorial Presentation Overlay (C-STORY-030 / C-STORY-140)
    const appContainer = document.getElementById('combat-overlay') || document.getElementById('app-container') || document.body;
    if (this.boardGridEl) {
      this.tutorialOverlay = new TutorialOverlay(appContainer, this.boardGridEl, this.eventBus);
    }
    this.threesTutorial = new ThreesTutorialRunner(this);
    window.launchNewTutorialTrial = () => this.threesTutorial.launch();

    this.bindCombatEvents();
    this.bindCombatControls();
    this.bindTitleScreen();
    this.initResponsiveLayout();
    this.careerStatsView = new CareerStatsView(this.stageManager.careerStats, this.stageManager);
    window.openCareerFootprint = (tab = 'overview') => this.careerStatsView.open(tab);
    window.closeCareerFootprint = () => this.careerStatsView.close();
    window.switchCareerTab = (tab) => this.careerStatsView.switchTab(tab);
    window.openCareerStageRecords = () => this.careerStatsView.openStageRecordsList();
    window.closeCareerStageRecords = () => this.careerStatsView.closeStageRecordsList();

    this.dailyChallengeView = new DailyChallengeView(this.stageManager.dailyChallenge, this.stageManager);
    window.openDailyChallenge = () => this.dailyChallengeView.open();
    window.closeDailyChallenge = () => this.dailyChallengeView.close();
    window.showDailyChallengeInfo = () => this.dailyChallengeView.showRulesInfo();
    window.openDailyStageDetail = (slot = 1) => this.dailyChallengeView.openStageDetail(slot);
    window.closeDailyStageDetail = () => this.dailyChallengeView.closeStageDetail();
    window.launchDailyChallengeBattle = (slotIndex = 1) => this.startDailyChallengeCombat(slotIndex);
    window.syncDailyChallengeButton = () => this.dailyChallengeView.syncLobbyButton();

    this.endlessTower = new EndlessTowerManager();
    this.endlessTowerView = new EndlessTowerView(this.endlessTower, this.stageManager, {
      audio: this.audio,
      onGoldChanged: () => this.syncHud(),
      onClosed: () => {
        if (this.goldMineView) {
          const gmOverlay = document.getElementById('gold-mine-overlay');
          if (gmOverlay && gmOverlay.style.display === 'flex') this.goldMineView.render();
        }
      }
    });
    window.openEndlessTower = () => this.endlessTowerView.openEntry();
    window.closeEndlessTower = () => this.endlessTowerView.close(true);
    window.showEndlessTowerInfo = () => this.endlessTowerView.showRulesInfo();
    window.toggleDevEndlessUnlimited = (enabled) => {
      if (this.endlessTower) this.endlessTower.setUnlimitedTestMode(enabled);
      const chk = document.getElementById('chk-dev-endless-unlimited');
      if (chk) chk.checked = !!enabled;
      if (this.goldMineView) {
        const gmOverlay = document.getElementById('gold-mine-overlay');
        if (gmOverlay && gmOverlay.style.display === 'flex') this.goldMineView.render();
      }
    };
    const etChk = document.getElementById('chk-dev-endless-unlimited');
    if (etChk && this.endlessTower) {
      etChk.checked = !!this.endlessTower.unlimitedTestMode;
    }

    this.goldMineView = new GoldMineView(this.stageManager.goldMine, this.stageManager, {
      endlessTower: this.endlessTower,
      onOpenEndlessTower: () => this.endlessTowerView.openEntry(),
      onShowEndlessInfo: () => this.endlessTowerView.showRulesInfo(),
      audio: this.audio,
      onGoldChanged: () => this.syncHud()
    });
    window.openGoldMine = () => this.goldMineView.open();
    window.closeGoldMine = () => this.goldMineView.close();
    window.showGoldMineInfo = () => this.goldMineView.showRulesInfo();
    window.syncGoldMineButton = () => this.goldMineView.syncLobbyButton();
    window.toggleDevGoldMineUnlimited = (enabled) => {
      if (this.stageManager && this.stageManager.goldMine) {
        this.stageManager.goldMine.setUnlimitedTestMode(enabled);
      }
      const chk = document.getElementById('chk-dev-goldmine-unlimited');
      if (chk) chk.checked = !!enabled;
      if (this.goldMineView) {
        this.goldMineView.syncLobbyButton();
        const gmOverlay = document.getElementById('gold-mine-overlay');
        if (gmOverlay && gmOverlay.style.display === 'flex') this.goldMineView.render();
      }
      if (typeof window.renderCampUpgrades === 'function') window.renderCampUpgrades();
    };
    const gmChk = document.getElementById('chk-dev-goldmine-unlimited');
    if (gmChk && this.stageManager && this.stageManager.goldMine) {
      gmChk.checked = !!this.stageManager.goldMine.state.unlimitedTestMode;
    }
    window.syncDevModeToggles = () => {
      const chkMove = document.getElementById('chk-dev-threes-move');
      const chkSpawn = document.getElementById('chk-dev-opposite-spawn');
      if (chkMove) chkMove.checked = getActiveMoveMode() === 'threes_one_step';
      if (chkSpawn) chkSpawn.checked = getActiveSpawnMode() === 'opposite_edge';
    };
    window.toggleDevThreesMove = (enabled) => {
      setDevMoveMode(enabled ? 'threes_one_step' : 'slide_full');
      if (typeof window.syncDevModeToggles === 'function') window.syncDevModeToggles();
    };
    window.toggleDevOppositeSpawn = (enabled) => {
      setDevSpawnMode(enabled ? 'opposite_edge' : 'random_any');
      if (typeof window.syncDevModeToggles === 'function') window.syncDevModeToggles();
    };
    window.syncDevModeToggles();

    window.syncDevDateDisplay = () => {
      const el = document.getElementById('dev-sim-date-label');
      if (!el) return;
      const now = getGameNow();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      const offset = getDevDayOffset();
      el.textContent = `${y}-${m}-${d}（偏移 ${offset >= 0 ? '+' : ''}${offset} 天）`;
    };
    window.simulateDevNextDay = () => {
      advanceDevDay(1);
      if (this.dailyLoopManager) this.dailyLoopManager.checkDailyReset();
      if (this.stageManager && this.stageManager.refreshDailyAdQuota) this.stageManager.refreshDailyAdQuota();
      this.syncHud();
      if (typeof window.syncDailyRedDots === 'function') window.syncDailyRedDots();
      if (this.dailyChallengeView) {
        this.dailyChallengeView.syncLobbyButton();
        const dcOverlay = document.getElementById('daily-challenge-overlay');
        if (dcOverlay && dcOverlay.style.display === 'flex') this.dailyChallengeView.render();
      }
      if (this.goldMineView) {
        this.goldMineView.syncLobbyButton();
        const gmOverlay = document.getElementById('gold-mine-overlay');
        if (gmOverlay && gmOverlay.style.display === 'flex') this.goldMineView.render();
      }
      if (typeof window.syncDevDateDisplay === 'function') window.syncDevDateDisplay();
    };
    window.resetDevSimulatedDay = () => {
      resetDevDayOffset();
      if (this.dailyLoopManager) this.dailyLoopManager.checkDailyReset();
      if (this.stageManager && this.stageManager.refreshDailyAdQuota) this.stageManager.refreshDailyAdQuota();
      this.syncHud();
      if (typeof window.syncDailyRedDots === 'function') window.syncDailyRedDots();
      if (this.dailyChallengeView) {
        this.dailyChallengeView.syncLobbyButton();
        const dcOverlay = document.getElementById('daily-challenge-overlay');
        if (dcOverlay && dcOverlay.style.display === 'flex') this.dailyChallengeView.render();
      }
      if (this.goldMineView) {
        this.goldMineView.syncLobbyButton();
        const gmOverlay = document.getElementById('gold-mine-overlay');
        if (gmOverlay && gmOverlay.style.display === 'flex') this.goldMineView.render();
      }
      if (typeof window.syncDevDateDisplay === 'function') window.syncDevDateDisplay();
    };
    window.syncDevDateDisplay();
    this.dailyChallengeView.syncLobbyButton();
    if (this.goldMineView) this.goldMineView.syncLobbyButton();
    this.syncHud();
    window.launchStageBattle = (stageId) => {
      const s = stageId !== undefined ? stageId : (window.currentSelectedStage !== undefined ? window.currentSelectedStage : 1);
      this.startCombat(s);
    };
    window.launchTacticalTrialBattle = (trialId) => {
      this.startTacticalTrialCombat(trialId);
    };

    // Initial render: Follow saved progression stage (C-STORY-149)
    const initTutDone = !(this.stageManager && this.stageManager.tutorialManager && !this.stageManager.tutorialManager.isCompleted);
    window.currentSelectedStage = initTutDone ? (this.stageManager.unlockedStageId || 1) : 0;
    setTimeout(() => {
      if (typeof window.renderAdventureStage === 'function') {
        window.renderAdventureStage();
      }
      if (typeof window.renderGearInventory === 'function') {
        window.renderGearInventory();
      }
      if (typeof window.renderHeroCards === 'function') {
        window.renderHeroCards();
      }
      if (typeof window.syncShopDisplay === 'function') {
        window.syncShopDisplay();
      }
    }, 100);
  }

  // ----------------------------------------------------
  // INVENTORY & LOADOUT MANAGEMENT (ITEM 6 & 9)
  // ----------------------------------------------------
  initInventoryManager() {
    const initCap = 16 + (this.stageManager.warehouseExpansionLevel || 0) * 4;
    this.inventoryManager = new InventoryManager(initCap);
    const raw = localStorage.getItem(getEditionStorageKey('rpg_2048_inventory_v2'));
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        this.inventoryManager.items = Array.isArray(parsed) ? parsed : [];
      } catch (e) {}
    } else {
      // Starter Gear for clean new profile
      this.inventoryManager.addItem(2); // 泥木劍 (2)
      this.inventoryManager.addItem(4); // 青銅短刃 (4)
      this.saveInventory();
    }
    this.inventoryManager.equippedItem = this.getEquippedGear();
    if (this.stageManager) {
      this.stageManager.inventory = this.inventoryManager;
    }
  }

  saveInventory() {
    localStorage.setItem(getEditionStorageKey('rpg_2048_inventory_v2'), JSON.stringify(this.inventoryManager.items));
  }

  getEquippedGear() {
    const raw = localStorage.getItem(getEditionStorageKey('rpg_2048_equipped_gear'));
    if (raw === 'none' || raw === 'null') return null;
    if (raw) {
      try { return JSON.parse(raw); } catch (e) {}
    }
    return { id: 'starter_sword', name: '泥木劍', val: 2, value: 2, img: 'assets/images/equipment_clay/equip_01.png' };
  }

  unequipGear() {
    const prev = this.getEquippedGear();
    const prevPower = prev ? (prev.value || prev.val || 0) : 0;
    localStorage.setItem(getEditionStorageKey('rpg_2048_equipped_gear'), 'none');
    if (this.inventoryManager) {
      this.inventoryManager.equippedItem = null;
    }
    if (this.stageManager && this.stageManager.telemetry) {
      this.stageManager.telemetry.recordTownAction({
        action: 'EQUIP_UNEQUIP',
        goldBefore: this.stageManager.gold,
        goldAfter: this.stageManager.gold,
        techTier: this.stageManager.baseTier,
        equippedPower: 0,
        detail: { prevPower }
      });
    }
    if (this.audio) this.audio.playClick();
    this.syncHud();
    if (typeof window.renderGearInventory === 'function') {
      window.renderGearInventory();
    }
  }

  equipGearItem(item, isAuto = false) {
    if (!item) return;
    const prev = this.getEquippedGear();
    const prevPower = prev ? (prev.value || prev.val || 0) : 0;
    const v = item.value || item.val || 2;
    const tier = Math.max(1, Math.min(16, Math.round(Math.log2(v))));
    const pad = String(tier).padStart(2, '0');
    const themeName = (EQUIPMENT_THEMES[v] && EQUIPMENT_THEMES[v].name) ? EQUIPMENT_THEMES[v].name : (item.name || '神兵裝備');
    const gear = {
      id: item.id || `gear_${Date.now()}`,
      name: themeName,
      val: v,
      value: v,
      img: `assets/images/equipment_clay/equip_${pad}.png`
    };
    localStorage.setItem(getEditionStorageKey('rpg_2048_equipped_gear'), JSON.stringify(gear));
    if (this.inventoryManager) {
      this.inventoryManager.equippedItem = gear;
    }
    if (this.stageManager && this.stageManager.telemetry && prevPower !== v) {
      this.stageManager.telemetry.recordTownAction({
        action: 'EQUIP_CHANGE',
        goldBefore: this.stageManager.gold,
        goldAfter: this.stageManager.gold,
        techTier: this.stageManager.baseTier,
        equippedPower: v,
        detail: { prevPower, newPower: v, itemId: gear.id, auto: !!isAuto }
      });
    }
    if (this.audio && !isAuto) this.audio.playCoin();
    this.syncHud();
    if (typeof window.renderGearInventory === 'function') {
      window.renderGearInventory();
    }
  }

  autoEquipStrongest() {
    if (!this.inventoryManager || !Array.isArray(this.inventoryManager.items)) return;
    if (this.inventoryManager.items.length === 0) {
      this.unequipGear();
      return;
    }
    const sortedDesc = [...this.inventoryManager.items].sort((a, b) => ((b.value || b.val || 0) - (a.value || a.val || 0)));
    const best = sortedDesc[0];
    const cur = this.getEquippedGear();
    const curVal = cur ? (cur.value || cur.val || 0) : 0;
    const bestVal = best ? (best.value || best.val || 0) : 0;
    const curStillExists = cur && this.inventoryManager.items.some(it => it.id === cur.id);
    if (best && (!curStillExists || bestVal > curVal)) {
      this.equipGearItem(best, true);
    }
  }

  // ----------------------------------------------------
  // REAL GACHA BRIDGE (Single Source of Truth via StageManager.pullGacha)
  // ----------------------------------------------------
  performGacha(count) {
    const res = this.stageManager.pullGacha(count);
    if (!res.success) {
      window.showGamePopup(`⚠️ ${res.reason}`);
      return { success: false };
    }

    const rolledItems = (res.items || []).map((it) => {
      const tier = it.value || 2;
      const tIdx = Math.max(1, Math.min(16, Math.round(Math.log2(tier))));
      const pad = String(tIdx).padStart(2, '0');
      it.name = (EQUIPMENT_THEMES[tier] && EQUIPMENT_THEMES[tier].name) ? EQUIPMENT_THEMES[tier].name : '神裝';
      it.img = `assets/images/equipment_clay/equip_${pad}.png`;
      return it;
    });

    this.saveInventory();
    this.autoEquipStrongest();
    if (this.audio) this.audio.playVictory();
    this.syncHud();
    if (typeof window.renderCampUpgrades === 'function') {
      window.renderCampUpgrades();
    }

    return { success: true, items: rolledItems, bonusItems: res.bonusItems, cost: res.cost, level: res.level, exp: res.exp, levelUp: res.levelUp };
  }

  // ----------------------------------------------------
  // C-STORY-176: ADAPTIVE BOARD SIZING & VIEWPORT SYNC
  // ----------------------------------------------------
  initResponsiveLayout() {
    const syncBoard = () => this.fitCombatBoard();
    window.addEventListener('resize', syncBoard, { passive: true });
    window.addEventListener('orientationchange', () => setTimeout(syncBoard, 150), { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncBoard, { passive: true });
    }
    const wrapper = this.boardGridEl ? this.boardGridEl.parentElement : null;
    if (wrapper && typeof ResizeObserver === 'function') {
      this._boardResizeObserver = new ResizeObserver(() => {
        if (this.state === 'COMBAT') this.fitCombatBoard();
      });
      this._boardResizeObserver.observe(wrapper);
    }
  }

  fitCombatBoard() {
    if (!this.boardGridEl) return;
    const wrapper = this.boardGridEl.parentElement;
    if (!wrapper) return;
    const fitted = fitBoardToContainer(this.boardGridEl, wrapper, {
      aspectRatio: 5 / 6,
      padW: 8,
      padH: 8,
      minAvailW: 80,
      minAvailH: 80,
      useImportant: true,
      setMaxHeight: true,
      gridCols: 5,
      gridGapTotal: 40,
    });
    if (!fitted) return;
    if (this.vfxEngine) this.vfxEngine.resize();
  }

  // ----------------------------------------------------
  // 10-SECOND IDLE SMART HINT ENGINE (課題 2 + C-STORY-176 Finger Guide)
  // ----------------------------------------------------
  clearSmartHint() {
    const pill = document.getElementById('combat-smart-hint-pill');
    if (pill) pill.style.display = 'none';
    const hand = document.getElementById('smart-hint-hand');
    if (hand) {
      hand.className = 'smart-hint-hand';
      hand.style.left = '';
      hand.style.top = '';
    }
    document.querySelectorAll('.smart-hint-glow').forEach(el => {
      el.classList.remove('smart-hint-glow');
      el.style.outline = '';
      el.style.boxShadow = '';
    });
  }

  stopIdleHintTimer() {
    if (this.idleHintTimer) {
      clearTimeout(this.idleHintTimer);
      this.idleHintTimer = null;
    }
    this.clearSmartHint();
  }

  _isInTutorialMode() {
    if (this.stageManager && this.stageManager.tutorialManager && this.stageManager.tutorialManager.isActive) return true;
    if (this.stageManager && this.stageManager.currentStageConfig && this.stageManager.currentStageConfig.id === 0) return true;
    if (this.combatOverlay && this.combatOverlay.classList.contains('tutorial-mode')) return true;
    return false;
  }

  resetIdleHintTimer() {
    this.stopIdleHintTimer();
    if (this.state !== 'COMBAT' || !this.stageManager || !this.stageManager.isInBattle || this.stageManager.isVictory || this.stageManager.isGameOver) {
      return;
    }
    if (this._isInTutorialMode() || window.__THREES_TUTORIAL_SANDBOX__) return;
    this.idleHintTimer = setTimeout(() => {
      this.showSmartHint();
    }, this.IDLE_HINT_MS);
  }

  _positionSmartHintHandOverElement(targetEl, extraClasses, badgeText, yRatio = 0.5) {
    const hand = document.getElementById('smart-hint-hand');
    const badge = document.getElementById('smart-hint-badge');
    const wrapper = this.boardGridEl ? this.boardGridEl.parentElement : null;
    if (!hand || !wrapper || !targetEl) return;

    const wRect = wrapper.getBoundingClientRect();
    const tRect = targetEl.getBoundingClientRect();
    if (wRect.width <= 0 || tRect.width <= 0) return;

    const cx = (tRect.left - wRect.left) + tRect.width / 2;
    const cy = (tRect.top - wRect.top) + tRect.height * yRatio;
    hand.style.left = `${Math.round(cx)}px`;
    hand.style.top = `${Math.round(cy)}px`;
    hand.className = `smart-hint-hand active ${extraClasses}`;
    if (badge) badge.textContent = badgeText || '';
  }

  showSmartHint() {
    if (this.state !== 'COMBAT' || !this.stageManager || !this.stageManager.isInBattle || this.stageManager.isVictory || this.stageManager.isGameOver) {
      return;
    }
    // Do not overlap with active Tutorial mode or POPUP
    if (this._isInTutorialMode()) {
      this.clearSmartHint();
      return;
    }

    const hint = SmartHintEngine.computeHint(this.stageManager);
    if (!hint) return;

    this.clearSmartHint();
    const pill = document.getElementById('combat-smart-hint-pill');

    // 1. CHECKMATE -> Floating red warning badge (0px layout cost)
    if (hint.type === 'CHECKMATE') {
      if (pill) {
        pill.style.borderColor = '#ef4444';
        pill.style.boxShadow = '0 0 14px rgba(239,68,68,0.85)';
        pill.style.color = '#fecaca';
        pill.textContent = `${hint.label}（${hint.reason}）`;
        pill.style.display = 'block';
      }
      return;
    }

    // 2. SLIDE -> Concise i18n-friendly label + animated finger swipe (unified with tutorial font size)
    if (hint.type === 'SLIDE' && hint.direction) {
      const dirLabels = { UP: '⬆ 上滑', DOWN: '⬇ 下滑', LEFT: '⬅ 左滑', RIGHT: '➡ 右滑' };
      const anchorEl = this.boardGridEl;
      this._positionSmartHintHandOverElement(anchorEl, `dir-${hint.direction}`, dirLabels[hint.direction] || '⬆ 上滑', 0.5);
      if (hint.target && this.boardGridEl) {
        const cells = this.boardGridEl.querySelectorAll('.grid-cell');
        const idx = hint.target.r * (this.stageManager.board.size || 5) + hint.target.c;
        const targetCell = cells[idx];
        if (targetCell) {
          targetCell.classList.add('smart-hint-glow');
          targetCell.style.outline = '2.5px solid #38bdf8';
        }
      }
      return;
    }

    // 3. GOLD_CASHOUT -> Finger & concise badge anchored at LOWER EDGE (yRatio=0.92) so coin value & icon stay 100% visible
    if (hint.type === 'GOLD_CASHOUT' && hint.target && this.boardGridEl) {
      const cells = this.boardGridEl.querySelectorAll('.grid-cell');
      const idx = hint.target.r * (this.stageManager.board.size || 5) + hint.target.c;
      const targetCell = cells[idx];
      if (targetCell) {
        targetCell.classList.add('smart-hint-glow');
        targetCell.style.outline = '2.5px solid #fbbf24';
        this._positionSmartHintHandOverElement(targetCell, 'dir-TAP hint-gold', '🪙 領取', 0.92);
      }
      return;
    }

    // 4. SKILL -> Pulsing halo + finger anchored below skill button (yRatio=1.28) so icon & label stay 100% unobstructed
    // If hint.target is provided (e.g. Archer Armor-Piercing Arrow -> highest-value BOSS), also highlight that target cell!
    if (hint.type === 'SKILL') {
      const skillBtn = document.getElementById('skill-badge-btn') || document.getElementById('btn-combat-skill') || document.getElementById('btn-char-skill');
      if (skillBtn) {
        skillBtn.classList.add('smart-hint-glow');
        skillBtn.style.outline = '2.5px solid #fbbf24';
        this._positionSmartHintHandOverElement(skillBtn, 'dir-TAP hint-action', '⚡ 技能', 1.28);
      }
      if (hint.target && this.boardGridEl) {
        const cells = this.boardGridEl.querySelectorAll('.grid-cell');
        const idx = hint.target.r * (this.stageManager.board.size || 5) + hint.target.c;
        const targetCell = cells[idx];
        if (targetCell) {
          targetCell.classList.add('smart-hint-glow');
          targetCell.style.outline = '2.5px solid #ef4444';
        }
      }
      return;
    }

    // 5. ITEM -> Pulsing halo + lower-edge finger tap on item button + optional target cell
    if (hint.itemType) {
      const itemLabels = { undo: '⏳ 沙漏', hammer: '🔨 戰鎚', snipe: '🏹 重弩' };
      const itemBtn = document.getElementById(`btn-item-${hint.itemType}`);
      if (itemBtn) {
        itemBtn.classList.add('smart-hint-glow');
        itemBtn.style.outline = '2.5px solid #fbbf24';
        this._positionSmartHintHandOverElement(itemBtn, 'dir-TAP hint-action', itemLabels[hint.itemType] || '道具', 0.92);
      }
      if (hint.target && this.boardGridEl) {
        const cells = this.boardGridEl.querySelectorAll('.grid-cell');
        const idx = hint.target.r * (this.stageManager.board.size || 5) + hint.target.c;
        const targetCell = cells[idx];
        if (targetCell) {
          targetCell.classList.add('smart-hint-glow');
          targetCell.style.outline = '2.5px solid #fbbf24';
        }
      }
    }
  }

  // ----------------------------------------------------
  // ROUTER STATE SWITCHING & COMBAT (ITEM 8)
  // ----------------------------------------------------
  switchAppState(newState) {
    this.state = newState;
    if (newState === 'COMBAT') {
      // Force hide all modal backdrops
      document.querySelectorAll('.modal-overlay').forEach(m => {
        m.classList.remove('active');
        m.style.display = 'none';
      });

      if (this.lobbyWrapper) this.lobbyWrapper.style.display = 'none';
      if (this.combatOverlay) {
        this.combatOverlay.style.display = 'flex';
        this.combatOverlay.setAttribute('tabindex', '0');
        this.combatOverlay.focus();
      }

      this.resetIdleHintTimer();

      requestAnimationFrame(() => {
        this.fitCombatBoard();
        if (this.vfxEngine) this.vfxEngine.resize();
      });
    } else {
      this.stopIdleHintTimer();
      if (this.combatOverlay) this.combatOverlay.style.display = 'none';
      if (this.lobbyWrapper) this.lobbyWrapper.style.display = 'flex';
      this.syncHud();

      if (typeof window.renderAdventureStage === 'function') {
        window.renderAdventureStage();
      }
      if (typeof window.renderCompendiumView === 'function') {
        window.renderCompendiumView();
      }
      if (typeof window.renderGearInventory === 'function') {
        window.renderGearInventory();
      }
      if (this.dailyChallengeView) {
        this.dailyChallengeView.syncLobbyButton();
      }
      if (this.goldMineView) {
        this.goldMineView.syncLobbyButton();
      }
      if (typeof window.updateDailyBadges === 'function') {
        window.updateDailyBadges();
      }
    }
  }

  syncHud() {
    const staminaEl = document.getElementById('txt-stamina') || document.getElementById('top-stamina-val');
    const goldEl = document.getElementById('txt-gold') || document.getElementById('top-gold-val');
    const gemsEl = document.getElementById('txt-gems') || document.getElementById('top-gems-val');

    if (staminaEl) {
      if (this.stageManager.hasUnlimitedStamina) {
        staminaEl.textContent = '∞';
      } else {
        staminaEl.textContent = `${this.stageManager.stamina} / ${this.stageManager.maxStamina}`;
      }
    }
    if (goldEl) {
      goldEl.textContent = `${Number(this.stageManager.gold || 0).toLocaleString()} +`;
    }
    if (gemsEl) {
      const gems = readEditionStorageItem('rpg_2048_gems') || '150';
      gemsEl.textContent = Number(gems).toLocaleString();
    }
    if (typeof window.syncShopDisplay === 'function') {
      window.syncShopDisplay();
    }
    if (typeof window.syncArmoryNavLock === 'function') {
      window.syncArmoryNavLock();
    }
    if (typeof window.syncTacticalTrialsBadge === 'function') {
      window.syncTacticalTrialsBadge();
    }
    if (this.goldMineView) {
      this.goldMineView.syncLobbyButton();
    }
  }

  startCombat(stageId) {
    if (this._victoryModalTimer) {
      clearTimeout(this._victoryModalTimer);
      this._victoryModalTimer = null;
    }
    this.isSkillExecuting = false;
    this.isSliding = false;
    if (this.vfxEngine) {
      this.vfxEngine.clear();
      this.vfxEngine.resize();
    }

    const isTutPending = this.stageManager && this.stageManager.tutorialManager && !this.stageManager.tutorialManager.isCompleted;
    if (stageId === 0 || (isTutPending && (stageId === undefined || stageId === 1))) {
      this.startTutorialCombat();
      return;
    }

    if (!this.stageManager.canStartStage()) {
      if (typeof window.openStaminaModal === 'function') {
        window.openStaminaModal();
      } else {
        window.showGamePopup('⚠️ 體力不足！戰鬥需要體力。');
      }
      return;
    }

    // Sync Camp Forge level to StageManager baseTier before rolling initial Next Tile Preview (C-STORY-152)
    try {
      const rawCamp = readEditionStorageItem('rpg_2048_camp_upgrades');
      if (rawCamp) {
        const parsedCamp = JSON.parse(rawCamp);
        if (parsedCamp && typeof parsedCamp.forge === 'number') {
          this.stageManager.baseTier = Math.max(1, Math.min(48, parsedCamp.forge));
        }
      }
    } catch (e) {}

    const eqGear = this.getEquippedGear();
    const heroStartPower = (eqGear && (eqGear.value || eqGear.val)) ? Number(eqGear.value || eqGear.val) : 2;
    const config = this.stageManager.startStage(stageId, heroStartPower);
    if (!config) return;

    if (this.instantSkillMode) {
      const maxCd = this.stageManager.getCharacterSkillCooldown();
      this.stageManager.skillChargeTurns = maxCd;
      this.stageManager.isSkillReady = true;
    }

    this.currentCombatStageId = stageId;
    this.switchAppState('COMBAT');
    if (this.combatOverlay) this.combatOverlay.classList.remove('tutorial-mode');
    if (this.tutorialOverlay) this.tutorialOverlay.hide();

    // Update Header Info
    const btnHint = document.getElementById('btn-trial-hint');
    const btnRetry = document.getElementById('btn-trial-retry');
    if (btnHint) btnHint.style.display = 'none';
    if (btnRetry) btnRetry.style.display = 'none';
    const stageNameEl = document.getElementById('combat-stage-name');
    const turnValEl = document.getElementById('combat-turn-val');
    const monsterValEl = document.getElementById('combat-monsters-val');
    if (stageNameEl) stageNameEl.textContent = config.name;
    if (turnValEl) turnValEl.textContent = '0';
    if (monsterValEl) monsterValEl.textContent = config.monsters ? config.monsters.length : 1;

    if (this.viewRenderer) {
      this.viewRenderer.setChapterId(config.chapter || 1);
      this.viewRenderer.setHeroClass(this.stageManager ? this.stageManager.getSelectedCharacter() : 'warrior');
      this.viewRenderer.renderBoard(this.stageManager.board);
    }
    this.updateNextPreview(this.stageManager.nextTilePreview);
    this.updateSkillUI();
    this.updateItemCounts();
  }

  startDailyChallengeCombat(slotIndex = 1) {
    const slot = slotIndex === 2 ? 2 : 1;
    if (this.stageManager && this.stageManager.dailyChallenge) {
      const cleared = this.stageManager.dailyChallenge.getClearedSlots();
      if (cleared.includes(slot)) {
        return;
      }
    }
    if (this.stageManager && !this.stageManager.canStartStage()) {
      if (typeof window.openStaminaModal === 'function') {
        window.openStaminaModal();
      } else {
        window.showGamePopup('⚠️ 體力不足！請先回復體力再挑戰。');
      }
      return;
    }
    if (this._victoryModalTimer) {
      clearTimeout(this._victoryModalTimer);
      this._victoryModalTimer = null;
    }
    this.isSkillExecuting = false;
    this.isSliding = false;
    if (this.dailyChallengeView) this.dailyChallengeView.close();
    if (this.vfxEngine) {
      this.vfxEngine.clear();
      this.vfxEngine.resize();
    }
    const config = this.stageManager.startDailyChallenge(slot);
    if (!config) return;

    this.currentCombatStageId = config.id;
    this.switchAppState('COMBAT');
    if (this.combatOverlay) this.combatOverlay.classList.remove('tutorial-mode');
    if (this.tutorialOverlay) this.tutorialOverlay.hide();

    const stageNameEl = document.getElementById('combat-stage-name');
    const turnValEl = document.getElementById('combat-turn-val');
    const monsterValEl = document.getElementById('combat-monsters-val');
    if (stageNameEl) stageNameEl.textContent = config.name;
    if (turnValEl) turnValEl.textContent = '0';
    if (monsterValEl) monsterValEl.textContent = config.monsters ? config.monsters.length : 1;

    if (this.viewRenderer) {
      this.viewRenderer.setChapterId(config.chapter || 1);
      this.viewRenderer.setHeroClass(this.stageManager ? this.stageManager.getSelectedCharacter() : 'warrior');
      this.viewRenderer.renderBoard(this.stageManager.board);
    }
    this.updateNextPreview(this.stageManager.nextTilePreview);
    this.updateSkillUI();
    this.updateItemCounts();
  }

  startTutorialCombat() {
    if (this._victoryModalTimer) {
      clearTimeout(this._victoryModalTimer);
      this._victoryModalTimer = null;
    }
    this.isSkillExecuting = false;
    this.isSliding = false;
    if (this.vfxEngine) {
      this.vfxEngine.clear();
      this.vfxEngine.resize();
    }
    if (this.stageManager && this.stageManager.tutorialManager) {
      this.stageManager.tutorialManager.isCompleted = false;
    }
    const config = this.stageManager.startTutorialStage();
    if (!config) return;

    this.currentCombatStageId = 0;
    this.switchAppState('COMBAT');
    if (this.combatOverlay) this.combatOverlay.classList.add('tutorial-mode');

    const stageNameEl = document.getElementById('combat-stage-name');
    const turnValEl = document.getElementById('combat-turn-val');
    const monsterValEl = document.getElementById('combat-monsters-val');
    if (stageNameEl) stageNameEl.textContent = config.name;
    if (turnValEl) turnValEl.textContent = '0';
    if (monsterValEl) monsterValEl.textContent = config.monsters ? config.monsters.length : 1;

    if (this.viewRenderer) {
      this.viewRenderer.setChapterId(config.chapter || 1);
      this.viewRenderer.setHeroClass(this.stageManager ? this.stageManager.getSelectedCharacter() : 'warrior');
      this.viewRenderer.renderBoard(this.stageManager.board);
    }
    this.updateNextPreview();
    this.updateSkillUI();
    this.updateItemCounts();
  }

  handleMove(dir) {
    if (!this.stageManager.isInBattle || this.isSliding || this.isSkillExecuting) return;
    if (this.threesTutorial && this.threesTutorial.isActive && this.threesTutorial.isInputBlocked()) return;
    const res = this.stageManager.handleMove(dir);
    if (this.threesTutorial && this.threesTutorial.isActive) {
      if (res.moved) this.threesTutorial.onValidMoveStarted();
      else this.threesTutorial.onBlockedMove();
    }
    if (res.moved) {
      if (res.merges > 0) this.audio.playMerge();
      else this.audio.playSlide();
    } else if (res.reason === 'TUTORIAL_RESTRICTED') {
      if (this.tutorialOverlay) {
        this.tutorialOverlay.triggerShakingFeedback();
      }
    } else {
      if (this.viewRenderer && this.viewRenderer.triggerInvalidMoveShake) {
        this.viewRenderer.triggerInvalidMoveShake(dir);
      }
    }
  }

  startTacticalTrialCombat(trialId) {
    if (!this.stageManager) return;
    const config = this.stageManager.startTacticalTrial(trialId);
    if (!config) return;

    this.currentCombatStageId = config.id;
    this.switchAppState('COMBAT');
    if (this.combatOverlay) this.combatOverlay.classList.remove('tutorial-mode');
    if (this.tutorialOverlay) this.tutorialOverlay.hide();

    const btnHint = document.getElementById('btn-trial-hint');
    const btnRetry = document.getElementById('btn-trial-retry');
    if (btnHint) btnHint.style.display = 'inline-flex';
    if (btnRetry) btnRetry.style.display = 'inline-flex';

    const stageNameEl = document.getElementById('combat-stage-name');
    const turnValEl = document.getElementById('combat-turn-val');
    const monsterValEl = document.getElementById('combat-monsters-val');
    if (stageNameEl) stageNameEl.textContent = config.name;
    if (turnValEl) turnValEl.textContent = config.maxTurns ? `0 / ${config.maxTurns}` : '0';
    if (monsterValEl) monsterValEl.textContent = this.stageManager.board.getMonsters().length;

    if (this.viewRenderer) {
      this.viewRenderer.setChapterId(1);
      this.viewRenderer.setHeroClass(this.stageManager ? this.stageManager.getSelectedCharacter() : 'warrior');
      this.viewRenderer.renderBoard(this.stageManager.board);
    }
    this.updateNextPreview(this.stageManager.nextTilePreview);
    this.updateSkillUI();
    this.updateItemCounts();
  }

  exitCombat() {
    const cfg = this.stageManager ? this.stageManager.currentStageConfig : null;
    const wasDailyChallenge = !!(cfg && cfg.isDailyChallenge);
    const wasPracticePuzzle = !!(cfg && cfg.isPracticePuzzle);
    const wasTutorialVictory = !!(cfg && cfg.id === 0 && this.stageManager.isVictory && !this.stageManager.trainingSkipped && (this.stageManager.unlockedStageId || 1) <= 1);
    const shouldTriggerArmoryGuide = !!(
      cfg &&
      this.stageManager &&
      this.stageManager.isVictory &&
      !this.stageManager.armoryIntroGuided &&
      ((!this.stageManager.trainingSkipped && cfg.id === 'T5') || cfg.id === 5)
    );
    if (this._victoryModalTimer) {
      clearTimeout(this._victoryModalTimer);
      this._victoryModalTimer = null;
    }
    if (this.threesTutorial && this.threesTutorial.isActive) {
      this.threesTutorial.isActive = false;
      window.__THREES_TUTORIAL_SANDBOX__ = false;
      if (this.threesTutorial.topBarEl) this.threesTutorial.topBarEl.style.display = 'none';
      if (this.threesTutorial.bottomBarEl) this.threesTutorial.bottomBarEl.style.display = 'none';
      if (this.threesTutorial.introDimEl) this.threesTutorial.introDimEl.style.display = 'none';
      if (this.threesTutorial.resetDialogueEl) this.threesTutorial.resetDialogueEl.style.display = 'none';
      if (this.threesTutorial.outroDialogueEl) this.threesTutorial.outroDialogueEl.style.display = 'none';
      if (this.threesTutorial.victoryModalEl) this.threesTutorial.victoryModalEl.style.display = 'none';
      if (this.threesTutorial.comparePopupEl) this.threesTutorial.comparePopupEl.style.display = 'none';
      if (this.threesTutorial.monsterDialogueEl) this.threesTutorial.monsterDialogueEl.style.display = 'none';
      this.threesTutorial._monsterSpawning = false;
      this.threesTutorial._pendingCompareAfterReset = false;
      this.threesTutorial.hideCoinFinger();
      const shelf = document.getElementById('combat-preview-shelf');
      if (shelf) shelf.style.removeProperty('display');
      this.threesTutorial.clearGoldHighlight();
    }
    this.isSkillExecuting = false;
    this.isSliding = false;
    if (this.combatOverlay) this.combatOverlay.classList.remove('tutorial-mode');
    if (this.tutorialOverlay) {
      this.tutorialOverlay.hide();
    }
    if (this.stageManager.tutorialManager) {
      this.stageManager.tutorialManager.isActive = false;
    }
    if (this.stageManager.isInBattle && !this.stageManager.isVictory && !this.stageManager.isGameOver) {
      this.stageManager.abandonBattleRewards();
    }
    this.stageManager.isInBattle = false;
    if (this.vfxEngine) this.vfxEngine.clear();

    const vModal = document.getElementById('modal-victory');
    const dModal = document.getElementById('modal-defeat');
    if (vModal) vModal.style.display = 'none';
    if (dModal) dModal.style.display = 'none';

    this.switchAppState('LOBBY');
    if (typeof window.renderAdventureStage === 'function') {
      window.renderAdventureStage();
    }
    if (wasDailyChallenge && this.dailyChallengeView) {
      this.dailyChallengeView.open();
    } else if (wasPracticePuzzle && typeof window.openTacticalTrialsModal === 'function') {
      window.openTacticalTrialsModal();
    } else if (wasTutorialVictory && typeof window.openTrainingSkipModal === 'function') {
      window.openTrainingSkipModal();
    } else if (shouldTriggerArmoryGuide && typeof window.triggerLobbyArmoryGuide === 'function') {
      window.triggerLobbyArmoryGuide();
    }
  }

  bindCombatEvents() {
    const handleBoardUpdate = (state) => {
      if (!state) return;
      if (this.stageManager && this.stageManager.currentStageConfig && this.viewRenderer) {
        this.viewRenderer.setChapterId(this.stageManager.currentStageConfig.chapter || 1);
        this.viewRenderer.setHeroClass(this.stageManager.getSelectedCharacter());
      }

      const turnValEl = document.getElementById('combat-turn-val');
      const monsterValEl = document.getElementById('combat-monsters-val');
      if (turnValEl && this.stageManager) {
        const tc = state.turnCount !== undefined ? state.turnCount : this.stageManager.turnCount;
        const maxT = (this.stageManager.currentStageConfig && this.stageManager.currentStageConfig.maxTurns) ? this.stageManager.currentStageConfig.maxTurns : null;
        turnValEl.textContent = maxT ? `${tc} / ${maxT}` : tc;
      }
      if (monsterValEl) {
        if (state.monstersRemaining !== undefined) {
          monsterValEl.textContent = state.monstersRemaining;
        } else if (this.stageManager && this.stageManager.board && typeof this.stageManager.board.getMonsters === 'function') {
          monsterValEl.textContent = this.stageManager.board.getMonsters().length;
        }
      }

      this.updateNextPreview(state.nextTilePreview !== undefined ? state.nextTilePreview : (this.stageManager ? this.stageManager.nextTilePreview : null));
      this.updateSkillUI();

      if (state.moves && state.moves.length > 0) {
        this.isSliding = true;
        const preSlideSlashEvents = (state.vfxEvents || []).filter(e => e.type === 'hero_slash_monster');
        const postSlideEvents = (state.vfxEvents || []).filter(e => e.type !== 'hero_slash_monster');

        if (preSlideSlashEvents.length > 0) {
          this.viewRenderer.playVfx(preSlideSlashEvents);
          if (this.audio && this.audio.playSlash) {
            this.audio.playSlash();
          }
        }

        this.viewRenderer.animateSlide(state.moves, () => {
          this.viewRenderer.renderBoard(state.board);
          if (postSlideEvents.length > 0) {
            this.viewRenderer.playVfx(postSlideEvents);
            const hasGoldMerge = postSlideEvents.some(e => e.type === 'gold_merge');
            if (hasGoldMerge && this.audio && this.audio.playCoin) {
              this.audio.playCoin();
            }
          }
          this.isSliding = false;
        });
        setTimeout(() => { this.isSliding = false; }, 350);
      } else {
        if (state.board && this.viewRenderer) {
          this.viewRenderer.renderBoard(state.board);
          if (state.vfxEvents && state.vfxEvents.length > 0) {
            this.viewRenderer.playVfx(state.vfxEvents);
            const hasGoldMerge = state.vfxEvents.some(e => e.type === 'gold_merge');
            if (hasGoldMerge && this.audio && this.audio.playCoin) {
              this.audio.playCoin();
            }
          }
        }
        this.isSliding = false;
      }
    };

    this.eventBus.on(Events.BOARD_CHANGED, handleBoardUpdate);
    if (Events.MOVE_COMPLETED) {
      this.eventBus.on(Events.MOVE_COMPLETED, handleBoardUpdate);
    }
    this.eventBus.on(Events.ITEMS_CHANGED, () => this.updateItemCounts());

    // C-STORY-153: Monster Kill & Gold Cash-out Sound Effects
    this.eventBus.on(Events.MONSTER_KILLED, () => {
      if (this.audio) {
        if (this.audio.playSlash) this.audio.playSlash();
        if (this.audio.playKill) this.audio.playKill();
      }
    });
    this.eventBus.on(Events.GOLD_CASHED_OUT, () => {
      if (this.audio && this.audio.playCoin) {
        this.audio.playCoin();
      }
    });

    // C-STORY-152: Character Skill Charge & Auto-Rescue Events
    this.eventBus.on(Events.SKILL_CHARGE_CHANGED, (payload) => {
      this.updateSkillUI(payload);
    });

    this.eventBus.on(Events.SKILL_USED, (payload) => {
      this.updateSkillUI();
      if (this.viewRenderer && this.stageManager && this.stageManager.board) {
        this.viewRenderer.renderBoard(this.stageManager.board);
      }
      if (payload && payload.isAutoRescue && !this.isSkillExecuting) {
        this.playAutoRescueCutin(payload);
      }
    });

    this.eventBus.on(Events.STAGE_UNLOCKED, (payload) => {
      const nextStageId = (payload && payload.stageId) ? payload.stageId : this.stageManager.unlockedStageId;
      if (nextStageId) {
        window.currentSelectedStage = nextStageId;
      }
    });

    this.eventBus.on(Events.STAGE_VICTORY, (data) => {
      if (window.__THREES_TUTORIAL_SANDBOX__) return;
      if (data && data.stage) {
        if (data.stage.isBeginnerTraining) {
          const tIdx = data.stage.trainingIndex || 1;
          window.currentSelectedStage = (tIdx < BEGINNER_TRAINING_STAGES.length) ? `T${tIdx + 1}` : 1;
        } else if (typeof data.stage.id === 'number' && data.stage.id > 0) {
          const nextId = Math.min(STAGE_CONFIGS.length, data.stage.id + 1);
          if (this.stageManager.unlockedStageId >= nextId) {
            window.currentSelectedStage = nextId;
          }
        }
      }

      // Immediately update monster count; board & swept gold VFX are rendered by emitState (C-STORY-153 & C-STORY-154)
      const monsterValEl = document.getElementById('combat-monsters-val');
      if (monsterValEl) monsterValEl.textContent = '0';

      const vModal = document.getElementById('modal-victory');
      if (vModal) {
        vModal.style.display = 'none';
        const titleEl = document.getElementById('victory-stage-name');
        const turnsEl = document.getElementById('victory-turns-val');
        const rewardEl = document.getElementById('victory-reward-val');
        const detailEl = document.getElementById('victory-reward-detail');

        if (titleEl) titleEl.textContent = data.stage.name;
        if (turnsEl) turnsEl.textContent = data.turns;
        const total = data.totalEarned !== undefined ? data.totalEarned : (data.rewardGold + (data.inBattleGold || 0));
        if (rewardEl) rewardEl.textContent = `🪙 +${total}`;
        const bGold = data.inBattleGold || 0;
        const sGold = data.sweepGold || 0;
        const battleHarvest = bGold + sGold;
        const isFirst = data.isFirstClear !== false && data.rewardGold > 0;
        if (detailEl) {
          let html = '';
          if (isFirst) {
            html += `
              <div class="victory-detail-row" style="display:flex; align-items:center;">
                <span class="victory-row-icon" style="display:inline-block; width:1.65em; text-align:center; flex-shrink:0;">★</span><span class="victory-row-label">【初次通關獎勵】+${data.rewardGold} 🪙</span>
              </div>
            `;
          }
          html += `
            <div class="victory-detail-row" style="display:flex; align-items:center;">
              <span class="victory-row-icon" style="display:inline-block; width:1.65em; text-align:center; flex-shrink:0;">⚔️</span><span class="victory-row-label">【戰鬥收穫】+${battleHarvest} 🪙</span>
            </div>
          `;
          if (sGold > 0) {
            html += `
              <div class="victory-detail-row victory-sub-row" style="display:flex; align-items:center; color:#fde68a;">
                <span class="victory-row-icon" style="display:inline-block; width:1.65em; flex-shrink:0;"></span><span class="victory-row-branch" style="display:inline-block; width:1em; text-align:center;">└</span><span>含盤面殘存自動結算 +${sGold} 🪙</span>
              </div>
            `;
          }
          detailEl.style.whiteSpace = 'normal';
          detailEl.innerHTML = html;
        }

        // Wait 0.8s (800ms) when sweeping remaining board gold so coin pop VFX finishes completely, or 0.6s (600ms) otherwise (C-STORY-153 & C-STORY-154)
        const victoryDelayMs = (sGold > 0) ? 800 : 600;
        if (this._victoryModalTimer) {
          clearTimeout(this._victoryModalTimer);
        }
        this._victoryModalTimer = setTimeout(() => {
          this._victoryModalTimer = null;
          if (this.state === 'COMBAT') {
            if (this.audio && this.audio.playVictory) this.audio.playVictory();
            vModal.style.display = 'flex';
          }
        }, victoryDelayMs);
      }
    });

    this.eventBus.on(Events.STAGE_DEFEAT, (data) => {
      this.audio.playDefeat();
      const dModal = document.getElementById('modal-defeat');
      if (dModal) {
        const stamBadge = document.getElementById('defeat-stamina-badge');
        const isPuzzle = !!(data && data.stage && data.stage.isPracticePuzzle);
        if (stamBadge && this.stageManager) {
          if (isPuzzle) {
            stamBadge.textContent = data.reason ? `🛡️ 戰術試煉（免扣體力）· ${data.reason}` : '🛡️ 戰術試煉：敗戰完全免扣體力';
          } else {
            const curStam = this.stageManager.hasUnlimitedStamina ? '∞' : `${this.stageManager.stamina}/${this.stageManager.maxStamina}`;
            stamBadge.textContent = this.stageManager.hasUnlimitedStamina
              ? `❤️ 遠征消耗：無限體力通行證生效中（當前 ∞）`
              : `❤️ 遠征消耗：-1 體力（當前 ${curStam}）`;
          }
        }
        const detailEl = document.getElementById('defeat-reward-detail');
        if (detailEl) detailEl.textContent = `⚔️【戰鬥合成領取】+${data.inBattleGold || 0} 🪙`;
        dModal.style.display = 'flex';
      }
    });

    this.eventBus.on('TUTORIAL_SKIP_REQUESTED', () => {
      if (this.stageManager.tutorialManager) {
        this.stageManager.tutorialManager.skipTutorial();
      }
      this.exitCombat();
    });

    this.eventBus.on(Events.TUTORIAL_COMPLETED, () => {
      if (this.combatOverlay) this.combatOverlay.classList.remove('tutorial-mode');
      if (this.tutorialOverlay) {
        this.tutorialOverlay.hide();
      }
      this.stageManager.unlockedStageId = Math.max(1, this.stageManager.unlockedStageId || 1);
      this.stageManager.maxUnlockedStage = this.stageManager.unlockedStageId;
      this.stageManager.saveData();
      window.currentSelectedStage = 1;
      if (typeof window.renderAdventureStage === 'function') {
        window.renderAdventureStage(1);
      }
      if (this.stageManager.isInBattle && this.stageManager.currentStageConfig && this.stageManager.currentStageConfig.id === 0) {
        setTimeout(() => {
          this.stageManager.handleVictory();
        }, 500);
      }
    });

    this.eventBus.on(Events.GOLD_CHANGED, () => this.syncHud());
    this.eventBus.on(Events.STAMINA_CHANGED, () => this.syncHud());
  }

  // C-STORY-155 & C-STORY-156: Title Splash Screen Controller & Custom UI Theme Initialization
  bindTitleScreen() {
    // Initialize Theme & Splash from LocalStorage
    if (typeof window.initCustomThemeFromStorage === 'function') {
      window.initCustomThemeFromStorage();
    }

    // C-STORY-157: Hide progress bar automatically once 100% / resources ready
    const loadingBox = document.getElementById('title-loading-box');
    if (loadingBox) {
      setTimeout(() => {
        loadingBox.classList.add('completed');
      }, 300);
    }

    const titleScreen = document.getElementById('view-title-screen');
    const btnStart = document.getElementById('btn-start-game');
    if (!titleScreen) return;

    let isDismissed = false;
    const enterGame = () => {
      if (isDismissed) return;
      isDismissed = true;
      if (this.audio && this.audio.playClick) this.audio.playClick();
      titleScreen.classList.add('fade-out');

      // Check tutorial status: if not completed (and edition does not skip auto-tutorial), launch Stage 0
      const skipAutoTut = Boolean(getEditionProfile().skipAutoTutorial);
      const isTutPending = !skipAutoTut && this.stageManager && this.stageManager.tutorialManager && !this.stageManager.tutorialManager.isCompleted;
      if (isTutPending) {
        setTimeout(() => {
          this.startTutorialCombat();
        }, 350);
      } else {
        if (typeof window.renderAdventureStage === 'function') {
          window.renderAdventureStage();
        }
      }
    };

    if (btnStart) {
      btnStart.addEventListener('click', (e) => {
        e.stopPropagation();
        enterGame();
      });
    }

    titleScreen.addEventListener('click', () => {
      enterGame();
    });
  }

  bindCombatControls() {
    // Return to Lobby Button
    const btnBack = document.getElementById('btn-combat-back');
    if (btnBack) {
      btnBack.addEventListener('click', () => {
        this.audio.playClick();
        const msg = '中途退出將放棄本局獲得的所有金幣收益！\n確定要返回冒險大廳嗎？';
        if (typeof window.showGameConfirm === 'function') {
          window.showGameConfirm(msg, '🏳️ 放棄本局挑戰', () => {
            this.exitCombat();
          }, { confirmText: '確定放棄', cancelText: '繼續戰鬥' });
        } else if (confirm('確定要返回大廳嗎？中途退出將放棄本局獲得的所有金幣收益！')) {
          this.exitCombat();
        }
      });
    }

    // Victory confirm
    const btnVictoryConfirm = document.getElementById('btn-victory-confirm') || document.getElementById('btn-victory-claim');
    if (btnVictoryConfirm) {
      btnVictoryConfirm.addEventListener('click', () => {
        this.audio.playClick();
        this.exitCombat();
      });
    }

    // Defeat options: Confirm button OR tap anywhere on #modal-defeat returns to Lobby (C-STORY-151)
    const dModalEl = document.getElementById('modal-defeat');
    if (dModalEl) {
      dModalEl.addEventListener('click', (e) => {
        if (e.target && e.target.id === 'btn-defeat-retry') return;
        this.audio.playClick();
        this.exitCombat();
      });
    }
    const btnDefeatLobby = document.getElementById('btn-defeat-lobby');
    if (btnDefeatLobby) {
      btnDefeatLobby.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audio.playClick();
        this.exitCombat();
      });
    }
    const btnDefeatRetry = document.getElementById('btn-defeat-retry');
    if (btnDefeatRetry) {
      btnDefeatRetry.addEventListener('click', () => {
        this.audio.playClick();
        const dModal = document.getElementById('modal-defeat');
        if (dModal) dModal.style.display = 'none';
        this.startCombat(this.currentCombatStageId);
      });
    }

    // Comprehensive PC Cross / Arrow Keys, WASD & Enter Start/End Stage Shortcut
    let lastEnterTs = 0;
    const isElVisible = (id) => {
      const el = document.getElementById(id);
      if (!el) return false;
      const st = window.getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
    };
    const BLOCKING_MODALS = [
      'modal-settings',
      'modal-battle-replay',
      'modal-camp-info',
      'modal-daily-signin',
      'modal-daily-quests',
      'modal-hero-detail',
      'modal-stamina-empty',
      'modal-quick-gacha',
      'modal-upgrade-capacity',
      'modal-gacha-result'
    ];

    const handleKeyDown = (e) => {
      // PC Enter Shortcut for Starting / Ending Stages
      if (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        if (e.repeat) return;
        const tag = (document.activeElement && document.activeElement.tagName) ? document.activeElement.tagName.toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (document.activeElement && document.activeElement.isContentEditable)) {
          return;
        }
        const now = Date.now();
        if (now - lastEnterTs < 300) return;

        // 0. Game Unified Popup Alert / Armory Step Card / Tutorial Popup Card -> Enter confirms immediately (C-STORY-187)
        if (isElVisible('modal-game-alert')) {
          const btnOk = document.getElementById('btn-game-alert-ok');
          if (btnOk) {
            e.preventDefault();
            e.stopPropagation();
            lastEnterTs = now;
            btnOk.click();
            return;
          }
        }
        if (isElVisible('modal-armory-step-card')) {
          const btnStepGo = document.getElementById('btn-armory-step-go');
          if (btnStepGo) {
            e.preventDefault();
            e.stopPropagation();
            lastEnterTs = now;
            btnStepGo.click();
            return;
          }
        }
        if (isElVisible('tutorial-popup-backdrop')) {
          const btnTutOk = document.getElementById('btn-tutorial-popup-confirm');
          if (btnTutOk) {
            e.preventDefault();
            e.stopPropagation();
            lastEnterTs = now;
            btnTutOk.click();
            return;
          }
        }

        // Ignore Enter when any system/utility modal is open
        if (BLOCKING_MODALS.some(id => isElVisible(id))) return;

        // 1. Victory Modal -> Confirm & End Stage
        if (isElVisible('modal-victory')) {
          const btnVic = document.getElementById('btn-victory-confirm');
          if (btnVic) {
            e.preventDefault();
            e.stopPropagation();
            lastEnterTs = now;
            btnVic.click();
            return;
          }
        }

        // 2. Defeat Modal -> Confirm & Return to Lobby
        if (isElVisible('modal-defeat')) {
          const btnDef = document.getElementById('btn-defeat-lobby');
          if (btnDef) {
            e.preventDefault();
            e.stopPropagation();
            lastEnterTs = now;
            btnDef.click();
            return;
          }
        }

        // 3. Stage Detail Modal -> Deploy / Start Stage
        if (isElVisible('modal-stage-detail')) {
          const deploySpan = document.getElementById('modal-stage-btn-deploy');
          const deployBtn = deploySpan ? deploySpan.closest('button') : null;
          if (deployBtn) {
            e.preventDefault();
            e.stopPropagation();
            lastEnterTs = now;
            deployBtn.click();
            return;
          }
        }

        // 4. Title Splash Screen -> Enter Lobby
        const btnTitleStart = document.getElementById('btn-start-game');
        if (btnTitleStart && btnTitleStart.offsetParent !== null && isElVisible('title-screen-overlay')) {
          e.preventDefault();
          e.stopPropagation();
          lastEnterTs = now;
          btnTitleStart.click();
          return;
        }

        // 5. Lobby Main Adventure Screen -> Start Stage directly
        if (this.state === 'LOBBY' && !this.stageManager.isInBattle) {
          const btnMainBattle = document.getElementById('btn-main-battle');
          if (btnMainBattle && btnMainBattle.offsetParent !== null) {
            e.preventDefault();
            e.stopPropagation();
            lastEnterTs = now;
            btnMainBattle.click();
            return;
          }
        }
        return;
      }

      if (this.state !== 'COMBAT' || !this.stageManager.isInBattle) return;

      let dir = null;
      const k = e.key;
      const c = e.code;
      const kc = e.keyCode;

      if (e.key === 'ArrowUp' || e.code === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.code === 'KeyW' || kc === 38 || kc === 87 || kc === 104) {
        dir = Direction.UP;
      } else if (e.key === 'ArrowDown' || e.code === 'ArrowDown' || e.key === 's' || e.key === 'S' || e.code === 'KeyS' || kc === 40 || kc === 83 || kc === 98) {
        dir = Direction.DOWN;
      } else if (e.key === 'ArrowLeft' || e.code === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.code === 'KeyA' || kc === 37 || kc === 65 || kc === 100) {
        dir = Direction.LEFT;
      } else if (e.key === 'ArrowRight' || e.code === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.code === 'KeyD' || kc === 39 || kc === 68 || kc === 102) {
        dir = Direction.RIGHT;
      }

      if (dir) {
        e.preventDefault();
        e.stopPropagation();
        this.handleMove(dir);
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });

    // Direct Click on Board Grid (C-STORY-144: Gold Tap & Item Target)
    if (this.boardGridEl) {
      this.boardGridEl.addEventListener('click', (e) => {
        if (this.state !== 'COMBAT' || !this.stageManager.isInBattle) return;
        const cell = e.target.closest('.grid-cell');
        if (!cell) return;
        const r = parseInt(cell.dataset.r, 10);
        const c = parseInt(cell.dataset.c, 10);
        if (!isNaN(r) && !isNaN(c)) {
          this.handleCellTap(r, c);
        }
      });
    }

    // PC Mouse Drag & Tap Controls (C-STORY-142 & C-STORY-144)
    const combatArea = this.combatOverlay;
    if (combatArea) {
      let isMouseDown = false;
      let mouseStartX = 0, mouseStartY = 0;

      combatArea.addEventListener('mousedown', (e) => {
        if (this.state !== 'COMBAT' || !this.stageManager.isInBattle) return;
        if (e.target.closest('button') || e.target.closest('.combat-top-bar') || e.target.closest('.cr-modal-box') || e.target.closest('.tutorial-popup-card') || e.target.closest('#btn-tutorial-skip')) {
          return;
        }
        if (e.target && e.target.tagName === 'IMG') e.preventDefault();
        isMouseDown = true;
        mouseStartX = e.clientX;
        mouseStartY = e.clientY;
      });

      window.addEventListener('mouseup', (e) => {
        if (!isMouseDown || this.state !== 'COMBAT' || !this.stageManager.isInBattle) return;
        isMouseDown = false;
        const dx = e.clientX - mouseStartX;
        const dy = e.clientY - mouseStartY;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        const isStep10Tolerance = !!(this.threesTutorial && this.threesTutorial.isActive && this.threesTutorial.step === 10 && Math.max(absX, absY) <= 36 && document.elementFromPoint(mouseStartX, mouseStartY)?.closest('.tile-gold'));

        if (!isStep10Tolerance && Math.max(absX, absY) > 20) {
          if (absX > absY) {
            this.handleMove(dx > 0 ? Direction.RIGHT : Direction.LEFT);
          } else {
            this.handleMove(dy > 0 ? Direction.DOWN : Direction.UP);
          }
        } else {
          // Tap / Click fallback
          const tapX = isStep10Tolerance ? mouseStartX : e.clientX;
          const tapY = isStep10Tolerance ? mouseStartY : e.clientY;
          const targetEl = document.elementFromPoint(tapX, tapY);
          const cell = targetEl ? targetEl.closest('.grid-cell') : null;
          if (cell) {
            const r = parseInt(cell.dataset.r, 10);
            const c = parseInt(cell.dataset.c, 10);
            if (!isNaN(r) && !isNaN(c)) {
              this.handleCellTap(r, c);
            }
          }
        }
      });
    }

    // Touch Swipe & Tap Controls
    if (combatArea) {
      let isTracking = false;
      let startX = 0, startY = 0;

      combatArea.addEventListener('touchstart', (e) => {
        if (this.state !== 'COMBAT' || !this.stageManager.isInBattle) return;
        if (e.target.closest('button') || e.target.closest('.combat-top-bar') || e.target.closest('.modal-card')) {
          isTracking = false;
          return;
        }
        isTracking = true;
        const touch = e.touches[0];
        startX = touch.clientX;
        startY = touch.clientY;
      }, { passive: true });

      combatArea.addEventListener('touchend', (e) => {
        if (!isTracking || this.state !== 'COMBAT' || !this.stageManager.isInBattle) return;
        isTracking = false;
        const touch = e.changedTouches[0];
        const dx = touch.clientX - startX;
        const dy = touch.clientY - startY;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        const isStep10Tolerance = !!(this.threesTutorial && this.threesTutorial.isActive && this.threesTutorial.step === 10 && Math.max(absX, absY) <= 36 && document.elementFromPoint(startX, startY)?.closest('.tile-gold'));

        if (!isStep10Tolerance && Math.max(absX, absY) > 25) {
          if (absX > absY) {
            this.handleMove(dx > 0 ? Direction.RIGHT : Direction.LEFT);
          } else {
            this.handleMove(dy > 0 ? Direction.DOWN : Direction.UP);
          }
        } else {
          const tapX = isStep10Tolerance ? startX : touch.clientX;
          const tapY = isStep10Tolerance ? startY : touch.clientY;
          const targetEl = document.elementFromPoint(tapX, tapY);
          const cell = targetEl ? targetEl.closest('.grid-cell') : null;
          if (cell) {
            const r = parseInt(cell.dataset.r, 10);
            const c = parseInt(cell.dataset.c, 10);
            if (!isNaN(r) && !isNaN(c)) {
              this.handleCellTap(r, c);
            }
          }
        }
      });
    }

    // Item Buttons (Undo, Hammer, Snipe)
    const btnUndo = document.getElementById('btn-item-undo');
    if (btnUndo) {
      btnUndo.addEventListener('click', () => {
        if (this.stageManager.useItem('undo')) {
          if (this.audio) this.audio.playUndo();
          this.updateItemCounts();
        }
      });
    }

    const btnHammer = document.getElementById('btn-item-hammer');
    if (btnHammer) {
      btnHammer.addEventListener('click', () => {
        if (this.currentAimingItem === 'hammer') {
          this.setAimingMode(null);
          return;
        }
        const count = (this.stageManager.items && this.stageManager.items.hammer) || 0;
        if (count <= 0) {
          window.showGamePopup('破壞戰槌數量不足，可至商店免費領取！');
          return;
        }
        if (this.audio) this.audio.playClick();
        this.setAimingMode('hammer');
      });
    }

    const btnSnipe = document.getElementById('btn-item-snipe');
    if (btnSnipe) {
      btnSnipe.addEventListener('click', () => {
        if (this.currentAimingItem === 'snipe') {
          this.setAimingMode(null);
          return;
        }
        const count = (this.stageManager.items && this.stageManager.items.snipe) || 0;
        if (count <= 0) {
          window.showGamePopup('精準重弩數量不足，可至商店免費領取！');
          return;
        }
        if (this.audio) this.audio.playClick();
        this.setAimingMode('snipe');
      });
    }

    const btnCancelTarget = document.getElementById('btn-cancel-target');
    if (btnCancelTarget) {
      btnCancelTarget.addEventListener('click', () => {
        if (this.audio) this.audio.playClick();
        this.setAimingMode(null);
      });
    }

    // Character Skill Button & Wrapper Click Trigger (C-STORY-152)
    const handleSkillClick = (e) => {
      e.stopPropagation();
      if (!this.stageManager || !this.stageManager.isInBattle) return;
      if (this.isSkillExecuting) return;
      if (!this.stageManager.isSkillReady) {
        const cur = this.stageManager.skillChargeTurns || 0;
        const max = this.stageManager.getCharacterSkillCooldown();
        this.showFloatingCombatText(`⏳ 技能充能中（${cur}/${max} 回合）`, '#94a3b8');
        return;
      }
      this.triggerSkillWithVfx(false);
    };

    const skillBtn = document.getElementById('skill-badge-btn');
    const skillWrapper = document.getElementById('combat-skill-wrapper');
    if (skillBtn) {
      skillBtn.addEventListener('click', handleSkillClick);
    }
    if (skillWrapper) {
      skillWrapper.style.cursor = 'pointer';
      skillWrapper.addEventListener('click', (e) => {
        if (e.target && e.target.closest('#skill-badge-btn')) return;
        handleSkillClick(e);
      });
    }
  }

  // C-STORY-152: Real Next Tile Preview Renderer synced with StageManager.nextTilePreview
  updateNextPreview(previewOverride) {
    const cardEl = document.getElementById('next-preview-card');
    const badgeEl = document.getElementById('next-card-badge');
    const valEl = document.getElementById('next-card-val');
    if (!cardEl || !badgeEl || !valEl || !this.stageManager) return;

    const preview = (previewOverride !== undefined && previewOverride !== null)
      ? previewOverride
      : this.stageManager.nextTilePreview;

    if (!preview) {
      cardEl.style.display = 'none';
      return;
    }
    cardEl.style.display = 'flex';

    if (preview.type === TileType.GOLD) {
      valEl.textContent = preview.value;
      cardEl.classList.add('preview-gold');
      cardEl.style.backgroundColor = '';
      cardEl.style.borderColor = '';
      badgeEl.innerHTML = '';
      badgeEl.style.display = 'none';
    } else {
      let theme = null;
      let previewImgPath = null;
      const chId = (this.stageManager && this.stageManager.currentStageConfig)
        ? this.stageManager.currentStageConfig.chapter
        : 1;

      if (preview.type === TileType.MONSTER) {
        theme = getMonsterThemeByChapter(chId, preview.value);
        previewImgPath = getMonsterImagePath(chId, preview.value, this.activeIconStyle);
      } else if (preview.type === TileType.HERO) {
        theme = HERO_THEMES[preview.value];
        const activeChar = this.stageManager ? this.stageManager.selectedCharacter : 'warrior';
        previewImgPath = getHeroImagePath(preview.value, this.activeIconStyle, activeChar);
      } else {
        theme = EQUIPMENT_THEMES[preview.value] || { bg: '#334155', border: '#475569', text: '#ffffff', badge: '⚔️' };
        const activeChar = this.stageManager ? this.stageManager.selectedCharacter : 'warrior';
        previewImgPath = getEquipmentImagePath(preview.value, this.activeIconStyle, activeChar);
      }

      valEl.textContent = preview.value;
      cardEl.classList.remove('preview-gold');
      cardEl.style.backgroundColor = (theme && theme.bg) || '#334155';
      cardEl.style.borderColor = (theme && theme.border) || '#475569';

      if (previewImgPath) {
        badgeEl.style.display = 'flex';
        badgeEl.innerHTML = `<img src="${previewImgPath}" class="next-preview-img" alt="next-tile" onerror="this.parentElement.textContent='⚔️'">`;
      } else if (theme && theme.badge) {
        badgeEl.style.display = 'flex';
        badgeEl.textContent = theme.badge;
      } else {
        badgeEl.style.display = 'flex';
        badgeEl.textContent = '⚔️';
      }
    }

    cardEl.classList.remove('pop-effect');
    void cardEl.offsetWidth;
    cardEl.classList.add('pop-effect');
  }

  // C-STORY-152: Real Character Skill Charge & Readiness UI Sync
  updateSkillUI(payload) {
    const progressEl = document.getElementById('skill-ring-progress');
    const turnLabelEl = document.getElementById('skill-turn-label');
    const skillBtn = document.getElementById('skill-badge-btn');
    const iconEl = document.getElementById('skill-badge-icon');
    const nameLabelEl = document.getElementById('skill-name-label');
    if (!progressEl || !turnLabelEl || !skillBtn || !this.stageManager) return;

    const character = (payload && payload.character) ? payload.character : this.stageManager.getSelectedCharacter();
    const chargeTurns = (payload && payload.chargeTurns !== undefined) ? payload.chargeTurns : (this.stageManager.skillChargeTurns || 0);
    const maxTurns = (payload && payload.maxTurns !== undefined) ? payload.maxTurns : this.stageManager.getCharacterSkillCooldown();
    const isReady = (payload && payload.isReady !== undefined) ? payload.isReady : !!this.stageManager.isSkillReady;

    const cfg = CHARACTER_SKILL_CONFIGS[character] || CHARACTER_SKILL_CONFIGS.warrior;
    if (iconEl) iconEl.textContent = cfg.avatar;
    if (nameLabelEl) nameLabelEl.textContent = cfg.skillName;
    turnLabelEl.textContent = isReady ? '就緒！點擊施放' : `${chargeTurns}/${maxTurns}`;

    const circumference = 113.1;
    const percent = maxTurns > 0 ? Math.min(1, chargeTurns / maxTurns) : 1;
    progressEl.style.strokeDashoffset = (circumference * (1 - percent)).toString();

    if (isReady) {
      skillBtn.disabled = false;
      skillBtn.classList.add('ready');
    } else {
      skillBtn.disabled = true;
      skillBtn.classList.remove('ready');
    }
  }

  // C-STORY-152: Active Skill Cut-in & Canvas 2D VFX Execution
  async triggerSkillWithVfx(isAutoRescue = false) {
    if (this.isSkillExecuting) return;
    if (!this.stageManager || !this.stageManager.isSkillReady) return;

    this.isSkillExecuting = true;
    try {
      const classId = this.stageManager.getSelectedCharacter();

      // Pre-check for Merchant when no gold exists on board
      if (classId === CharacterClass.MERCHANT) {
        let hasGold = false;
        for (let r = 0; r < 5; r++) {
          for (let c = 0; c < 5; c++) {
            const t = this.stageManager.board.getTile(r, c);
            if (t && t.isGold()) {
              hasGold = true;
              break;
            }
          }
          if (hasGold) break;
        }
        if (!hasGold) {
          this.showFloatingCombatText('⚠️ 盤面無金幣可供回收！', '#f59e0b');
          this.isSkillExecuting = false;
          return;
        }
      }

      // Pre-check for Archer when no monsters exist on board
      if (classId === CharacterClass.ARCHER) {
        const monsters = this.stageManager.board.getMonsters();
        if (!monsters || monsters.length === 0) {
          this.showFloatingCombatText('⚠️ 場上無魔物目標！', '#f59e0b');
          this.isSkillExecuting = false;
          return;
        }
      }

      // Step 1: Cut-in Presentation
      const cutinLayer = document.getElementById('skill-cutin-layer');
      const cutinAvatar = document.getElementById('skill-cutin-avatar');
      if (cutinLayer && cutinAvatar) {
        cutinAvatar.className = 'skill-cutin-avatar';
        if (classId === CharacterClass.WARRIOR) cutinAvatar.classList.add('aura-warrior');
        else if (classId === CharacterClass.ARCHER) cutinAvatar.classList.add('aura-archer');
        else if (classId === CharacterClass.MERCHANT) cutinAvatar.classList.add('aura-merchant');
        cutinLayer.style.display = 'flex';
        if (this.audio && this.audio.playVictory) this.audio.playVictory();
        await new Promise(resolve => setTimeout(resolve, 450));
        cutinLayer.style.display = 'none';
      }

      // Step 2: Canvas 2D Physics VFX & Skill State Mutation
      if (this.vfxEngine) {
        if (classId === CharacterClass.WARRIOR) {
          const hero = this.stageManager.board.getHero();
          if (hero) {
            const hr = (hero.r !== undefined) ? hero.r : hero.row;
            const hc = (hero.c !== undefined) ? hero.c : hero.col;
            const crossOffsets = [{ r: -1, c: 0 }, { r: 1, c: 0 }, { r: 0, c: -1 }, { r: 0, c: 1 }];
            const targetCoords = [];
            crossOffsets.forEach(off => {
              const nr = hr + off.r;
              const nc = hc + off.c;
              if (nr >= 0 && nr < 5 && nc >= 0 && nc < 5) {
                const t = this.stageManager.board.getTile(nr, nc);
                if (t && (t.isEquipment() || t.isGold())) {
                  targetCoords.push({ r: nr, c: nc });
                }
              }
            });

            await this.vfxEngine.playCrossBreaker(hr, hc, targetCoords, () => {
              const res = this.stageManager.triggerCharacterSkill(isAutoRescue);
              if (this.audio && this.audio.playSkillCrossCleave) this.audio.playSkillCrossCleave();
              else if (this.audio && this.audio.playMerge) this.audio.playMerge();
              if (res.success) {
                this.showFloatingCombatText(`💥 十字碎裂！大地岩崩粉碎周邊 ${res.destroyedTiles.length} 個方塊！`);
              }
            });
          } else {
            this.stageManager.triggerCharacterSkill(isAutoRescue);
          }
        } else if (classId === CharacterClass.ARCHER) {
          const hero = this.stageManager.board.getHero();
          const monsters = this.stageManager.board.getMonsters();
          let maxVal = -1;
          monsters.forEach(m => { if (m.value > maxVal) maxVal = m.value; });
          const candidates = monsters.filter(m => m.value === maxVal);
          const targetMonster = candidates[0];

          if (hero && targetMonster) {
            const hr = (hero.r !== undefined) ? hero.r : hero.row;
            const hc = (hero.c !== undefined) ? hero.c : hero.col;
            const mr = (targetMonster.r !== undefined) ? targetMonster.r : targetMonster.row;
            const mc = (targetMonster.c !== undefined) ? targetMonster.c : targetMonster.col;

            await this.vfxEngine.playArmorPiercingArrow(hr, hc, mr, mc, () => {
              const res = this.stageManager.triggerCharacterSkill(isAutoRescue);
              if (this.audio && this.audio.playSkillArmorPiercingArrow) this.audio.playSkillArmorPiercingArrow();
              else if (this.audio && this.audio.playMerge) this.audio.playMerge();
              if (res.success) {
                if (res.action === 'slain') {
                  this.showFloatingCombatText(`🏹 破甲重矢！極光流星一擊秒殺魔物！`);
                } else {
                  this.showFloatingCombatText(`🏹 破甲重矢！流星重擊破甲折半（${res.originalVal} ➔ ${res.newVal}）！`);
                }
              }
            });
          } else {
            this.stageManager.triggerCharacterSkill(isAutoRescue);
          }
        } else if (classId === CharacterClass.MERCHANT) {
          const goldCoords = [];
          for (let r = 0; r < 5; r++) {
            for (let c = 0; c < 5; c++) {
              const t = this.stageManager.board.getTile(r, c);
              if (t && t.isGold()) {
                goldCoords.push({ r, c });
              }
            }
          }

          await this.vfxEngine.playGoldenEmergency(goldCoords, () => {
            const res = this.stageManager.triggerCharacterSkill(isAutoRescue);
            if (this.audio && this.audio.playSkillGoldenEmergency) this.audio.playSkillGoldenEmergency();
            else if (this.audio && this.audio.playMerge) this.audio.playMerge();
            if (res.success) {
              this.showFloatingCombatText(`🪙 黃金急召！純金金幣狂潮瞬間回收 ${res.totalCashed} 金幣！`);
            }
          });
        }
      } else {
        this.stageManager.triggerCharacterSkill(isAutoRescue);
      }
    } catch (err) {
      console.error('Error during triggerSkillWithVfx:', err);
    } finally {
      const vfxLayer = document.getElementById('skill-board-vfx-layer');
      if (vfxLayer) vfxLayer.innerHTML = '';
      if (this.viewRenderer && this.stageManager && this.stageManager.board) {
        this.viewRenderer.renderBoard(this.stageManager.board);
      }
      this.updateSkillUI();
      this.isSkillExecuting = false;
    }
  }

  // C-STORY-152: Passive Auto-Rescue Cut-in & Board VFX when Full Board Deadlock is Rescued
  async playAutoRescueCutin(payload) {
    if (this.isSkillExecuting) return;
    this.isSkillExecuting = true;

    try {
      const cutinLayer = document.getElementById('skill-cutin-layer');
      const cutinAvatar = document.getElementById('skill-cutin-avatar');
      if (cutinLayer && cutinAvatar) {
        cutinAvatar.className = 'skill-cutin-avatar';
        if (payload.classId === CharacterClass.WARRIOR) cutinAvatar.classList.add('aura-warrior');
        if (payload.classId === CharacterClass.ARCHER) cutinAvatar.classList.add('aura-archer');
        if (payload.classId === CharacterClass.MERCHANT) cutinAvatar.classList.add('aura-merchant');
        cutinLayer.style.display = 'flex';
        this.showFloatingCombatText('🛡️ 絕處逢生！瀕死自動觸發技能自救！', '#38bdf8');
        if (this.audio && this.audio.playVictory) this.audio.playVictory();
        await new Promise(r => setTimeout(r, 450));
        cutinLayer.style.display = 'none';
      }

      if (this.vfxEngine && this.stageManager) {
        const hero = this.stageManager.board.getHero();
        const hr = hero ? ((hero.r !== undefined) ? hero.r : hero.row) : 2;
        const hc = hero ? ((hero.c !== undefined) ? hero.c : hero.col) : 2;

        if (payload.classId === CharacterClass.WARRIOR) {
          const targets = payload.destroyedTiles || [];
          await this.vfxEngine.playCrossBreaker(hr, hc, targets);
          if (this.audio && this.audio.playSkillCrossCleave) this.audio.playSkillCrossCleave();
          this.showFloatingCombatText(`💥 絕處逢生·十字碎裂！大地岩崩粉碎 ${targets.length} 個方塊脫困！`);
        } else if (payload.classId === CharacterClass.ARCHER) {
          const tm = payload.targetMonster;
          if (tm) {
            const mr = (tm.r !== undefined) ? tm.r : tm.row;
            const mc = (tm.c !== undefined) ? tm.c : tm.col;
            await this.vfxEngine.playArmorPiercingArrow(hr, hc, mr, mc);
            if (this.audio && this.audio.playSkillArmorPiercingArrow) this.audio.playSkillArmorPiercingArrow();
            this.showFloatingCombatText(`🏹 絕處逢生·破甲重矢！極光流星一擊秒殺魔物脫困！`);
          }
        } else if (payload.classId === CharacterClass.MERCHANT) {
          const goldCoords = payload.cashedCoords || [];
          await this.vfxEngine.playGoldenEmergency(goldCoords);
          if (this.audio && this.audio.playSkillGoldenEmergency) this.audio.playSkillGoldenEmergency();
          this.showFloatingCombatText(`🪙 絕處逢生·黃金急召！純金金幣狂潮回收 ${payload.totalCashed} 金幣脫困！`);
        }
      }
    } catch (err) {
      console.error('Error during playAutoRescueCutin:', err);
    } finally {
      const vfxLayer = document.getElementById('skill-board-vfx-layer');
      if (vfxLayer) vfxLayer.innerHTML = '';
      if (this.viewRenderer && this.stageManager && this.stageManager.board) {
        this.viewRenderer.renderBoard(this.stageManager.board);
      }
      this.updateSkillUI();
      this.isSkillExecuting = false;
    }
  }

  showFloatingCombatText(text, color = '#facc15') {
    const floatEl = document.createElement('div');
    floatEl.style.position = 'fixed';
    floatEl.style.top = '120px';
    floatEl.style.left = '50%';
    floatEl.style.transform = 'translateX(-50%)';
    floatEl.style.background = 'rgba(15, 23, 42, 0.95)';
    floatEl.style.border = `1px solid ${color}`;
    floatEl.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.6)';
    floatEl.style.color = color;
    floatEl.style.fontWeight = '900';
    floatEl.style.fontSize = '0.9rem';
    floatEl.style.padding = '8px 16px';
    floatEl.style.borderRadius = '20px';
    floatEl.style.zIndex = '9999';
    floatEl.style.pointerEvents = 'none';
    floatEl.textContent = text;
    document.body.appendChild(floatEl);
    setTimeout(() => {
      if (floatEl.parentNode) floatEl.parentNode.removeChild(floatEl);
    }, 1800);
  }

  handleCellTap(r, c) {
    if (!this.stageManager.isInBattle || this.isSliding || this.isSkillExecuting) return;

    if (this.currentAimingItem === 'hammer') {
      const res = this.stageManager.useHammerItem(r, c);
      if (!res.success) {
        window.showGamePopup(res.reason);
      } else {
        this.setAimingMode(null);
        if (res.action === 'cash_out') {
          if (this.audio) this.audio.playCoin();
        } else if (res.action === 'smash_equipment') {
          if (this.vfxEngine && typeof this.vfxEngine.playHammerShatter === 'function') {
            this.vfxEngine.playHammerShatter(r, c);
          }
          if (this.audio && typeof this.audio.playSlash === 'function') {
            this.audio.playSlash();
          }
        }
      }
      return;
    }

    if (this.currentAimingItem === 'snipe') {
      const res = this.stageManager.useSnipeItem(r, c);
      if (!res.success) {
        window.showGamePopup(res.reason);
      } else {
        this.setAimingMode(null);
      }
      return;
    }

    const tile = this.stageManager.board.getTile(r, c);
    if (tile && tile.isGold()) {
      if (this.threesTutorial && this.threesTutorial.isActive && this.threesTutorial.step < 10) {
        if (typeof window.showGamePopup === 'function') {
          window.showGamePopup('先滑動合成兩個金幣方塊，下一步再點擊領取！');
        }
        return;
      }
      const res = this.stageManager.cashOutGoldTile(r, c);
      if (res && res.success) {
        if (this.viewRenderer && this.viewRenderer.playVfx) {
          this.viewRenderer.playVfx([{ type: 'gold_merge', r, c, value: res.amount }]);
        }
        if (this.audio) this.audio.playCoin();
      } else if (res && !res.success && res.reason) {
        window.showGamePopup(res.reason);
      }
    }
  }

  setAimingMode(mode) {
    this.currentAimingItem = mode;
    const btnHammer = document.getElementById('btn-item-hammer');
    const btnSnipe = document.getElementById('btn-item-snipe');
    const banner = document.getElementById('targeting-banner');
    const text = document.getElementById('targeting-text');

    if (btnHammer) btnHammer.classList.toggle('active', mode === 'hammer');
    if (btnSnipe) btnSnipe.classList.toggle('active', mode === 'snipe');

    if (banner) {
      if (mode === 'hammer') {
        banner.style.display = 'flex';
        if (text) text.textContent = '🔨 瞄準模式：點選裝備粉碎，點選金幣直接領取（不耗戰槌）';
      } else if (mode === 'snipe') {
        banner.style.display = 'flex';
        if (text) text.textContent = '🏹 瞄準模式：點選任意 1 隻魔物無損狙殺！';
      } else {
        banner.style.display = 'none';
      }
    }
  }

  updateItemCounts() {
    const items = (this.stageManager && this.stageManager.items) ? this.stageManager.items : { undo: 0, hammer: 0, snipe: 0 };
    const undoCount = document.getElementById('item-count-undo');
    const hammerCount = document.getElementById('item-count-hammer');
    const snipeCount = document.getElementById('item-count-snipe');
    if (undoCount) {
      undoCount.textContent = items.undo !== undefined ? items.undo : 0;
      undoCount.classList.toggle('empty', (items.undo || 0) <= 0);
    }
    if (hammerCount) {
      hammerCount.textContent = items.hammer !== undefined ? items.hammer : 0;
      hammerCount.classList.toggle('empty', (items.hammer || 0) <= 0);
    }
    if (snipeCount) {
      snipeCount.textContent = items.snipe !== undefined ? items.snipe : 0;
      snipeCount.classList.toggle('empty', (items.snipe || 0) <= 0);
    }
  }
}

// Global bootstrap
window.addEventListener('DOMContentLoaded', () => {
  window.appRouter = new AppRouter();
  window.app = window.appRouter;
});
