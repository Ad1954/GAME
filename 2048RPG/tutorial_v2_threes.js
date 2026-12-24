// tutorial_v2_threes.js: Isolated 14-Step Threes-style No-Popup Tutorial running on official 5x5 Engine
import { TileType, Events, getMonsterThemeByChapter } from './src/core/Constants.js';

const SHAKE_START_TURNS = 25;
const SHAKE_INTERVAL = 5;
const RESET_TURNS = 50;

export class ThreesTutorialRunner {
  constructor(appRouter) {
    this.app = appRouter;
    this.isActive = false;
    this.step = 1;
    this.stepTurns = 0;
    this.stepMinDisplayUntil = 0;
    this.resetBannerMsg = '';
    this.lastTurnCount = 0;
    this.heroValAtStep8 = 2;
    this.introDimEl = null;
    this.fingerLayerEl = null;
    this.fingerEl = null;
    this.resetDialogueEl = null;
    this.outroDialogueEl = null;
    this.victoryModalEl = null;
    this.comparePopupEl = null;
    this.consecutiveBlockedMoves = 0;
    this._goldHighlightTimer = null;
    this._introFlyTimer = null;
    this._idleSlideTimer = null;
    this.topBarEl = null;
    this.bottomBarEl = null;
    this.mapIntroEl = null;
    this._boundEvents = false;
  }

