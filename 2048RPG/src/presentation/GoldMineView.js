// GoldMineView.js: Official 5x5 Gold Mine Activity Overlay & Interactive Board (C-STORY-192 / C-STORY-195)
import { getMode6SpawnTier, GOLD_MINE_STAGE_TIERS } from '../core/GoldMineManager.js';
import { getGameNow, getGoldTheme, getGoldImagePath, getGoldVisualTransform, getGoldVisualEffects, buildGoldIconFilter, buildGoldTileBackground } from '../core/Constants.js';
import { fitBoardToContainer } from './SharedCombatUI.js';

export class GoldMineView {
  constructor(goldMineManager, stageManager, options = {}) {
    this.manager = goldMineManager;
    this.stageManager = stageManager;
    this.endlessTower = options.endlessTower || null;
    this.onOpenEndlessTower = options.onOpenEndlessTower || null;
    this.onShowEndlessInfo = options.onShowEndlessInfo || null;
    this.onGoldChanged = options.onGoldChanged || null;
    this.audio = options.audio || null;
    this._keyHandler = null;
    this._resizeHandler = null;
    this._briefTimer = null;
    this._pointerStart = null;
    this._suppressNextClick = false;
    this._isAnimating = false;
  }

  syncLobbyButton() {
    const btn = document.getElementById('btn-open-gold-mine');
    if (!btn || !this.manager) return;
    const status = this.manager.getStatus();
    const dot = btn.querySelector('.hud-badge-dot');
    const clearTag = btn.querySelector('.hud-clear-tag');
    const lockCorner = btn.querySelector('.hud-lock-corner');

    if (!status.unlocked) {
      btn.classList.add('is-locked');
      btn.classList.remove('cleared-today');
      if (dot) dot.style.display = 'none';
      if (clearTag) clearTag.style.display = 'none';
      if (lockCorner) lockCorner.style.display = 'flex';
      btn.title = '金礦坑（第 20 關解鎖 · 點擊查看說明）';
    } else if (status.isClearedToday) {
      btn.classList.remove('is-locked');
      btn.classList.add('cleared-today');
      if (dot) dot.style.display = 'none';
      if (lockCorner) lockCorner.style.display = 'none';
      if (clearTag) {
        clearTag.style.display = 'inline-block';
        clearTag.textContent = 'CLEAR';
      }
      btn.title = '金礦坑（今日已完成）';
    } else {
      btn.classList.remove('is-locked', 'cleared-today');
      if (dot) dot.style.display = 'block';
      if (lockCorner) lockCorner.style.display = 'none';
      if (clearTag) clearTag.style.display = 'none';
      btn.title = status.unlimitedTestMode
        ? '金礦坑（測試無限次數開啟中）'
        : `金礦坑（今日剩餘 ${status.remainingAttempts}/${status.dailyLimit} 次）`;
    }
  }

  open() {
    const overlay = document.getElementById('gold-mine-overlay');
    if (!overlay) return;
    overlay.style.display = 'flex';
    this._bindKeyboard();
    if (!this._resizeHandler) {
      this._resizeHandler = () => this.fitBoardLayout();
      window.addEventListener('resize', this._resizeHandler, { passive: true });
    }
    this.render();
  }

  _stopBriefTimer() {
    if (this._briefTimer) {
      clearInterval(this._briefTimer);
      this._briefTimer = null;
    }
  }

