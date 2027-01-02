// Aviso inicial de combate («¡Combate!») en escaramuza con enemigos ya
// desplegados y en campaña normal (issue #85 / MESA2).
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  E2E_DATA_DIR,
  joinCampaign,
  openDmSocket,
  registerInContext,
  sessionCookie,
  uniqueUser,
  vigilarConexion,
} from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

const bannerDeCombate = (page) => page.getByRole('dialog').filter({ hasText: '¡Combate!' });

async function cerrarBannerSiVisible(page) {
  const boton = bannerDeCombate(page).getByRole('button', { name: 'Cerrar aviso', exact: true });
  if (await boton.isVisible().catch(() => false)) await boton.click({ timeout: 1500 }).catch(() => {});
  await expect(bannerDeCombate(page)).toHaveCount(0);
}

function insertarHeroe(db, { username, campaignId, name }) {
  return Number(
    db
      .prepare(
        `INSERT INTO characters (user_id, campaign_id, name, level, class_index, hp_max, hp_current, ac, status, kind, abilities)
         SELECT id, ?, ?, 3, 'fighter', 24, 24, 16, 'complete', 'pj', '{"str":16,"dex":14,"con":14}'
         FROM users WHERE username = ?`
      )
      .run(campaignId, name, username).lastInsertRowid
  );
}

