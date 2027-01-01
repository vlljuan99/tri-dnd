import { test, expect } from '@playwright/test';
import path from 'node:path';
import { createRequire } from 'node:module';
import { E2E_DATA_DIR, joinCampaign, openDmSocket, registerInContext, sessionCookie, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

// Mesa del Primordial con DM y una jugadora, y lectura de la cámara real.
async function withBoard(browser, run) {
  const dmContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const playerContext = await browser.newContext();
  // Three.js anuncia sus escenas a las herramientas de desarrollo: así se lee
  // la cámara de verdad sin exponer nada en la aplicación.
  await dmContext.addInitScript(() => {
    const scenes = [];
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail }) => detail.isScene && scenes.push(detail));
    window.readCamera = () => {
      let camera = null;
      for (const scene of scenes) scene.traverse((node) => { if (node.isOrthographicCamera && node.parent === scene) camera = node; });
      return camera && { zoom: camera.zoom, x: camera.position.x, z: camera.position.z };
    };
  });
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  let socket;
  try {
    const username = uniqueUser('camara');
    await registerInContext(dmContext, { username: uniqueUser('dm') });
    await registerInContext(playerContext, { username });
    const created = await dmContext.request.post('/api/campaigns', {
      data: { campaignType: 'escaramuza', presetId: 'primordial', withDm: true },
    });
    expect(created.status()).toBe(201);
    const { id: campaignId, inviteCode } = (await created.json()).campaign;
    await joinCampaign(playerContext, inviteCode);
    const heroId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,hp_max,hp_current,ac,status,kind,abilities)
      SELECT id,?,'Bruna',9,72,72,16,'complete','pj','{}' FROM users WHERE username=?`).run(campaignId, username).lastInsertRowid);
    await playerContext.request.get(`/api/campaigns/${campaignId}/mapa-activo`);
    db.prepare('UPDATE map_character_tokens SET x=24,y=29 WHERE character_id=?').run(heroId);
    const turn = (where, id) => db.prepare(`UPDATE game_tables SET combat_active=1,
      combat_turn_id=(SELECT id FROM combatants WHERE campaign_id=? AND ${where}=?) WHERE campaign_id=?`).run(campaignId, id, campaignId);
    socket = await openDmSocket(await sessionCookie(dmContext), campaignId);

    const page = await dmContext.newPage();
    const camera = () => page.evaluate(() => window.readCamera());
    const settled = async () => {
      let last = null;
      await expect.poll(async () => {
        const now = await camera();
        const still = Boolean(last && now) && ['zoom', 'x', 'z'].every((key) => Math.abs(now[key] - last[key]) < 1e-3);
        last = now;
        return still;
      }, { timeout: 45000, intervals: [400] }).toBe(true);
      return last;
    };

    await run({ campaignId, heroId, page, settled, socket, turn });
  } finally {
    socket?.disconnect();
    db.close();
    await dmContext.close();
    await playerContext.close();
  }
}

test('el cambio de turno manda sobre un «centrar» en marcha', async ({ browser }) => {
  test.setTimeout(240000);
  await withBoard(browser, async ({ campaignId, heroId, page, settled, socket, turn }) => {
    // Referencia: el encuadre del turno de Bruna sin tocar nada.
    turn('character_id', heroId);
    await page.goto(`/campanas/${campaignId}`);
    await expect(page.locator('.hud-order')).toContainText('Bruna');
    const reference = await settled();

    // «Centrar» sigue en marcha cuando le llega el turno.
    turn('kind', 'enemigo');
    await page.reload();
    await expect(page.locator('.hud-order')).toContainText('Bruna');
    await settled();
    await page.getByRole('button', { name: 'Centrar mapa' }).click();
    const next = await socket.timeout(5000).emitWithAck('combat:next', { campaignId });
    expect(next.error).toBeUndefined();
    await expect.poll(async () => (await settled()).zoom, { timeout: 45000 }).toBeCloseTo(reference.zoom, 1);
  });
});

test('las flechas desplazan el registro en uso y WASD sigue moviendo la cámara', async ({ browser }) => {
  test.setTimeout(240000);
  await withBoard(browser, async ({ campaignId, page, settled, socket }) => {
    await page.goto(`/campanas/${campaignId}`);
    // Con el registro en uso, las flechas lo desplazan a él.
    for (let i = 0; i < 25; i += 1) {
      const sent = await socket.timeout(5000).emitWithAck('chat:send', { campaignId, text: `Prueba ${i}` });
      expect(sent.error).toBeUndefined();
    }
    await page.getByRole('button', { name: 'Abrir mesa, registro e iniciativa' }).click();
    const log = page.getByLabel('Registro de la partida');
    await expect(log).toContainText('Prueba 24');
    await log.getByText('Prueba 24').click();
    const before = await settled();
    const top = await log.evaluate((node) => node.scrollTop);
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowUp');
    await expect.poll(() => log.evaluate((node) => node.scrollTop)).toBeLessThan(top);
    expect(await settled()).toEqual(before);

    // WASD sigue siendo de la cámara aunque el registro esté en uso.
    await page.keyboard.press('w', { delay: 300 });
    expect((await settled()).z).toBeLessThan(before.z);
  });
});
