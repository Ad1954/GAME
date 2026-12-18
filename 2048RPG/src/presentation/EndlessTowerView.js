// EndlessTowerView.js: Full-Screen Endless Tower UI & Two-Stage Checkpoint Overlay (C-STORY-223)
import {
  Direction,
  TileType,
  getHeroImagePath,
  getEquipmentImagePath,
  getMonsterImagePath,
  getTileTheme,
  getGoldTheme,
  getGoldImagePath,
  getGoldVisualTransform,
  getGoldVisualEffects,
  buildGoldIconFilter,
  buildGoldTileBackground
} from '../core/Constants.js';
import { CombatVfxEngine } from './CombatVfxEngine.js';
import { SmartHintEngine } from '../core/SmartHintEngine.js';
import { fitBoardToContainer, buildSharedTileHtml } from './SharedCombatUI.js';

export class EndlessTowerView {
  constructor(endlessManager, stageManager, options = {}) {
    this.manager = endlessManager;
    this.stageManager = stageManager;
    this.audio = options.audio || null;
    this.onGoldChanged = options.onGoldChanged || null;
    this.onClosed = options.onClosed || null;
    this._keyHandler = null;
    this._resizeHandler = null;
    this._pointerStart = null;
    this._suppressNextClick = false;
    this._activeItemMode = null; // null | 'hammer' | 'snipe'
    this._upgradeBannerTimer = null;
    this._isAnimating = false;
    this.vfxEngine = null;
    this._idleHintTimer = null;
  }

  _getHeroClassAndSkill() {
    const classId = (this.stageManager && this.stageManager.selectedClass) || 'warrior';
    const levels = (this.stageManager && this.stageManager.heroSkillLevels) || {};
    const skillLevel = Number(levels[classId] || 0);
    return { classId, skillLevel };
  }

  openEntry() {
    if (!this.manager) return;
    const status = this.manager.getStatus();
    if (status.isClearedToday) {
      if (typeof window.showGamePopup === 'function') {
        window.showGamePopup('今日無限試煉塔次數已用畢，請明日再戰！（或於設定 → 開發測試開啟無限次數）', '🗼 今日已完成');
      }
      return;
    }

    if (this.manager.hasCheckpoint()) {
      const cp = this.manager.checkpoint;
      const msg = `偵測到先前的爬塔進度紀錄：\n第 ${cp.currentWave} 波（已走 ${cp.stepsUsed} 步）\n\n要接續此紀錄繼續挑戰，還是清除紀錄重新開始？`;
      if (typeof window.showGameConfirm === 'function') {
        window.showGameConfirm(msg, '🗼 發現進度紀錄', () => {
          this.manager.resumeFromCheckpoint();
          this._showOverlay();
        }, { confirmText: '繼續記錄', cancelText: '重新開始' });
        const cancelBtn = document.getElementById('btn-game-alert-cancel');
        if (cancelBtn) {
          cancelBtn.onclick = () => {
            if (typeof window.closeGamePopup === 'function') window.closeGamePopup();
            const res = this.manager.restartFromBeginning();
            if (res.success) this._showOverlay();
          };
        }
        return;
      }
      this.manager.resumeFromCheckpoint();
      this._showOverlay();
      return;
    }

    const res = this.manager.startRun();
    if (!res.success) {
      if (typeof window.showGamePopup === 'function') {
        window.showGamePopup(`⚠️ ${res.reason}`, '🗼 無法進入無限塔');
      }
      return;
    }
    this._showOverlay();
  }

  _showOverlay() {
    const overlay = document.getElementById('endless-tower-overlay');
    if (!overlay) return;
    this._activeItemMode = null;
    overlay.style.display = 'flex';
    this._bindKeyboard();
    if (!this._resizeHandler) {
      this._resizeHandler = () => this.fitBoardLayout();
      window.addEventListener('resize', this._resizeHandler, { passive: true });
    }
    this.render();
  }

  close(forceExit = false) {
    if (forceExit && this.manager && this.manager.isRunActive && !this.manager.isGameOver) {
      const msg = '中途放棄退出將不會獲得本局任何獎勵，也不會消耗今日次數，並回到進入關卡前的狀態。\n確定要放棄退出嗎？';
      if (typeof window !== 'undefined' && typeof window.showGameConfirm === 'function') {
        window.showGameConfirm(msg, '🏳️ 放棄無限試煉塔', () => {
          const res = this.manager.abandonRun();
          if (res.goldToRollback > 0 && this.stageManager) {
            this.stageManager.gold = Math.max(0, (this.stageManager.gold || 0) - res.goldToRollback);
            this.stageManager.saveData && this.stageManager.saveData();
            if (typeof this.onGoldChanged === 'function') this.onGoldChanged();
          }
          this._finalizeClose();
        }, { confirmText: '確定放棄', cancelText: '繼續爬塔' });
        return;
      }
      const res = this.manager.abandonRun();
      if (res.goldToRollback > 0 && this.stageManager) {
        this.stageManager.gold = Math.max(0, (this.stageManager.gold || 0) - res.goldToRollback);
        this.stageManager.saveData && this.stageManager.saveData();
        if (typeof this.onGoldChanged === 'function') this.onGoldChanged();
      }
    }
    this._finalizeClose();
  }

