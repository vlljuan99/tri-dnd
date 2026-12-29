import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { E2E_DATA_DIR, createSkirmish, joinCampaign, registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

const sword = {
  id: 'espada', srdIndex: 'longsword', name: 'Espada larga', qty: 1, slot: null, armor: null,
  weapon: { damageDice: '1d8', damageType: 'slashing', versatileDice: '1d10', properties: ['versatile'], weaponCategory: 'Martial', weaponRange: 'Melee', magical: true },
};
const shield = { id: 'escudo', srdIndex: 'shield', name: 'Escudo', qty: 1, slot: 'escudo', weapon: null, armor: { category: 'Shield', base: 2, dexBonus: false } };
const rope = { id: 'cuerda', srdIndex: null, name: 'Cuerda de cáñamo', qty: 2, slot: null, weapon: null, armor: null };

test('la ficha se recorre por secciones, equipa desde la mochila y cabe en el móvil', async ({ browser }) => {
  test.setTimeout(60000);
  const dmContext = await browser.newContext({ reducedMotion: 'reduce' });
  const playerContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  try {
    const username = uniqueUser('guerrera');
    await registerInContext(dmContext, { username: uniqueUser('dm') });
    await registerInContext(playerContext, { username });
    const { id: campaignId, inviteCode } = await createSkirmish(dmContext);
    await joinCampaign(playerContext, inviteCode);
    const heroId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,speed,status,kind,abilities,inventory)
      SELECT id,?,'Brena',3,'fighter',28,14,12,30,'complete','pj','{"str":16,"dex":14,"con":14,"int":10,"wis":12,"cha":8}',? FROM users WHERE username=?`)
      .run(campaignId, JSON.stringify([sword, shield, rope]), username).lastInsertRowid);
    const stored = () => db.prepare('SELECT hp_current, inventory FROM characters WHERE id=?').get(heroId);

    const page = await playerContext.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/personajes/${heroId}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Brena' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Combate' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('No empuñas ningún arma.')).toBeVisible();

    // La explicación salta también sobre el número, no solo sobre la etiqueta.
    for (const [label, term] of [['CA', 'Clase de Armadura'], ['Iniciativa', 'Iniciativa'], ['Velocidad', 'Velocidad'], ['Compet.', 'Bono de competencia']]) {
      await page.locator('.sheet-vitals > div').filter({ hasText: label }).locator('dd').hover();
      await expect(page.getByRole('tooltip')).toContainText(term);
    }

    // La vida se toca desde el panel y el aviso de herido no depende del color.
    await page.getByRole('button', { name: 'Restar HP' }).click();
    await expect(page.getByText('Herido', { exact: true })).toBeVisible();
    await expect.poll(() => stored().hp_current).toBe(13);

    // Teclado: las flechas cambian de sección y el foco va con ellas.
    await page.getByRole('tab', { name: 'Combate' }).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Equipo' })).toBeFocused();
    await expect(page.getByRole('tabpanel', { name: 'Equipo' })).toBeVisible();

    const slots = page.getByRole('list', { name: 'Equipo en uso' });
    await expect(slots.getByRole('listitem').filter({ hasText: 'Mano secundaria' })).toContainText('Mano ocupada');
    await page.getByRole('button', { name: 'Equipar Espada larga: Mano principal' }).press('Enter');
    await expect(slots.getByRole('listitem').filter({ hasText: 'Espada larga' })).toBeFocused();
    await expect.poll(() => JSON.parse(stored().inventory).find((item) => item.id === 'espada').slot).toBe('mano-principal');

    // La sección aguanta una recarga y el arma equipada ya está en Combate.
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Equipo' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Combate' }).click();
    await page.getByRole('button', { name: 'Atacar', exact: true }).click();
    await expect(page.getByText('Espada larga — ataque').first()).toBeVisible();

    for (const name of ['Combate', 'Habilidades', 'Equipo', 'Conjuros', 'Historia']) {
      await page.getByRole('tab', { name }).click();
      await expect(page.getByRole('tabpanel', { name })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(390);
    }

    await page.getByRole('button', { name: 'Editar datos' }).click();
    await expect(page.getByLabel('Nombre')).toBeFocused();
    await page.getByLabel('Nombre').fill('Brena la Roja');
    await expect(page.getByRole('heading', { level: 1, name: 'Brena la Roja' })).toBeVisible();

    // El DM consulta la ficha sin controles para cambiarla.
    const dm = await dmContext.newPage();
    await dm.goto(`/personajes/${heroId}?seccion=equipo`);
    await expect(dm.getByRole('list', { name: 'Equipo en uso' })).toContainText('Espada larga');
    await expect(dm.getByRole('button', { name: 'Editar datos' })).toHaveCount(0);
    await expect(dm.getByRole('button', { name: /^(Guardar|Equipar|Eliminar) / })).toHaveCount(0);
    await expect(dm.getByRole('button', { name: 'Restar HP' })).toBeDisabled();
    expect(errors).toEqual([]);
  } finally {
    db.close();
    await dmContext.close();
    await playerContext.close();
  }
});
