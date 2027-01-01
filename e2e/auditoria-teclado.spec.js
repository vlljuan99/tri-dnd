// Auditoría de teclado y movimiento reducido de los menús interiores (UI7).
// Recorre cada pantalla con Tab y compara el orden de foco con el esperado. La
// matriz publicada está en docs/AUDITORIA-TECLADO.md; AUDIT_OUT=<carpeta>
// guarda además lo medido y una captura por pantalla, con datos ficticios.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { E2E_DATA_DIR, registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');
const out = process.env.AUDIT_OUT;

async function seed(context) {
  const username = uniqueUser('audita');
  await registerInContext(context, { username, displayName: 'Persona de prueba' });
  const post = async (url, data) => (await context.request.post(url, { data })).json();
  await post('/api/campaigns', { campaignType: 'campana' });
  const { campaign } = await post('/api/campaigns', { campaignType: 'campana' });
  await context.request.patch(`/api/campaigns/${campaign.id}`, { data: { name: 'Mesa ficticia', status: 'complete' } });
  for (const name of ['Antorcha azul', 'Brújula rota']) await post('/api/biblioteca/objetos', { name, data: {} });
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  try {
    const add = db.prepare(`INSERT INTO characters (user_id,name,level,class_index,hp_max,hp_current,ac,speed,status,kind,abilities)
      SELECT id,?,1,'fighter',12,12,14,30,'complete','pj','{"str":14,"dex":12,"con":13,"int":10,"wis":10,"cha":8}' FROM users WHERE username=?`);
    for (const name of ['Brisa', 'Kael']) add.run(name, username);
    db.prepare('UPDATE game_tables SET is_live = 1 WHERE campaign_id = ?').run(campaign.id);
  } finally {
    db.close();
  }
}

// El compendio de pruebas está vacío: dos entradas inventadas
async function fakeCompendium(page) {
  const entries = ['Chispa', 'Escarcha'].map((name) => ({ category: 'spells', index: name.toLowerCase(), name, translated: true, level: 1 }));
  await page.route('**/api/srd/buscar?*', (route) => route.fulfill({ json: { results: entries, total: entries.length } }));
  for (const entry of entries) {
    await page.route(`**/api/srd/spells/${entry.index}`, (route) => route.fulfill({ json: { ...entry, data: { ...entry, desc: ['Texto ficticio.'], range: '60 feet' } } }));
  }
}

// Dónde está el foco: nombre, si se ve entero, si algo lo tapa y si se distingue
const focused = (page) => page.evaluate(() => {
  const element = document.activeElement;
  if (!element || element === document.body) return null;
  const { x, y, width, height } = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  const top = document.elementFromPoint(x + width / 2, y + height / 2);
  const label = element.getAttribute('aria-label') || element.labels?.[0]?.innerText || element.innerText || element.getAttribute('placeholder') || '';
  return {
    tag: element.tagName.toLowerCase(),
    name: label.replace(/\s+/g, ' ').trim().slice(0, 40),
    visible: width > 0 && y + height / 2 >= 0 && y + height / 2 <= innerHeight && x >= -1 && x + width <= innerWidth + 1,
    covered: !(top && (element.contains(top) || top.contains(element) || element.labels?.[0]?.contains(top))),
    ring: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 1,
  };
});

async function walk(page, limit = 60) {
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  const stops = [];
  for (let step = 0; step < limit; step += 1) {
    await page.keyboard.press('Tab');
    const stop = await focused(page);
    if (!stop) break;
    stops.push(stop);
  }
  return stops;
}

const endlessMotion = (page) => page.evaluate(() => document.getAnimations()
  .filter((animation) => animation.playState === 'running' && animation.effect?.getTiming().iterations === Infinity)
  .map((animation) => animation.animationName ?? 'animación').filter((name, index, all) => all.indexOf(name) === index));

const menu = ['Menú principal', 'Campañas', 'Personajes', 'Biblioteca', 'Compendio', /^Sonido/, 'Salir'];
// `focus`: orden esperado, sin las paradas del final que se repiten por fila
const screens = [
  { id: 'campanas', url: '/campanas', ready: 'Tus campañas', focus: ['Crear o unirse', /Mesa ficticia/, /^Campañas/, /^Escaramuzas/, 'Escenarios', /^Donde juego/, 'Todas', 'Listas', /^En borrador/] },
  { id: 'salon', url: '/personajes', ready: 'Salón de héroes', focus: ['Aventureros', 'PNJ y enemigos', 'Brisa', 'Kael', 'Crear personaje'] },
  { id: 'biblioteca', url: '/biblioteca', ready: 'Biblioteca del DM', focus: ['Objetos', 'Hechizos', 'Clases', 'Razas', 'Plantillas', 'Buscar en la biblioteca', '+ Crear', 'Editar Antorcha azul', 'Borrar Antorcha azul', 'Editar Brújula rota', 'Borrar Brújula rota'] },
  { id: 'compendio', url: '/compendio', ready: 'Compendio', focus: ['Buscar en el compendio', /^Categorías y filtros/, /^Chispa/, /^Escarcha/] },
  { id: 'sonido', url: '/configuracion/sonidos', ready: 'Sonido y ritmo', focus: [/^Volumen/, 'Silenciar', 'Música', 'Ambiente', 'Efectos y dados', /^Normal/, /^Tirar mis salvaciones/, /^Agitar el móvil/, /^Avisarme de mi turno/, /^Escuchar: /] },
];

