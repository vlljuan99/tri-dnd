import { test, expect } from '@playwright/test';
import path from 'node:path';
import { createRequire } from 'node:module';
import { E2E_DATA_DIR, joinCampaign, registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

// Las coordenadas caen en el ala izquierda y la cabeza. En el teléfono el panel
// tapa la figura al abrirse, así que la segunda zona se elige en la lista.
for (const view of [
  { name: 'escritorio', width: 1280, height: 720, wing: [416, 162], head: [639, 381] },
  { name: 'móvil', width: 390, height: 844 },
]) test(`el duelo permite apuntar a una zona visible sin revelar PG · ${view.name}`, async ({ context, page }) => {
  test.setTimeout(240000); // sin tarjeta gráfica, el tablero del dragón va muy lento
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const username = uniqueUser('cazador');
  await registerInContext(context, { username });
  // Solo en la SQLite temporal de Playwright, sin compendio.
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  try {
    const characterId = Number(db.prepare(`INSERT INTO characters (user_id,name,level,hp_max,hp_current,ac,status,kind,abilities)
      SELECT id,'Elara',9,72,72,16,'complete','pj','{"str":16,"dex":14,"con":14,"int":10,"wis":12,"cha":10}' FROM users WHERE username=?`).run(username).lastInsertRowid);
    const response = await context.request.post('/api/campaigns', {
      data: { campaignType: 'escaramuza', presetId: 'primordial', characterId },
    });
    expect(response.status()).toBe(201);
    const { campaign } = await response.json();
    db.prepare(`UPDATE game_tables SET combat_turn_id=(SELECT id FROM combatants WHERE character_id=?)
      WHERE campaign_id=?`).run(characterId, campaign.id);
    await page.setViewportSize({ width: view.width, height: view.height });
    await page.goto('/campanas/' + campaign.id);
    await page.getByRole('button', { name: /Apuntar al Primordial/ }).waitFor();
    await page.waitForTimeout(1500);
    await page.screenshot({path:`artifacts/titan-${view.width}.png`});
    // La membrana del ala queda muy lejos de la peana central.
    // En el móvil la cámara encuadra a tu figura: se abre desde el botón.
    if (view.wing) await page.mouse.click(...view.wing);
    else await page.getByRole('button', { name: /Apuntar al Primordial/ }).click();
    const group = page.getByRole('group', { name: /Apuntar/ });
    await expect(group.getByRole('button')).toHaveCount(9);
    await expect(page.locator('.hud-panel')).not.toContainText('95/95');
    await expect(group).not.toContainText('PG');
    const wing = group.getByRole('button', { name: /Ala izquierda/ });
    if (!view.wing) await wing.click();
    await expect(wing).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({path:`artifacts/titan-aim-${view.width}.png`});
    if (view.head) await page.mouse.click(...view.head);
    else await group.getByRole('button', { name: /Cabeza/ }).click();
    await expect(group.getByRole('button', { name: /Cabeza/ })).toHaveAttribute('aria-pressed', 'true');
    await wing.click();
    await expect(wing).toHaveAttribute('aria-pressed', 'true');
    await expect(group).toContainText('Anula aleteo');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(view.width);
    // Cerrar el panel devuelve el tablero y la huella plana se puede consultar.
    await page.keyboard.press('Escape');
    const plan = page.getByRole('button', { name: 'Vista de huella' });
    await plan.click();
    await expect(page.getByRole('button', { name: 'Volver a la figura' })).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({path:`artifacts/titan-plan-${view.width}.png`});
  } finally {
    db.close();
  }
});

test('el DM gira, mueve y ataca con el Primordial desde el tablero', async ({ browser }) => {
  test.setTimeout(240000);
  const dmContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  const playerContext = await browser.newContext();
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  try {
    const username = uniqueUser('grupo');
    await registerInContext(dmContext, { username: uniqueUser('dm') });
    await registerInContext(playerContext, { username });
    const page = await dmContext.newPage();
    await page.goto('/campanas/escenarios');
    await page.getByRole('button', { name: /Dirigir como DM/ }).click();
    await page.waitForURL(/\/campanas\/\d+$/);
    const campaignId = Number(page.url().split('/').at(-1));
    const { invite_code: code } = db.prepare('SELECT invite_code FROM campaigns WHERE id=?').get(campaignId);
    await joinCampaign(playerContext, code);
    const characterId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,hp_max,hp_current,ac,status,kind,abilities)
      SELECT id,?,'Bruna',9,72,72,16,'complete','pj','{}' FROM users WHERE username=?`).run(campaignId, username).lastInsertRowid);
    await playerContext.request.get(`/api/campaigns/${campaignId}/mapa-activo`);
    db.prepare('UPDATE map_character_tokens SET x=24,y=29 WHERE character_id=?').run(characterId);
    db.prepare(`UPDATE game_tables SET combat_active=1,
      combat_turn_id=(SELECT id FROM combatants WHERE campaign_id=? AND kind='enemigo') WHERE campaign_id=?`).run(campaignId, campaignId);
    await page.reload();
    const combatant = () => db.prepare("SELECT * FROM combatants WHERE campaign_id=? AND kind='enemigo'").get(campaignId);
    const strip = page.locator('.hud-order');
    await strip.getByRole('button', { name: /Dragón primordial/ }).first().click();
    const turns = page.getByRole('group', { name: 'Girar al dragón' });
    await expect(turns).toBeVisible();
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'artifacts/titan-dm.png' });

    // Preparar el gran aliento: el jugador ve la amenaza en el móvil.
    await turns.getByRole('button', { name: 'Preparar gran aliento' }).click();
    await expect(page.getByText('El dragón prepara su gran aliento')).toBeVisible();
    await expect(turns.getByRole('button', { name: 'Aliento en preparación' })).toBeDisabled();
    await expect(turns.getByRole('button', { name: /Girar/ }).first()).toBeDisabled();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'artifacts/titan-breath-dm.png' });
    const phone = await playerContext.newPage();
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`/campanas/${campaignId}`);
    await expect(phone.getByText('Estás en la zona del gran aliento')).toBeVisible({ timeout: 30000 }); // el segundo tablero tarda sin GPU
    await expect(phone.getByRole('button', { name: /gran aliento/ })).toHaveCount(0);
    const notice = await phone.getByRole('status').filter({ hasText: 'gran aliento' }).boundingBox();
    const order = await phone.locator('.hud-order').boundingBox();
    expect(notice.y).toBeGreaterThanOrEqual(order.y + order.height);
    await phone.waitForTimeout(1500);
    await phone.screenshot({ path: 'artifacts/titan-breath-390.png' });
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await phone.close();
    db.prepare(`UPDATE combatants SET action_used=0, primordial_parts='{"facing":0}' WHERE id=?`).run(combatant().id);
    await page.reload();
    await strip.getByRole('button', { name: /Dragón primordial/ }).first().click();
    await expect(turns).toBeVisible();
    await page.waitForTimeout(800);

    // Morder al PJ que tiene delante: el panel usa los ataques del dragón.
    await page.mouse.click(640, 572);
    const panel = page.locator('.hud-panel');
    await expect(panel).toContainText('Mordisco');
    await expect(panel).toContainText('Aleteo');
    await page.screenshot({ path: 'artifacts/titan-dm-target.png' });
    await panel.getByRole('button', { name: /^Atacar/ }).first().click();
    await expect.poll(() => combatant().action_used, { timeout: 12000 }).toBe(1);
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');

    // Girar gasta una casilla y cambia la orientación guardada.
    await expect(turns).toBeVisible({ timeout: 12000 });
    await turns.getByRole('button').first().click();
    await expect.poll(() => combatant().moved_squares).toBe(1);
    expect(JSON.parse(combatant().primordial_parts).facing).not.toBe(0);
    await page.getByRole('button', { name: 'Mover token al norte' }).click();
    await expect.poll(() => combatant().moved_squares).toBe(2);
    expect(db.prepare('SELECT y FROM map_tokens WHERE id=?').get(combatant().map_token_id).y).toBe(17);
  } finally {
    db.close();
    await dmContext.close();
    await playerContext.close();
  }
});
