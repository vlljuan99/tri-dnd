// Magia inicial (#60): mago, clérigo y bardo al mismo nivel, cada uno con sus
// límites y su lista. Lo decide el servidor, diga lo que diga la petición.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, registerUser, startTestServer } from './helpers/liveServer.js';
import { seedCreatorSrd } from './helpers/creatorSrd.js';

const abilities = { str: 10, dex: 10, con: 10, int: 14, wis: 14, cha: 14 };
const CLASSES = {
  wizard: { cantrips: ['fire-bolt', 'light', 'mage-hand'], extra: 'mending', spells: ['magic-missile', 'shield', 'sleep', 'alarm', 'jump', 'grease'], more: 'identify', other: 'cure-wounds' },
  cleric: { cantrips: ['sacred-flame', 'light', 'guidance'], extra: 'mending', spells: ['cure-wounds', 'bless', 'bane'], more: 'command', other: 'magic-missile' },
  bard: { cantrips: ['vicious-mockery', 'light'], extra: 'mending', spells: ['cure-wounds', 'sleep', 'heroism', 'bane'], more: 'identify', other: 'bless' },
};

test('cada clase termina con su magia y ninguna con la de otra', { timeout: 60000 }, async () => {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    seedCreatorSrd(db, new URL('./helpers/creatorSrd.json', import.meta.url));
    db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('spells', 't-tardio', 'Tardío', ?)")
      .run(JSON.stringify({ index: 't-tardio', level: 2, classes: Object.keys(CLASSES).map((index) => ({ index })) }));
    const cookie = await registerUser(server.baseUrl, { username: 'jugadora' });
    const call = (method, url, body) => apiFetch(server.baseUrl, cookie, method, `/api${url}`, body);
    const finish = async (classIndex, known, prepared = []) => {
      const { id } = (await call('POST', '/characters', { name: 'Ada' })).body.character;
      const { status, body } = await call('PUT', `/characters/${id}`, {
        class_index: classIndex, race_index: 'human', abilities, status: 'complete',
        spells: { known: known.map((index) => ({ index, name: index, level: 0 })), prepared },
      });
      return { status, error: body.error, character: body.character };
    };
    for (const [classIndex, { cantrips, extra, spells, more, other }] of Object.entries(CLASSES)) {
      const all = [...cantrips, ...spells];
      const reject = async (known, reason, prepared) => {
        const { status, error } = await finish(classIndex, known, prepared);
        assert.equal(status, 400, `${classIndex}: ${reason}`);
        assert.match(error, reason, classIndex);
      };
      await reject([...all, extra], new RegExp(`elige ${cantrips.length} trucos`));
      await reject([...all, more], new RegExp(`elige ${spells.length} conjuros`));
      await reject([...all.slice(0, -1), other], /no está en la lista de tu clase/);
      await reject([...all.slice(0, -1), 't-tardio'], /todavía no alcanzas/);
      await reject([...all.slice(0, -1), all[0]], /elegido dos veces/);
      const done = await finish(classIndex, all, spells.slice(0, 3));
      assert.equal(done.status, 200, done.error);
      assert.equal(done.character.spells.known.length, all.length);
    }
    const { cantrips, spells } = CLASSES.wizard;
    const tooMany = await finish('wizard', [...cantrips, ...spells], spells.slice(0, 4));
    assert.match(tooMany.error, /Puedes preparar 3/);
    assert.match((await finish('fighter', ['light'])).error, /no lanza conjuros/);

    const { results } = (await call('GET', '/srd/spells?class=bard&maxLevel=1')).body;
    const sleep = results.find(({ index }) => index === 'sleep');
    assert.deepEqual(sleep.meta.components, ['V', 'S', 'M']);
    assert.equal(results.find(({ index }) => index === 'feather-fall').meta.hasDamage, false, 'una lista de daño vacía no es daño');
    assert.equal(results.find(({ index }) => index === 'vicious-mockery').meta.hasDamage, true);
    assert.equal(results.find(({ index }) => index === 'heroism').meta.concentration, true);
  } finally {
    db.close();
    await server.stop();
  }
});
