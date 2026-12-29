// Bestiario en Reparto (CAM7) y eventos en un solo paso (CAM12).
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { E2E_DATA_DIR, registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');
const shot = (page, name) => process.env.ELENCO_SHOTS && page.screenshot({ path: `${process.env.ELENCO_SHOTS}/${name}.png` });

// La base de E2E no trae compendio
test.beforeAll(() => {
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { timeout: 10_000 });
  const insert = db.prepare(
    "INSERT OR IGNORE INTO srd_entries (category, idx, name_en, name_es, data) VALUES ('monsters', ?, ?, ?, ?)"
  );
  for (const [index, name, hp] of [['skeleton', 'Esqueleto', 13], ['ghoul', 'Necrófago', 22], ['bandit', 'Bandido', 11]]) {
    insert.run(index, index, name, JSON.stringify({
      index, name: index, type: 'undead', size: 'Medium', hit_points: hp, armor_class: [{ value: 13 }], challenge_rating: 0.25,
      speed: { walk: '30 ft.' }, strength: 10, dexterity: 14, constitution: 15, intelligence: 6, wisdom: 8, charisma: 5,
    }));
  }
  db.close();
});

async function prepare(context) {
  await registerInContext(context, { username: uniqueUser('dm'), displayName: 'DM E2E' });
  const send = async (method, url, data) => {
    const response = await context.request[method](url, data ? { data } : undefined);
    expect(response.ok(), `${method} ${url}`).toBe(true);
    return response.json();
  };
  const { campaign } = await send('post', '/api/campaigns', { campaignType: 'campana' });
  await send('patch', `/api/campaigns/${campaign.id}`, { name: 'El faro', status: 'complete' });
  const base = `/api/campaigns/${campaign.id}`;
  const { map } = await send('post', `${base}/mapas`, { name: 'Cripta' });
  const { room } = await send('post', `${base}/mapas/${map.id}/plantas/${map.floors[0].id}/salas`, { name: 'Nave', x: 0, y: 0, width: 8, height: 6 });
  return { id: campaign.id, base, map, room, send };
}

test('el bestiario se elige en Reparto, y lo colocado en un tablero aparece solo', async ({ page, context }) => {
  const { id, base, map, room, send } = await prepare(context);
  await page.goto(`/campanas/${id}/taller/reparto`);
  await page.getByRole('button', { name: 'Buscar en el bestiario' }).click();
  const bestiary = page.getByRole('dialog', { name: 'Bestiario' });
  await bestiary.getByPlaceholder('Buscar…').fill('esque');
  await bestiary.getByText('Esqueleto').first().click();
  await bestiary.getByRole('button', { name: 'Añadir a la campaña' }).click();
  await expect(bestiary.getByRole('button', { name: 'En la campaña ✓' })).toBeDisabled();
  await shot(page, 'reparto-bestiario');
  await bestiary.getByRole('button', { name: 'Cerrar' }).click();
  const card = (name) => page.getByRole('listitem').filter({ hasText: name });
  await expect(card('Esqueleto')).toContainText('PG 13');

  // Desde el editor, el elenco sale primero
  await page.goto(`/campanas/${id}/editor?mapa=${map.id}`);
  await page.getByRole('toolbar', { name: 'Herramientas' }).getByRole('button', { name: 'Criatura' }).click();
  await page.getByRole('button', { name: 'Elegir criatura…' }).click();
  await expect(bestiary.getByText('Esqueleto')).toBeVisible();
  await expect(bestiary.getByText('Bandido')).toHaveCount(0);
  await shot(page, 'editor-elenco');
  await bestiary.getByText('Esqueleto').click();
  await bestiary.getByRole('button', { name: 'Usar en el mapa' }).click();
  await expect(page.getByRole('button', { name: 'Esqueleto' })).toBeVisible();

  await send('post', `${base}/mapas/${map.id}/salas/${room.id}/fichas`, { kind: 'enemigo', name: 'Necrófago', monsterIndex: 'ghoul', x: 1, y: 1 });
  await page.goto(`/campanas/${id}/taller/reparto`);
  await expect(card('Necrófago')).toContainText('1 en el tablero «Cripta»');
  await shot(page, 'reparto');
  await card('Esqueleto').getByRole('button', { name: 'En campaña ✓' }).click();
  await expect(card('Esqueleto')).toHaveCount(0);
});

test('un evento nace colgado, desde el Taller y desde la sala', async ({ page, context }) => {
  const { id, base, map, send } = await prepare(context);
  await page.goto(`/campanas/${id}/taller/eventos`);
  await page.getByRole('button', { name: '+ Crear evento' }).click();
  await page.getByPlaceholder('Oscuridad total').fill('Crujido');
  await page.locator('label', { hasText: /^Cuándo/ }).locator('select').selectOption('revelar');
  // La única sala que hay queda elegida
  await expect(page.locator('label', { hasText: /^Dónde/ }).locator('select')).toHaveValue('sala');
  await shot(page, 'evento');
  await page.getByRole('button', { name: 'Crear y activar' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Crujido → Nave' })).toContainText('al revelarse');

  await page.goto(`/campanas/${id}/editor?mapa=${map.id}`);
  await page.locator('svg text', { hasText: 'Nave' }).first().click({ force: true });
  await expect(page.getByText('Crujido')).toBeVisible();
  await page.getByRole('button', { name: '+ Crear evento' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nuevo evento en «Nave»' });
  await dialog.getByPlaceholder('Oscuridad total').fill('Marea');
  await shot(page, 'evento-sala');
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Marea')).toBeVisible();
  const { links } = await send('get', `${base}/eventos`);
  expect(links.map((link) => [link.event.name, link.targetName, link.canFire])).toEqual([['Crujido', 'Nave', true], ['Marea', 'Nave', true]]);
});