  ensureDOM() {
    if (!document.getElementById('threes-tut-anim-styles')) {
      const st = document.createElement('style');
      st.id = 'threes-tut-anim-styles';
      st.textContent = `
        @keyframes threesTutShake {
          0%, 100% { transform: translate(0, 0); }
          15% { transform: translate(-4px, -3px); }
          30% { transform: translate(4px, 3px); }
          45% { transform: translate(-4px, 3px); }
          60% { transform: translate(4px, -3px); }
          75% { transform: translate(-2px, 2px); }
        }
        .threes-tut-shaking {
          animation: threesTutShake 0.32s ease-in-out 2;
          box-shadow: 0 0 18px rgba(251, 191, 36, 0.95) !important;
        }
        @keyframes threesFingerTap {
          0%, 100% { transform: translate(-50%, 0) scale(1); }
          50% { transform: translate(-50%, -6px) scale(0.92); }
        }
        @keyframes threesFingerSlideRight {
          0% { transform: translate(-50%, 0); opacity: 0.2; }
          20% { transform: translate(-50%, 0); opacity: 1; }
          75% { transform: translate(calc(-50% + 76px), 0); opacity: 1; }
          100% { transform: translate(calc(-50% + 86px), 0); opacity: 0; }
        }
        @keyframes threesSideDrag {
          0%, 15% { transform: translate(0px, -10px); }
          30% { transform: translate(0px, 0px); }
          70% { transform: translate(44px, 0px); }
          85%, 100% { transform: translate(44px, -10px); }
        }
        @keyframes threesSideBlock {
          0%, 30% { transform: translateX(0px); }
          70%, 100% { transform: translateX(44px); }
        }
        @keyframes threesSideTap {
          0%, 20% { transform: translateY(-14px); }
          45% { transform: translateY(0px); }
          70%, 100% { transform: translateY(-14px); }
        }
        @keyframes threesSideCoinPop {
          0%, 42% { transform: translateY(0px) scale(1); opacity: 1; }
          75% { transform: translateY(-14px) scale(1.1); opacity: 0; }
          100% { transform: translateY(0px) scale(1); opacity: 0; }
        }
        @keyframes threesMonsterAlert {
          0%, 100% { box-shadow: inset 0 0 0 3px rgba(239,68,68,0.95), 0 0 14px rgba(239,68,68,0.7); background: rgba(127,29,29,0.45); }
          50% { box-shadow: inset 0 0 0 2px rgba(252,165,165,0.6), 0 0 4px rgba(239,68,68,0.3); background: rgba(127,29,29,0.2); }
        }
        @keyframes threesMonsterPopIn {
          0% { transform: scale(1.45); opacity: 0; }
          65% { transform: scale(0.92); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        .threes-monster-alert-cell {
          animation: threesMonsterAlert 0.3s infinite ease-in-out !important;
        }
        .threes-monster-popin {
          animation: threesMonsterPopIn 0.28s cubic-bezier(0.22,1,0.36,1) forwards;
        }
        .threes-finger-marker {
          position: absolute;
          pointer-events: none;
          z-index: 50;
          display: none;
          flex-direction: column;
          align-items: center;
          animation: threesFingerTap 0.9s infinite ease-in-out;
        }
        .threes-finger-marker.slide-mode {
          animation: threesFingerSlideRight 1.5s infinite ease-in-out;
        }
        .threes-finger-label {
          margin-top: 4px;
          padding: 4px 12px;
          border-radius: 999px;
          background: rgba(14, 116, 144, 0.92);
          border: 2px solid #38bdf8;
          color: #f8fafc;
          font-size: 15px;
          line-height: 1.15;
          font-weight: 900;
          letter-spacing: 0.5px;
          white-space: nowrap;
          box-shadow: 0 3px 14px rgba(56, 189, 248, 0.65);
        }
      `;
      document.head.appendChild(st);
    }

    if (!this.mapIntroEl) {
      const container = document.getElementById('app-container') || document.body;
      const intro = document.createElement('div');
      intro.id = 'threes-tut-map-intro';
      intro.style.cssText = [
        'position:absolute; inset:0; z-index:9990; display:none; flex-direction:column;',
        'background:rgba(4,9,20,0.96); padding:12px; overflow:hidden;'
      ].join('');
      intro.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;flex-shrink:0;">
          <span style="font-size:15px;font-weight:900;color:#fde68a;">王國反攻序幕 · 世界地圖</span>
          <button type="button" id="btn-threes-intro-close" style="background:rgba(30,41,59,0.9);border:1px solid rgba(148,163,184,0.45);color:#cbd5e1;border-radius:6px;padding:3px 10px;font-size:11px;font-weight:700;cursor:pointer;">返回試煉</button>
        </div>
        <div style="flex:1;min-height:0;position:relative;border-radius:12px;overflow:hidden;border:1.5px solid rgba(251,191,36,0.45);background:#08101e;">
          <img src="assets/images/map_world_8regions_clay.jpg" alt="世界地圖" style="width:100%;height:100%;object-fit:cover;display:block;" />
          <!-- Occupied dark mist covering regions 2~8 while keeping region 1 bright -->
          <div style="position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 30% 78%, transparent 15%, rgba(16,8,34,0.56) 36%, rgba(10,5,24,0.74) 100%);"></div>
          <div style="position:absolute;left:30%;top:80%;transform:translate(-50%,-50%);background:rgba(15,23,42,0.94);border:1.5px solid #38bdf8;box-shadow:0 0 14px rgba(56,189,248,0.65);color:#e0f2fe;padding:4px 9px;border-radius:8px;font-size:10.5px;font-weight:900;white-space:nowrap;">⚔️ 1. 微風之境（反攻起點）</div>
          <div style="position:absolute;left:74%;top:78%;transform:translate(-50%,-50%);background:rgba(24,10,32,0.9);border:1px solid rgba(248,113,113,0.65);color:#fecaca;padding:3px 7px;border-radius:7px;font-size:9.5px;font-weight:800;white-space:nowrap;">👾 2. 熔岩山麓（佔領）</div>
          <div style="position:absolute;left:24%;top:54%;transform:translate(-50%,-50%);background:rgba(24,10,32,0.9);border:1px solid rgba(248,113,113,0.65);color:#fecaca;padding:3px 7px;border-radius:7px;font-size:9.5px;font-weight:800;white-space:nowrap;">👾 3. 孤峰岩地（佔領）</div>
          <div style="position:absolute;left:50%;top:60%;transform:translate(-50%,-50%);background:rgba(24,10,32,0.9);border:1px solid rgba(248,113,113,0.65);color:#fecaca;padding:3px 7px;border-radius:7px;font-size:9.5px;font-weight:800;white-space:nowrap;">👾 4. 蛛魔荒漠（佔領）</div>
          <div style="position:absolute;left:76%;top:50%;transform:translate(-50%,-50%);background:rgba(24,10,32,0.9);border:1px solid rgba(248,113,113,0.65);color:#fecaca;padding:3px 7px;border-radius:7px;font-size:9.5px;font-weight:800;white-space:nowrap;">👾 5. 遠古地宮（佔領）</div>
          <div style="position:absolute;left:27%;top:31%;transform:translate(-50%,-50%);background:rgba(24,10,32,0.9);border:1px solid rgba(248,113,113,0.65);color:#fecaca;padding:3px 7px;border-radius:7px;font-size:9.5px;font-weight:800;white-space:nowrap;">👾 6. 滅世黑曜（佔領）</div>
          <div style="position:absolute;left:75%;top:31%;transform:translate(-50%,-50%);background:rgba(24,10,32,0.9);border:1px solid rgba(248,113,113,0.65);color:#fecaca;padding:3px 7px;border-radius:7px;font-size:9.5px;font-weight:800;white-space:nowrap;">👾 7. 神魔深淵（佔領）</div>
          <div style="position:absolute;left:50%;top:15%;transform:translate(-50%,-50%);background:rgba(36,10,32,0.94);border:1.5px solid rgba(248,113,113,0.85);color:#fecaca;padding:3px 8px;border-radius:8px;font-size:10px;font-weight:900;white-space:nowrap;">💀 8. 終焉神域（魔王盤踞）</div>
        </div>
        <div id="threes-intro-dialogue-card" style="position:relative;overflow:visible;margin-top:10px;flex-shrink:0;background:#0c162b;border-style:solid;border-width:14px;border-image-source:url('assets/images/ui/ui_panel_9slice.png');border-image-slice:48 fill;border-image-repeat:stretch;padding:8px 10px 6px;color:#f8fafc;transform:translateY(calc(100% + 140px));transition:transform 0.55s cubic-bezier(0.22,1,0.36,1);">
          <img id="threes-intro-portrait" src="assets/images/hero_knight/hero_09.png" alt="騎士長" style="position:absolute;left:-4px;bottom:calc(100% - 10px);width:108px;height:108px;object-fit:contain;pointer-events:none;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.8));" />
          <div style="font-size:var(--font-h2, 1.12rem);font-weight:900;color:#fde68a;margin-bottom:6px;padding-left:92px;">王國騎士長</div>
          <div style="font-size:1.08rem;line-height:1.55;color:#e2e8f0;">「魔物佔領了整個大陸，我們將從南方的微風之境展開反攻！準備好在戰場上指揮部隊了嗎？」</div>
          <div style="display:flex;justify-content:flex-end;margin-top:8px;">
            <button type="button" id="btn-threes-start-battle" class="cr-btn cr-btn-blue btn-small" style="padding:7px 16px;font-weight:900;">開始反攻 ⚔️</button>
          </div>
        </div>
      `;
      container.appendChild(intro);
      this.mapIntroEl = intro;

      intro.querySelector('#btn-threes-intro-close').addEventListener('click', () => {
        this.abortToTrials();
      });
      intro.querySelector('#btn-threes-start-battle').addEventListener('click', () => {
        const card = intro.querySelector('#threes-intro-dialogue-card');
        if (card) {
          card.style.transition = 'transform 0.22s ease-in';
          card.style.transform = 'translateY(calc(100% + 160px))';
        }
        setTimeout(() => {
          intro.style.display = 'none';
          this.enterBattleSandbox();
        }, 260);
      });
    }

    const mainZone = document.querySelector('#combat-overlay .combat-main-zone');
    const boardWrapper = mainZone ? mainZone.querySelector('.board-wrapper') : null;
    if (mainZone && boardWrapper && !this.topBarEl) {
      const top = document.createElement('div');
      top.id = 'threes-tut-top';
      top.style.cssText = [
        'display:none; width:100%; max-width:440px; min-height:54px; margin:2px auto 8px; padding:10px 14px;',
        'border-radius:12px; background:linear-gradient(180deg, rgba(15,23,42,0.96), rgba(30,41,59,0.92));',
        'border:2px solid rgba(251,191,36,0.75); align-items:center; justify-content:center;',
        'text-align:center; color:#f8fafc; font-size:16.5px; font-weight:900; line-height:1.4;',
        'box-shadow:0 6px 16px rgba(0,0,0,0.5); z-index:260;',
        'transition:transform 0.65s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease;'
      ].join('');
      mainZone.insertBefore(top, boardWrapper);
      this.topBarEl = top;

      const bot = document.createElement('div');
      bot.id = 'threes-tut-bottom';
      bot.style.cssText = [
        'display:none; width:100%; max-width:440px; min-height:50px; margin:8px auto 2px; padding:10px 14px;',
        'border-radius:12px; background:rgba(15,23,42,0.94); border:1.5px solid rgba(56,189,248,0.65);',
        'align-items:center; justify-content:center; text-align:center;',
        'color:#7dd3fc; font-size:16px; font-weight:900; line-height:1.35; z-index:260;',
        'transition:transform 0.65s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease;'
      ].join('');

      const combatOverlay = document.getElementById('combat-overlay');
      if (combatOverlay && !this.introDimEl) {
        const dim = document.createElement('div');
        dim.id = 'threes-tut-intro-dim';
        dim.style.cssText = 'position:absolute;inset:0;background:rgba(2,6,23,0.68);z-index:240;pointer-events:none;opacity:0;transition:opacity 0.45s ease;display:none;';
        combatOverlay.appendChild(dim);
        this.introDimEl = dim;
      }

      if (!this.fingerLayerEl) {
        const fLayer = document.createElement('div');
        fLayer.id = 'threes-tut-finger-layer';
        fLayer.style.cssText = 'position:absolute;pointer-events:none;z-index:45;display:none;';
        const finger = document.createElement('div');
        finger.className = 'threes-finger-marker';
        finger.innerHTML = `
          <div id="threes-finger-emoji" style="font-size:38px;line-height:1;filter:drop-shadow(0 4px 8px rgba(0,0,0,0.85));">👆</div>
          <div id="threes-finger-label" class="threes-finger-label">點我領取</div>
        `;
        fLayer.appendChild(finger);
        boardWrapper.appendChild(fLayer);
        this.fingerLayerEl = fLayer;
        this.fingerEl = finger;
      }

      if (combatOverlay && !this.resetDialogueEl) {
        const rd = document.createElement('div');
        rd.id = 'threes-tut-reset-dialogue';
        rd.style.cssText = 'position:absolute;inset:0;background:rgba(2,6,23,0.74);z-index:300;display:none;flex-direction:column;justify-content:flex-end;padding:14px 12px 24px;overflow:hidden;';
        rd.innerHTML = `
          <div id="threes-reset-dialogue-card" style="position:relative;overflow:visible;background:#0c162b;border-style:solid;border-width:14px;border-image-source:url('assets/images/ui/ui_panel_9slice.png');border-image-slice:48 fill;border-image-repeat:stretch;padding:10px 12px 8px;color:#f8fafc;transform:translateY(calc(100% + 140px));transition:transform 0.55s cubic-bezier(0.22,1,0.36,1);">
            <img src="assets/images/hero_knight/hero_09.png" alt="騎士長" style="position:absolute;left:-4px;bottom:calc(100% - 10px);width:112px;height:112px;object-fit:contain;pointer-events:none;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.8));" />
            <div style="font-size:var(--font-h2, 1.12rem);font-weight:900;color:#fde68a;margin-bottom:6px;padding-left:96px;">王國騎士長 · 戰場重整</div>
            <div id="threes-reset-msg-body" style="font-size:1.05rem;line-height:1.5;color:#e2e8f0;">「這一步卡住太久了！我幫你把戰場整理回預設位置，英雄目前的戰力會完整保留，再試一次吧！」</div>
            <div style="display:flex;justify-content:flex-end;margin-top:10px;">
              <button type="button" id="btn-threes-confirm-reset" class="cr-btn cr-btn-blue btn-small" style="padding:7px 18px;font-weight:900;">重整戰場</button>
            </div>
          </div>
        `;
        combatOverlay.appendChild(rd);
        this.resetDialogueEl = rd;
        rd.querySelector('#btn-threes-confirm-reset').addEventListener('click', () => {
          const card = rd.querySelector('#threes-reset-dialogue-card');
          if (card) {
            card.style.transition = 'transform 0.22s ease-in';
            card.style.transform = 'translateY(calc(100% + 160px))';
          }
          setTimeout(() => {
            rd.style.display = 'none';
            this.applyStepPresetReset();
          }, 260);
        });
      }
      bot.innerHTML = `<span id="threes-tut-action-txt" style="line-height:1.35;"></span>`;
      mainZone.appendChild(bot);
      this.bottomBarEl = bot;

      if (combatOverlay && !this.outroDialogueEl) {
        const od = document.createElement('div');
        od.id = 'threes-tut-outro-dialogue';
        od.style.cssText = 'position:absolute;inset:0;background:rgba(2,6,23,0.74);z-index:305;display:none;flex-direction:column;justify-content:flex-end;padding:14px 12px 24px;overflow:hidden;';
        od.innerHTML = `
          <div id="threes-outro-dialogue-card" style="position:relative;overflow:visible;background:#0c162b;border-style:solid;border-width:14px;border-image-source:url('assets/images/ui/ui_panel_9slice.png');border-image-slice:48 fill;border-image-repeat:stretch;padding:10px 12px 8px;color:#f8fafc;transform:translateY(calc(100% + 160px));transition:transform 0.55s cubic-bezier(0.22,1,0.36,1);">
            <img src="assets/images/hero_knight/hero_09.png" alt="騎士長" style="position:absolute;left:-4px;bottom:calc(100% - 10px);width:112px;height:112px;object-fit:contain;pointer-events:none;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.8));" />
            <div style="font-size:var(--font-h2, 1.12rem);font-weight:900;color:#fde68a;margin-bottom:6px;padding-left:96px;">王國騎士長 · 反攻捷報</div>
            <div style="font-size:1.05rem;line-height:1.5;color:#e2e8f0;">「漂亮！我們成功擊退了微風之境的魔物前哨，王國的反攻正式吹響號角！接下來就靠你帶領部隊一路收復大陸了！」</div>
            <div style="display:flex;justify-content:flex-end;margin-top:10px;">
              <button type="button" id="btn-threes-outro-next" class="cr-btn cr-btn-blue btn-small" style="padding:7px 18px;font-weight:900;">領取戰果</button>
            </div>
          </div>
        `;
        combatOverlay.appendChild(od);
        this.outroDialogueEl = od;
        od.querySelector('#btn-threes-outro-next').addEventListener('click', () => {
          const card = od.querySelector('#threes-outro-dialogue-card');
          if (card) {
            card.style.transition = 'transform 0.22s ease-in';
            card.style.transform = 'translateY(calc(100% + 160px))';
          }
          setTimeout(() => {
            od.style.display = 'none';
            this.openVictorySettlement();
          }, 260);
        });
      }

      if (combatOverlay && !this.monsterDialogueEl) {
        const md = document.createElement('div');
        md.id = 'threes-tut-monster-dialogue';
        md.style.cssText = 'position:absolute;inset:0;background:rgba(2,6,23,0.72);z-index:302;display:none;flex-direction:column;justify-content:flex-end;padding:14px 12px 24px;overflow:hidden;';
        md.innerHTML = `
          <div id="threes-monster-dialogue-card" style="position:relative;overflow:visible;background:#0c162b;border-style:solid;border-width:14px;border-image-source:url('assets/images/ui/ui_panel_9slice.png');border-image-slice:48 fill;border-image-repeat:stretch;padding:10px 12px 8px;color:#f8fafc;transform:translateY(calc(100% + 160px));transition:transform 0.45s cubic-bezier(0.22,1,0.36,1);">
            <img src="assets/images/hero_knight/hero_09.png" alt="騎士長" style="position:absolute;left:-4px;bottom:calc(100% - 10px);width:112px;height:112px;object-fit:contain;pointer-events:none;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.8));" />
            <div style="font-size:var(--font-h2, 1.12rem);font-weight:900;color:#fca5a5;margin-bottom:6px;padding-left:96px;">王國騎士長 · 敵軍現身</div>
            <div style="font-size:1.05rem;line-height:1.5;color:#e2e8f0;">「怪物現身了，讓我們打倒牠們！記住，戰力高於或等於對方才能一舉斬殺！」</div>
            <div style="display:flex;justify-content:flex-end;margin-top:10px;">
              <button type="button" id="btn-threes-monster-go" class="cr-btn cr-btn-blue btn-small" style="padding:7px 18px;font-weight:900;">開始迎戰</button>
            </div>
          </div>
        `;
        combatOverlay.appendChild(md);
        this.monsterDialogueEl = md;
        md.querySelector('#btn-threes-monster-go').addEventListener('click', () => {
          const card = md.querySelector('#threes-monster-dialogue-card');
          if (card) {
            card.style.transition = 'transform 0.2s ease-in';
            card.style.transform = 'translateY(calc(100% + 160px))';
          }
          setTimeout(() => {
            md.style.display = 'none';
            this._monsterSpawning = false;
          }, 220);
        });
      }

      if (combatOverlay && !this.comparePopupEl) {
        const cp = document.createElement('div');
        cp.id = 'threes-tut-compare-popup';
        cp.style.cssText = 'position:absolute;inset:0;background:rgba(2,6,23,0.82);z-index:320;display:none;align-items:center;justify-content:center;padding:10px;';
        cp.innerHTML = `
          <div style="width:94%;max-width:460px;background:#0c162b;border-style:solid;border-width:14px;border-image-source:url('assets/images/ui/ui_panel_9slice.png');border-image-slice:48 fill;border-image-repeat:stretch;padding:10px 8px;color:#f8fafc;">
            <div style="text-align:center;font-size:var(--font-h1, 1.38rem);font-weight:900;color:#fde68a;margin-bottom:10px;">操作小百科：拖動 與 點擊</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;">
              <div style="background:rgba(15,23,42,0.92);border:1.5px solid rgba(56,189,248,0.5);border-radius:10px;padding:8px 6px;display:flex;flex-direction:column;align-items:center;text-align:center;">
                <div style="font-size:var(--font-h2, 1.12rem);font-weight:900;color:#38bdf8;margin-bottom:4px;">拖動（移動方塊）</div>
                <div style="position:relative;width:128px;height:76px;overflow:visible;">
                  <div style="position:absolute;left:8px;right:8px;bottom:10px;height:3px;background:#64748b;border-radius:2px;"></div>
                  <div style="position:absolute;left:18px;bottom:13px;width:28px;height:6px;background:#f59e0b;animation:threesSideBlock 1.8s infinite ease-in-out;"></div>
                  <img src="assets/images/ui/tut_side_hand.png" alt="拖動手勢" style="position:absolute;left:24px;bottom:17px;width:48px;height:42px;object-fit:contain;pointer-events:none;animation:threesSideDrag 1.8s infinite ease-in-out;" />
                </div>
                <div style="font-size:var(--font-body, 0.96rem);line-height:1.42;color:#e2e8f0;margin-top:4px;">壓住螢幕往想要的方向滑過去，方塊就會跟著移動</div>
              </div>
              <div style="background:rgba(15,23,42,0.92);border:1.5px solid rgba(251,191,36,0.55);border-radius:10px;padding:8px 6px;display:flex;flex-direction:column;align-items:center;text-align:center;">
                <div style="font-size:var(--font-h2, 1.12rem);font-weight:900;color:#fbbf24;margin-bottom:4px;">點擊（領取金幣）</div>
                <div style="position:relative;width:128px;height:76px;overflow:visible;">
                  <div style="position:absolute;left:8px;right:8px;bottom:10px;height:3px;background:#64748b;border-radius:2px;"></div>
                  <div style="position:absolute;left:46px;bottom:13px;width:26px;height:6px;background:#fbbf24;border-radius:999px;animation:threesSideCoinPop 1.6s infinite ease-out;"></div>
                  <img src="assets/images/ui/tut_side_hand.png" alt="點擊手勢" style="position:absolute;left:50px;bottom:17px;width:48px;height:42px;object-fit:contain;pointer-events:none;animation:threesSideTap 1.6s infinite ease-in-out;" />
                </div>
                <div style="font-size:var(--font-body, 0.96rem);line-height:1.42;color:#e2e8f0;margin-top:4px;">輕碰金幣後原地直接放開，就能領取金幣</div>
              </div>
            </div>
            <div style="text-align:center;">
              <button type="button" id="btn-threes-compare-close" class="cr-btn cr-btn-blue" style="padding:8px 28px;font-size:var(--font-h2, 1.12rem);font-weight:900;">我知道了</button>
            </div>
          </div>
        `;
        combatOverlay.appendChild(cp);
        this.comparePopupEl = cp;
        cp.querySelector('#btn-threes-compare-close').addEventListener('click', () => {
          cp.style.display = 'none';
          this.consecutiveBlockedMoves = 0;
        });
      }

      if (combatOverlay && !this.victoryModalEl) {
        const vm = document.createElement('div');
        vm.id = 'threes-tut-victory-modal';
        vm.style.cssText = 'position:absolute;inset:0;background:rgba(2,6,23,0.78);z-index:310;display:none;align-items:center;justify-content:center;padding:16px;';
        vm.innerHTML = `
          <div style="position:relative;width:100%;max-width:360px;overflow:visible;background:#0c162b;border-style:solid;border-width:14px;border-image-source:url('assets/images/ui/ui_panel_9slice.png');border-image-slice:48 fill;border-image-repeat:stretch;padding:14px 14px 12px;color:#f8fafc;text-align:center;">
            <img src="assets/images/hero_knight/hero_09.png" alt="騎士長" style="position:absolute;left:-4px;bottom:calc(100% - 14px);width:108px;height:108px;object-fit:contain;pointer-events:none;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.8));" />
            <div style="font-size:var(--font-h1, 1.38rem);font-weight:900;color:#4ade80;margin-bottom:8px;">🎉 教學通關結算</div>
            <div id="threes-victory-stats" style="font-size:var(--font-body, 0.96rem);line-height:1.6;color:#e2e8f0;margin-bottom:14px;"></div>
            <div style="display:flex;justify-content:center;gap:10px;">
              <button type="button" id="btn-threes-vic-replay" class="cr-btn cr-btn-purple btn-small" style="padding:8px 14px;font-weight:800;">再玩一次</button>
              <button type="button" id="btn-threes-vic-done" class="cr-btn cr-btn-blue btn-small" style="padding:8px 18px;font-weight:900;">領取並返回</button>
            </div>
          </div>
        `;
        combatOverlay.appendChild(vm);
        this.victoryModalEl = vm;
        vm.querySelector('#btn-threes-vic-replay').addEventListener('click', () => {
          this.claimVictoryRewards();
          vm.style.display = 'none';
          this.enterBattleSandbox();
        });
        vm.querySelector('#btn-threes-vic-done').addEventListener('click', () => {
          this.claimVictoryRewards();
          vm.style.display = 'none';
          this.abortToTrials();
        });
      }
    }
  }

  bindEvents() {
    if (this._boundEvents || !this.app || !this.app.eventBus) return;
    this._boundEvents = true;

    this.app.eventBus.on(Events.BOARD_CHANGED, (state) => {
      if (!this.isActive || this._handlingMove) return;
      if (!state || typeof state.turnCount !== 'number' || state.turnCount <= this.lastTurnCount) return;
      this.lastTurnCount = state.turnCount;
      this._handlingMove = true;
      const hasSlideAnim = !!(state.moves && state.moves.length > 0);
      setTimeout(() => {
        try {
          if (this.isActive) this.onMoveCompleted(state);
        } finally {
          this._handlingMove = false;
        }
      }, hasSlideAnim ? 195 : 0);
    });

    this.app.eventBus.on(Events.GOLD_CASHED_OUT, () => {
      if (!this.isActive) return;
      if (this.step === 10) {
        if (this._goldHighlightTimer) {
          clearTimeout(this._goldHighlightTimer);
          this._goldHighlightTimer = null;
        }
        this.step = 11;
        this.hideCoinFinger();
        this.clearGoldHighlight();
        this.setupStep11Monsters();
        this.enterStep(11);
        this.renderStepUI();
      }
    });
  }

  launch() {
    this.ensureDOM();
    this.bindEvents();
    const trialsOverlay = document.getElementById('tactical-trials-overlay');
    if (trialsOverlay) trialsOverlay.style.display = 'none';
    this.step = 1;
    if (this.mapIntroEl) {
      this.mapIntroEl.style.display = 'flex';
      const card = this.mapIntroEl.querySelector('#threes-intro-dialogue-card');
      if (card) {
        card.style.transition = 'none';
        card.style.transform = 'translateY(calc(100% + 140px))';
        requestAnimationFrame(() => requestAnimationFrame(() => {
          card.style.transition = 'transform 0.55s cubic-bezier(0.22,1,0.36,1)';
          card.style.transform = 'translateY(0)';
        }));
      }
    }
  }

  abortToTrials() {
    this.isActive = false;
    window.__THREES_TUTORIAL_SANDBOX__ = false;
    if (this.mapIntroEl) this.mapIntroEl.style.display = 'none';
    if (this.topBarEl) this.topBarEl.style.display = 'none';
    if (this.bottomBarEl) this.bottomBarEl.style.display = 'none';
    if (this.introDimEl) this.introDimEl.style.display = 'none';
    if (this.resetDialogueEl) this.resetDialogueEl.style.display = 'none';
    if (this.outroDialogueEl) this.outroDialogueEl.style.display = 'none';
    if (this.victoryModalEl) this.victoryModalEl.style.display = 'none';
    if (this.comparePopupEl) this.comparePopupEl.style.display = 'none';
    this.consecutiveBlockedMoves = 0;
    if (this._introFlyTimer) {
      clearTimeout(this._introFlyTimer);
      this._introFlyTimer = null;
    }
    if (this._idleSlideTimer) {
      clearTimeout(this._idleSlideTimer);
      this._idleSlideTimer = null;
    }
    this.hideCoinFinger();
    const shelf = document.getElementById('combat-preview-shelf');
    if (shelf) shelf.style.removeProperty('display');
    this.clearGoldHighlight();
    if (this.app && this.app.stageManager && this.app.stageManager.isInBattle) {
      this.app.exitCombat();
    } else if (typeof window.openTacticalTrialsModal === 'function') {
      window.openTacticalTrialsModal();
    }
  }

  enterBattleSandbox() {
    const sm = this.app.stageManager;
    if (!sm) return;
    this.ensureDOM();
    this.bindEvents();

    this.isActive = true;
    window.__THREES_TUTORIAL_SANDBOX__ = true;
    this.step = 2; // #2-3 combined as initial 5x5 center entry
    this.stepTurns = 0;
    this.stepMinDisplayUntil = Date.now() + 1200;
    this.resetBannerMsg = '';
    this.lastTurnCount = 0;
    this.hideCoinFinger();

    sm.currentStageConfig = {
      id: 9999,
      chapter: 1,
      name: '新版教學體驗關',
      isPracticePuzzle: true,
      disableRandomSpawn: true,
      presetBoard: [{ r: 2, c: 2, type: TileType.HERO, value: 2 }],
      monsters: [{ value: 4 }, { value: 16 }]
    };
    sm.isInBattle = true;
    sm.isVictory = false;
    sm.isGameOver = false;
    sm.turnCount = 0;
    sm.monstersKilled = 0;
    sm.stageGoldEarned = 0;
    sm.inBattleGold = 0;
    sm.battleStartGold = sm.gold;
    sm.pendingWaves = [];
    sm.history = [];
    if (sm.tutorialManager) sm.tutorialManager.isActive = false;

    sm.board.clear();
    sm.spawner.spawnHero(2, { r: 2, c: 2 });
    sm.nextTilePreview = null;

    this.app.currentCombatStageId = 9999;
    this.app.switchAppState('COMBAT');
    if (this.app.combatOverlay) {
      this.app.combatOverlay.classList.remove('tutorial-mode');
      this.app.combatOverlay.focus();
    }
    if (this.app.tutorialOverlay) this.app.tutorialOverlay.hide();

    const btnHint = document.getElementById('btn-trial-hint');
    const btnRetry = document.getElementById('btn-trial-retry');
    const shelf = document.getElementById('combat-preview-shelf');
    const smartHand = document.getElementById('smart-hint-hand');
    if (btnHint) btnHint.style.display = 'none';
    if (btnRetry) btnRetry.style.display = 'none';
    if (shelf) shelf.style.setProperty('display', 'none', 'important');
    if (smartHand) smartHand.className = 'smart-hint-hand';

    const stageNameEl = document.getElementById('combat-stage-name');
    const turnValEl = document.getElementById('combat-turn-val');
    const monsterValEl = document.getElementById('combat-monsters-val');
    if (stageNameEl) stageNameEl.textContent = '新版教學體驗關';
    if (turnValEl) turnValEl.textContent = '0';
    if (monsterValEl) monsterValEl.textContent = '0';

    if (this.app.viewRenderer) {
      this.app.viewRenderer.setChapterId(1);
      this.app.viewRenderer.setHeroClass(sm.getSelectedCharacter());
      this.app.viewRenderer.renderBoard(sm.board);
    }
    this.app.updateNextPreview(null);
    this.app.updateSkillUI();
    this.app.updateItemCounts();

    if (this.topBarEl) this.topBarEl.style.display = 'flex';
    if (this.bottomBarEl) this.bottomBarEl.style.display = 'flex';
    this.renderStepUI();
    this.playIntroFlyAnimation();
  }

  playIntroFlyAnimation() {
    if (!this.topBarEl || !this.bottomBarEl) return;
    if (this.introDimEl) {
      this.introDimEl.style.display = 'block';
      this.introDimEl.style.opacity = '1';
    }
    this.topBarEl.style.transition = 'none';
    this.bottomBarEl.style.transition = 'none';
    this.topBarEl.style.transform = 'translateY(0)';
    this.bottomBarEl.style.transform = 'translateY(0)';
    void this.topBarEl.offsetHeight;

    // Dynamically hug the upper and lower edges of the central Hero(2) tile
    const heroEl = document.querySelector('#battle-board .tile-hero') || document.getElementById('battle-board');
    if (heroEl) {
      const hRect = heroEl.getBoundingClientRect();
      const tRect = this.topBarEl.getBoundingClientRect();
      const bRect = this.bottomBarEl.getBoundingClientRect();
      const topDy = Math.round((hRect.top - 6) - tRect.bottom);
      const botDy = Math.round((hRect.bottom + 6) - bRect.top);
      this.topBarEl.style.transform = `translateY(${topDy}px)`;
      this.bottomBarEl.style.transform = `translateY(${botDy}px)`;
    } else {
      this.topBarEl.style.transform = 'translateY(155px)';
      this.bottomBarEl.style.transform = 'translateY(-155px)';
    }
    void this.topBarEl.offsetHeight;

    const releaseFly = () => {
      if (this._introFlyTimer) {
        clearTimeout(this._introFlyTimer);
        this._introFlyTimer = null;
      }
      if (combatOverlay) combatOverlay.removeEventListener('pointerdown', releaseFly);
      if (!this.isActive || !this.topBarEl || !this.bottomBarEl) return;
      this.topBarEl.style.transition = 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)';
      this.bottomBarEl.style.transition = 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)';
      this.topBarEl.style.transform = 'translateY(0)';
      this.bottomBarEl.style.transform = 'translateY(0)';
      if (this.introDimEl) {
        this.introDimEl.style.opacity = '0';
        setTimeout(() => {
          if (this.introDimEl) this.introDimEl.style.display = 'none';
        }, 460);
      }
      if (this.step === 2) {
        this.showSlideFinger(2, 2, '滑動');
      }
    };

    const combatOverlay = document.getElementById('combat-overlay');
    if (combatOverlay) combatOverlay.addEventListener('pointerdown', releaseFly, { once: true });
    this._introFlyTimer = setTimeout(releaseFly, 1850);
  }

  getHeroTile() {
    const board = this.app.stageManager.board;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const t = board.getTile(r, c);
        if (t && t.type === TileType.HERO) return t;
      }
    }
    return null;
  }

  getTilesByType(type) {
    const board = this.app.stageManager.board;
    const out = [];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const t = board.getTile(r, c);
        if (t && t.type === type) out.push(t);
      }
    }
    return out;
  }

  spawnOnRandomEmpty(type, value) {
    const sm = this.app.stageManager;
    const empty = sm.board.getEmptyCells();
    if (!empty.length) return false;
    const pos = empty[Math.floor(Math.random() * empty.length)];
    if (type === TileType.EQUIPMENT) sm.spawner.spawnEquipment(value, pos);
    else if (type === TileType.GOLD) sm.spawner.spawnGold(value, pos);
    else if (type === TileType.MONSTER) sm.spawner.spawnMonster(value, pos);
    else if (type === TileType.HERO) sm.spawner.spawnHero(value, pos);
    return true;
  }

  rerenderBoard() {
    const sm = this.app.stageManager;
    if (this.app.viewRenderer) {
      this.app.viewRenderer.renderBoard(sm.board);
    }
    const mEl = document.getElementById('combat-monsters-val');
    if (mEl) mEl.textContent = String(sm.board.getMonsters().length);
  }

  clearGoldHighlight() {
    document.querySelectorAll('.threes-gold-pulse').forEach(el => {
      el.classList.remove('threes-gold-pulse');
      el.style.boxShadow = '';
    });
  }

  isInputBlocked() {
    return !!(
      this._monsterSpawning ||
      (this.comparePopupEl && this.comparePopupEl.style.display === 'flex') ||
      (this.monsterDialogueEl && this.monsterDialogueEl.style.display === 'flex') ||
      (this.resetDialogueEl && this.resetDialogueEl.style.display === 'flex') ||
      (this.outroDialogueEl && this.outroDialogueEl.style.display === 'flex') ||
      (this.victoryModalEl && this.victoryModalEl.style.display === 'flex')
    );
  }

  onValidMoveStarted() {
    this.consecutiveBlockedMoves = 0;
    if (this._idleSlideTimer) {
      clearTimeout(this._idleSlideTimer);
      this._idleSlideTimer = null;
    }
    this.hideCoinFinger();
    if (this.step === 10 && this._pendingCompareAfterReset) {
      this._pendingCompareAfterReset = false;
      setTimeout(() => this.openComparePopup(), 220);
    }
  }

  onBlockedMove() {
    if (this.step !== 10) return;
    this.consecutiveBlockedMoves += 1;
    this.showCoinFinger();
    if (this._pendingCompareAfterReset) {
      this._pendingCompareAfterReset = false;
      this.openComparePopup();
      return;
    }
    if (this.consecutiveBlockedMoves >= 4) {
      this.openComparePopup();
    }
  }

  openComparePopup() {
    if (!this.isActive || this.step !== 10 || !this.comparePopupEl) return;
    this.comparePopupEl.style.display = 'flex';
  }

  hideCoinFinger() {
    if (this._goldHighlightTimer) {
      clearTimeout(this._goldHighlightTimer);
      this._goldHighlightTimer = null;
    }
    if (this.fingerEl) {
      this.fingerEl.classList.remove('slide-mode');
      this.fingerEl.style.display = 'none';
    }
    if (this.fingerLayerEl) this.fingerLayerEl.style.display = 'none';
  }

  scheduleHighlightGoldTiles() {
    if (this._goldHighlightTimer) clearTimeout(this._goldHighlightTimer);
    this._goldHighlightTimer = setTimeout(() => {
      this._goldHighlightTimer = null;
      this.highlightGoldTiles();
    }, 50);
  }

  _positionFingerAt(r, c, labelText, isSlide = false, topPctOffset = 14.5) {
    if (!this.fingerLayerEl || !this.fingerEl) return;
    const boardEl = document.getElementById('battle-board');
    if (boardEl) {
      this.fingerLayerEl.style.left = `${boardEl.offsetLeft}px`;
      this.fingerLayerEl.style.top = `${boardEl.offsetTop}px`;
      this.fingerLayerEl.style.width = `${boardEl.offsetWidth}px`;
      this.fingerLayerEl.style.height = `${boardEl.offsetHeight}px`;

      const cellSize = boardEl.offsetWidth / 5;
      const fingerPx = Math.max(40, Math.round(cellSize * 0.62));
      const labelPx = Math.max(15, Math.round(cellSize * 0.22));
      const fEmoji = this.fingerEl.querySelector('#threes-finger-emoji');
      const fLbl = this.fingerEl.querySelector('#threes-finger-label');
      if (fEmoji) fEmoji.style.fontSize = `${fingerPx}px`;
      if (fLbl) {
        fLbl.textContent = labelText;
        fLbl.style.fontSize = `${labelPx}px`;
      }
    }
    this.fingerEl.classList.toggle('slide-mode', isSlide);
    this.fingerEl.style.left = `${c * 20 + 10}%`;
    this.fingerEl.style.top = `${r * 20 + topPctOffset}%`;
    this.fingerLayerEl.style.display = 'block';
    this.fingerEl.style.display = 'flex';
  }

  showSlideFinger(r, c, label = '滑動') {
    if (!this.isActive) return;
    this._positionFingerAt(r, c, label, true, 12.5);
  }

  showCoinFinger() {
    if (!this.isActive || this.step !== 10 || !this.fingerLayerEl || !this.fingerEl) {
      this.hideCoinFinger();
      return;
    }
    const golds = this.getTilesByType(TileType.GOLD);
    if (!golds.length) {
      this.hideCoinFinger();
      return;
    }
    const target = golds.reduce((a, b) => (b.value > a.value ? b : a), golds[0]);
    this._positionFingerAt(target.r, target.c, '點我領取', false, 14.5);
  }

  getMonsterName(val) {
    const theme = getMonsterThemeByChapter(1, val);
    return (theme && theme.name) ? theme.name : '怪物';
  }

  openOutroStoryDialogue() {
    if (!this.isActive) return;
    if (this.outroDialogueEl) {
      this.outroDialogueEl.style.display = 'flex';
      const card = this.outroDialogueEl.querySelector('#threes-outro-dialogue-card');
      if (card) {
        card.style.transition = 'none';
        card.style.transform = 'translateY(calc(100% + 160px))';
        requestAnimationFrame(() => requestAnimationFrame(() => {
          card.style.transition = 'transform 0.55s cubic-bezier(0.22,1,0.36,1)';
          card.style.transform = 'translateY(0)';
        }));
      }
    } else {
      this.openVictorySettlement();
    }
  }

  openVictorySettlement() {
    if (!this.victoryModalEl || !this.isActive) return;
    const sm = this.app.stageManager;
    const alreadyCleared = localStorage.getItem('threes_tut_first_cleared_v1') === '1';
    const firstClearReward = alreadyCleared ? 0 : 200;
    const battleReward = Math.max(50, (sm && sm.inBattleGold) ? sm.inBattleGold : 50);
    this._pendingRewardTotal = firstClearReward + battleReward;
    this._rewardClaimed = false;

    const statsEl = this.victoryModalEl.querySelector('#threes-victory-stats');
    if (statsEl) {
      statsEl.innerHTML = `
        <div style="margin-bottom:8px;">總滑動回合數：<strong>${sm ? sm.turnCount : 0}</strong> 步</div>
        <div style="background:rgba(15,23,42,0.88);border:1px solid rgba(251,191,36,0.45);border-radius:10px;padding:8px 12px;text-align:left;display:flex;flex-direction:column;gap:5px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="color:#94a3b8;">初次通關獎勵</span>
            <span style="color:${alreadyCleared ? '#4ade80' : '#fbbf24'};font-weight:900;display:inline-flex;align-items:center;gap:4px;">
              ${alreadyCleared ? '已領取' : `<img src="assets/images/ui/icon_gold.png" style="width:15px;height:15px;object-fit:contain;" />+${firstClearReward}`}
            </span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="color:#94a3b8;">戰鬥獎勵</span>
            <span style="color:#fbbf24;font-weight:900;display:inline-flex;align-items:center;gap:4px;">
              <img src="assets/images/ui/icon_gold.png" style="width:15px;height:15px;object-fit:contain;" />+${battleReward}
            </span>
          </div>
          <div style="border-top:1px solid rgba(148,163,184,0.25);padding-top:4px;display:flex;justify-content:space-between;align-items:center;">
            <span style="color:#f8fafc;font-weight:800;">合計獲得</span>
            <span style="color:#fde68a;font-weight:900;font-size:1.08rem;display:inline-flex;align-items:center;gap:4px;">
              <img src="assets/images/ui/icon_gold.png" style="width:17px;height:17px;object-fit:contain;" />+${this._pendingRewardTotal}
            </span>
          </div>
        </div>
      `;
    }
    this.victoryModalEl.style.display = 'flex';
  }

  claimVictoryRewards() {
    if (this._rewardClaimed) return;
    this._rewardClaimed = true;
    localStorage.setItem('threes_tut_first_cleared_v1', '1');
    const sm = this.app.stageManager;
    if (sm) {
      sm.isVictory = true;
      if (this._pendingRewardTotal > 0 && typeof sm.addGold === 'function') {
        sm.addGold(this._pendingRewardTotal);
      }
    }
  }

  triggerPromptShake() {
    [this.topBarEl, this.bottomBarEl].forEach(el => {
      if (!el) return;
      el.classList.remove('threes-tut-shaking');
      void el.offsetWidth;
      el.classList.add('threes-tut-shaking');
    });
  }

  highlightGoldTiles() {
    this.clearGoldHighlight();
    if (!this.isActive || this.step !== 10) {
      this.hideCoinFinger();
      return;
    }
    document.querySelectorAll('#battle-board .tile-gold').forEach(el => {
      el.classList.add('threes-gold-pulse');
      el.style.boxShadow = '0 0 0 3px #fbbf24, 0 0 18px rgba(251,191,36,0.95)';
    });
    this.showCoinFinger();
  }

  openMonsterIntroDialogue() {
    if (!this.isActive) return;
    if (this.monsterDialogueEl) {
      this.monsterDialogueEl.style.display = 'flex';
      const card = this.monsterDialogueEl.querySelector('#threes-monster-dialogue-card');
      if (card) {
        card.style.transition = 'none';
        card.style.transform = 'translateY(calc(100% + 160px))';
        requestAnimationFrame(() => requestAnimationFrame(() => {
          card.style.transition = 'transform 0.45s cubic-bezier(0.22,1,0.36,1)';
          card.style.transform = 'translateY(0)';
        }));
      }
    } else {
      this._monsterSpawning = false;
    }
  }

  setupStep11Monsters() {
    const sm = this.app.stageManager;
    const hero = this.getHeroTile();
    if (hero && hero.value < 8) hero.value = 8;
    this._monsterSpawning = true;

    const plannedSpots = [];
    const usedKeys = new Set();
    const empties = sm.board.getEmptyCells().slice();
    // Shuffle empties deterministically/randomly
    for (let i = empties.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [empties[i], empties[j]] = [empties[j], empties[i]];
    }
    const eqs = this.getTilesByType(TileType.EQUIPMENT).sort((a, b) => a.value - b.value);

    for (const mVal of [4, 16]) {
      let spot = null;
      while (empties.length > 0) {
        const cand = empties.pop();
        const k = `${cand.r},${cand.c}`;
        if (!usedKeys.has(k)) {
          spot = { r: cand.r, c: cand.c, replaceEq: false, mVal };
          usedKeys.add(k);
          break;
        }
      }
      if (!spot) {
        for (const eq of eqs) {
          const k = `${eq.r},${eq.c}`;
          if (!usedKeys.has(k)) {
            spot = { r: eq.r, c: eq.c, replaceEq: true, mVal };
            usedKeys.add(k);
            break;
          }
        }
      }
      if (spot) plannedSpots.push(spot);
    }

    // Phase A1: Red alert pulse on target cells (300ms)
    plannedSpots.forEach(sp => {
      const cellEl = document.querySelector(`#battle-board .grid-cell[data-r="${sp.r}"][data-c="${sp.c}"]`);
      if (cellEl) cellEl.classList.add('threes-monster-alert-cell');
    });

