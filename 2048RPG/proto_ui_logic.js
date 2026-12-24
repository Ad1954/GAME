// proto_ui_logic.js: Real Metagame UI Logic & Event Handlers (C-STORY-139 / C-STORY-140)







(function(window) {



  'use strict';

  function _getEdProfile() {
    return (window.__RPG_EDITION_PROFILE__) || {};
  }
  function _edKey(baseKey) {
    return (_getEdProfile().storagePrefix || '') + baseKey;
  }
  function _edGet(baseKey) {
    try {
      var scoped = _edKey(baseKey);
      var val = localStorage.getItem(scoped);
      if (val !== null) return val;
      if (_getEdProfile().edition !== 'v4_threes' && scoped !== baseKey) {
        return localStorage.getItem(baseKey);
      }
    } catch (e) {}
    return null;
  }
  function _edSet(baseKey, value) {
    try { localStorage.setItem(_edKey(baseKey), value); } catch (e) {}
  }
  function _edRemove(baseKey) {
    try {
      var scoped = _edKey(baseKey);
      localStorage.removeItem(scoped);
      if (_getEdProfile().edition !== 'v4_threes' && scoped !== baseKey) {
        localStorage.removeItem(baseKey);
      }
    } catch (e) {}
  }







  // ----------------------------------------------------



  // I18N DICTIONARY



  // ----------------------------------------------------



  const I18N_DICT = {



    'zh-TW': {



      nav_shop: '商店', nav_camp: '軍備', nav_adventure: '冒險', nav_gear: '裝備', nav_compendium: '圖鑑',



      btn_deploy: '⚔️ 出擊！', btn_stage_deploy: '⚔️ 出擊',



      stage_minions_title: '登場魔物', stage_gears_title: '物資', stage_first_gold_title: '初次通關獎勵：'



    },



    'zh-CN': {



      nav_shop: '商店', nav_camp: '军备', nav_adventure: '冒险', nav_gear: '装备', nav_compendium: '图鉴',



      btn_deploy: '⚔️ 出击！', btn_stage_deploy: '⚔️ 出击',



      stage_minions_title: '其他魔物：', stage_gears_title: '场景资源：', stage_first_gold_title: '🪙 初次通关奖励：'



    },



    'en': {



      nav_shop: 'Shop', nav_camp: 'Camp', nav_adventure: 'Adventure', nav_gear: 'Gear', nav_compendium: 'Index',



      btn_deploy: '⚔️ Battle!', btn_stage_deploy: '⚔️ Battle',



      stage_minions_title: 'Other Monsters:', stage_gears_title: 'Resources:', stage_first_gold_title: '🪙 First Clear Gold:'



    },



    'ja': {



      nav_shop: 'ショップ', nav_camp: '軍備', nav_adventure: '冒険', nav_gear: '装備', nav_compendium: '図鑑',



      btn_deploy: '⚔️ 出撃！', btn_stage_deploy: '⚔️ 出撃',



      stage_minions_title: '他の魔物：', stage_gears_title: 'マップ資源：', stage_first_gold_title: '🪙 初クリア報酬：'



    }



  };







  let currentLang = localStorage.getItem('rpg_2048_lang') || 'zh-TW';







  function t(key, fallback = '') {



    const dict = I18N_DICT[currentLang] || I18N_DICT['zh-TW'];



    return dict[key] || fallback || key;



  }







  function setLanguage(lang) {



    if (!I18N_DICT[lang]) return;



    currentLang = lang;



    localStorage.setItem('rpg_2048_lang', lang);



    document.querySelectorAll('[data-i18n]').forEach(el => {



      const k = el.getAttribute('data-i18n');



      if (k && t(k)) el.textContent = t(k);



    });



  }







  // ----------------------------------------------------



  // REAL APP STATE & CACHE



  // ----------------------------------------------------



  window.currentSelectedStage = undefined;



  window.currentHeroModalKey = 'warrior';



  window.currentCompTab = 'monsters';







  // Helper functions for Clay Art Assets



  function getActiveHeroClass() {
    if (window.appRouter && window.appRouter.stageManager && typeof window.appRouter.stageManager.getSelectedCharacter === 'function') {
      return window.appRouter.stageManager.getSelectedCharacter();
    }
    return 'warrior';
  }

  function getEquipImg(val) {
    const v = Number(val) || 2;
    const cls = getActiveHeroClass();
    if (window.appRouter && typeof window.appRouter.getEquipmentImagePath === 'function') {
      const p = window.appRouter.getEquipmentImagePath(v, 'style_e_clay', cls);
      if (p) return p;
    }
    const tier = Math.max(1, Math.min(16, Math.round(Math.log2(v))));
    const pad = String(tier).padStart(2, '0');
    return `assets/images/equipment_clay/equip_${pad}.png`;
  }

  // C-STORY-164: Dynamically resolve hero artwork corresponding to equipped gear power
  function getHeroImg(val, classOverride = null) {
    const v = Number(val) || 2;
    const cls = classOverride || getActiveHeroClass();
    if (window.appRouter && typeof window.appRouter.getHeroImagePath === 'function') {
      const p = window.appRouter.getHeroImagePath(v, 'style_e_clay', cls);
      if (p) return p;
    }
    const tier = Math.max(1, Math.min(19, Math.round(Math.log2(v))));
    const pad = String(tier).padStart(2, '0');
    return `assets/images/hero_knight/hero_${pad}.png`;
  }







  // C-STORY-164: Dynamically sync hero portrait, tier badge and battle posture across all loadout UI



  function syncEquippedHeroVisuals(equipped) {



    if (!window.appRouter) return;



    if (equipped === undefined) {



      equipped = window.appRouter.getEquippedGear();



    }



    const v = (equipped && (equipped.value || equipped.val)) ? (equipped.value || equipped.val) : 2;



    const tier = Math.max(1, Math.min(17, Math.round(Math.log2(v))));



    const heroImgSrc = getHeroImg(v);



    const heroThemes = window.appRouter.HERO_THEMES || {};



    const postureName = (heroThemes[v] && heroThemes[v].name) ? heroThemes[v].name : '初階英雄';







    // 1. Update deploy-hero-img in active deployment box



    const deployHeroImg = document.getElementById('deploy-hero-img');



    if (deployHeroImg) {



      deployHeroImg.src = heroImgSrc;



      deployHeroImg.alt = `Hero Tier ${tier} (${v})`;



    }







    // 2. Update warrior, merchant, and archer avatars in hero roster grid (C-STORY-170)
    const avatarWarrior = document.getElementById('avatar-warrior');
    if (avatarWarrior) {
      avatarWarrior.src = getHeroImg(v, 'warrior');
    }
    const avatarMerchant = document.getElementById('avatar-merchant');
    if (avatarMerchant) {
      avatarMerchant.src = getHeroImg(v, 'merchant');
    }
    const avatarArcher = document.getElementById('avatar-archer');
    if (avatarArcher) {
      avatarArcher.src = getHeroImg(v, 'archer');
    }







    // 3. Update hero detail modal



    const modalHeroPortrait = document.getElementById('modal-hero-portrait');



    const modalHeroTier = document.getElementById('modal-hero-tier-label');



    const modalHeroPosture = document.getElementById('modal-hero-posture-label');



    if (modalHeroPortrait) modalHeroPortrait.src = heroImgSrc;



    if (modalHeroTier) modalHeroTier.textContent = `Tier ${tier} (戰力 ${v})`;



    if (modalHeroPosture) modalHeroPosture.textContent = `✦ ${postureName}戰鬥姿態`;



  }







  function getMonsterImg(val, ch = 1) {



    const v = Number(val) || 2;



    const c = Math.max(1, Math.min(3, Number(ch) || 1));



    const padVal = String(v).padStart(2, '0');



    const padCh = String(c).padStart(2, '0');



    return `assets/images/monsters_clay/monster_ch${padCh}_${padVal}.png`;



  }











  // ----------------------------------------------------



  // NAVIGATION & TAB SWITCHING



  // ----------------------------------------------------



  function switchMainTab(tabId) {
    if (window.appRouter && window.appRouter.stageManager) {
      const sm = window.appRouter.stageManager;
      if (tabId === 'camp' && typeof sm.isArmoryUnlocked === 'function' && !sm.isArmoryUnlocked()) {
        showGamePopup('🔒 通關「訓練 T5」後解鎖軍備！（完成 Stage 0 選擇跳過訓練區亦可直接解鎖）', '🔒 功能尚未解鎖');
        return;
      }
      if (tabId === 'gear' && typeof sm.isGearUnlocked === 'function' && !sm.isGearUnlocked()) {
        const msg = sm.isArmoryUnlocked()
          ? '🔒 請先至【⛺ 軍備】完成強化與十連抽教學後解鎖裝備！'
          : '🔒 通關「訓練 T5」（並完成軍備十連抽教學）後解鎖裝備！';
        showGamePopup(msg, '🔒 功能尚未解鎖');
        return;
      }
    }



    document.querySelectorAll('.coin-spend-vfx-container').forEach(el => el.remove());



    document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));



    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));







    const view = document.getElementById(`view-${tabId}`);



    if (view) view.classList.add('active');







    const navItems = document.querySelectorAll('.nav-item');



    const tabMap = { 'shop': 0, 'camp': 1, 'adventure': 2, 'gear': 3, 'compendium': 4 };



    const idx = tabMap[tabId];



    if (idx !== undefined && navItems[idx]) {



      navItems[idx].classList.add('active');



    }







    if (window.appRouter && window.appRouter.audio) {



      window.appRouter.audio.playClick();



    }







    if (tabId === 'shop') syncShopDisplay();



    if (tabId === 'adventure') renderAdventureStage();



    if (tabId === 'gear') {
      renderGearInventory();
      renderHeroCards();
      if (window.appRouter && window.appRouter.stageManager && !window.appRouter.stageManager.armoryIntroGuided) {
        if (armoryGuideStep === 3) {
          startArmoryGuideStep(4);
        }
      }
    }

    if (tabId === 'camp') {
      renderCampUpgrades();
      if (window.appRouter && window.appRouter.stageManager) {
        const sm = window.appRouter.stageManager;
        if (!sm.armoryIntroGuided && !armoryManualReplayMode) {
          if (armoryGuideStep === 0) {
            // Case C: Skipped training and tapped Armory manually before Stage 5
            startArmoryGuideStep('camp_intro');
          } else if (armoryGuideStep === 'go_camp') {
            startArmoryGuideStep(1);
          }
        } else if (sm.armoryIntroGuided && sm.baseTier === 5 && !sm.forgeBreakthroughGuided) {
          openForgeBreakthroughGuide();
        }
      }
    }



    if (tabId === 'compendium') renderCompendiumView();



  }







  function switchGearSubTab(tab) {



    document.querySelectorAll('.sub-tab-btn').forEach(b => b.classList.remove('active'));



    document.querySelectorAll('.sub-view').forEach(v => v.classList.remove('active'));







    const btn = document.getElementById(`btn-sub-${tab}`);



    const view = document.getElementById(`subview-${tab}`);



    if (btn) btn.classList.add('active');
    if (tab === 'developer' && typeof window.syncDevDateDisplay === 'function') {
      window.syncDevDateDisplay();
    }



    if (view) view.classList.add('active');







    if (tab === 'gear') renderGearInventory();



    if (tab === 'hero') renderHeroCards();



  }







  // ----------------------------------------------------



  // ADVENTURE & STAGE NAVIGATION



  // ----------------------------------------------------



  function getMaxUnlocked() {



    if (!window.appRouter || !window.appRouter.stageManager) return 1;



    return window.appRouter.stageManager.unlockedStageId || window.appRouter.stageManager.maxUnlockedStage || 1;



  }







  function isTutorialCompleted() {



    if (!window.appRouter || !window.appRouter.stageManager || !window.appRouter.stageManager.tutorialManager) return true;



    return window.appRouter.stageManager.tutorialManager.isCompleted;



  }







  function getStageConfigById(stageId) {



    if (stageId === 0) {



      return (window.appRouter && window.appRouter.STAGE_0_CONFIG) ? window.appRouter.STAGE_0_CONFIG : {



        id: 0, chapter: 0, name: '第 0 關：王國勇者試煉 (教學)', subtitle: '皇家訓練營',



        desc: '皇家騎士團教官親授！學習裝備合成、魔物討伐、金幣兌現與戰力法則！',



        recPower: 2, recTechTier: 1, rewardGold: 50, monsters: [4, 8], starterEquipment: [2, 2], icon: '🎓'



      };



    }



    if (typeof stageId === 'string' && stageId.startsWith('T')) {
      const tList = (window.appRouter && window.appRouter.BEGINNER_TRAINING_STAGES) ? window.appRouter.BEGINNER_TRAINING_STAGES : [];
      return tList.find(s => s.id === stageId) || null;
    }

    const configs = (window.appRouter && window.appRouter.STAGE_CONFIGS) ? window.appRouter.STAGE_CONFIGS : [];



    return configs.find(s => s.id === stageId) || null;



  }







  function getMonsterThemeInfo(chapterId, val) {



    if (window.appRouter && typeof window.appRouter.getMonsterThemeByChapter === 'function') {



      return window.appRouter.getMonsterThemeByChapter(chapterId, val);



    }



    return { name: '魔物', badge: '👾', bg: '#4c0519', text: '#fecdd3', border: '#e11d48' };



  }







  function getEquipThemeInfo(val) {



    if (window.appRouter && window.appRouter.EQUIPMENT_THEMES && window.appRouter.EQUIPMENT_THEMES[val]) {



      return window.appRouter.EQUIPMENT_THEMES[val];



    }



    return { name: '裝備', badge: '⚔️', bg: '#78350f', text: '#fef3c7', border: '#b45309' };



  }







  function createCombatStyleTileCard(type, val, chapterId, isBoss = false) {



    const cell = document.createElement('div');



    cell.className = 'stage-detail-tile-cell mini-stage-card';







    const activeSkin = (window.appRouter && window.appRouter.activeThemeSkin) ? window.appRouter.activeThemeSkin : 'kingdom';



    const activeIconStyle = (window.appRouter && window.appRouter.activeIconStyle) ? window.appRouter.activeIconStyle : 'style_e_clay';







    const tileEl = document.createElement('div');



    const isMonster = (type === 'monster');



    tileEl.className = `tile tile-${isMonster ? 'monster' : 'equipment'} skin-${activeSkin} theme-${activeSkin} layout_modern_pure`;



    tileEl.dataset.value = val;







    let theme = null;



    if (window.appRouter && typeof window.appRouter.getTileTheme === 'function') {



      theme = window.appRouter.getTileTheme(isMonster ? 'MONSTER' : 'EQUIPMENT', val, activeSkin);



    }



    if (isMonster) {



      const chTheme = getMonsterThemeInfo(chapterId, val);



      theme = { ...(theme || {}), ...(chTheme || {}) };



    } else if (!theme) {



      theme = getEquipThemeInfo(val);



    }







    if (theme) {



      if (theme.bg) tileEl.style.backgroundColor = theme.bg;



      if (theme.text) tileEl.style.color = theme.text;



      if (!isMonster && theme.border) {



        tileEl.style.borderColor = theme.border;



      }



    }







    if (isBoss) {



      const bossRibbon = document.createElement('div');



      bossRibbon.className = 'tile-boss-ribbon';



      bossRibbon.textContent = 'Boss';



      cell.appendChild(bossRibbon);



    }







    const badgeSpan = document.createElement('div');



    badgeSpan.className = 'tile-badge';







    let imgPath = null;



    if (isMonster) {



      imgPath = (window.appRouter && typeof window.appRouter.getMonsterImagePath === 'function')



        ? window.appRouter.getMonsterImagePath(chapterId, val, activeIconStyle)



        : getMonsterImg(val, chapterId);



    } else {



      imgPath = (window.appRouter && typeof window.appRouter.getEquipmentImagePath === 'function')



        ? window.appRouter.getEquipmentImagePath(val, activeIconStyle, getActiveHeroClass())



        : getEquipImg(val);



    }







    if (imgPath) {



      badgeSpan.classList.add('has-tile-img');



      const img = document.createElement('img');



      img.className = 'tile-icon-img';



      img.src = imgPath;



      img.alt = String(val);



      img.onerror = () => {



        img.remove();



        badgeSpan.classList.remove('has-tile-img');



        badgeSpan.textContent = (theme && theme.badge) ? theme.badge : (isMonster ? '👾' : '⚔️');



      };



      badgeSpan.appendChild(img);



    } else {



      badgeSpan.textContent = (theme && theme.badge) ? theme.badge : (isMonster ? '👾' : '⚔️');



    }







    const valueSpan = document.createElement('div');



    valueSpan.className = 'tile-value mini-card-badge';



    if (val >= 10000) {



      valueSpan.classList.add('tile-value-compact');



    }



    valueSpan.textContent = val;







    tileEl.appendChild(badgeSpan);



    tileEl.appendChild(valueSpan);



    cell.appendChild(tileEl);



    return cell;



  }







  function changeStageByStep(step) {
    const sm = (window.appRouter && window.appRouter.stageManager) ? window.appRouter.stageManager : null;
    const maxU = getMaxUnlocked();
    const tutDone = isTutorialCompleted();
    const maxT = sm ? (sm.trainingSkipped ? 10 : (sm.unlockedTrainingIndex || 1)) : 0;

    const seq = [0];
    if (tutDone) {
      for (let k = 1; k <= 10; k++) seq.push(`T${k}`);
      for (let s = 1; s <= maxU; s++) seq.push(s);
    }

    const cur = (window.currentSelectedStage !== undefined) ? window.currentSelectedStage : 1;
    const idx = seq.indexOf(cur);
    const targetIdx = (idx >= 0 ? idx : 0) + step;

    if (targetIdx < 0) return;
    if (targetIdx >= seq.length) {
      showGamePopup(`🔒 第 ${maxU + 1} 關尚未解鎖，請先通關前面的關卡！`);
      return;
    }

    const nextId = seq[targetIdx];
    if (typeof nextId === 'string' && nextId.startsWith('T')) {
      const tNum = Number(nextId.slice(1));
      if (tNum > maxT) {
        showGamePopup(`🔒 訓練 ${nextId} 尚未解鎖，請先通關前面的關卡！`);
        return;
      }
    }

    window.currentSelectedStage = nextId;
    renderAdventureStage(nextId);
  }







  // C-STORY-168: Monster Scale Tuning Configuration & Dual-Tier Resolver (Translate X & Per-Monster Overrides)
  const DEFAULT_MONSTER_SCALE_MAP = {
    2: { scale: 0.80, translateY: 0, translateX: 0 },
    4: { scale: 0.80, translateY: 0, translateX: 0 },
    8: { scale: 0.82, translateY: 0, translateX: 0 },
    16: { scale: 0.85, translateY: 0, translateX: 0 },
    32: { scale: 0.88, translateY: 0, translateX: 0 },
    64: { scale: 0.95, translateY: 0, translateX: 0 },
    128: { scale: 1.05, translateY: 0, translateX: 0 },
    256: { scale: 1.15, translateY: 0, translateX: 0 },
    512: { scale: 1.25, translateY: 0, translateX: 0 },
    1024: { scale: 1.32, translateY: 0, translateX: 0 },
    2048: { scale: 1.38, translateY: 0, translateX: 0 },
    4096: { scale: 1.42, translateY: 0, translateX: 0 }
  };
  window.DEFAULT_MONSTER_SCALE_MAP = DEFAULT_MONSTER_SCALE_MAP;

  // Specific overrides for particular monsters (e.g., Slimes that are chubby and need extra shrinkage)
  const DEFAULT_SPECIFIC_OVERRIDES = {
    'ch01_08': { scale: 0.72, translateY: 0, translateX: 0 }, // Ch 1 Green Slime
    'ch02_16': { scale: 0.76, translateY: 0, translateX: 0 }, // Ch 2 Flame Slime
    'ch03_512': { scale: 0.88, translateY: 0, translateX: 0 }  // Ch 3 Stone Golem (C-STORY-171: Native perfect fit)
  };
  window.DEFAULT_SPECIFIC_OVERRIDES = DEFAULT_SPECIFIC_OVERRIDES;

  function getMonsterScaleConfig(chapter, val) {
    if (val === undefined) {
      val = chapter;
      chapter = 1;
    }
    const numVal = Number(val) || 8;
    const ch = Number(chapter) || 1;
    const chPad = String(ch).padStart(2, '0');
    const valPad = String(numVal).padStart(2, '0');
    const specKey = `ch${chPad}_${valPad}`;
    const specKeyShort = `ch${ch}_${numVal}`;

    let cfg = null;
    try {
      const stored = localStorage.getItem('custom_monster_scale_map');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed) {
          if (parsed[specKey]) cfg = parsed[specKey];
          else if (parsed[specKeyShort]) cfg = parsed[specKeyShort];
          else if (parsed[numVal]) cfg = parsed[numVal];
        }
      }
    } catch (e) {}

    if (!cfg) {
      if (DEFAULT_SPECIFIC_OVERRIDES[specKey]) {
        cfg = DEFAULT_SPECIFIC_OVERRIDES[specKey];
      } else if (DEFAULT_SPECIFIC_OVERRIDES[specKeyShort]) {
        cfg = DEFAULT_SPECIFIC_OVERRIDES[specKeyShort];
      } else if (DEFAULT_MONSTER_SCALE_MAP[numVal]) {
        cfg = DEFAULT_MONSTER_SCALE_MAP[numVal];
      } else if (numVal >= 4096) {
        // Ceiling clamp: >= 4096 inherits boss ceiling scale (4096)
        cfg = DEFAULT_MONSTER_SCALE_MAP[4096];
      } else {
        cfg = { scale: 1.0, translateY: 0, translateX: 0 };
      }
    }

    return {
      scale: (cfg && typeof cfg.scale === 'number') ? cfg.scale : 1.0,
      translateY: (cfg && typeof cfg.translateY === 'number') ? cfg.translateY : 0,
      translateX: (cfg && typeof cfg.translateX === 'number') ? cfg.translateX : 0
    };
  }
  window.getMonsterScaleConfig = getMonsterScaleConfig;

  function getMonsterTransformCss(sc) {
    const scale = (sc && typeof sc.scale === 'number') ? sc.scale : 1.0;
    const xPct = (((sc && sc.translateX) || 0) / 148) * 100;
    const yPct = (((sc && sc.translateY) || 0) / 148) * 100;
    return `translate(${xPct.toFixed(2)}%, ${yPct.toFixed(2)}%) scale(${scale})`;
  }
  window.getMonsterTransformCss = getMonsterTransformCss;

  function renderAdventureStage(stageId) {



    const maxU = getMaxUnlocked();



    const tutDone = isTutorialCompleted();







    if (stageId !== undefined) {
      window.currentSelectedStage = stageId;
    } else if (window.currentSelectedStage !== undefined) {
      // Preserve currently viewed stage upon re-render (C-STORY-171)
    } else if (!tutDone) {
      window.currentSelectedStage = 0; // Default to Tutorial if not completed
    } else {
      const sm = (window.appRouter && window.appRouter.stageManager) ? window.appRouter.stageManager : null;
      const inTraining = sm && !sm.trainingSkipped && (sm.unlockedStageId || 1) <= 1 && !(sm.clearedStages && sm.clearedStages['T10']);
      window.currentSelectedStage = inTraining ? `T${sm.unlockedTrainingIndex || 1}` : (maxU || 1);
    }







    const cur = window.currentSelectedStage;



    const hubStageNum = document.getElementById('hub-stage-num');



    const hubChapTag = document.getElementById('hub-chap-tag');



    const arenaBossImg = document.getElementById('arena-boss-img');



    const arenaBossName = document.getElementById('arena-boss-name');



    const briefRecPower = document.getElementById('brief-rec-power');



    const briefFirstGold = document.getElementById('brief-first-gold');



    const btnPrev = document.getElementById('btn-stage-prev');



    const btnNext = document.getElementById('btn-stage-next');







    const cfg = getStageConfigById(cur);



    const isCleared = (cur === 0)



      ? tutDone



      : !!(window.appRouter && window.appRouter.stageManager && window.appRouter.stageManager.clearedStages && window.appRouter.stageManager.clearedStages[cur]);







    if (cur === 0) {



      if (hubStageNum) hubStageNum.textContent = '序章 (教學)';



      if (hubChapTag) hubChapTag.textContent = '序章 · 新手訓練所';



      if (arenaBossImg) {



        arenaBossImg.src = 'assets/images/monsters_clay/monster_ch01_08.png';



        arenaBossImg.onerror = () => { arenaBossImg.src = 'assets/images/monsters_clay/monster_ch01_04.png'; };
        const sc = getMonsterScaleConfig(1, 8);
        arenaBossImg.style.transform = `scale(${sc.scale}) translate(${sc.translateX || 0}px, ${sc.translateY || 0}px)`;
        arenaBossImg.style.transformOrigin = 'center bottom';



      }



      if (arenaBossName) arenaBossName.textContent = '首領：哥布林首領 (8)';

      const affixBadgeTut = document.getElementById('stage-affix-badge');

      if (affixBadgeTut) affixBadgeTut.style.display = 'none';



      if (briefRecPower) briefRecPower.textContent = '2 裝備';



      if (briefFirstGold) {



        briefFirstGold.textContent = isCleared ? '已領取' : '🪙 50';



        briefFirstGold.style.color = isCleared ? '#64748b' : '#fbbf24';



      }



      if (btnPrev) btnPrev.disabled = true;



      if (btnNext) btnNext.disabled = (maxU < 1 && !tutDone);







      document.querySelectorAll('.stage-node-item').forEach(node => {



        node.classList.remove('current');



      });



      return;



    }







    if (hubStageNum) {
      hubStageNum.textContent = (cfg && cfg.isBeginnerTraining) ? `訓練 ${cur}` : `Stage ${cur}`;
    }

    if (hubChapTag) {
      if (cfg && cfg.isBeginnerTraining) {
        hubChapTag.textContent = '序章 · 新手訓練區';
      } else {
        const ch = cfg ? (cfg.chapter || 1) : 1;
        const chConfigs = (window.appRouter && window.appRouter.CHAPTER_CONFIGS) ? window.appRouter.CHAPTER_CONFIGS : [];
        const chObj = chConfigs.find(c => c.id === ch);
        const chTitle = chObj ? chObj.name.replace('：', ' · ') : `第 ${ch} 章`;
        hubChapTag.textContent = chTitle;
      }
    }







    if (cfg) {



      const ch = cfg.chapter || 1;



      // C-STORY-166: Dynamic Chapter Arena Background Routing
      const arenaBgImg = document.querySelector('.stage-artwork-card .arena-bg-img');
      if (arenaBgImg) {
        const CHAPTER_BG_MAP = {
          0: 'assets/images/map_integrated_world_road.jpg',
          1: 'assets/images/chapters/ch01_breeze_plain.jpg',
          2: 'assets/images/chapters/ch02_molten_lava.jpg',
          3: 'assets/images/chapters/ch03_isolated_peaks.jpg',
          4: 'assets/images/chapters/ch04_spider_desert.jpg',
          5: 'assets/images/chapters/ch05_ancient_palace.jpg',
          6: 'assets/images/chapters/ch06_obsidian_dragon.jpg',
          7: 'assets/images/chapters/ch07_abyss_rift.jpg',
          8: 'assets/images/chapters/ch08_celestial_seat.jpg'
        };
        const targetBg = CHAPTER_BG_MAP[ch] || 'assets/images/map_integrated_world_road.jpg';
        arenaBgImg.src = targetBg;
        arenaBgImg.onerror = () => { arenaBgImg.src = 'assets/images/map_integrated_world_road.jpg'; };
      }



      const rawMonsters = Array.isArray(cfg.monsters) ? cfg.monsters : [8];



      // C-STORY-165: Correctly find highest monster value as Boss (instead of taking the first minion)

      let bossVal = 0;

      let bossEntry = null;

      for (const m of rawMonsters) {

        const v = (typeof m === 'object' && m !== null) ? m.value : Number(m);

        if (v >= bossVal) {

          bossVal = v;

          bossEntry = m;

        }

      }

      if (!bossVal) {

        bossVal = 8;

        bossEntry = 8;

      }

      const isSplitterBoss = (typeof bossEntry === 'object' && bossEntry !== null && !!(bossEntry.canSplit || bossEntry.splitOnDeath));



      const bossTheme = getMonsterThemeInfo(ch, bossVal);



      const activeIconStyle = (window.appRouter && window.appRouter.activeIconStyle) ? window.appRouter.activeIconStyle : 'style_e_clay';



      if (arenaBossImg) {



        const imgPath = (window.appRouter && typeof window.appRouter.getMonsterImagePath === 'function')



          ? window.appRouter.getMonsterImagePath(ch, bossVal, activeIconStyle)



          : getMonsterImg(bossVal, ch);



        arenaBossImg.src = imgPath || getMonsterImg(bossVal, ch);



        arenaBossImg.onerror = () => { arenaBossImg.src = 'assets/images/monsters_clay/monster_ch01_08.png'; };
        const sc = getMonsterScaleConfig(ch, bossVal);
        arenaBossImg.style.transform = getMonsterTransformCss(sc);
        arenaBossImg.style.transformOrigin = 'center bottom';



      }



      if (arenaBossName) {
        arenaBossName.textContent = `首領：${bossTheme.name || '魔物'} (${bossVal})`;
        arenaBossName.title = `首領：${bossTheme.name || '魔物'} (${bossVal})`;
      }
      const stageAffixBadge = document.getElementById('stage-affix-badge');
      if (stageAffixBadge) {
        if (isSplitterBoss) {
          stageAffixBadge.style.display = 'flex';
          stageAffixBadge.innerHTML = '⚔️ 分裂魔物';
          stageAffixBadge.title = '此首領擊敗後會分裂為 2 隻次階魔物！';
        } else {
          stageAffixBadge.style.display = 'none';
        }
      }

      if (briefRecPower) {



        briefRecPower.textContent = `${cfg.recPower || 2} 裝備`;



      }



      if (briefFirstGold) {



        const rGold = Number(cfg.rewardGold || 100).toLocaleString();



        briefFirstGold.textContent = isCleared ? '已領取' : `🪙 ${rGold}`;



        briefFirstGold.style.color = isCleared ? '#64748b' : '#fbbf24';



      }



    }







    if (btnPrev) btnPrev.disabled = (cur <= 0);



    if (btnNext) btnNext.disabled = (cur >= maxU);



    syncDailyRedDots();







    // Update active node styling in any visible stage nodes



    document.querySelectorAll('.stage-node-item').forEach(node => {



      const s = parseInt(node.querySelector('.stage-node-num')?.textContent, 10);



      node.classList.remove('current');



      if (s === cur) node.classList.add('current');



    });



  }







  function openStageDetailModal(stageId) {



    const tutDone = isTutorialCompleted();



    const sId = stageId !== undefined ? stageId : (window.currentSelectedStage !== undefined ? window.currentSelectedStage : (tutDone ? 1 : 0));



    window.currentSelectedStage = sId;







    const modal = document.getElementById('modal-stage-detail');



    if (!modal) return;







    const cfg = getStageConfigById(sId);



    if (!cfg) return;







    const isCleared = (sId === 0)



      ? tutDone



      : !!(window.appRouter && window.appRouter.stageManager && window.appRouter.stageManager.clearedStages && window.appRouter.stageManager.clearedStages[sId]);







    const titleEl = document.getElementById('modal-stage-title');



    const objectiveEl = document.getElementById('modal-stage-objective');



    const goldRewardEl = document.getElementById('modal-gold-reward');



    const forgeLevelEl = document.getElementById('modal-forge-level');



    const recEquipEl = document.getElementById('modal-rec-equip');



    const gearsList = document.getElementById('modal-stage-gears');



    const minionsList = document.getElementById('modal-minions-list');







    if (titleEl) titleEl.textContent = cfg.name || `第 ${sId} 關`;



    if (objectiveEl) objectiveEl.textContent = cfg.desc || '作戰目標：消滅盤面所有魔物';







    // (第一區) 初次通關獎勵 / 建議鐵匠鋪等級 / 建議裝備



    const rGold = Number(cfg.rewardGold || (sId === 0 ? 50 : 100)).toLocaleString();



    if (goldRewardEl) {



      goldRewardEl.textContent = isCleared ? '已領取' : `${rGold} 金幣`;



      goldRewardEl.style.color = isCleared ? '#64748b' : '#fbbf24';



    }



    const techTier = cfg.recTechTier || 1;



    if (forgeLevelEl) {



      forgeLevelEl.textContent = `LV.${techTier}`;



    }



    const recPower = cfg.recPower || 2;



    if (recEquipEl) {



      recEquipEl.textContent = `${recPower}`;



    }







    const ch = cfg.chapter || (sId === 0 ? 1 : 1);







    // (第二區) 物資 (starterEquipment - 4 per row, 1:1 combat board tile size & baseplate)



    if (gearsList) {



      gearsList.innerHTML = '';



      const gears = Array.isArray(cfg.starterEquipment) ? cfg.starterEquipment : [2, 2];



      gears.forEach(g => {



        const gVal = (typeof g === 'object' && g !== null) ? g.value : g;



        const card = createCombatStyleTileCard('equipment', gVal, ch, false);



        gearsList.appendChild(card);



      });



    }







    // (第三區) 登場魔物 (ALL monsters in cfg.monsters - 4 per row, 1:1 combat board tile size & baseplate, Boss badged)



    if (minionsList) {



      minionsList.innerHTML = '';



      const rawMonsters = Array.isArray(cfg.monsters) ? cfg.monsters : [8];



      const monsters = [...rawMonsters].sort((a, b) => {



        const va = (typeof a === 'object' && a !== null) ? a.value : a;



        const vb = (typeof b === 'object' && b !== null) ? b.value : b;



        return vb - va;



      });



      let maxVal = -1;



      monsters.forEach(m => {



        const v = (typeof m === 'object' && m !== null) ? m.value : m;



        if (v > maxVal) maxVal = v;



      });



      let bossMarked = false;



      monsters.forEach((m, idx) => {



        const mVal = (typeof m === 'object' && m !== null) ? m.value : m;



        const isBoss = (!bossMarked && (mVal === maxVal || idx === 0));



        if (isBoss) bossMarked = true;



        const card = createCombatStyleTileCard('monster', mVal, ch, isBoss);



        if (typeof m === 'object' && m !== null && (m.canSplit || m.splitOnDeath)) {

          const splitBadge = document.createElement('span');

          splitBadge.style.cssText = 'position:absolute; top:2px; right:2px; font-size:0.6rem; background:#ef4444; color:#fff; border-radius:4px; padding:1px 3px; font-weight:bold; z-index:20; box-shadow:0 1px 3px rgba(0,0,0,0.8); pointer-events:none; border:1px solid rgba(255,255,255,0.4);';

          splitBadge.textContent = '分裂';

          card.appendChild(splitBadge);

        }



        minionsList.appendChild(card);



      });



    }







    syncEquippedHeroVisuals();



    modal.classList.add('active');



    modal.style.display = 'flex';



  }







  function closeStageDetailModal() {



    const modal = document.getElementById('modal-stage-detail');



    if (modal) {



      modal.classList.remove('active');

      modal.style.display = 'none';

    }




  }







  function launchStageBattle() {
    closeStageDetailModal();

    if (window.appRouter) {
      const sm = window.appRouter.stageManager;
      if (sm && sm.hasActiveBattleSnapshot()) {
        const snap = sm.getActiveBattleSnapshot();
        const targetStage = window.currentSelectedStage !== undefined ? window.currentSelectedStage : 1;
        if (snap && snap.stageId === targetStage) {
          window.appRouter.startCombat(targetStage);
          sm.resumeActiveBattle();
          return;
        } else if (snap) {
          const abandonConfirm = confirm(`檢測到第 ${snap.stageId} 關有未完成戰鬥，是否放棄並開始第 ${targetStage} 關？`);
          if (!abandonConfirm) return;
          sm.clearActiveBattleSnapshot();
        }
      }

      const tutDone = isTutorialCompleted();
      const targetStage = window.currentSelectedStage !== undefined ? window.currentSelectedStage : (tutDone ? 1 : 0);
      window.appRouter.startCombat(targetStage);
    }
  }







  // ----------------------------------------------------



  // QUICK STAGE DRAWER (ALL 350 STAGES + PROLOGUE)



  // ----------------------------------------------------



  function openQuickStageDrawer() {



    const drawer = document.getElementById('drawer-quick-stage');



    const grid = document.getElementById('quick-stage-grid');



    if (!drawer || !grid) return;







    const maxU = getMaxUnlocked();



    const tutDone = isTutorialCompleted();



    grid.innerHTML = '';







    const chConfigs = (window.appRouter && window.appRouter.CHAPTER_CONFIGS) ? window.appRouter.CHAPTER_CONFIGS : [



      { id: 0, name: '序章：新手訓練所', range: [0, 0], icon: '🎓' },



      { id: 1, name: '第 I 章：微風之境', range: [1, 5], icon: '🌾' },



      { id: 2, name: '第 II 章：灼熱熔岩', range: [6, 20], icon: '🔥' },



      { id: 3, name: '第 III 章：孤峰岩地', range: [21, 50], icon: '⛰️' },



      { id: 4, name: '第 IV 章：蛛魔荒漠', range: [51, 90], icon: '🏜️' },



      { id: 5, name: '第 V 章：遠古地宮', range: [91, 150], icon: '🏛️' },



      { id: 6, name: '第 VI 章：滅世黑曜', range: [151, 220], icon: '🌋' },



      { id: 7, name: '第 VII 章：神魔深淵', range: [221, 280], icon: '🌌' },



      { id: 8, name: '第 VIII 章：終焉神域', range: [281, 350], icon: '👑' }



    ];







    let activeNodeEl = null;







    chConfigs.forEach(ch => {



      const header = document.createElement('div');



      header.className = 'quick-chapter-header';



      const rangeStr = ch.id === 0 ? 'Stage 0' : `Stage ${ch.range[0]} ~ ${ch.range[1]}`;



      header.textContent = `${ch.icon || '⚔️'} ${ch.name} (${rangeStr})`;



      grid.appendChild(header);







      if (ch.id === 0) {



        const tutNode = document.createElement('div');



        const isTutCur = (window.currentSelectedStage === 0);



        tutNode.className = `quick-stage-node ${isTutCur ? 'active' : ''}`;



        tutNode.dataset.stageId = '0';



        tutNode.style.cssText = `grid-column: span 2; padding: 10px; border-radius: 8px; text-align: center; cursor: pointer; font-weight: 700; ${



          isTutCur ? 'background: #3b82f6; color: #fff; border: 2px solid #60a5fa;' :



          'background: #1e293b; color: #fbbf24; border: 1px solid #f59e0b;'



        }`;



        tutNode.innerHTML = '🎓 序章 (教學)';



        tutNode.onclick = () => {



          window.currentSelectedStage = 0;



          renderAdventureStage(0);



          closeQuickStageDrawer();



        };



        grid.appendChild(tutNode);

        if (isTutCur) activeNodeEl = tutNode;

        const sm = (window.appRouter && window.appRouter.stageManager) ? window.appRouter.stageManager : null;
        const tStages = (window.appRouter && window.appRouter.BEGINNER_TRAINING_STAGES) ? window.appRouter.BEGINNER_TRAINING_STAGES : [];
        const maxT = sm ? (sm.trainingSkipped ? 10 : (sm.unlockedTrainingIndex || 1)) : 1;
        tStages.forEach(ts => {
          const tId = ts.id;
          const tIdx = ts.trainingIndex || 1;
          const isTUnlocked = tutDone && (!!(sm && sm.trainingSkipped) || tIdx <= maxT);
          const isTCur = (window.currentSelectedStage === tId);
          const isTCleared = !!(sm && sm.clearedStages && sm.clearedStages[tId]);
          const isTSkipped = !!(sm && sm.trainingSkipped && !isTCleared);

          const tBtn = document.createElement('div');
          tBtn.className = `quick-stage-node ${isTCur ? 'active' : ''} ${!isTUnlocked ? 'locked' : ''} ${isTSkipped ? 'training-skipped' : ''}`;
          tBtn.dataset.stageId = tId;
          tBtn.style.cssText = `padding: 8px 4px; border-radius: 8px; text-align: center; cursor: ${isTUnlocked ? 'pointer' : 'not-allowed'}; font-weight: 700; font-size: 0.76rem; ${
            isTCur ? 'background: #3b82f6; color: #fff; border: 2px solid #60a5fa;' :
            isTSkipped ? 'background: rgba(56, 189, 248, 0.18); color: #7dd3fc; border: 1px solid #38bdf8;' :
            isTCleared ? 'background: #064e3b; color: #6ee7b7; border: 1px solid #10b981;' :
            isTUnlocked ? 'background: #1e293b; color: #f8fafc; border: 1px solid #334155;' :
            'background: #0f172a; color: #475569; border: 1px solid #1e293b;'
          }`;
          tBtn.innerHTML = `${isTUnlocked ? `${isTCleared ? '★ ' : (isTSkipped ? '跳過 ' : '')}${tId}` : `🔒 ${tId}`}`;
          if (isTUnlocked) {
            tBtn.onclick = () => {
              window.currentSelectedStage = tId;
              renderAdventureStage(tId);
              closeQuickStageDrawer();
            };
          }
          grid.appendChild(tBtn);
          if (isTCur) activeNodeEl = tBtn;
        });

        return;

      }

      for (let s = ch.range[0]; s <= ch.range[1]; s++) {

        const isUnlocked = (s <= maxU) && tutDone;

        const isCurrent = (s === window.currentSelectedStage);
        const isCleared = !!(window.appRouter && window.appRouter.stageManager && window.appRouter.stageManager.clearedStages && window.appRouter.stageManager.clearedStages[s]);

        const btn = document.createElement('div');
        btn.className = `quick-stage-node ${isCurrent ? 'active' : ''} ${!isUnlocked ? 'locked' : ''}`;
        btn.dataset.stageId = String(s);
        btn.style.cssText = `padding: 8px 4px; border-radius: 8px; text-align: center; cursor: ${isUnlocked ? 'pointer' : 'not-allowed'}; font-weight: 700; font-size: 0.78rem; ${
          isCurrent ? 'background: #3b82f6; color: #fff; border: 2px solid #60a5fa;' :
          isCleared ? 'background: #064e3b; color: #6ee7b7; border: 1px solid #10b981;' :
          isUnlocked ? 'background: #1e293b; color: #f8fafc; border: 1px solid #334155;' :
          'background: #0f172a; color: #475569; border: 1px solid #1e293b;'
        }`;
        btn.innerHTML = `${isUnlocked ? `${isCleared ? '★ ' : ''}${s}` : `🔒 ${s}`}`;



        if (isUnlocked) {



          btn.onclick = () => {



            window.currentSelectedStage = s;



            renderAdventureStage(s);



            closeQuickStageDrawer();



          };



        }



        grid.appendChild(btn);



        if (isCurrent) activeNodeEl = btn;



      }



    });







    drawer.classList.add('active');
    drawer.style.display = 'flex';

    if (activeNodeEl) {
      // Position inner grid scroll immediately before first painted frame so sheetSlideUp never jumps mid-flight
      const targetTop = activeNodeEl.offsetTop - (grid.clientHeight / 2) + (activeNodeEl.offsetHeight / 2);
      grid.scrollTop = Math.max(0, targetTop);
    }
  }







  function closeQuickStageDrawer() {



    const drawer = document.getElementById('drawer-quick-stage');



    if (drawer) {



      drawer.classList.remove('active');



      drawer.style.display = 'none';



    }



  }







  // ----------------------------------------------------



  // DAILY SIGN-IN & QUESTS



  // ----------------------------------------------------



  function openDailySignInModal() {



    const modal = document.getElementById('modal-daily-signin');



    if (modal) {



      renderSignInStatus();



      modal.classList.add('active');



      modal.style.zIndex = '11000';
      modal.style.display = 'flex';



    }



  }







  function closeDailySignInModal() {



    const modal = document.getElementById('modal-daily-signin');



    if (modal) {



      modal.classList.remove('active');

      modal.style.display = 'none';

    }




  }







  function handleSignInOverlayClick(e) {
    // Allow clicking an active (claimable) sign-in button to claim reward; clicking anywhere else closes the modal
    const claimBtn = (e && e.target && e.target.closest) ? e.target.closest('#btn-claim-signin') : null;
    if (claimBtn && !claimBtn.disabled) {
      return;
    }
    closeDailySignInModal();
  }







  function syncDailyRedDots() {



    if (!window.appRouter || !window.appRouter.dailyLoopManager) return;



    const dlm = window.appRouter.dailyLoopManager;



    const signInDot = document.querySelector('[onclick="openDailySignInModal()"] .hud-badge-dot');



    if (signInDot) {



      signInDot.style.display = dlm.hasSignInPending() ? 'block' : 'none';



    }



    const questsDot = document.querySelector('[onclick="openDailyQuestsModal()"] .hud-badge-dot');
    const questPending = (typeof dlm.hasQuestPending === 'function' && dlm.hasQuestPending());
    const achPending = (window.appRouter && window.appRouter.stageManager && window.appRouter.stageManager.achievements)
      ? window.appRouter.stageManager.achievements.hasClaimable(window.appRouter.stageManager)
      : false;

    if (questsDot) {
      questsDot.style.display = (questPending || achPending) ? 'block' : 'none';
    }
    const qDot = document.getElementById('qtab-dot-quests');
    const aDot = document.getElementById('qtab-dot-achievements');
    if (qDot) qDot.style.display = questPending ? 'inline-block' : 'none';
    if (aDot) aDot.style.display = achPending ? 'inline-block' : 'none';

    if (typeof window.syncDailyChallengeButton === 'function') {
      window.syncDailyChallengeButton();
    }



  }







  function renderSignInStatus() {



    if (!window.appRouter || !window.appRouter.dailyLoopManager) return;



    const dlm = window.appRouter.dailyLoopManager;



    const btn = document.getElementById('btn-claim-signin');



    const container = document.getElementById('signin-cards-container');







    const curDay = dlm.state.signInDay || 1;



    const isClaimedToday = !!dlm.state.signInClaimedToday;







    if (container) {



      const SIGNIN_ICONS = ['🪙', '⚔️', '🪙', '🛡️', '🪙', '👑', '💎'];



      const rawConfigs = (window.appRouter && window.appRouter.DAILY_SIGNIN_REWARDS) || [



        { day: 1, gold: 1000, desc: '金幣 x1,000' },



        { day: 2, gold: 1200, desc: '金幣 x1,200' },



        { day: 3, gold: 1500, desc: '金幣 x1,500' },



        { day: 4, gold: 1800, desc: '金幣 x1,800' },



        { day: 5, gold: 2200, desc: '金幣 x2,200' },



        { day: 6, gold: 3000, desc: '金幣 x3,000' },



        { day: 7, gold: 5000, desc: '第7天大禮包：金幣 x5,000 + 破壞戰槌 x2 + 時間沙漏 x2' }



      ];



      container.innerHTML = '';







      rawConfigs.forEach((d, idx) => {



        const isPast = (d.day < curDay) || (d.day === curDay && isClaimedToday);



        const isToday = (d.day === curDay && !isClaimedToday);



        const icon = SIGNIN_ICONS[idx] || '🪙';







        const card = document.createElement('div');



        card.className = `signin-day-card ${isToday ? 'today' : ''} ${isPast ? 'claimed' : ''}`;



        const borderCss = isToday ? '2px solid #38bdf8' : (isPast ? '1.5px solid #10b981' : '1px solid #334155');



        const bgCss = isPast ? 'rgba(16, 185, 129, 0.14)' : (isToday ? 'rgba(56, 189, 248, 0.16)' : '#1e293b');



        card.style.cssText = `background:${bgCss}; border:${borderCss}; border-radius:8px; padding:8px 6px; text-align:center; position:relative;`;



        card.innerHTML = `



          <div style="font-size:0.75rem; color:${isPast ? '#4ade80' : '#94a3b8'}; font-weight:700;">第 ${d.day} 天</div>



          <div style="font-size:1.35rem; margin:2px 0;">${icon}</div>



          <div style="font-size:0.75rem; color:${isPast ? '#64748b' : '#fbbf24'}; font-weight:bold;">+${Number(d.gold).toLocaleString()}</div>



          ${isPast



            ? '<div style="font-size:0.7rem; color:#4ade80; font-weight:800; margin-top:2px;">✓ 已領取</div>'



            : (isToday



              ? '<div style="font-size:0.7rem; color:#38bdf8; font-weight:800; margin-top:2px;">今日可領</div>'



              : '<div style="font-size:0.7rem; color:#64748b; margin-top:2px;">未解鎖</div>')}



        `;



        container.appendChild(card);



      });



    }







    if (btn) {



      if (dlm.hasSignInPending()) {
        btn.disabled = false;
        btn.style.pointerEvents = 'auto';
        btn.className = 'cr-btn cr-btn-green btn-large glow-pulse';
        btn.textContent = `立即簽到 · 領取第 ${curDay} 天獎勵`;
      } else {
        btn.disabled = true;
        btn.style.pointerEvents = 'none';
        btn.className = 'cr-btn cr-btn-disabled btn-large';
        btn.textContent = `今日已簽到 (第 ${curDay} 天已領取)`;
      }



    }



    syncDailyRedDots();



  }







  function handleSignInButtonClick() {



    if (!window.appRouter || !window.appRouter.dailyLoopManager) return;



    const dlm = window.appRouter.dailyLoopManager;



    if (dlm.hasSignInPending()) {



      const res = dlm.claimSignInReward();



      if (res.success) {



        if (window.appRouter.audio) window.appRouter.audio.playCoin();



        window.appRouter.syncHud();



        if (window.appRouter.updateItemCounts) window.appRouter.updateItemCounts();



        renderSignInStatus();



        const rDesc = (res.reward && res.reward.desc) ? res.reward.desc : `+${res.reward ? res.reward.gold : 1000} 🪙 金幣`;



        showGamePopup(`🎉 第 ${res.day} 天簽到成功！獲得：${rDesc}！`);



      }



    }



  }







  function openDailyQuestsModal(initialTab = 'quests') {
    const modal = document.getElementById('modal-daily-quests');
    if (modal) {
      syncDailyRedDots();
      switchQuestModalTab(initialTab);
      modal.classList.add('active');
      modal.style.zIndex = '11000';
      modal.style.display = 'flex';
    }
  }

  function switchQuestModalTab(tab) {
    const qPanel = document.getElementById('quest-tab-panel-quests');
    const aPanel = document.getElementById('quest-tab-panel-achievements');
    const qBtn = document.getElementById('btn-qtab-quests');
    const aBtn = document.getElementById('btn-qtab-achievements');
    const isAch = (tab === 'achievements');

    if (qPanel) qPanel.style.display = isAch ? 'none' : 'flex';
    if (aPanel) aPanel.style.display = isAch ? 'flex' : 'none';
    if (qBtn) qBtn.classList.toggle('active', !isAch);
    if (aBtn) aBtn.classList.toggle('active', isAch);

    if (isAch) {
      renderAchievementsList();
    } else {
      renderDailyQuests();
    }
  }

  function renderAchievementsList() {
    const container = document.getElementById('quest-tab-panel-achievements');
    if (!container || !window.appRouter || !window.appRouter.stageManager || !window.appRouter.stageManager.achievements) return;
    const sm = window.appRouter.stageManager;
    const achMgr = sm.achievements;
    const allList = achMgr.getAchievementList(sm);
    const totalCount = allList.length;
    const claimedCount = allList.filter(a => a.claimed).length;
    const { items: list, hiddenClaimedCount } = achMgr.getDisplayAchievementList(sm);
    const isHideClaimed = !!achMgr.hideClaimed;

    const toolbarHtml = `
      <div class="ach-toolbar">
        <span class="ach-summary-text">🏅 已領取 <b>${claimedCount}</b> / ${totalCount} 階</span>
        <button type="button" class="ach-hide-toggle ${isHideClaimed ? 'active' : ''}" id="btn-toggle-hide-claimed">
          ${isHideClaimed ? '👁️‍🗨️ 已隱藏已領取' : '👁️ 隱藏已領取'}${isHideClaimed && hiddenClaimedCount > 0 ? ` (${hiddenClaimedCount})` : ''}
        </button>
      </div>
    `;

    const itemIcons = { undo: '⏳沙漏×1', hammer: '🔨戰鎚×1', snipe: '🏹重弩×1' };
    const cardsHtml = list.length > 0
      ? list.map(a => {
          const pct = Math.min(100, Math.round((a.progress / Math.max(1, a.target)) * 100));
          const rewardStr = `🪙${a.rewardGold.toLocaleString()}${a.rewardItem ? ` + ${itemIcons[a.rewardItem] || a.rewardItem}` : ''}`;
          const tierBadge = a.totalTiers > 1 ? `<span class="ach-tier-badge">★${a.tierIndex}/${a.totalTiers}</span>` : '';
          let btnHtml = '';
          if (a.claimed) {
            btnHtml = `<button class="cr-btn quest-btn-claimed btn-small" disabled>✓ 已領取</button>`;
          } else if (a.claimable) {
            btnHtml = `<button class="cr-btn cr-btn-green btn-small" onclick="claimAchievementReward('${a.id}')">領取</button>`;
          } else {
            btnHtml = `<button class="cr-btn quest-btn-inprogress btn-small" disabled>${pct}%</button>`;
          }
          return `
            <div class="quest-item-card achievement-card ${a.claimable ? 'ach-claimable' : ''} ${a.claimed ? 'ach-claimed' : ''}">
              <div style="flex:1; min-width:0;">
                <div style="font-weight:800; font-size:var(--font-body); color:#f8fafc;">${a.icon} ${a.title} ${tierBadge} <span style="color:#38bdf8; font-size:0.75rem;">(${a.progress.toLocaleString()}/${a.target.toLocaleString()})</span></div>
                <div style="font-size:var(--font-caption); color:#94a3b8; margin-top:2px;">${a.desc}</div>
                <div style="font-size:0.72rem; color:#fbbf24; font-weight:800; margin-top:3px;">獎勵：${rewardStr}</div>
                <div class="ach-progress-bg"><div class="ach-progress-fill" style="width:${pct}%;"></div></div>
              </div>
              ${btnHtml}
            </div>
          `;
        }).join('')
      : `<div class="ach-empty-state">🎉 目前已達成的成就皆已領取完畢！</div>`;

    container.innerHTML = toolbarHtml + cardsHtml;

    const toggleBtn = document.getElementById('btn-toggle-hide-claimed');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        if (window.appRouter.audio) window.appRouter.audio.playClick();
        achMgr.setHideClaimed(!achMgr.hideClaimed);
        renderAchievementsList();
      });
    }
  }

  function claimAchievementReward(achId) {
    if (!window.appRouter || !window.appRouter.stageManager || !window.appRouter.stageManager.achievements) return;
    const sm = window.appRouter.stageManager;
    const res = sm.achievements.claimAchievement(achId, sm);
    if (res.success) {
      if (window.appRouter.audio) window.appRouter.audio.playVictory();
      window.appRouter.syncHud();
      renderAchievementsList();
      syncDailyRedDots();
    }
  }







  function closeDailyQuestsModal() {



    const modal = document.getElementById('modal-daily-quests');



    if (modal) {



      modal.classList.remove('active');

      modal.style.display = 'none';

    }




  }







  function renderDailyQuests() {



    if (!window.appRouter || !window.appRouter.dailyLoopManager) return;



    const dlm = window.appRouter.dailyLoopManager;



    const container = document.getElementById('daily-quests-container') || document.getElementById('daily-quests-list');



    const ptsEl = document.getElementById('activity-points-val');



    const chestBtn = document.getElementById('btn-claim-quest-chest');







    const pts = dlm.state.activityPoints || 0;



    if (ptsEl) ptsEl.textContent = `${pts} / 100`;







    // Progress Bar



    const bar = document.querySelector('#modal-daily-quests div[style*="width:100%"][style*="height:10px"] div');



    if (bar) bar.style.width = `${Math.min(100, pts)}%`;







    if (chestBtn) {



      if (dlm.state.activityChestClaimed) {
        chestBtn.disabled = true;
        chestBtn.className = 'cr-btn cr-btn-disabled btn-medium';
        chestBtn.textContent = '已開啟大寶箱';
      } else if (pts >= 100) {
        chestBtn.disabled = false;
        chestBtn.className = 'cr-btn cr-btn-green btn-medium glow-pulse';
        chestBtn.textContent = '🎁 開啟大寶箱 (領取)';
      } else {
        chestBtn.disabled = true;
        chestBtn.className = 'cr-btn cr-btn-disabled btn-medium';
        chestBtn.textContent = '🔒 開啟大寶箱';
      }



    }







    if (container) {



      const UNIT_MAP = {
        quest_kill_monsters: '隻',
        quest_high_merge: '次',
        quest_collect_gold: '金幣',
        quest_combat_count: '場'
      };
      const cfgList = (window.appRouter && Array.isArray(window.appRouter.DAILY_QUEST_CONFIGS) && window.appRouter.DAILY_QUEST_CONFIGS.length > 0)
        ? window.appRouter.DAILY_QUEST_CONFIGS
        : [
            { id: 'quest_kill_monsters', name: '魔物清剿', desc: '在冒險關卡中累計擊倒 12 隻魔物', target: 12, activityPoints: 25, rewardGold: 300, icon: '⚔️' },
            { id: 'quest_high_merge', name: '精良合成', desc: '任意合成 10 次', target: 10, activityPoints: 25, rewardGold: 300, icon: '🛡️' },
            { id: 'quest_collect_gold', name: '開採財富', desc: '在冒險關卡中累計收集 50 金幣', target: 50, activityPoints: 25, rewardGold: 300, icon: '🪙' },
            { id: 'quest_combat_count', name: '勤勉遠征', desc: '進行任意冒險關卡戰鬥累計達 3 場', target: 3, activityPoints: 25, rewardGold: 300, icon: '🚩' }
          ];
      const QUEST_DEFS = cfgList.map(c => ({
        id: c.id,
        name: c.name,
        desc: c.desc,
        target: c.target,
        unit: UNIT_MAP[c.id] || '',
        pts: c.activityPoints || 25,
        gold: c.rewardGold || 300,
        icon: c.icon || '📜'
      }));







      container.innerHTML = '';



      QUEST_DEFS.forEach(q => {



        const qData = (dlm.state.quests && dlm.state.quests[q.id]) || { progress: 0, claimed: false };



        const curProg = Math.min(q.target, qData.progress || 0);



        const isDone = curProg >= q.target;



        const isClaimed = !!qData.claimed;







        const card = document.createElement('div');



        card.className = `quest-item-card ${isClaimed ? 'quest-card-claimed' : ''}`;
        card.style.cssText = 'background:#1e293b; border:1px solid #334155; border-radius:10px; padding:10px 14px; display:flex; justify-content:space-between; align-items:center; gap:10px;';

        card.innerHTML = `
          <div style="flex:1; min-width:0;">
            <div style="font-weight:800; font-size:var(--font-body); color:${isClaimed ? '#94a3b8' : '#f8fafc'};">${q.icon} ${q.name} (${curProg}/${q.target}${q.unit})</div>
            <div style="font-size:var(--font-caption); color:#94a3b8;">${q.desc} (活躍+${q.pts})</div>
          </div>
          <button class="cr-btn ${isClaimed ? 'quest-btn-claimed' : (isDone ? 'cr-btn-green' : 'quest-btn-inprogress')} btn-small"
            ${(!isDone || isClaimed) ? 'disabled' : ''} style="min-width:88px; flex-shrink:0;">
            ${isClaimed ? '✓ 已領取' : (isDone ? `領取 🪙${q.gold}` : '進行中')}
          </button>
        `;







        const qId = q.id;



        const btn = card.querySelector('button');



        if (btn && isDone && !isClaimed) {



          btn.onclick = () => {



            const res = dlm.claimQuestReward(qId);



            if (res.success) {



              if (window.appRouter.audio) window.appRouter.audio.playCoin();



              window.appRouter.syncHud();



              renderDailyQuests();



              syncDailyRedDots();



              showGamePopup(
                `🎉 領取【${q.name}】任務獎勵成功！\n• 🪙 金幣 +${res.rewardGold}\n• ⭐ 活躍度 +${q.pts}`,
                '🎁 每日任務獎勵'
              );



            }



          };



        }







        container.appendChild(card);



      });



    }



    syncDailyRedDots();



  }







  function claimDailyActivityChest() {



    if (!window.appRouter || !window.appRouter.dailyLoopManager) return;



    const dlm = window.appRouter.dailyLoopManager;



    const res = dlm.claimActivityChest();



    if (res.success) {



      if (window.appRouter.audio) window.appRouter.audio.playVictory();



      window.appRouter.syncHud();



      if (window.appRouter.updateItemCounts) window.appRouter.updateItemCounts();



      renderDailyQuests();



      syncDailyRedDots();



      const cDesc = (res.reward && res.reward.desc) ? res.reward.desc : '金幣 x600 + 精準重弩 x2 + 破壞戰槌 x1';
      const chestBullets = cDesc.split(/\s*[+、]\s*/).filter(Boolean).map(item => `• ${item}`).join('\n');
      showGamePopup(
        `🎉 恭喜開啟 100 活躍度全勤大寶箱！\n${chestBullets}`,
        '🏆 全勤大寶箱獎勵'
      );



    } else {



      showGamePopup(`⚠️ 領取失敗：${res.reason === 'ALREADY_CLAIMED' ? '今日大寶箱已領取過！' : '活躍度不足 100 點！'}`);



    }



  }







  // ----------------------------------------------------



  // BUTTON COIN FLY-AWAY VFX & CAMP UPGRADES (C-STORY-150)



  // ----------------------------------------------------



  function playButtonCoinSpendVfx(btnEl, costAmount) {



    if (!btnEl) return;



    const rect = btnEl.getBoundingClientRect();



    const cx = rect.left + rect.width / 2;



    const cy = rect.top + rect.height / 2;







    const container = document.createElement('div');



    container.className = 'coin-spend-vfx-container';



    container.style.left = `${cx}px`;



    container.style.top = `${cy}px`;



    container.style.width = '1px';



    container.style.height = '1px';







    const offsets = [



      { tx: -36, ty: -68, rot: -35, delay: 0 },



      { tx: -18, ty: -82, rot: -20, delay: 35 },



      { tx: 0,   ty: -88, rot: 8,   delay: 15 },



      { tx: 18,  ty: -80, rot: 24,  delay: 50 },



      { tx: 36,  ty: -66, rot: 40,  delay: 25 },



      { tx: -26, ty: -58, rot: -28, delay: 75 },



      { tx: 26,  ty: -60, rot: 30,  delay: 65 }



    ];







    offsets.forEach(off => {



      const p = document.createElement('span');



      p.className = 'coin-fly-particle';



      p.textContent = '🪙';



      p.style.left = '-10px';



      p.style.top = '-10px';



      p.style.setProperty('--tx', `${off.tx}px`);



      p.style.setProperty('--ty', `${off.ty}px`);



      p.style.setProperty('--rot', `${off.rot}deg`);



      p.style.animationDelay = `${off.delay}ms`;



      container.appendChild(p);



    });







    if (costAmount !== undefined && costAmount > 0) {



      const amt = document.createElement('div');



      amt.className = 'coin-fly-amount';



      amt.textContent = `-🪙 ${Number(costAmount).toLocaleString()}`;



      container.appendChild(amt);



    }







    document.body.appendChild(container);



    setTimeout(() => {



      if (container.parentNode) container.parentNode.removeChild(container);



    }, 950);



  }







  function getCampUpgrades() {



    const raw = _edGet('rpg_2048_camp_upgrades');



    if (raw) {



      try { return JSON.parse(raw); } catch (e) {}



    }



    return { forge: 1, capacity: 1, afk: 1 };



  }







  function saveCampUpgrades(upg) {



    _edSet('rpg_2048_camp_upgrades', JSON.stringify(upg));



  }







  function getForgeTierConfigByLevel(lv) {



    const clamped = Math.max(1, Math.min(48, Number(lv) || 1));



    if (window.appRouter && Array.isArray(window.appRouter.BASE_STAT_TIERS)) {



      const found = window.appRouter.BASE_STAT_TIERS.find(t => t.tier === clamped);



      if (found) return found;



    }



    // Deterministic fallback matching BASE_STAT_TIERS (1~48)



    let cycleIdx = 0;



    let stepWeights = [0.80, 0.18, 0.02];



    if (clamped <= 5) {



      cycleIdx = 0;



      const wTable = [



        [0.80, 0.18, 0.02],



        [0.75, 0.22, 0.03],



        [0.70, 0.25, 0.05],



        [0.65, 0.28, 0.07],



        [0.60, 0.30, 0.10]



      ];



      stepWeights = wTable[clamped - 1];



    } else {



      cycleIdx = Math.min(7, Math.floor(clamped / 6));



      const subIdx = clamped % 6;



      const wTable = [



        [0.75, 0.22, 0.03],



        [0.70, 0.25, 0.05],



        [0.65, 0.28, 0.07],



        [0.60, 0.30, 0.10],



        [0.55, 0.32, 0.13],



        [0.50, 0.34, 0.16]



      ];



      stepWeights = wTable[subIdx];



    }



    const r0 = Math.pow(2, cycleIdx + 1);



    return {



      tier: clamped,



      baseRange: [r0, r0 * 2, r0 * 4],



      weights: stepWeights



    };



  }







  function getForgePlainDescription(lv) {

    const tiers = (window.appRouter && window.appRouter.BASE_STAT_TIERS) || [];
    const maxTier = tiers.length > 0 ? tiers[tiers.length - 1].tier : 66;
    const curLv = Math.max(1, Math.min(maxTier, Number(lv) || 1));

    const curCfg = getForgeTierConfigByLevel(curLv);

    const [r0, r1, r2] = curCfg.baseRange;

    if (curLv >= maxTier) {

      return `已達王國最高軍備等級 (Tier ${maxTier}，固定產出終極神裝)`;

    }







    const nextCfg = getForgeTierConfigByLevel(curLv + 1);



    const [nr0, nr1, nr2] = nextCfg.baseRange;



    const [nw0, nw1, nw2] = nextCfg.weights.map(w => Math.round(w * 100));







    // C-STORY-159: Only display next tier state, no current state repetition!



    if (nr0 > r0) {



      // Major tier leap:淘汰舊裝備，標注前置武器門檻



      const reqWeapon = nextCfg.minEquippedWeapon || (r2 * 2);



      return `【重要提升】升級產出 ${nr0}、${nr1}、${nr2}（淘汰裝備 ${r0}）（需裝備數值 ${reqWeapon} 以上裝備）`;



    }



    // Normal level upgrade



    return `提升裝備 ${r1}、${r2} 生成機率至 ${nw1}% / ${nw2}%`;



  }







  function renderCampUpgrades() {

    const sm = window.appRouter ? window.appRouter.stageManager : null;
    const upg = getCampUpgrades();
    if (sm) {
      upg.forge = sm.baseTier || 1;
      upg.capacity = (sm.warehouseExpansionLevel || 0) + 1;
    }

    // 1. 鐵匠鋪 (單一事實來源：直接讀取 StageManager / BASE_STAT_TIERS 66 階表)
    const forgeTitleEl = document.getElementById('camp-txt-forge-title');
    const forgeDescEl = document.getElementById('camp-txt-forge-desc');
    const forgeBtnEl = document.getElementById('camp-btn-forge-upgrade');

    const nextTierCfg = sm ? sm.getNextBaseTierConfig() : null;
    const forgeCost = nextTierCfg ? nextTierCfg.cost : 0;

    if (forgeTitleEl) forgeTitleEl.textContent = `皇家鐵匠鋪 LV.${upg.forge}`;
    if (forgeDescEl) forgeDescEl.textContent = getForgePlainDescription(upg.forge);

    if (forgeBtnEl) {
      if (!nextTierCfg) {
        forgeBtnEl.disabled = true;
        forgeBtnEl.className = 'cr-btn cr-btn-disabled btn-small';
        forgeBtnEl.textContent = '已滿級';
      } else {
        forgeBtnEl.disabled = false;
        forgeBtnEl.className = 'cr-btn cr-btn-green btn-small';
        forgeBtnEl.textContent = `升級 🪙${forgeCost.toLocaleString()}`;
      }
    }

    // 2. 軍需背包行囊 (單一事實來源：直接讀取 StageManager.getWarehouseConfig)
    const bagTitleEl = document.getElementById('camp-txt-bag-title');
    const bagDescEl = document.getElementById('camp-txt-bag-desc');
    const bagBtnEl = document.getElementById('camp-btn-bag-expand');

    const whCfg = sm ? sm.getWarehouseConfig() : null;
    const curCap = (sm && sm.inventory) ? sm.inventory.maxCapacity : (16 + (upg.capacity - 1) * 4);
    const nextCap = curCap + 4;
    const capCost = whCfg ? whCfg.cost : (200 * upg.capacity);

    if (bagTitleEl) bagTitleEl.textContent = `軍需行囊 (${curCap} ➔ ${nextCap}格)`;
    if (bagDescEl) bagDescEl.textContent = `目前可存放 ${curCap} 件裝備 ➔ 擴充後容量提升至 ${nextCap} 格，可儲備更多合成神裝`;
    if (bagBtnEl) bagBtnEl.textContent = `擴充 🪙${capCost.toLocaleString()}`;

    // 3. 裝備轉蛋機等級與經驗條 (#7 精簡排版：LV 接標題尾端、EXP 靠左)
    const gachaTitleEl = document.getElementById('camp-txt-gacha-title');
    const gachaExpEl = document.getElementById('camp-gacha-exp-text');
    const gachaBarEl = document.getElementById('camp-gacha-exp-bar');
    if (sm && sm.gachaEngine && (gachaTitleEl || gachaExpEl || gachaBarEl)) {
      const gExp = sm.gachaExp || 0;
      const gLvl = sm.gachaEngine.calculateLevel(gExp);
      const gCfg = sm.gachaEngine.getConfig(gLvl);
      const prevThreshold = gLvl > 1 ? (sm.gachaEngine.getConfig(gLvl - 1).expThreshold || 0) : 0;
      const nextThreshold = gCfg.expThreshold;
      const isMax = !nextThreshold || !isFinite(nextThreshold) || gLvl >= 8;

      if (gachaTitleEl) {
        gachaTitleEl.textContent = `裝備轉蛋機 LV.${gLvl}`;
      }
      if (isMax) {
        if (gachaExpEl) gachaExpEl.textContent = `EXP ${gExp} (MAX)`;
        if (gachaBarEl) gachaBarEl.style.width = '100%';
      } else {
        const span = Math.max(1, nextThreshold - prevThreshold);
        const pct = Math.max(0, Math.min(100, Math.round(((gExp - prevThreshold) / span) * 100)));
        if (gachaExpEl) gachaExpEl.textContent = `EXP ${gExp} / ${nextThreshold}`;
        if (gachaBarEl) gachaBarEl.style.width = `${pct}%`;
      }
    }

    // 4. 黃金礦坑活動關（取代原黃金討伐，每日上限 1 次，隨主線進度免費成長）
    const evTitleEl = document.getElementById('camp-txt-event-title');
    const evSubEl = document.getElementById('camp-txt-event-sub');
    const evBtnEl = document.getElementById('camp-btn-event-claim');
    if (sm && sm.goldMine && (evTitleEl || evBtnEl)) {
      const gmStatus = sm.goldMine.getStatus(sm.unlockedStageId || 1);
      if (!gmStatus.unlocked) {
        if (evTitleEl) evTitleEl.textContent = `⛏️ 黃金礦坑 🔒`;
        if (evSubEl) evSubEl.textContent = `第 20 關解鎖 · 每日免費採礦 1 次`;
        if (evBtnEl) {
          evBtnEl.disabled = true;
          evBtnEl.className = 'cr-btn cr-btn-disabled btn-small';
          evBtnEl.textContent = '🔒 未解鎖';
        }
      } else {
        if (evTitleEl) evTitleEl.textContent = `⛏️ 黃金礦坑（${gmStatus.tier.label}）`;
        if (evSubEl) {
          const nextHint = gmStatus.nextTier ? ` · ${gmStatus.nextTier.label} 升級` : ' · 已滿階';
          const countHint = gmStatus.unlimitedTestMode
            ? '測試無限次數中'
            : `今日剩餘 ${gmStatus.remainingAttempts}/${gmStatus.dailyLimit} 次`;
          evSubEl.textContent = `${countHint}${nextHint}`;
        }
        if (evBtnEl) {
          if (gmStatus.isClearedToday) {
            evBtnEl.disabled = false;
            evBtnEl.className = 'cr-btn cr-btn-disabled btn-small';
            evBtnEl.textContent = '✅ CLEAR';
          } else {
            evBtnEl.disabled = false;
            evBtnEl.className = 'cr-btn cr-btn-amber btn-small';
            evBtnEl.textContent = gmStatus.unlimitedTestMode
              ? '⛏️ 前往採礦 (∞)'
              : `⛏️ 前往採礦 (${gmStatus.remainingAttempts}/${gmStatus.dailyLimit})`;
          }
        }
      }
    }

  }

  function handleClaimEventStage() {
    if (typeof window.openGoldMine === 'function') {
      window.openGoldMine();
      return;
    }
    if (!window.appRouter || !window.appRouter.dailyLoopManager) return;
    const res = window.appRouter.dailyLoopManager.claimEventStageReward();
    if (!res.success) {
      showGamePopup(`⚠️ ${res.reason}`);
      return;
    }
    if (window.appRouter.audio) window.appRouter.audio.playVictory();
    window.appRouter.syncHud();
    renderCampUpgrades();
  }
  window.handleClaimEventStage = handleClaimEventStage;

  function openCampInfoModal(type) {
    const modal = document.getElementById('modal-camp-info');
    const titleEl = document.getElementById('camp-info-modal-title');
    const bodyEl = document.getElementById('camp-info-modal-body');
    if (!modal || !titleEl || !bodyEl || !window.appRouter) return;

    const sm = window.appRouter.stageManager;
    if (window.appRouter.audio) window.appRouter.audio.playClick();

    if (type === 'forge') {
      const curLv = sm.baseTier || 1;
      const curCfg = sm.getBaseTierConfig();
      const nextCfg = sm.getNextBaseTierConfig();
      const [r0, r1, r2] = curCfg.baseRange;
      const [w0, w1, w2] = curCfg.weights.map(w => Math.round(w * 100));

      titleEl.textContent = `🔨 皇家鐵匠鋪 LV.${curLv} 詳情`;
      let nextHtml = `<div style="color:#4ade80; font-weight:700; margin-top:8px;">👑 已達王國最高軍備等級！</div>`;
      if (nextCfg) {
        const [nr0, nr1, nr2] = nextCfg.baseRange;
        const [nw0, nw1, nw2] = nextCfg.weights.map(w => Math.round(w * 100));
        const gateHtml = nextCfg.minEquippedWeapon
          ? `<div style="color:#fbbf24; margin-top:4px;">⚠️ 前置門檻：需持有或穿戴 <b>數值 ${nextCfg.minEquippedWeapon.toLocaleString()}</b> 以上裝備</div>`
          : '';
        const majorTag = nextCfg.isMajor ? `<span style="background:#ef4444; color:#fff; font-size:0.65rem; padding:1px 5px; border-radius:4px; margin-left:4px;">大突破</span>` : '';
        nextHtml = `
          <div style="background:rgba(15,23,42,0.8); border:1px solid rgba(56,189,248,0.25); border-radius:8px; padding:10px; margin-top:8px;">
            <div style="color:#38bdf8; font-weight:800; margin-bottom:4px;">下一階：LV.${nextCfg.tier} ${nextCfg.name || ''}${majorTag}</div>
            <div>升級費用：<b style="color:#fbbf24;">🪙 ${nextCfg.cost.toLocaleString()}</b></div>
            <div>盤面產出：<b>${nr0}</b> (${nw0}%) / <b>${nr1}</b> (${nw1}%) / <b>${nr2}</b> (${nw2}%)</div>
            ${nr0 > r0 ? `<div style="color:#4ade80; margin-top:3px;">✨ 徹底淘汰低階裝備 ${r0}！</div>` : ''}
            ${gateHtml}
          </div>
        `;
      }

      bodyEl.innerHTML = `
        <div style="background:rgba(15,23,42,0.8); border:1px solid rgba(148,163,184,0.25); border-radius:8px; padding:10px;">
          <div style="color:#fbbf24; font-weight:800; margin-bottom:4px;">目前階級：LV.${curLv} ${curCfg.name || ''}</div>
          <div>盤面產出：<b>${r0}</b> (${w0}%) / <b>${r1}</b> (${w1}%) / <b>${r2}</b> (${w2}%)</div>
          <div style="font-size:0.72rem; color:#94a3b8; margin-top:4px;">提升鐵匠鋪可提高戰鬥盤面自然生成裝備的數值與高階機率，大幅加速 2048 合成節奏。</div>
        </div>
        ${nextHtml}
      `;
    } else if (type === 'gacha') {
      const gExp = sm.gachaExp || 0;
      const gLvl = sm.gachaEngine.calculateLevel(gExp);
      const gCfg = sm.gachaEngine.getConfig(gLvl);
      const rates = sm.gachaEngine.getRatesPreview(gLvl);
      const isMax = !gCfg.expThreshold || !isFinite(gCfg.expThreshold) || gLvl >= 8;

      titleEl.textContent = `🎰 裝備轉蛋機 LV.${gLvl} 詳情`;
      const ratesHtml = rates.map(r => `
        <div style="display:flex; justify-content:space-between; padding:3px 6px; border-bottom:1px solid rgba(148,163,184,0.12);">
          <span>裝備數值 <b style="color:#fbbf24;">${r.value}</b></span>
          <span style="color:#38bdf8; font-weight:700;">${r.percentage}</span>
        </div>
      `).join('');

      bodyEl.innerHTML = `
        <div style="background:rgba(15,23,42,0.8); border:1px solid rgba(251,191,36,0.25); border-radius:8px; padding:10px; margin-bottom:8px;">
          <div style="color:#fbbf24; font-weight:800;">${gCfg.name || `LV.${gLvl}`} (最高產出 ${gCfg.maxDropValue})</div>
          <div style="font-size:0.74rem; color:#cbd5e1; margin-top:3px;">
            累積抽數：<b>${gExp}</b> ${isMax ? '(已達最高級)' : `（再抽 <b>${Math.max(0, gCfg.expThreshold - gExp)}</b> 次升級至 LV.${gLvl + 1}）`}
          </div>
          <div style="font-size:0.72rem; color:#4ade80; margin-top:4px;">🎁 十連抽必得 1 件應急道具（40% 沙漏 / 35% 戰槌 / 25% 重弩）</div>
        </div>
        <div style="background:rgba(15,23,42,0.8); border:1px solid rgba(148,163,184,0.25); border-radius:8px; padding:8px;">
          <div style="font-size:0.74rem; color:#94a3b8; font-weight:700; margin-bottom:4px;">目前裝備掉落機率表：</div>
          ${ratesHtml}
        </div>
      `;
    } else if (type === 'bag') {
      const curCap = (sm && sm.inventory) ? sm.inventory.maxCapacity : 16;
      const whCfg = sm.getWarehouseConfig();
      const expLv = sm.warehouseExpansionLevel || 0;

      titleEl.textContent = `🎒 軍需行囊詳情`;
      bodyEl.innerHTML = `
        <div style="background:rgba(15,23,42,0.8); border:1px solid rgba(52,211,153,0.25); border-radius:8px; padding:10px;">
          <div>目前容量：<b style="color:#34d399;">${curCap} 格</b>（已擴充 ${expLv} 次）</div>
          <div style="margin-top:4px;">下次擴充：<b>+4 格</b>（提升至 <b>${curCap + 4} 格</b>）</div>
          <div style="margin-top:4px;">擴充費用：<b style="color:#fbbf24;">🪙 ${(whCfg ? whCfg.cost : 200).toLocaleString()}</b></div>
          <div style="font-size:0.74rem; color:#94a3b8; margin-top:8px;">擴充裝備庫容量可同時儲備更多轉蛋神兵，方便進行一鍵連環合成與囤積突破門檻武器。</div>
        </div>
      `;
    } else if (type === 'event') {
      const sc = window.appRouter.getDailyEconomyScaling(sm.unlockedStageId || 1);
      const tiers = window.appRouter.EVENT_STAGE_TIERS || [];
      titleEl.textContent = `🏆 黃金討伐與日常成長係數`;
      const rowsHtml = tiers.map(t => {
        const isCur = t.level === sc.eventLevel;
        const stRange = t.maxStage >= 999 ? `第 ${t.minStage} 關+` : `第 ${t.minStage}~${t.maxStage} 關`;
        const evHtml = t.unlocked
          ? `${t.name} (🪙${t.rewardGold.toLocaleString()})`
          : `<span style="color:#94a3b8; font-weight:600;">—（第21關開啟）</span>`;
        return `
          <div class="camp-scaling-row ${isCur ? 'is-current' : ''}">
            <span class="camp-scaling-cell">${isCur ? '👉 ' : ''}${stRange}</span>
            <span class="camp-scaling-cell col-mult">x${t.dailyMult.toFixed(1)}</span>
            <span class="camp-scaling-cell col-event">${evHtml}</span>
          </div>
        `;
      }).join('');

      bodyEl.innerHTML = `
        <div style="background:rgba(15,23,42,0.8); border:1px solid rgba(251,191,36,0.25); border-radius:8px; padding:10px; margin-bottom:8px; font-size:var(--font-body); line-height:1.45;">
          <div>目前主線進度：<b style="color:#38bdf8;">第 ${sm.unlockedStageId || 1} 關</b></div>
          <div style="margin-top:4px;">日常收益倍率：<b style="color:#4ade80;">x${sc.dailyMult.toFixed(1)}</b>（套用於簽到、每日任務、商店免費、廣告金幣）</div>
          <div style="margin-top:4px;">活動關卡等級：<b style="color:#fbbf24;">${sc.eventUnlocked ? `${sc.eventName} (每日 🪙${sc.eventRewardGold.toLocaleString()})` : '通過第 20 關開啟'}</b></div>
        </div>
        <div style="background:rgba(15,23,42,0.8); border:1px solid rgba(148,163,184,0.25); border-radius:8px; padding:10px;">
          <div style="font-size:var(--font-caption); color:#94a3b8; font-weight:800; margin-bottom:6px;">章節成長係數與活動關卡階梯表：</div>
          <div class="camp-scaling-table">
            <div class="camp-scaling-row camp-scaling-header">
              <span class="camp-scaling-cell">主線進度</span>
              <span class="camp-scaling-cell col-mult" style="color:#94a3b8;">日常倍率</span>
              <span class="camp-scaling-cell col-event" style="color:#94a3b8;">活動關卡</span>
            </div>
            ${rowsHtml}
          </div>
        </div>
      `;
    }

    modal.style.display = 'flex';
  }

  function closeCampInfoModal() {
    const modal = document.getElementById('modal-camp-info');
    if (modal) modal.style.display = 'none';
  }

  window.openCampInfoModal = openCampInfoModal;
  window.closeCampInfoModal = closeCampInfoModal;

  function upgradeCampBuilding(type) {

    if (!window.appRouter) return;
    const sm = window.appRouter.stageManager;
    const upg = getCampUpgrades();

    if (type === 'forge') {
      const btnEl = document.getElementById('camp-btn-forge-upgrade');
      const res = sm.upgradeBaseTier();
      if (!res.success) {
        showGamePopup(`⚠️ ${res.reason}`);
        return;
      }
      const spentCost = (res.tierConfig && res.tierConfig.cost) ? res.tierConfig.cost : 0;
      playButtonCoinSpendVfx(btnEl, spentCost);
      upg.forge = sm.baseTier;
      saveCampUpgrades(upg);
      if (window.appRouter.audio) window.appRouter.audio.playCoin();
      window.appRouter.syncHud();
      renderCampUpgrades();
      if (armoryGuideStep === 1) {
        startArmoryGuideStep(2);
      }
      return;
    }

    if (type === 'capacity') {
      const btnEl = document.getElementById('camp-btn-bag-expand');
      const res = sm.upgradeWarehouse();
      if (!res.success) {
        showGamePopup(`⚠️ ${res.reason}`);
        return;
      }
      playButtonCoinSpendVfx(btnEl, res.cost || 0);
      upg.capacity = (sm.warehouseExpansionLevel || 0) + 1;
      saveCampUpgrades(upg);
      if (window.appRouter.inventoryManager) {
        window.appRouter.inventoryManager.maxCapacity = sm.inventory.maxCapacity;
      }
      if (window.appRouter.audio) window.appRouter.audio.playCoin();
      window.appRouter.syncHud();
      renderCampUpgrades();
      renderGearInventory();
      return;
    }

  }







  // ----------------------------------------------------



  // GACHA & EQUIPMENT BACKPACK



  // ----------------------------------------------------



  function openQuickGachaModal() {



    switchMainTab('camp');



  }







  function closeQuickGachaModal() {



    const modal = document.getElementById('modal-quick-gacha');



    if (modal) {



      modal.classList.remove('active');

      modal.style.display = 'none';

    }




  }







  function handleQuickGachaPull(count) {



    if (!window.appRouter) return;



    const btnEl = count === 1
      ? document.getElementById('camp-btn-gacha-single')
      : document.getElementById('camp-btn-gacha-ten');

    const res = window.appRouter.performGacha(count);

    if (res.success && res.items) {
      const spentCost = res.cost || (count === 1 ? 100 : 1000);
      playButtonCoinSpendVfx(btnEl, spentCost);
      closeQuickGachaModal();
      showGachaResults(res.items);
      renderGearInventory();
      renderCampUpgrades();
      if (window.appRouter && window.appRouter.syncHud) window.appRouter.syncHud();
    }



  }







  function showGachaResults(items) {



    const modal = document.getElementById('modal-gacha-result');



    const grid = document.getElementById('gacha-result-cards');



    if (!modal || !grid) return;







    grid.innerHTML = '';



    items.forEach(it => {



      const v = it.value || it.val || 2;



      const card = document.createElement('div');



      card.className = `gear-cell tier-${v}`;



      card.style.cssText = 'aspect-ratio: 5 / 6; cursor: default;';



      card.innerHTML = `



        <img src="${getEquipImg(v)}" alt="裝備 ${v}">



        <span class="gear-val">${v}</span>



      `;



      grid.appendChild(card);



    });







    modal.classList.add('active');



    modal.style.display = 'flex';



  }







  function closeGachaResultModal() {



    const modal = document.getElementById('modal-gacha-result');



    if (modal) {



      modal.classList.remove('active');

      modal.style.display = 'none';

    }

    if (armoryGuideStep === 2) {
      startArmoryGuideStep(3);
    }



  }







  function openUpgradeCapacityModal() {



    switchMainTab('camp');



  }







  function closeUpgradeCapacityModal() {



    const modal = document.getElementById('modal-upgrade-capacity');



    if (modal) {



      modal.classList.remove('active');

      modal.style.display = 'none';

    }




  }







  function handleConfirmCapacityUpgrade() {



    upgradeCampBuilding('capacity');



    closeUpgradeCapacityModal();



    renderGearInventory();



  }







  function unequipActiveGear() {



    if (!window.appRouter) return;



    window.appRouter.unequipGear();



  }







  function closeGearPopover() {



    const existingBackdrop = document.getElementById('gear-popover-backdrop');



    if (existingBackdrop) existingBackdrop.remove();



    const existingPopover = document.getElementById('gear-action-popover');



    if (existingPopover) existingPopover.remove();



  }







  function openGearPopover(slotEl, it, isEq) {



    closeGearPopover();







    const backdrop = document.createElement('div');



    backdrop.className = 'gear-popover-backdrop';



    backdrop.id = 'gear-popover-backdrop';



    backdrop.onclick = (e) => {



      e.stopPropagation();



      closeGearPopover();



    };







    const popover = document.createElement('div');



    popover.className = 'gear-action-popover';



    popover.id = 'gear-action-popover';







    const rect = slotEl.getBoundingClientRect();



    const popoverWidth = 140;



    const popoverHeight = 90;



    let left = rect.left + (rect.width / 2) - (popoverWidth / 2);



    let top = rect.top - popoverHeight - 8;







    if (left < 10) left = 10;



    if (left + popoverWidth > window.innerWidth - 10) left = window.innerWidth - popoverWidth - 10;



    if (top < 10) {



      top = rect.bottom + 8;



    }







    popover.style.left = `${Math.round(left)}px`;



    popover.style.top = `${Math.round(top)}px`;







    // 1. Equip Button



    const equipBtn = document.createElement('button');



    equipBtn.type = 'button';



    equipBtn.className = 'popover-btn popover-btn-equip';



    if (isEq) {



      equipBtn.innerHTML = '🛡️ 已配戴中';



      equipBtn.style.opacity = '0.6';



      equipBtn.style.cursor = 'default';



    } else {



      equipBtn.innerHTML = '🗡️ 配戴出擊';



      equipBtn.onclick = (e) => {



        e.stopPropagation();



        closeGearPopover();



        window.appRouter.equipGearItem(it);



        renderGearInventory();



      };



    }



    popover.appendChild(equipBtn);







    // 2. Lock / Unlock Button



    const lockBtn = document.createElement('button');



    lockBtn.type = 'button';



    if (it.isLocked) {



      lockBtn.className = 'popover-btn popover-btn-unlock';



      lockBtn.innerHTML = '🔓 解除鎖定';



      lockBtn.onclick = (e) => {



        e.stopPropagation();



        it.isLocked = false;



        window.appRouter.saveInventory();



        closeGearPopover();



        renderGearInventory();



      };



    } else {



      lockBtn.className = 'popover-btn popover-btn-lock';



      lockBtn.innerHTML = '🔒 上鎖保存';



      lockBtn.onclick = (e) => {



        e.stopPropagation();



        it.isLocked = true;



        window.appRouter.saveInventory();



        closeGearPopover();



        renderGearInventory();



      };



    }



    popover.appendChild(lockBtn);







    document.body.appendChild(backdrop);



    document.body.appendChild(popover);



  }







  function handleOneKeyMerge() {



    if (!window.appRouter || !window.appRouter.inventoryManager) return;



    const im = window.appRouter.inventoryManager;



    const res = im.batchAutoMerge();

    // Telemetry LOG for batch auto merge
    const sm = window.appRouter.stageManager;
    if (sm && sm.telemetry && res && res.mergedCount > 0) {
      sm.telemetry.recordTownAction({
        action: 'BATCH_AUTO_MERGE',
        goldBefore: sm.gold,
        goldAfter: sm.gold,
        techTier: sm.baseTier,
        equippedPower: im.getEquippedPower(),
        detail: { mergedCount: res.mergedCount, remainingItems: im.items.map(it => it.value || it.val) }
      });
    }

    // #3: Always auto-equip the strongest item in inventory after merge
    if (typeof window.appRouter.autoEquipStrongest === 'function') {
      window.appRouter.autoEquipStrongest();
    }







    window.appRouter.saveInventory();



    renderGearInventory();







    if (res.mergedCount > 0) {
      if (window.appRouter.audio) window.appRouter.audio.playMerge();
      if (armoryGuideStep === 4) {
        finishArmoryGuide();
        showGamePopup(
          `🎉 合成了 ${res.mergedCount} 組神兵，最高達 (${res.highestCreated})！\n\n• 點選裝備：可「穿戴出戰」或「上鎖保護」\n• 強化戰力：取得新裝備或金幣後，記得常回【⛺ 軍備】與【🛡️ 裝備】`,
          '🏆 裝備與軍備教學完成'
        );
      } else {
        showGamePopup(`⚡ 一鍵合成完成！共合成 ${res.mergedCount} 組裝備，釋出 ${res.freedSlots} 格背包空間，最高合成等級 (${res.highestCreated})！`, '✨ 一鍵合成');
      }
    } else {
      if (armoryGuideStep === 4) {
        finishArmoryGuide();
        showGamePopup(
          '• 點選裝備：可「穿戴出戰」或「上鎖保護」\n• 強化戰力：取得新裝備或金幣後，記得常回【⛺ 軍備】與【🛡️ 裝備】',
          '🏆 裝備與軍備教學完成'
        );
      } else {
        showGamePopup('⚠️ 目前背包內沒有可供合成的未上鎖成對裝備（需有 2 件同階未鎖定裝備）。', '✨ 一鍵合成');
      }
    }
  }







  function renderGearInventory() {



    if (!window.appRouter) return;



    const im = window.appRouter.inventoryManager;



    const grid = document.getElementById('gear-grid-container');



    const capEl = document.getElementById('gear-txt-capacity');



    if (!grid) return;







    // Sort owned equipment in descending order (largest numbers at top!)



    if (Array.isArray(im.items)) {



      im.items.sort((a, b) => ((b.value || b.val || 0) - (a.value || a.val || 0)));



    }



    const items = im.items || [];



    const maxCap = im.maxCapacity || 16;



    if (capEl) capEl.textContent = `容量：${items.length} / ${maxCap}`;







    grid.innerHTML = '';



    const equipped = window.appRouter.getEquippedGear();







    // Render Equipped Gear preview in hero loadout



    const weaponCardImg = document.getElementById('deploy-gear-img');



    const weaponCardName = document.getElementById('deploy-gear-name');







    if (equipped) {



      const v = equipped.value || equipped.val || 2;



      const themes = window.appRouter.EQUIPMENT_THEMES || {};



      const realName = (themes[v] && themes[v].name) ? themes[v].name : (equipped.name && equipped.name !== '神兵' && equipped.name !== '神裝' ? equipped.name : '泥木劍');



      if (weaponCardImg) weaponCardImg.src = getEquipImg(v);



      if (weaponCardName) weaponCardName.textContent = `${realName} (${v})`;



      syncEquippedHeroVisuals(equipped);



    } else {



      if (weaponCardImg) weaponCardImg.src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="%2364748b" stroke-width="2"><circle cx="12" cy="12" r="9"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>';



      if (weaponCardName) weaponCardName.textContent = '未裝備神兵';



      syncEquippedHeroVisuals(null);



    }







    // Render backpack slots matching Prototype (.gear-cell.tier-X, 88% image scale, enlarged bottom-right value)



    for (let i = 0; i < maxCap; i++) {



      const slot = document.createElement('div');



      const it = items[i];



      if (it) {



        const v = it.value || it.val || 2;



        const isEq = equipped && (it.id === equipped.id);



        const isLocked = !!it.isLocked;



        slot.className = `gear-cell gear-slot-item tier-${v}${isEq ? ' equipped-slot' : ''}${isLocked ? ' is-locked' : ''}`;



        if (isEq) {



          slot.style.borderColor = '#fbbf24';



        }



        slot.innerHTML = `



          <img src="${getEquipImg(v)}" alt="裝備 ${v}">



          <span class="gear-val">${v}</span>



          ${isEq ? '<span style="position:absolute; top:4px; left:4px; font-size:0.65rem; background:#fbbf24; color:#000; border-radius:4px; padding:1px 4px; font-weight:900; box-shadow:0 1px 3px rgba(0,0,0,0.8); z-index:4;">E</span>' : ''}



          ${isLocked ? '<span class="gear-lock-badge">🔒</span>' : ''}



        `;



        slot.onclick = (e) => {



          e.stopPropagation();



          openGearPopover(slot, it, isEq);



        };



      } else {



        slot.className = 'gear-cell gear-slot-item empty-slot';



        slot.innerHTML = '<span style="color:#475569; font-size:0.8rem; font-weight:700;">空</span>';



      }



      grid.appendChild(slot);



    }



  }







  // ----------------------------------------------------



  // HERO LOADOUT & DETAILS



  // ----------------------------------------------------



  function renderHeroCards() {



    if (!window.appRouter) return;



    const sm = window.appRouter.stageManager;



    const selected = sm.getSelectedCharacter() || 'warrior';







    const heroes = [



      { key: 'warrior', name: '戰士', cardId: 'card-hero-warrior', btnId: 'btn-deploy-warrior' },



      { key: 'merchant', name: '戰地商人', cardId: 'card-hero-merchant', btnId: 'btn-deploy-merchant' },



      { key: 'archer', name: '精靈弓手', cardId: 'card-hero-archer', btnId: 'btn-deploy-archer' }



    ];







    heroes.forEach(h => {



      const card = document.getElementById(h.cardId);



      if (!card) return;



      const isCur = (selected === h.key);



      const lvl = sm.getCharacterSkillLevel(h.key);







      if (isCur) card.classList.add('active-deployed');



      else card.classList.remove('active-deployed');







      const titleEl = card.querySelector('.hero-card-title');



      if (titleEl) titleEl.textContent = `${h.name} LV.${lvl + 1}`;







      const deployBtn = document.getElementById(h.btnId);



      if (deployBtn) {



        if (isCur) {



          deployBtn.className = 'cr-btn cr-btn-amber';



          deployBtn.textContent = '上陣中';



          deployBtn.disabled = true;



        } else {



          deployBtn.className = 'cr-btn cr-btn-blue';



          deployBtn.textContent = '委派上陣';



          deployBtn.disabled = false;



        }



      }

      const upgBtn = document.getElementById(`btn-upgrade-${h.key}`);
      if (upgBtn && typeof sm.getCharacterUpgradeInfo === 'function') {
        const info = sm.getCharacterUpgradeInfo(h.key);
        if (info.isMax) {
          upgBtn.className = 'cr-btn cr-btn-disabled';
          upgBtn.textContent = '已滿級';
          upgBtn.disabled = true;
        } else {
          upgBtn.className = 'cr-btn cr-btn-green';
          upgBtn.textContent = `升級 🪙 ${Number(info.nextCost).toLocaleString()}`;
          upgBtn.disabled = false;
        }
      }

      if (isCur) {
        const deployNameEl = document.getElementById('deploy-hero-name');
        if (deployNameEl) {
          deployNameEl.textContent = `${h.name} (LV.${lvl + 1})`;
        }
      }



    });



  }







  function openHeroDetailModal(heroKey) {



    window.currentHeroModalKey = heroKey;



    const modal = document.getElementById('modal-hero-detail');



    if (!modal || !window.appRouter) return;







    const sm = window.appRouter.stageManager;



    const curLevel = sm.getCharacterSkillLevel(heroKey);



    const isSelected = sm.getSelectedCharacter() === heroKey;







    const HERO_NAMES = {



      warrior: '戰士 (Warrior)',



      merchant: '戰地商人 (Merchant)',



      archer: '精靈弓手 (Archer)'



    };



    const HERO_SKILLS = {



      warrior: '十字衝擊 (斬斷十字障礙物)',



      merchant: '點石成金 (將低階物資轉為金幣)',



      archer: '精準箭雨 (鎖定消除指定目標)'



    };







    const titleEl = document.getElementById('modal-hero-title');



    const levelEl = document.getElementById('modal-hero-level');



    const descEl = document.getElementById('modal-hero-desc');



    const deployBtn = document.getElementById('modal-bottom-deploy-btn');



    const upgBtn = document.getElementById('modal-upgrade-btn');







    if (titleEl) titleEl.textContent = HERO_NAMES[heroKey] || heroKey;



    if (levelEl) levelEl.textContent = `等級：LV.${curLevel + 1} ${curLevel >= 4 ? '(已達最高)' : ''}`;



    if (descEl) descEl.textContent = HERO_SKILLS[heroKey] || '';







    if (deployBtn) {



      if (isSelected) {



        deployBtn.disabled = true;



        deployBtn.className = 'cr-btn cr-btn-amber btn-medium';



        deployBtn.innerHTML = '<span>上陣中</span>';



      } else {



        deployBtn.disabled = false;



        deployBtn.className = 'cr-btn cr-btn-blue btn-medium';



        deployBtn.innerHTML = '<span>委派上陣</span>';



      }



    }







    if (upgBtn) {



      const cost = Math.floor(200 * Math.pow(1.5, curLevel));



      if (curLevel >= 4) {



        upgBtn.disabled = true;



        upgBtn.className = 'cr-btn cr-btn-disabled btn-medium';



        upgBtn.textContent = '技能已滿級';



      } else {



        upgBtn.disabled = false;



        upgBtn.className = 'cr-btn cr-btn-green btn-medium';



        upgBtn.textContent = `技能升級 🪙${cost.toLocaleString()}`;



      }



    }







    modal.classList.add('active');



    modal.style.display = 'flex';



  }







  function closeHeroDetailModal() {



    const modal = document.getElementById('modal-hero-detail');



    if (modal) {



      modal.classList.remove('active');

      modal.style.display = 'none';

    }




  }







  function deployFromModal() {



    if (window.currentHeroModalKey) {



      deployHero(window.currentHeroModalKey);



      openHeroDetailModal(window.currentHeroModalKey);



    }



  }







  function upgradeHeroFromModal() {



    if (window.currentHeroModalKey) {



      upgradeHero(window.currentHeroModalKey);



      openHeroDetailModal(window.currentHeroModalKey);



    }



  }







  function deployHero(heroKey) {



    if (!window.appRouter) return;



    const sm = window.appRouter.stageManager;



    const res = sm.selectCharacter(heroKey);



    if (res.success) {



      if (window.appRouter.audio) window.appRouter.audio.playClick();



      renderHeroCards();



    }



  }







  function upgradeHero(heroKey) {

    if (!window.appRouter) return;

    const sm = window.appRouter.stageManager;

    const res = sm.upgradeCharacterSkill(heroKey);

    if (res.success) {

      const vfxAnchor = document.getElementById(`btn-upgrade-${heroKey}`) || document.getElementById('modal-upgrade-btn');
      playButtonCoinSpendVfx(vfxAnchor, res.cost || 0);

      if (window.appRouter.audio) window.appRouter.audio.playVictory();

      renderHeroCards();

      const modal = document.getElementById('modal-hero-detail');
      if (modal && modal.classList.contains('active') && window.currentHeroModalKey === heroKey) {
        openHeroDetailModal(heroKey);
      }

      window.appRouter.syncHud();

      showGamePopup(`🎉 升級成功！英雄目前技能等級提升至 LV.${(res.level || 0) + 1}（冷卻縮減至 ${res.cooldown} 步）！`);



    } else {



      showGamePopup(`⚠️ 升級失敗：${res.reason || '金幣不足！'}`);



    }



  }







  // ----------------------------------------------------



  // SHOP MONETIZATION & PRIVILEGES



  // ----------------------------------------------------



  function syncShopDisplay() {



    if (!window.appRouter) return;



    const sm = window.appRouter.stageManager;



    const dlm = window.appRouter.dailyLoopManager;







    // 1. No ads pass



    const passBtn = document.getElementById('shop-btn-pass-price');



    if (passBtn) {



      if (sm.hasNoAdsPass) {



        passBtn.disabled = true;



        passBtn.className = 'cr-btn cr-btn-disabled btn-small';



        passBtn.textContent = '已擁有特權';



      } else {



        passBtn.disabled = false;



        passBtn.className = 'cr-btn cr-btn-green btn-small';



        passBtn.textContent = 'NT$ 150 終身免除廣告';



      }



    }







    // 2. Daily Free supplies



    const freeBtn = document.getElementById('shop-btn-free');



    if (freeBtn && dlm) {



      if (dlm.state.shopGiftClaimedToday) {



        freeBtn.disabled = true;



        freeBtn.className = 'cr-btn cr-btn-disabled btn-medium';



        freeBtn.textContent = '今日已領取';



      } else {



        freeBtn.disabled = false;



        freeBtn.className = 'cr-btn cr-btn-blue btn-medium';



        freeBtn.textContent = '免費領取';



      }



    }







    // 3. Daily Ad Reward



    const adBtn = document.getElementById('shop-btn-ad');



    const adLeftTxt = document.getElementById('shop-txt-ad-left');



    if (adBtn) {



      const remain = sm.dailyAdRemain !== undefined ? sm.dailyAdRemain : 3;



      if (adLeftTxt) adLeftTxt.textContent = `今日剩餘：${remain} / 3 次`;



      if (remain <= 0) {



        adBtn.disabled = true;



        adBtn.className = 'cr-btn cr-btn-disabled btn-medium';



        adBtn.textContent = '今日已領完';



      } else {



        adBtn.disabled = false;



        adBtn.className = 'cr-btn cr-btn-amber btn-medium';



        adBtn.textContent = sm.hasNoAdsPass ? '直接領取 (免廣告)' : '觀看廣告';



      }



    }







    // 4. Infinite stamina pass



    const staminaBtn = document.getElementById('shop-btn-stamina-price');



    if (staminaBtn) {



      if (sm.hasUnlimitedStamina) {



        staminaBtn.disabled = true;



        staminaBtn.className = 'cr-btn cr-btn-disabled btn-small';



        staminaBtn.textContent = '已擁有特權';



      } else {



        staminaBtn.disabled = false;



        staminaBtn.className = 'cr-btn cr-btn-purple btn-small';



        staminaBtn.textContent = 'NT$ 90 即刻開通';



      }



    }



  }







  function buyNoAdsPass() {



    if (!window.appRouter) return;



    window.appRouter.stageManager.buyNoAdsPass();



    syncShopDisplay();



    if (window.appRouter.audio) window.appRouter.audio.playVictory();



    showGamePopup('🎉 恭喜成功開通「終身免廣告 PASS」！\n所有廣告直接跳過，暢享零等待！');



  }







  function buyUnlimitedStamina() {



    if (!window.appRouter) return;



    window.appRouter.stageManager.buyUnlimitedStaminaPass();



    syncShopDisplay();



    window.appRouter.syncHud();



    if (window.appRouter.audio) window.appRouter.audio.playVictory();



    showGamePopup('⚡ 恭喜成功開通「無限體力特權」！\n戰敗不再扣除體力，盡情暢玩冒險關卡！');



  }







  function claimShopDailyGift() {



    if (!window.appRouter || !window.appRouter.dailyLoopManager) return;



    const res = window.appRouter.dailyLoopManager.claimShopGift();



    if (res.success) {



      window.appRouter.syncHud();



      syncShopDisplay();



      if (window.appRouter.audio) window.appRouter.audio.playCoin();



      showGamePopup('🎁 每日免費物資已領取：獲得 +200 🪙 金幣！');



    } else {



      showGamePopup('⚠️ 今日免費物資已領取完畢，請明日再來！');



    }



  }







  function watchAdForGold() {



    if (!window.appRouter) return;



    const sm = window.appRouter.stageManager;



    const res = sm.claimDailyAdReward();



    if (res.success) {



      window.appRouter.syncHud();



      syncShopDisplay();



      if (window.appRouter.audio) window.appRouter.audio.playCoin();



      showGamePopup(`🎉 領取成功：獲得 +${res.reward} 🪙 金幣！`);



    } else {



      showGamePopup(`⚠️ ${res.reason || '今日廣告獎勵已全數領取完畢！'}`);



    }



  }







  function claimTestRecharge() {



    if (!window.appRouter) return;



    const sm = window.appRouter.stageManager;



    sm.claimTestGold(50000);



    sm.claimTestItems(5);



    window.appRouter.syncHud();



    if (window.appRouter.audio) window.appRouter.audio.playVictory();



    showGamePopup('👑 皇家金幣袋儲值成功！已獲得 +50,000 🪙 金幣與各道具 +5！');



  }







  function showStaminaInfo() {



    if (!window.appRouter) return;



    const sm = window.appRouter.stageManager;



    if (sm.hasUnlimitedStamina) {
      showGamePopup('⚡ 您已啟用「無限體力特權」，冒險不耗體力，暢享無限制通關！');
    } else {
      openStaminaModal();
    }
  }

  let _staminaModalTimer = null;

  function syncStaminaModal() {
    if (!window.appRouter || !window.appRouter.stageManager) return;
    const sm = window.appRouter.stageManager;
    const rec = sm.checkStaminaRecovery(true);
    if (rec && rec.recovered > 0 && typeof window.appRouter.syncHud === 'function') {
      window.appRouter.syncHud();
    }

    const titleEl = document.getElementById('stamina-modal-title');
    const descEl = document.getElementById('stamina-modal-desc');
    const countdownEl = document.getElementById('stamina-modal-countdown');
    const adBtn = document.getElementById('btn-stamina-watch-ad');

    const cur = sm.stamina;
    const max = sm.maxStamina || 5;
    const isFull = sm.hasUnlimitedStamina || cur >= max;

    if (titleEl) {
      if (sm.hasUnlimitedStamina) {
        titleEl.textContent = '無限體力特權';
      } else if (cur <= 0) {
        titleEl.textContent = '體力不足！';
      } else if (isFull) {
        titleEl.textContent = '體力全滿中';
      } else {
        titleEl.textContent = '體力恢復中';
      }
    }

    if (descEl) {
      const statusLine = cur <= 0
        ? `當前體力已耗盡（${cur} / ${max}）！`
        : (isFull ? `當前體力已全滿（${cur} / ${max}）！` : `當前體力：${cur} / ${max}`);
      descEl.innerHTML = `${statusLine}<br>勝利闖關不扣體力，戰敗需休整補給。`;
    }

    if (countdownEl) {
      if (sm.hasUnlimitedStamina) {
        countdownEl.textContent = '⚡ 無限體力特權生效中';
        countdownEl.style.color = '#34d399';
      } else if (isFull) {
        countdownEl.textContent = '✅ 體力已全滿，無需等待恢復';
        countdownEl.style.color = '#34d399';
      } else {
        const remMs = typeof sm.getStaminaRecoveryRemainingMs === 'function'
          ? sm.getStaminaRecoveryRemainingMs()
          : 0;
        const totalSec = Math.max(0, Math.ceil(remMs / 1000));
        const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
        const ss = String(totalSec % 60).padStart(2, '0');
        countdownEl.textContent = `⏳ 下次恢復 1 點倒數：${mm}:${ss}`;
        countdownEl.style.color = '#fbbf24';
      }
    }

    if (adBtn) {
      if (isFull) {
        adBtn.className = 'cr-btn cr-btn-disabled btn-medium';
        adBtn.textContent = '📺 觀看廣告補滿體力（已全滿）';
      } else {
        adBtn.className = 'cr-btn cr-btn-amber btn-medium';
        adBtn.textContent = `📺 觀看廣告補滿體力（${cur} → ${max}）`;
      }
    }
  }

  function openStaminaModal() {
    const emptyModal = document.getElementById('modal-stamina-empty');
    if (!emptyModal) return;
    syncStaminaModal();
    emptyModal.classList.add('active');
    emptyModal.style.display = 'flex';
    if (_staminaModalTimer) clearInterval(_staminaModalTimer);
    _staminaModalTimer = setInterval(() => {
      const m = document.getElementById('modal-stamina-empty');
      if (!m || m.style.display === 'none') {
        clearInterval(_staminaModalTimer);
        _staminaModalTimer = null;
        return;
      }
      syncStaminaModal();
    }, 1000);
  }

  function closeStaminaModal() {
    if (_staminaModalTimer) {
      clearInterval(_staminaModalTimer);
      _staminaModalTimer = null;
    }
    const emptyModal = document.getElementById('modal-stamina-empty');
    if (emptyModal) {
      emptyModal.style.display = 'none';
      emptyModal.classList.remove('active');
    }
  }

  function watchAdRefillStamina() {
    if (!window.appRouter || !window.appRouter.stageManager) return;
    const sm = window.appRouter.stageManager;
    sm.checkStaminaRecovery(true);
    if (sm.hasUnlimitedStamina || sm.stamina >= sm.maxStamina) {
      showGamePopup('體力全滿中', '⚡ 體力提示');
      syncStaminaModal();
      return;
    }
    sm.refillStamina(sm.maxStamina);
    if (typeof window.appRouter.syncHud === 'function') window.appRouter.syncHud();
    if (window.appRouter.audio) window.appRouter.audio.playVictory();
    syncStaminaModal();
    showGamePopup(`✅ 宣傳短片觀看完成！體力已補滿至 ${sm.stamina} / ${sm.maxStamina}！`);
  }

  window.syncStaminaModal = syncStaminaModal;
  window.openStaminaModal = openStaminaModal;
  window.closeStaminaModal = closeStaminaModal;
  window.watchAdRefillStamina = watchAdRefillStamina;







  // ----------------------------------------------------



  // REAL COMPENDIUM VIEW



  // ----------------------------------------------------



  function switchCompTab(tab) {



    window.currentCompTab = tab;



    document.querySelectorAll('.comp-tab-btn').forEach(b => b.classList.remove('active'));



    const btn = document.getElementById(`comp-tab-${tab}`);



    if (btn) btn.classList.add('active');
    if (tab === 'developer' && typeof window.syncDevDateDisplay === 'function') {
      window.syncDevDateDisplay();
    }



    renderCompendiumView();



  }







  function renderCompendiumView() {
    const tab = window.currentCompTab || 'monsters';
    const area = document.getElementById('compendium-content-area');
    if (!area || !window.appRouter) return;

    area.innerHTML = '';
    const maxU = getMaxUnlocked();
    const equipped = window.appRouter.getEquippedGear();
    const equippedVal = equipped ? (equipped.value || equipped.val || 2) : 2;

    if (tab === 'monsters') {
      // #5: Strictly compute encountered monsters from stages actually reached (<= maxU)
      const encounteredSet = new Set();
      const stageConfigs = window.appRouter.STAGE_CONFIGS || [];
      for (const st of stageConfigs) {
        if (!st || st.id > maxU) continue;
        const chId = st.chapter || 1;
        for (const mDef of (st.monsters || [])) {
          if (typeof mDef === 'object' && mDef !== null) {
            encounteredSet.add(`${chId}:${mDef.value}`);
            if (mDef.splitOnDeath && mDef.splitValue) {
              encounteredSet.add(`${chId}:${mDef.splitValue}`);
            }
          } else {
            encounteredSet.add(`${chId}:${mDef}`);
          }
        }
      }

      const rawChapters = window.appRouter.CHAPTER_CONFIGS || [];
      const chapterList = rawChapters.length > 0
        ? rawChapters.map(c => ({
            id: c.id,
            name: c.name,
            stageDesc: c.id === 0 ? 'Tutorial' : `Stage ${c.range[0]}~${c.range[1]}`,
            icon: c.icon || '⚔️'
          }))
        : [
            { id: 0, name: '序章：新手訓練所', stageDesc: 'Tutorial', icon: '🎯' },
            { id: 1, name: '第一章：微風之境', stageDesc: 'Stage 1~40', icon: '🌲' }
          ];

      const pools = window.appRouter.CHAPTER_MONSTER_POOLS || {};

      chapterList.forEach(ch => {
        const pool = pools[ch.id] || pools[String(ch.id)] || {};
        const monstersObj = pool.monsters || {};
        const monsters = Object.keys(monstersObj).map(v => ({
          val: Number(v),
          ...monstersObj[v]
        })).sort((a, b) => a.val - b.val);

        if (monsters.length === 0) return;

        const sec = document.createElement('div');
        sec.className = 'comp-group-section';

        let unlockedCount = 0;
        monsters.forEach(m => {
          const isUnlocked = (ch.id === 0) || encounteredSet.has(`${ch.id}:${m.val}`);
          if (isUnlocked) unlockedCount++;
        });

        const title = document.createElement('div');
        title.className = 'comp-group-title';
        title.innerHTML = `
          <span>${ch.icon} ${ch.name} <span style="font-size:0.75rem; color:#94a3b8; font-weight:normal;">(${ch.stageDesc})</span> <span style="font-size:0.75rem; color:#38bdf8; font-weight:700;">(${unlockedCount}/${monsters.length} 已解鎖)</span></span>
          <span class="collapse-arrow">▼</span>
        `;
        sec.appendChild(title);

        const grid = document.createElement('div');
        grid.className = 'compendium-grid';

        title.onclick = () => {
          const isCollapsed = grid.classList.toggle('collapsed');
          const arrow = title.querySelector('.collapse-arrow');
          if (arrow) arrow.textContent = isCollapsed ? '▲' : '▼';
        };

        monsters.forEach(m => {
          const isUnlocked = (ch.id === 0) || encounteredSet.has(`${ch.id}:${m.val}`);
          const card = document.createElement('div');
          card.style.aspectRatio = '5 / 6';

          const imgSrc = m.clayImg || getMonsterImg(m.val, ch.id);

          if (isUnlocked) {
            card.className = 'compendium-card';
            card.innerHTML = `
              <img src="${imgSrc}" onerror="this.src='assets/images/monsters_clay/monster_ch01_08.png'" style="width:48px; height:48px; object-fit:contain;" alt="${m.name}">
              <span style="font-size:0.75rem; color:#f8fafc; font-weight:bold; text-align:center; margin-top:2px;">${m.name}</span>
              <span style="font-size:0.65rem; color:#fbbf24; font-weight:800;">${m.val}</span>
            `;
          } else {
            card.className = 'compendium-card locked-silhouette';
            card.innerHTML = `
              <img class="comp-silhouette-img" src="${imgSrc}" onerror="this.src='assets/images/monsters_clay/monster_ch01_08.png'" style="width:48px; height:48px; object-fit:contain;" alt="???">
              <span class="locked-mystery-badge">？</span>
              <span style="font-size:0.75rem; color:#64748b; font-weight:bold; text-align:center; margin-top:2px;">??? (未解鎖)</span>
              <span style="font-size:0.65rem; color:#475569; font-weight:800;">${m.val}</span>
            `;
          }
          grid.appendChild(card);
        });

        sec.appendChild(grid);
        area.appendChild(sec);
      });

      // 終極超越：盤面合成魔物 (524,288)
      const specialSec = document.createElement('div');
      specialSec.className = 'comp-group-section';
      const mThemes = window.appRouter.MONSTER_THEMES || {};
      const m524 = mThemes[524288] || { name: '混沌吞天獸', badge: '🪐' };
      const isUnl524 = maxU >= 40;
      specialSec.innerHTML = `
        <div class="comp-group-title">
          <span>🌌 終極超越：盤面合成魔物 <span style="font-size:0.75rem; color:#a855f7; font-weight:700;">(Special Fusion)</span></span>
        </div>
        <div class="comp-group-grid">
          <div class="comp-card ${isUnl524 ? '' : 'locked-silhouette'}">
            <div class="comp-card-val">524288</div>
            <div class="comp-card-img-wrap">
              <img src="assets/images/monsters_clay/monster_ch08_262144.png" alt="${m524.name}" class="${isUnl524 ? '' : 'silhouette-img'}" onerror="this.style.display='none';this.nextElementSibling.style.display='block';">
              <span class="comp-card-icon ${isUnl524 ? '' : 'silhouette-icon'}" style="display:none;">${m524.badge || '🪐'}</span>
              ${isUnl524 ? '' : '<div class="silhouette-overlay">❓</div>'}
            </div>
            <div class="comp-card-name ${isUnl524 ? '' : 'locked-name'}">${isUnl524 ? m524.name : '??? (未解鎖)'}</div>
          </div>
        </div>
      `;
      area.appendChild(specialSec);

    } else if (tab === 'gears') {
      const equipThemes = window.appRouter.EQUIPMENT_THEMES || {};
      const GEAR_CYCLES = [
        { name: '⚔️ 新手冒險套裝 (Cycle 1)', tiers: [2, 4, 8, 16] },
        { name: '🛡️ 王國騎士套裝 (Cycle 2)', tiers: [32, 64, 128, 256] },
        { name: '✨ 聖殿神使套裝 (Cycle 3)', tiers: [512, 1024, 2048, 4096] },
        { name: '👑 創世神尊套裝 (Cycle 4)', tiers: [8192, 16384, 32768, 65536] },
        { name: '🌌 萬古極限套裝 (Cycle 5)', tiers: [131072, 262144, 524288] }
      ];

      GEAR_CYCLES.forEach(cycle => {
        const sec = document.createElement('div');
        sec.className = 'comp-group-section';

        let unlockedCount = 0;
        cycle.tiers.forEach(val => {
          if (val <= equippedVal || val <= 4 || maxU >= 5) unlockedCount++;
        });

        const title = document.createElement('div');
        title.className = 'comp-group-title';
        title.innerHTML = `
          <span>${cycle.name} <span style="font-size:0.75rem; color:#38bdf8; font-weight:700;">(${unlockedCount}/${cycle.tiers.length} 已解鎖)</span></span>
          <span class="collapse-arrow">▼</span>
        `;
        sec.appendChild(title);

        const grid = document.createElement('div');
        grid.className = 'compendium-grid';

        title.onclick = () => {
          const isCollapsed = grid.classList.toggle('collapsed');
          const arrow = title.querySelector('.collapse-arrow');
          if (arrow) arrow.textContent = isCollapsed ? '▲' : '▼';
        };

        cycle.tiers.forEach(val => {
          const theme = equipThemes[val] || { name: '神裝', badge: '⚔️' };
          const isUnlocked = val <= equippedVal || val <= 4 || maxU >= 5;
          const card = document.createElement('div');
          card.style.aspectRatio = '5 / 6';

          const imgSrc = getEquipImg(val);

          if (isUnlocked) {
            card.className = 'compendium-card';
            card.innerHTML = `
              <img src="${imgSrc}" onerror="this.src='assets/images/equipment_clay/equip_01.png'" style="width:44px; height:44px; object-fit:contain;" alt="${theme.name}">
              <span style="font-size:0.75rem; color:#38bdf8; font-weight:bold; text-align:center; margin-top:2px;">${theme.name}</span>
              <span style="font-size:0.65rem; color:#fbbf24; font-weight:800;">${val}</span>
            `;
          } else {
            card.className = 'compendium-card locked-silhouette';
            card.innerHTML = `
              <img class="comp-silhouette-img" src="${imgSrc}" onerror="this.src='assets/images/equipment_clay/equip_01.png'" style="width:44px; height:44px; object-fit:contain;" alt="???">
              <span class="locked-mystery-badge">？</span>
              <span style="font-size:0.75rem; color:#64748b; font-weight:bold; text-align:center; margin-top:2px;">??? (未解鎖)</span>
              <span style="font-size:0.65rem; color:#475569; font-weight:800;">${val}</span>
            `;
          }
          grid.appendChild(card);
        });

        sec.appendChild(grid);
        area.appendChild(sec);
      });

    } else if (tab === 'heroes') {
      const heroThemes = window.appRouter.HERO_THEMES || {};
      const allVals = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288];

      const sec = document.createElement('div');
      sec.className = 'comp-group-section';

      let unlockedCount = 0;
      allVals.forEach(v => {
        if (v <= 16 || maxU >= 5) unlockedCount++;
      });

      const title = document.createElement('div');
      title.className = 'comp-group-title';
      title.innerHTML = `
        <span>👑 王國勇者神話階梯 (Hero Evolution) <span style="font-size:0.75rem; color:#38bdf8; font-weight:700;">(${unlockedCount}/${allVals.length} 已解鎖)</span></span>
        <span class="collapse-arrow">▼</span>
      `;
      sec.appendChild(title);

      const grid = document.createElement('div');
      grid.className = 'compendium-grid';

      title.onclick = () => {
        const isCollapsed = grid.classList.toggle('collapsed');
        const arrow = title.querySelector('.collapse-arrow');
        if (arrow) arrow.textContent = isCollapsed ? '▲' : '▼';
      };

      allVals.forEach(v => {
        const theme = heroThemes[v] || { name: '勇者', badge: '👑' };
        const isUnlocked = v <= 16 || maxU >= 5;
        const card = document.createElement('div');
        card.style.aspectRatio = '5 / 6';

        const imgSrc = getHeroImg(v);

        if (isUnlocked) {
          card.className = 'compendium-card';
          card.innerHTML = `
            <img src="${imgSrc}" onerror="this.src='assets/images/hero_knight/hero_01.png'" style="width:48px; height:48px; object-fit:contain;" alt="${theme.name}">
            <span style="font-size:0.75rem; color:#f8fafc; font-weight:bold; text-align:center; margin-top:2px;">${theme.name}</span>
            <span style="font-size:0.65rem; color:#38bdf8; font-weight:800;">${v}</span>
          `;
        } else {
          card.className = 'compendium-card locked-silhouette';
          card.innerHTML = `
            <img class="comp-silhouette-img" src="${imgSrc}" onerror="this.src='assets/images/hero_knight/hero_01.png'" style="width:48px; height:48px; object-fit:contain;" alt="???">
            <span class="locked-mystery-badge">？</span>
            <span style="font-size:0.75rem; color:#64748b; font-weight:bold; text-align:center; margin-top:2px;">??? (未解鎖)</span>
            <span style="font-size:0.65rem; color:#475569; font-weight:800;">${v}</span>
          `;
        }
        grid.appendChild(card);
      });

      sec.appendChild(grid);
      area.appendChild(sec);
    }
  }

  // ----------------------------------------------------




  // SETTINGS & SAVE RESET



  // ----------------------------------------------------



  function openSettingsModal() {



    const chkInstant = document.getElementById('setting-instant-skill');



    if (chkInstant) {



      chkInstant.checked = (_edGet('rpg_2048_instant_skill_ready') === 'true');



    }



    const modal = document.getElementById('modal-settings');



    if (modal) {



      modal.classList.add('active');



      modal.style.zIndex = '11000';
      modal.style.display = 'flex';



    }



  }







  function closeSettingsModal() {



    const modal = document.getElementById('modal-settings');



    if (modal) {



      modal.classList.remove('active');

      modal.style.display = 'none';

    }




  }







  function changeLanguageFromSelect(lang) {



    if (lang) setLanguage(lang);



  }







  function switchSettingTab(tab) {



    document.querySelectorAll('.settings-tab-btn').forEach(b => b.classList.remove('active'));



    document.querySelectorAll('.settings-pane').forEach(p => p.classList.remove('active'));







    const btn = document.getElementById(`btn-stab-${tab}`) || document.getElementById(`btn-sett-tab-${tab}`);



    const pane = document.getElementById(`pane-setting-${tab}`) || document.getElementById(`sett-pane-${tab}`);







    if (btn) btn.classList.add('active');
    if (tab === 'developer' && typeof window.syncDevDateDisplay === 'function') {
      window.syncDevDateDisplay();
    }



    if (pane) pane.classList.add('active');



  }







  function changeThemeSkin(skin) {



    _edSet('rpg_2048_theme_skin', skin);



    if (window.appRouter && window.appRouter.viewRenderer) {



      window.appRouter.viewRenderer.setThemeSkin(skin);



    }



  }







  function changeTileStyle(style) {



    _edSet('rpg_2048_icon_style', style);



    if (window.appRouter && window.appRouter.viewRenderer) {



      window.appRouter.viewRenderer.setIconStyle(style);



    }



  }







  function toggleInstantSkill(enabled) {



    _edSet('rpg_2048_instant_skill_ready', enabled ? 'true' : 'false');



    if (window.appRouter) {



      window.appRouter.instantSkillMode = enabled;



      if (window.appRouter.stageManager && enabled) {



        const maxCd = window.appRouter.stageManager.getCharacterSkillCooldown();



        window.appRouter.stageManager.skillChargeTurns = maxCd;



        window.appRouter.stageManager.isSkillReady = true;



        window.appRouter.updateSkillUI();



      }



    }



  }







  function handleResetTutorial() {



    _edRemove('2048RPG_Tutorial_Completed');



    if (window.appRouter && window.appRouter.stageManager && window.appRouter.stageManager.tutorialManager) {



      window.appRouter.stageManager.tutorialManager.setCompleted(false);



    }



    window.currentSelectedStage = 0;



    renderAdventureStage(0);



    closeSettingsModal();



    showGamePopup('🔄 新手教學記錄已重置！即刻為您開啟新手教學。');



    if (window.appRouter && typeof window.appRouter.startTutorialCombat === 'function') {



      window.appRouter.startTutorialCombat();



    }



  }







  function replayTutorialCombat() {



    closeSettingsModal();



    _edRemove('2048RPG_Tutorial_Completed');



    if (window.appRouter && window.appRouter.stageManager && window.appRouter.stageManager.tutorialManager) {



      window.appRouter.stageManager.tutorialManager.setCompleted(false);



    }



    window.currentSelectedStage = 0;



    if (window.appRouter && typeof window.appRouter.startTutorialCombat === 'function') {



      window.appRouter.startTutorialCombat();



    }



  }







  function handleResetAllSaveData() {



    const keysToRemove = [];



    for (let i = 0; i < localStorage.length; i++) {



      const k = localStorage.key(i);



      const edProf = _getEdProfile();
      const edPrefix = edProf.storagePrefix || '';
      const isCurrentEditionKey = edPrefix ? k.startsWith(edPrefix) : false;
      const isLegacyKey = (edProf.edition !== 'v4_threes') && (k.startsWith('rpg_2048') || k.startsWith('2048RPG') || k === 'rpg_2048_inventory_v2' || k === 'rpg_2048_equipped_gear');
      if (k && (isCurrentEditionKey || k === edProf.saveKey || isLegacyKey)) {



        keysToRemove.push(k);



      }



    }



    keysToRemove.forEach(k => localStorage.removeItem(k));







    if (window.appRouter) {



      window.appRouter.stageManager.resetSaveData();



      if (window.appRouter.stageManager.tutorialManager) {



        window.appRouter.stageManager.tutorialManager.setCompleted(false);



      }



      if (window.appRouter.dailyLoopManager) {



        window.appRouter.dailyLoopManager.resetAll();



      }



      window.appRouter.initInventoryManager();



      window.appRouter.syncHud();



    }







    window.currentSelectedStage = 0;



    saveCampUpgrades({ forge: 1, capacity: 1, afk: 1 });







    renderAdventureStage(0);



    renderGearInventory();



    renderHeroCards();



    renderCampUpgrades();



    renderCompendiumView();



    syncShopDisplay();







    closeSettingsModal();



    showGamePopup('🗑️ 本地存檔已徹底重置！所有進度、金幣與裝備已恢復為初始狀態，冒險主頁已為您就緒序章新手教學。');



  }







  // Hook into Camp Facility Buttons



  window.addEventListener('DOMContentLoaded', () => {



    const forgeBtn = document.getElementById('camp-btn-forge-upgrade');



    if (forgeBtn) forgeBtn.onclick = () => upgradeCampBuilding('forge');







    const bagBtn = document.getElementById('camp-btn-bag-expand');



    if (bagBtn) bagBtn.onclick = () => upgradeCampBuilding('capacity');







    const singleGachaBtn = document.getElementById('camp-btn-gacha-single');



    if (singleGachaBtn) singleGachaBtn.onclick = () => handleQuickGachaPull(1);







    const tenGachaBtn = document.getElementById('camp-btn-gacha-ten');



    if (tenGachaBtn) tenGachaBtn.onclick = () => handleQuickGachaPull(10);







    const gearActGacha = document.getElementById('gear-btn-act-gacha');



    if (gearActGacha) gearActGacha.onclick = () => openQuickGachaModal();







    const gearActExpand = document.getElementById('gear-btn-act-expand');



    if (gearActExpand) gearActExpand.onclick = () => openUpgradeCapacityModal();







    const gearActMerge = document.getElementById('gear-btn-act-merge');



    if (gearActMerge) gearActMerge.onclick = () => handleOneKeyMerge();







    renderCampUpgrades();



    syncShopDisplay();



  });







  // Global Exports



  window.t = t;



  window.setLanguage = setLanguage;



  window.switchMainTab = switchMainTab;



  window.switchGearSubTab = switchGearSubTab;



  window.changeStageByStep = changeStageByStep;



  window.renderAdventureStage = renderAdventureStage;

  // C-STORY-172: Sync disk monster_scales.json to localStorage & re-render
  if (typeof window !== 'undefined' && window.location && window.location.protocol.startsWith('http')) {
    fetch('/api/get_monster_scales?t=' + Date.now()).then(r => r.json()).then(data => {
      if (data && typeof data === 'object' && Object.keys(data).length > 0) {
        let current = {};
        try {
          const s = localStorage.getItem('custom_monster_scale_map');
          if (s) current = JSON.parse(s);
        } catch(e) {}
        const merged = { ...current, ...data };
        localStorage.setItem('custom_monster_scale_map', JSON.stringify(merged));
        if (typeof renderAdventureStage === 'function') renderAdventureStage();
      }
    }).catch(() => {});
  }


  // C-STORY-171: Direct Import & Forced Sync for Monster Scales
  function importCustomMonsterScalesFromClipboard() {
    const doImport = (text) => {
      if (!text || !text.trim()) {
        showGamePopup('請先在魔物工作室複製代碼，或在此貼上有效的 JSON 設定！');
        return;
      }
      try {
        let clean = text.trim();
        if (clean.includes('{')) {
          clean = clean.substring(clean.indexOf('{'), clean.lastIndexOf('}') + 1);
        }
        const parsed = JSON.parse(clean);
        if (typeof parsed !== 'object' || parsed === null) throw new Error('Invalid format');
        localStorage.setItem('custom_monster_scale_map', JSON.stringify(parsed));
        if (typeof renderAdventureStage === 'function') renderAdventureStage();
        showGamePopup('✅ 成功匯入並套用魔物比例設定！關卡立繪已即時更新。');
      } catch (err) {
        showGamePopup('❌ 匯入失敗：格式不正確。請確保貼上有效的 JSON 物件！');
      }
    };

    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(text => {
        if (text && text.includes('{')) {
          doImport(text);
        } else {
          const input = prompt('請貼上從工作室複製的設定代碼 (JSON)：', text || '');
          if (input) doImport(input);
        }
      }).catch(() => {
        const input = prompt('請貼上從工作室複製的設定代碼 (JSON)：');
        if (input) doImport(input);
      });
    } else {
      const input = prompt('請貼上從工作室複製的設定代碼 (JSON)：');
      if (input) doImport(input);
    }
  }
  window.importCustomMonsterScalesFromClipboard = importCustomMonsterScalesFromClipboard;

  function forceSyncMonsterScales() {
    if (typeof renderAdventureStage === 'function') {
      renderAdventureStage();
    }
    showGamePopup('🔄 已重新讀取魔物比例設定並即時重繪關卡！');
  }
  window.forceSyncMonsterScales = forceSyncMonsterScales;


  // C-STORY-170: Cross-tab realtime dynamic hot-sync from monster_scale_studio.html
  window.addEventListener('storage', (e) => {
    if (e.key === 'custom_monster_scale_map') {
      if (typeof renderAdventureStage === 'function') {
        renderAdventureStage();
      }
    }
  });
  window.addEventListener('focus', () => {
    if (typeof renderAdventureStage === 'function') {
      renderAdventureStage();
    }
  });




  window.openStageDetailModal = openStageDetailModal;



  window.closeStageDetailModal = closeStageDetailModal;



  window.launchStageBattle = launchStageBattle;



  window.openQuickStageDrawer = openQuickStageDrawer;



  window.closeQuickStageDrawer = closeQuickStageDrawer;



  window.openDailySignInModal = openDailySignInModal;



  window.closeDailySignInModal = closeDailySignInModal;



  window.handleSignInButtonClick = handleSignInButtonClick;



  window.handleSignInOverlayClick = handleSignInOverlayClick;



  window.openDailyQuestsModal = openDailyQuestsModal;
  window.switchQuestModalTab = switchQuestModalTab;
  window.renderAchievementsList = renderAchievementsList;
  window.claimAchievementReward = claimAchievementReward;
  window.syncDailyRedDots = syncDailyRedDots;
  window.updateDailyBadges = syncDailyRedDots;
  window.getMonsterScaleConfig = getMonsterScaleConfig;

  window.getMonsterTransformCss = getMonsterTransformCss;



  // C-STORY-185 & C-STORY-190: Unified Game Popup Alert with Bullet List Formatting
  function escapePopupHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let pendingGameConfirmCallback = null;

  function _renderGamePopupMessage(msgEl, msg) {
    const raw = String(msg || '');
    const lines = raw.split('\n');
    const hasBullets = lines.some((line) => /^\s*•\s+/.test(line));
    if (hasBullets) {
      let html = '';
      let inList = false;
      for (const line of lines) {
        const trimmed = line.trim();
        if (/^•\s+/.test(trimmed)) {
          if (!inList) {
            html += '<ul class="game-alert-bullet-list">';
            inList = true;
          }
          html += `<li>${escapePopupHtml(trimmed.replace(/^•\s+/, ''))}</li>`;
        } else {
          if (inList) {
            html += '</ul>';
            inList = false;
          }
          if (trimmed) {
            html += `<div class="game-alert-lead">${escapePopupHtml(trimmed)}</div>`;
          }
        }
      }
      if (inList) html += '</ul>';
      msgEl.classList.add('has-bullets');
      msgEl.innerHTML = html;
    } else {
      msgEl.classList.remove('has-bullets');
      msgEl.textContent = raw;
    }
  }

  function showGamePopup(msg, title = '💡 系統提示') {
    const modal = document.getElementById('modal-game-alert');
    const titleEl = document.getElementById('game-alert-title');
    const msgEl = document.getElementById('game-alert-msg');
    const okBtn = document.getElementById('btn-game-alert-ok');
    const confirmActions = document.getElementById('game-alert-confirm-actions');
    pendingGameConfirmCallback = null;
    if (okBtn) okBtn.style.display = 'block';
    if (confirmActions) confirmActions.style.display = 'none';
    if (modal && msgEl) {
      if (titleEl) titleEl.textContent = title;
      _renderGamePopupMessage(msgEl, msg);
      modal.style.zIndex = '11000';
      modal.style.display = 'flex';
    }
  }

  function showGameConfirm(msg, title = '⚠️ 確認操作', onConfirm = null, options = {}) {
    const modal = document.getElementById('modal-game-alert');
    const titleEl = document.getElementById('game-alert-title');
    const msgEl = document.getElementById('game-alert-msg');
    const okBtn = document.getElementById('btn-game-alert-ok');
    const confirmActions = document.getElementById('game-alert-confirm-actions');
    const cancelBtn = document.getElementById('btn-game-alert-cancel');
    const confirmBtn = document.getElementById('btn-game-alert-confirm');
    pendingGameConfirmCallback = typeof onConfirm === 'function' ? onConfirm : null;
    if (okBtn) okBtn.style.display = 'none';
    if (confirmActions) confirmActions.style.display = 'flex';
    if (cancelBtn) cancelBtn.textContent = options.cancelText || '取消';
    if (confirmBtn) confirmBtn.textContent = options.confirmText || '確定';
    if (modal && msgEl) {
      if (titleEl) titleEl.textContent = title;
      _renderGamePopupMessage(msgEl, msg);
      modal.style.zIndex = '11000';
      modal.style.display = 'flex';
    }
  }

  function confirmGamePopupAction() {
    const cb = pendingGameConfirmCallback;
    closeGamePopup();
    if (typeof cb === 'function') cb();
  }

  function closeGamePopup() {
    pendingGameConfirmCallback = null;
    const modal = document.getElementById('modal-game-alert');
    if (modal) modal.style.display = 'none';
  }

  if (typeof window !== 'undefined') {
    window.showGamePopup = showGamePopup;
    window.showGameConfirm = showGameConfirm;
    window.confirmGamePopupAction = confirmGamePopupAction;
    window.closeGamePopup = closeGamePopup;
  }

  let armoryGuideStep = 0; // 0: idle, 'go_camp', 'camp_intro', 1: forge, 2: gacha10, 3: switch gear, 4: auto-merge
  let armoryGuideTargetEl = null;
  let armoryManualReplayMode = false;
  let armoryManualReplayIdx = 0;

  function getArmoryStepConfigs() {
    const img2 = (typeof getEquipImg === 'function' ? getEquipImg(2) : null) || 'assets/images/equipment_clay/equip_01.png';
    const img4 = (typeof getEquipImg === 'function' ? getEquipImg(4) : null) || 'assets/images/equipment_clay/equip_02.png';
    const img8 = (typeof getEquipImg === 'function' ? getEquipImg(8) : null) || 'assets/images/equipment_clay/equip_03.png';
    const armoryIntroVisual = `<span style="font-size:2rem;">⛺</span><span class="armory-step-arrow">➔</span><span style="font-size:2rem;">⚒️</span><img src="${img2}" alt="2"><img src="${img4}" alt="4">`;
    return {
      go_camp: {
        title: '⛺ 軍備功能開啟！',
        desc: '軍備開啟了，我們可以在裡面購買裝備、強化戰力！',
        visual: armoryIntroVisual,
        selector: '.nav-item:nth-child(2)',
        fingerTag: '前往「⛺ 軍備」'
      },
      camp_intro: {
        title: '⛺ 軍備功能開啟！',
        desc: '軍備開啟了，我們可以在裡面購買裝備、強化戰力！',
        visual: armoryIntroVisual,
        nextStepDirect: 1
      },
      1: {
        title: '⚒️ 鐵匠鋪強化',
        desc: '強化鐵匠鋪可提升高階裝備出現機率；\n累積達大突破後，更可徹底淘汰低階數字！',
        visual: `<span style="font-size:2rem;">⚒️</span><span class="armory-step-arrow">➔</span><img src="${img2}" alt="2"><img src="${img4}" alt="4"><img src="${img8}" alt="8"><span style="font-size:0.85rem; color:#4ade80; font-weight:900;">機率↑</span>`,
        selector: '#camp-btn-forge-upgrade',
        fingerTag: '點擊升級 (🪙400)',
        requiredGoldType: 'forge'
      },
      2: {
        title: '🎰 十連抽轉蛋',
        desc: '十連抽一次取得 10 件裝備，\n湊齊同階神兵才能合成變強！',
        visual: `<span style="font-size:2.2rem;">🎰</span><span class="armory-step-arrow">➔</span><img src="${img4}" alt="4"><img src="${img8}" alt="8">`,
        selector: '#camp-btn-gacha-ten',
        fingerTag: '點擊十連抽 (🪙1000)',
        requiredGoldAmount: 1000
      },
      3: {
        title: '🛡️ 裝備背包解鎖！',
        desc: '剛抽到的神兵都收在裝備背包！\n前往裝備進行一鍵合成並穿戴出戰吧！',
        visual: `<img src="${img4}" alt="4"><span class="armory-step-arrow">➔</span><span style="font-size:2rem;">🛡️</span>`,
        selector: '.nav-item:nth-child(4)',
        fingerTag: '前往「🛡️ 裝備」'
      },
      4: {
        title: '✨ 一鍵合成裝備',
        desc: '將同階裝備合成為高階神兵，\n直接提升英雄出戰的起始戰力！',
        visual: `<img src="${img2}" alt="2"><span style="font-size:1.2rem; color:#fbbf24;">+</span><img src="${img2}" alt="2"><span class="armory-step-arrow">➔</span><img src="${img4}" alt="4">`,
        selector: '#gear-btn-act-merge',
        fingerTag: '點擊一鍵合成'
      }
    };
  }

  function clearGuideHighlight() {
    if (armoryGuideTargetEl) {
      armoryGuideTargetEl.classList.remove('armory-guide-target-highlight');
      armoryGuideTargetEl = null;
    }
    const navBar = document.querySelector('.phone-nav-bar');
    if (navBar) navBar.classList.remove('armory-guide-nav-elevated');
  }

  function setGuideSkipButtonVisible(visible) {
    const skipBtn = document.getElementById('btn-armory-guide-skip');
    if (skipBtn) skipBtn.style.display = visible ? 'block' : 'none';
  }

  function pauseArmoryGuideOverlay() {
    clearGuideHighlight();
    const blocker = document.getElementById('armory-guide-blocker');
    const finger = document.getElementById('armory-guide-finger');
    if (blocker) blocker.style.display = 'none';
    if (finger) finger.style.display = 'none';
    setGuideSkipButtonVisible(false);
  }

  function showGuideFingerOnTarget(selector, tagText) {
    clearGuideHighlight();
    const target = document.querySelector(selector);
    const blocker = document.getElementById('armory-guide-blocker');
    const finger = document.getElementById('armory-guide-finger');
    const tagEl = document.getElementById('armory-guide-finger-tag');
    const emojiEl = finger ? finger.querySelector('.guide-finger-emoji') : null;
    if (!target || !blocker || !finger) return;

    armoryGuideTargetEl = target;
    target.classList.add('armory-guide-target-highlight');
    const navBar = target.closest('.phone-nav-bar');
    if (navBar) navBar.classList.add('armory-guide-nav-elevated');
    blocker.style.display = 'block';
    setGuideSkipButtonVisible(true);

    const rect = target.getBoundingClientRect();
    const placeAbove = rect.bottom + 72 > window.innerHeight;
    if (tagEl) tagEl.textContent = tagText || '點擊此處';
    if (emojiEl) emojiEl.textContent = placeAbove ? '👇' : '👆';
    finger.classList.toggle('point-down', placeAbove);
    finger.style.left = `${rect.left + rect.width / 2}px`;
    finger.style.top = placeAbove ? `${Math.max(8, rect.top - 74)}px` : `${rect.bottom + 6}px`;
    finger.style.display = 'flex';
  }

  function startArmoryGuideStep(step) {
    armoryGuideStep = step;
    const cfg = getArmoryStepConfigs()[step];
    if (!cfg) return;
    syncArmoryNavLock();

    if (cfg.title) {
      pauseArmoryGuideOverlay();
      setGuideSkipButtonVisible(true);
      const modal = document.getElementById('modal-armory-step-card');
      const visEl = document.getElementById('armory-step-visual');
      const titleEl = document.getElementById('armory-step-title');
      const descEl = document.getElementById('armory-step-desc');
      const btnGo = document.getElementById('btn-armory-step-go');
      if (visEl) visEl.innerHTML = cfg.visual || '';
      if (titleEl) titleEl.textContent = cfg.title;
      if (descEl) descEl.textContent = cfg.desc || '';
      if (btnGo) btnGo.textContent = cfg.nextStepDirect ? '知道了，繼續 ➔' : '開始操作 👆';
      if (modal) modal.style.display = 'flex';
    } else {
      setTimeout(() => showGuideFingerOnTarget(cfg.selector, cfg.fingerTag), 60);
    }
  }

  function triggerLobbyArmoryGuide() {
    if (window.appRouter && window.appRouter.stageManager && !window.appRouter.stageManager.armoryIntroGuided) {
      startArmoryGuideStep('go_camp');
    }
  }

  function confirmArmoryStepPopup() {
    const modal = document.getElementById('modal-armory-step-card');
    if (modal) modal.style.display = 'none';

    if (armoryManualReplayMode) {
      advanceManualReplayStep();
      return;
    }

    const cfg = getArmoryStepConfigs()[armoryGuideStep];
    if (!cfg) return;

    if (cfg.nextStepDirect) {
      startArmoryGuideStep(cfg.nextStepDirect);
      return;
    }

    // Safety guard if player spent gold elsewhere before entering guide
    const sm = (window.appRouter && window.appRouter.stageManager) ? window.appRouter.stageManager : null;
    if (sm) {
      let needGold = cfg.requiredGoldAmount || 0;
      if (cfg.requiredGoldType === 'forge' && typeof sm.getNextBaseTierCost === 'function') {
        needGold = sm.getNextBaseTierCost() || 400;
      }
      if (needGold > 0 && sm.gold < needGold) {
        finishArmoryGuide();
        showGamePopup('目前金幣不足以進行示範操作，已為您完成本項說明並開放自由探索！', '💡 教學提示');
        return;
      }
    }

    if (cfg.selector) {
      setTimeout(() => showGuideFingerOnTarget(cfg.selector, cfg.fingerTag), 60);
    }
  }

  function requestSkipArmoryGuide() {
    const modal = document.getElementById('modal-guide-skip-confirm');
    if (modal) modal.style.display = 'flex';
  }

  function cancelSkipArmoryGuide() {
    const modal = document.getElementById('modal-guide-skip-confirm');
    if (modal) modal.style.display = 'none';
  }

  function confirmSkipArmoryGuide() {
    const modal = document.getElementById('modal-guide-skip-confirm');
    if (modal) modal.style.display = 'none';
    armoryManualReplayMode = false;
    finishArmoryGuide();
  }

  function finishArmoryGuide() {
    armoryGuideStep = 0;
    armoryManualReplayMode = false;
    pauseArmoryGuideOverlay();
    const modal = document.getElementById('modal-armory-step-card');
    if (modal) modal.style.display = 'none';
    if (window.appRouter && window.appRouter.stageManager && typeof window.appRouter.stageManager.markArmoryIntroGuided === 'function') {
      window.appRouter.stageManager.markArmoryIntroGuided();
    }
    syncArmoryNavLock();
  }

  // Non-blocking pure visual manual replay from Settings (prevents softlock when gold is 0)
  function getManualReplaySlides() {
    const cfgs = getArmoryStepConfigs();
    return [
      { title: cfgs.go_camp.title, desc: cfgs.go_camp.desc, visual: cfgs.go_camp.visual },
      { title: cfgs[1].title, desc: cfgs[1].desc, visual: cfgs[1].visual },
      { title: cfgs[2].title, desc: cfgs[2].desc, visual: cfgs[2].visual },
      { title: cfgs[3].title, desc: cfgs[3].desc, visual: cfgs[3].visual },
      {
        title: cfgs[4].title,
        desc: '合成神兵後，點選裝備即可「穿戴出戰」或「上鎖保護」，\n大幅提升英雄開局戰力！',
        visual: cfgs[4].visual
      }
    ];
  }

  function showManualReplaySlide(idx) {
    const slides = getManualReplaySlides();
    if (idx >= slides.length) {
      armoryManualReplayMode = false;
      setGuideSkipButtonVisible(false);
      return;
    }
    const s = slides[idx];
    const modal = document.getElementById('modal-armory-step-card');
    const visEl = document.getElementById('armory-step-visual');
    const titleEl = document.getElementById('armory-step-title');
    const descEl = document.getElementById('armory-step-desc');
    const btnGo = document.getElementById('btn-armory-step-go');
    if (visEl) visEl.innerHTML = s.visual || '';
    if (titleEl) titleEl.textContent = s.title;
    if (descEl) descEl.textContent = s.desc;
    if (btnGo) btnGo.textContent = (idx === slides.length - 1) ? '完成重溫 ✓' : `下一頁 (${idx + 1}/${slides.length}) ➔`;
    if (modal) modal.style.display = 'flex';
  }

  function advanceManualReplayStep() {
    armoryManualReplayIdx++;
    showManualReplaySlide(armoryManualReplayIdx);
  }

  function replayArmoryGuideManual() {
    closeSettingsModal();
    switchMainTab('adventure');
    armoryManualReplayMode = true;
    armoryManualReplayIdx = 0;
    showManualReplaySlide(0);
  }

  function syncArmoryNavLock() {
    const navItems = document.querySelectorAll('.nav-item');
    if (!navItems || navItems.length < 4 || !window.appRouter || !window.appRouter.stageManager) return;
    const sm = window.appRouter.stageManager;
    const armoryUnlocked = typeof sm.isArmoryUnlocked === 'function' ? sm.isArmoryUnlocked() : true;
    const gearUnlocked = typeof sm.isGearUnlocked === 'function' ? sm.isGearUnlocked() : armoryUnlocked;
    if (navItems[1]) {
      navItems[1].classList.toggle('nav-locked', !armoryUnlocked);
      navItems[1].title = armoryUnlocked ? '軍備與鐵匠鋪' : '通關「訓練 T5」（或跳過訓練區）後解鎖軍備';
    }
    if (navItems[3]) {
      navItems[3].classList.toggle('nav-locked', !gearUnlocked);
      navItems[3].title = gearUnlocked ? '裝備與角色' : '完成軍備十連抽教學後解鎖裝備';
    }
  }

  function openTrainingSkipModal() {
    const modal = document.getElementById('modal-training-skip');
    if (modal) modal.style.display = 'flex';
  }

  function confirmSkipTrainingZone() {
    const modal = document.getElementById('modal-training-skip');
    if (modal) modal.style.display = 'none';
    if (window.appRouter && window.appRouter.stageManager && typeof window.appRouter.stageManager.skipTrainingZone === 'function') {
      window.appRouter.stageManager.skipTrainingZone();
      window.currentSelectedStage = 1;
      renderAdventureStage(1);
      window.appRouter.syncHud();
    }
  }

  function declineSkipTrainingZone() {
    const modal = document.getElementById('modal-training-skip');
    if (modal) modal.style.display = 'none';
    window.currentSelectedStage = 'T1';
    renderAdventureStage('T1');
  }

  function openForgeBreakthroughGuide() {
    const modal = document.getElementById('modal-forge-breakthrough-guide');
    if (modal) modal.style.display = 'flex';
  }

  function closeForgeBreakthroughGuide() {
    const modal = document.getElementById('modal-forge-breakthrough-guide');
    if (modal) modal.style.display = 'none';
    if (window.appRouter && window.appRouter.stageManager && typeof window.appRouter.stageManager.markForgeBreakthroughGuided === 'function') {
      window.appRouter.stageManager.markForgeBreakthroughGuided();
    }
  }

  let currentTrialCategory = 'all';

  function syncTacticalTrialsBadge() {
    const badge = document.getElementById('badge-tactical-trials');
    if (!badge || !window.appRouter || !window.appRouter.stageManager || !window.appRouter.stageManager.tacticalTrials) return;
    const summary = window.appRouter.stageManager.tacticalTrials.getSummary();
    badge.style.display = summary.hasUncleared ? 'block' : 'none';
  }

  function openTacticalTrialsModal(category = null) {
    if (category) currentTrialCategory = category;
    const overlay = document.getElementById('tactical-trials-overlay');
    if (overlay) overlay.style.display = 'flex';
    renderTacticalTrials();
  }

  function closeTacticalTrialsModal() {
    const overlay = document.getElementById('tactical-trials-overlay');
    if (overlay) overlay.style.display = 'none';
    syncTacticalTrialsBadge();
  }

  function renderTacticalTrials() {
    if (!window.appRouter || !window.appRouter.stageManager || !window.appRouter.stageManager.tacticalTrials) return;
    const tt = window.appRouter.stageManager.tacticalTrials;
    const summary = tt.getSummary();

    const pill = document.getElementById('trials-progress-pill');
    if (pill) pill.textContent = `${summary.cleared} / ${summary.total}`;

    const catBar = document.getElementById('trials-category-bar');
    if (catBar) {
      const cats = tt.getCategories();
      catBar.innerHTML = cats.map(c => `
        <button type="button" class="trial-cat-chip ${currentTrialCategory === c.id ? 'active' : ''}" data-cat="${c.id}">${c.label}</button>
      `).join('');
      catBar.querySelectorAll('.trial-cat-chip').forEach(btn => {
        btn.addEventListener('click', () => {
          if (window.appRouter.audio) window.appRouter.audio.playClick();
          currentTrialCategory = btn.dataset.cat;
          renderTacticalTrials();
        });
      });
    }

    const listEl = document.getElementById('trials-list-container');
    if (!listEl) return;
    const items = tt.getTrialList(currentTrialCategory);
    const itemNames = { undo: '⏳沙漏×1', hammer: '🔨戰鎚×1', snipe: '🏹重弩×1' };
    const trialBannerHtml = `
      <div class="trial-card" style="border-color: rgba(56, 189, 248, 0.7); background: linear-gradient(135deg, rgba(14, 116, 144, 0.25), rgba(15, 23, 42, 0.92));">
        <div class="trial-card-main">
          <div class="trial-card-title">🧪 新版無彈窗教學體驗關 <span class="trial-free-tag">14步實測</span></div>
          <div class="trial-card-desc">軟陶地圖反攻序幕 ＋ 5x5 標準 2048 漸進無彈窗教學（保留舊版教學供對照）</div>
          <div class="trial-card-meta">
            <span>★ 新版原型</span>
            <span>不消耗體力 · 不影響主線進度</span>
          </div>
        </div>
        <button type="button" class="cr-btn cr-btn-blue btn-small" id="btn-launch-new-tutorial" onclick="if(window.launchNewTutorialTrial) window.launchNewTutorialTrial()">
          體驗
        </button>
      </div>
    `;
    listEl.innerHTML = trialBannerHtml + items.map(t => {
      const limitTag = t.maxTurns ? `<span class="trial-limit-tag">⏱️ 限 ${t.maxTurns} 步</span>` : `<span class="trial-free-tag">♾️ 自由破局</span>`;
      const rewardStr = `🪙${t.rewardGold}${t.rewardItem ? ` + ${itemNames[t.rewardItem] || t.rewardItem}` : ''}`;
      return `
        <div class="trial-card ${t.cleared ? 'cleared' : ''}">
          <div class="trial-card-main">
            <div class="trial-card-title">${t.icon} ${t.title} ${limitTag}</div>
            <div class="trial-card-desc">${t.desc}</div>
            <div class="trial-card-meta">
              <span>${'★'.repeat(t.difficulty || 1)}</span>
              <span>${t.cleared ? '✓ 首通獎勵已領' : `首通：${rewardStr}`}</span>
            </div>
          </div>
          <button type="button" class="cr-btn ${t.cleared ? 'cr-btn-green' : 'cr-btn-amber'} btn-small" onclick="launchTacticalTrial('${t.id}')">
            ${t.cleared ? '重玩' : '挑戰'}
          </button>
        </div>
      `;
    }).join('');
  }

  function launchTacticalTrial(trialId) {
    closeTacticalTrialsModal();
    if (typeof window.launchTacticalTrialBattle === 'function') {
      window.launchTacticalTrialBattle(trialId);
    }
  }

  function showActiveTrialHint() {
    if (!window.appRouter || !window.appRouter.stageManager) return;
    const cfg = window.appRouter.stageManager.currentStageConfig;
    if (cfg && cfg.hint) showGamePopup(cfg.hint);
  }

  function retryActiveTacticalTrial() {
    if (!window.appRouter || !window.appRouter.stageManager) return;
    const cfg = window.appRouter.stageManager.currentStageConfig;
    if (cfg && cfg.isPracticePuzzle && cfg.trialId && typeof window.launchTacticalTrialBattle === 'function') {
      window.launchTacticalTrialBattle(cfg.trialId);
    }
  }

  async function checkAndForceReloadVersion() {
    const curBuild = (typeof window !== 'undefined' && window.__HTML_BUILD_ID__) ? window.__HTML_BUILD_ID__ : '2.2.0_c191';
    const buildReloadUrl = (v) => {
      const u = new URL(window.location.href);
      u.searchParams.set('v', String(v));
      return u.toString();
    };
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
      showGamePopup(`⚡ 目前已是最新本機版本 (${curBuild})！`);
      return;
    }
    try {
      const resp = await fetch(`./version_manifest.json?t=${Date.now()}`, { cache: 'no-store' });
      const data = resp && resp.ok ? await resp.json() : null;
      if (data && data.buildId && data.buildId !== curBuild) {
        showGamePopup(`🚀 偵測到新版本 (${data.buildId})，正在為您無損熱更新（保留全部存檔）...`, '🔄 發現新版本');
        setTimeout(() => {
          window.location.replace(buildReloadUrl(data.buildId));
        }, 500);
        return;
      }
      showGamePopup(`⚡ 目前已是最新正式版本 (${curBuild})！`);
    } catch (_) {
      window.location.replace(buildReloadUrl(Date.now()));
    }
  }

  window.showGamePopup = showGamePopup;
  window.checkAndForceReloadVersion = checkAndForceReloadVersion;
  window.closeGamePopup = closeGamePopup;
  window.confirmArmoryStepPopup = confirmArmoryStepPopup;
  window.triggerLobbyArmoryGuide = triggerLobbyArmoryGuide;
  window.requestSkipArmoryGuide = requestSkipArmoryGuide;
  window.cancelSkipArmoryGuide = cancelSkipArmoryGuide;
  window.confirmSkipArmoryGuide = confirmSkipArmoryGuide;
  window.replayArmoryGuideManual = replayArmoryGuideManual;
  window.syncArmoryNavLock = syncArmoryNavLock;
  window.openTrainingSkipModal = openTrainingSkipModal;
  window.confirmSkipTrainingZone = confirmSkipTrainingZone;
  window.declineSkipTrainingZone = declineSkipTrainingZone;
  window.openForgeBreakthroughGuide = openForgeBreakthroughGuide;
  window.closeForgeBreakthroughGuide = closeForgeBreakthroughGuide;
  window.syncTacticalTrialsBadge = syncTacticalTrialsBadge;
  window.openTacticalTrialsModal = openTacticalTrialsModal;
  window.closeTacticalTrialsModal = closeTacticalTrialsModal;
  window.launchTacticalTrial = launchTacticalTrial;
  window.showActiveTrialHint = showActiveTrialHint;
  window.retryActiveTacticalTrial = retryActiveTacticalTrial;

  window.closeDailyQuestsModal = closeDailyQuestsModal;



  window.renderDailyQuests = renderDailyQuests;



  window.claimDailyActivityChest = claimDailyActivityChest;



  window.upgradeCampBuilding = upgradeCampBuilding;



  window.playButtonCoinSpendVfx = playButtonCoinSpendVfx;



  window.openQuickGachaModal = openQuickGachaModal;



  window.closeQuickGachaModal = closeQuickGachaModal;



  window.handleQuickGachaPull = handleQuickGachaPull;



  window.closeGachaResultModal = closeGachaResultModal;



  window.openUpgradeCapacityModal = openUpgradeCapacityModal;



  window.closeUpgradeCapacityModal = closeUpgradeCapacityModal;



  window.handleConfirmCapacityUpgrade = handleConfirmCapacityUpgrade;



  window.unequipActiveGear = unequipActiveGear;



  window.renderGearInventory = renderGearInventory;



  window.handleOneKeyMerge = handleOneKeyMerge;



  window.renderHeroCards = renderHeroCards;



  window.openHeroDetailModal = openHeroDetailModal;



  window.closeHeroDetailModal = closeHeroDetailModal;



  window.deployFromModal = deployFromModal;



  window.upgradeHeroFromModal = upgradeHeroFromModal;



  window.deployHero = deployHero;



  window.upgradeHero = upgradeHero;



  window.switchCompTab = switchCompTab;



  window.renderCompendiumView = renderCompendiumView;



