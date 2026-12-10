/**
 * Copyright (c) 2026 The xterm.js authors. All rights reserved.
 * @license MIT
 */

import { IBufferLine } from '../../common/buffer/Types';
import { CellData } from '../../common/buffer/CellData';
import { Emitter } from '../../common/Event';
import { Disposable, toDisposable } from '../../common/Lifecycle';
import { IBufferService } from '../../common/services/Services';
import type { IDisposable, IRowLayout } from '@xterm/xterm';
import { IResolvedRowJoin, IResolvedRowLayout, IRowLayoutService } from './Services';

export type RowLayoutProvider = (bufferRow: number) => IRowLayout | undefined;

export class RowLayoutService extends Disposable implements IRowLayoutService {
  public serviceBrand: undefined;

  private readonly _providers: RowLayoutProvider[] = [];

  private readonly _onChange = this._register(new Emitter<void>());
  public readonly onChange = this._onChange.event;

  constructor(
    @IBufferService private readonly _bufferService: IBufferService
  ) {
    super();
  }

  public registerProvider(provider: RowLayoutProvider): IDisposable {
    this._providers.push(provider);
    this._onChange.fire();
    return toDisposable(() => {
      const index = this._providers.indexOf(provider);
      if (index !== -1) {
        this._providers.splice(index, 1);
        this._onChange.fire();
      }
    });
  }

  public getLayout(bufferRow: number): IResolvedRowLayout | undefined {
    for (const provider of this._providers) {
      try {
        const layout = provider(bufferRow);
        if (layout) {
          return resolveLayout(layout, this._bufferService.cols);
        }
      } catch (e) {
        // A broken provider must not stop the terminal from rendering
        console.error(e);
      }
    }
    return undefined;
  }
}

function resolveLayout(layout: IRowLayout, cols: number): IResolvedRowLayout {
  const { visualToLogical } = layout;
  if (visualToLogical.length !== cols) {
    throw new Error(`Row layout must have ${cols} columns, got ${visualToLogical.length}`);
  }
  const logicalToVisual = new Int32Array(cols).fill(-1);
  for (let x = 0; x < cols; x++) {
    const logical = visualToLogical[x];
    if (!(logical >= 0 && logical < cols) || logicalToVisual[logical] !== -1) {
      throw new Error('Row layout must contain every column exactly once');
    }
    logicalToVisual[logical] = x;
  }
  let lastEnd = 0;
  for (const join of layout.joins ?? []) {
    if (join.start < lastEnd || join.end <= join.start || join.end > cols) {
      throw new Error('Row layout joins must be sorted, must not overlap and must be within the row');
    }
    lastEnd = join.end;
  }
  return { visualToLogical, logicalToVisual, joins: layout.joins ?? [] };
}

const $cell = new CellData();

/**
 * Splits the joins of a row wherever the parts must be drawn differently: at the edges of the
 * selection, around the cursor and where the cell attributes change. Splitting keeps the characters
 * of each part joined.
 * @param layout The layout of the row.
 * @param line The buffer line of the row.
 * @param cursorX The visual column of the cursor, -1 when it's not on the row.
 * @param isSelected Whether a buffer column is selected.
 */
export function splitRowJoins(layout: IResolvedRowLayout, line: IBufferLine, cursorX: number, isSelected: (logicalX: number) => boolean): IResolvedRowJoin[] {
  const result: IResolvedRowJoin[] = [];
  const { visualToLogical } = layout;
  for (const join of layout.joins) {
    let start = join.start;
    for (let x = start + 1; x <= join.end; x++) {
      if (x < join.end && x !== cursorX && x - 1 !== cursorX && !isBoundary(x)) {
        continue;
      }
      if (start === join.start && x === join.end) {
        if (x - start > 1 || join.text) {
          result.push({ start, end: x, text: join.text ?? getText(start, x) });
        }
      } else {
        // Without its neighbors, anything but a letter at the edge of a right to left part would be
        // drawn on the other side of it
        let end = x;
        while (start < end && !isLetter(start)) {
          start++;
        }
        while (end > start && !isLetter(end - 1)) {
          end--;
        }
        if (end - start > 1) {
          result.push({ start, end, text: getText(start, end) });
        }
      }
      start = x;
    }
  }
  return result;

  function isBoundary(x: number): boolean {
    const a = visualToLogical[x - 1];
    const b = visualToLogical[x];
    line.loadCell(a, $cell);
    const { fg, bg } = $cell;
    line.loadCell(b, $cell);
    return fg !== $cell.fg || bg !== $cell.bg || isSelected(a) !== isSelected(b);
  }

  function isLetter(x: number): boolean {
    return /^[\p{L}\p{M}]/u.test(line.getString(visualToLogical[x]));
  }

  function getText(start: number, end: number): string {
    return Array.from({ length: end - start }, (_, i) => visualToLogical[start + i])
      .sort((a, b) => a - b)
      .map(x => line.translateToString(false, x, x + 1))
      .join('');
  }
}

/**
 * Maps a visual column to a logical column.
 * @param layout The layout of the row.
 * @param x The 0-based visual column.
 * @param rightHalf Whether the right half of the cell is targeted, undefined to target the cell as
 * a whole. When set, the column of the edge between characters that is closest is returned.
 */
export function visualToLogicalColumn(layout: IResolvedRowLayout, x: number, rightHalf?: boolean): number {
  const map = layout.visualToLogical;
  const logical = map[x];
  if (rightHalf === undefined) {
    return logical;
  }
  const isRtl = map[x + 1] === logical - 1 || map[x - 1] === logical + 1;
  return logical + (isRtl !== rightHalf ? 1 : 0);
}
