import { test, expect } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { joinCampaign, registerInContext, uniqueUser } from './helpers.js';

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