// ----------------------------------------------------



// C-STORY-156: TITLE SPLASH & CUSTOM UI THEME SYSTEM



// ----------------------------------------------------



const SPLASH_SKIN_MAP = {



  'concept_b': 'assets/images/title_splash_concept_B.png',



  'concept_a': 'assets/images/title_splash_concept_A.png',



  'concept_c': 'assets/images/title_splash_concept_C.png'



};







function changeSplashSkin(skinKey) {



  if (!SPLASH_SKIN_MAP[skinKey]) skinKey = 'concept_b';



  localStorage.setItem('rpg_2048_splash_skin', skinKey);



  



  // Sync dropdowns



  const selGeneral = document.getElementById('setting-splash-select');



  const selDev = document.getElementById('setting-dev-splash-select');



  if (selGeneral) selGeneral.value = skinKey;



  if (selDev) selDev.value = skinKey;







  // Apply to background



  const bg = document.getElementById('title-splash-bg');



  if (bg) {



    bg.style.backgroundImage = 'url("' + SPLASH_SKIN_MAP[skinKey] + '")';



  }



}







// UI Theme Preset Matrix



const UI_THEME_PRESETS = {
  'dark_night': {
    bg: '#090d16',
    pattern: 'dots',
    patColor: '#38bdf8',
    opacity: 20,
    cardBg: '#1e293b',
    cardBorder: '#334155',
    textStroke: 'contrast',
    haloWidth: 6,
    haloOpacity: 85,
    bgSaturate: 130,
    bgBrightness: 110,
    bgContrast: 115
  },
  'runic_purple': {



    bg: '#171026',



    pattern: 'runic',



    patColor: '#c084fc',



    opacity: 25



  },



  'forest_green': {



    bg: '#0d1a14',



    pattern: 'dots',



    patColor: '#4ade80',



    opacity: 22



  },



  'warm_workshop': {



    bg: '#1c1611',



    pattern: 'diagonal',



    patColor: '#f59e0b',



    opacity: 24



  }



};







