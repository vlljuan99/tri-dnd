// Privacidad y reconexión de extremo a extremo con DOS navegadores: el del DM y
// el del jugador, en una mesa con tablero. Es el reflejo, en el cliente real, de
// lo que sockets.privacy.integration.test.js prueba a nivel de socket.
//
// Lo oculto se comprueba dos veces: que no se pinta y que ni siquiera llega al
// navegador del jugador (tráfico de Socket.io).
import { test, expect } from '@playwright/test';
import {
  uniqueUser,
  registerInContext,
  createSkirmish,
  joinCampaign,
  sessionCookie,
  openDmSocket,
  emitRoll,
  vigilarConexion,
} from './helpers.js';

function tirada(label, natural) {
  return {
    uid: `e2e-${label}`,
    label,
    formula: '1d20',
    groups: [{ die: 'd20', sides: 20, results: [{ rolls: [natural], kept: natural }] }],
    modifier: 0,
    advantage: 'none',
    total: natural,
    crit: false,
    fumble: false,
  };
}

const registro = (page) => page.getByLabel('Registro de la partida');

/** Abre (o recarga) la mesa con el diario desplegado y ambos dentro de la sala. */
async function abrirDiario(page, campaignId) {
  await page.goto(`/campanas/${campaignId}`);
  await page.getByRole('button', { name: /^Abrir mesa/ }).filter({ visible: true }).first().click({ timeout: 30_000 });
  await expect(registro(page)).toBeVisible();
}

async function esperarAmbosEnLaMesa(...pages) {
  for (const page of pages) {
    await expect(page.getByRole('button', { name: 'Mesa (2)', exact: true })).toBeVisible({ timeout: 15_000 });
  }
}

