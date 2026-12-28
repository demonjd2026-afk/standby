import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const cell = (page: Page, row: number, col: string) => page.locator('.cue').nth(row).locator(`[data-cell$=":${col}"]`);
const titles = (page: Page) => page.locator('.cue .title').allTextContents();

let problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto('/');
  await page.waitForSelector('.cue');
});
test.afterEach(() => expect(problems).toEqual([]));

test('changing one length moves every later start, and undo puts it back', async ({ page }) => {
  await cell(page, 0, 'dur').click();
  await page.keyboard.press('Enter');
  await page.keyboard.type('20');
  await expect(page.locator('.editor-hint')).toHaveText('20m');
  await page.keyboard.press('Enter');
  await expect(cell(page, 0, 'dur')).toHaveText('20:00');
  await expect(cell(page, 1, 'start')).toHaveText('18:50:00');
  await expect(cell(page, 1, 'dur')).toBeFocused();
  await expect(page.locator('.gap-chip').first()).toContainText('05:00 gap');
  await page.keyboard.press('Control+z');
  await expect(cell(page, 1, 'start')).toHaveText('18:55:00');
});

test('looking at a start time does not pin the cue', async ({ page }) => {
  await cell(page, 1, 'start').dblclick();
  await expect(page.getByLabel('Start time of Five-minute call')).toBeVisible();
  await page.locator('.head').click({ position: { x: 5, y: 5 } });
  await expect(cell(page, 1, 'start').locator('[data-pinned]')).toHaveCount(0);
});

test('fixes a gap from the menu', async ({ page }) => {
  await expect(page.locator('.gap-chip')).toHaveCount(2);
  await page.locator('.gap-chip[data-kind=gap]').click();
  await page.getByRole('menuitem', { name: /Insert a filler cue/ }).click();
  await expect(page.locator('.gap-chip')).toHaveCount(1);
  expect(await titles(page)).toContain('Filler');
});

test('blocked fixes explain themselves and do nothing', async ({ page }) => {
  await page.locator('.gap-chip[data-kind=overlap]').click();
  const item = page.getByRole('menuitem', { name: /Insert a filler cue/ });
  await expect(item).toContainText('make the overlap worse');
  await item.click({ force: true });
  await expect(page.locator('.gap-chip')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.locator('.gap-chip[data-kind=overlap]')).toBeFocused();
});

test('drag moves a cue; Escape cancels a drag', async ({ page }) => {
  const before = await titles(page);
  const drag = async () => {
    await page.locator('.cue').nth(1).hover();
    const from = (await page.locator('.cue').nth(1).locator('.handle').boundingBox())!;
    const to = (await page.locator('.cue').nth(3).boundingBox())!;
    await page.mouse.move(from.x + 5, from.y + 8);
    await page.mouse.down();
    await page.mouse.move(from.x + 5, to.y + to.height * 0.8, { steps: 8 });
    await expect(page.locator('.drop-line')).toBeVisible();
  };
  await drag();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await titles(page)).toEqual(before);
  await drag();
  await page.mouse.up();
  await expect.poll(async () => (await titles(page)).slice(0, 4)).toEqual([before[0], before[2], before[3], before[1]]);
});

test('keyboard only: add, name, move, duplicate, delete, undo', async ({ page }) => {
  const count = await page.locator('.cue').count();
  await cell(page, 0, 'title').focus();
  await page.keyboard.press('Control+Enter');
  await page.keyboard.type('Sound check');
  await page.keyboard.press('Enter');
  await expect(cell(page, 1, 'title')).toContainText('Sound check');
  await cell(page, 1, 'num').focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(cell(page, 0, 'title')).toContainText('Sound check');
  await expect(cell(page, 0, 'num')).toBeFocused();
  await page.keyboard.press('Control+d');
  await expect(page.locator('.cue')).toHaveCount(count + 2);
  await page.keyboard.press('Delete');
  await expect(page.locator('.cue')).toHaveCount(count + 1);
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await expect(page.locator('.cue')).toHaveCount(count + 2);
});

test('a fast next key acts on the right row, even when the screen is slow to refresh', async ({ page }) => {
  await page.addInitScript(() => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (run) => window.setTimeout(() => frame(run), 120);
  });
  await page.reload();
  await page.waitForSelector('.cue');
  await cell(page, 0, 'title').focus();
  await page.keyboard.press('Control+Enter');
  await page.keyboard.type('Sound check');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Alt+ArrowUp');
  await expect(cell(page, 0, 'title')).toContainText('Sound check');
  await expect(cell(page, 0, 'title')).toBeFocused();
});

