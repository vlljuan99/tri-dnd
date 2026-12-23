import { test, expect } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { joinCampaign, openDmSocket, registerInContext, sessionCookie, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

test('el DM ajusta al Primordial, lo hace volar y el jugador pasa por debajo', async ({ browser }) => {
  test.setTimeout(180000);
  const dmContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  const playerContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const db = new Database(path.join(os.tmpdir(), 'tridnd-e2e-data', 'tri-dnd.db'), { fileMustExist: true });
  try {
    const username = uniqueUser('vuelo');
    await registerInContext(dmContext, { username: uniqueUser('dm') });
    await registerInContext(playerContext, { username });
    const page = await dmContext.newPage();
    await page.goto('/campanas/escenarios');
    await page.getByRole('button', { name: /Dirigir como DM/ }).click();
    await page.waitForURL(/\/campanas\/\d+$/);
    const campaignId = Number(page.url().split('/').at(-1));
    const { invite_code: code } = db.prepare('SELECT invite_code FROM campaigns WHERE id=?').get(campaignId);
    await joinCampaign(playerContext, code);
    const heroId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,hp_max,hp_current,ac,speed,status,kind,abilities)
      SELECT id,?,'Bruna',9,72,72,16,30,'complete','pj','{}' FROM users WHERE username=?`).run(campaignId, username).lastInsertRowid);
    await playerContext.request.get(`/api/campaigns/${campaignId}/mapa-activo`);
    const dragon = () => db.prepare("SELECT * FROM combatants WHERE campaign_id=? AND kind='enemigo'").get(campaignId);
    const hero = () => db.prepare('SELECT * FROM combatants WHERE campaign_id=? AND character_id=?').get(campaignId, heroId);
    const state = () => JSON.parse(dragon().primordial_parts);
    const altitude = () => db.prepare('SELECT altitude FROM map_tokens WHERE id=?').get(dragon().map_token_id).altitude;
    const turn = (id) => db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(id, campaignId);
    db.prepare('UPDATE map_character_tokens SET x=24,y=29 WHERE character_id=?').run(heroId);
    turn(dragon().id);
    await page.reload();
    const strip = page.locator('.hud-order');
    await strip.getByRole('button', { name: /Dragón primordial/ }).first().click();
    const controls = page.getByRole('group', { name: 'Girar al dragón' });
    await expect(controls).toContainText('Fase 1 · Despertar');

    // Probar un tamaño no cambia nada hasta aplicarlo.
    await controls.getByRole('button', { name: 'Ajustes' }).click();
    await controls.getByLabel('Tamaño').selectOption('joven');
    await expect(controls).toContainText('Cabe donde está');
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'artifacts/titan-size-preview.png' });
    await controls.getByRole('button', { name: 'Cancelar' }).click();
    expect(state().size ?? 'titanico').toBe('titanico');
    await controls.getByLabel('Tamaño').selectOption('adulto');
    await controls.getByRole('button', { name: 'Aplicar' }).click();
    await expect.poll(() => state().size).toBe('adulto');
    await controls.getByLabel('Personalidad de la IA').selectOption('territorial');
    await expect.poll(() => state().personality).toBe('territorial');
    await controls.getByLabel('Vida para').selectOption('3');
    await expect.poll(() => dragon().hp_max).toBe(238);
    await page.reload();
    await strip.getByRole('button', { name: /Dragón primordial/ }).first().click();
    await controls.getByRole('button', { name: 'Ajustes' }).click();
    await expect(controls.getByLabel('Tamaño')).toHaveValue('adulto');
    await controls.getByLabel('Tamaño').selectOption('titanico');
    await controls.getByRole('button', { name: 'Aplicar' }).click();
    await expect.poll(() => state().size).toBe('titanico');
    await controls.getByRole('button', { name: 'Ajustes' }).click();

    // Una maniobra explícita gasta la acción.
    await controls.getByRole('button', { name: 'Empellón' }).click();
    await expect.poll(() => dragon().action_used, { timeout: 10000 }).toBe(1);
    db.prepare('UPDATE map_character_tokens SET x=24,y=29 WHERE character_id=?').run(heroId);

    // Subir enseña el coste antes de gastarlo.
    const flight = page.getByRole('group', { name: 'Altura de vuelo' });
    for (let i = 0; i < 4; i++) await flight.getByRole('button', { name: 'Subir 5 pies' }).click();
    await expect(flight).toContainText('20 pies de altura');
    expect(altitude()).toBe(0);
    await flight.getByRole('button', { name: 'Subir · 20 pies' }).click();
    await expect.poll(altitude).toBe(4);
    expect(dragon().moved_squares).toBe(4);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'artifacts/titan-flight-dm.png' });

    // El jugador, en el móvil, ve la altura y no los mandos del dragón.
    turn(hero().id);
    const phone = await playerContext.newPage();
    await phone.goto(`/campanas/${campaignId}`);
    await expect(phone.getByRole('button', { name: /Apuntar al Primordial/ })).toBeVisible();
    await expect(phone.getByRole('button', { name: 'Ajustes' })).toHaveCount(0);
    await expect(phone.getByRole('group', { name: 'Altura de vuelo' })).toHaveCount(0);
    await phone.waitForTimeout(1500);
    await phone.screenshot({ path: 'artifacts/titan-flight-390.png' });
    // Al elevarse sale de su alcance y le concede un ataque de oportunidad.
    await phone.getByRole('button', { name: 'Dejar pasar' }).click();
    db.prepare('UPDATE map_character_tokens SET x=24,y=24 WHERE character_id=?').run(heroId);
    await phone.reload();
    await phone.locator('.hud-order').getByRole('button', { name: /Bruna/ }).first().click();
    const stack = phone.getByRole('group', { name: 'Criaturas en esta vertical' });
    await expect(stack.getByRole('button', { name: /Dragón primordial · 20 pies/ })).toBeVisible();
    await expect(stack.getByRole('button', { name: /Bruna · suelo/ })).toHaveAttribute('aria-pressed', 'true');
    await phone.waitForTimeout(1200);
    await phone.screenshot({ path: 'artifacts/titan-stack-390.png' });
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    // El DM concede vuelo al PJ y quien lo juega sube con sus propios mandos.
    await strip.getByRole('button', { name: /Bruna/ }).first().click();
    await page.getByLabel('Vuelo concedido').selectOption('60');
    const own = phone.getByRole('group', { name: 'Altura de vuelo' });
    await own.getByRole('button', { name: 'Subir 5 pies' }).click();
    await phone.waitForTimeout(400);
    await phone.screenshot({ path: 'artifacts/hero-flight-390.png' });
    await own.getByRole('button', { name: 'Subir · 5 pies' }).click();
    await expect.poll(() => db.prepare('SELECT altitude FROM map_character_tokens WHERE character_id=?').get(heroId).altitude).toBe(1);
    expect(hero().moved_squares).toBe(1);
    // La altura también se lee en la vista de retratos.
    await page.getByRole('button', { name: 'Miniaturas 3D' }).click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'artifacts/titan-flight-portraits.png' });
  } finally {
    db.close();
    await dmContext.close();
    await playerContext.close();
  }
});

test('la mesa lee por qué se interrumpe un ataque y qué ha perdido el dragón', async ({ browser }) => {
  test.setTimeout(180000);
  const dmContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  const playerContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const db = new Database(path.join(os.tmpdir(), 'tridnd-e2e-data', 'tri-dnd.db'), { fileMustExist: true });
  let socket;
  try {
    const username = uniqueUser('corta');
    await registerInContext(dmContext, { username: uniqueUser('dm') });
    await registerInContext(playerContext, { username });
    const page = await dmContext.newPage();
    await page.goto('/campanas/escenarios');
    await page.getByRole('button', { name: /Dirigir como DM/ }).click();
    await page.waitForURL(/\/campanas\/\d+$/);
    const campaignId = Number(page.url().split('/').at(-1));
    await joinCampaign(playerContext, db.prepare('SELECT invite_code FROM campaigns WHERE id=?').get(campaignId).invite_code);
    const heroId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,hp_max,hp_current,ac,speed,status,kind,abilities)
      SELECT id,?,'Bruna',9,72,72,16,30,'complete','pj','{}' FROM users WHERE username=?`).run(campaignId, username).lastInsertRowid);
    await playerContext.request.get(`/api/campaigns/${campaignId}/mapa-activo`);
    const { id, map_token_id: tokenId } = db.prepare("SELECT * FROM combatants WHERE campaign_id=? AND kind='enemigo'").get(campaignId);
    db.prepare('UPDATE map_character_tokens SET x=24,y=29 WHERE character_id=?').run(heroId);
    // En el aire, con el aliento preparado y a falta de perder un ala.
    db.prepare("UPDATE combatants SET primordial_parts='{\"facing\":0,\"breath\":{\"cells\":[[24,29],[24,30],[25,30]]}}' WHERE id=?").run(id);
    db.prepare('UPDATE map_tokens SET altitude=6 WHERE id=?').run(tokenId);
    db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(id, campaignId);
    await page.reload();
    const phone = await playerContext.newPage();
    for (const view of [page, phone]) view.setDefaultTimeout(30000);
    await phone.goto(`/campanas/${campaignId}`);
    // En el teléfono, además, con retratos en vez de miniaturas.
    await phone.evaluate(() => localStorage.setItem('tridnd.figuras', 'off'));
    await phone.reload();
    await expect(phone.getByText('Estás en la zona del gran aliento')).toBeVisible({ timeout: 30000 });
    await page.locator('.hud-order').getByRole('button', { name: /Dragón primordial/ }).first().click();
    const controls = page.getByRole('group', { name: 'Girar al dragón' });
    await expect(controls.getByRole('button', { name: /Pisotón/ })).toContainText('Solo desde el suelo');
    await expect(controls.getByRole('button', { name: /Pisotón/ })).toBeDisabled();

    socket = await openDmSocket(await sessionCookie(dmContext), campaignId);
    // El cartel dura seis segundos: se espera desde antes y se lee de una vez,
    // para no perderlo en un equipo lento.
    const seen = Promise.all([page, phone].map(async (view) => (await view.waitForFunction(() => {
      const notice = [...document.querySelectorAll('[role=status]')].find((node) => node.textContent.includes('Ataque interrumpido'));
      return notice && {
        text: notice.textContent,
        gap: notice.getBoundingClientRect().top - document.querySelector('.hud-order').getBoundingClientRect().bottom,
        warned: /prepara su gran aliento|zona del gran aliento/.test(document.body.innerText),
      };
    }, null, { timeout: 30000 })).jsonValue()));
    db.prepare("UPDATE combatants SET primordial_parts=json_set(primordial_parts,'$.leftWing',0) WHERE id=?").run(id);
    await socket.timeout(5000).emitWithAck('combat:update', { campaignId, combatantId: id, name: 'Dragón primordial' });
    const notices = await seen;
    for (const notice of notices) {
      expect(notice.text).toContain('El dragón se ha estrellado');
      expect(notice.warned).toBe(false);
    }
    expect(notices[1].gap).toBeGreaterThanOrEqual(0);
    await phone.screenshot({ path: 'artifacts/titan-interrupted-390.png' });
    await expect(controls.getByRole('button', { name: /Empellón/ })).toContainText('Caído hasta acabar su próximo turno');
    await page.screenshot({ path: 'artifacts/titan-interrupted.png' });
    await expect(page.getByRole('status').filter({ hasText: 'Ataque interrumpido' })).toHaveCount(0, { timeout: 9000 });
    // Recargar no lo repite.
    await phone.reload();
    await expect(phone.getByRole('button', { name: /Apuntar al Primordial/ })).toBeVisible({ timeout: 30000 });
    await expect(phone.getByText('Ataque interrumpido')).toHaveCount(0);
  } finally {
    socket?.disconnect();
    db.close();
    await dmContext.close();
    await playerContext.close();
  }
});

