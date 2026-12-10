/**
 * Copyright (c) 2026 The xterm.js authors. All rights reserved.
 * @license MIT
 */

import { getWindow } from '../Dom';
import { getCoords, getCoordsRelativeToElement } from '../input/Mouse';
import { IBufferService } from '../../common/services/Services';
import { visualToLogicalColumn } from './RowLayoutService';
import { ICharSizeService, IMouseCoordsService, IRenderService, IRowLayoutService } from './Services';

export class MouseCoordsService implements IMouseCoordsService {
  public serviceBrand: undefined;

  constructor(
    @ICharSizeService private readonly _charSizeService: ICharSizeService,
    @IRenderService private readonly _renderService: IRenderService,
    @IBufferService private readonly _bufferService: IBufferService,
    @IRowLayoutService private readonly _rowLayoutService: IRowLayoutService
  ) {
  }

  public getCoords(event: {clientX: number, clientY: number}, element: HTMLElement, colCount: number, rowCount: number, isSelection?: boolean): [number, number] | undefined {
    const coords = this._getVisualCoords(event, element, colCount, rowCount, isSelection);
    const layout = coords && this._rowLayoutService.getLayout(coords[1] - 1 + this._bufferService.buffer.ydisp);
    if (!layout) {
      return coords;
    }
    const cell = this._getVisualCoords(event, element, colCount, rowCount)![0];
    coords[0] = visualToLogicalColumn(layout, cell - 1, isSelection ? coords[0] > cell : undefined) + 1;
    return coords;
  }

  private _getVisualCoords(event: {clientX: number, clientY: number}, element: HTMLElement, colCount: number, rowCount: number, isSelection?: boolean): [number, number] | undefined {
    return getCoords(
      getWindow(element),
      event,
      element,
      colCount,
      rowCount,
      this._charSizeService.hasValidSize,
      this._renderService.dimensions.css.cell.width,
      this._renderService.dimensions.css.cell.height,
      isSelection
    );
  }

  public getMouseReportCoords(event: MouseEvent, element: HTMLElement): { col: number, row: number, x: number, y: number } | undefined {
    const coords = getCoordsRelativeToElement(getWindow(element), event, element);
    // The coordinates can be NaN, for example when the element was removed from the DOM (the
    // computed padding is empty) or when the event has no clientX/clientY
    if (!Number.isFinite(coords[0]) || !Number.isFinite(coords[1])) {
      return undefined;
    }
    if (!this._charSizeService.hasValidSize) {
      return undefined;
    }
    coords[0] = Math.min(Math.max(coords[0], 0), this._renderService.dimensions.css.canvas.width - 1);
    coords[1] = Math.min(Math.max(coords[1], 0), this._renderService.dimensions.css.canvas.height - 1);
    return {
      col: Math.floor(coords[0] / this._renderService.dimensions.css.cell.width),
      row: Math.floor(coords[1] / this._renderService.dimensions.css.cell.height),
      x: Math.floor(coords[0]),
      y: Math.floor(coords[1])
    };
  }
}
