// Spawner.js: Equipment and Monster Spawner for Commercial Edition

import { Direction, TileType, getActiveSpawnMode } from './Constants.js';
import { Tile } from './Tile.js';

export class Spawner {
  constructor(board, options = {}) {
    this.board = board;
    this.spawnMode = options.spawnMode || null;
  }

  /**
   * Picks an empty cell for natural turn spawns.
   * Under `opposite_edge`, prioritizes empty cells along the edge opposite to `direction`
   * on the lines that actually moved (`movedLines`), falling back to any empty cell if none exist.
   */
  pickSpawnCell(spawnOpts = {}) {
    const empty = this.board.getEmptyCells();
    if (empty.length === 0) return null;

    const mode = spawnOpts.spawnMode || this.spawnMode || getActiveSpawnMode();
    const { direction = null, movedLines = null } = spawnOpts;

    if (mode === 'opposite_edge' && direction) {
      const maxIdx = this.board.size - 1;
      const lineSet = Array.isArray(movedLines) && movedLines.length > 0 ? new Set(movedLines) : null;
      let edgeCells = [];

      if (direction === Direction.LEFT) {
        edgeCells = empty.filter(cell => cell.c === maxIdx && (!lineSet || lineSet.has(cell.r)));
      } else if (direction === Direction.RIGHT) {
        edgeCells = empty.filter(cell => cell.c === 0 && (!lineSet || lineSet.has(cell.r)));
      } else if (direction === Direction.UP) {
        edgeCells = empty.filter(cell => cell.r === maxIdx && (!lineSet || lineSet.has(cell.c)));
      } else if (direction === Direction.DOWN) {
        edgeCells = empty.filter(cell => cell.r === 0 && (!lineSet || lineSet.has(cell.c)));
      }

      if (edgeCells.length > 0) {
        return edgeCells[Math.floor(Math.random() * edgeCells.length)];
      }
    }

    return empty[Math.floor(Math.random() * empty.length)];
  }

  spawnHero(value, pos = { r: 4, c: 0 }) {
    const tile = new Tile(value, TileType.HERO, pos.r, pos.c);
    this.board.setTile(pos.r, pos.c, tile);
    return tile;
  }

  spawnMonster(value, pos, extra = {}) {
    const tile = new Tile(value, TileType.MONSTER, pos.r, pos.c, extra);
    this.board.setTile(pos.r, pos.c, tile);
    return tile;
  }

  spawnEquipment(value, pos = null, spawnOpts = {}) {
    let target = pos;
    if (!target) {
      target = this.pickSpawnCell(spawnOpts);
      if (!target) return null;
    }
    const tile = new Tile(value, TileType.EQUIPMENT, target.r, target.c);
    this.board.setTile(target.r, target.c, tile);
    return tile;
  }

  // Computes which equipment value would spawn given the base stat tier (for Next preview)
  calculateTurnEquipmentValue(tierConfigOrBase = null) {
    let val = 2;
    if (tierConfigOrBase && typeof tierConfigOrBase === 'object' && tierConfigOrBase.baseRange && tierConfigOrBase.weights) {
      const rand = Math.random();
      let acc = 0;
      for (let i = 0; i < tierConfigOrBase.weights.length; i++) {
        acc += tierConfigOrBase.weights[i];
        if (rand < acc) {
          val = tierConfigOrBase.baseRange[i];
          break;
        }
      }
      if (!val) val = tierConfigOrBase.baseRange[0];
    } else if (typeof tierConfigOrBase === 'number') {
      val = Math.random() < 0.85 ? tierConfigOrBase : tierConfigOrBase * 2;
    } else {
      val = Math.random() < 0.85 ? 2 : 4;
    }
    return val;
  }

  // Spawns natural equipment after each valid move, respecting base stat tier
  spawnTurnEquipment(tierConfigOrBase = null) {
    const empty = this.board.getEmptyCells();
    if (empty.length === 0) return null;
    const cell = empty[Math.floor(Math.random() * empty.length)];
    const val = this.calculateTurnEquipmentValue(tierConfigOrBase);
    return this.spawnEquipment(val, cell);
  }

  // Spawns a dedicated Gold Tile at empty space or target
  spawnGold(value = 2, pos = null, spawnOpts = {}) {
    let target = pos;
    if (!target) {
      target = this.pickSpawnCell(spawnOpts);
      if (!target) return null;
    }
    const tile = new Tile(value, TileType.GOLD, target.r, target.c);
    this.board.setTile(target.r, target.c, tile);
    return tile;
  }
}