  _finalizeClose() {
    this._stopIdleHintTimer();
    this._activeItemMode = null;
    this._unbindKeyboard();
    if (this._visibilityHandler) {
      document.removeEventListener('visibilitychange', this._visibilityHandler);
      this._visibilityHandler = null;
    }
    if (this.manager) this.manager.pauseActiveTimer();
    if (this._resizeHandler) {
      window.removeEventListener('resize', this._resizeHandler);
      this._resizeHandler = null;
    }
    const overlay = document.getElementById('endless-tower-overlay');
    if (overlay) overlay.style.display = 'none';
    if (typeof this.onClosed === 'function') this.onClosed();
  }

  showRulesInfo() {
    const status = this.manager ? this.manager.getStatus() : null;
    const bestLine = status
      ? `• 歷史最高紀錄：第 ${status.bestWave || 0} 波（最多 ${status.bestSteps || 0} 步）\n• 當前狀態：${status.unlimitedTestMode ? '∞ 測試無限次數' : `今日剩 ${status.remainingAttempts} / ${status.dailyLimit} 次`}\n\n`
      : '';
    const msg =
      bestLine +
      '• 單怪遞增與雙怪終局：W1～W37 常態保持 1 隻怪（普通與分裂交替）爬升至 524,288；W38 起進入雙怪終局（524,288 ＋ 副怪由 128 起跳）。\n' +
      '• 鐵匠鋪升階與 1:1 轉金幣：每清完 1 波提升 1 階裝備掉落；跨越【大突破】時，盤面被淘汰的低階裝備將 1:1 轉換為同數值金幣方塊。\n' +
      '• 金幣與補給：每 12 步生成 1 顆固定 4 號金幣；每清完分裂波補充 +1 個戰鬥道具；並帶入大廳所選職業技能。\n' +
      '• 300 步檢查點：每滿 300 步觸發兩階段記錄與退出選項（戰敗將清除紀錄）。';
    if (typeof window.showGamePopup === 'function') {
      window.showGamePopup(msg, '🗼 無限試煉塔說明');
    }
  }

  _bindKeyboard() {
    if (!this._visibilityHandler) {
      this._visibilityHandler = () => {
        if (!this.manager) return;
        if (document.hidden) {
          this.manager.pauseActiveTimer();
        } else {
          const overlay = document.getElementById('endless-tower-overlay');
          if (overlay && overlay.style.display !== 'none') {
            this.manager.startActiveTimer();
          }
        }
      };
      document.addEventListener('visibilitychange', this._visibilityHandler);
    }
    if (this._keyHandler) return;
    this._keyHandler = (e) => {
      const overlay = document.getElementById('endless-tower-overlay');
      if (!overlay || overlay.style.display === 'none') return;
      const alertModal = document.getElementById('modal-game-alert');
      if (alertModal && alertModal.style.display !== 'none') return;
      if (this.manager && this.manager.pendingCheckpointPrompt) return;
      const keyMap = {
        ArrowUp: Direction.UP, w: Direction.UP, W: Direction.UP,
        ArrowDown: Direction.DOWN, s: Direction.DOWN, S: Direction.DOWN,
        ArrowLeft: Direction.LEFT, a: Direction.LEFT, A: Direction.LEFT,
        ArrowRight: Direction.RIGHT, d: Direction.RIGHT, D: Direction.RIGHT
      };
      const codeMap = {
        ArrowUp: Direction.UP, KeyW: Direction.UP,
        ArrowDown: Direction.DOWN, KeyS: Direction.DOWN,
        ArrowLeft: Direction.LEFT, KeyA: Direction.LEFT,
        ArrowRight: Direction.RIGHT, KeyD: Direction.RIGHT
      };
      const dir = keyMap[e.key] || codeMap[e.code];
      if (dir) {
        e.preventDefault();
        e.stopPropagation();
        this.handleMove(dir);
      }
    };
    window.addEventListener('keydown', this._keyHandler);
  }

  _unbindKeyboard() {
    if (this._keyHandler) {
      window.removeEventListener('keydown', this._keyHandler);
      this._keyHandler = null;
    }
  }

