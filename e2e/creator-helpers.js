// Creador con un recorte real del SRD en la base de E2E, que nace sin compendio.
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect } from '@playwright/test';
import { seedCreatorSrd } from '../server/src/services/__tests__/helpers/creatorSrd.js';
import { WIZARD_FLOW_VERSION } from '../client/src/lib/wizard.js';
import { E2E_DATA_DIR, registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');

/** Siembra el compendio y devuelve cómo retirarlo, para no afectar a otras pruebas. */
export function useCreatorSrd() {
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { timeout: 10_000 });
  const remove = seedCreatorSrd(db, path.resolve('server/src/services/__tests__/helpers/creatorSrd.json'));
  return () => { remove(); db.close(); };
}

export const STEP = { especie: 1, clase: 2, competencias: 4, conjuros: 6, resumen: 8 };
const base = { str: 15, dex: 13, con: 14, int: 12, wis: 10, cha: 8 };

/** Borrador ya avanzado hasta `step`. */
export async function createDraft(context, step, { wizard_data: wizardData, ...fields } = {}) {
  await registerInContext(context, { username: uniqueUser('forja') });
  const { character } = await (await context.request.post('/api/characters', { data: { kind: 'pj' } })).json();
  const url = `/api/characters/${character.id}`;
  const saved = await context.request.put(url, { data: {
    name: 'Brunilda', race_index: 'human', abilities: base, wizard_step: step,
    wizard_data: { flowVersion: WIZARD_FLOW_VERSION, abilityMethod: 'array', baseAbilities: base, raceLanguageChoice: 'elvish', spellsFor: fields.class_index, ...wizardData },
    ...fields,
  } });
  expect(saved.ok(), await saved.text()).toBe(true);
  return {
    page: `/personajes/${character.id}/asistente`,
    sheet: `/personajes/${character.id}`,
    read: async () => (await (await context.request.get(url)).json()).character,
    put: (data) => context.request.put(url, { data }),
  };
}

export const fitsWidth = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
export const shot = (page, name) => process.env.CREADOR_SHOTS && page.screenshot({ path: `${process.env.CREADOR_SHOTS}/${name}.png`, fullPage: true });