test('escaramuza con enemigos ya desplegados muestra «¡Combate!» una vez y no lo repite al pasar turno ni reconectar', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const opciones = { viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' };
  const dmContext = await browser.newContext(opciones);
  const playerContext = await browser.newContext(opciones);
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  let dmSocket;
  try {
    const conexion = await vigilarConexion(playerContext);
    const dmUser = uniqueUser('dm-esc');
    const pjUser = uniqueUser('pj-esc');
    await registerInContext(dmContext, { username: dmUser, displayName: 'DM Escaramuza' });
    await registerInContext(playerContext, { username: pjUser, displayName: 'Jugadora Escaramuza' });

    // Preparar una escaramuza con enemigo ya desplegado vía plantilla propia:
    // usa exactamente `seedSkirmishMap(..., { startCombat: false })` sin el peso
    // del escenario del Primordial en Chromium por software.
    const draft = await dmContext.request.post('/api/campaigns', { data: { campaignType: 'escaramuza' } });
    expect(draft.status()).toBe(201);
    const { id: draftId } = (await draft.json()).campaign;
    const draftRoom = db
      .prepare(
        `SELECT r.id AS roomId, f.map_id AS mapId
         FROM map_rooms r JOIN map_floors f ON f.id = r.floor_id JOIN maps m ON m.id = f.map_id
         WHERE m.campaign_id = ? LIMIT 1`
      )
      .get(draftId);
    const placed = await dmContext.request.post(
      `/api/campaigns/${draftId}/mapas/${draftRoom.mapId}/salas/${draftRoom.roomId}/fichas`,
      { data: { kind: 'enemigo', name: 'Vigía', x: 6, y: 4 } }
    );
    expect(placed.status()).toBe(201);
    const savedTemplate = await dmContext.request.post(`/api/campaigns/${draftId}/guardar-plantilla`, {
      data: { name: 'Emboscada ligera' },
    });
    expect(savedTemplate.status()).toBe(201);
    const { template } = await savedTemplate.json();

    const created = await dmContext.request.post('/api/campaigns', {
      data: { campaignType: 'escaramuza', templateId: template.id },
    });
    expect(created.status()).toBe(201);
    const { id: campaignId, inviteCode } = (await created.json()).campaign;

    // El DM entra primero en la escaramuza: los enemigos están ya desplegados,
    // pero todavía no hay PJ ni turno activo, así que el aviso aún no salta.
    const dmPage = await dmContext.newPage();
    await dmPage.goto(`/campanas/${campaignId}`, { waitUntil: 'domcontentloaded' });
    await expect(dmPage.getByRole('button', { name: /^Abrir mesa/ }).filter({ visible: true }).first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(bannerDeCombate(dmPage)).toHaveCount(0);

    dmSocket = await openDmSocket(await sessionCookie(dmContext), campaignId);
    const presentes = [];
    dmSocket.on('room:members', (miembros) => presentes.push(miembros.map((m) => m.name)));

    // Ahora se une la jugadora con su PJ y entra al tablero: la escaramuza pasa
    // a turnos de verdad y ambas pantallas muestran «¡Combate!» una sola vez.
    await joinCampaign(playerContext, inviteCode);
    insertarHeroe(db, { username: pjUser, campaignId, name: 'Lira' });
    const playerPage = await playerContext.newPage();
    await playerPage.goto(`/campanas/${campaignId}`, { waitUntil: 'domcontentloaded' });
    await Promise.all([
      expect(bannerDeCombate(dmPage)).toContainText('Lira', { timeout: 15_000 }),
      expect(bannerDeCombate(playerPage)).toContainText('Lira', { timeout: 15_000 }),
    ]);

    // Cerrar el cartel, pasar de turno y verificar desconexión + reconexión real.
    await cerrarBannerSiVisible(dmPage);
    await cerrarBannerSiVisible(playerPage);

    const next = await dmSocket.timeout(5000).emitWithAck('combat:next', { campaignId });
    expect(next.ok).toBe(true);

    await conexion.cortar();
    await expect.poll(() => presentes.at(-1)).toEqual(['DM Escaramuza']);

    const mapaTrasReconexion = playerPage.waitForResponse(
      (resp) => resp.url().endsWith('/mapa-activo') && resp.ok(),
      { timeout: 15_000 }
    );
    conexion.restablecer();
    await mapaTrasReconexion;
    await expect.poll(() => presentes.at(-1)?.length, { timeout: 15_000 }).toBe(2);

    await expect(bannerDeCombate(dmPage)).toHaveCount(0);
    await expect(bannerDeCombate(playerPage)).toHaveCount(0);
  } finally {
    dmSocket?.close();
    db.close();
    await dmContext.close();
    await playerContext.close();
  }
});

test('modo normal: sala vacía no avisa, revelar en modo libre y combat:start avisan una vez sin repetir', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const opciones = { viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' };
  const dmContext = await browser.newContext(opciones);
  const playerContext = await browser.newContext(opciones);
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  let dmSocket;
  try {
    const conexion = await vigilarConexion(playerContext);
    const dmUser = uniqueUser('dm-norm');
    const pjUser = uniqueUser('pj-norm');
    await registerInContext(dmContext, { username: dmUser, displayName: 'DM Normal' });
    await registerInContext(playerContext, { username: pjUser, displayName: 'Jugador Normal' });

    const created = await dmContext.request.post('/api/campaigns', {
      data: { campaignType: 'campana', hasWorldMap: false, name: 'Campaña aviso inicial' },
    });
    expect(created.status()).toBe(201);
    const { id: campaignId, inviteCode } = (await created.json()).campaign;
    await dmContext.request.patch(`/api/campaigns/${campaignId}`, { data: { status: 'complete' } });
    await joinCampaign(playerContext, inviteCode);
    insertarHeroe(db, { username: pjUser, campaignId, name: 'Orin' });

    const mapId = Number(
      db.prepare("INSERT INTO maps (campaign_id, name) VALUES (?, 'Cripta')").run(campaignId).lastInsertRowid
    );
    const floorId = Number(
      db.prepare("INSERT INTO map_floors (map_id, name, position) VALUES (?, 'Planta 1', 0)").run(mapId).lastInsertRowid
    );
    db.prepare("INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed) VALUES (?, 'Antesala', 0, 0, 6, 6, 1)").run(
      floorId
    );
    const hiddenRoom = Number(
      db.prepare("INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed) VALUES (?, 'Cámara', 6, 0, 6, 6, 0)").run(
        floorId
      ).lastInsertRowid
    );
    db.prepare("INSERT INTO map_tokens (room_id, kind, name, x, y, hidden) VALUES (?, 'enemigo', 'Esqueleto', 2, 2, 0)").run(
      hiddenRoom
    );
    db.prepare('UPDATE game_tables SET active_map_id = ? WHERE campaign_id = ?').run(mapId, campaignId);

    dmSocket = await openDmSocket(await sessionCookie(dmContext), campaignId);
    const presentes = [];
    dmSocket.on('room:members', (miembros) => presentes.push(miembros.map((m) => m.name)));

    const playerPage = await playerContext.newPage();
    await playerPage.goto(`/campanas/${campaignId}`, { waitUntil: 'domcontentloaded' });
    await expect(playerPage.getByRole('button', { name: /^Abrir mesa/ }).filter({ visible: true }).first()).toBeVisible({
      timeout: 30_000,
    });
    await expect.poll(() => presentes.at(-1)?.length, { timeout: 15_000 }).toBe(2);
    await expect(bannerDeCombate(playerPage)).toHaveCount(0);

    // En modo libre, revelar la sala con enemigos dispara el aviso una sola vez.
    const toFree = await dmSocket.timeout(5000).emitWithAck('combat:toggle-mode', { campaignId });
    expect(toFree.active).toBe(false);
    const revealed = await dmContext.request.patch(`/api/campaigns/${campaignId}/mapas/${mapId}/salas/${hiddenRoom}`, {
      data: { revealed: true },
    });
    expect(revealed.ok()).toBe(true);
    await expect(bannerDeCombate(playerPage)).toContainText('Esqueleto', { timeout: 15_000 });
    await cerrarBannerSiVisible(playerPage);

    // Pasar turno y reconectar de verdad no repiten el aviso.
    expect((await dmSocket.timeout(5000).emitWithAck('combat:next', { campaignId })).ok).toBe(true);
    await conexion.cortar();
    await expect.poll(() => presentes.at(-1)).toEqual(['DM Normal']);

    const mapaTrasReconexion = playerPage.waitForResponse(
      (resp) => resp.url().endsWith('/mapa-activo') && resp.ok(),
      { timeout: 15_000 }
    );
    conexion.restablecer();
    await mapaTrasReconexion;
    await expect.poll(() => presentes.at(-1)?.length, { timeout: 15_000 }).toBe(2);
    await expect(bannerDeCombate(playerPage)).toHaveCount(0);

    // Cerrar combate y relanzarlo manualmente con `combat:start`: avisa otra vez.
    expect((await dmSocket.timeout(5000).emitWithAck('combat:end', { campaignId, result: 'neutral' })).ok).toBe(true);
    expect((await dmSocket.timeout(5000).emitWithAck('combat:start', { campaignId, rerollAll: false })).ok).toBe(true);
    await expect(bannerDeCombate(playerPage)).toContainText('Esqueleto', { timeout: 15_000 });
    await cerrarBannerSiVisible(playerPage);
  } finally {
    dmSocket?.close();
    db.close();
    await dmContext.close();
    await playerContext.close();
  }
});
