// CareerStatsView.js: Full-screen 3-Tab「🏆 冒險足跡」Presentation Controller (C-STORY-177 / 課題 5)

export class CareerStatsView {
  constructor(careerStatsManager, stageManager) {
    this.manager = careerStatsManager;
    this.stageManager = stageManager;
    this.activeTab = 'overview';
    this.showStageRecords = false;
  }

  open(tab = 'overview') {
    if (this.manager && this.stageManager) {
      this.manager.syncBaseline(this.stageManager);
    }
    this.activeTab = tab || 'overview';
    this.showStageRecords = false;
    const overlay = document.getElementById('career-footprint-overlay');
    if (overlay) {
      overlay.style.display = 'flex';
    }
    this.switchTab(this.activeTab);
  }

  close() {
    this.showStageRecords = false;
    const overlay = document.getElementById('career-footprint-overlay');
    if (overlay) {
      overlay.style.display = 'none';
    }
  }

  switchTab(tab) {
    this.activeTab = tab;
    this.showStageRecords = false;
    document.querySelectorAll('.career-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    this.render();
  }

  openStageRecordsList() {
    this.showStageRecords = true;
    this.render();
  }

  closeStageRecordsList() {
    this.showStageRecords = false;
    this.render();
  }

  render() {
    const body = document.getElementById('career-footprint-body');
    if (!body || !this.manager) return;

    const d = this.manager.getSummary();
    const fmt = (n) => Number(n || 0).toLocaleString();

    if (this.activeTab === 'overview') {
      if (this.showStageRecords) {
        const map = d.stageBestTurns || {};
        const stageIds = Object.keys(map).map(Number).filter(n => n > 0).sort((a, b) => a - b);
        const rowsHtml = stageIds.length > 0
          ? stageIds.map(sid => `
              <div class="career-stage-record-row">
                <span class="csr-stage">🚩 Stage ${sid}</span>
                <b class="csr-turns">⚡ ${map[sid]} 步</b>
              </div>
            `).join('')
          : `<div class="career-empty-records">尚無關卡通關紀錄，快去挑戰關卡吧！</div>`;

        body.innerHTML = `
          <div class="career-stage-records-header">
            <button class="btn-career-sub-back" onclick="closeCareerStageRecords()">◀ 返回總覽</button>
            <span class="csr-title">⚡ 各關卡最快通關紀錄（共 ${stageIds.length} 關）</span>
          </div>
          <div class="career-stage-record-list">
            ${rowsHtml}
          </div>
        `;
        return;
      }

      const rateColor = d.winRate >= 70 ? '#4ade80' : (d.winRate >= 40 ? '#fbbf24' : '#38bdf8');
      const fastestText = d.fastestVictoryTurns !== null
        ? `${d.fastestVictoryStageId ? `Stage ${d.fastestVictoryStageId} · ` : ''}${d.fastestVictoryTurns} 步`
        : '尚無通關紀錄';
      body.innerHTML = `
        <div class="career-hero-banner">
          <div class="career-hero-ring" style="border-color: ${rateColor}; box-shadow: 0 0 22px ${rateColor}44;">
            <span class="career-hero-val" style="color: ${rateColor};">${d.winRate}%</span>
            <span class="career-hero-sub">綜合勝率</span>
          </div>
          <div class="career-hero-meta">
            <div class="career-meta-row"><span>🔥 目前連勝</span><b>${fmt(d.currentWinStreak)} 連勝</b></div>
            <div class="career-meta-row"><span>👑 最長連勝</span><b style="color:#fbbf24;">${fmt(d.bestWinStreak)} 連勝</b></div>
            <div class="career-meta-row"><span>🗺️ 最高關卡</span><b style="color:#38bdf8;">Stage ${fmt(d.highestStageCleared)}</b></div>
            <div class="career-meta-row"><span>⏱️ 累計時長</span><b>${d.playTimeFormatted}</b></div>
          </div>
        </div>

        <div class="career-section-title">⚔️ 出戰紀錄總覽</div>
        <div class="career-stat-grid">
          <div class="career-stat-card">
            <div class="cs-icon">🛡️</div>
            <div class="cs-num">${fmt(d.totalBattles)}</div>
            <div class="cs-label">總出戰場次</div>
          </div>
          <div class="career-stat-card accent-green">
            <div class="cs-icon">🏆</div>
            <div class="cs-num">${fmt(d.wins)}</div>
            <div class="cs-label">凱旋勝場</div>
          </div>
          <div class="career-stat-card accent-red">
            <div class="cs-icon">💀</div>
            <div class="cs-num">${fmt(d.defeats)}</div>
            <div class="cs-label">戰敗場次</div>
          </div>
          <div class="career-stat-card accent-slate">
            <div class="cs-icon">🏳️</div>
            <div class="cs-num">${fmt(d.retreats)}</div>
            <div class="cs-label">戰略撤退</div>
          </div>
        </div>

        <button class="career-highlight-strip clickable align-center" id="btn-career-stage-records" onclick="openCareerStageRecords()">
          <b>⚡ 點擊查看最快過關紀錄 ▸</b>
        </button>
      `;
      return;
    }

    if (this.activeTab === 'combat') {
      const dirs = [
        { key: 'UP',    icon: '⬆', label: '向上滑' },
        { key: 'DOWN',  icon: '⬇', label: '向下滑' },
        { key: 'LEFT',  icon: '⬅', label: '向左滑' },
        { key: 'RIGHT', icon: '➡', label: '向右滑' }
      ];
      const maxDirPct = Math.max(1, ...dirs.map(x => d.dirPct[x.key]));

      body.innerHTML = `
        <div class="career-section-title">👾 戰場英勇實績</div>
        <div class="career-stat-grid">
          <div class="career-stat-card accent-purple">
            <div class="cs-icon">👾</div>
            <div class="cs-num">${fmt(d.totalMonstersSlain)}</div>
            <div class="cs-label">累計斬殺魔物</div>
          </div>
          <div class="career-stat-card accent-amber">
            <div class="cs-icon">👹</div>
            <div class="cs-num">${fmt(d.totalBossesSlain)}</div>
            <div class="cs-label">討伐首領次數</div>
          </div>
          <div class="career-stat-card accent-blue">
            <div class="cs-icon">⚔️</div>
            <div class="cs-num">${fmt(d.highestHeroPower)}</div>
            <div class="cs-label">歷史最高戰力</div>
          </div>
          <div class="career-stat-card">
            <div class="cs-icon">✨</div>
            <div class="cs-num">${fmt(d.totalMerges)}</div>
            <div class="cs-label">裝備合成次數</div>
          </div>
        </div>

        <div class="career-section-title">👆 滑動偏好分析（總步數：${fmt(d.totalSwipes)} 步）</div>
        <div class="career-dir-card">
          ${dirs.map(x => `
            <div class="career-dir-row">
              <span class="cdr-label">${x.icon} ${x.label}</span>
              <div class="cdr-bar-bg">
                <div class="cdr-bar-fill" style="width: ${Math.max(4, Math.round((d.dirPct[x.key] / maxDirPct) * 100))}%;"></div>
              </div>
              <span class="cdr-val">${fmt(d.swipesByDir[x.key])} (${d.dirPct[x.key]}%)</span>
            </div>
          `).join('')}
        </div>

        <div class="career-section-title">⚡ 必殺技與戰術道具</div>
        <div class="career-stat-grid">
          <div class="career-stat-card accent-blue">
            <div class="cs-icon">⚡</div>
            <div class="cs-num">${fmt(d.totalSkillsUsed)}</div>
            <div class="cs-label">必殺技施放</div>
          </div>
          <div class="career-stat-card">
            <div class="cs-icon">⏳</div>
            <div class="cs-num">${fmt(d.itemsUsed.undo)}</div>
            <div class="cs-label">沙漏使用</div>
          </div>
          <div class="career-stat-card">
            <div class="cs-icon">🔨</div>
            <div class="cs-num">${fmt(d.itemsUsed.hammer)}</div>
            <div class="cs-label">戰鎚使用</div>
          </div>
          <div class="career-stat-card">
            <div class="cs-icon">🏹</div>
            <div class="cs-num">${fmt(d.itemsUsed.snipe)}</div>
            <div class="cs-label">重弩使用</div>
          </div>
        </div>
      `;
      return;
    }

    // Tab 3: economy
    body.innerHTML = `
      <div class="career-section-title">🪙 王國財富累計</div>
      <div class="career-stat-grid">
        <div class="career-stat-card accent-amber">
          <div class="cs-icon">💰</div>
          <div class="cs-num">${fmt(d.totalGoldEarned)}</div>
          <div class="cs-label">累計賺取金幣</div>
        </div>
        <div class="career-stat-card accent-green">
          <div class="cs-icon">🏅</div>
          <div class="cs-num">${fmt(d.highestSingleBattleGold)}</div>
          <div class="cs-label">單局最高收益</div>
        </div>
        <div class="career-stat-card">
          <div class="cs-icon">🪙</div>
          <div class="cs-num">${fmt(d.totalGoldCashouts)}</div>
          <div class="cs-label">點擊金幣收銀次數</div>
        </div>
        <div class="career-stat-card accent-purple">
          <div class="cs-icon">🎰</div>
          <div class="cs-num">${fmt(d.totalGachaPulls)}</div>
          <div class="cs-label">裝備轉蛋總抽數</div>
        </div>
      </div>

      <div class="career-section-title">⚒️ 軍備營地強化</div>
      <div class="career-stat-grid">
        <div class="career-stat-card accent-blue">
          <div class="cs-icon">⚒️</div>
          <div class="cs-num">${fmt(d.forgeUpgrades)}</div>
          <div class="cs-label">鐵匠鋪強化次數</div>
        </div>
        <div class="career-stat-card">
          <div class="cs-icon">📦</div>
          <div class="cs-num">${fmt(d.warehouseUpgrades)}</div>
          <div class="cs-label">倉庫擴建次數</div>
        </div>
      </div>
    `;
  }
}
