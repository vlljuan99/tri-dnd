import { test, expect } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createSkirmish, joinCampaign, registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

// Verificación de navegador de la issue #88 ([MESA5]):
// - Escritorio (1280×720) y móvil (390×844), teclado (Escape) y movimiento reducido.
// - Un jugador con visión recibe criatura (respetando nombre oculto) y botín autorizado;
//   al recargar (cerrar y volver) no se duplica.
// - Un jugador sin visión no recibe aviso, nombre, imagen ni botín en su navegador.
test('descubrimiento de criatura, botín autorizado, 390px, teclado, movimiento reducido y privacidad', async ({ browser }) => {
  test.setTimeout(60000);
  const dmContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const viewerContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const blindContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  const db = new Database(path.join(os.tmpdir(), 'tridnd-e2e-data', 'tri-dnd.db'), { fileMustExist: true });

  try {
    const dmUser = uniqueUser('dm');
    const viewerUser = uniqueUser('ver');
    const blindUser = uniqueUser('sin');
    await registerInContext(dmContext, { username: dmUser, displayName: 'DM' });
    await registerInContext(viewerContext, { username: viewerUser, displayName: 'Veedor' });
    await registerInContext(blindContext, { username: blindUser, displayName: 'Ciego' });

    const { id: campaignId, inviteCode } = await createSkirmish(dmContext);
    await joinCampaign(viewerContext, inviteCode);
    await joinCampaign(blindContext, inviteCode);

    const mapId = db.prepare('SELECT active_map_id FROM game_tables WHERE campaign_id = ?').get(campaignId).active_map_id;
    const floorId = db.prepare('SELECT id FROM map_floors WHERE map_id = ? ORDER BY position, id LIMIT 1').get(mapId).id;
    db.prepare("UPDATE maps SET vision_mode = 'individual', vision_radius = 4 WHERE id = ?").run(mapId);

    const roomA = Number(
      db
        .prepare('INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed) VALUES (?, ?, 50, 50, 6, 6, 1)')
        .run(floorId, 'Cámara del cofre').lastInsertRowid
    );
    const roomB = Number(
      db
        .prepare('INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed) VALUES (?, ?, 80, 50, 6, 6, 1)')
        .run(floorId, 'Sala apartada').lastInsertRowid
    );

    const viewerCharId = Number(
      db
        .prepare(
          `INSERT INTO characters (user_id, campaign_id, name, level, hp_max, hp_current, ac, status, kind, abilities)
           SELECT id, ?, 'Aria', 2, 16, 16, 14, 'complete', 'pj', '{}' FROM users WHERE username = ?`
        )
        .run(campaignId, viewerUser).lastInsertRowid
    );
    const blindCharId = Number(
      db
        .prepare(
          `INSERT INTO characters (user_id, campaign_id, name, level, hp_max, hp_current, ac, status, kind, abilities)
           SELECT id, ?, 'Bram', 2, 16, 16, 14, 'complete', 'pj', '{}' FROM users WHERE username = ?`
        )
        .run(campaignId, blindUser).lastInsertRowid
    );
    db.prepare('INSERT INTO map_character_tokens (map_id, character_id, room_id, x, y) VALUES (?, ?, ?, 51, 51)').run(
      mapId,
      viewerCharId,
      roomA
    );
    db.prepare('INSERT INTO map_character_tokens (map_id, character_id, room_id, x, y) VALUES (?, ?, ?, 81, 51)').run(
      mapId,
      blindCharId,
      roomB
    );

    const creatureId = Number(
      db
        .prepare(
          `INSERT INTO map_tokens (room_id, kind, name, true_name, x, y, hidden, loot)
           VALUES (?, 'enemigo', 'Sombra escamosa', 'Dragón rojo joven', 53, 51, 1, '[]')`
        )
        .run(roomA).lastInsertRowid
    );
    const chestId = Number(
      db
        .prepare(
          `INSERT INTO map_tokens (room_id, kind, name, x, y, hidden, loot)
           VALUES (?, 'objeto', 'Cofre antiguo', 52, 51, 0, ?)`
        )
        .run(roomA, JSON.stringify([{ name: 'Llave de bronce', source: 'text', qty: 2, chance: 100 }]))
        .lastInsertRowid
    );

    const viewerPage = await viewerContext.newPage();
    const blindPage = await blindContext.newPage();
    await Promise.all([
      viewerPage.goto(`/campanas/${campaignId}`),
      blindPage.goto(`/campanas/${campaignId}`),
    ]);
    await expect(viewerPage.locator('.tactical-hud')).toBeVisible({ timeout: 15000 });
    await expect(blindPage.locator('.tactical-hud')).toBeVisible({ timeout: 15000 });

    // 1. El DM destapa una criatura con nombre oculto: aparece a 390px en movimiento reducido sin filtrar el real.
    const unhide = await dmContext.request.patch(`/api/campaigns/${campaignId}/mapas/${mapId}/fichas/${creatureId}`, {
      data: { hidden: false },
    });
    expect(unhide.ok()).toBe(true);

    const creatureCard = viewerPage.locator('.discovery-notice[data-kind="criatura"]');
    await expect(creatureCard).toBeVisible();
    await expect(creatureCard).toContainText('Sombra escamosa');
    await expect(creatureCard).not.toContainText('Dragón rojo joven');
    const boxMobile = await creatureCard.boundingBox();
    expect(boxMobile.x).toBeGreaterThanOrEqual(0);
    expect(boxMobile.x + boxMobile.width).toBeLessThanOrEqual(390);

    // Teclado: Escape cierra el aviso sin bloquear el resto de la mesa.
    await viewerPage.keyboard.press('Escape');
    await expect(creatureCard).toBeHidden();

    // El jugador sin visión (escritorio 1280px) no recibe ningún aviso ni el nombre.
    await expect(blindPage.locator('.discovery-notice')).toHaveCount(0);
    await expect(blindPage.locator('body')).not.toContainText('Sombra escamosa');
    await expect(blindPage.locator('body')).not.toContainText('Dragón rojo joven');

    // 2. Botín autorizado en escritorio: cambiar vista del veedor a escritorio y saquear el cofre.
    await viewerPage.setViewportSize({ width: 1280, height: 720 });
    const lootResp = await viewerContext.request.post(`/api/campaigns/${campaignId}/marcadores/${chestId}/saquear`, {
      data: { characterId: viewerCharId },
    });
    expect(lootResp.ok()).toBe(true);

    const lootCard = viewerPage.locator('.discovery-notice[data-kind="botin"]');
    await expect(lootCard).toBeVisible();
    await expect(lootCard).toContainText('Cofre antiguo');
    await expect(lootCard).toContainText('Llave de bronce ×2');
    const boxDesktop = await lootCard.boundingBox();
    expect(boxDesktop.x).toBeGreaterThanOrEqual(0);
    expect(boxDesktop.x + boxDesktop.width).toBeLessThanOrEqual(1280);
    await viewerPage.keyboard.press('Escape');
    await expect(lootCard).toBeHidden();

    // El jugador sin visión tampoco recibe el botín.
    await expect(blindPage.locator('.discovery-notice')).toHaveCount(0);
    await expect(blindPage.locator('body')).not.toContainText('Llave de bronce');

    // 3. Cerrar y volver (recarga): no se duplica ningún descubrimiento.
    await viewerPage.reload();
    await expect(viewerPage.locator('.tactical-hud')).toBeVisible({ timeout: 15000 });
    await viewerPage.waitForTimeout(400);
    await expect(viewerPage.locator('.discovery-notice')).toHaveCount(0);
  } finally {
    db.close();
    await dmContext.close();
    await viewerContext.close();
    await blindContext.close();
  }
});