let currentUiTheme = {
  bg: '#090d16',
  pattern: 'chessboard',
  patColor: '#38bdf8',
  opacity: 20,
  scale: 100,
  cardBg: '#1e293b',
  cardBorder: '#334155',
  textStroke: 'contrast',
  haloWidth: 6,
  haloOpacity: 85,
  bgSaturate: 130,
  bgBrightness: 110,
  bgContrast: 115
};







function hexToRgba(hex, alpha) {



  let cleanHex = hex.replace('#', '');



  if (cleanHex.length === 3) {



    cleanHex = cleanHex.split('').map(function(c) { return c + c; }).join('');



  }



  const num = parseInt(cleanHex, 16);



  if (isNaN(num)) return 'rgba(56, 189, 248, ' + alpha + ')';



  const r = (num >> 16) & 255;



  const g = (num >> 8) & 255;



  const b = num & 255;



  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';



}







function getPatternCss(patternType, rgbaColor, scale) {



  const scaleRatio = Math.max(0.5, Math.min(3.0, (Number(scale) || 100) / 100));







  switch (patternType) {



    case 'none':



      return { image: 'none', size: 'auto' };







    // ==========================================



    // C-STORY-157 & C-STORY-161: 大圖案版 (特大圖形)



    // ==========================================



    case 'chessboard': {



      // 西洋棋盤：以畫面垂直中線 (center top) 為軸心分配，採用單層圓錐棋盤漸層，達成左右 100% 鏡像對稱



      const box = Math.round(144 * scaleRatio);



      return {



        image: 'repeating-conic-gradient(' + rgbaColor + ' 0% 25%, transparent 0% 50%)',



        size: box + 'px ' + box + 'px',



        position: 'center top'



      };



    }







    case 'diamond': {



      // 菱形方格：旋轉 45 度交錯真菱形，基礎尺寸 144px，依 scaleRatio 自由微調



      const box = Math.round(144 * scaleRatio);



      return {



        image: 'repeating-conic-gradient(from 45deg at 50% 50%, ' + rgbaColor + ' 0% 25%, transparent 0% 50%)',



        size: box + 'px ' + box + 'px',



        position: 'center top'



      };



    }







    case 'runic_lg': {



      // 神秘符文大圖版：清晰遠古盧恩符文 (ᚠ ᚱ ᛏ ᛟ ᛋ)，字級 16px 起跳，依 scaleRatio 自由微調



      const tileSize = Math.round(80 * scaleRatio);



      const fontSize = Math.max(12, Math.round(16 * scaleRatio));



      const p1 = Math.round(tileSize * 0.25);



      const p2 = Math.round(tileSize * 0.75);



      const pMid = Math.round(tileSize * 0.50);



      const y1 = Math.round(tileSize * 0.32);



      const y2 = Math.round(tileSize * 0.60);



      const y3 = Math.round(tileSize * 0.88);







      const svgRunic = '<svg xmlns="http://www.w3.org/2000/svg" width="' + tileSize + '" height="' + tileSize + '" viewBox="0 0 ' + tileSize + ' ' + tileSize + '">' +



        '<text x="' + p1 + '" y="' + y1 + '" font-size="' + fontSize + '" fill="' + rgbaColor + '" font-family="serif, monospace" text-anchor="middle" font-weight="bold">&#x16A0;</text>' +



        '<text x="' + p2 + '" y="' + y1 + '" font-size="' + fontSize + '" fill="' + rgbaColor + '" font-family="serif, monospace" text-anchor="middle" font-weight="bold">&#x16B1;</text>' +



        '<text x="' + pMid + '" y="' + y2 + '" font-size="' + fontSize + '" fill="' + rgbaColor + '" font-family="serif, monospace" text-anchor="middle" font-weight="bold">&#x16CF;</text>' +



        '<text x="' + p1 + '" y="' + y3 + '" font-size="' + fontSize + '" fill="' + rgbaColor + '" font-family="serif, monospace" text-anchor="middle" font-weight="bold">&#x16DF;</text>' +



        '<text x="' + p2 + '" y="' + y3 + '" font-size="' + fontSize + '" fill="' + rgbaColor + '" font-family="serif, monospace" text-anchor="middle" font-weight="bold">&#x16CB;</text>' +



        '</svg>';







      return {



        image: 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svgRunic) + '")',



        size: tileSize + 'px ' + tileSize + 'px',



        position: 'center top'



      };



    }







    case 'grid_lg': {



      // 戰棋網格大圖版：線條寬度 3px 起跳，網格邊長 72px 起跳



      const lineWidth = Math.max(2, Math.round(3 * scaleRatio));



      const gridSize = Math.round(72 * scaleRatio);



      return {



        image: 'linear-gradient(' + rgbaColor + ' ' + lineWidth + 'px, transparent ' + lineWidth + 'px), linear-gradient(90deg, ' + rgbaColor + ' ' + lineWidth + 'px, transparent ' + lineWidth + 'px)',



        size: gridSize + 'px ' + gridSize + 'px',



        position: 'center top'



      };



    }







    case 'dots_lg': {



      // 圓點大圖版：點半徑 5px 起跳，間隔 56px



      const dotRadius = Math.max(3, Math.round(5 * scaleRatio));



      const dotSize = Math.round(56 * scaleRatio);



      return {



        image: 'radial-gradient(circle at center, ' + rgbaColor + ' ' + dotRadius + 'px, transparent ' + (dotRadius + 1) + 'px)',



        size: dotSize + 'px ' + dotSize + 'px',



        position: 'center top'



      };



    }







    // ==========================================



    // 經典原版花紋（也支援 scaleRatio 動態微調）



    // ==========================================



    case 'dots': {



      const r = Math.max(1, 1.5 * scaleRatio);



      const s = Math.round(24 * scaleRatio);



      return {



        image: 'radial-gradient(' + rgbaColor + ' ' + r + 'px, transparent ' + (r + 0.5) + 'px)',



        size: s + 'px ' + s + 'px',



        position: '0 0'



      };



    }



    case 'grid': {



      const s = Math.round(28 * scaleRatio);



      return {



        image: 'linear-gradient(' + rgbaColor + ' 1px, transparent 1px), linear-gradient(90deg, ' + rgbaColor + ' 1px, transparent 1px)',



        size: s + 'px ' + s + 'px',



        position: '0 0'



      };



    }



    case 'runic': {



      const s = Math.round(32 * scaleRatio);



      return {



        image: 'radial-gradient(circle at 50% 50%, ' + rgbaColor + ' 10%, transparent 11%), linear-gradient(45deg, ' + rgbaColor + ' 1px, transparent 1px), linear-gradient(-45deg, ' + rgbaColor + ' 1px, transparent 1px)',



        size: s + 'px ' + s + 'px',



        position: '0 0'



      };



    }



    case 'diagonal': {



      const gap = Math.round(14 * scaleRatio);



      return {



        image: 'repeating-linear-gradient(45deg, ' + rgbaColor + ', ' + rgbaColor + ' 1px, transparent 1px, transparent ' + gap + 'px)',



        size: 'auto',



        position: '0 0'



      };



    }



    case 'radial':



      return {



        image: 'radial-gradient(circle at 50% 35%, ' + rgbaColor + ' 0%, transparent 75%)',



        size: '100% 100%',



        position: 'center top'



      };



    default:



      return {



        image: 'radial-gradient(' + rgbaColor + ' 1.5px, transparent 1.5px)',



        size: '24px 24px',



        position: '0 0'



      };



  }



}







