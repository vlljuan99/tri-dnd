import { expect, test } from '@playwright/test';
import { createSkirmish, registerInContext, uniqueUser } from './helpers.js';

// Lectura del esqueleto real mediante el observador de desarrollo de Three.
// No hace falta exponer datos del juego ni modificar los materiales.
async function observeFigure(page) {
  await page.addInitScript(()=>{
    const scenes=[];
    window.__THREE_DEVTOOLS__=new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe',({detail})=>{
      if (detail.isScene) scenes.push(detail);
    });
    window.figurePose=()=>{
      let result=null;
      for (const scene of scenes) scene.traverse(node=>{
        if (!node.isSkinnedMesh || !node.parent || !node.skeleton.getBoneByName('eye1')) return;
        const bone=name=>node.skeleton.getBoneByName(name);
        result={id:node.uuid,knee:bone('knee1').rotation.x,breath:bone('torso').scale.y,
          guard:bone('arm-1').rotation.x,eye:bone('eye1').scale.y};
      });
      return result;
    };
  });
  return ()=>page.evaluate(()=>window.figurePose());
}

test('la demostración del Salón se interrumpe por teclado y respeta movimiento reducido en móvil',async ({page,context})=>{
  test.setTimeout(60000);
  const pose=await observeFigure(page);
  await registerInContext(context,{username:uniqueUser('pose')});
  const made=await context.request.post('/api/characters',{data:{name:'Mara'}});
  expect(made.ok()).toBe(true);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/personajes');
  const animate=page.getByRole('button',{name:'Animar',exact:true});
  await expect.poll(pose,{timeout:15000}).not.toBeNull();
  const initial=await pose();
  await expect.poll(async()=>(await pose()).breath).not.toEqual(initial.breath);
  await animate.press('Enter');
  const stop=page.getByRole('button',{name:'Detener',exact:true});
  await expect(stop).toBeInViewport();
  await stop.press('Enter');
  await animate.press('Enter');
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(animate).toHaveCount(0);
  await expect(stop).toHaveCount(0);
  await expect.poll(pose).toEqual({id:initial.id,knee:0,breath:1,guard:0,eye:1});
  await page.getByRole('button',{name:'Girar a la izquierda'}).press('Enter');
  expect(await pose()).toEqual({id:initial.id,knee:0,breath:1,guard:0,eye:1});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect(animate).toBeVisible();
  await expect.poll(async()=>(await pose()).breath).not.toBe(1);
});

test('la mesa recupera la figura tras una caída y no repite la transición al reconectar',async ({page,context})=>{
  test.setTimeout(240000);
  // La caída dura un segundo, pero un equipo sin tarjeta gráfica la pinta con mucho retraso.
  const slow={timeout:45000};
  const pose=await observeFigure(page);
  await registerInContext(context,{username:uniqueUser('revive')});
  const {id}=await createSkirmish(context);
  const map={
    id:1,name:'Patio',gridSize:1,
    floors:[{id:1,name:'Planta',rooms:[{id:1,name:'Patio',width:8,height:8,x:0,y:0,disabledCells:[]}]}],
    characterTokens:[{characterId:1,roomId:1,x:4,y:3,hp:10,hpMax:10,name:'Mara',
      miniature:{style:'fighter',race:'human',primary:'sword'}}],tokens:[],
  };
  await page.route('**/mapa-activo*',route=>route.fulfill({json:{map}}));
  let transport;
  await page.routeWebSocket(/\/socket\.io\//,ws=>{
    ws.connectToServer();
    transport=ws;
  });
  await page.goto('/campanas/'+id);
  await expect.poll(pose,slow).not.toBeNull();
  await expect.poll(()=>Boolean(transport)).toBe(true);
  // Solo el navegador de esta prueba recibe los estados sintéticos. Al
  // reconectar, el servidor devuelve su estado inicial, con el PJ en pie.
  const health=hpCurrent=>transport.send('42'+JSON.stringify(['combat:state',{
    active:false,round:0,turnId:null,combatants:[{id:1,characterId:1,kind:'pj',name:'Mara',hpCurrent,hpMax:10,conditions:[]}],
  }]));
  health(0);
  await expect.poll(pose,slow).toBeNull();
  health(10);
  await expect.poll(async()=>(await pose())?.knee,slow).toBe(0);
  const before=await pose();
  health(0);
  await expect.poll(pose,slow).toBeNull();
  const original=transport;
  await original.close();
  await expect.poll(()=>transport!==original,slow).toBe(true);
  await expect.poll(pose,slow).not.toBeNull();
  const after=await pose();
  expect(after.id).not.toBe(before.id);
  expect(after.knee).toBe(0);
});
