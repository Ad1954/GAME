/**
 * new_Xreader - Picture-in-Picture (PiP) Keep-Alive Module (v9.29)
 * Keeps Safari/WebKit active on iPadOS when switching to Home Screen or other apps,
 * allowing continuous speechSynthesis playback and automatic cross-chapter transitions.
 */

import { eventBus } from '../eventBus.js?v=9.26';
import { logger } from '../core/logger.js?v=9.26';

class PipKeepAlive {
  constructor() {
    this.canvas = null;
    this.ctx = null;
    this.video = null;
    this.stream = null;
    this.drawTimer = null;
    this.isPiPActive = false;

    this.state = {
      bookTitle: 'Xreader',
      chapterTitle: '尚未載入章節',
      sentenceIndex: 0,
      totalSentences: 0,
      isPlaying: false
    };
  }

  isSupported() {
    if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined') return false;
    if (typeof HTMLCanvasElement.prototype.captureStream !== 'function') return false;
    const testVideo = document.createElement('video');
    const hasSafariPiP = typeof testVideo.webkitSetPresentationMode === 'function';
    const hasStandardPiP = Boolean(document.pictureInPictureEnabled && typeof testVideo.requestPictureInPicture === 'function');
    return hasSafariPiP || hasStandardPiP;
  }

  init() {
    if (this.isSupported()) {
      this.ensureElements();
    }

    eventBus.on('audio:sentenceChange', ({ sentenceIndex, totalSentences }) => {
      this.state.sentenceIndex = sentenceIndex;
      this.state.totalSentences = totalSentences;
      if (this.isPiPActive) this.drawFrame();
    });

    eventBus.on('audio:stateChange', ({ isPlaying }) => {
      this.state.isPlaying = isPlaying;
      if (this.isPiPActive) this.drawFrame();
    });
  }

  updateChapterMeta({ bookTitle, chapterTitle, sentenceIndex, totalSentences }) {
    if (bookTitle !== undefined) this.state.bookTitle = bookTitle || 'Xreader';
    if (chapterTitle !== undefined) this.state.chapterTitle = chapterTitle || '閱讀中';
    if (sentenceIndex !== undefined) this.state.sentenceIndex = sentenceIndex;
    if (totalSentences !== undefined) this.state.totalSentences = totalSentences;
    if (this.isPiPActive) this.drawFrame();
  }

  ensureElements() {
    if (this.video && this.canvas) return;

    this.canvas = document.createElement('canvas');
    this.canvas.width = 480;
    this.canvas.height = 220;
    this.ctx = this.canvas.getContext('2d');

    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.loop = true;
    this.video.playsInline = true;
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('webkit-playsinline', '');
    // Keep 1x1 almost-transparent element in DOM so iOS Safari allows PiP
    this.video.style.cssText = 'position:fixed;bottom:0;right:0;width:1px;height:1px;opacity:0.01;pointer-events:none;z-index:-1;';
    document.body.appendChild(this.video);

    this.video.addEventListener('enterpictureinpicture', () => {
      this.isPiPActive = true;
      this.startHeartbeat();
      this.drawFrame();
      eventBus.emit('pip:stateChange', { active: true });
      logger.info('PiP', '已進入小視窗背景聽書模式');
    });

    this.video.addEventListener('leavepictureinpicture', () => {
      this.isPiPActive = false;
      this.stopHeartbeat();
      try { this.video.pause(); } catch (e) {}
      eventBus.emit('pip:stateChange', { active: false });
      logger.info('PiP', '已離開小視窗模式');
    });

    // Safari proprietary presentation mode event fallback
    this.video.addEventListener('webkitpresentationmodechanged', () => {
      const mode = this.video.webkitPresentationMode;
      const active = mode === 'picture-in-picture';
      if (active !== this.isPiPActive) {
        this.isPiPActive = active;
        if (active) {
          this.startHeartbeat();
          this.drawFrame();
          logger.info('PiP', '已進入 Safari 小視窗背景聽書模式');
        } else {
          this.stopHeartbeat();
          try { this.video.pause(); } catch (e) {}
          logger.info('PiP', '已離開 Safari 小視窗模式');
        }
        eventBus.emit('pip:stateChange', { active });
      }
    });

    this.drawFrame();
    this.stream = this.canvas.captureStream(2);
    this.video.srcObject = this.stream;
  }

  drawFrame() {
    if (!this.ctx || !this.canvas) return;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = this.state.isPlaying ? '#38bdf8' : '#64748b';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // Book title
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 22px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(this._truncateText(ctx, `📖 ${this.state.bookTitle}`, w - 48), 24, 48);

    // Chapter title
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(this._truncateText(ctx, this.state.chapterTitle, w - 48), 24, 102);

    // Sentence progress
    const total = this.state.totalSentences || 0;
    const cur = total > 0 ? Math.min(this.state.sentenceIndex + 1, total) : 0;
    const statusLabel = this.state.isPlaying ? '▶ 朗讀中' : '⏸ 已暫停';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '22px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`${statusLabel}  |  第 ${cur} / ${total} 句`, 24, 154);

    // Keep-alive timestamp tick so stream stays active
    const timeStr = new Date().toTimeString().split(' ')[0];
    ctx.fillStyle = '#64748b';
    ctx.font = '16px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`Xreader PiP · ${timeStr}`, 24, 192);
  }

  _truncateText(ctx, text, maxWidth) {
    if (!text) return '';
    if (ctx.measureText(text).width <= maxWidth) return text;
    let out = text;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
      out = out.slice(0, -1);
    }
    return out + '…';
  }

  startHeartbeat() {
    this.stopHeartbeat();
    this.drawTimer = setInterval(() => {
      if (this.isPiPActive) {
        this.drawFrame();
      }
    }, 1000);
  }

  stopHeartbeat() {
    if (this.drawTimer) {
      clearInterval(this.drawTimer);
      this.drawTimer = null;
    }
  }

  toggle() {
    if (!this.isSupported()) {
      eventBus.emit('toast', { message: '此瀏覽器不支援畫中畫小視窗模式' });
      return;
    }

    this.ensureElements();

    if (this.isPiPActive) {
      this.exit();
      return;
    }

    const playPromise = this.video.paused ? this.video.play() : Promise.resolve();
    Promise.resolve(playPromise).then(() => {
      this._requestPiP();
    }).catch(err => {
      logger.warn('PiP', `小視窗啟動失敗: ${err.message}`);
      eventBus.emit('toast', { message: `無法開啟小視窗: ${err.message}` });
    });
  }

  _requestPiP() {
    try {
      if (typeof this.video.webkitSetPresentationMode === 'function') {
        this.video.webkitSetPresentationMode('picture-in-picture');
      } else if (document.pictureInPictureEnabled && typeof this.video.requestPictureInPicture === 'function') {
        this.video.requestPictureInPicture().catch(err => {
          logger.warn('PiP', `requestPictureInPicture 失敗: ${err.message}`);
        });
      }
    } catch (e) {
      logger.warn('PiP', `切換小視窗例外: ${e.message}`);
    }
  }

  exit() {
    try {
      if (typeof this.video?.webkitSetPresentationMode === 'function' && this.video.webkitPresentationMode === 'picture-in-picture') {
        this.video.webkitSetPresentationMode('inline');
      } else if (document.pictureInPictureElement) {
        document.exitPictureInPicture().catch(() => {});
      }
    } catch (e) {}
  }
}

export const pipKeepAlive = new PipKeepAlive();
