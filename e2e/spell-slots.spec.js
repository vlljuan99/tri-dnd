import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { E2E_DATA_DIR, createSkirmish, joinCampaign, registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

test('los espacios se gastan desde la ficha, se ven en el tablero y los corrige el DM', async ({ browser }) => {
  test.setTimeout(180000);
  const dmContext = await browser.newContext({ reducedMotion: 'reduce' });
  const playerContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  try {
    const username = uniqueUser('maga');
    await registerInContext(dmContext, { username: uniqueUser('dm') });
    await registerInContext(playerContext, { username });
    const { id: campaignId, inviteCode } = await createSkirmish(dmContext);
    await joinCampaign(playerContext, inviteCode);
    // Clase y conjuro propios de la prueba: no tocan el compendio real.
    db.prepare(`INSERT OR IGNORE INTO class_levels (class_index, level, prof_bonus, ability_score_bonuses, spell_slots, class_specific)
      VALUES ('e2e-maga', 3, 2, 0, '[2,1,0,0,0,0,0,0,0]', '{}')`).run();
    db.prepare("INSERT OR IGNORE INTO srd_entries (category, idx, name_en, data) VALUES ('spells', 'e2e-dardo', 'Dardo', ?)")
      .run(JSON.stringify({ index: 'e2e-dardo', name: 'Dardo', level: 1, range: '120 feet', casting_time: '1 action', damage: { damage_type: { index: 'force' }, damage_at_slot_level: { 1: '3d4 + 3', 2: '4d4 + 4' } } }));
    db.prepare("INSERT OR IGNORE INTO srd_entries (category, idx, name_en, data) VALUES ('spells', 'e2e-orbe', 'Orbe', ?)")
      .run(JSON.stringify({ index: 'e2e-orbe', name: 'Orbe', level: 1, range: '90 feet', attack_type: 'ranged', damage: { damage_type: { index: 'cold' }, damage_at_slot_level: { 1: '3d8' } } }));
    const spells = { known: [{ index: 'e2e-dardo', name: 'Dardo', level: 1, hasDamage: true, castingTime: '1 action' }], prepared: [] };
    const heroId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,speed,status,kind,abilities,spells)
      SELECT id,?,'Elda',3,'e2e-maga',20,20,12,30,'complete','pj','{"str":10,"dex":10,"con":10,"int":16,"wis":10,"cha":10}',? FROM users WHERE username=?`)
      .run(campaignId, JSON.stringify(spells), username).lastInsertRowid);
    const used = () => JSON.parse(db.prepare('SELECT spells FROM characters WHERE id=?').get(heroId).spells).slotsUsed ?? {};

    const sheet = await playerContext.newPage();
    await sheet.goto(`/personajes/${heroId}`);
    await sheet.getByRole('tab', { name: 'Conjuros' }).click();
    const cast = sheet.getByRole('button', { name: 'Lanzar Dardo' });
    await expect(cast).toBeDisabled();
    await expect(sheet.getByRole('img', { name: 'Nivel 1: quedan 2 de 2 espacios' })).toBeVisible();
    await sheet.getByRole('checkbox', { name: 'Preparado: Dardo' }).check();
    // Sin esperar al guardado: lanzar lo adelanta.
    await sheet.getByLabel('Espacio para Dardo').selectOption('2');
    await cast.click();
    await expect.poll(used).toEqual({ 2: 1 });
    await expect(sheet.getByRole('img', { name: 'Nivel 2: quedan 0 de 1 espacios' })).toBeVisible();
    await cast.click();
    await expect.poll(used).toEqual({ 1: 1, 2: 1 });
    expect(await sheet.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await sheet.screenshot({ path: test.info().outputPath('ficha.png'), fullPage: true });

    const board = await playerContext.newPage();
    await board.goto(`/campanas/${campaignId}`);
    await board.locator('.tactical-hud').getByRole('button', { name: /^Conjuros/ }).click();
    const panel = board.locator('.hud-panel').filter({ hasText: 'Lanzar conjuro' });
    await expect(panel.getByRole('img', { name: 'Nivel 1: quedan 1 de 2 espacios' })).toBeVisible();
    // Gastar el último en la ficha apaga el conjuro en el tablero, sin recargar.
    await cast.click();
    await expect(panel.getByRole('img', { name: 'Nivel 1: quedan 0 de 2 espacios' })).toBeVisible();
    await expect(cast).toBeDisabled();
    await panel.getByRole('button', { name: /Dardo/ }).click({ force: true });
    await expect(panel).toContainText('No te quedan espacios de nivel 1 o superior.');
    await board.screenshot({ path: test.info().outputPath('tablero.png') });

    // El jugador no tiene controles de ajuste. El DM sí, y la mesa se entera.
    await expect(sheet.getByRole('button', { name: /Devolver un espacio/ })).toHaveCount(0);
    const dm = await dmContext.newPage();
    await dm.goto(`/personajes/${heroId}?seccion=conjuros`);
    await dm.getByLabel('Motivo del ajuste').fill('Amuleto');
    await dm.getByRole('button', { name: 'Devolver un espacio de nivel 1' }).click();
    await expect(panel.getByRole('img', { name: 'Nivel 1: quedan 1 de 2 espacios' })).toBeVisible();
    await expect(cast).toBeEnabled();
    // Un ataque lanzado sobrevive a la recarga y su daño no gasta otra vez.
    const before = JSON.parse(db.prepare('SELECT spells FROM characters WHERE id=?').get(heroId).spells);
    before.known.push({ index: 'e2e-orbe', name: 'Orbe', level: 1, attackType: 'ranged', hasDamage: true, castingTime: '1 action' });
    before.prepared.push('e2e-orbe');
    db.prepare('UPDATE characters SET spells=? WHERE id=?').run(JSON.stringify(before), heroId);
    await sheet.reload();
    await sheet.getByRole('button', { name: 'Lanzar Orbe' }).click();
    await expect(sheet.getByRole('button', { name: 'Daño', exact: true })).toBeVisible();
    await sheet.reload();
    const spent = used();
    await sheet.getByRole('button', { name: 'Daño', exact: true }).click();
    await expect(sheet.getByText('Orbe — daño').first()).toBeVisible();
    expect(used()).toEqual(spent);
    expect(await sheet.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await sheet.screenshot({ path: test.info().outputPath('ataque.png'), fullPage: true });
    await dm.screenshot({ path: test.info().outputPath('dm.png'), fullPage: true });
  } finally {
    db.close();
    await dmContext.close();
    await playerContext.close();
  }
});