  handleMove(dir) {
    if (this._isAnimating) return;
    if (!this.manager || !this.manager.isRunActive || this.manager.isGameOver) return;
    if (this.manager.pendingCheckpointPrompt) return;
    this._activeItemMode = null;
    const { classId, skillLevel } = this._getHeroClassAndSkill();
    this.manager.setHeroProfile(classId, skillLevel);
    const res = this.manager.performMove(dir, { classId, skillLevel });
    if (!res || !res.moved) return;

    if (this.audio) {
      if (res.goldEarned > 0 && typeof this.audio.playMerge === 'function') {
        this.audio.playMerge();
      } else if (typeof this.audio.playMove === 'function') {
        this.audio.playMove();
      }
    }
    if (res.goldEarned > 0 && this.stageManager) {
      this.stageManager.gold = (this.stageManager.gold || 0) + res.goldEarned;
      this.stageManager.saveData && this.stageManager.saveData();
      if (typeof this.onGoldChanged === 'function') this.onGoldChanged();
    }

    const finalize = () => {
      this._isAnimating = false;
      this.render();
      if (res.vfxEvents && res.vfxEvents.length > 0) {
        this._playTileVfx(res.vfxEvents);
      }
      if (res.skillVfx) {
        this._playSkillVfx(res.skillVfx);
      }
      if (res.upgradeEvent) {
        this._showUpgradeBanner(res.upgradeEvent);
      }
    };

    this._stopIdleHintTimer();
    this._animateSlide(res.moves, finalize);
  }

  _playTileVfx(vfxEvents) {
    const grid = document.getElementById('et-board-grid');
    if (!grid || !vfxEvents || vfxEvents.length === 0) return;
    vfxEvents.forEach((evt) => {
      const cell = grid.querySelector(`.et-cell[data-r="${evt.r}"][data-c="${evt.c}"]`);
      if (!cell) return;
      let vfxEl = null;
      if (evt.type === 'hero_slash_monster') {
        vfxEl = document.createElement('div');
        vfxEl.className = 'vfx-slash-blade';
      } else if (evt.type === 'hero_eat_gear') {
        vfxEl = document.createElement('div');
        let tier = 1;
        if (evt.value >= 1024) tier = 5;
        else if (evt.value >= 256) tier = 4;
        else if (evt.value >= 64) tier = 3;
        else if (evt.value >= 16) tier = 2;
        vfxEl.className = `vfx-hero-upgrade tier-${tier}`;
      } else if (evt.type === 'monster_fusion') {
        vfxEl = document.createElement('div');
        vfxEl.className = 'vfx-monster-upgrade';
      } else if (evt.type === 'gold_merge' || evt.type === 'gold_cashout') {
        vfxEl = document.createElement('div');
        vfxEl.className = 'vfx-mario-coin';
        const coinIcon = document.createElement('div');
        coinIcon.className = 'vfx-mario-coin-icon';
        coinIcon.textContent = '🪙';
        const coinText = document.createElement('div');
        coinText.className = 'vfx-mario-coin-text';
        coinText.textContent = `+${evt.value}`;
        vfxEl.appendChild(coinIcon);
        vfxEl.appendChild(coinText);
      }
      if (vfxEl) {
        cell.appendChild(vfxEl);
        setTimeout(() => {
          if (vfxEl && vfxEl.parentNode) vfxEl.parentNode.removeChild(vfxEl);
        }, 700);
      }
    });
  }

  _playSkillVfx(skillVfx) {
    if (!skillVfx || !this.vfxEngine) return;
    this.vfxEngine.resize();
    if (skillVfx.classId === 'archer' && skillVfx.targetMonster) {
      this.vfxEngine.playArmorPiercingArrow(
        skillVfx.heroR,
        skillVfx.heroC,
        skillVfx.targetMonster.r,
        skillVfx.targetMonster.c
      );
    } else if (skillVfx.classId === 'merchant') {
      this.vfxEngine.playGoldenEmergency(skillVfx.targetCoords || []);
    } else {
      this.vfxEngine.playCrossBreaker(skillVfx.heroR, skillVfx.heroC, skillVfx.targetCoords || []);
    }
  }

  _clearSmartHint() {
    const pill = document.getElementById('et-smart-hint-pill');
    if (pill) pill.style.display = 'none';
    const hand = document.getElementById('et-smart-hint-hand');
    if (hand) {
      hand.className = 'smart-hint-hand';
      hand.style.left = '';
      hand.style.top = '';
    }
    document.querySelectorAll('#endless-tower-overlay .smart-hint-glow, #et-board-grid .et-cell.is-hint-highlight').forEach((el) => {
      el.classList.remove('smart-hint-glow', 'is-hint-highlight');
      el.style.outline = '';
      el.style.boxShadow = '';
    });
  }

  _stopIdleHintTimer() {
    if (this._idleHintTimer) {
      clearTimeout(this._idleHintTimer);
      this._idleHintTimer = null;
    }
    this._clearSmartHint();
  }

  _resetIdleHintTimer() {
    this._stopIdleHintTimer();
    if (!this.manager || !this.manager.isRunActive || this.manager.isGameOver || this.manager.pendingCheckpointPrompt) return;
    this._idleHintTimer = setTimeout(() => {
      const overlay = document.getElementById('endless-tower-overlay');
      const alertModal = document.getElementById('modal-game-alert');
      if (!overlay || overlay.style.display === 'none') return;
      if (alertModal && alertModal.style.display !== 'none') return;
      if (!this.manager || !this.manager.isRunActive || this.manager.isGameOver || this.manager.pendingCheckpointPrompt) return;
      const { classId, skillLevel } = this._getHeroClassAndSkill();
      const skSt = this.manager.getSkillState(classId, skillLevel);
      const adapter = {
        board: this.manager.board,
        moveEngine: this.manager.moveEngine,
        isInBattle: true,
        isVictory: false,
        isGameOver: false,
        selectedCharacter: classId,
        isSkillReady: skSt.ready,
        items: this.manager.items,
        currentStageConfig: { forceSpawnNextWaveOnClear: true }
      };
      const hint = SmartHintEngine.computeHint(adapter);
      this._renderSmartHint(hint);
    }, 8000);
  }

