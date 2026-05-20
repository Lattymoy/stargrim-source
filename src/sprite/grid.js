// ─────────────────────────────────────────────────────────────────
// Grid — pixel container shared by all sprite pipeline stages.
//
// Conventions:
//   - Internal storage: row-major, top-to-bottom (canvas-standard).
//   - Public API uses SPRITE Y: y=0 is BOTTOM (feet), y increases up.
//     This matches the existing rig (REST.hipMidY=5, etc.) and the
//     run-list format consumed by drawRiggedPart.
//   - X is signed: negative = back of body (in side view, back is
//     toward -X), positive = front. The grid's `anchorX` field
//     stores the column index of x=0.
//   - Color values are HEX strings ('#rrggbb') OR the sentinel string
//     '' (empty) meaning "no pixel" / transparent.
//
// Why hex strings (not packed Uint32)?
//   - Pipeline output goes directly into the rig's run-list, which
//     uses hex strings. No conversion at the boundary = no rounding.
//   - Pipeline stages compose by string equality and tone-ramp index
//     lookups, not arithmetic. No perf penalty here.
// ─────────────────────────────────────────────────────────────────

export const EMPTY = '';

export class Grid {
  /**
   * @param {number} width  — pixel columns
   * @param {number} height — pixel rows
   * @param {number} anchorX — column index of x=0 (signed-X origin).
   *   For a 9-wide grid centered at x=0, anchorX is typically 4.
   */
  constructor(width, height, anchorX) {
    if (!Number.isInteger(width) || width <= 0) {
      throw new Error(`Grid width must be positive integer, got ${width}`);
    }
    if (!Number.isInteger(height) || height <= 0) {
      throw new Error(`Grid height must be positive integer, got ${height}`);
    }
    this.width = width;
    this.height = height;
    this.anchorX = anchorX;
    // pixels[row][col] — row 0 is TOP of grid (canvas convention).
    // Public API translates sprite-y to row internally.
    this.pixels = new Array(height);
    for (let r = 0; r < height; r++) {
      this.pixels[r] = new Array(width).fill(EMPTY);
    }
  }

  /**
   * Convert sprite-y (y=0 bottom) to row index (row=0 top).
   * @private
   */
  _yToRow(y) {
    return this.height - 1 - y;
  }

  /**
   * Convert signed X to column index.
   * @private
   */
  _xToCol(x) {
    return x + this.anchorX;
  }

  /**
   * Bounds-check on column/row. Returns false if out of grid.
   * @private
   */
  _inBounds(col, row) {
    return col >= 0 && col < this.width && row >= 0 && row < this.height;
  }

  /**
   * Set a pixel by signed-X, sprite-Y coords.
   * Silently no-ops if out of bounds (so silhouette code can write
   * generously without bounds checking).
   * @param {number} x — signed X (anchored at 0)
   * @param {number} y — sprite Y (0 = bottom)
   * @param {string} color — '#rrggbb' or EMPTY ''
   */
  set(x, y, color) {
    const col = this._xToCol(x);
    const row = this._yToRow(y);
    if (this._inBounds(col, row)) {
      this.pixels[row][col] = color;
    }
  }

  /**
   * Get pixel at signed-X, sprite-Y. Returns EMPTY for out-of-bounds.
   */
  get(x, y) {
    const col = this._xToCol(x);
    const row = this._yToRow(y);
    if (!this._inBounds(col, row)) return EMPTY;
    return this.pixels[row][col];
  }

  /**
   * Check whether a sprite-coord position has any pixel.
   */
  has(x, y) {
    return this.get(x, y) !== EMPTY;
  }

  /**
   * Iterate every set pixel: callback receives (x, y, color).
   * Iteration order is row-major top-to-bottom, sprite-y descending.
   */
  forEach(cb) {
    for (let row = 0; row < this.height; row++) {
      const y = this.height - 1 - row;
      const rowArr = this.pixels[row];
      for (let col = 0; col < this.width; col++) {
        const c = rowArr[col];
        if (c !== EMPTY) {
          cb(col - this.anchorX, y, c);
        }
      }
    }
  }

  /**
   * Count of non-empty pixels.
   */
  count() {
    let n = 0;
    for (let r = 0; r < this.height; r++) {
      for (let c = 0; c < this.width; c++) {
        if (this.pixels[r][c] !== EMPTY) n++;
      }
    }
    return n;
  }

  /**
   * Convert to the run-list format consumed by drawRiggedPart.
   * Each pixel becomes a 1-wide run. Returns an array of
   * { x, y, w, c } objects in sprite-Y (y=0 bottom) coords with
   * the X relative to anchorX subtracted (signed X already).
   *
   * Run-merging (adjacent same-color horizontal pixels into one run)
   * is intentionally skipped here — the renderer doesn't need it for
   * correctness, and one-pixel-per-run keeps debugging clean.
   * A future optimization pass can merge runs without changing output.
   */
  toRuns() {
    const runs = [];
    this.forEach((x, y, c) => {
      runs.push({ x, y, w: 1, c });
    });
    return runs;
  }

  /**
   * Convert to a flat array of { col, row, c } in canvas coords
   * (row 0 = top). Used by the Python renderer.
   */
  toFlatPixels() {
    const out = [];
    for (let row = 0; row < this.height; row++) {
      for (let col = 0; col < this.width; col++) {
        const c = this.pixels[row][col];
        if (c !== EMPTY) {
          out.push({ col, row, c });
        }
      }
    }
    return out;
  }
}
