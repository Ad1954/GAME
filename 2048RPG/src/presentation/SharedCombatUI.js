import {
  TileType,
  getTileTheme,
  getMonsterThemeByChapter,
  getGoldTheme,
  getEquipmentImagePath,
  getHeroImagePath,
  getMonsterImagePath,
  getGoldImagePath,
  getGoldVisualTransform,
  getGoldVisualEffects,
  buildGoldIconFilter,
  buildGoldTileBackground,
} from '../core/Constants.js';

/**
 * Shared board geometry fitter across combat modes (Main Story, Endless Tower, Gold Mine).
 * Computes board dimensions, applies them to boardEl, and writes `--tile-cell-w` & `--tile-font-scale`
 * CSS variables so tile numbers and badges scale proportionally to actual cell width.
 */
export function fitBoardToContainer(boardEl, containerEl, options = {}) {
  if (!boardEl || !containerEl) return null;

  const {
    aspectRatio = 5 / 6,
    padW = 8,
    padH = 8,
    reservedHeight = 0,
    minAvailW = 80,
    minAvailH = 80,
    minBoardW = 0,
    maxBoardW = Infinity,
    useFloorAvail = false,
    useImportant = false,
    setMaxHeight = false,
    gridCols = 5,
    gridGapTotal = 40,
  } = options;

  let availW = containerEl.clientWidth - padW;
  let availH = containerEl.clientHeight - padH - reservedHeight;

  if (useFloorAvail) {
    availW = Math.max(minAvailW, availW);
    availH = Math.max(minAvailH, availH);
  } else if (availW < minAvailW || availH < minAvailH) {
    return null;
  }

  let boardW = Math.floor(Math.min(availW, availH * aspectRatio, maxBoardW));
  if (minBoardW > 0) {
    boardW = Math.floor(Math.max(minBoardW, boardW));
  }
  const boardH = aspectRatio === 1 ? boardW : Math.floor(boardW / aspectRatio);

  if (useImportant) {
    boardEl.style.setProperty('width', `${boardW}px`, 'important');
    boardEl.style.setProperty('height', `${boardH}px`, 'important');
    if (setMaxHeight) {
      boardEl.style.setProperty('max-height', `${availH}px`, 'important');
    }
  } else {
    boardEl.style.width = `${boardW}px`;
    boardEl.style.height = `${boardH}px`;
    if (setMaxHeight) {
      boardEl.style.maxHeight = `${availH}px`;
    }
  }

  const cellW = Math.max(32, Math.floor((boardW - gridGapTotal) / gridCols));
  const fontScale = (cellW / 76).toFixed(3);
  boardEl.style.setProperty('--tile-cell-w', `${cellW}px`);
  boardEl.style.setProperty('--tile-font-scale', fontScale);

  return { boardW, boardH, cellW, availW, availH };
}

/**
 * Resolves unified rendering metadata for a combat tile.
 */
export function resolveTileRenderData(tile, options = {}) {
  const {
    activeSkin = 'kingdom',
    activeIconStyle = 'style_e_clay',
    activeHeroClass = 'knight',
    activeChapterId = undefined,
    goldPreset = 'standard',
    useGoldThemeHelper = false,
  } = options;

  let theme = useGoldThemeHelper && tile.isGold()
    ? getGoldTheme(tile.value)
    : getTileTheme(tile.type, tile.value, activeSkin);

  if (tile.isMonster()) {
    const chTheme = getMonsterThemeByChapter(activeChapterId, tile.value);
    if (chTheme) {
      theme = { ...theme, ...chTheme };
    }
  }

  let tileImgPath = null;
  let imgAlt = 'tile';

  if (tile.isEquipment()) {
    tileImgPath = getEquipmentImagePath(tile.value, activeIconStyle, activeHeroClass);
    imgAlt = theme ? theme.name : 'equip';
  } else if (tile.isHero()) {
    tileImgPath = getHeroImagePath(tile.value, activeIconStyle, activeHeroClass || 'knight');
    imgAlt = theme ? theme.name : 'hero';
  } else if (tile.isMonster()) {
    tileImgPath = getMonsterImagePath(activeChapterId, tile.value, activeIconStyle);
    imgAlt = theme ? theme.name : 'monster';
  } else if (tile.isGold()) {
    tileImgPath = getGoldImagePath(tile.value, goldPreset);
    imgAlt = theme ? theme.name : 'gold';
  }

  const goldTransform = tile.isGold() ? getGoldVisualTransform(tile.value, goldPreset) : null;
  const goldEffects = tile.isGold() ? getGoldVisualEffects(goldPreset) : null;

  return {
    theme,
    tileImgPath,
    imgAlt,
    goldTransform,
    goldEffects,
    isSplitter: Boolean(tile.isMonster() && tile.splitOnDeath),
    isCompactValue: tile.value >= 10000,
  };
}

/**
 * Creates a DOM element for a combat tile using the shared rendering rules.
 */
