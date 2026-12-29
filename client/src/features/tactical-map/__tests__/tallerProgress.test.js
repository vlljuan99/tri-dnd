import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeReadiness,
  computeStatuses,
} from '../../taller/hooks/useTallerProgress.js';
import { stepsForCampaign } from '../../taller/steps.js';

function progressData(overrides = {}) {
  return {
    campaign: { status: 'complete', description: '', lore: '', objectives: [] },
    members: [],
    world: { maps: [] },
    gestion: { characters: [], library: { objetos: [], hechizos: [] } },
    maps: [],
    archive: { nodes: [] },
    eventos: { links: [] },
    ...overrides,
  };
}

test('el Atlas está completo cuando hay un lugar donde jugar', () => {
  const status = (locations, extra) =>
    computeStatuses(progressData({ world: { maps: [{ id: 1, imageUrl: null, locations }] }, ...extra })).atlas;
  assert.equal(status([]), 'empty');
  assert.equal(status([], { maps: [{ id: 2 }] }), 'started');
  assert.equal(status([{ id: 8, name: 'Puerto', mapId: null }]), 'started');
  assert.equal(status([{ id: 8, name: 'Puerto', mapId: 2 }]), 'done');
});

test('Mapas solo está completo cuando uno se ha llevado a la mesa', () => {
  assert.equal(
    computeStatuses(progressData({ maps: [{ id: 2, isActive: false }] })).mapas,
    'started'
  );
  assert.equal(
    computeStatuses(progressData({ maps: [{ id: 2, isActive: true }] })).mapas,
    'done'
  );
});

test('los pasos admiten estado vacío, empezado y completo', () => {
  const empty = computeStatuses(
    progressData({ campaign: { status: 'draft', description: '', lore: '', objectives: [] } })
  );
  assert.equal(empty.identidad, 'empty');

  const started = computeStatuses(
    progressData({
      campaign: { status: 'draft', description: 'Una idea inicial', lore: '', objectives: [] },
    })
  );
  assert.equal(started.identidad, 'started');
  assert.equal(progressData().campaign.status, 'complete');
  assert.equal(computeStatuses(progressData()).identidad, 'done');
});

test('una campaña pide un lugar de inicio, tenga tablero o no', () => {
  const members = [{ id: 2, role: 'jugador' }];
  const world = (extra, locations = [{ id: 8, name: 'Puerto', mapId: null }]) => ({
    rootMapId: 1, currentMapId: 1, currentLocationId: null, maps: [{ id: 1, locations }], ...extra,
  });
  const labels = (data) => computeReadiness({ members, maps: [{ id: 4, isActive: true }], ...data }).missing.map((item) => item.label);
  assert.match(labels({ world: world({}, []) })[0], /crea en el Atlas/);
  // Un tablero activo no basta: la mesa se abriría en el mapa del mundo
  assert.match(labels({ world: world({}) })[0], /elige en el Atlas/);
  const ready = computeReadiness({ members, maps: [], world: world({ currentLocationId: 8 }) });
  assert.equal(ready.ready, true);
  assert.equal(ready.start.name, 'Puerto');
  assert.deepEqual(labels({ world: world({ currentMapId: 3 }) }), []);
});

test('la primera sesión exige simultáneamente dónde jugar y un jugador', () => {
  const missingBoth = computeReadiness({ members: [], maps: [{ id: 4, isActive: false }] });
  assert.equal(missingBoth.ready, false);
  assert.deepEqual(
    missingBoth.missing.map((requirement) => requirement.id),
    ['atlas', 'jugadores']
  );
  const skirmish = computeReadiness({ campaign: { campaignType: 'escaramuza' }, members: [], maps: [] });
  assert.equal(skirmish.missing[0].id, 'mapas');

  const ready = computeReadiness({
    campaign: { campaignType: 'escaramuza' },
    members: [{ id: 1, role: 'dm' }, { id: 2, role: 'jugador' }],
    maps: [{ id: 4, name: 'Cripta', isActive: true }],
  });
  assert.equal(ready.ready, true);
  assert.equal(ready.playerCount, 1);
  assert.equal(ready.activeMap.name, 'Cripta');
  assert.deepEqual(ready.missing, []);
});

test('Eventos no se completa con un evento que no puede saltar', () => {
  const status = (links) => computeStatuses(progressData({ eventos: { links } })).eventos;
  assert.equal(status([]), 'empty');
  assert.equal(status([{ id: 1, canFire: false }]), 'started');
  assert.equal(status([{ id: 1, canFire: false }, { id: 2, canFire: true }]), 'done');
});

test('la campaña junta mundo y tableros en el Atlas; la escaramuza conserva Mapas', () => {
  const ids = (campaignType) => stepsForCampaign({ campaignType }).map((step) => step.id);
  assert.deepEqual(ids('campana'), ['identidad', 'lore', 'reparto', 'atlas', 'eventos', 'jugadores']);
  assert.deepEqual(ids('escaramuza'), ['identidad', 'reparto', 'mapas', 'eventos', 'jugadores']);
});

test('Reparto está completo con una criatura elegida o ya colocada', () => {
  const library = { objetos: [], hechizos: [] };
  const status = (gestion) => computeStatuses(progressData({ gestion: { characters: [], creatures: [], library, ...gestion } })).reparto;
  assert.equal(status({}), 'empty');
  assert.equal(status({ characters: [{ name: 'Suelto', assigned: false, placed: 0 }] }), 'empty');
  assert.equal(status({ creatures: [{ name: 'Esqueleto', assigned: false, placed: 1 }] }), 'done');
  assert.equal(status({ characters: [{ name: 'Regente', assigned: false, placed: 1 }] }), 'done');
});
