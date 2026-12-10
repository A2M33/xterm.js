/**
 * Copyright (c) 2026 The xterm.js authors. All rights reserved.
 * @license MIT
 */

import jsdom = require('jsdom');
import { assert } from 'chai';
import { MouseCoordsService } from './MouseCoordsService';
import { MockBufferService } from '../../common/TestUtils.test';
import { MockCharSizeService, MockRenderService, MockRowLayoutService } from '../TestUtils.test';

describe('MouseCoordsService', () => {
  let mouseCoordsService: MouseCoordsService;
  let element: HTMLElement;
  let rowLayoutService: MockRowLayoutService;

  it('getCoords should return buffer columns on rows with a layout', () => {
    // 2 cells left to right, then 3 right to left
    const order = [0, 1, 4, 3, 2, 5, 6, 7, 8, 9];
    rowLayoutService.layout = { visualToLogical: order, logicalToVisual: order, joins: [] };
    const column = (clientX: number, isSelection?: boolean): number => mouseCoordsService.getCoords({ clientX, clientY: 5 }, element, 10, 10, isSelection)![0] - 1;
    assert.deepEqual([5, 15, 25, 35, 45, 55].map(x => column(x)), [0, 1, 4, 3, 2, 5]);
    // The left half of a right to left cell is the edge after its character
    assert.deepEqual([13, 18, 23, 28, 43, 48].map(x => column(x, true)), [1, 2, 5, 4, 3, 2]);
  });

  beforeEach(() => {
    const renderService = new MockRenderService();
    renderService.dimensions.css.canvas.width = 100;
    renderService.dimensions.css.canvas.height = 200;
    renderService.dimensions.css.cell.width = 10;
    renderService.dimensions.css.cell.height = 20;
    rowLayoutService = new MockRowLayoutService();
    mouseCoordsService = new MouseCoordsService(new MockCharSizeService(10, 20), renderService, new MockBufferService(10, 10), rowLayoutService);
    const document = new jsdom.JSDOM('').window.document;
    element = document.createElement('div');
    document.body.appendChild(element);
  });

  describe('getMouseReportCoords', () => {
    it('should return the cell and pixel coords', () => {
      assert.deepEqual(
        mouseCoordsService.getMouseReportCoords({ clientX: 25, clientY: 45 } as MouseEvent, element),
        { col: 2, row: 2, x: 25, y: 45 }
      );
    });

    it('should return undefined when the coords are not finite', () => {
      assert.equal(mouseCoordsService.getMouseReportCoords({} as MouseEvent, element), undefined);
      assert.equal(mouseCoordsService.getMouseReportCoords({ clientX: NaN, clientY: 45 } as MouseEvent, element), undefined);
      assert.equal(mouseCoordsService.getMouseReportCoords({ clientX: 25, clientY: Infinity } as MouseEvent, element), undefined);
    });
  });
});