  _formatCountdownToMidnight() {
    const now = getGameNow();
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    const diffSec = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
    const hh = String(Math.floor(diffSec / 3600)).padStart(2, '0');
    const mm = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
    const ss = String(diffSec % 60).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  close() {
    if (this.manager && this.manager.isRunActive && !this.manager.isGameOver) {
      const msg = '中途放棄退出將不會獲得本局任何金幣收益，也不會消耗今日次數，並回到進入關卡前的狀態。\n確定要放棄退出嗎？';
      if (typeof window !== 'undefined' && typeof window.showGameConfirm === 'function') {
        window.showGameConfirm(msg, '🏳️ 放棄本局採礦', () => {
          this.manager.abandonRun();
          this._finalizeClose();
        }, { confirmText: '確定放棄', cancelText: '繼續採礦' });
        return;
      }
      this.manager.abandonRun();
    }
    this._finalizeClose();
  }

  _finalizeClose() {
    this._stopBriefTimer();
    this._unbindKeyboard();
    if (this._resizeHandler) {
      window.removeEventListener('resize', this._resizeHandler);
      this._resizeHandler = null;
    }
    const overlay = document.getElementById('gold-mine-overlay');
    if (overlay) overlay.style.display = 'none';
    this.syncLobbyButton();
  }

  showRulesInfo() {
    const status = this.manager ? this.manager.getStatus() : null;
    let tierLine = '';
    if (status) {
      const tier = status.tier;
      const nextHint = !status.unlocked
        ? `需解鎖主線第 ${status.requiredUnlockStage || 20} 關（目前：第 ${status.unlockedStageId || 1} 關）`
        : (status.nextTier
          ? `下一階：${status.nextTier.label}（${status.nextTier.tileCount} 格 · 起始總和 ${status.nextTier.startSum.toLocaleString()}）`
          : '已達最高礦脈階梯');
      tierLine =
        `• 當前礦脈階梯：${status.unlocked ? `${tier.label}（開局 ${tier.tileCount} 格 · 起始總和 ${tier.startSum.toLocaleString()}）` : '未解鎖'}\n` +
        `• 階梯成長：${nextHint}\n` +
        `• 歷史最高單局：🪙 ${(status.bestPayout || 0).toLocaleString()}\n\n`;
    }
    const msg =
      tierLine +
      '• 解鎖與次數：解鎖主線第 20 關開放，每日可免費採礦 1 次（不消耗體力；可在開發測試設定開啟無限次）。\n' +
      '• 1:1 所見即所得：每次合成獲得該數值等額金幣；點擊盤面任一金幣可立即收銀騰空（不扣步數）；結束時盤面剩餘金幣 1:1 全數領取。\n' +
      '• 動態升階補塊（玩法 6）：盤面最大數字越高，新補入的方塊數字階梯越高（最高 [32/64/128/256]）。\n' +
      '• 總收益公式：盤面剩餘金幣 + 合成獲得 + 手動點收。';
    if (typeof window !== 'undefined' && typeof window.showGamePopup === 'function') {
      window.showGamePopup(msg, '⛏️ 黃金礦坑活動說明');
    } else {
      alert('⛏️ 黃金礦坑活動說明\n\n' + msg);
    }
  }

  startNewRun() {
    if (!this.manager) return;
    const res = this.manager.startRun();
    if (!res.success) {
      if (typeof window !== 'undefined' && typeof window.showGamePopup === 'function') {
        window.showGamePopup(`⚠️ ${res.reason}`, '⛏️ 無法開始採礦');
      }
      this.render();
      return;
    }
    this._stopBriefTimer();
    if (this.audio && typeof this.audio.playClick === 'function') this.audio.playClick();
    this.syncLobbyButton();
    this.render();
  }

  handleMove(dir) {
    if (this._isAnimating) return;
    if (!this.manager || !this.manager.isRunActive || this.manager.isGameOver) return;
    const res = this.manager.performMove(dir);
    if (!res || !res.moved) return;

    if (this.audio) {
      if (res.stepMergeGold > 0 && typeof this.audio.playMerge === 'function') {
        this.audio.playMerge();
      } else if (typeof this.audio.playMove === 'function') {
        this.audio.playMove();
      }
    }
    const finalize = () => {
      this._isAnimating = false;
      if (res.ended) {
        if (this.audio && typeof this.audio.playVictory === 'function') this.audio.playVictory();
        if (typeof this.onGoldChanged === 'function') this.onGoldChanged();
        this.syncLobbyButton();
      }
      this.render();
    };
    this._animateSlide(res.moves, finalize);
  }

  _animateSlide(moves, onComplete) {
    const grid = document.getElementById('gold-mine-grid');
    if (!grid || !moves || moves.length === 0) {
      if (onComplete) onComplete();
      return;
    }
    let hasDisplacement = false;
    for (const m of moves) {
      if (m.from.r === m.to.r && m.from.c === m.to.c) continue;
      const fromCell = grid.querySelector(`.gm-cell-tile[data-r="${m.from.r}"][data-c="${m.from.c}"]`);
      const toCell = grid.querySelector(`.gm-cell[data-r="${m.to.r}"][data-c="${m.to.c}"]`);
      if (!fromCell || !toCell) continue;
      const fr = fromCell.getBoundingClientRect();
      const tr = toCell.getBoundingClientRect();
      const dx = tr.left - fr.left;
      const dy = tr.top - fr.top;
      if (dx !== 0 || dy !== 0) {
        hasDisplacement = true;
        fromCell.style.transition = 'transform 0.12s cubic-bezier(0.2, 0.8, 0.2, 1)';
        fromCell.style.zIndex = '20';
        fromCell.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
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

  handleCashoutTile(r, c) {
    if (!this.manager || !this.manager.isRunActive || this.manager.isGameOver) return;
    const res = this.manager.clickCashoutCell(r, c);
    if (!res || !res.cashed) return;
    if (this.audio && typeof this.audio.playCoin === 'function') {
      this.audio.playCoin();
    }
    this.render();
  }

  handleEarlySettle() {
    if (!this.manager || !this.manager.isRunActive || this.manager.isGameOver) return;
    this.manager.finishRun('🏁 手動提前結算本局採礦收益');
    if (this.audio && typeof this.audio.playVictory === 'function') this.audio.playVictory();
    if (typeof this.onGoldChanged === 'function') this.onGoldChanged();
    this.syncLobbyButton();
    this.render();
  }

  returnToMineBriefing() {
    if (!this.manager) return;
    this.manager.isRunActive = false;
    this.manager.isGameOver = false;
    this.render();
  }

  _bindKeyboard() {
    this._unbindKeyboard();
    this._keyHandler = (e) => {
      const overlay = document.getElementById('gold-mine-overlay');
      if (!overlay || overlay.style.display !== 'flex') return;
      const alertModal = document.getElementById('modal-game-alert');
      if (alertModal && alertModal.style.display !== 'none') return;
      if (!this.manager || !this.manager.isRunActive || this.manager.isGameOver) return;
      const map = {
        ArrowLeft: 'left', a: 'left', A: 'left',
        ArrowRight: 'right', d: 'right', D: 'right',
        ArrowUp: 'up', w: 'up', W: 'up',
        ArrowDown: 'down', s: 'down', S: 'down'
      };
      const dir = map[e.key];
      if (dir) {
        e.preventDefault();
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

  _getTileColorClass(val) {
    if (val >= 2048) return 'gm-val-2048';
    if (val >= 512) return 'gm-val-512';
    if (val >= 128) return 'gm-val-128';
    if (val >= 32) return 'gm-val-32';
    if (val >= 8) return 'gm-val-8';
    return 'gm-val-2';
  }

  render() {
    const body = document.getElementById('gold-mine-body');
    if (!body || !this.manager) return;

    const status = this.manager.getStatus();

    if (!this.manager.isRunActive && !this.manager.isGameOver) {
      this._renderBriefing(body, status);
      return;
    }

    this._renderBoardScreen(body, status);
  }

  _renderBriefing(body, status) {
    this._stopBriefTimer();
    const tierIdx = Math.max(0, GOLD_MINE_STAGE_TIERS.findIndex(t => t.id === (status.tier && status.tier.id)));
    const lvBadge = status.unlocked ? `LV.${tierIdx + 1}` : '🔒';
    const canStart = status.unlocked && (status.unlimitedTestMode || status.remainingAttempts > 0);
    const remLabel = status.unlimitedTestMode
      ? '∞（測試無限）'
      : `${status.remainingAttempts} / ${status.dailyLimit}`;
    const ctaText = !status.unlocked
      ? `🔒 第 ${status.requiredUnlockStage || 20} 關解鎖`
      : (status.unlimitedTestMode
        ? '立刻開始'
        : (status.remainingAttempts > 0
          ? '立刻開始'
          : '✅ 今日已完成 (CLEAR)'));

    const etStatus = this.endlessTower ? this.endlessTower.getStatus() : null;
    const etCanStart = etStatus ? (etStatus.unlimitedTestMode || etStatus.remainingAttempts > 0) : false;
    const etLvBadge = etStatus && etStatus.bestWave > 0 ? '∞ 無盡' : 'NEW';
    const etBestLabel = etStatus && etStatus.bestWave > 0
      ? `第 ${etStatus.bestWave} 波（最佳 ${(etStatus.bestSteps || 0).toLocaleString()} 步）`
      : '尚無挑戰紀錄';
    const etRemLabel = etStatus
      ? (etStatus.unlimitedTestMode ? '∞（測試無限）' : `${etStatus.remainingAttempts} / ${etStatus.dailyLimit}`)
      : '1 / 1';
    const etCtaText = etStatus && etStatus.isClearedToday
      ? '✅ 今日已完成 (CLEAR)'
      : (etStatus && etStatus.hasCheckpoint
        ? `繼續第 ${etStatus.checkpoint.currentWave} 波`
        : '立刻開始');

    body.innerHTML = `
      <div class="gm-event-list">
        <div class="gm-event-banner ${canStart ? 'is-clickable' : 'is-disabled'}" id="gm-banner-gold-mine">
          <img class="gm-banner-bg" src="assets/images/banners/banner_gold_mine.jpg" alt="黃金礦坑" />
          <div class="gm-banner-scrim"></div>
          <div class="gm-banner-top">
            <div class="gm-lv-ribbon ${status.unlocked ? '' : 'is-locked'}">${lvBadge}</div>
            <button type="button" class="gm-info-circle" id="btn-gm-banner-info" title="活動說明">i</button>
          </div>
          <div class="gm-banner-center">
            <div class="gm-art-title">黃金礦坑</div>
            <div class="gm-art-sub">地心金脈百步開採</div>
          </div>
          <div class="gm-banner-footer">
            <div class="gm-banner-meta">
              <div class="gm-meta-line">開放時間：<span id="gm-banner-countdown">${this._formatCountdownToMidnight()}</span></div>
              <div class="gm-meta-line">剩餘次數：<span id="gm-lbl-remaining">${remLabel}</span></div>
            </div>
            <button type="button" id="btn-gold-mine-start" class="gm-banner-cta ${canStart ? '' : 'is-disabled'}" ${canStart ? '' : 'disabled'}>
              ${ctaText}
            </button>
          </div>
        </div>

        <div class="gm-event-banner et-event-banner ${etCanStart ? 'is-clickable' : 'is-disabled'}" id="et-banner-endless-tower">
          <img class="gm-banner-bg" src="assets/images/banners/banner_endless_tower.jpg" alt="無限試煉塔" />
          <div class="gm-banner-scrim et-banner-scrim"></div>
          <div class="gm-banner-top">
            <div class="gm-lv-ribbon et-lv-ribbon">${etLvBadge}</div>
            <button type="button" class="gm-info-circle" id="btn-et-banner-info" title="無限塔說明">i</button>
          </div>
          <div class="gm-banner-center">
            <div class="gm-art-title et-art-title">無限試煉塔</div>
            <div class="gm-art-sub">無盡高塔極限攀登</div>
          </div>
          <div class="gm-banner-footer">
            <div class="gm-banner-meta">
              <div class="gm-meta-line">最高紀錄：<span>${etBestLabel}</span></div>
              <div class="gm-meta-line">剩餘次數：<span id="et-lbl-remaining">${etRemLabel}</span></div>
            </div>
            <button type="button" id="btn-endless-tower-start" class="gm-banner-cta ${etCanStart ? '' : 'is-disabled'}" ${etCanStart ? '' : 'disabled'}>
              ${etCtaText}
            </button>
          </div>
        </div>

        <div class="gm-event-banner gm-banner-coming-soon" id="gm-banner-coming-soon">
          <div class="gm-banner-scrim"></div>
          <div class="gm-banner-top">
            <div class="gm-lv-ribbon is-locked">SOON</div>
          </div>
          <div class="gm-banner-center">
            <div class="gm-art-title is-soon">✨ 敬請期待</div>
            <div class="gm-art-sub">更多活動關卡籌備中</div>
          </div>
        </div>
      </div>
    `;

    const infoBtn = document.getElementById('btn-gm-banner-info');
    if (infoBtn) {
      infoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.showRulesInfo();
      });
    }

    const startBtn = document.getElementById('btn-gold-mine-start');
    if (startBtn && canStart) {
      startBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.startNewRun();
      });
    }

    const bannerCard = document.getElementById('gm-banner-gold-mine');
    if (bannerCard && canStart) {
      bannerCard.addEventListener('click', () => this.startNewRun());
    }

    const etInfoBtn = document.getElementById('btn-et-banner-info');
    if (etInfoBtn) {
      etInfoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof this.onShowEndlessInfo === 'function') this.onShowEndlessInfo();
      });
    }

    const etStartBtn = document.getElementById('btn-endless-tower-start');
    if (etStartBtn && etCanStart) {
      etStartBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof this.onOpenEndlessTower === 'function') this.onOpenEndlessTower();
      });
    }

    const etBannerCard = document.getElementById('et-banner-endless-tower');
    if (etBannerCard && etCanStart) {
      etBannerCard.addEventListener('click', () => {
        if (typeof this.onOpenEndlessTower === 'function') this.onOpenEndlessTower();
      });
    }

    this._briefTimer = setInterval(() => {
      const cdEl = document.getElementById('gm-banner-countdown');
      if (!cdEl) {
        this._stopBriefTimer();
        return;
      }
      cdEl.textContent = this._formatCountdownToMidnight();
    }, 1000);
  }

  _renderBoardScreen(body, status) {
    const stats = this.manager.getBoardStats();
    const stepsLeft = Math.max(0, this.manager.maxSteps - this.manager.stepsUsed);
    const spawnTier = getMode6SpawnTier(stats.maxTile);
    const mat = this.manager.getBoardMatrix();
    const res = this.manager.lastResult;

    let cellsHtml = '';
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const val = mat[r][c];
        if (val > 0) {
          const theme = getGoldTheme(val, null, 'gold_mine');
          const imgPath = getGoldImagePath(val, 'gold_mine');
          const gt = getGoldVisualTransform(val, 'gold_mine');
          const mineEffects = getGoldVisualEffects('gold_mine');
          const bgCss = buildGoldTileBackground(theme, mineEffects);
          const filterCss = buildGoldIconFilter(mineEffects);
          const bgStyle = `background: ${bgCss}; border-color: ${theme.border}; color: ${theme.text};`;
          const imgTransform = `transform: translate(${gt.offsetX}px, ${gt.offsetY}px) scale(${gt.scale}); filter: ${filterCss};`;
          cellsHtml += `<div class="gm-cell gm-cell-tile" data-r="${r}" data-c="${c}" style="${bgStyle}" title="點擊直接領取 ${val} 金幣騰出空間">
            <img class="gm-tile-img" src="${imgPath}" alt="${val}" style="${imgTransform}" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='inline-flex';" />
            <span class="gm-tile-fallback" style="display:none;">🪙</span>
            <span class="gm-tile-val ${val >= 10000 ? 'gm-tile-val-compact' : ''}">${val}</span>
          </div>`;
        } else {
          cellsHtml += `<div class="gm-cell gm-cell-empty" data-r="${r}" data-c="${c}"></div>`;
        }
      }
    }

    let resultModalHtml = '';
    if (this.manager.isGameOver && res) {
      const canAgain = status.unlimitedTestMode || status.remainingAttempts > 0;
      const againLabel = status.unlimitedTestMode
        ? '⛏️ 再挖一場（測試無限）'
        : `⛏️ 再挖一場（剩 ${status.remainingAttempts} 次）`;
      resultModalHtml = `
        <div class="modal-backdrop active" id="gm-official-result" style="display:flex; z-index: 620;">
          <div class="modal-card victory-card" style="max-width: 360px;">
            <div class="victory-banner">⛏️ 採礦結算！</div>
            <div class="modal-body" style="padding: 12px 16px;">
              <div class="gm-result-reason" style="margin-bottom:8px;">${res.reason}</div>
              <div class="gm-result-breakdown" style="background:rgba(15,23,42,0.75); border:1px solid rgba(56,189,248,0.25); border-radius:10px; padding:10px 12px;">
                <div>步數：<b>${res.stepsUsed} / ${res.maxSteps}</b> · 最高方塊：<b>${res.maxTile}</b></div>
                <div>盤面剩餘：<b>${res.boardGold.toLocaleString()} 🪙</b> · 合成獲得：<b>${res.mergeGold.toLocaleString()} 🪙</b>${res.clickedGold > 0 ? ` · 點收：<b>${res.clickedGold.toLocaleString()} 🪙</b>` : ''}</div>
                <div class="gm-result-total">本局總收益：+${res.totalPayout.toLocaleString()} 🪙（已存入金庫）</div>
              </div>
            </div>
            <div class="modal-actions" style="display:flex; flex-direction:column; gap:8px; padding: 0 16px 14px 16px;">
              ${canAgain ? `<button id="btn-gm-retry-again" class="cr-btn cr-btn-amber btn-medium" style="width:100%;">${againLabel}</button>` : ''}
              <button id="btn-gm-back-brief" class="cr-btn cr-btn-blue btn-medium" style="width:100%;">返回礦坑大廳</button>
            </div>
          </div>
        </div>
      `;
    }

    const nextVal = stats.nextSpawnValue || spawnTier[0];
    const nextTheme = getGoldTheme(nextVal, null, 'gold_mine');
    const nextImg = getGoldImagePath(nextVal, 'gold_mine');
    const mineEffects = getGoldVisualEffects('gold_mine');
    const nextBg = buildGoldTileBackground(nextTheme, mineEffects);
    const nextFilter = buildGoldIconFilter(mineEffects);

    body.innerHTML = `
      <div class="gm-play-wrap">
        <div class="gm-hud-bar">
          <div class="gm-hud-item">
            <span class="lbl">剩餘步數</span>
            <span class="val" id="gm-hud-steps">${stepsLeft} / ${this.manager.maxSteps}</span>
          </div>
          <div class="gm-hud-item gm-hud-next-item">
            <span class="lbl">下一個方塊</span>
            <div class="gm-next-preview-row">
              <div class="gm-next-mini-tile" id="gm-hud-next-tile" style="background:${nextBg}; border-color:${nextTheme.border}; color:${nextTheme.text};">
                <img src="${nextImg}" alt="${nextVal}" style="filter:${nextFilter};" onerror="this.style.display='none';" />
                <span id="gm-hud-next-val">${nextVal}</span>
              </div>
              <span class="gm-tier-hint" id="gm-hud-spawn">[${spawnTier.join('/')}]</span>
            </div>
          </div>
          <div class="gm-hud-item">
            <span class="lbl">累計總收益</span>
            <span class="val" id="gm-hud-total" style="color:#fbbf24;">🪙 ${stats.totalCurrentGold.toLocaleString()}</span>
          </div>
        </div>

        <div class="gm-board-5x5" id="gold-mine-grid" style="touch-action:none;">
          ${cellsHtml}
        </div>

        <div class="gm-controls-row">
          <button id="btn-gm-early-settle" class="gm-btn-early-subtle" ${this.manager.isGameOver ? 'disabled style="opacity:0.45;"' : ''}>提前結算</button>
        </div>
      </div>
      ${resultModalHtml}
    `;

    const grid = document.getElementById('gold-mine-grid');
    if (grid && !this.manager.isGameOver) {
      grid.addEventListener('pointerdown', (e) => {
        this._pointerStart = { x: e.clientX, y: e.clientY };
        this._suppressNextClick = false;
      });
      grid.addEventListener('pointerup', (e) => {
        if (!this._pointerStart) return;
        const dx = e.clientX - this._pointerStart.x;
        const dy = e.clientY - this._pointerStart.y;
        this._pointerStart = null;
        if (Math.hypot(dx, dy) >= 24) {
          this._suppressNextClick = true;
          const dir = Math.abs(dx) > Math.abs(dy)
            ? (dx > 0 ? 'right' : 'left')
            : (dy > 0 ? 'down' : 'up');
          this.handleMove(dir);
        }
      });
      grid.querySelectorAll('.gm-cell-tile').forEach((el) => {
        el.addEventListener('click', () => {
          if (this._suppressNextClick) {
            this._suppressNextClick = false;
            return;
          }
          const r = Number(el.getAttribute('data-r'));
          const c = Number(el.getAttribute('data-c'));
          this.handleCashoutTile(r, c);
        });
      });
    }

    body.querySelectorAll('.gm-dir-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handleMove(btn.getAttribute('data-dir'));
      });
    });

    const earlyBtn = document.getElementById('btn-gm-early-settle');
    if (earlyBtn) earlyBtn.addEventListener('click', () => this.handleEarlySettle());

    const retryBtn = document.getElementById('btn-gm-retry-again');
    if (retryBtn) retryBtn.addEventListener('click', () => this.startNewRun());

    const backBriefBtn = document.getElementById('btn-gm-back-brief');
    if (backBriefBtn) backBriefBtn.addEventListener('click', () => this.returnToMineBriefing());

    this.fitBoardLayout();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => this.fitBoardLayout());
    }
  }

  fitBoardLayout() {
    const body = document.getElementById('gold-mine-body');
    const grid = document.getElementById('gold-mine-grid');
    if (!body || !grid) return;
    const hudBar = body.querySelector('.gm-hud-bar');
    const ctrlRow = body.querySelector('.gm-controls-row') || body.querySelector('.gm-result-panel');
    const usedH = (hudBar ? hudBar.offsetHeight : 76)
      + (ctrlRow ? ctrlRow.offsetHeight : 44)
      + 48;
    const fitted = fitBoardToContainer(grid, body, {
      aspectRatio: 1,
      padW: 16,
      padH: usedH,
      minAvailW: 100,
      minAvailH: 100,
      minBoardW: 240,
      maxBoardW: 580,
      gridCols: 5,
      gridGapTotal: 44,
    });
    if (!fitted) return;

    const { boardW: boardSize, availW } = fitted;
    const barW = Math.min(availW, Math.max(boardSize, 360));
    for (const sel of ['.gm-hud-bar', '.gm-controls-row', '.gm-result-panel']) {
      const el = body.querySelector(sel);
      if (el) el.style.width = `${barW}px`;
    }

    const cellSize = (boardSize - 44) / 5;
    const fontPx = Math.max(18, Math.round(cellSize * 0.27));
    const compactPx = Math.max(13, Math.round(cellSize * 0.19));
    grid.style.setProperty('--gm-val-font', `${fontPx}px`);
    grid.style.setProperty('--gm-val-compact-font', `${compactPx}px`);
  }
}