  _positionSmartHintHandOverElement(targetEl, extraClasses, badgeText, yRatio = 0.5) {
    const hand = document.getElementById('et-smart-hint-hand');
    const badge = document.getElementById('et-smart-hint-badge');
    const grid = document.getElementById('et-board-grid');
    const wrapper = grid ? grid.parentElement : null;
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

  _renderSmartHint(hint) {
    if (!hint) return;
    this._clearSmartHint();

    const pill = document.getElementById('et-smart-hint-pill');
    const grid = document.getElementById('et-board-grid');
    const getCell = (target) => {
      if (!target || target.r === undefined || target.c === undefined) return null;
      return document.querySelector(`#et-board-grid .et-cell[data-r="${target.r}"][data-c="${target.c}"]`);
    };

    // 1. CHECKMATE -> Floating red warning badge
    if (hint.type === 'CHECKMATE') {
      if (pill) {
        pill.style.borderColor = '#ef4444';
        pill.style.boxShadow = '0 0 14px rgba(239,68,68,0.85)';
        pill.style.color = '#fecaca';
        pill.textContent = `${hint.label}${hint.reason ? `（${hint.reason}）` : ''}`;
        pill.style.display = 'block';
      }
      return;
    }

    // 2. SLIDE -> Concise label + animated finger swipe + target cell blue outline
    if (hint.type === 'SLIDE' && hint.direction) {
      const dirLabels = { UP: '⬆ 上滑', DOWN: '⬇ 下滑', LEFT: '⬅ 左滑', RIGHT: '➡ 右滑' };
      if (grid) {
        this._positionSmartHintHandOverElement(grid, `dir-${hint.direction}`, dirLabels[hint.direction] || '⬆ 上滑', 0.5);
      }
      const targetCell = getCell(hint.target);
      if (targetCell) {
        targetCell.classList.add('smart-hint-glow');
        targetCell.style.outline = '2.5px solid #38bdf8';
      }
      return;
    }

    // 3. GOLD_CASHOUT -> Finger & concise badge at lower edge + gold outline
    if (hint.type === 'GOLD_CASHOUT' && hint.target) {
      const targetCell = getCell(hint.target);
      if (targetCell) {
        targetCell.classList.add('smart-hint-glow');
        targetCell.style.outline = '2.5px solid #fbbf24';
        this._positionSmartHintHandOverElement(targetCell, 'dir-TAP hint-gold', '🪙 領取', 0.92);
      }
      return;
    }

    // 4. SKILL -> Pulsing halo + finger anchored below skill button + optional monster target outline
    if (hint.type === 'SKILL') {
      const skillBtn = document.getElementById('btn-et-skill');
      if (skillBtn) {
        skillBtn.classList.add('smart-hint-glow');
        skillBtn.style.outline = '2.5px solid #fbbf24';
        this._positionSmartHintHandOverElement(skillBtn, 'dir-TAP hint-action', '⚡ 技能', 1.28);
      }
      const targetCell = getCell(hint.target);
      if (targetCell) {
        targetCell.classList.add('smart-hint-glow');
        targetCell.style.outline = '2.5px solid #ef4444';
      }
      return;
    }

    // 5. ITEM -> Pulsing halo + lower-edge finger tap on item button + optional target cell
    if (hint.itemType) {
      const itemLabels = { undo: '⏳ 沙漏', hammer: '🔨 戰槌', snipe: '🏹 重弩' };
      const itemBtn = document.getElementById(`btn-et-${hint.itemType}`);
      if (itemBtn) {
        itemBtn.classList.add('smart-hint-glow');
        itemBtn.style.outline = '2.5px solid #fbbf24';
        this._positionSmartHintHandOverElement(itemBtn, 'dir-TAP hint-action', itemLabels[hint.itemType] || '道具', 0.92);
      }
      const targetCell = getCell(hint.target);
      if (targetCell) {
        targetCell.classList.add('smart-hint-glow');
        targetCell.style.outline = '2.5px solid #fbbf24';
      }
    }
  }

  _animateSlide(moves, onComplete) {
    const grid = document.getElementById('et-board-grid');
    if (!grid || !moves || moves.length === 0) {
      if (onComplete) onComplete();
      return;
    }
    let hasDisplacement = false;
    for (const m of moves) {
      if (m.from.r === m.to.r && m.from.c === m.to.c) continue;
      const fromCell = grid.querySelector(`.et-cell[data-r="${m.from.r}"][data-c="${m.from.c}"]`);
      const toCell = grid.querySelector(`.et-cell[data-r="${m.to.r}"][data-c="${m.to.c}"]`);
      if (!fromCell || !toCell) continue;
      const tileEl = fromCell.querySelector('.tile');
      if (!tileEl) continue;
      const fr = fromCell.getBoundingClientRect();
      const tr = toCell.getBoundingClientRect();
      const dx = tr.left - fr.left;
      const dy = tr.top - fr.top;
      if (dx !== 0 || dy !== 0) {
        hasDisplacement = true;
        tileEl.classList.add('tile-sliding');
        tileEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      }
    }
    if (!hasDisplacement) {
      if (onComplete) onComplete();
      return;
    }
    this._isAnimating = true;
    setTimeout(() => {
      if (onComplete) onComplete();
    }, 120);
  }

  _showUpgradeBanner(ev) {
    const el = document.getElementById('et-upgrade-banner');
    if (!el || !ev) return;
    const convertedCount = ev.convertedTiles ? ev.convertedTiles.length : 0;
    const extra = convertedCount > 0
      ? `（場上 ${convertedCount} 格 ${ev.eliminatedVal} 裝備已 1:1 轉為金幣！）`
      : `（淘汰 ${ev.eliminatedVal}，新掉落 [${ev.toRange.join('/')}]）`;
    el.textContent = `⚔️ 裝備等級提升【${ev.tierName}】${extra}`;
    el.style.display = 'block';
    if (this._upgradeBannerTimer) clearTimeout(this._upgradeBannerTimer);
    this._upgradeBannerTimer = setTimeout(() => {
      const cur = document.getElementById('et-upgrade-banner');
      if (cur) cur.style.display = 'none';
    }, 3600);

    if (convertedCount > 0) {
      ev.convertedTiles.forEach((ct, idx) => {
        const delay = idx * 65;
        setTimeout(() => {
          this._playTileVfx([{ type: 'gold_cashout', r: ct.r, c: ct.c, value: ct.value }]);
          const tileEl = document.querySelector(`#et-board-grid .et-cell[data-r="${ct.r}"][data-c="${ct.c}"] .tile`);
          if (tileEl) {
            tileEl.classList.remove('is-converted-pop');
            void tileEl.offsetWidth;
            tileEl.classList.add('is-converted-pop');
            setTimeout(() => {
              tileEl.classList.remove('is-converted-pop');
            }, 460);
          }
        }, delay);
      });
    }
  }

  fitBoardLayout() {
    const grid = document.getElementById('et-board-grid');
    if (!grid) return;
    const body = document.getElementById('endless-tower-body');
    if (!body) return;
    const fitted = fitBoardToContainer(grid, body, {
      aspectRatio: 5 / 6,
      padW: 16,
      padH: 215,
      minAvailW: 240,
      minAvailH: 260,
      maxBoardW: 480,
      useFloorAvail: true,
      gridCols: 5,
      gridGapTotal: 40,
    });
    if (!fitted) return;
    if (this.vfxEngine) this.vfxEngine.resize();
  }

  render() {
    const body = document.getElementById('endless-tower-body');
    if (!body || !this.manager) return;

    const status = this.manager.getStatus();
    const tierCfg = this.manager.getCurrentTechTier();
    const { classId, skillLevel } = this._getHeroClassAndSkill();
    this.manager.setHeroProfile(classId, skillLevel);
    const skillSt = this.manager.getSkillState(classId, skillLevel);
    const nextIsGold = typeof this.manager.isNextSpawnGold === 'function' && this.manager.isNextSpawnGold();
    const nextVal = nextIsGold ? 4 : this.manager.nextEquipmentValue;
    const nextImg = nextIsGold
      ? getGoldImagePath(4, 'standard')
      : getEquipmentImagePath(nextVal, 'style_e_clay', classId);
    const nextTheme = nextIsGold ? getGoldTheme(4) : getTileTheme(TileType.EQUIPMENT, nextVal);
    const nextCardStyle = nextIsGold && nextTheme
      ? `background: ${buildGoldTileBackground(nextTheme, getGoldVisualEffects('standard'))}; border-color: ${nextTheme.border || '#fbbf24'};`
      : (nextTheme && nextTheme.bg
        ? `background: ${nextTheme.bg}; border-color: ${nextTheme.border || '#2dd4bf'};`
        : '');
    const ratio = Math.min(1, Math.max(0, skillSt.charge / Math.max(1, skillSt.maxCharge)));
    const dashOffset = (113.1 * (1 - ratio)).toFixed(1);

    let cellsHtml = '';
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const t = this.manager.board.getTile(r, c);
        if (!t) {
          cellsHtml += `<div class="et-cell is-empty" data-r="${r}" data-c="${c}"></div>`;
          continue;
        }
        const selectable = (this._activeItemMode === 'hammer' && t.type !== TileType.HERO)
          || (this._activeItemMode === 'snipe' && t.type === TileType.MONSTER);
        const tileHtml = buildSharedTileHtml(t, {
          activeSkin: 'icon_focus',
          activeLayout: 'layout_modern_pure',
          activeIconStyle: 'style_e_clay',
          activeHeroClass: classId,
          skipHeroThemeStyle: true,
        });
        cellsHtml += `
          <div class="et-cell ${selectable ? 'is-targetable' : ''}" data-r="${r}" data-c="${c}">
            ${tileHtml}
          </div>
        `;
      }
    }

