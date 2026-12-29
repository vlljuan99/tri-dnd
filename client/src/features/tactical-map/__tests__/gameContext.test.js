import test from 'node:test';
import assert from 'node:assert/strict';
import { announcesTurn, initialCampaignScreen, isDiceContext } from '../../../lib/gameContext.js';

test('muestra el tirador en la mesa y en la ficha de personaje', () => {
  assert.equal(isDiceContext('/campanas/12'), true);
  assert.equal(isDiceContext('/campanas/12/'), true);
  assert.equal(isDiceContext('/personajes/7'), true);
});

test('oculta el tirador durante la preparación y la consulta', () => {
  const preparationRoutes = [
    '/',
    '/campanas/crear',
    '/campanas/escenarios',
    '/campanas/escaramuzas',
    '/campanas/donde-juego',
    '/campanas/12/taller',
    '/campanas/12/taller/mapas',
    '/campanas/12/archivo',
    '/campanas/12/mundo',
    '/campanas/12/editor',
    '/personajes',
    '/personajes/7/asistente',
    '/biblioteca',
    '/compendio',
  ];

  for (const pathname of preparationRoutes) {
    assert.equal(isDiceContext(pathname), false, pathname);
  }
});

test('la mesa entra directamente al contenido jugable, nunca al campamento', () => {
  assert.equal(initialCampaignScreen({ hasWorldMap: false }), 'board');
  assert.equal(
    initialCampaignScreen({
      hasWorldMap: true,
      currentLocationId: 3,
      currentLocation: { id: 3, kind: 'campamento', mapId: 9 },
    }),
    'board'
  );
  assert.equal(
    initialCampaignScreen({
      hasWorldMap: true,
      currentLocationId: 3,
      currentLocation: { id: 3, kind: 'campamento', mapId: null },
    }),
    'world'
  );
  assert.equal(initialCampaignScreen({ hasWorldMap: true, currentLocationId: null }), 'world');
});

test('la cabecera solo anuncia turno con sesión abierta y un enemigo en pie', () => {
  const combat = {
    active: true,
    turnId: 1,
    combatants: [{ id: 1, kind: 'pj' }, { id: 2, kind: 'enemigo', healthLabel: 'ileso' }],
  };
  assert.equal(announcesTurn({ combat, isLive: true }), true);
  assert.equal(announcesTurn({ combat, isSolo: true }), true);
  assert.equal(announcesTurn({ combat, isLive: false }), false);
  assert.equal(announcesTurn({ combat: { ...combat, turnId: null }, isLive: true }), false);
  assert.equal(announcesTurn({ combat: { ...combat, active: false }, isLive: true }), false);
  assert.equal(announcesTurn({ combat: { ...combat, combatants: [{ id: 1, kind: 'pj' }] }, isLive: true }), false);
  // El jugador lo sabe por la etiqueta; el DM, por los PG
  for (const fallen of [{ healthLabel: 'caído' }, { hpCurrent: 0 }]) {
    const combatants = [{ id: 1, kind: 'pj' }, { id: 2, kind: 'enemigo', ...fallen }];
    assert.equal(announcesTurn({ combat: { ...combat, combatants }, isLive: true }), false);
  }
});