// Medición voluntaria con GPU local, como la de primordial.spec.js. Compara las
// vistas del encuentro real. No impone un umbral de FPS en CI virtualizada.
if (process.env.TRIDND_BENCH) {
  test('medir el dragón en suelo, vuelo y por cámara', async ({ playwright }) => {
    test.setTimeout(150000);
    const browser = await playwright.chromium.launch({ args: ['--enable-gpu'] });
    const context = await browser.newContext({ baseURL: 'http://localhost:5173', viewport: { width: 1440, height: 900 } });
    const db = new Database(path.join(os.tmpdir(), 'tridnd-e2e-data', 'tri-dnd.db'), { fileMustExist: true });
    try {
      await registerInContext(context, { username: uniqueUser('mide') });
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      await page.addInitScript(() => {
        window.counts = {};
        const draw = WebGL2RenderingContext.prototype.drawElements;
        WebGL2RenderingContext.prototype.drawElements = function (...args) {
          window.counts[args[1]] = (window.counts[args[1]] || 0) + 1;
          return draw.apply(this, args);
        };
      });
      await page.goto('/campanas/escenarios');
      await page.getByRole('button', { name: /Dirigir como DM/ }).click();
      await page.waitForURL(/\/campanas\/\d+$/);
      const campaignId = Number(page.url().split('/').at(-1));
      const { id, map_token_id: tokenId } = db.prepare("SELECT * FROM combatants WHERE campaign_id=? AND kind='enemigo'").get(campaignId);
      db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(id, campaignId);
      const table = {};
      async function measure(label, { altitude = 0, reduced = false, act = async () => {} } = {}) {
        db.prepare('UPDATE map_tokens SET altitude=? WHERE id=?').run(altitude, tokenId);
        await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
        await page.evaluate(() => localStorage.setItem('tridnd.figuras', 'on'));
        await page.reload();
        await page.locator('.hud-order').waitFor();
        await page.waitForFunction(() => Object.keys(window.counts).length > 2);
        await act();
        await page.waitForTimeout(2000);
        table[label] = await page.evaluate(async () => {
          window.counts = {};
          const tick = () => new Promise((resolve) => { requestAnimationFrame(resolve); });
          const start = await tick();
          const frames = [];
          for (let last = start; last - start < 5000;) {
            const now = await tick();
            frames.push(now - last);
            last = now;
          }
          frames.sort((a, b) => a - b);
          const counts = Object.entries(window.counts);
          const perFrame = (add) => Math.round(counts.reduce((sum, [size, n]) => sum + add(Number(size), n), 0) / frames.length);
          return { fps: Math.round(1000 * frames.length / frames.reduce((a, b) => a + b)), p95: Number(frames[Math.floor(frames.length * 0.95)].toFixed(1)),
            llamadas: perFrame((_, n) => n), triangulos: perFrame((size, n) => size * n / 3) };
        });
        await page.screenshot({ path: test.info().outputPath(label + '.png') });
      }
      const press = (name, times) => async () => {
        for (let i = 0; i < times; i++) await page.getByRole('button', { name }).first().click();
      };
      await measure('suelo');
      await measure('vuelo', { altitude: 6 });
      await measure('cenital', { altitude: 6, act: press(/hacia cenital/, 2) });
      await measure('cercana', { altitude: 6, act: press(/^Acercar/, 4) });
      await measure('retratos', { altitude: 6, act: press(/^Miniaturas 3D/, 1) });
      await measure('movimiento-reducido', { altitude: 6, reduced: true });
      console.log(await page.evaluate(() => {
        const gl = [...document.querySelectorAll('canvas')].map((node) => node.getContext('webgl2')).find(Boolean);
        return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
      }));
      console.table(table);
    } finally {
      db.close();
      await browser.close();
    }
  });
}