    const cpModalHtml = this.manager.pendingCheckpointPrompt
      ? this._buildCheckpointModalHtml()
      : '';
    const goSummary = this.manager.lastRunSummary || {
      wave: this.manager.currentWave,
      stepsUsed: this.manager.stepsUsed,
      goldEarned: this.manager.goldEarned || 0,
      boardGoldSwept: 0,
      prevBestWave: status.bestWave,
      bestWave: status.bestWave,
      isNewRecord: false,
      elapsedMs: this.manager.getElapsedMs ? this.manager.getElapsedMs() : 0
    };
    const elapsedLabel = this._formatElapsedDuration(goSummary.elapsedMs);
    const gameOverHtml = this.manager.isGameOver
      ? `
        <div class="et-modal-backdrop" id="et-gameover-modal">
          <div class="et-modal-card">
            <h3>💀 挑戰結束</h3>
            <div class="et-go-progress-box ${goSummary.isNewRecord ? 'is-new-record' : ''}">
              <div class="et-go-badge">${goSummary.isNewRecord ? '🏆 突破推進紀錄！' : '📍 本次推進紀錄'}</div>
              <div class="et-go-wave">第 ${goSummary.wave} 波</div>
              <div class="et-go-sub">${goSummary.isNewRecord
                ? `原紀錄：第 ${goSummary.prevBestWave} 波・累計 ${goSummary.stepsUsed.toLocaleString()} 步`
                : `最高紀錄：第 ${goSummary.bestWave} 波・累計 ${goSummary.stepsUsed.toLocaleString()} 步`}</div>
              <div class="et-go-time">⏱️ 累計挑戰時間：${elapsedLabel}</div>
            </div>
            <div class="et-go-reward-box">
              <div class="et-go-reward-title">💰 戰鬥獲得金幣（合成＋盤面剩餘）</div>
              <div class="et-go-reward-val">+${(goSummary.goldEarned || 0).toLocaleString()} 金幣</div>
              ${goSummary.boardGoldSwept > 0 ? `<div class="et-go-reward-detail">含盤面剩餘金幣 1:1 結算 ${goSummary.boardGoldSwept.toLocaleString()}</div>` : ''}
            </div>
            <div class="et-modal-actions">
              <button type="button" class="cr-btn cr-btn-blue btn-medium" id="btn-et-go-back">返回活動頁</button>
              <button type="button" class="cr-btn cr-btn-amber btn-medium" id="btn-et-go-retry">再次挑戰</button>
            </div>
          </div>
        </div>
      `
      : '';