for (const [width, height] of [[1280, 800], [390, 844]]) {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const title = `${width} px · ${reducedMotion === 'reduce' ? 'movimiento reducido' : 'con movimiento'}`;
    const open = async (browser) => {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion });
      await seed(context);
      const page = await context.newPage();
      await fakeCompendium(page);
      return { context, page };
    };

    test(`orden de foco · ${title}`, async ({ browser }) => {
      test.setTimeout(120_000);
      const { context, page } = await open(browser);
      try {
        for (const screen of screens) {
          await page.goto(screen.url);
          await expect(page.getByRole('heading', { name: screen.ready, exact: true })).toBeVisible();
          await page.waitForLoadState('networkidle');
          const stops = await walk(page);
          const motion = await endlessMotion(page);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
          if (out) {
            fs.writeFileSync(path.join(out, `${screen.id}-${width}-${reducedMotion}.json`), JSON.stringify({ stops, motion, overflow }, null, 1));
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.screenshot({ path: path.join(out, `${screen.id}-${width}-${reducedMotion}.png`) });
          }
          const expected = [...menu, ...screen.focus];
          expect(stops.length, screen.id).toBeGreaterThanOrEqual(expected.length);
          expected.forEach((name, index) => {
            if (name instanceof RegExp) expect(stops[index].name, screen.id).toMatch(name);
            else expect(stops[index].name, screen.id).toBe(name);
          });
          for (const stop of stops) expect(stop, `${screen.id} · ${stop.name}`).toMatchObject({ visible: true, covered: false, ring: true });
          expect(overflow, `${screen.id} se desborda`).toBe(false);
          // Con movimiento reducido no queda ninguna animación sin fin
          if (reducedMotion === 'reduce') expect(motion, screen.id).toEqual([]);
        }
      } finally {
        await context.close();
      }
    });

    test(`el foco no se pierde al abrir, cerrar y borrar · ${title}`, async ({ browser }) => {
      test.setTimeout(120_000);
      const { context, page } = await open(browser);
      const dialog = page.getByRole('dialog');
      const heading = (name) => page.getByRole('heading', { name, exact: true });
      // El foco entra en el diálogo un fotograma después de abrirse: una tecla
      // anterior se pierde o acaba en «Cancelar».
      const cancelFocused = () => expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
      const button = (name) => page.getByRole('button', { name, exact: true }).first();
      try {
        await page.goto('/compendio');
        const result = page.getByRole('button', { name: /^Chispa/ });
        await result.press('Enter');
        const close = dialog.getByRole('button', { name: 'Cerrar detalle' });
        await expect(close).toBeFocused();
        for (let step = 0; step < 4; step += 1) {
          await page.keyboard.press('Tab');
          expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
        }
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(result).toBeFocused();

        await page.goto('/configuracion/sonidos');
        await page.getByRole('radio', { name: /^Normal/ }).press('ArrowRight');
        await expect(page.getByRole('radio', { name: /^Rápido/ })).toBeFocused();
        await expect(page.getByRole('radio', { name: /^Rápido/ })).toBeChecked();
        await page.keyboard.press('ArrowRight');
        await expect(page.getByRole('radio', { name: /^Cinemático/ })).toBeChecked();

        await page.goto('/biblioteca');
        await button('+ Crear').press('Enter');
        await expect(page.getByLabel('Nombre', { exact: true })).toBeFocused();
        await button('Cancelar').press('Enter');
        await expect(button('+ Crear')).toBeFocused();
        await button('Editar Antorcha azul').press('Enter');
        await expect(page.getByLabel('Nombre', { exact: true })).toBeFocused();
        await button('Cancelar').press('Enter');
        await expect(button('Editar Antorcha azul')).toBeFocused();
        await button('Borrar Antorcha azul').press('Enter');
        await page.keyboard.press('Escape');
        await expect(button('Borrar Antorcha azul')).toBeFocused();
        await button('Borrar Antorcha azul').press('Enter');
        await cancelFocused();
        await dialog.getByRole('button', { name: 'Borrar' }).press('Enter');
        await expect(heading('Biblioteca del DM')).toBeFocused();

        await page.goto('/campanas');
        const card = page.getByRole('listitem').filter({ hasText: 'Mesa ficticia' });
        // Cada fila se distingue por su nombre, y el texto visible no cambia
        const removals = page.getByRole('button', { name: /^Borrar ./ });
        await expect(removals).toHaveCount(2);
        expect(new Set(await removals.evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))).size).toBe(2);
        await expect(removals).toHaveText(['Borrar', 'Borrar']);
        await card.getByRole('button', { name: 'Borrar Mesa ficticia', exact: true }).press('Enter');
        await expect(dialog.getByRole('textbox')).toBeFocused();
        expect(await focused(page)).toMatchObject({ visible: true, covered: false, ring: true });
        if (out) await page.screenshot({ path: path.join(out, `confirmar-${width}-${reducedMotion}.png`) });
        await page.keyboard.type('Mesa ficticia');
        await page.keyboard.press('Enter');
        await expect(card).toHaveCount(0);
        await expect(heading('Tus campañas')).toBeFocused();

        await page.goto('/personajes');
        await button('Kael').press('Enter');
        await expect(button('Kael')).toBeFocused();
        await button('Retirar personaje').press('Enter');
        await page.keyboard.press('Escape');
        await expect(button('Retirar personaje')).toBeFocused();
        await button('Retirar personaje').press('Enter');
        await cancelFocused();
        await dialog.getByRole('button', { name: 'Eliminar' }).press('Enter');
        await expect(button('Kael')).toHaveCount(0);
        await expect(heading('Salón de héroes')).toBeFocused();
      } finally {
        await context.close();
      }
    });
  }
}
