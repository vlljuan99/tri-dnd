// Ayuda del turno en la barra del jugador: coste, motivo y cómo seguir. Lo que
// tapa la niebla no llega al navegador ni cambia el texto.
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  E2E_DATA_DIR, createSkirmish, joinCampaign, openDmSocket, registerInContext, sessionCookie, uniqueUser, vigilarConexion,
} from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');
const shot = (page, name) => process.env.AYUDA_SHOTS && page.screenshot({ path: `${process.env.AYUDA_SHOTS}/${name}.png` });

for (const view of [
  { name: 'escritorio', width: 1280, height: 720, reducedMotion: 'no-preference' },
  { name: 'móvil', width: 390, height: 844, reducedMotion: 'reduce' },
]) test(`la ayuda explica espera, alcance y recursos sin delatar la niebla · ${view.name}`, async ({ browser }) => {
  test.setTimeout(90_000);
  const { width, height, reducedMotion } = view;
  const dm = await browser.newContext();
  const player = await browser.newContext({ viewport: { width, height }, reducedMotion });
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  let socket;
  try {
    const conexion = await vigilarConexion(player);
    const username = uniqueUser('brisa');
    await registerInContext(dm, { username: uniqueUser('dm') });
    await registerInContext(player, { username });
    const { id: campaignId, inviteCode } = await createSkirmish(dm);
    await joinCampaign(player, inviteCode);
    const mapId = db.prepare('SELECT active_map_id AS id FROM game_tables WHERE campaign_id=?').get(campaignId).id;
    const floorId = db.prepare('SELECT id FROM map_floors WHERE map_id=? ORDER BY position, id LIMIT 1').get(mapId).id;
    const room = (name, x, revealed) => Number(db.prepare('INSERT INTO map_rooms (floor_id,name,x,y,width,height,revealed) VALUES (?,?,?,50,10,6,?)')
      .run(floorId, name, x, revealed).lastInsertRowid);
    const enemy = (roomId, name, x) => Number(db.prepare("INSERT INTO map_tokens (room_id,kind,name,x,y,loot) VALUES (?,'enemigo',?,?,52,'[]')")
      .run(roomId, name, x).lastInsertRowid);
    const hall = room('Vestíbulo', 50, 1);
    const vault = room('Bóveda', 60, 0);
    const heroId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,hp_max,hp_current,ac,speed,status,kind,abilities)
      SELECT id,?,'Brisa',1,12,12,14,30,'complete','pj','{}' FROM users WHERE username=?`).run(campaignId, username).lastInsertRowid);
    db.prepare('INSERT INTO map_character_tokens (map_id,character_id,room_id,x,y) VALUES (?,?,?,51,52)').run(mapId, heroId, hall);
    enemy(hall, 'Bandido', 57);
    const lurker = enemy(vault, 'ACECHADOR-OCULTO', 62);

    socket = await openDmSocket(await sessionCookie(dm), campaignId);
    const send = async (event, data) => {
      const answer = await socket.timeout(5000).emitWithAck(event, { campaignId, ...data });
      expect(answer.error).toBeUndefined();
    };
    await send('combat:start', { rerollAll: false });
    const row = (where, value) => db.prepare(`SELECT id FROM combatants WHERE campaign_id=? AND ${where}=?`).get(campaignId, value)?.id;
    await send('combat:add-party', {});
    // Un rival de la sala tapada ya está en el orden de iniciativa
    db.prepare("INSERT INTO combatants (campaign_id,map_token_id,kind,name,initiative,hp_current,hp_max,ac) VALUES (?,?,'enemigo','ACECHADOR-OCULTO',25,9,9,12)")
      .run(campaignId, lurker);
    const setTurn = (id) => db.prepare('UPDATE game_tables SET combat_turn_id=? WHERE campaign_id=?').run(id, campaignId);

    // Actúa alguien que la jugadora no ve
    setTurn(row('map_token_id', lurker));
    const page = await player.newPage();
    await page.goto(`/campanas/${campaignId}`);
    const hud = page.locator('.tactical-hud');
    const help = page.getByRole('status', { name: 'Ayuda del turno' });
    // La primera carga del tablero puede tardar
    await expect(help).toContainText('Todavía no es tu turno', { timeout: 30_000 });
    await expect(help).toContainText('solo puedes gastar la reacción');
    const waiting = await help.innerText();
    await shot(page, `espera-${width}`);
    // Con el turno de un rival a la vista dice exactamente lo mismo
    setTurn(row('name', 'Bandido'));
    await page.reload();
    await expect(help).toHaveText(/Todavía no es tu turno/);
    expect(await help.innerText()).toBe(waiting);

    // Se oculta con el teclado, se recuerda al recargar y se vuelve a activar
    await page.getByRole('button', { name: 'Ocultar ayuda' }).focus();
    await page.keyboard.press('Enter');
    await expect(help).toBeHidden();
    const show = page.getByRole('button', { name: 'Ver ayuda' });
    await expect(show).toBeFocused();
    await expect(show).toHaveAttribute('aria-expanded', 'false');
    await page.reload();
    await expect(show).toBeVisible();
    await expect(help).toBeHidden();
    await show.press('Enter');
    await expect(help).toBeVisible();

    // En su turno: arma elegida y objetivo a 30 pies
    setTurn(row('character_id', heroId));
    await page.reload();
    await expect(help).toContainText('Es tu turno');
    await expect(help).toBeInViewport({ ratio: 1 });
    await hud.getByRole('button', { name: 'Golpe desarmado' }).press('Enter');
    await expect(help).toContainText('Tu acción, al atacar');
    await page.getByRole('button', { name: /Bandido/ }).first().press('Enter');
    await expect(help).toContainText('Está a 30 pies y llegas a 5.');
    await expect(help).toContainText('Acércate al menos 25 pies: te quedan 30');
    await shot(page, `alcance-${width}`);
    await page.keyboard.press('Escape');

    // Recurso agotado: gasta la acción y vuelve a pedirla
    await hud.getByRole('button', { name: 'Esquivar' }).press('Enter');
    await expect(help).toContainText('Acción gastada');
    await hud.getByRole('button', { name: 'Correr' }).press('Enter');
    await expect(help).toContainText('Ya has usado tu acción este turno.');
    await expect(help).toContainText('Vuelve al empezar tu próximo turno. Aún tienes la acción adicional y 30 pies.');
    await shot(page, `gastada-${width}`);
    await expect(hud.getByRole('button', { name: 'Terminar turno' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    expect(await page.locator('body').innerText()).not.toMatch(/ACECHADOR|Bóveda/i);
    expect(await conexion.trafico()).not.toMatch(/ACECHADOR|Bóveda/i);
  } finally {
    socket?.close();
    db.close();
    await dm.close();
    await player.close();
  }
});
