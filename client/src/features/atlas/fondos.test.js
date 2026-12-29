import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WORLD_BACKDROPS } from '../../../../shared/worldBackdrops.mjs';

test('cada fondo ofrecido existe y no carga nada de fuera', () => {
  for (const { id, url } of WORLD_BACKDROPS) {
    const svg = fs.readFileSync(new URL(`../../../public${url}`, import.meta.url), 'utf8');
    assert.match(svg, /^<svg/, id);
    assert.doesNotMatch(svg, /(href|src)="(?!#)|url\((?!#)|<script|NaN|undefined/, id);
  }
});