async function conMesa(browser, prueba) {
  // Ventana pequeña: son dos tableros 3D a la vez, dibujados por software en CI.
  const opciones = { viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' };
  const dmContext = await browser.newContext(opciones);
  const playerContext = await browser.newContext(opciones);
  let socket;
  try {
    const conexion = await vigilarConexion(playerContext);
    await registerInContext(dmContext, { username: uniqueUser('dm'), displayName: 'DM E2E' });
    const { id: campaignId, inviteCode } = await createSkirmish(dmContext);
    await registerInContext(playerContext, { username: uniqueUser('jugador'), displayName: 'Jugador E2E' });
    await joinCampaign(playerContext, inviteCode);
    socket = await openDmSocket(await sessionCookie(dmContext), campaignId);

    const dmPage = await dmContext.newPage();
    const playerPage = await playerContext.newPage();
    await abrirDiario(dmPage, campaignId);
    await abrirDiario(playerPage, campaignId);
    await esperarAmbosEnLaMesa(dmPage, playerPage);

    await prueba({ campaignId, dmContext, playerContext, dmPage, playerPage, socket, conexion });
  } finally {
    socket?.close();
    await dmContext.close();
    await playerContext.close();
  }
}

test('una tirada oculta del DM no llega al navegador del jugador', async ({ browser }) => {
  test.setTimeout(120_000);
  await conMesa(browser, async ({ campaignId, dmPage, playerPage, socket, conexion }) => {
    // La oculta sale antes: cuando se ve la pública, la oculta ya habría llegado.
    await emitRoll(socket, campaignId, tirada('TIRADA-OCULTA-DM', 17), true);
    await emitRoll(socket, campaignId, tirada('TIRADA-CENTINELA', 9), false);

    await expect(registro(dmPage).getByText('TIRADA-CENTINELA')).toBeVisible({ timeout: 15_000 });
    await expect(registro(dmPage).getByText('TIRADA-OCULTA-DM')).toBeVisible();
    await expect(registro(playerPage).getByText('TIRADA-CENTINELA')).toBeVisible({ timeout: 15_000 });
    await expect(playerPage.getByText('TIRADA-OCULTA-DM')).toHaveCount(0);

    const trafico = await conexion.trafico();
    expect(trafico).toContain('TIRADA-CENTINELA');
    expect(trafico).not.toContain('TIRADA-OCULTA-DM');
  });
});

test('el DM alterna entre tirada oculta y pública desde el tirador', async ({ browser }) => {
  test.setTimeout(120_000);
  await conMesa(browser, async ({ campaignId, dmPage, playerPage, conexion }) => {
    // Las tiradas del tirador no llevan nombre: cada una usa un dado distinto.
    const linea = (page, dado) => registro(page).getByText(`1${dado}`, { exact: true }).locator('..');
    const casilla = dmPage.getByLabel('Tirada oculta (solo la ves tú)');

    await dmPage.getByRole('button', { name: /Tirador de dados/ }).click();
    for (const [dado, oculta] of [['d12', true], ['d20', false], ['d10', true]]) {
      await dmPage.getByRole('button', { name: 'Limpiar', exact: true }).click();
      await dmPage.getByRole('button', { name: `Añadir ${dado}`, exact: true }).click();
      await casilla.setChecked(oculta);
      await dmPage.getByRole('button', { name: 'Tirar', exact: true }).click();
      await expect(linea(dmPage, dado)).toHaveCount(1, { timeout: 15_000 });
    }

    const comprobar = async () => {
      await expect(linea(playerPage, 'd20')).toHaveCount(1, { timeout: 15_000 });
      await expect(linea(dmPage, 'd20')).toHaveCount(1);
      await expect(linea(dmPage, 'd20')).not.toContainText('oculta');
      for (const dado of ['d12', 'd10']) {
        await expect(linea(dmPage, dado)).toHaveCount(1);
        await expect(linea(dmPage, dado)).toContainText('oculta');
        await expect(playerPage.getByText(`1${dado}`, { exact: true })).toHaveCount(0);
      }
      const trafico = await conexion.trafico();
      expect(trafico).toContain('"1d20"');
      expect(trafico).not.toContain('"1d12"');
      expect(trafico).not.toContain('"1d10"');
    };
    await comprobar();

    // Al recargar, el historial lo sirve room:join: el filtro es otro.
    await abrirDiario(dmPage, campaignId);
    await abrirDiario(playerPage, campaignId);
    await comprobar();
  });
});

test('la mesa se recupera sola tras una reconexión del jugador', async ({ browser }) => {
  test.setTimeout(120_000);
  await conMesa(browser, async ({ campaignId, dmContext, playerContext, playerPage, socket, conexion }) => {
    const emitir = async (evento, datos) => {
      const respuesta = await socket.timeout(5000).emitWithAck(evento, { campaignId, ...datos });
      expect(respuesta.error, evento).toBeUndefined();
    };
    const turno = playerPage.locator('.hud-order [aria-current="true"]');
    const mensaje = (texto) => registro(playerPage).getByText(texto, { exact: true });

    for (const [name, initiative] of [['Centinela', 19], ['Vigía', 10]]) {
      await emitir('combat:add', { kind: 'enemigo', name, initiative, hpCurrent: 9, hpMax: 9, ac: 13 });
    }
    await emitir('combat:start', { rerollAll: false });
    await emitir('chat:send', { text: 'ANTES-DEL-CORTE' });
    await expect(turno).toHaveAccessibleName(/^Centinela/);
    await expect(mensaje('ANTES-DEL-CORTE')).toHaveCount(1);
    // Si la página se recargase, la prueba no diría nada de la reconexión.
    await playerPage.evaluate(() => { window.sinRecargar = true; });

    // El servidor confirma la caída al sacar al jugador de la sala.
    const presentes = [];
    socket.on('room:members', (miembros) => presentes.push(miembros.map((miembro) => miembro.name)));
    await conexion.cortar();
    await expect.poll(() => presentes.at(-1)).toEqual(['DM E2E']);

    await emitir('combat:next');
    await emitir('chat:send', { text: 'DURANTE-EL-CORTE' });
    await emitRoll(socket, campaignId, tirada('OCULTA-DURANTE-EL-CORTE', 17), true);
    const { map } = await (await dmContext.request.get(`/api/campaigns/${campaignId}/mapa-activo`)).json();
    const sala = map.floors[0].rooms[0];
    const base = `/api/campaigns/${campaignId}/mapas/${map.id}/salas/${sala.id}`;
    expect((await dmContext.request.patch(base, { data: { notes: 'NOTA-PRIVADA-DM' } })).ok()).toBe(true);
    expect((await dmContext.request.post(`${base}/fichas`, {
      data: { kind: 'objeto', name: 'Cofre nuevo', x: sala.x + 1, y: sala.y + 1 },
    })).ok()).toBe(true);

    // Sin conexión no se ha enterado de nada.
    await expect(turno).toHaveAccessibleName(/^Centinela/);

    const tablero = playerContext.waitForEvent('response', (respuesta) => respuesta.url().endsWith('/mapa-activo') && respuesta.ok());
    conexion.restablecer();
    await expect(turno).toHaveAccessibleName(/^Vigía/, { timeout: 15_000 });
    const mapaRecibido = await (await tablero).text();
    expect(mapaRecibido).toContain('Cofre nuevo');
    expect(mapaRecibido).not.toContain('NOTA-PRIVADA-DM');

    // El chat en vivo sigue y nada falta ni se repite.
    await emitir('chat:send', { text: 'DESPUES-DEL-CORTE' });
    await expect(mensaje('DESPUES-DEL-CORTE')).toHaveCount(1);
    await expect(mensaje('DURANTE-EL-CORTE')).toHaveCount(1);
    await expect(mensaje('ANTES-DEL-CORTE')).toHaveCount(1);
    await expect(playerPage.getByText('OCULTA-DURANTE-EL-CORTE')).toHaveCount(0);

    const trafico = await conexion.trafico();
    expect(trafico).toContain('DESPUES-DEL-CORTE');
    expect(trafico).not.toContain('OCULTA-DURANTE-EL-CORTE');
    expect(trafico).not.toContain('NOTA-PRIVADA-DM');
    expect(await playerPage.evaluate(() => window.sinRecargar)).toBe(true);
  });
});