test('runs a show, survives a reload, and will not lose the cue on air', async ({ page }) => {
  await page.keyboard.press('Shift+Space');
  await expect(page.locator('[data-state=live] .title')).toHaveText('House open');
  await page.keyboard.press('Space');
  await expect(page.locator('[data-state=live] .title')).toHaveText('Five-minute call');
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.locator('[data-state=live] .title')).toHaveText('Five-minute call');
  await expect(page.locator('.big')).toHaveText(/^04:5\d$/);
  await cell(page, 1, 'num').focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('.toast')).toContainText('on air');
  await page.locator('.cue').nth(4).locator('.number').click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Next cue' }).click();
  await expect(page.locator('[data-state=live] .title')).toContainText('Tideline');
  await page.getByRole('button', { name: 'Pause' }).click();
  const held = await page.locator('.big').textContent();
  await page.waitForTimeout(1300);
  expect(await page.locator('.big').textContent()).toBe(held);
  await page.getByRole('button', { name: 'End show now' }).click();
  await expect(page.getByText('Show ended', { exact: true })).toBeVisible();
});

test('Space fires the next cue even right after a mouse click on another button', async ({ page }) => {
  await page.getByRole('button', { name: 'Rehearse now' }).or(page.getByRole('button', { name: 'Start show' })).click();
  await page.getByRole('button', { name: '+1m to this cue' }).click();
  await page.keyboard.press('Space');
  await expect(page.locator('[data-state=live] .title')).toHaveText('Five-minute call');
  await expect(page.locator('.big')).toHaveText(/^0[45]:\d\d$/);
});

test('stage screen in a second window follows the operator', async ({ page, context }) => {
  const stage = await context.newPage();
  await stage.goto(`${page.url()}/stage`);
  await expect(stage.getByText('Show starts at 18:30')).toBeVisible();
  await page.keyboard.press('Shift+Space');
  await expect(stage.locator('header b')).toHaveText('House open');
  await page.keyboard.press('Space');
  await expect(stage.locator('header b')).toHaveText('Five-minute call');
});

test('prompter follows the show and keeps its toolbar in view', async ({ page, context }) => {
  const prompter = await context.newPage();
  await prompter.goto(`${page.url()}/prompter`);
  await page.keyboard.press('Shift+Space');
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('Space');
  const line = prompter.locator('[data-live] h2');
  await expect(line).toHaveText('Host welcome');
  await expect(line).toBeInViewport();
  await expect(prompter.getByRole('button', { name: 'Scroll' })).toBeInViewport({ ratio: 1 });
  expect(await prompter.evaluate(() => document.scrollingElement!.scrollTop)).toBe(0);
});

test('typed HTML stays text', async ({ page }) => {
  await cell(page, 0, 'title').click();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('<img src=x onerror=alert(1)>');
  await page.keyboard.press('Enter');
  await expect(cell(page, 0, 'title')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('.cue img')).toHaveCount(0);
});

test('damaged storage is explained, not hidden', async ({ page }) => {
  await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.includes(':doc:'))!; localStorage.setItem(k, '{"doc":'); });
  await page.reload();
  await expect(page.getByRole('heading', { name: /couldn’t be read/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Download the damaged copy/ })).toBeVisible();
});

test('imports a CSV and explains a bad one', async ({ page }) => {
  await page.goto('/#/library');
  const file = (body: string) => ({ name: 'my show.csv', mimeType: 'text/csv', buffer: Buffer.from(body) });
  await page.locator('input[type=file]').setInputFiles(file('a,b\n1,2'));
  await expect(page.locator('.toast')).toContainText('Title');
  await page.locator('input[type=file]').setInputFiles(file('Title,Duration,Start,Camera\nWelcome,0:02:00,10:00,Wide\nTalk,20m,,Close'));
  await expect(page.locator('.cue')).toHaveCount(2);
  await expect(cell(page, 1, 'start')).toHaveText('10:02:00');
  await expect(page.locator('.column-name')).toContainText('Camera');
});

test('palette finds a cue by its script and jumps to it', async ({ page }) => {
  await page.keyboard.press('Control+k');
  await page.keyboard.type('forty-one');
  await page.keyboard.press('Enter');
  await expect(page.locator(':focus')).toContainText('Lifetime Lantern');
});

for (const lights of ['down', 'up']) {
  test(`no accessibility violations, house lights ${lights}`, async ({ page }) => {
    await page.evaluate((l) => localStorage.setItem('standby:v1:lights', l), lights);
    await page.reload();
    await page.waitForSelector('.cue');
    const scan = async () => (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join(' | ')}`);
    expect(await scan()).toEqual([]);
    await page.keyboard.press('Shift+Space');
    await page.keyboard.press('Space');
    await page.waitForTimeout(700);
    expect(await scan()).toEqual([]);
    await page.goto('/#/library');
    await page.waitForSelector('.shelf');
    expect(await scan()).toEqual([]);
  });
}

test('the sample table fits a 1440px window, even with a wide scrollbar', async ({ page }) => {
  await page.setViewportSize({ width: 1440 - 17, height: 900 });
  expect(await page.locator('.scroller').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});

for (const width of [390, 768, 1024]) {
  test(`the page never scrolls sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.keyboard.press('Shift+Space');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width < 768) expect(await page.locator('.scroller').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    await expect(page.getByRole('button', { name: 'Next cue' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Clone Hackathon build')).toBeInViewport();
  });
}
