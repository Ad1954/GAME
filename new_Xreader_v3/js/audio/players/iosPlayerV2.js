/**
 * new_Xreader - iOS Voice Player v2 (Story 58 ~ 71, v9.26)
 * High-performance mobile voice player optimized for iPadOS 27.2.1 / M4 iPad Pro / iOS Safari WebKit.
 *
 * Built on the v9.25 Stable Core + Two Targeted Enhancements:
 * 1. Explicit `navigator.audioSession.type = 'playback'` (Solves Hardware Silent Switch Muting):
 *    - Sets `navigator.audioSession.type = 'playback'` on init and play() so iPad Safari routes
 *      speech through the Media channel even when the device is in Silent Mode, while keeping
 *      `navigator.mediaSession` completely unbound (preventing the 765ms auto-pause bug) and
 *      using only the one-shot silent <audio> unlock on play() (zero 2s heartbeat conflict).
 * 2. Paragraph-Batch Stream (up to 500 chars / 15 sentences) + `onboundary` Sentence Sync:
 *    - Keeps sentence-level highlighting accurate in foreground via `onboundary` + time fallback,
 *      while testing whether an active medium-length `playback`-typed utterance persists when
 *      switching away or locking the screen.
 *    - Preserves all v9.25 rock-solid `cancel() -> 80ms -> speak()` seek/play/pause & auto-chapter logic.
 */

import { eventBus } from '../../eventBus.js?v=9.26';
import { logger } from '../../core/logger.js?v=9.26';
import { SILENT_15S_WAV_BASE64 } from '../silentAudioData.js?v=9.26';

if (typeof window !== 'undefined' && !window.__xreaderActiveUtterances) {
  window.__xreaderActiveUtterances = new Set();
}

export class IosVoicePlayerV2 {
  constructor() {
    this.synth = window.speechSynthesis;
    this.currentChapter = null;
    this.bookTitle = 'Xreader';
    this.flatSentences = [];
    this.currentIndex = 0;
    this.isPlaying = false;
    this.rate = 1.0;
    this.pitch = 1.0;
    this.voiceName = '';
    this.activeVoice = null;
    this.currentUtterance = null;
    this.isProactiveEvade = false;
    this.isPausedByUser = false;

    this.seekTimer = null;
    this.progressSyncTimer = null;
    this.batchStartTime = 0;
    this.batchOffsets = [];
    this.batchUsedBoundary = false;

    this.lastSpeechActivityTime = 0;
    this.enteredBackgroundTime = 0;

    // Mutex & Generation token
    this.instanceId = 'xreader_iosv2_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    this.playbackToken = 0;
    this.mutexChannel = null;

    // One-shot media channel unlock element
    this.silentAudio = null;
  }

  get currentSentenceIndex() {
    return this.currentIndex;
  }

  async init() {
    this.configureNativeAudioSession();
    this.clearAnyMediaSessionHandlers();
    this.setupKeepAliveAudio();
    this.loadVoices();
    this.setupVisibilitySync();
    this.setupMutexChannel();
    this.setupLifecycleCleanup();

    if (this.synth && this.synth.onvoiceschanged !== undefined) {
      this.synth.onvoiceschanged = () => this.loadVoices();
    }
    logger.info('iOS v2 Engine', 'iOS 朗讀引擎 v2 (v9.26 Playback靜音模式突破 + 500字段落流) 初始化完成');
  }