function applyCustomUiTheme(theme, save) {



  if (save === undefined) save = true;



  if (!theme) return;



  currentUiTheme = Object.assign({}, currentUiTheme, theme);



  if (save) {



    localStorage.setItem('rpg_2048_custom_ui_theme', JSON.stringify(currentUiTheme));



  }







  const alpha = (currentUiTheme.opacity || 20) / 100;



  const rgba = hexToRgba(currentUiTheme.patColor || '#38bdf8', alpha);



  const scale = currentUiTheme.scale || 100;



  const patObj = getPatternCss(currentUiTheme.pattern || 'chessboard', rgba, scale);







  const root = document.documentElement;



  root.style.setProperty('--custom-ui-bg', currentUiTheme.bg);



  root.style.setProperty('--custom-ui-pattern-image', patObj.image);



  root.style.setProperty('--custom-ui-pattern-size', patObj.size);



  root.style.setProperty('--custom-ui-pattern-position', patObj.position || 'center top');



  root.style.setProperty('--custom-ui-pattern-opacity', alpha);







  // C-STORY-164: Connect Card Styles & High-Contrast Stroke



  const cardBg = currentUiTheme.cardBg || '#1e293b';



  const cardBorder = currentUiTheme.cardBorder || '#334155';



  root.style.setProperty('--custom-card-bg', cardBg);



  root.style.setProperty('--custom-card-border', cardBorder);







  const strokeMode = currentUiTheme.textStroke || 'contrast';



  if (strokeMode === 'none') {



    root.style.setProperty('--custom-text-stroke', '0px transparent');



    root.style.setProperty('--custom-title-shadow', 'none');



  } else if (strokeMode === 'shadow') {



    root.style.setProperty('--custom-text-stroke', '0px transparent');



    root.style.setProperty('--custom-title-shadow', '0 2px 4px rgba(0,0,0,0.8)');



  } else {



    // contrast (default)



    root.style.setProperty('--custom-text-stroke', '0px transparent');
    root.style.setProperty('--custom-title-shadow', '0 0 4px rgba(0, 0, 0, 0.85), 0 0 8px rgba(0, 0, 0, 0.65), 0 2px 4px rgba(0, 0, 0, 0.5)');



  }







  
  // C-STORY-169: Character Halo & Stage Background Color Tuning
  const haloWidth = (typeof currentUiTheme.haloWidth === 'number') ? currentUiTheme.haloWidth : 6;
  const haloOpacity = (typeof currentUiTheme.haloOpacity === 'number') ? currentUiTheme.haloOpacity : 85;
  const bgSaturate = (typeof currentUiTheme.bgSaturate === 'number') ? currentUiTheme.bgSaturate : 130;
  const bgBrightness = (typeof currentUiTheme.bgBrightness === 'number') ? currentUiTheme.bgBrightness : 110;
  const bgContrast = (typeof currentUiTheme.bgContrast === 'number') ? currentUiTheme.bgContrast : 115;

  root.style.setProperty('--char-halo-width', haloWidth + 'px');
  root.style.setProperty('--char-halo-opacity', (haloOpacity / 100));
  root.style.setProperty('--stage-bg-saturate', (bgSaturate / 100));
  root.style.setProperty('--stage-bg-brightness', (bgBrightness / 100));
  root.style.setProperty('--stage-bg-contrast', (bgContrast / 100));

  syncCustomUiThemeInputs();



}