export function createSharedTileElement(tile, options = {}) {
  const {
    activeSkin = 'kingdom',
    activeLayout = 'layout_modern_pure',
    includeNameSpan = true,
  } = options;

  const data = resolveTileRenderData(tile, options);
  const { theme, tileImgPath, imgAlt, goldTransform, goldEffects, isSplitter, isCompactValue } = data;

  const el = document.createElement('div');
  el.className = `tile tile-${tile.type.toLowerCase()} skin-${activeSkin} theme-${activeSkin} ${activeLayout}`;
  el.dataset.id = tile.id;
  el.dataset.value = tile.value;

  if (theme) {
    el.style.backgroundColor = theme.bg;
    if (tile.isGold()) {
      el.style.background = buildGoldTileBackground(theme, goldEffects);
    } else if (theme.bgEnd) {
      el.style.background = `linear-gradient(180deg, ${theme.bg} 0%, ${theme.bgEnd} 100%)`;
    }
    el.style.color = theme.text;
    if (!tile.isHero() && !tile.isMonster()) {
      el.style.borderColor = theme.border;
    }
  }

  const badgeSpan = document.createElement('div');
  badgeSpan.className = 'tile-badge';

  if (tileImgPath) {
    badgeSpan.classList.add('has-tile-img');
    const img = document.createElement('img');
    img.className = 'tile-icon-img';
    img.src = tileImgPath;
    img.alt = imgAlt;
    if (tile.isGold() && goldTransform) {
      img.style.transform = `translate(${goldTransform.offsetX}px, ${goldTransform.offsetY}px) scale(${goldTransform.scale})`;
      img.style.filter = buildGoldIconFilter(goldEffects);
    }
    img.onerror = () => {
      img.remove();
      badgeSpan.classList.remove('has-tile-img');
      badgeSpan.textContent = theme ? theme.badge : '';
    };
    badgeSpan.appendChild(img);
  } else {
    badgeSpan.textContent = theme ? theme.badge : '';
  }

  const valueSpan = document.createElement('div');
  valueSpan.className = 'tile-value';
  if (isCompactValue) {
    valueSpan.classList.add('tile-value-compact');
  }
  valueSpan.textContent = tile.value;

  el.appendChild(badgeSpan);
  el.appendChild(valueSpan);

  if (includeNameSpan) {
    const nameSpan = document.createElement('div');
    nameSpan.className = 'tile-name';
    nameSpan.textContent = theme ? theme.name : '';
    el.appendChild(nameSpan);
  }

  if (isSplitter) {
    el.classList.add('tile-splitter');
    const splitIndicator = document.createElement('div');
    splitIndicator.className = 'tile-split-indicator';
    splitIndicator.textContent = '🦠分裂';
    el.appendChild(splitIndicator);
  }

  return el;
}

/**
 * Builds an HTML string for a combat tile (used by template-string board views such as EndlessTowerView).
 */
export function buildSharedTileHtml(tile, options = {}) {
  const {
    activeSkin = 'icon_focus',
    activeLayout = 'layout_modern_pure',
    skipHeroThemeStyle = true,
  } = options;

  const data = resolveTileRenderData(tile, {
    ...options,
    activeSkin,
    useGoldThemeHelper: true,
  });
  const { theme, tileImgPath, goldTransform, goldEffects, isSplitter, isCompactValue } = data;

  let typeCls = `tile-${tile.type.toLowerCase()}`;
  if (isSplitter) typeCls += ' tile-splitter';

  let tileStyle = '';
  if (!(skipHeroThemeStyle && tile.type === TileType.HERO) && theme && theme.bg) {
    if (tile.isGold()) {
      tileStyle = `background: ${buildGoldTileBackground(theme, goldEffects)}; border-color: ${theme.border};`;
    } else {
      const bg = theme.bgEnd
        ? `linear-gradient(180deg, ${theme.bg} 0%, ${theme.bgEnd} 100%)`
        : theme.bg;
      const borderPart = !tile.isMonster() && theme.border ? ` border-color: ${theme.border};` : '';
      tileStyle = `background: ${bg};${borderPart} color: ${theme.text || '#fff'};`;
    }
  }

  let imgStyle = '';
  if (tile.isGold() && goldTransform) {
    imgStyle = `transform: translate(${goldTransform.offsetX}px, ${goldTransform.offsetY}px) scale(${goldTransform.scale}); filter: ${buildGoldIconFilter(goldEffects)};`;
  }

  const splitHtml = isSplitter ? '<div class="tile-split-indicator">🦠分裂</div>' : '';
  const valCompact = isCompactValue ? 'tile-value-compact' : '';

  return `
    <div class="tile ${typeCls} skin-${activeSkin} theme-${activeSkin} ${activeLayout}" style="${tileStyle}">
      <div class="tile-badge has-tile-img">
        <img class="tile-icon-img" src="${tileImgPath || ''}" alt="${tile.value}" draggable="false" style="${imgStyle}" />
      </div>
      <div class="tile-value ${valCompact}">${tile.value}</div>
      ${splitHtml}
    </div>
  `;
}
