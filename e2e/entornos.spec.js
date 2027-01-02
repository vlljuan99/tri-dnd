import { test, expect } from '@playwright/test';
import { createSkirmish, registerInContext, uniqueUser } from './helpers.js';
import { getSkirmishPreset } from '../server/src/services/skirmishPresets.js';

// Comparativa voluntaria en un navegador con WebGL. Se muestran todas las salas
// para revisar el arte del DM sin depender del SRD o de una campaña guardada.
function scene(id) {
  const map = structuredClone(getSkirmishPreset(id).map);
  map.id = 1;
  if (id === 'paso-del-cuervo') map.landscape = 'desfiladero';
  map.tokens = [];
  let roomId = 0;
  for (const [i, floor] of map.floors.entries()) {
    floor.id = i + 1;
    for (const room of floor.rooms) {
      room.id = ++roomId;
      room.revealed = true;
      room.disabledCells ??= [];
      for (const t of room.tokens ?? []) {
        if (!t.hidden) map.tokens.push({ ...t, hasLoot: Boolean(t.loot?.length),
          x: t.x + room.x, y: t.y + room.y, roomId, id: map.tokens.length + 1 });
      }
    }
  }
  map.doors = (map.doors ?? []).map((d,i) => ({ ...d, id:i+1,
    fromRoomId: map.floors[d.from[0]].rooms[d.from[1]].id,
    toRoomId: map.floors[d.to[0]].rooms[d.to[1]].id }));
  return map;
}

if (process.env.TRIDND_BENCH) {
  test.use({ launchOptions: { args: ['--enable-gpu'] } });
  test('Cuatro entornos y vista del editor', async ({ context, page }) => {
    test.setTimeout(150000);
    await registerInContext(context, { username: uniqueUser('arte'), displayName: 'Nara' });
    const { id } = await createSkirmish(context);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && /Shader Error|THREE.WebGL/.test(m.text())) errors.push(m.text()); });
    let map;
    await page.route('**/mapa-activo*', route => route.fulfill({ json: { map } }));
    for (const key of ['paso-del-cuervo','cripta-anegada','puente-igneo','primordial']) {
      map = scene(key);
      await page.goto('/campanas/' + id);
      await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15000 });
      await expect(page.getByText('Preparando el tablero')).toHaveCount(0, { timeout: 15000 });
      await page.waitForTimeout(2100);
      expect(errors).toEqual([]);
      await page.screenshot({ quality: 92, path: test.info().outputPath(key + '.jpg') });
    }
    if (process.env.TRIDND_BENCH === 'base') return;

    // Muestra sin ilustración. La misma pieza, con y sin interacción, a
    // ambos lados del pasillo. El escenario simula la respuesta del mapa.
    const room = { id: 1, name: 'Armería', width: 13, height: 9, x: 0, y: 0, revealed: true,
      disabledCells: [], floorMaterial: 'madera', lightCells: [[1,1],[6,4],[11,1],[4,7],[9,7]],
      wallEdges: Array.from({ length: 13 }, (_,c) => [c,0,'n']) };
    const catalogue = ['Carro volcado','Cofre','Sarcófago','Caja','Barril','Yunque',
      'Armario','Mesa','Silla','Tienda','Árbol','Columna','Ruina','Escombros','Restos de batalla'];
    map = { id: 1, name: 'Castillo', gridSize: 1, floors: [{ id: 1, name: 'Patio', rooms: [room] }],
      tokens: catalogue.map((name,i) => ({ id: i+1, roomId: 1, kind: 'objeto', name,
        x: i%5*2+2, y: 2+Math.floor(i/5)*2, hasLoot: i < 5 })),
      scenery: ['carro','cofre','sarcofago','caja','barril'].map((model,i) =>
        ({ roomId: 1, model, col: i*2+2, row: 8 })) };
    await page.goto('/campanas/' + id);
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Preparando el tablero')).toHaveCount(0, { timeout: 15000 });
    await page.waitForTimeout(1400);
    expect(errors).toEqual([]);
    await page.screenshot({ quality: 92, path: test.info().outputPath('objetos.jpg') });

    map = scene('cripta-anegada');
    for (const room of map.floors[0].rooms) room.backgroundUrl = null;
    map.scenery = [{ roomId: 1, col: 3, row: 3, model: 'cofre' }];
    await page.route('**/mapas', route => route.fulfill({ json: { maps: [map] } }));
    await page.route('**/mapas/1', route => route.fulfill({ json: { map } }));
    await page.goto('/campanas/' + id + '/editor');
    await page.getByRole('button', { name: 'Vista 3D' }).click({ timeout: 10000 });
    const panel = page.getByRole('dialog', { name: 'Vista previa 3D' });
    await expect(panel.locator('canvas')).toBeVisible();
    await expect(panel.getByText('Preparando el tablero')).toHaveCount(0);
    await panel.getByText('Ocultar rejilla').click();
    await panel.getByText('Girar').click();
    await page.waitForTimeout(1500);
    expect(errors).toEqual([]);
    await page.screenshot({ quality: 92, path: test.info().outputPath('editor.jpg') });
    await panel.getByText('Volver al plano').click();
    await expect(panel).toHaveCount(0);
  });
}