function syncCustomUiThemeInputs() {



  const elColorBg = document.getElementById('theme-color-bg');



  const elHexBg = document.getElementById('theme-hex-bg');



  const elSelectPat = document.getElementById('theme-select-pattern');



  const elColorPat = document.getElementById('theme-color-pattern');



  const elHexPat = document.getElementById('theme-hex-pattern');



  const elRangeOp = document.getElementById('theme-range-opacity');



  const elTxtOp = document.getElementById('theme-txt-opacity');



  const elRangeScale = document.getElementById('theme-range-scale');



  const elTxtScale = document.getElementById('theme-txt-scale');







  const elColorCardBg = document.getElementById('theme-color-card-bg');



  const elHexCardBg = document.getElementById('theme-hex-card-bg');



  const elColorCardBorder = document.getElementById('theme-color-card-border');



  const elHexCardBorder = document.getElementById('theme-hex-card-border');



  const elSelectStroke = document.getElementById('theme-select-stroke');







  if (elColorBg) elColorBg.value = currentUiTheme.bg;



  if (elHexBg) elHexBg.value = currentUiTheme.bg;



  if (elSelectPat) elSelectPat.value = currentUiTheme.pattern;



  if (elColorPat) elColorPat.value = currentUiTheme.patColor;



  if (elHexPat) elHexPat.value = currentUiTheme.patColor;



  if (elRangeOp) elRangeOp.value = currentUiTheme.opacity;



  if (elTxtOp) elTxtOp.innerText = currentUiTheme.opacity + '%';



  const curScale = currentUiTheme.scale || 100;



  if (elRangeScale) elRangeScale.value = curScale;



  if (elTxtScale) elTxtScale.innerText = curScale + '%';







  if (elColorCardBg) elColorCardBg.value = currentUiTheme.cardBg || '#1e293b';



  if (elHexCardBg) elHexCardBg.value = currentUiTheme.cardBg || '#1e293b';



  if (elColorCardBorder) elColorCardBorder.value = currentUiTheme.cardBorder || '#334155';



  if (elHexCardBorder) elHexCardBorder.value = currentUiTheme.cardBorder || '#334155';



  if (elSelectStroke) elSelectStroke.value = currentUiTheme.textStroke || 'contrast';
  const elRangeHaloW = document.getElementById('theme-range-halo-width');
  const elTxtHaloW = document.getElementById('theme-txt-halo-width');
  const elRangeHaloOp = document.getElementById('theme-range-halo-opacity');
  const elTxtHaloOp = document.getElementById('theme-txt-halo-opacity');

  const elRangeBgSat = document.getElementById('theme-range-bg-saturate');
  const elTxtBgSat = document.getElementById('theme-txt-bg-saturate');
  const elRangeBgBri = document.getElementById('theme-range-bg-brightness');
  const elTxtBgBri = document.getElementById('theme-txt-bg-brightness');
  const elRangeBgCon = document.getElementById('theme-range-bg-contrast');
  const elTxtBgCon = document.getElementById('theme-txt-bg-contrast');

  const hw = (typeof currentUiTheme.haloWidth === 'number') ? currentUiTheme.haloWidth : 6;
  const ho = (typeof currentUiTheme.haloOpacity === 'number') ? currentUiTheme.haloOpacity : 85;
  const bs = (typeof currentUiTheme.bgSaturate === 'number') ? currentUiTheme.bgSaturate : 130;
  const bb = (typeof currentUiTheme.bgBrightness === 'number') ? currentUiTheme.bgBrightness : 110;
  const bc = (typeof currentUiTheme.bgContrast === 'number') ? currentUiTheme.bgContrast : 115;

  if (elRangeHaloW) elRangeHaloW.value = hw;
  if (elTxtHaloW) elTxtHaloW.textContent = hw + 'px';
  if (elRangeHaloOp) elRangeHaloOp.value = ho;
  if (elTxtHaloOp) elTxtHaloOp.textContent = ho + '%';

  if (elRangeBgSat) elRangeBgSat.value = bs;
  if (elTxtBgSat) elTxtBgSat.textContent = bs + '%';
  if (elRangeBgBri) elRangeBgBri.value = bb;
  if (elTxtBgBri) elTxtBgBri.textContent = bb + '%';
  if (elRangeBgCon) elRangeBgCon.value = bc;
  if (elTxtBgCon) elTxtBgCon.textContent = bc + '%';




}







