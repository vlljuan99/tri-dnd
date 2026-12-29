import test from 'node:test';
import assert from 'node:assert/strict';
import { stepsForCampaign } from '../steps.js';

const ids = (campaign) => stepsForCampaign(campaign).map((step) => step.id);

test('la guía pone delante lo imprescindible y no quita ningún paso', () => {
  assert.deepEqual(ids({ campaignType: 'campana' }), ['identidad', 'lore', 'reparto', 'atlas', 'eventos', 'jugadores']);
  assert.deepEqual(ids({ campaignType: 'campana', guided: true }), ['identidad', 'atlas', 'jugadores', 'lore', 'reparto', 'eventos']);
  assert.deepEqual(ids({ campaignType: 'escaramuza', guided: true }), ['identidad', 'mapas', 'jugadores', 'reparto', 'eventos']);
});
