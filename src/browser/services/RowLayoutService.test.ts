/**
 * Copyright (c) 2026 The xterm.js authors. All rights reserved.
 * @license MIT
 */

import { assert } from 'chai';
import { MockBufferService } from '../../common/TestUtils.test';
import { BufferLine } from '../../common/buffer/BufferLine';
import { CellData } from '../../common/buffer/CellData';
import { RowLayoutService, splitRowJoins, visualToLogicalColumn } from './RowLayoutService';
import { IResolvedRowLayout } from './Services';

function createLine(text: string): BufferLine {
  const line = new BufferLine(text.length, CellData.fromCharData([0, ' ', 1, 32]));
  [...text].forEach((c, i) => line.setCell(i, CellData.fromCharData([0, c, 1, c.charCodeAt(0)])));
  return line;
}

describe('RowLayoutService', () => {
  let service: RowLayoutService;
  let originalError: typeof console.error;

  beforeEach(() => {
    service = new RowLayoutService(new MockBufferService(4, 2));
    originalError = console.error;
    console.error = () => {};
  });
  afterEach(() => {
    console.error = originalError;
  });

  describe('getLayout', () => {
    it('should return undefined without providers', () => {
      assert.equal(service.getLayout(0), undefined);
    });
    it('should use the first provider that returns a layout and calculate the inverse', () => {
      service.registerProvider(() => undefined);
      service.registerProvider(row => row === 1 ? { visualToLogical: [2, 0, 1, 3] } : undefined);
      assert.equal(service.getLayout(0), undefined);
      assert.deepEqual(Array.from(service.getLayout(1)!.logicalToVisual), [1, 2, 0, 3]);
    });
    it('should stop using a disposed provider', () => {
      const provider = service.registerProvider(() => ({ visualToLogical: [3, 2, 1, 0] }));
      provider.dispose();
      assert.equal(service.getLayout(0), undefined);
    });
    it('should fire onChange when providers change', () => {
      let count = 0;
      service.onChange(() => count++);
      const provider = service.registerProvider(() => undefined);
      provider.dispose();
      provider.dispose();
      assert.equal(count, 2);
    });
    for (const [name, layout] of [
      ['short maps', { visualToLogical: [1, 0] }],
      ['duplicate columns', { visualToLogical: [0, 0, 1, 2] }],
      ['columns outside the row', { visualToLogical: [0, 1, 2, 4] }],
      ['overlapping joins', { visualToLogical: [0, 1, 2, 3], joins: [{ start: 0, end: 2 }, { start: 1, end: 3 }] }],
      ['joins outside the row', { visualToLogical: [0, 1, 2, 3], joins: [{ start: 2, end: 5 }] }]
    ] as const) {
      it(`should ignore ${name}`, () => {
        service.registerProvider(() => layout as any);
        assert.equal(service.getLayout(0), undefined);
      });
    }
    it('should ignore providers that throw', () => {
      service.registerProvider(() => { throw new Error('test'); });
      assert.equal(service.getLayout(0), undefined);
    });
  });

  describe('splitRowJoins', () => {
    // abcdef is shown as fedcba
    const layout: IResolvedRowLayout = {
      visualToLogical: [5, 4, 3, 2, 1, 0],
      logicalToVisual: [5, 4, 3, 2, 1, 0],
      joins: [{ start: 0, end: 6, text: 'stretched' }]
    };
    it('should keep the text of joins that are not split', () => {
      assert.deepEqual(splitRowJoins(layout, createLine('abcdef'), -1, () => false), [{ start: 0, end: 6, text: 'stretched' }]);
    });
    it('should split at the edges of the selection, using logical text', () => {
      assert.deepEqual(splitRowJoins(layout, createLine('abcdef'), -1, x => x < 3), [
        { start: 0, end: 3, text: 'def' },
        { start: 3, end: 6, text: 'abc' }
      ]);
    });
    it('should leave the cursor out', () => {
      assert.deepEqual(splitRowJoins(layout, createLine('abcdef'), 2, () => false), [
        { start: 0, end: 2, text: 'ef' },
        { start: 3, end: 6, text: 'abc' }
      ]);
    });
    it('should split where attributes change', () => {
      const line = createLine('abcdef');
      const cell = line.loadCell(0, new CellData());
      cell.fg = 5;
      line.setCell(0, cell);
      line.setCell(1, Object.assign(line.loadCell(1, new CellData()), { fg: 5 }));
      assert.deepEqual(splitRowJoins(layout, line, -1, () => false), [
        { start: 0, end: 4, text: 'cdef' },
        { start: 4, end: 6, text: 'ab' }
      ]);
    });
    it('should trim everything but letters from the edges of split parts', () => {
      assert.deepEqual(splitRowJoins(layout, createLine('abc:ef'), -1, x => x < 4), [
        { start: 0, end: 2, text: 'ef' },
        { start: 3, end: 6, text: 'abc' }
      ]);
    });
  });

  describe('visualToLogicalColumn', () => {
    // ab| then cde shown right to left
    const layout: IResolvedRowLayout = { visualToLogical: [0, 1, 4, 3, 2], logicalToVisual: [0, 1, 4, 3, 2], joins: [] };
    it('should map cells', () => {
      assert.deepEqual([0, 1, 2, 3, 4].map(x => visualToLogicalColumn(layout, x)), [0, 1, 4, 3, 2]);
    });
    it('should map edges', () => {
      assert.deepEqual([0, 1, 2, 3, 4].map(x => visualToLogicalColumn(layout, x, false)), [0, 1, 5, 4, 3]);
      assert.deepEqual([0, 1, 2, 3, 4].map(x => visualToLogicalColumn(layout, x, true)), [1, 2, 4, 3, 2]);
    });
  });
});