function onCustomThemeInput(key, val) {



  if (key === 'bg_color' || key === 'bg_hex') {



    if (val.startsWith('#') && (val.length === 4 || val.length === 7)) {



      currentUiTheme.bg = val;



    }



  } else if (key === 'pattern') {



    currentUiTheme.pattern = val;



  } else if (key === 'pat_color' || key === 'pat_hex') {



    if (val.startsWith('#') && (val.length === 4 || val.length === 7)) {



      currentUiTheme.patColor = val;



    }



  } else if (key === 'opacity') {



    currentUiTheme.opacity = parseInt(val, 10) || 0;



  } else if (key === 'scale') {



    currentUiTheme.scale = parseInt(val, 10) || 100;



  } else if (key === 'card_bg') {



    if (val.startsWith('#') && (val.length === 4 || val.length === 7)) {



      currentUiTheme.cardBg = val;



    }



  } else if (key === 'card_border') {



    if (val.startsWith('#') && (val.length === 4 || val.length === 7)) {



      currentUiTheme.cardBorder = val;



    }



  } else if (key === 'text_stroke') {



    currentUiTheme.textStroke = val;
  } else if (key === 'halo_width') {
    currentUiTheme.haloWidth = parseInt(val, 10) || 0;
  } else if (key === 'halo_opacity') {
    currentUiTheme.haloOpacity = parseInt(val, 10) || 0;
  } else if (key === 'bg_saturate') {
    currentUiTheme.bgSaturate = parseInt(val, 10) || 100;
  } else if (key === 'bg_brightness') {
    currentUiTheme.bgBrightness = parseInt(val, 10) || 100;
  } else if (key === 'bg_contrast') {
    currentUiTheme.bgContrast = parseInt(val, 10) || 100;
  }



  applyCustomUiTheme(currentUiTheme, true);



}







