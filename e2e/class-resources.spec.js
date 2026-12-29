import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { E2E_DATA_DIR, createSkirmish, joinCampaign, registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

test('la reserva del paladín baja en la mesa y en la ficha a la vez', async ({ browser }) => {
  const dmContext = await browser.newContext({ reducedMotion: 'reduce' });
  const playerContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  try {
    const username = uniqueUser('paladina');
    await registerInContext(dmContext, { username: uniqueUser('dm') });
    await registerInContext(playerContext, { username });
    const { id: campaignId, inviteCode } = await createSkirmish(dmContext);
    await joinCampaign(playerContext, inviteCode);
    const heroId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,speed,status,kind,abilities)
      SELECT id,?,'Brisa',3,'paladin',28,10,16,30,'complete','pj','{"str":14,"dex":10,"con":14,"int":10,"wis":10,"cha":16}' FROM users WHERE username=?`)
      .run(campaignId, username).lastInsertRowid);

    const sheet = await playerContext.newPage();
    await sheet.goto(`/personajes/${heroId}`);
    await expect(sheet.getByRole('img', { name: 'Quedan 15 de 15 PG de reserva' })).toBeVisible();

    const board = await playerContext.newPage();
    await board.goto(`/campanas/${campaignId}`);
    const slot = board.locator('.tactical-hud').getByRole('button', { name: 'Imposición de manos' });
    await slot.click();
    const panel = board.getByRole('dialog', { name: 'Imposición de manos' });
    await panel.getByLabel('Puntos de golpe', { exact: true }).fill('7');
    await panel.getByRole('button', { name: /^Brisa/ }).click();
    await expect(panel).toBeHidden();
    await expect(slot).toContainText('8/15');
    expect(db.prepare('SELECT hp_current AS hp FROM characters WHERE id=?').get(heroId).hp).toBe(17);

    // La ficha, abierta en otra pestaña, enseña el mismo saldo sin recargar.
    await expect(sheet.getByRole('img', { name: 'Quedan 8 de 15 PG de reserva' })).toBeVisible();
    await sheet.getByLabel('Cuánto gastar de Imposición de manos', { exact: true }).fill('8');
    const use = sheet.getByRole('button', { name: 'Usar Imposición de manos' });
    await use.click();
    await expect(sheet.getByText('Hay un combate en marcha: úsalo desde la mesa')).toBeVisible();
    db.prepare('UPDATE game_tables SET combat_active=0 WHERE campaign_id=?').run(campaignId);
    await use.click();
    await expect(slot).toContainText('0/15');
    await expect(slot).toHaveAttribute('aria-description', /Vuelve con un descanso largo/);
    await expect(use).toBeDisabled();

    // El descanso del DM lo devuelve en las dos pantallas.
    const rest = await dmContext.request.post(`/api/campaigns/${campaignId}/descanso`, { data: { tipo: 'largo' } });
    expect(rest.ok()).toBe(true);
    await expect(slot).toContainText('15/15');
    await expect(sheet.getByRole('img', { name: 'Quedan 15 de 15 PG de reserva' })).toBeVisible();
    expect(await sheet.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    db.close();
    await dmContext.close();
    await playerContext.close();
  }
});
