/**
 * new_Xreader - iOS Voice Player v2 (Story 58 ~ 70, v9.25)
 * High-performance mobile voice player optimized for iPadOS 27.2.1 / M4 iPad Pro / iOS Safari WebKit.
 *
 * Consolidated Production Architecture (Combining v9.22 + v9.23 Proven Fixes):
 * 1. One-Shot Silent <audio> Channel Unlock (Solves v9.24 No-Sound & v9.23 Volume-Ducking):
 *    - Plays SILENT_15S_WAV_BASE64 once inside user gesture on play() so iPad Safari routes speech
 *      through the Media channel (ignoring hardware silent switch).
 *    - NEVER runs a 2-second heartbeat timer and NEVER calls silentAudio.play() inside visibilitychange,
 *      completely preventing CoreAudio channel-stealing volume fade-out!
 * 2. Zero `navigator.mediaSession` Bindings (Proven in v9.22):
 *    - Prevents Safari 27.2 from firing the 765ms synthetic `MediaSession [Pause]` callback.
 * 3. Unified `cancel() -> 80ms -> speak()` Play/Pause/Seek Pipeline (Proven in v9.23):
 *    - Eliminates broken `synth.pause()` / `synth.resume()` on Safari 27.2.
 *    - Natural cross-chapter transition (`isContinuousTransition = true`) avoids `cancel()` to keep
 *      continuous chapter-to-chapter playback alive.
 * 4. Instant Foreground Return Auto-Reset:
 *    - Because iPadOS Safari suspends `speechSynthesis` when backgrounded, returning to foreground
 *      cleanly flushes any stalled queue and resets the button to Play (triangle) so one tap resumes
 *      immediately from the exact current sentence.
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
    this.onendWatchdog = null;
    this.lastSpeechActivityTime = 0;
    this.enteredBackgroundTime = 0;

    // Mutex & Generation token
    this.instanceId = 'xreader_iosv2_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    this.playbackToken = 0;
    this.mutexChannel = null;

    // One-shot media channel unlock element
    this.silentAudio = null;
    this.isPiPActive = false;
  }

  get currentSentenceIndex() {
    return this.currentIndex;
  }

  async init() {
    this.clearAnyMediaSessionHandlers();
    this.setupKeepAliveAudio();
    this.loadVoices();
    this.setupVisibilitySync();
    this.setupMutexChannel();
    this.setupLifecycleCleanup();

    eventBus.on('pip:stateChange', ({ active }) => {
      this.isPiPActive = Boolean(active);
      if (this.isPiPActive) {
        this.stopKeepAlive();
        if (this.isPlaying) {
          const tokenAtEnter = this.playbackToken;
          const activityAtEnter = this.lastSpeechActivityTime;
          setTimeout(() => {
            if (!this.isPlaying || !this.isPiPActive || this.playbackToken !== tokenAtEnter) return;
            const isDead = !this.synth || (!this.synth.speaking && !this.synth.pending) || this.synth.paused;
            const noProgressInPiP = this.lastSpeechActivityTime === activityAtEnter;
            logger.info('iOS v2 PiP', `進入 PiP 後語音檢測 (speaking=${this.synth?.speaking}, pending=${this.synth?.pending}, paused=${this.synth?.paused}, noProgress=${noProgressInPiP})`);
            if (isDead || noProgressInPiP) {
              logger.warn('iOS v2 PiP', '偵測到 PiP 轉場中斷或假死，強制乾淨重啟當前句');
              this.play(false);
            }
          }, 300);
        }
      }
    });

    if (this.synth && this.synth.onvoiceschanged !== undefined) {
      this.synth.onvoiceschanged = () => this.loadVoices();
    }
    logger.info('iOS v2 Engine', 'iOS 朗讀引擎 v2 (v9.25 單次媒體解鎖 + 80ms無死鎖重啟定版) 初始化完成');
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
    audio.loop = false;
    audio.volume = 0.01;
    this.silentAudio = audio;
  }

  unlockMediaChannelOnce() {
    if (this.isPiPActive) return;
    if (this.silentAudio && this.silentAudio.paused) {
      try { this.silentAudio.currentTime = 0; } catch (e) {}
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
          this.notifySentenceChange();
          const bgDurationMs = Date.now() - this.enteredBackgroundTime;
          const timeSinceLastActivity = Date.now() - this.lastSpeechActivityTime;
          const isSynthDead = !this.synth || (!this.synth.speaking && !this.synth.pending) || this.synth.paused;

          if (isSynthDead || (bgDurationMs > 2000 && timeSinceLastActivity > 3000)) {
            logger.info('iOS v2 Visibility', `切回前台偵測到背景語音已暫停 (背景 ${bgDurationMs}ms)，自動清理佇列並歸位播放鍵`);
            this.playbackToken++;
            this.clearSeekTimer();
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
    this.clearOnendWatchdog();
  }

  clearOnendWatchdog() {
    if (this.onendWatchdog) {
      clearInterval(this.onendWatchdog);
      this.onendWatchdog = null;
    }
  }

  detachCurrentUtterance() {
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

    const isSynthBusy = Boolean(this.synth && (this.synth.speaking || this.synth.pending || this.synth.paused));
    if (!isSynthBusy) {
      this.isProactiveEvade = false;
      this.detachCurrentUtterance();
      logger.info('iOS v2 Player', `0ms 同步啟動朗讀 (閒置直通 -> 第 ${this.currentIndex + 1}/${this.flatSentences.length} 句)`);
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

    const text = this.flatSentences[this.currentIndex];
    const utterance = new SpeechSynthesisUtterance(text);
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
      this.lastSpeechActivityTime = Date.now();
      this.notifySentenceChange();
    };

    utterance.onstart = () => {
      if (this.playbackToken !== token) return;
      this.lastSpeechActivityTime = Date.now();
      logger.info('iOS v2 Utterance', `onstart 觸發: 第 ${this.currentIndex + 1} 句`);
      triggerStart();
    };
    setTimeout(triggerStart, 200);

    utterance.onend = () => {
      this.clearOnendWatchdog();
      if (typeof window !== 'undefined' && window.__xreaderActiveUtterances) {
        window.__xreaderActiveUtterances.delete(utterance);
      }
      if (this.playbackToken !== token) return;
      if (this.isProactiveEvade || !this.isPlaying) return;
      this.lastSpeechActivityTime = Date.now();
      this.currentIndex++;
      this.speakCurrentSentence(token);
    };

    utterance.onerror = (e) => {
      this.clearOnendWatchdog();
      if (typeof window !== 'undefined' && window.__xreaderActiveUtterances) {
        window.__xreaderActiveUtterances.delete(utterance);
      }
      if (this.playbackToken !== token) return;
      if (this.isProactiveEvade || !this.isPlaying) return;
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      logger.error('iOS v2 Utterance', `朗讀錯誤 (${e ? e.error : 'unknown'}) 於第 ${this.currentIndex + 1} 句，自動推進下一句`);
      this.currentIndex++;
      this.speakCurrentSentence(token);
    };

    this.clearOnendWatchdog();
    const utteranceStartTime = Date.now();
    let idleTicks = 0;
    this.onendWatchdog = setInterval(() => {
      if (!this.isPlaying || this.playbackToken !== token || this.isProactiveEvade) {
        this.clearOnendWatchdog();
        return;
      }
      if (Date.now() - utteranceStartTime < 1200) return;
      const isIdle = this.synth && !this.synth.speaking && !this.synth.pending && !this.synth.paused;
      if (isIdle) {
        idleTicks++;
        if (idleTicks >= 2) {
          this.clearOnendWatchdog();
          logger.warn('iOS v2 Watchdog', `偵測到 Safari 漏觸發 onend（第 ${this.currentIndex + 1} 句），自動推進下一句`);
          this.lastSpeechActivityTime = Date.now();
          this.currentIndex++;
          this.speakCurrentSentence(token);
        }
      } else {
        idleTicks = 0;
      }
    }, 750);

    try {
      this.synth.speak(utterance);
    } catch (err) {
      this.clearOnendWatchdog();
      logger.error('iOS v2 Player', `synth.speak 失敗: ${err}`);
    }
  }

  pause() {
    this.playbackToken++;
    this.clearSeekTimer();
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