// ========================================================



// C-STORY-164: 3 CUSTOM THEME PRESET SLOTS SYSTEM



// ========================================================



let customThemeSlots = [null, null, null];







function loadThemeSlotsFromStorage() {



  try {



    const raw = localStorage.getItem('rpg_2048_custom_theme_slots');



    if (raw) {



      const parsed = JSON.parse(raw);



      if (Array.isArray(parsed)) {



        customThemeSlots = parsed;



        while (customThemeSlots.length < 3) customThemeSlots.push(null);



        return;



      }



    }



  } catch (e) {}



  customThemeSlots = [null, null, null];



}







function saveThemeSlot(slotIndex) {



  if (slotIndex < 0 || slotIndex >= 3) return;



  loadThemeSlotsFromStorage();



  const now = new Date();



  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;



  const snapshot = Object.assign({}, currentUiTheme, {



    savedAt: timeStr



  });



  customThemeSlots[slotIndex] = snapshot;



  localStorage.setItem('rpg_2048_custom_theme_slots', JSON.stringify(customThemeSlots));



  renderThemeSlotsUI();



}







function loadThemeSlot(slotIndex) {



  if (slotIndex < 0 || slotIndex >= 3) return;



  loadThemeSlotsFromStorage();



  const slot = customThemeSlots[slotIndex];



  if (slot) {



    applyCustomUiTheme(slot, true);



  } else {



    showGamePopup('⚠️ 此槽位尚未儲存任何配置！');



  }



}







