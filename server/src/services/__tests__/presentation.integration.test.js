// Presentación y hoja de grupo (issues #61 y #82): lo privado no sale del
// servidor hacia nadie más, ni por HTTP ni por socket, y lo revocado deja de salir.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer, waitForEvent } from './helpers/liveServer.js';

const PRIVATE = ['SECRETO-DEUDA', 'SECRETO-MOTIVO', 'SECRETO-TEMOR', 'Dracónico', 'Herramientas de ladrón', 'stealth', 'Sigilo'];

async function setup(run) {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const cookies = {};
    for (const name of ['dm', 'duena', 'companera', 'extrana']) {
      cookies[name] = await registerUser(server.baseUrl, { username: `${name}-hoja`, displayName: name });
    }
    const as = Object.fromEntries(Object.entries(cookies).map(([name, cookie]) => [name,
      (method, url, body) => apiFetch(server.baseUrl, cookie, method, `/api${url}`, body)]));
    const { campaign } = (await as.dm('POST', '/campaigns', { campaignType: 'campana', name: 'Faro', start: 'aventura' })).body;
    for (const name of ['duena', 'companera']) await as[name]('POST', '/campaigns/join', { code: campaign.inviteCode });
    const { character } = (await as.duena('POST', '/characters', { name: 'Lía', campaign_id: campaign.id })).body;
    db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('races', 'elf', 'Elf', ?)")
      .run(JSON.stringify({ index: 'elf', languages: [{ index: 'common', name: 'Common' }, { index: 'elvish', name: 'Elvish' }] }));
    const saved = await as.duena('PUT', `/characters/${character.id}`, {
      class_index: 'rogue', race_index: 'elf', skill_proficiencies: ['stealth', 'perception'],
      other_proficiencies: ['Herramientas de ladrón', 'Dracónico'],
      wizard_data: { baseAbilities: { str: 10 }, otherProficiencyChoices: { 0: ['thieves-tools', 'Dracónico'] } },
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    await run({ server, db, cookies, as, campaignId: campaign.id, id: character.id });
  } finally {
    db.close();
    await server.stop();
  }
}

const url = (id) => `/characters/${id}/presentacion`;
const answers = { deudas: 'SECRETO-DEUDA', motivacion: 'SECRETO-MOTIVO', temores: 'SECRETO-TEMOR' };
const without = (value, words) => { const text = JSON.stringify(value); for (const word of words) assert.ok(!text.includes(word), `se ha filtrado ${word}`); };

test('omitir todas las preguntas deja terminar el personaje y no comparte nada', () => setup(async ({ db, as, id, campaignId }) => {
  assert.equal((await as.duena('PUT', `/characters/${id}`, { status: 'complete' })).status, 200);
  db.prepare("UPDATE characters SET wizard_data = json_set(wizard_data, '$.fightingStyles', json(?)) WHERE id = ?").run('["fighting-style-defense"]', id);
  const own = (await as.duena('GET', url(id))).body;
  assert.deepEqual(own.answers, {});
  assert.deepEqual(own.shared, { answers: [], languages: [], tools: [], strengths: [] });
  assert.deepEqual(own.options.languages.map(({ name }) => name), ['Común', 'Élfico', 'Dracónico']);
  assert.deepEqual(own.options.tools.map(({ name }) => name), ['Herramientas de ladrón']);
  assert.deepEqual(own.options.strengths.map(({ name }) => name), ['Sigilo', 'Percepción']);

  const { character } = (await as.companera('GET', `/characters/${id}`)).body;
  without(character, PRIVATE);
  assert.deepEqual(character.skill_proficiencies, []);
  assert.deepEqual(character.other_proficiencies, []);
  assert.deepEqual(character.wizard_data, { baseAbilities: { str: 10 }, fightingStyles: ['fighting-style-defense'] }, 'el desglose y el estilo, que cuenta en la CA, siguen llegando');
  assert.equal((await as.extrana('GET', `/characters/${id}`)).status, 404);
  const [shown] = (await as.companera('GET', `/campaigns/${campaignId}/hoja-de-grupo`)).body.characters;
  assert.deepEqual([shown.answers, shown.languages, shown.tools, shown.strengths], [[], [], [], []]);
  const mine = (await as.duena('GET', `/characters/${id}`)).body.character;
  assert.deepEqual(mine.other_proficiencies, ['Herramientas de ladrón', 'Dracónico'], 'la dueña conserva su ficha entera');
}));

test('lo privado no viaja por ninguna respuesta ni por el socket de otro usuario', () => setup(async ({ server, cookies, as, id, campaignId }) => {
  await as.duena('PUT', url(id), { answers });
  await as.duena('PUT', `/characters/${id}`, { status: 'complete' });

  const traffic = [];
  const sockets = {};
  for (const viewer of ['dm', 'companera']) {
    sockets[viewer] = await connectSocket(server, cookies[viewer]);
    sockets[viewer].onAny((...event) => traffic.push(event));
    traffic.push(await joinRoom(sockets[viewer], campaignId));
  }
  const owner = await connectSocket(server, cookies.duena);
  await joinRoom(owner, campaignId);

  // Todo lo que mueve la ficha por la mesa: combate, conjuros, chat y edición.
  await emitAck(sockets.dm, 'combat:add', { campaignId, kind: 'pj', name: 'Lía', characterId: id, initiative: 12 });
  await emitAck(sockets.dm, 'combat:start', { campaignId, rerollAll: false });
  await as.duena('PUT', `/characters/${id}`, { name: 'Lía la Gris', hp_current: 3, speed: 25 });
  await as.duena('PUT', url(id), { answers: { deudas: 'SECRETO-DEUDA-2' }, shared: { strengths: ['perception'] } });
  const last = Promise.all(['dm', 'companera'].map((viewer) => waitForEvent(sockets[viewer], 'chat:new', ({ body }) => body === 'CENTINELA')));
  await emitAck(owner, 'chat:send', { campaignId, text: 'CENTINELA' });
  await last;
  assert.ok(traffic.length > 4);
  assert.ok(JSON.stringify(traffic).includes('campana:miembros'));
  without(traffic, PRIVATE);

  const base = `/campaigns/${campaignId}`;
  const open = ['/characters', `/characters/${id}`, '/campaigns', base, ...['hoja-de-grupo', 'mapa-activo', 'bestiario', 'archivo', 'mundo'].map((tail) => `${base}/${tail}`)];
  const onlyDm = ['nivel', 'ensayo', 'gestion', 'eventos', 'mapas'].map((tail) => `${base}/${tail}`);
  for (const viewer of ['dm', 'companera']) {
    for (const path of [...open, ...(viewer === 'dm' ? onlyDm : [])]) {
      const response = await as[viewer]('GET', path);
      assert.equal(response.status, 200, `${viewer} ${path}`);
      // En la ficha, el DM ve las competencias pero no las respuestas.
      without(response.body, viewer === 'dm' && path === `/characters/${id}` ? ['SECRETO', 'thieves-tools'] : PRIVATE);
    }
    assert.equal((await as[viewer]('GET', url(id))).status, 403);
    assert.equal((await as[viewer]('PUT', url(id), { shared: { answers: ['deudas'] } })).status, 403);
  }
  assert.equal((await as.extrana('GET', `/campaigns/${campaignId}/hoja-de-grupo`)).status, 403);
  without((await as.duena('GET', `/characters/${id}`)).body, ['SECRETO']);
  assert.equal((await as.duena('GET', url(id))).body.answers.temores, 'SECRETO-TEMOR');
}));

test('solo sale lo elegido, revocar avisa y lo retira de cada respuesta', () => setup(async ({ server, cookies, as, id, campaignId }) => {
  await as.duena('PUT', `/characters/${id}`, { status: 'complete' });
  const socket = await connectSocket(server, cookies.companera);
  await joinRoom(socket, campaignId);
  const read = async (viewer = 'companera') => [
    (await as[viewer]('GET', `/campaigns/${campaignId}/hoja-de-grupo`)).body.characters[0],
    (await as[viewer]('GET', `/characters/${id}`)).body.character,
  ];

  let notice = waitForEvent(socket, 'campana:miembros');
  await as.duena('PUT', url(id), { answers, shared: { answers: ['temores'], languages: ['draconic'], tools: ['herramientas de ladron'], strengths: ['stealth'] } });
  await notice;
  for (const viewer of ['companera', 'dm']) {
    const [group, sheet] = await read(viewer);
    assert.deepEqual(group.answers, [{ key: 'temores', question: '¿Qué temes?', answer: 'SECRETO-TEMOR' }]);
    assert.deepEqual([group.languages, group.tools, group.strengths], [['Dracónico'], ['Herramientas de ladrón'], ['Sigilo']]);
    without([group, sheet], ['SECRETO-DEUDA', 'SECRETO-MOTIVO']);
    without(viewer === 'dm' ? group : [group, sheet], ['Élfico', 'perception', 'Percepción']);
    assert.deepEqual(sheet.skill_proficiencies, viewer === 'dm' ? ['stealth', 'perception'] : ['stealth']);
  }
  // Quien no está en la campaña no recibe ni lo compartido.
  without((await as.extrana('GET', `/characters/${id}`)).body, PRIVATE);

  // Quitar el dato de la ficha también lo quita de la hoja de grupo, con aviso.
  notice = waitForEvent(socket, 'campana:miembros');
  await as.duena('PUT', `/characters/${id}`, { other_proficiencies: ['Herramientas de ladrón'] });
  await notice;
  without(await read(), ['Dracónico']);

  notice = waitForEvent(socket, 'campana:miembros');
  await as.duena('PUT', url(id), { shared: { answers: [], languages: [], tools: [], strengths: [] } });
  await notice;
  without(await read(), PRIVATE);

  // Reconectar tampoco lo devuelve.
  socket.close();
  const again = await connectSocket(server, cookies.companera);
  without(await joinRoom(again, campaignId), PRIVATE);
  without(await read(), PRIVATE);

  // Vaciar una respuesta compartida la devuelve a privada.
  await as.duena('PUT', url(id), { shared: { answers: ['deudas'] } });
  await as.duena('PUT', url(id), { answers: { deudas: '  ' } });
  await as.duena('PUT', url(id), { answers: { deudas: 'SECRETO-DEUDA' } });
  without(await read(), PRIVATE);
}));

test('las competencias completas son para el DM actual, no para compañeros, ajenos ni DM anteriores', () => setup(async ({ as, id, campaignId }) => {
  await as.duena('PUT', url(id), { answers });
  await as.duena('PUT', `/characters/${id}`, { status: 'complete', wizard_data: {
    baseAbilities: { str: 10 }, appliedRaceSkillProficiencies: ['perception'], otherProficiencyChoices: { 0: ['thieves-tools'] },
  } });
  // La extraña dirige otra campaña: aquí sigue siendo ajena.
  const { campaign: other } = (await as.extrana('POST', '/campaigns', { campaignType: 'escaramuza' })).body;
  const sheet = async (viewer) => (await as[viewer]('GET', `/characters/${id}`)).body.character;
  const complete = async (viewer) => {
    const seen = await sheet(viewer);
    assert.equal(seen.all_proficiencies, true, viewer);
    assert.deepEqual(seen.skill_proficiencies, ['stealth', 'perception']);
    assert.deepEqual(seen.other_proficiencies, ['Herramientas de ladrón', 'Dracónico']);
    assert.deepEqual(seen.wizard_data, { baseAbilities: { str: 10 }, appliedRaceSkillProficiencies: ['perception'] });
    assert.deepEqual(seen.presentation.answers, []);
    without(seen, ['SECRETO']);
  };
  const trimmed = async (viewer) => {
    const seen = await sheet(viewer);
    assert.equal(seen.all_proficiencies, false, viewer);
    assert.deepEqual([seen.skill_proficiencies, seen.other_proficiencies], [[], []]);
    assert.deepEqual(seen.wizard_data, { baseAbilities: { str: 10 } });
    without(seen, PRIVATE);
  };
  const denied = async (viewer) => assert.equal((await as[viewer]('GET', `/characters/${id}`)).status, 404, viewer);
  await complete('dm');
  await trimmed('companera');
  await denied('extrana');
  // La hoja de grupo no cambia para el DM: solo lo elegido.
  without((await as.dm('GET', `/campaigns/${campaignId}/hoja-de-grupo`)).body, PRIVATE);

  // Al cambiar de campaña, quien la dirigía pasa a ser ajeno.
  await as.duena('POST', '/campaigns/join', { code: other.inviteCode });
  assert.equal((await as.duena('PUT', `/characters/${id}`, { campaign_id: other.id })).status, 200);
  await complete('extrana');
  await denied('dm');
  await as.duena('PUT', `/characters/${id}`, { campaign_id: null });
  await denied('extrana');
}));

test('dejar la campaña desmarca lo compartido y conserva las respuestas', () => setup(async ({ server, cookies, db, as, id, campaignId }) => {
  await as.duena('PUT', `/characters/${id}`, { status: 'complete' });
  const share = () => as.duena('PUT', url(id), { answers, shared: { answers: ['temores'], strengths: ['stealth'] } });
  await share();
  const socket = await connectSocket(server, cookies.companera);
  await joinRoom(socket, campaignId);
  const notice = waitForEvent(socket, 'campana:miembros');
  await as.duena('PUT', `/characters/${id}`, { campaign_id: null });
  await notice;
  without((await as.companera('GET', `/campaigns/${campaignId}/hoja-de-grupo`)).body, PRIVATE);
  without((await as.companera('GET', `/characters/${id}`)).body, PRIVATE);
  await as.duena('PUT', `/characters/${id}`, { campaign_id: campaignId });
  without((await as.companera('GET', `/campaigns/${campaignId}/hoja-de-grupo`)).body, PRIVATE);
  assert.equal((await as.duena('GET', url(id))).body.answers.temores, 'SECRETO-TEMOR');

  // También al borrarse la campaña, sin pasar por la ruta de la ficha.
  await share();
  db.pragma('foreign_keys = ON');
  db.prepare('DELETE FROM campaigns WHERE id = ?').run(campaignId);
  assert.deepEqual((await as.duena('GET', url(id))).body.shared, { answers: [], languages: [], tools: [], strengths: [] });
}));

test('rechaza lo que no vale y no comparte borradores ni copias de ensayo', () => setup(async ({ db, as, id, campaignId }) => {
  assert.equal((await as.duena('PUT', url(id), { answers: { otra: 'x' } })).status, 400);
  assert.equal((await as.duena('PUT', url(id), { answers: { deudas: 'x'.repeat(601) } })).status, 400);
  assert.equal((await as.duena('PUT', url(id), { answers: { deudas: 7 } })).status, 400);
  assert.equal((await as.duena('PUT', url(id), { shared: { notas: ['x'] } })).status, 400);
  assert.equal((await as.duena('PUT', url(id), { shared: { languages: 'todos' } })).status, 400);
  const own = (await as.duena('PUT', url(id), { answers, shared: { answers: ['deudas'], languages: ['klingon', 'draconic'] } })).body;
  assert.deepEqual(own.shared.languages, ['draconic'], 'no se comparte por adelantado lo que la ficha no tiene');

  // En borrador no sale nada, aunque ya esté marcado.
  without((await as.companera('GET', `/characters/${id}`)).body, PRIVATE);
  assert.deepEqual((await as.companera('GET', `/campaigns/${campaignId}/hoja-de-grupo`)).body.characters, []);

  // La copia de un ensayo no arrastra respuestas.
  await as.duena('PUT', `/characters/${id}`, { status: 'complete' });
  const { campaign } = (await as.duena('POST', '/campaigns', { campaignType: 'campana', name: 'Propia', start: 'blanco' })).body;
  const rehearsal = await as.duena('POST', `/campaigns/${campaign.id}/ensayo`, { characterId: id });
  assert.ok(rehearsal.status < 300, JSON.stringify(rehearsal.body));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM characters WHERE rehearsal = 1').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM character_presentations').get().n, 1);

  await as.duena('DELETE', `/characters/${id}`);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM character_presentations').get().n, 0);
}));

test('los idiomas elegidos por especie y trasfondo también se pueden compartir', () => setup(async ({ as, id, campaignId }) => {
  await as.duena('PUT', `/characters/${id}`, { status: 'complete' });
  const { character } = (await as.duena('GET', `/characters/${id}`)).body;
  await as.duena('PUT', `/characters/${id}`, { wizard_data: {
    ...character.wizard_data, raceLanguageChoice: 'dwarvish', background: { index: 'propio', extras: ['giant', 'thieves-tools', null] },
  } });
  const { options } = (await as.duena('GET', url(id))).body;
  assert.deepEqual(options.languages.map(({ name }) => name), ['Común', 'Élfico', 'Enano', 'Gigante', 'Dracónico']);
  assert.deepEqual(options.tools.map(({ name }) => name), ['Herramientas de ladrón'], 'una herramienta no pasa por idioma');

  const shown = async () => (await as.companera('GET', `/campaigns/${campaignId}/hoja-de-grupo`)).body.characters[0].languages;
  assert.deepEqual(await shown(), [], 'siguen naciendo privados');
  await as.duena('PUT', url(id), { shared: { languages: ['giant'] } });
  assert.deepEqual(await shown(), ['Gigante']);
}));
