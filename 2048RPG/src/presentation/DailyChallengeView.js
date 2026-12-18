// DailyChallengeView.js: 《Flow Free》極簡連擊 + RPG 雙卡（大 BOSS 圖 / 對應數值英雄圖 / 點擊 BOSS 看詳情）(C-STORY-178 / 課題 4)

import { getMonsterImagePath, getHeroImagePath, getMonsterThemeByChapter, BASE_STAT_TIERS } from '../core/Constants.js';

const CHAPTER_BG_MAP = {
  1: 'assets/images/chapters/ch01_breeze_plain.jpg',
  2: 'assets/images/chapters/ch02_molten_lava.jpg',
  3: 'assets/images/chapters/ch03_isolated_peaks.jpg',
  4: 'assets/images/chapters/ch04_spider_desert.jpg',
  5: 'assets/images/chapters/ch05_ancient_palace.jpg',
  6: 'assets/images/chapters/ch06_obsidian_dragon.jpg',
  7: 'assets/images/chapters/ch07_abyss_rift.jpg',
  8: 'assets/images/chapters/ch08_celestial_seat.jpg'
};

export class DailyChallengeView {
  constructor(dailyChallengeManager, stageManager) {
    this.manager = dailyChallengeManager;
    this.stageManager = stageManager;
  }

  syncLobbyButton() {
    const btn = document.getElementById('btn-open-daily-challenge');
    if (!btn || !this.manager) return;
    const status = this.manager.getStatus();
    const dot = btn.querySelector('.hud-badge-dot');
    const clearTag = btn.querySelector('.hud-clear-tag');

    if (status.isClearedToday) {
      btn.classList.add('cleared-today');
      if (dot) dot.style.display = 'none';
      if (clearTag) clearTag.style.display = 'inline-block';
    } else {
      btn.classList.remove('cleared-today');
      if (dot) dot.style.display = 'block';
      if (clearTag) clearTag.style.display = 'none';
    }
  }

  open() {
    const overlay = document.getElementById('daily-challenge-overlay');
    if (overlay) {
      overlay.style.display = 'flex';
    }
    this.closeStageDetail();
    this.render();
  }

  close() {
    this.closeStageDetail();
    const overlay = document.getElementById('daily-challenge-overlay');
    if (overlay) {
      overlay.style.display = 'none';
    }
    this.syncLobbyButton();
  }

  showRulesInfo() {
    const msg =
      '• 每日提供 2 道限定公平關卡，比照一般關卡規則：過關不扣體力，僅戰敗時扣除 1 點體力；每道關卡當日過關後即完成鎖定。\n' +
      '• 公平開局：無視外部裝備與科技，系統統一配發公平起手英雄與掉落。\n' +
      '• 2 關全部通關即計入今日完成（連擊 +1），兩關獎勵皆隨主線進度成長。\n' +
      '• 溫和倒扣制：若偶爾忘記挑戰，每缺席 1 天僅倒扣 1 天連擊，不會歸零重算！';
    if (typeof window !== 'undefined' && typeof window.showGamePopup === 'function') {
      window.showGamePopup(msg, '🔥 每日挑戰說明');
    } else {
      alert('🔥 每日挑戰說明\n\n' + msg);
    }
  }