function clearThemeSlot(slotIndex) {



  if (slotIndex < 0 || slotIndex >= 3) return;



  loadThemeSlotsFromStorage();



  customThemeSlots[slotIndex] = null;



  localStorage.setItem('rpg_2048_custom_theme_slots', JSON.stringify(customThemeSlots));



  renderThemeSlotsUI();



}







function renderThemeSlotsUI() {



  loadThemeSlotsFromStorage();



  for (let i = 0; i < 3; i++) {



    const slot = customThemeSlots[i];



    const previewEl = document.getElementById(`slot-preview-${i + 1}`);



    const timeEl = document.getElementById(`slot-time-${i + 1}`);



    const btnLoad = document.getElementById(`btn-slot-load-${i + 1}`);



    const btnClear = document.getElementById(`btn-slot-clear-${i + 1}`);







    if (slot) {



      if (previewEl) {



        previewEl.innerHTML = `<span style="display:inline-block; width:13px; height:13px; border-radius:50%; background:${slot.bg}; border:1px solid #94a3b8; vertical-align:middle; margin-right:3px;"></span><span style="display:inline-block; width:13px; height:13px; border-radius:50%; background:${slot.patColor}; border:1px solid #94a3b8; vertical-align:middle;"></span>`;



      }



      if (timeEl) {



        timeEl.textContent = `${slot.savedAt || '已保存'} (${slot.pattern})`;



        timeEl.style.color = '#38bdf8';



      }



      if (btnLoad) {



        btnLoad.disabled = false;



        btnLoad.className = 'cr-btn cr-btn-blue';



      }



      if (btnClear) {



        btnClear.disabled = false;



        btnClear.style.opacity = '1';



        btnClear.style.pointerEvents = 'auto';



      }



    } else {



      if (previewEl) {



        previewEl.innerHTML = `<span style="color:#64748b; font-size:0.75rem;">(空)</span>`;



      }



      if (timeEl) {



        timeEl.textContent = '未儲存';



        timeEl.style.color = '#64748b';



      }



      if (btnLoad) {



        btnLoad.disabled = true;



        btnLoad.className = 'cr-btn cr-btn-disabled';



      }



      if (btnClear) {



        btnClear.disabled = true;



        btnClear.style.opacity = '0.4';



        btnClear.style.pointerEvents = 'none';



      }



    }



  }



}







function applyQuickUiPreset(presetKey) {



  if (UI_THEME_PRESETS[presetKey]) {



    applyCustomUiTheme(UI_THEME_PRESETS[presetKey], true);



  }



}







function resetCustomUiTheme() {



  applyCustomUiTheme(UI_THEME_PRESETS['dark_night'], true);



}







function initCustomThemeFromStorage() {



  // 1. Splash Skin



  const savedSplash = localStorage.getItem('rpg_2048_splash_skin') || 'concept_b';



  changeSplashSkin(savedSplash);







  // 2. Custom UI Theme



  const savedThemeStr = localStorage.getItem('rpg_2048_custom_ui_theme');



  if (savedThemeStr) {



    try {



      const parsed = JSON.parse(savedThemeStr);



      applyCustomUiTheme(parsed, false);



    } catch (e) {



      applyCustomUiTheme(UI_THEME_PRESETS['dark_night'], false);



    }



  } else {



    applyCustomUiTheme(UI_THEME_PRESETS['dark_night'], false);



  }



  renderThemeSlotsUI();



}







  window.renderCampUpgrades = renderCampUpgrades;



  window.getForgePlainDescription = getForgePlainDescription;



  window.openSettingsModal = openSettingsModal;



  window.closeSettingsModal = closeSettingsModal;



  window.changeLanguageFromSelect = changeLanguageFromSelect;



  window.switchSettingTab = switchSettingTab;



  window.changeThemeSkin = changeThemeSkin;



  window.changeTileStyle = changeTileStyle;



  window.toggleInstantSkill = toggleInstantSkill;



  window.handleResetTutorial = handleResetTutorial;



  window.replayTutorialCombat = replayTutorialCombat;



  window.handleResetAllSaveData = handleResetAllSaveData;



  window.syncShopDisplay = syncShopDisplay;



  window.buyNoAdsPass = buyNoAdsPass;



  window.buyUnlimitedStamina = buyUnlimitedStamina;



  window.claimShopDailyGift = claimShopDailyGift;



  window.watchAdForGold = watchAdForGold;



  window.claimTestRecharge = claimTestRecharge;



  window.showStaminaInfo = showStaminaInfo;











  window.changeSplashSkin = changeSplashSkin;



  window.applyCustomUiTheme = applyCustomUiTheme;



  window.onCustomThemeInput = onCustomThemeInput;



  window.applyQuickUiPreset = applyQuickUiPreset;



  window.resetCustomUiTheme = resetCustomUiTheme;



  window.syncEquippedHeroVisuals = syncEquippedHeroVisuals;



  window.saveThemeSlot = saveThemeSlot;



  window.loadThemeSlot = loadThemeSlot;



  window.clearThemeSlot = clearThemeSlot;



  window.renderThemeSlotsUI = renderThemeSlotsUI;



  window.initCustomThemeFromStorage = initCustomThemeFromStorage;







})(window);



