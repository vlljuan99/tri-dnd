import { test, expect } from '@playwright/test';
import { createSkirmish, openDmSocket, registerInContext, sessionCookie, uniqueUser } from './helpers.js';

test('el Primordial se puede examinar y cerrar en móvil con movimiento reducido', async ({ context, page }) => {
  await registerInContext(context, { username: uniqueUser('draco') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/personajes');
  await page.getByRole('button', { name: 'PNJ y enemigos' }).click();
  await page.getByRole('button', { name: 'Ver dragón primordial' }).click();
  const dialog = page.getByRole('dialog', { name: 'Dragón primordial' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Animar')).toHaveCount(0);
  await dialog.getByText('Cabeza', { exact: true }).click();
  await expect(dialog.getByText('Cabeza', { exact: true })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByLabel('Acercar').click();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

// Medición voluntaria con GPU local. No imponer un umbral de FPS en CI virtualizada.
if (process.env.TRIDND_BENCH) {
  test.use({ launchOptions: { args: ['--enable-gpu'] } });
  test('comparar el tablero con cuatro PJ y diez enemigos', async ({ context, page }) => {
    test.setTimeout(90000);
    await registerInContext(context, { username: uniqueUser('rend') });
    const { id } = await createSkirmish(context);
    const socket = await openDmSocket(await sessionCookie(context), id);
    try {
      await socket.timeout(5000).emitWithAck('combat:add', {
        campaignId: id,
        kind: 'enemigo',
        name: 'Centinela',
        initiative: 19,
        hpCurrent: 12,
        hpMax: 12,
        ac: 13,
      });
      await socket.timeout(5000).emitWithAck('combat:start', { campaignId: id, rerollAll: false });
    } finally {
      socket.disconnect();
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const room = {
      id: 1,
      name: 'Caldera',
      width: 15,
      height: 12,
      x: 0,
      y: 0,
      disabledCells: [],
      lightCells: [
        [2, 4],
        [12, 4],
      ],
    };
    const map = {
      id: 1,
      name: 'Prueba',
      gridSize: 1,
      floors: [{ id: 1, name: 'Volcán', rooms: [room] }],
      characterTokens: ['fighter', 'wizard', 'rogue', 'cleric'].map((style, i) => ({
        characterId: i + 1,
        name: style,
        roomId: 1,
        x: 4 + 2 * i,
        y: 8,
        miniature: { style, race: 'human', primary: 'sword' },
      })),
      tokens: [
        'Dragón',
        'Goblin',
        'Orco',
        'Araña',
        'Esqueleto',
        'Bandido',
        'Lobo',
        'Mefito',
        'Azer',
        'Cultista',
      ].map((name, i) => ({
        id: i + 1,
        kind: 'enemigo',
        name,
        roomId: 1,
        x: i === 0 ? 7 : 2 + ((i - 1) % 5) * 2,
        y: i === 0 ? 5 : i <= 5 ? 2 : 6,
      })),
    };
    await page.route('**/mapa-activo*', (route) => route.fulfill({ json: { map } }));
    await page.addInitScript(() => {
      const draw = WebGL2RenderingContext.prototype.drawElements;
      window.counts = {};
      WebGL2RenderingContext.prototype.drawElements = function (...args) {
        window.counts[args[1]] = (window.counts[args[1]] || 0) + 1;
        return draw.apply(this, args);
      };
    });
    for (const name of ['Dragón', 'Dragón primordial']) {
      map.tokens[0].name = name;
      await page.goto('/campanas/' + id);
      await expect(page.locator('.tactical-hud')).toBeVisible();
      if (name === 'Dragón primordial') {
        await page.getByRole('button', { name: /Escala visual del dragón · 5/ }).click();
        await expect(page.getByRole('button', { name: /Escala visual del dragón · 9/ })).toBeVisible();
      }
      await page.waitForFunction(() => Object.keys(window.counts).length > 10);
      await page.waitForTimeout(2000);
      const stats = await page.evaluate(async () => {
        const gl = [...document.querySelectorAll('canvas')].map((c) => c.getContext('webgl2')).find(Boolean);
        const gpu = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
        window.counts = {};
        const tick = () => new Promise((resolve) => requestAnimationFrame(resolve));
        const start = await tick(),
          frames = [];
        let last = start;
        while (last - start < 5000) {
          const now = await tick();
          frames.push(now - last);
          last = now;
        }
        frames.sort((a, b) => a - b);
        const counts = Object.entries(window.counts);
        return {
          gpu,
          fps: (1000 * frames.length) / (last - start),
          p95: frames[Math.floor(0.95 * frames.length)],
          triangles: Math.round(counts.reduce((sum, [size, n]) => sum + (size * n) / 3, 0) / frames.length),
          calls: Math.round(counts.reduce((sum, [, n]) => sum + n, 0) / frames.length),
        };
      });
      console.log(name, stats);
      await page.screenshot({ path: test.info().outputPath(name + '.png') });
    }
  });
}
