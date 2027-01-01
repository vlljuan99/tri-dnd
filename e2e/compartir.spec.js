// Preguntas de interpretación y hoja de grupo (issues #61 y #82) con dos
// jugadores de verdad: se mira lo que se pinta y lo que llega al navegador.
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { WIZARD_FLOW_VERSION } from '../client/src/lib/wizard.js';
import { E2E_DATA_DIR, createSkirmish, joinCampaign, registerInContext, uniqueUser, vigilarConexion } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');
const DEUDA = 'Debo la vida a Marsa';
const TEMOR = 'El mar de noche';

const fits = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

// Todo lo que la API entrega a ese navegador, además del socket.
function vigilarApi(context) {
  const bodies = [];
  context.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith('/api/')) bodies.push(response.text().catch(() => ''));
  });
  return async () => (await Promise.all(bodies)).join('\n');
}

async function conGrupo(browser, run) {
  const contexts = await Promise.all([1280, 390, 1280].map((width) =>
    browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' })));
  const [dm, owner, mate] = contexts;
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  try {
    const conexion = await vigilarConexion(mate);
    const api = vigilarApi(mate);
    const names = { dm: uniqueUser('dm'), owner: uniqueUser('lia'), mate: uniqueUser('bruno') };
    await registerInContext(dm, { username: names.dm });
    await registerInContext(owner, { username: names.owner });
    await registerInContext(mate, { username: names.mate });
    const { id: campaignId, inviteCode } = await createSkirmish(dm);
    await joinCampaign(owner, inviteCode);
    await joinCampaign(mate, inviteCode);
    const hero = (name, username) => Number(db.prepare(`INSERT INTO characters
      (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,speed,status,kind,abilities,skill_proficiencies,other_proficiencies)
      SELECT id,?,?,1,'rogue',9,9,12,30,'complete','pj','{"str":10,"dex":16,"con":12,"int":10,"wis":12,"cha":8}','["stealth","insight"]','["Herramientas de ladrón","Dracónico"]'
      FROM users WHERE username=?`).run(campaignId, name, username).lastInsertRowid);
    await run({ dm, owner, mate, campaignId, heroId: hero('Lía', names.owner), mateId: hero('Bruno', names.mate), conexion, api });
  } finally {
    db.close();
    for (const context of contexts) await context.close();
  }
}

test('las preguntas del asistente son opcionales, privadas y se guardan solas', async ({ context, page }) => {
  await registerInContext(context, { username: uniqueUser('forja') });
  const { character } = await (await context.request.post('/api/characters', { data: { kind: 'pj' } })).json();
  await context.request.put(`/api/characters/${character.id}`, { data: { wizard_step: 7, wizard_data: { flowVersion: WIZARD_FLOW_VERSION }, name: 'Senda' } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/personajes/${character.id}/asistente`);
  const questions = page.getByRole('region', { name: 'Preguntas de interpretación' });
  const debts = questions.getByRole('textbox', { name: '¿Qué debes y a quién?' });
  const share = questions.getByRole('checkbox', { name: /¿Qué debes y a quién\?/ });
  await expect(share).toBeDisabled();
  await expect(share).not.toBeChecked();
  await expect(questions).toContainText('tampoco el DM');
  await fits(page);

  // Con teclado: escribir, tabular hasta la casilla y marcarla.
  await debts.focus();
  await page.keyboard.type(DEUDA);
  await page.keyboard.press('Tab');
  await expect(share).toBeFocused();
  await expect(questions.getByText('la ven todos')).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(share).toBeChecked();
  await expect(questions.getByText('la ven todos')).toHaveCount(1);
  await expect(questions.getByText('Guardado')).toBeVisible();
  const stored = async () => (await (await context.request.get(`/api/characters/${character.id}/presentacion`)).json());
  expect(await stored()).toMatchObject({ answers: { deudas: DEUDA }, shared: { answers: ['deudas'] } });

  // Vaciarla la vuelve privada; dejar las tres en blanco no impide seguir.
  await debts.fill('');
  await expect(share).not.toBeChecked();
  await page.getByRole('button', { name: 'Continuar →' }).click();
  await expect(page.getByRole('heading', { name: 'Tu aventura empieza aquí' })).toBeVisible();
  await expect.poll(stored).toMatchObject({ answers: { deudas: '' }, shared: { answers: [] } });
});

test('un compañero solo ve lo elegido y lo pierde en vivo al revocar', async ({ browser }) => {
  test.setTimeout(90_000);
  await conGrupo(browser, async ({ dm, owner, mate, campaignId, heroId, mateId, conexion, api }) => {
    const mine = await owner.newPage();
    const theirs = await mate.newPage();
    await theirs.goto(`/personajes/${mateId}?seccion=habilidades`);
    const group = theirs.getByRole('list', { name: 'Hoja de grupo' });
    await expect(group).toContainText('Lía');
    await expect(group).toContainText('No comparte nada por ahora.');
    await theirs.evaluate(() => { window.sinRecargar = true; });

    // Lía responde dos preguntas y comparte una.
    await mine.goto(`/personajes/${heroId}?seccion=historia`);
    await mine.getByRole('textbox', { name: '¿Qué debes y a quién?' }).fill(DEUDA);
    await mine.getByRole('textbox', { name: '¿Qué temes?' }).fill(TEMOR);
    await mine.getByRole('checkbox', { name: /¿Qué temes\?/ }).check();
    await expect(group).toContainText(TEMOR);
    await fits(mine);

    // Y desde Habilidades, con teclado, un idioma y una fortaleza.
    await mine.getByRole('tab', { name: 'Habilidades' }).click();
    for (const name of ['Dracónico', 'Sigilo']) {
      const box = mine.getByRole('checkbox', { name, exact: true });
      await expect(box).not.toBeChecked();
      await box.focus();
      await mine.keyboard.press('Space');
      await expect(box).toBeFocused();
      await expect(group).toContainText(name);
    }
    await fits(mine);
    await expect(group).not.toContainText('Herramientas de ladrón');
    await expect(mine.getByText('El DM ya ve todas tus competencias')).toBeVisible();

    // La ficha ajena enseña lo mismo, y nada de lo no elegido.
    const sheet = await mate.newPage();
    await sheet.goto(`/personajes/${heroId}?seccion=habilidades`);
    const panel = sheet.getByRole('tabpanel', { name: 'Habilidades' });
    await expect(panel).toContainText('Dracónico');
    await expect(panel).not.toContainText('Perspicacia');

    // El DM ve todas las competencias con su bonificador, sin poder tocarlas.
    const table = await dm.newPage();
    await table.goto(`/personajes/${heroId}?seccion=habilidades`);
    const skills = table.getByRole('tabpanel', { name: 'Habilidades' });
    for (const [name, bonus] of [['Perspicacia', '+3'], ['Sigilo', '+5'], ['Percepción', '+1']]) {
      await expect(skills.getByRole('listitem').filter({ hasText: name })).toContainText(bonus);
    }
    await expect(skills.getByRole('checkbox', { name: 'Competencia en Perspicacia' })).toBeChecked();
    await expect(skills.getByRole('checkbox', { name: 'Competencia en Perspicacia' })).toBeDisabled();
    await expect(skills.getByText('Herramientas de ladrón', { exact: true })).toBeVisible();
    await expect(skills.getByRole('button', { name: /^(Quitar|Añadir)/ })).toHaveCount(0);
    await expect(skills.getByRole('heading', { name: 'Hoja de grupo' })).toHaveCount(0);
    await table.setViewportSize({ width: 390, height: 844 });
    await fits(table);
    // De las respuestas, solo la compartida.
    await table.getByRole('tab', { name: 'Historia' }).click();
    await expect(table.getByRole('tabpanel', { name: 'Historia' })).toContainText(TEMOR);
    expect(await (await dm.request.get(`/api/characters/${heroId}`)).text()).not.toContain(DEUDA);

    // Revocar lo borra de las dos vistas sin recargar.
    await mine.getByRole('checkbox', { name: 'Dracónico', exact: true }).uncheck();
    await expect(group).not.toContainText('Dracónico');
    await expect(panel).not.toContainText('Dracónico');
    await expect(group).toContainText('Sigilo');

    // Y si se revoca con el compañero desconectado, lo pierde al volver.
    await conexion.cortar();
    await mine.getByRole('checkbox', { name: 'Sigilo', exact: true }).uncheck();
    await mine.getByRole('tab', { name: 'Historia' }).click();
    await mine.getByRole('checkbox', { name: /¿Qué temes\?/ }).uncheck();
    await expect.poll(async () => (await (await owner.request.get(`/api/characters/${heroId}/presentacion`)).json()).shared)
      .toEqual({ answers: [], languages: [], tools: [], strengths: [] });
    conexion.restablecer();
    await expect(group).toContainText('No comparte nada por ahora.', { timeout: 15_000 });
    await expect(panel).toContainText('No comparte nada por ahora.');
    await expect(theirs.getByText(TEMOR)).toHaveCount(0);
    expect(await theirs.evaluate(() => window.sinRecargar)).toBe(true);
    const after = await (await mate.request.get(`/api/campaigns/${campaignId}/hoja-de-grupo`)).json();
    expect(after.characters.find(({ characterId }) => characterId === heroId)).toMatchObject({ answers: [], languages: [], tools: [], strengths: [] });

    // Lo que nunca se marcó no llegó a su navegador por ninguna vía.
    const received = `${await conexion.trafico()}\n${await api()}`;
    expect(received).toContain('campana:miembros');
    expect(received).toContain(TEMOR);
    expect(received).not.toContain(DEUDA);
  });
});

test('la ficha ajena de solo lectura funciona sin los datos privados y se cierra al salir de la campaña', async ({ browser }) => {
  test.setTimeout(90_000);
  await conGrupo(browser, async ({ dm, owner, mate, heroId, api }) => {
    const put = (data) => owner.request.put(`/api/characters/${heroId}`, { data });
    const saved = await put({
      notes: 'NOTA-PRIVADA', background: 'TRASFONDO-PRIVADO', features: 'Ataque furtivo',
      custom_sections: [{ id: 's', title: 'Diario', type: 'texto', content: 'SECCION-PRIVADA' }],
      inventory: [
        { id: 'arma', name: 'Espada corta', qty: 1, slot: 'mano-principal', weapon: { damageDice: '1d6', damageType: 'piercing', weaponRange: 'Melee', properties: [] } },
        { id: 'carta', name: 'Carta robada', qty: 1, slot: null },
      ],
    });
    expect(saved.ok()).toBe(true);
    const errors = [];
    const sheet = await mate.newPage();
    const table = await dm.newPage();
    for (const page of [sheet, table]) page.on('pageerror', (error) => errors.push(error.message));

    await sheet.setViewportSize({ width: 390, height: 844 });
    await sheet.goto(`/personajes/${heroId}?seccion=equipo`);
    const gear = sheet.getByRole('tabpanel', { name: 'Equipo' });
    await expect(gear.getByRole('list', { name: 'Equipo en uso' })).toContainText('Espada corta');
    await expect(gear).toContainText('Solo la ven su jugador y el DM.');
    await fits(sheet);
    await sheet.getByRole('tab', { name: 'Historia' }).click();
    const story = sheet.getByRole('tabpanel', { name: 'Historia' });
    await expect(story.getByPlaceholder('Sin rasgos escritos.')).toHaveValue('Ataque furtivo');
    await expect(story.getByRole('heading', { name: 'Notas' })).toHaveCount(0);
    for (const name of ['Combate', 'Habilidades', 'Conjuros']) {
      await sheet.getByRole('tab', { name }).click();
      await expect(sheet.getByRole('tabpanel', { name })).toBeVisible();
    }
    await sheet.getByRole('button', { name: 'Ficha de bolsillo' }).click();
    await expect(sheet.getByRole('button', { name: 'Ficha completa' })).toBeVisible();

    // El DM conserva la mochila y las secciones, pero no las notas.
    await table.goto(`/personajes/${heroId}?seccion=equipo`);
    await expect(table.getByRole('list', { name: 'Mochila' })).toContainText('Carta robada');
    await table.getByRole('tab', { name: 'Historia' }).click();
    await expect(table.getByText('SECCION-PRIVADA')).toBeVisible();
    await expect(table.getByRole('heading', { name: 'Notas' })).toHaveCount(0);

    // Al dejar la campaña, la ficha abierta se cierra sin recargar.
    expect((await put({ campaign_id: null })).ok()).toBe(true);
    await expect(sheet.getByText('Personaje no encontrado')).toBeVisible();
    expect(errors).toEqual([]);
    const received = await api();
    for (const word of ['NOTA-PRIVADA', 'TRASFONDO-PRIVADO', 'SECCION-PRIVADA', 'Carta robada']) expect(received).not.toContain(word);
  });
});

test('el campamento enseña la hoja de grupo en el móvil', async ({ browser }) => {
  test.setTimeout(90_000);
  await conGrupo(browser, async ({ owner, mate, campaignId, heroId }) => {
    await owner.request.put(`/api/characters/${heroId}/presentacion`, { data: { shared: { strengths: ['stealth'] } } });
    const page = await mate.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/campanas/${campaignId}`);
    await page.getByRole('button', { name: /Campamento/ }).click({ timeout: 30_000 });
    await page.getByRole('button', { name: /La compañía/ }).press('Enter');
    const group = page.getByRole('list', { name: 'Hoja de grupo' });
    await expect(group.getByRole('listitem').filter({ hasText: 'Lía' })).toContainText('Sigilo');
    await expect(group).not.toContainText('Perspicacia');
    await fits(page);
  });
});

test('si el guardado falla, lo dice y permite reintentar', async ({ browser }) => {
  await conGrupo(browser, async ({ owner, heroId }) => {
    const page = await owner.newPage();
    await page.goto(`/personajes/${heroId}?seccion=habilidades`);
    const box = page.getByRole('checkbox', { name: 'Sigilo', exact: true });
    await box.check();
    await expect(page.getByRole('tabpanel', { name: 'Habilidades' }).getByText('Guardado')).toBeVisible();
    const route = '**/presentacion';
    await page.route(route, (request) => (request.request().method() === 'PUT' ? request.abort() : request.fallback()));
    await box.uncheck();
    const alert = page.getByRole('alert').filter({ hasText: 'tu grupo sigue viendo lo anterior' });
    await expect(alert).toBeVisible();
    await page.unroute(route);
    await alert.getByRole('button', { name: 'Reintentar' }).press('Enter');
    await expect(alert).toHaveCount(0);
    expect((await (await owner.request.get(`/api/characters/${heroId}/presentacion`)).json()).shared.strengths).toEqual([]);
  });
});