    // Phase A2: Spawn monsters sequentially with Pop-in animation
    plannedSpots.forEach((sp, idx) => {
      setTimeout(() => {
        if (!this.isActive) return;
        if (sp.replaceEq && sm.board.getTile(sp.r, sp.c)) {
          sm.board.removeTile(sp.r, sp.c);
        }
        sm.spawner.spawnMonster(sp.mVal, { r: sp.r, c: sp.c });
        this.rerenderBoard();
        const tileEl = document.querySelector(`#battle-board .grid-cell[data-r="${sp.r}"][data-c="${sp.c}"] .tile-monster`);
        if (tileEl) tileEl.classList.add('threes-monster-popin');
      }, 300 + idx * 220);
    });

    // Phase B: Clear alert & open Knight dialogue
    setTimeout(() => {
      document.querySelectorAll('.threes-monster-alert-cell').forEach(el => el.classList.remove('threes-monster-alert-cell'));
      if (this.isActive) {
        this.openMonsterIntroDialogue();
      } else {
        this._monsterSpawning = false;
      }
    }, 300 + plannedSpots.length * 220 + 260);
  }

  spawnNormalTile() {
    const val = Math.random() < 0.85 ? 2 : 4;
    return this.spawnOnRandomEmpty(TileType.EQUIPMENT, val);
  }

  enterStep(nextStep) {
    this.step = nextStep;
    this.stepTurns = 0;
    this.consecutiveBlockedMoves = 0;
    this._pendingCompareAfterReset = false;
    this.stepMinDisplayUntil = Date.now() + 1200;
    this.resetBannerMsg = '';
    if (nextStep !== 10) this.hideCoinFinger();
  }

  openKnightResetDialogue() {
    this.hideCoinFinger();
    if (this.resetDialogueEl) {
      this.resetDialogueEl.style.display = 'flex';
      const card = this.resetDialogueEl.querySelector('#threes-reset-dialogue-card');
      if (card) {
        card.style.transition = 'none';
        card.style.transform = 'translateY(calc(100% + 140px))';
        requestAnimationFrame(() => requestAnimationFrame(() => {
          card.style.transition = 'transform 0.55s cubic-bezier(0.22,1,0.36,1)';
          card.style.transform = 'translateY(0)';
        }));
      }
    } else {
      this.applyStepPresetReset();
    }
  }

  applyStepPresetReset() {
    const sm = this.app.stageManager;
    const hero = this.getHeroTile();
    const hVal = hero ? hero.value : 2;
    this.stepTurns = 0;
    this._pendingCompareAfterReset = (this.step === 10);
    this.resetBannerMsg = '🛡️ 已重整為本步驟預設位置（保留英雄戰力）';

    sm.board.clear();
    // Place Hero back at center (2,2) preserving its exact value!
    sm.spawner.spawnHero(hVal, { r: 2, c: 2 });

    if (this.step === 7) {
      sm.spawner.spawnEquipment(2, { r: 1, c: 1 });
      sm.spawner.spawnEquipment(2, { r: 1, c: 3 });
      sm.spawner.spawnEquipment(4, { r: 3, c: 3 });
    } else if (this.step === 8) {
      sm.spawner.spawnEquipment(hVal, { r: 2, c: 4 });
      sm.spawner.spawnEquipment(2, { r: 0, c: 0 });
      sm.spawner.spawnEquipment(4, { r: 4, c: 0 });
    } else if (this.step === 9) {
      sm.spawner.spawnGold(4, { r: 1, c: 1 });
      sm.spawner.spawnGold(4, { r: 1, c: 3 });
      sm.spawner.spawnEquipment(2, { r: 4, c: 0 });
      sm.spawner.spawnEquipment(4, { r: 4, c: 4 });
    } else if (this.step === 10) {
      sm.spawner.spawnGold(8, { r: 3, c: 1 });
      sm.spawner.spawnEquipment(2, { r: 0, c: 0 });
      sm.spawner.spawnEquipment(4, { r: 0, c: 4 });
      sm.spawner.spawnEquipment(8, { r: 4, c: 4 });
    } else if (this.step >= 11 && this.step <= 14) {
      if (this.step <= 12) sm.spawner.spawnMonster(4, { r: 2, c: 0 });
      sm.spawner.spawnMonster(16, { r: 0, c: 4 });
      sm.spawner.spawnEquipment(2, { r: 0, c: 0 });
      sm.spawner.spawnEquipment(4, { r: 4, c: 0 });
      sm.spawner.spawnEquipment(hVal < 16 && this.step === 13 ? hVal : 8, { r: 4, c: 4 });
    } else {
      sm.spawner.spawnEquipment(2, { r: 2, c: 4 });
    }

    this.rerenderBoard();
    this.renderStepUI();
    if (this.step === 10) this.scheduleHighlightGoldTiles();
  }

  onMoveCompleted(state) {
    const sm = this.app.stageManager;
    const hero = this.getHeroTile();
    const heroVal = hero ? hero.value : 2;
    const prevStep = this.step;
    this.resetBannerMsg = '';

    // Normal 2048 spawn on EVERY valid move (including Step 10!)
    if (this.step >= 2 && this.step <= 14) {
      this.spawnNormalTile();
    }

    // Check 1.2s minimum display protection: during protection, only spawn normal tile & keep current step text
    if (this.step >= 11 && this.step <= 14 && sm.board.getMonsters().length === 0) {
      this.enterStep(15);
      this.rerenderBoard();
      this.renderStepUI();
      setTimeout(() => this.openOutroStoryDialogue(), 550);
      return;
    }

    if (Date.now() < this.stepMinDisplayUntil) {
      this.rerenderBoard();
      this.renderStepUI();
      if (this.step === 10) this.scheduleHighlightGoldTiles();
      return;
    }

    if (this.step === 2) {
      this.enterStep(4);
    } else if (this.step === 4) {
      this.enterStep(5);
    } else if (this.step === 5) {
      this.enterStep(6);
    } else if (this.step === 6) {
      const eqs = this.getTilesByType(TileType.EQUIPMENT).filter(t => t.value === 2);
      while (eqs.length < 2) {
        if (!this.spawnOnRandomEmpty(TileType.EQUIPMENT, 2)) break;
        eqs.push({});
      }
      this.enterStep(7);
    } else if (this.step === 7) {
      const didGearMerge = !!(state && state.moves && state.moves.some(m => m.eventType === 'gear_fusion'));
      if (didGearMerge) {
        if (!this.getTilesByType(TileType.EQUIPMENT).some(t => t.value === heroVal)) {
          this.spawnOnRandomEmpty(TileType.EQUIPMENT, heroVal);
        }
        this.heroValAtStep8 = heroVal;
        this.enterStep(8);
      }
    } else if (this.step === 8) {
      if (heroVal > this.heroValAtStep8) {
        const golds = this.getTilesByType(TileType.GOLD).filter(t => t.value === 4);
        while (golds.length < 2) {
          if (!this.spawnOnRandomEmpty(TileType.GOLD, 4)) break;
          golds.push({});
        }
        this.enterStep(9);
      } else if (!this.getTilesByType(TileType.EQUIPMENT).some(t => t.value === heroVal)) {
        this.spawnOnRandomEmpty(TileType.EQUIPMENT, heroVal);
      }
    } else if (this.step === 9) {
      const bigGold = this.getTilesByType(TileType.GOLD).some(t => t.value >= 8);
      if (bigGold) {
        this.enterStep(10);
        this.rerenderBoard();
        this.renderStepUI();
        this.scheduleHighlightGoldTiles();
        return;
      } else if (this.getTilesByType(TileType.GOLD).filter(t => t.value === 4).length < 2) {
        this.spawnOnRandomEmpty(TileType.GOLD, 4);
      }
    } else if (this.step === 10) {
      if (this.getTilesByType(TileType.GOLD).length === 0) {
        this.spawnOnRandomEmpty(TileType.GOLD, 8);
      }
      this.scheduleHighlightGoldTiles();
    } else if (this.step === 11) {
      const monsters = sm.board.getMonsters();
      const has4 = monsters.some(m => m.value === 4);
      if (!has4 && monsters.length > 0) {
        if (heroVal < 16 && !this.getTilesByType(TileType.EQUIPMENT).some(t => t.value === heroVal)) {
          this.spawnOnRandomEmpty(TileType.EQUIPMENT, heroVal);
        }
        this.enterStep(heroVal >= 16 ? 14 : 13);
      } else if (monsters.length === 0) {
        this.enterStep(15);
      } else {
        this.enterStep(12);
      }
    } else if (this.step === 12) {
      const monsters = sm.board.getMonsters();
      const has4 = monsters.some(m => m.value === 4);
      if (monsters.length === 0) {
        this.enterStep(15);
      } else if (!has4) {
        if (heroVal < 16 && !this.getTilesByType(TileType.EQUIPMENT).some(t => t.value === heroVal)) {
          this.spawnOnRandomEmpty(TileType.EQUIPMENT, heroVal);
        }
        this.enterStep(heroVal >= 16 ? 14 : 13);
      }
    } else if (this.step === 13) {
      const monsters = sm.board.getMonsters();
      if (monsters.length === 0) {
        this.enterStep(15);
      } else if (heroVal >= 16) {
        this.enterStep(14);
      } else if (!this.getTilesByType(TileType.EQUIPMENT).some(t => t.value === heroVal)) {
        this.spawnOnRandomEmpty(TileType.EQUIPMENT, heroVal);
      }
    } else if (this.step === 14) {
      if (sm.board.getMonsters().length === 0) {
        this.enterStep(15);
      }
    }

    if (this.step >= 11 && this.step <= 14 && sm.board.getMonsters().length === 0) {
      this.enterStep(15);
    }

    this.rerenderBoard();
    this.renderStepUI();

    if (this.step === 15) {
      setTimeout(() => this.openOutroStoryDialogue(), 550);
    }

    if (this.step === prevStep && this.step >= 4 && this.step <= 14) {
      this.stepTurns += 1;
      if (this.stepTurns >= RESET_TURNS || sm.board.getEmptyCells().length === 0) {
        this.openKnightResetDialogue();
        return;
      }
      if (this.stepTurns >= SHAKE_START_TURNS && this.stepTurns % SHAKE_INTERVAL === 0) {
        this.triggerPromptShake();
      }
    }
  }

  renderStepUI() {
    if (!this.topBarEl || !this.bottomBarEl) return;
    const hero = this.getHeroTile();
    const hVal = hero ? hero.value : 2;
    const stepNum = Math.min(this.step, 14);

    const m4Name = this.getMonsterName(4);
    const m16Name = this.getMonsterName(16);

    const copy = {
      2:  { top: `這是你的 <span style="color:#fbbf24">英雄</span>，滑動就能指揮他戰鬥！`, bot: `朝任意方向滑動一次` },
      4:  { top: `英雄會滑到 <span style="color:#38bdf8">撞牆或障礙物</span> 才停下，並在場上補出新方塊`, bot: `再朝任意方向滑動一次` },
      5:  { top: `注意！滑動時場上的 <span style="color:#fbbf24">所有東西</span> 都會一起移動`, bot: `滑動棋盤，觀察全盤一起移動` },
      6:  { top: `每次滑動後，場上都會 <span style="color:#38bdf8">補出新物資</span>`, bot: `繼續滑動以補出更多裝備` },
      7:  { top: `<span style="color:#fbbf24">相同的裝備</span> 撞在一起會升級變強！`, bot: `滑動讓兩把相同裝備相撞合成` },
      8:  { top: `英雄可以穿上 <span style="color:#38bdf8">與自己數字相同</span> 的裝備來升級`, bot: `讓英雄(${hVal}) 穿上同數字裝備(${hVal})` },
      9:  { top: `<span style="color:#fbbf24">金幣方塊</span> 越合越大，每次合成都有額外金幣獎勵！`, bot: `滑動合成兩個金幣方塊` },
      10: { top: `合好的 <span style="color:#fbbf24">金幣方塊</span> 可以直接 <span style="color:#38bdf8">點擊領取</span>！`, bot: `直接點擊發光的金幣方塊領取` },
      11: { top: `出現 <span style="color:#f87171">怪物</span> 了！打倒它們就是這場戰鬥的目標`, bot: `準備迎戰！朝任意安全方向滑動` },
      12: { top: `英雄 ≥ 怪物就能斬殺！但 <span style="color:#fbbf24">攻擊會受傷使戰力減半</span>`, bot: `注意順序！用英雄(${hVal}) 斬殺${m4Name}(4)` },
      13: { top: `戰力減半了！強敵會卡位，<span style="color:#38bdf8">決定攻擊順序</span> 是關鍵策略`, bot: `先穿裝備升到 16 階再挑戰${m16Name}(16)` },
      14: { top: `<span style="color:#fbbf24">打倒所有怪物</span> 即可過關，這就是《2048 RPG》！`, bot: `用 ${hVal} 階英雄打倒最後的${m16Name}(16)` },
      15: { top: `<span style="color:#4ade80">🎉 教學通關！</span> 你已掌握《2048 RPG》全部核心規則！`, bot: `即將進入戰果結算` }
    };

    const cur = copy[this.step] || copy[stepNum];
    const bannerPrefix = this.resetBannerMsg
      ? `<div style="color:#fbbf24;font-size:12px;margin-bottom:2px;">🔄 ${this.resetBannerMsg}</div>`
      : '';
    this.topBarEl.innerHTML = `<span>${bannerPrefix}${cur.top}</span>`;
    const actionEl = document.getElementById('threes-tut-action-txt');
    if (actionEl) actionEl.textContent = cur.bot;
  }
}