    body.innerHTML = `
      <div class="et-play-wrap">
        <div class="et-hud-strip">
          <div class="et-hud-pill"><span class="lbl">當前波次</span><span class="val" id="et-hud-wave">第 ${this.manager.currentWave} 波</span></div>
          <div class="et-hud-pill"><span class="lbl">累計步數</span><span class="val" id="et-hud-steps">${this.manager.stepsUsed}</span></div>
          <div class="et-hud-pill"><span class="lbl">掉落裝備</span><span class="val" id="et-hud-tech">${tierCfg.baseRange.join(' / ')}</span></div>
        </div>

        <div class="combat-preview-shelf et-preview-shelf">
          <div class="combat-skill-wrapper ${skillSt.ready ? 'is-ready' : ''}" title="職業特殊技能（點擊施放）">
            <button type="button" class="skill-badge-btn ${skillSt.ready ? 'ready' : ''}" id="btn-et-skill" ${skillSt.ready ? '' : 'disabled'}>
              <svg class="skill-ring-svg" viewBox="0 0 44 44">
                <circle class="skill-ring-bg" cx="22" cy="22" r="18" />
                <circle class="skill-ring-progress" cx="22" cy="22" r="18" stroke-dasharray="113.1" stroke-dashoffset="${dashOffset}" />
              </svg>
              <span class="skill-badge-icon">${skillSt.avatar}</span>
              <span class="skill-ready-glow" style="${skillSt.ready ? 'opacity:1;' : ''}"></span>
            </button>
            <div class="skill-meta-info">
              <span class="skill-name-label">${skillSt.skillName}</span>
              <span class="skill-turn-label">${skillSt.ready ? '就緒！點擊施放' : `${skillSt.charge}/${skillSt.maxCharge}`}</span>
            </div>
          </div>

          <div class="combat-next-preview" title="下一手登場方塊預告">
            <span class="next-preview-label">${nextIsGold ? 'GOLD' : 'NEXT'}</span>
            <div class="next-preview-card ${nextIsGold ? 'preview-gold' : ''}" id="et-next-preview-card" style="${nextCardStyle}">
              <span class="next-card-badge"><img class="next-preview-img" src="${nextImg}" alt="${nextVal}" /></span>
              <span class="next-card-val" id="et-hud-next">${nextVal}</span>
            </div>
          </div>
        </div>

        <div id="et-upgrade-banner" class="et-upgrade-banner" style="display:none;"></div>
        <div id="et-smart-hint-pill" class="et-smart-hint-pill" style="display:none;"></div>

        <div class="et-board-stage" style="position:relative;">
          <div class="et-board-grid" id="et-board-grid">${cellsHtml}</div>
          <canvas id="et-vfx-canvas" class="combat-vfx-canvas"></canvas>
          <div class="smart-hint-hand" id="et-smart-hint-hand">
            <div class="sh-finger">👆</div>
            <div class="sh-badge" id="et-smart-hint-badge">⬆ 上滑</div>
          </div>
        </div>

        <div class="et-item-bar">
          <button type="button" class="btn-item-slot ${this.manager.items.undo <= 0 ? 'disabled' : ''}" id="btn-et-undo">
            <span class="item-icon">⏳</span>
            <span class="item-name">沙漏</span>
            <span class="item-count">${this.manager.items.undo || 0}</span>
          </button>
          <button type="button" class="btn-item-slot ${this._activeItemMode === 'hammer' ? 'active-target' : ''}" id="btn-et-hammer">
            <span class="item-icon">🔨</span>
            <span class="item-name">戰槌</span>
            <span class="item-count">${this.manager.items.hammer || 0}</span>
          </button>
          <button type="button" class="btn-item-slot ${this._activeItemMode === 'snipe' ? 'active-target' : ''}" id="btn-et-snipe">
            <span class="item-icon">🏹</span>
            <span class="item-name">重弩</span>
            <span class="item-count">${this.manager.items.snipe || 0}</span>
          </button>
        </div>

        <div class="et-footer-hint">
          ${this._activeItemMode
            ? `🎯 請點擊盤面目標使用【${this._activeItemMode === 'hammer' ? '破壞戰槌' : '精準重弩'}】（再按一次取消）`
            : '💡 滑動合成裝備砍怪；每 12 步生 4 號金幣；每 300 步觸發檢查點'}
        </div>
      </div>
      ${cpModalHtml}
      ${gameOverHtml}
    `;