  configureNativeAudioSession() {
    try {
      if (typeof navigator !== 'undefined' && 'audioSession' in navigator && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch (e) {}
  }

  clearAnyMediaSessionHandlers() {
    try {
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && navigator.mediaSession) {
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
        navigator.mediaSession.setActionHandler('stop', null);
        navigator.mediaSession.setActionHandler('nexttrack', null);
        navigator.mediaSession.setActionHandler('previoustrack', null);
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
      }
    } catch (e) {}
  }

  setupKeepAliveAudio() {
    if (typeof document === 'undefined') return;
    let audio = document.getElementById('ios-keepalive');
    if (!audio) {
      audio = document.createElement('audio');
      audio.id = 'ios-keepalive';
      audio.setAttribute('playsinline', '');
      audio.setAttribute('webkit-playsinline', '');
      audio.style.display = 'none';
      document.body.appendChild(audio);
    }
    audio.src = SILENT_15S_WAV_BASE64;
    audio.loop = true;
    audio.volume = 0.01;
    this.silentAudio = audio;
  }

  unlockMediaChannelOnce() {
    this.configureNativeAudioSession();
    if (this.silentAudio && this.silentAudio.paused) {
      this.silentAudio.play().catch(() => {});
    }
  }

  stopKeepAlive() {
    if (this.silentAudio) {
      try { this.silentAudio.pause(); } catch (e) {}
    }
  }

  setupMutexChannel() {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.mutexChannel = new BroadcastChannel('xreader_audio_mutex');
        this.mutexChannel.onmessage = (event) => {
          if (event.data && event.data.type === 'CLAIM_PLAYBACK') {
            if (event.data.instanceId !== this.instanceId && this.isPlaying) {
              this.stop();
            }
          }
        };
      } catch (e) {}
    }
  }

  setupLifecycleCleanup() {
    const forceCleanup = (e) => {
      if (e && e.persisted) return;
      try {
        this.stop();
      } catch (err) {}
    };

    window.addEventListener('pagehide', (e) => {
      if (!e.persisted) forceCleanup(e);
    });
    window.addEventListener('beforeunload', forceCleanup);
  }

  setupVisibilitySync() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.enteredBackgroundTime = Date.now();
        if (this.isPlaying) {
          logger.info('iOS v2 Background', `頁面進入背景/切換分頁 (停於第 ${this.currentIndex + 1} 句)`);
        }
      } else {
        if (this.isPlaying) {
          this.checkTimeBasedProgress();
          this.notifySentenceChange();
          const bgDurationMs = Date.now() - this.enteredBackgroundTime;
          const timeSinceLastActivity = Date.now() - this.lastSpeechActivityTime;
          const isSynthDead = !this.synth || (!this.synth.speaking && !this.synth.pending) || this.synth.paused;

          if (isSynthDead || (bgDurationMs > 2000 && timeSinceLastActivity > 3000)) {
            logger.info('iOS v2 Visibility', `切回前台偵測到背景語音已暫停 (背景 ${bgDurationMs}ms)，自動清理佇列並歸位播放鍵`);
            this.playbackToken++;
            this.clearSeekTimer();
            this.stopProgressTimer();
            this.detachCurrentUtterance();
            this.isPlaying = false;
            this.isPausedByUser = true;
            this.isProactiveEvade = true;
            try { this.synth.cancel(); } catch (e) {}
            setTimeout(() => { this.isProactiveEvade = false; }, 70);
            this.stopKeepAlive();
            this.notifyStateChange();
          }
        }
      }
    });
  }

  loadVoices() {
    const allVoices = this.synth ? this.synth.getVoices() : [];
    if (this.voiceName) {
      this.activeVoice = allVoices.find(v => v.name === this.voiceName) || null;
    }
    return allVoices;
  }

  clearSeekTimer() {
    if (this.seekTimer) {
      clearTimeout(this.seekTimer);
      this.seekTimer = null;
    }
  }

  stopProgressTimer() {
    if (this.progressSyncTimer) {
      clearInterval(this.progressSyncTimer);
      this.progressSyncTimer = null;
    }
  }

  detachCurrentUtterance() {
    this.stopProgressTimer();
    if (window.__xreaderActiveUtterances) {
      window.__xreaderActiveUtterances.forEach(u => {
        u.onstart = null;
        u.onend = null;
        u.onerror = null;
        u.onboundary = null;
      });
      window.__xreaderActiveUtterances.clear();
    }
    if (this.currentUtterance) {
      this.currentUtterance.onstart = null;
      this.currentUtterance.onend = null;
      this.currentUtterance.onerror = null;
      this.currentUtterance.onboundary = null;
      this.currentUtterance = null;
    }
    if (typeof window !== 'undefined') {
      window.__xreaderCurrentUtterance = null;
    }
  }

  togglePlayPause() {
    if (this.isPlaying) {
      const timeSinceLastActivity = Date.now() - this.lastSpeechActivityTime;
      const isActuallyAlive = this.synth && (this.synth.speaking || this.synth.pending) && !this.synth.paused && timeSinceLastActivity < 8000;
      if (!isActuallyAlive) {
        logger.info('iOS v2 SelfHeal', '偵測到語音佇列停滯，直接觸發 80ms 乾淨重啟朗讀');
        this.play(false);
        return;
      }
      this.pause();
    } else {
      this.play(false);
    }
  }

  loadChapter(chapter, startSentenceIndex = 0, bookTitle = 'Xreader', isContinuousTransition = false) {
    this.playbackToken++;
    this.clearSeekTimer();
    this.detachCurrentUtterance();
    this.isPausedByUser = false;

    if (isContinuousTransition) {
      this.isProactiveEvade = false;
    } else {
      this.isProactiveEvade = true;
      try { this.synth.cancel(); } catch (e) {}
      setTimeout(() => { this.isProactiveEvade = false; }, 70);
    }

    this.currentChapter = chapter;
    this.bookTitle = bookTitle;
    this.flatSentences = [];

    if (chapter && chapter.paragraphs) {
      chapter.paragraphs.forEach(p => {
        (p.sentences || []).forEach(s => {
          const text = (typeof s === 'object' && s !== null && s.text !== undefined) ? s.text : String(s);
          if (text && text.trim()) this.flatSentences.push(text.trim());
        });
      });
    }

    this.currentIndex = Math.max(0, Math.min(startSentenceIndex, Math.max(0, this.flatSentences.length - 1)));
    logger.info('iOS v2 Player', `載入章節「${chapter ? chapter.title : ''}」(共 ${this.flatSentences.length} 句, 起始句: ${this.currentIndex + 1}, 自動跨章=${isContinuousTransition})`);
    this.notifySentenceChange();
  }

  play(isContinuousTransition = false) {
    if (!this.currentChapter || this.flatSentences.length === 0) {
      logger.warn('iOS v2 Player', 'play() 略過: 無章節或句子長度為 0');
      return;
    }

    if (this.mutexChannel) {
      try {
        this.mutexChannel.postMessage({ type: 'CLAIM_PLAYBACK', instanceId: this.instanceId });
      } catch (e) {}
    }

    const token = ++this.playbackToken;
    this.clearSeekTimer();
    this.isPausedByUser = false;
    this.isPlaying = true;
    this.lastSpeechActivityTime = Date.now();
    this.unlockMediaChannelOnce();
    this.notifyStateChange();

    if (isContinuousTransition) {
      this.isProactiveEvade = false;
      logger.info('iOS v2 Player', `自動跨章無縫朗讀 (第 ${this.currentIndex + 1}/${this.flatSentences.length} 句)`);
      this.speakCurrentSentence(token);
      return;
    }

    this.isProactiveEvade = true;
    this.detachCurrentUtterance();
    try {
      this.synth.cancel();
    } catch (e) {}

    logger.info('iOS v2 Player', `啟動朗讀 (80ms 乾淨佇列重啟 -> 第 ${this.currentIndex + 1}/${this.flatSentences.length} 句)`);
    this.seekTimer = setTimeout(() => {
      this.isProactiveEvade = false;
      if (this.playbackToken !== token || !this.isPlaying) return;
      this.speakCurrentSentence(token);
    }, 80);
  }

  /**
   * Speaks a paragraph-sized batch (up to 500 chars / 15 sentences) at a time,
   * tracking individual sentence highlights via `onboundary` + time-based fallback.
   */
  speakCurrentSentence(token = this.playbackToken) {
    if (!this.isPlaying || this.playbackToken !== token) return;

    if (this.currentIndex >= this.flatSentences.length) {
      logger.info('iOS v2 Player', `本章全數朗讀完成 (共 ${this.flatSentences.length} 句)，無縫跨下一章`);
      eventBus.emit('audio:chapterEnd', {
        chapterIndex: this.currentChapter ? this.currentChapter.index : 0,
        isAutoTransition: true
      });
      return;
    }

    this.detachCurrentUtterance();

    const MAX_CHARS = 500;
    const MAX_SENTENCES = 15;
    const startIdx = this.currentIndex;
    let endIdx = startIdx;
    let combinedText = '';
    this.batchOffsets = [];
    this.batchUsedBoundary = false;

    for (let i = startIdx; i < this.flatSentences.length && (i - startIdx) < MAX_SENTENCES; i++) {
      const s = this.flatSentences[i] || '';
      if (combinedText.length > 0 && (combinedText.length + s.length) > MAX_CHARS) {
        break;
      }
      this.batchOffsets.push({
        sentenceIndex: i,
        startChar: combinedText.length
      });
      combinedText += s + '  ';
      endIdx = i + 1;
    }

    const utterance = new SpeechSynthesisUtterance(combinedText);
    utterance.lang = 'zh-TW';
    utterance.rate = Math.min(Math.max(this.rate, 0.5), 2.5);
    utterance.pitch = this.pitch;

    if (this.activeVoice) {
      utterance.voice = this.activeVoice;
    } else {
      try {
        const voices = this.synth.getVoices();
        const zhVoice = voices.find(v => v.lang && (v.lang.includes('zh') || v.lang.includes('cmn')));
        if (zhVoice) {
          this.activeVoice = zhVoice;
          utterance.voice = zhVoice;
        }
      } catch (e) {}
    }

    this.currentUtterance = utterance;
    if (typeof window !== 'undefined') {
      window.__xreaderCurrentUtterance = utterance;
      if (window.__xreaderActiveUtterances) {
        window.__xreaderActiveUtterances.add(utterance);
      }
    }

    let hasTriggeredStart = false;
    const triggerStart = () => {
      if (this.playbackToken !== token) return;
      if (hasTriggeredStart || this.isProactiveEvade || !this.isPlaying) return;
      hasTriggeredStart = true;
      this.batchStartTime = Date.now();
      this.lastSpeechActivityTime = Date.now();
      this.notifySentenceChange();
      this.startProgressTimer(token);
    };

    utterance.onstart = () => {
      if (this.playbackToken !== token) return;
      this.lastSpeechActivityTime = Date.now();
      logger.info('iOS v2 Utterance', `onstart 觸發: 第 ${startIdx + 1}${endIdx - startIdx > 1 ? '~' + endIdx : ''} 句 (${combinedText.length}字)`);
      triggerStart();
    };
    setTimeout(triggerStart, 200);

    utterance.onboundary = (e) => {
      if (this.playbackToken !== token || !this.isPlaying || this.isProactiveEvade) return;
      this.lastSpeechActivityTime = Date.now();
      this.batchUsedBoundary = true;
      if (typeof e.charIndex === 'number') {
        for (let j = this.batchOffsets.length - 1; j >= 0; j--) {
          if (e.charIndex >= this.batchOffsets[j].startChar) {
            if (this.batchOffsets[j].sentenceIndex !== this.currentIndex) {
              this.currentIndex = this.batchOffsets[j].sentenceIndex;
              this.notifySentenceChange();
            }
            break;
          }
        }
      }
    };

    utterance.onend = () => {
      this.stopProgressTimer();
      if (typeof window !== 'undefined' && window.__xreaderActiveUtterances) {
        window.__xreaderActiveUtterances.delete(utterance);
      }
      if (this.playbackToken !== token) return;
      if (this.isProactiveEvade || !this.isPlaying) return;
      this.lastSpeechActivityTime = Date.now();
      this.currentIndex = endIdx;
      this.speakCurrentSentence(token);
    };

    utterance.onerror = (e) => {
      this.stopProgressTimer();
      if (typeof window !== 'undefined' && window.__xreaderActiveUtterances) {
        window.__xreaderActiveUtterances.delete(utterance);
      }
      if (this.playbackToken !== token) return;
      if (this.isProactiveEvade || !this.isPlaying) return;
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      logger.error('iOS v2 Utterance', `朗讀錯誤 (${e ? e.error : 'unknown'}) 於第 ${this.currentIndex + 1} 句，自動推進下一句`);
      this.currentIndex = endIdx;
      this.speakCurrentSentence(token);
    };

    try {
      this.batchStartTime = Date.now();
      this.synth.speak(utterance);
    } catch (err) {
      logger.error('iOS v2 Player', `synth.speak 失敗: ${err}`);
    }
  }

  startProgressTimer(token) {
    this.stopProgressTimer();
    this.progressSyncTimer = setInterval(() => {
      if (this.playbackToken !== token || !this.isPlaying || this.isPausedByUser) {
        this.stopProgressTimer();
        return;
      }
      if (!this.batchUsedBoundary) {
        this.checkTimeBasedProgress();
      }
    }, 450);
  }

  checkTimeBasedProgress() {
    if (this.batchUsedBoundary || !this.batchStartTime || this.batchOffsets.length <= 1) return;
    const elapsedSec = (Date.now() - this.batchStartTime) / 1000;
    const charsPerSec = 4.3 * Math.max(this.rate, 0.5);
    const estPos = Math.floor(elapsedSec * charsPerSec);
    for (let j = this.batchOffsets.length - 1; j >= 0; j--) {
      if (estPos >= this.batchOffsets[j].startChar) {
        if (this.batchOffsets[j].sentenceIndex !== this.currentIndex) {
          this.currentIndex = this.batchOffsets[j].sentenceIndex;
          this.notifySentenceChange();
        }
        break;
      }
    }
  }

  pause() {
    this.playbackToken++;
    this.clearSeekTimer();
    this.stopProgressTimer();
    this.isPlaying = false;
    this.isPausedByUser = true;
    this.isProactiveEvade = true;
    logger.info('iOS v2 Player', `使用者手動暫停 (已乾淨清空佇列並停於第 ${this.currentIndex + 1} 句)`);

    this.detachCurrentUtterance();
    try {
      this.synth.cancel();
    } catch (e) {}
    setTimeout(() => { this.isProactiveEvade = false; }, 70);

    this.stopKeepAlive();
    this.notifyStateChange();
  }

  stop() {
    this.playbackToken++;
    this.clearSeekTimer();
    this.stopProgressTimer();
    this.isPlaying = false;
    this.isPausedByUser = false;
    this.isProactiveEvade = true;

    this.detachCurrentUtterance();
    try { this.synth.cancel(); } catch (e) {}
    setTimeout(() => { this.isProactiveEvade = false; }, 80);

    this.stopKeepAlive();
    this.notifyStateChange();
  }

  seekSentence(sentenceIndex) {
    const token = ++this.playbackToken;
    this.clearSeekTimer();
    this.stopProgressTimer();
    const wasPlaying = this.isPlaying;
    this.isProactiveEvade = true;
    this.isPausedByUser = false;

    this.detachCurrentUtterance();
    try {
      this.synth.cancel();
    } catch (e) {}

    this.currentIndex = Math.max(0, Math.min(sentenceIndex, Math.max(0, this.flatSentences.length - 1)));
    this.notifySentenceChange();

    this.seekTimer = setTimeout(() => {
      this.isProactiveEvade = false;
      if (this.playbackToken !== token) return;
      if (wasPlaying) {
        this.isPlaying = true;
        this.lastSpeechActivityTime = Date.now();
        this.unlockMediaChannelOnce();
        logger.info('iOS v2 Player', `手動切換至第 ${this.currentIndex + 1} 句，啟動朗讀`);
        this.speakCurrentSentence(token);
      }
    }, 80);
  }

  setRate(rate) {
    const token = ++this.playbackToken;
    this.clearSeekTimer();
    this.stopProgressTimer();
    const wasPlaying = this.isPlaying;
    this.isProactiveEvade = true;
    this.isPausedByUser = false;
    this.rate = rate;

    this.detachCurrentUtterance();
    try {
      this.synth.cancel();
    } catch (e) {}

    this.seekTimer = setTimeout(() => {
      this.isProactiveEvade = false;
      if (this.playbackToken !== token) return;
      if (wasPlaying) {
        this.isPlaying = true;
        this.lastSpeechActivityTime = Date.now();
        logger.info('iOS v2 Player', `調整語速至 ${rate}x (第 ${this.currentIndex + 1} 句)`);
        this.speakCurrentSentence(token);
      }
    }, 80);
  }

  setVoice(voiceName) {
    this.voiceName = voiceName;
    const voices = this.synth ? this.synth.getVoices() : [];
    this.activeVoice = voices.find(v => v.name === voiceName) || null;
  }

  setPitch(pitch) {
    this.pitch = pitch;
  }

  notifySentenceChange() {
    eventBus.emit('audio:sentenceChange', {
      sentenceIndex: this.currentIndex,
      totalSentences: this.flatSentences.length,
      text: this.flatSentences[this.currentIndex] || '',
      chapterIndex: this.currentChapter ? this.currentChapter.index : 0
    });
  }

  notifyStateChange() {
    eventBus.emit('audio:stateChange', {
      isPlaying: this.isPlaying
    });
  }
}