  openStageDetail(slotIndex = 1) {
    const overlay = document.getElementById('daily-challenge-overlay');
    if (!overlay || !this.manager) return;
    const unlocked = this.stageManager ? (this.stageManager.unlockedStageId || 1) : 1;
    const status = this.manager.getStatus();
    const cfg = this.manager.generateDailyStageConfig(status.todayKey, slotIndex, unlocked);
    const isCleared = status.clearedSlotsToday.includes(slotIndex);

    const activeChar = (this.stageManager && typeof this.stageManager.getSelectedCharacter === 'function')
      ? this.stageManager.getSelectedCharacter()
      : 'warrior';
    const heroImg = getHeroImagePath(cfg.fixedHeroPower, 'style_e_clay', activeChar) || 'assets/images/hero_knight/hero_03.png';
    const bossImg = getMonsterImagePath(cfg.chapter, cfg.bossValue, 'style_e_clay') || 'assets/images/monsters_clay/monster_ch01_32.png';
    const tierCfg = BASE_STAT_TIERS.find(t => t.tier === cfg.fixedBaseTier);
    const dropRange = tierCfg && tierCfg.baseRange ? `[${tierCfg.baseRange.join(' / ')}]` : '[2 / 4 / 8]';

    const toValues = (arr) => (arr || [])
      .map(m => (typeof m === 'object' ? m.value : Number(m)))
      .filter(v => v > 0)
      .sort((a, b) => b - a);

    const sortedInitial = toValues(cfg.monsters);
    const waveLists = (cfg.waves || []).map(w => ({
      turn: w.turn,
      values: toValues(w.monsters)
    }));

    const allVals = [
      ...sortedInitial,
      ...waveLists.flatMap(w => w.values)
    ];
    const globalMaxVal = allVals.length > 0 ? Math.max(...allVals) : (cfg.bossValue || 32);
    let bossTagged = false;

    const renderTile = (val) => {
      const isBoss = !bossTagged && val === globalMaxVal;
      if (isBoss) bossTagged = true;
      const mImg = getMonsterImagePath(cfg.chapter, val, 'style_e_clay');
      return `
        <div class="dc-detail-monster-tile ${isBoss ? 'is-boss' : ''}">
          ${isBoss ? '<span class="dc-boss-tag">Boss</span>' : ''}
          ${mImg ? `<img src="${mImg}" alt="${val}" />` : '<span style="font-size:1.8rem;">👾</span>'}
          <span class="dcmt-val">${val}</span>
        </div>
      `;
    };

    const monsterChips = sortedInitial.map(renderTile).join('');

    const waveBlocksHtml = waveLists.length > 0
      ? waveLists.map((w, idx) => `
          <div class="dc-detail-section-lbl" style="margin-top:6px;">🌊 增援${waveLists.length > 1 ? ` #${idx + 1}` : ''}（第 ${w.turn} 回合）</div>
          <div class="dc-detail-monsters">${w.values.map(renderTile).join('')}</div>
        `).join('')
      : '<div class="dc-wave-line">✨ 單波決戰，無後續增援</div>';

    let modal = document.getElementById('dc-stage-detail-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'dc-stage-detail-modal';
      modal.className = 'dc-detail-backdrop';
      modal.onclick = (e) => { if (e.target === modal) this.closeStageDetail(); };
      overlay.appendChild(modal);
    }

    modal.innerHTML = `
      <div class="dc-detail-card">
        <button class="dc-detail-close" onclick="closeDailyStageDetail()">✕</button>
        <div class="dc-detail-header">
          <img src="${bossImg}" alt="Boss" class="dc-detail-boss-img" />
          <div>
            <div class="dc-detail-title">🔥 每日挑戰 #${slotIndex}</div>
            <div class="dc-detail-sub">首領戰力：<b>${cfg.bossValue}</b> · ${isCleared ? '<span style="color:#4ade80;">✓ 今日已完成</span>' : `獎勵 <b style="color:#fbbf24;">🪙 ${cfg.rewardGold.toLocaleString()}</b>`}</div>
          </div>
        </div>

        <div class="dc-detail-section-lbl">⚔️ 本場固定出戰英雄（公平配發）</div>
        <div class="dc-detail-hero-box">
          <div class="dc-detail-hero-frame">
            <img src="${heroImg}" alt="Hero ${cfg.fixedHeroPower}" class="dc-detail-hero-img" />
          </div>
          <div class="dc-detail-hero-meta">
            <div class="ddh-power">起始英雄戰力：<b>${cfg.fixedHeroPower}</b></div>
            <div class="ddh-drop">盤面裝備掉落：<b>${dropRange}</b></div>
            <div class="ddh-note">無視外部裝備與鐵匠鋪科技</div>
          </div>
        </div>

        <div class="dc-detail-section-lbl">👾 登場魔物</div>
        <div class="dc-detail-monsters">${monsterChips}</div>
        ${waveBlocksHtml}

        ${isCleared
          ? `<button class="cr-btn cr-btn-green dc-detail-go-btn" disabled style="opacity:0.7; cursor:default;">✓ 今日已通關</button>`
          : `<button class="cr-btn cr-btn-amber dc-detail-go-btn" onclick="launchDailyChallengeBattle(${slotIndex})">⚔️ 立即挑戰</button>`
        }
      </div>
    `;
    modal.style.display = 'flex';
  }

  closeStageDetail() {
    const modal = document.getElementById('dc-stage-detail-modal');
    if (modal) modal.style.display = 'none';
  }

  renderCard(slot, cfg, isCleared) {
    const bossImg = getMonsterImagePath(cfg.chapter, cfg.bossValue, 'style_e_clay') || 'assets/images/monsters_clay/monster_ch01_32.png';
    const activeChar = (this.stageManager && typeof this.stageManager.getSelectedCharacter === 'function')
      ? this.stageManager.getSelectedCharacter()
      : 'warrior';
    const heroImg = getHeroImagePath(cfg.fixedHeroPower, 'style_e_clay', activeChar) || 'assets/images/hero_knight/hero_03.png';
    const chapterBg = CHAPTER_BG_MAP[cfg.chapter] || 'assets/images/map_integrated_world_road.jpg';
    const bossTheme = typeof getMonsterThemeByChapter === 'function'
      ? getMonsterThemeByChapter(cfg.chapter, cfg.bossValue)
      : null;
    const bossName = (bossTheme && bossTheme.name) ? bossTheme.name : '魔物首領';

    // Apply exact Adventure Lobby monster_scales calibration (proportional % translateX/Y + scale + center bottom anchor)
    const sc = (typeof window !== 'undefined' && typeof window.getMonsterScaleConfig === 'function')
      ? window.getMonsterScaleConfig(cfg.chapter, cfg.bossValue)
      : { scale: 1.0, translateX: 0, translateY: 0 };
    const bossTransform = (typeof window !== 'undefined' && typeof window.getMonsterTransformCss === 'function')
      ? window.getMonsterTransformCss(sc)
      : `translate(${(((sc.translateX || 0) / 148) * 100).toFixed(2)}%, ${(((sc.translateY || 0) / 148) * 100).toFixed(2)}%) scale(${sc.scale || 1})`;

    return `
      <div class="dc-zen-card ${isCleared ? 'cleared' : ''}" id="btn-daily-slot-${slot}" ${isCleared ? '' : `onclick="launchDailyChallengeBattle(${slot})"`}>
        <div class="dc-card-boss-area" onclick="event.stopPropagation(); openDailyStageDetail(${slot})" title="點擊查看關卡詳細情報">
          <img src="${chapterBg}" alt="Chapter BG" class="dc-card-bg-img" onerror="this.src='assets/images/chapters/ch01_breeze_plain.jpg'" />
          <span class="dc-card-num">#${slot}</span>
          <span class="dc-card-info-dot">i</span>
          <div class="dc-card-boss-wrap">
            <img src="${bossImg}" alt="${bossName}" class="dc-card-boss-img" style="transform: ${bossTransform}; transform-origin: center bottom;" />
          </div>
          <span class="dc-card-boss-pill">首領：${bossName} (${cfg.bossValue})</span>
        </div>

        <div class="dc-card-brief-cols">
          <div class="dc-brief-col">
            <span class="dcb-lbl">起手英雄</span>
            <div class="dcb-hero-wrap">
              <div class="dcb-hero-frame">
                <img src="${heroImg}" alt="Hero ${cfg.fixedHeroPower}" class="dcb-hero-img" />
              </div>
              <b class="dcb-hero-val">${cfg.fixedHeroPower}</b>
            </div>
          </div>
          <div class="dc-brief-divider"></div>
          <div class="dc-brief-col">
            <span class="dcb-lbl">通關獎勵</span>
            <span class="dcb-reward-val ${isCleared ? 'cleared-val' : 'gold-val'}">
              ${isCleared ? '✓ 已完成' : `🪙 ${cfg.rewardGold.toLocaleString()}`}
            </span>
          </div>
        </div>

        ${isCleared
          ? `<button class="cr-btn cr-btn-green dc-card-btn" disabled style="opacity:0.7; cursor:default;" onclick="event.stopPropagation();">✓ 已通關</button>`
          : `<button class="cr-btn cr-btn-amber dc-card-btn" onclick="event.stopPropagation(); launchDailyChallengeBattle(${slot})">⚔️ 挑戰</button>`
        }
      </div>
    `;
  }

  render() {
    const body = document.getElementById('daily-challenge-body');
    if (!body || !this.manager) return;

    const unlocked = this.stageManager ? (this.stageManager.unlockedStageId || 1) : 1;
    const status = this.manager.getStatus();
    const cfg1 = this.manager.generateDailyStageConfig(status.todayKey, 1, unlocked);
    const cfg2 = this.manager.generateDailyStageConfig(status.todayKey, 2, unlocked);
    const cleared1 = status.clearedSlotsToday.includes(1);
    const cleared2 = status.clearedSlotsToday.includes(2);

    const completeBanner = status.isClearedToday
      ? `
        <div class="dc-complete-return-zone" title="點擊返回冒險主畫面">
          <div class="dc-zen-complete-banner">
            <div class="dc-complete-title">🏆 今日挑戰已完成 🏆</div>
            <div class="dc-complete-sub">明日再戰</div>
          </div>
        </div>
      `
      : '';

    body.classList.toggle('dc-all-cleared', !!status.isClearedToday);
    body.onclick = status.isClearedToday
      ? (e) => {
          if (e && e.target && e.target.closest && (e.target.closest('.dc-zen-card') || e.target.closest('#dc-stage-detail-modal'))) {
            return;
          }
          this.close();
        }
      : null;

    body.innerHTML = `
      <div class="dc-zen-stats">
        <div class="dc-zen-stat-line"><span>目前連擊：</span><b>${status.streakDays} 天</b></div>
        <div class="dc-zen-stat-line"><span>最長連擊：</span><b>${status.bestStreakDays} 天</b></div>
        <div class="dc-zen-stat-line"><span>累積完成日數：</span><b>${status.totalClearedDays} 天</b></div>
      </div>

      <div class="dc-zen-date">${status.dateLabel}</div>

      <div class="dc-zen-grid">
        ${this.renderCard(1, cfg1, cleared1)}
        ${this.renderCard(2, cfg2, cleared2)}
      </div>

      ${completeBanner}
    `;
  }
}