    const gridEl = document.getElementById('et-board-grid');
    const canvasEl = document.getElementById('et-vfx-canvas');
    if (gridEl && canvasEl) {
      this.vfxEngine = new CombatVfxEngine(canvasEl, gridEl);
    }
    this.fitBoardLayout();
    this._bindBoardInteractions();
    this._resetIdleHintTimer();
  }

  _buildCheckpointModalHtml() {
    if (this.manager.checkpointStage === 1) {
      return `
        <div class="et-modal-backdrop" id="et-checkpoint-modal" data-stage="1">
          <div class="et-modal-card">
            <h3>🗿 發現星界記錄碑（第 ${this.manager.stepsUsed} 步）</h3>
            <p>穿過無盡迴廊的迷霧，英雄在石碑前停下腳步。<br/>要將目前的波次與盤面進度記錄下來嗎？（將覆蓋舊紀錄）</p>
            <div class="et-modal-actions">
              <button type="button" class="cr-btn cr-btn-blue btn-medium" id="btn-et-cp-skip-save">暫不記錄</button>
              <button type="button" class="cr-btn cr-btn-amber btn-medium" id="btn-et-cp-save">記錄進度</button>
            </div>
          </div>
        </div>
      `;
    }
    return `
      <div class="et-modal-backdrop" id="et-checkpoint-modal" data-stage="2">
        <div class="et-modal-card">
          <h3>🚪 檢查點程序完成</h3>
          <p>進度狀態已確認。要暫時退出無限試煉塔嗎？<br/>（於記錄點退出將視為完成一次無限塔挑戰）</p>
          <div class="et-modal-actions">
            <button type="button" class="cr-btn cr-btn-blue btn-medium" id="btn-et-cp-continue">繼續爬塔</button>
            <button type="button" class="cr-btn cr-btn-amber btn-medium" id="btn-et-cp-exit">退出無限塔</button>
          </div>
        </div>
      </div>
    `;
  }

  _formatElapsedDuration(ms) {
    const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  }

  _bindBoardInteractions() {
    const grid = document.getElementById('et-board-grid');
    if (grid) {
      grid.addEventListener('pointerdown', (e) => {
        this._pointerStart = { x: e.clientX, y: e.clientY };
      });
      grid.addEventListener('pointerup', (e) => {
        if (!this._pointerStart) return;
        const dx = e.clientX - this._pointerStart.x;
        const dy = e.clientY - this._pointerStart.y;
        this._pointerStart = null;
        if (Math.hypot(dx, dy) >= 24) {
          this._suppressNextClick = true;
          setTimeout(() => { this._suppressNextClick = false; }, 60);
          const dir = Math.abs(dx) > Math.abs(dy)
            ? (dx > 0 ? Direction.RIGHT : Direction.LEFT)
            : (dy > 0 ? Direction.DOWN : Direction.UP);
          this.handleMove(dir);
        }
      });
      grid.querySelectorAll('.et-cell').forEach((cell) => {
        cell.addEventListener('click', () => {
          if (this._suppressNextClick) return;
          const r = Number(cell.dataset.r);
          const c = Number(cell.dataset.c);
          if (this._activeItemMode === 'hammer') {
            const res = this.manager.useHammer(r, c);
            if (res.success) {
              this._activeItemMode = null;
              this.render();
              if (this.vfxEngine) this.vfxEngine.playHammerShatter(r, c);
              if (res.upgradeEvent) this._showUpgradeBanner(res.upgradeEvent);
            } else if (typeof window.showGamePopup === 'function') {
              window.showGamePopup('破壞戰槌只能粉碎非英雄方塊！', '🔨 無法使用');
            }
            return;
          }
          if (this._activeItemMode === 'snipe') {
            const res = this.manager.useSnipe(r, c);
            if (res.success) {
              this._activeItemMode = null;
              this.render();
              if (res.upgradeEvent) this._showUpgradeBanner(res.upgradeEvent);
            } else if (typeof window.showGamePopup === 'function') {
              window.showGamePopup('精準重弩只能無損狙殺「戰力嚴格小於英雄」的魔物！', '🏹 無法狙殺');
            }
            return;
          }
          const cashRes = this.manager.cashOutGoldAt(r, c);
          if (cashRes.success) {
            if (this.stageManager) {
              this.stageManager.gold = (this.stageManager.gold || 0) + cashRes.goldEarned;
              this.stageManager.saveData && this.stageManager.saveData();
              if (typeof this.onGoldChanged === 'function') this.onGoldChanged();
            }
            this.render();
            this._playTileVfx([{ type: 'gold_cashout', r, c, value: cashRes.goldEarned }]);
          }
        });
      });
    }

    const skillBtn = document.getElementById('btn-et-skill');
    if (skillBtn) {
      skillBtn.addEventListener('click', () => {
        const { classId, skillLevel } = this._getHeroClassAndSkill();
        const res = this.manager.castSkill(classId, skillLevel);
        if (res.success) {
          this.render();
          if (res.skillVfx) this._playSkillVfx(res.skillVfx);
          if (res.upgradeEvent) this._showUpgradeBanner(res.upgradeEvent);
        }
      });
    }

    const undoBtn = document.getElementById('btn-et-undo');
    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        if ((this.manager.items.undo || 0) <= 0) {
          if (typeof window.showGamePopup === 'function') {
            window.showGamePopup('時光沙漏數量不足！可透過擊敗分裂怪或大廳商店獲得。', '⏳ 道具不足');
          }
          return;
        }
        const res = this.manager.useUndo();
        if (res.success) {
          this.render();
        } else if (typeof window.showGamePopup === 'function') {
          window.showGamePopup('目前尚無可回溯的上一步紀錄！', '⏳ 無法使用');
        }
      });
    }
    const hammerBtn = document.getElementById('btn-et-hammer');
    if (hammerBtn) {
      hammerBtn.addEventListener('click', () => {
        if ((this.manager.items.hammer || 0) <= 0) {
          if (typeof window.showGamePopup === 'function') {
            window.showGamePopup('破壞戰槌數量不足！可透過擊敗分裂怪或大廳商店獲得。', '🔨 道具不足');
          }
          return;
        }
        this._activeItemMode = this._activeItemMode === 'hammer' ? null : 'hammer';
        this.render();
      });
    }
    const snipeBtn = document.getElementById('btn-et-snipe');
    if (snipeBtn) {
      snipeBtn.addEventListener('click', () => {
        if ((this.manager.items.snipe || 0) <= 0) {
          if (typeof window.showGamePopup === 'function') {
            window.showGamePopup('精準重弩數量不足！可透過擊敗分裂怪或大廳商店獲得。', '🏹 道具不足');
          }
          return;
        }
        this._activeItemMode = this._activeItemMode === 'snipe' ? null : 'snipe';
        this.render();
      });
    }

    // Checkpoint Stage 1 & 2 buttons
    const btnSave = document.getElementById('btn-et-cp-save');
    const btnSkipSave = document.getElementById('btn-et-cp-skip-save');
    const btnContinue = document.getElementById('btn-et-cp-continue');
    const btnExit = document.getElementById('btn-et-cp-exit');
    if (btnSave) btnSave.addEventListener('click', () => { this.manager.resolveCheckpointSave(true); this.render(); });
    if (btnSkipSave) btnSkipSave.addEventListener('click', () => { this.manager.resolveCheckpointSave(false); this.render(); });
    if (btnContinue) btnContinue.addEventListener('click', () => { this.manager.resolveCheckpointExit(false); this.render(); });
    if (btnExit) btnExit.addEventListener('click', () => { this.manager.resolveCheckpointExit(true); this.close(false); });

    const btnBack = document.getElementById('btn-et-go-back');
    const btnRetry = document.getElementById('btn-et-go-retry');
    if (btnBack) btnBack.addEventListener('click', () => this.close(false));
    if (btnRetry) btnRetry.addEventListener('click', () => {
      const res = this.manager.startRun();
      if (res.success) this.render();
    });
  }
}
