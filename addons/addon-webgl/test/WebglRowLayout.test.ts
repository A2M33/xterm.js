/**
 * Copyright (c) 2026 The xterm.js authors. All rights reserved.
 * @license MIT
 */

import test, { expect } from '@playwright/test';
import type { IDisposable, IRowLayout, Terminal } from '@xterm/xterm';
import type { WebglAddon } from '@xterm/addon-webgl';
import { ITestContext, createTestContext, openTerminal, pollFor } from '../../../test/playwright/TestUtils';
import { platform } from 'os';

interface ITestWebglAddon extends WebglAddon {
  _renderer?: {
    dimensions: { css: { cell: { width: number, height: number } } };
    _model: { cells: Uint32Array, cursor?: { x: number, y: number } };
  };
}

interface ITestWindow {
  WebglAddon: new () => ITestWebglAddon;
  term: Terminal;
  addon: ITestWebglAddon;
  provider: IDisposable;
}

test.describe('WebGL row layout', () => {
  if (platform() === 'linux') {
    test.skip(({ browserName }) => browserName === 'firefox' || browserName === 'webkit');
  }

  let ctx: ITestContext;
  test.beforeEach(async ({ browser }) => {
    ctx = await createTestContext(browser);
    await openTerminal(ctx, { cols: 10, rows: 2, allowProposedApi: true });
    await ctx.page.evaluate(() => {
      const w = window as unknown as ITestWindow;
      w.addon = new w.WebglAddon();
      w.term.loadAddon(w.addon);
    });
  });
  test.afterEach(async () => {
    await ctx.page.close();
  });

  test('shows cells at their visual column and keeps the buffer', async () => {
    await write(ctx, 'ab cde');
    await pollFor(ctx.page, () => getRow(ctx), 'ab cde');
    await register(ctx);
    await pollFor(ctx.page, () => getRow(ctx), 'ab edc');
    expect(await ctx.page.evaluate(() => window.term.buffer.active.getLine(0)!.translateToString(true))).toBe('ab cde');
    await ctx.page.evaluate(() => (window as unknown as ITestWindow).provider.dispose());
    await pollFor(ctx.page, () => getRow(ctx), 'ab cde');
  });

  test('shows the cursor at its visual column', async () => {
    await register(ctx);
    await ctx.page.evaluate(() => window.term.focus());
    await write(ctx, 'ab cde\x1b[1;4H');
    await pollFor(ctx.page, () => ctx.page.evaluate(() => (window as unknown as ITestWindow).addon._renderer!._model.cursor?.x), 5);
  });

  test('replaces the character of a single cell', async () => {
    await register(ctx, [{ start: 3, end: 4, text: ')' }]);
    await write(ctx, 'ab cd(');
    await pollFor(ctx.page, () => getRow(ctx), 'ab )dc');
  });

  test('selects by dragging over visual columns', async () => {
    await register(ctx);
    await write(ctx, 'ab cde');
    const drag = async (from: number, to: number): Promise<string> => {
      const { left, top, width, height } = await ctx.page.evaluate(() => {
        const cell = (window as unknown as ITestWindow).addon._renderer!.dimensions.css.cell;
        const box = document.querySelector('.xterm-screen')!.getBoundingClientRect();
        return { left: box.left, top: box.top, width: cell.width, height: cell.height };
      });
      await ctx.page.mouse.move(left + from * width, top + height / 2);
      await ctx.page.mouse.down();
      await ctx.page.mouse.move(left + to * width, top + height / 2, { steps: 4 });
      await ctx.page.mouse.up();
      return ctx.page.evaluate(() => window.term.getSelection());
    };
    // Drag over e and d, which are the leftmost of the reversed cells
    expect(await drag(3.3, 4.8)).toBe('de');
  });

  test('does not stop rendering when a provider is broken', async () => {
    await ctx.page.evaluate(() => {
      console.error = () => {};
      window.term.registerRowLayoutProvider(() => { throw new Error('test'); });
    });
    await write(ctx, 'ok');
    await pollFor(ctx.page, () => getRow(ctx), 'ok');
  });
});

/** Registers a provider that reverses columns 3 to 5 of the first row. */
async function register(ctx: ITestContext, joins?: IRowLayout['joins']): Promise<void> {
  await ctx.page.evaluate(joins => {
    (window as unknown as ITestWindow).provider = window.term.registerRowLayoutProvider(row => row === 0
      ? { visualToLogical: [0, 1, 2, 5, 4, 3, 6, 7, 8, 9], joins }
      : undefined
    );
  }, joins);
}

async function write(ctx: ITestContext, data: string): Promise<void> {
  await ctx.page.evaluate(data => new Promise<void>(r => window.term.write(data, r)), data);
}

/** Gets the characters of the first row as they're drawn. */
async function getRow(ctx: ITestContext): Promise<string> {
  return ctx.page.evaluate(() => {
    const w = window as unknown as ITestWindow;
    const cells = w.addon._renderer!._model.cells;
    return Array.from({ length: w.term.cols }, (_, x) => String.fromCodePoint(cells[x * 4] || 32)).join('').trimEnd();
  });
}
