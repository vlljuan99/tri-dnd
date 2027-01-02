import { test, expect } from '@playwright/test';
import { createSkirmish, registerInContext, uniqueUser } from './helpers.js';
import { getSkirmishPreset } from '../server/src/services/skirmishPresets.js';

// Comparativa voluntaria. Usa el escenario de fábrica sin necesitar el SRD.
if (process.env.TRIDND_BENCH) {
  const software = process.env.TRIDND_SOFTWARE === '1';
  test.use({ launchOptions: { args: software
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    : ['--enable-gpu'] } });
  test('Paso del Cuervo con ilustración y sin ella', async ({ context, page }) => {
    test.setTimeout(software ? 240000 : 150000);
    await registerInContext(context, { username: uniqueUser('paso'), displayName: 'Nara' });
    const { id } = await createSkirmish(context);
    const map = structuredClone(getSkirmishPreset('paso-del-cuervo').map);
    const room = map.floors[0].rooms[0];
    map.id = map.floors[0].id = room.id = 1;
    const baseline = process.env.TRIDND_BENCH === 'base';
    if (!baseline) map.landscape = 'desfiladero';
    map.tokens = room.tokens.filter(t => !t.hidden).map((t, i) => ({ ...t, hasLoot: Boolean(t.loot?.length), roomId: 1, id: i + 1 }));
    map.characterTokens = [{ characterId: 1, name: 'Lía', roomId: 1, x: 2, y: 10, miniature: { style: 'ranger', race: 'elf' } }];
    await page.route('**/mapa-activo*', route => route.fulfill({ json: { map } }));
    const errors = [];
    page.on('console', m => { if (m.type() === 'error' && m.text().includes('Shader Error')) errors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const scenes = [];
      window.__THREE_DEVTOOLS__ = new EventTarget();
      window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail }) => {
        if (detail.isScene) scenes.push(detail);
      });
      window.gridOpacity = () => scenes.find(s => s.getObjectByName('rejilla'))?.getObjectByName('rejilla').material.opacity;
      window.hasWeather = () => scenes.some(s => s.getObjectByName('particulas-clima'));
      window.disposed = 0;
      window.observeBanks = () => {
        const banks = new Set();
        for (const scene of scenes) scene.traverse(node => {
          if (node.geometry?.attributes.outward) banks.add(node.geometry);
        });
        for (const geometry of banks) {
          geometry.addEventListener('dispose', () => window.disposed++);
        }
        return banks.size;
      };
      const draw = WebGL2RenderingContext.prototype.drawElements;
      window.calls = 0;
      window.mist = () => {
        for (const scene of scenes) {
          const sky = scene.children.find(child => child.material?.uniforms?.mistView);
          if (sky) return sky.material.uniforms.mistView.value.z;
        }
      };
      WebGL2RenderingContext.prototype.drawElements = function (...args) {
        window.firstDraw ??= performance.now();
        window.calls++;
        return draw.apply(this, args);
      };
    });
    for (const mode of ['ilustrado', 'tierra']) {
      if (mode === 'tierra') {
        room.backgroundUrl = null;
        await page.addInitScript(() => localStorage.setItem('tridnd.figuras', 'off'));
      }
      await page.goto('/campanas/' + id);
      await page.waitForFunction(() => window.calls > 100);
      console.log(mode, 'primer dibujo en ms', Math.round(await page.evaluate(() => window.firstDraw)));
      await page.waitForTimeout(software ? 4800 : 2400);
      const stats = await page.evaluate(async () => {
        const gl = [...document.querySelectorAll('canvas')].map(c => c.getContext('webgl2')).find(Boolean);
        const gpu = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
        const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
        const start = await tick();
        let now = start, frames = 0;
        window.calls = 0;
        while (now - start < 5000) { now = await tick(); frames++; }
        return { gpu, fps: frames * 1000 / (now - start), calls: Math.round(window.calls / frames) };
      });
      if (software) expect(stats.gpu).toContain('SwiftShader');
      console.log(mode, stats);
      await page.screenshot({ quality: 90, path: test.info().outputPath(mode + '.jpg') });
      if (!baseline && mode === 'ilustrado') {
        const measure = page.getByRole('button', { name: 'Medir distancia' });
        const idle = await page.evaluate(() => window.gridOpacity());
        expect(idle).toBeLessThan(.16);
        await measure.click();
        await expect.poll(() => page.evaluate(() => window.gridOpacity())).toBeGreaterThan(idle);
        await measure.click();
        await expect.poll(() => page.evaluate(() => window.gridOpacity())).toBe(idle);
      }
      if (software) continue;
      await page.mouse.move(808, 405);
      for (let i = 0; i < 7; i++) await page.mouse.wheel(0, -120);
      await page.waitForTimeout(750);
      await page.screenshot({ quality: 90, path: test.info().outputPath(mode + '-detalle.jpg') });
      for (const [label, target, steps] of [['Más inclinación', '52°', 2], ['Menos inclinación, hacia cenital', 'Cenital', 4]]) {
        for (let n = 0; n < steps; n++) await page.getByLabel(label, { exact: true }).click();
        await expect(page.locator('.tactical-camera-angle')).toHaveText(target);
        await page.waitForTimeout(500);
        await page.screenshot({ quality: 90, path: test.info().outputPath(mode + '-' + target + '.jpg') });
      }
      expect(await page.evaluate(() => window.observeBanks())).toBe(baseline ? 0 : 2);
      // Arquero de la repisa de cota 2, con cámara cenital y zoom fijo.
      await page.mouse.click(713, 403);
      await expect(page.getByText(/Bandido arquero · casilla 14,/)).toBeVisible();
      if (!baseline && mode === 'ilustrado') {
        await expect.poll(() => page.evaluate(() => window.mist())).toBe(0);
        expect(await page.evaluate(() => window.hasWeather())).toBe(false);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await expect.poll(() => page.evaluate(() => window.hasWeather())).toBe(true);
        await expect.poll(() => page.evaluate(() => window.mist())).toBeGreaterThan(0);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect.poll(() => page.evaluate(() => window.mist())).toBe(0);
      }
      await page.getByRole('link', { name: 'Hub', exact: true }).click();
      if (!baseline) await expect.poll(() => page.evaluate(() => window.disposed)).toBeGreaterThanOrEqual(2);
    }
    expect(errors).toEqual([]);
  });
}
