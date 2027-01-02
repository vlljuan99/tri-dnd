import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry,
  Euler, Float32BufferAttribute, Matrix4, TorusGeometry, Vector3,
} from 'three';

// Medidas en casillas. Una sola malla por pieza rígida, también para los herrajes.
export function sceneryGeometry(model, empty = false) {
  const positions = [], colors = [];
  const wood = '#814a2b', pine = '#af784d', dark = '#492c23', iron = '#53606a';
  const brass = '#efb950', stone = '#91877c', edge = '#c5b495', coal = '#27232a';
  const add = (geometry, color, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const tint = new Color(color);
    const matrix = new Matrix4().makeRotationFromEuler(new Euler(rx, ry, rz)).setPosition(x, y, z);
    const point = new Vector3();
    const { index, attributes } = geometry;
    for (let i = 0; i < (index ?? attributes.position).count; i++) {
      point.fromBufferAttribute(attributes.position, index ? index.getX(i) : i).applyMatrix4(matrix);
      positions.push(point.x, point.y, point.z);
      colors.push(tint.r, tint.g, tint.b);
    }
    geometry.dispose();
  };
  const box = (color, w, h, d, ...pose) => add(new BoxGeometry(w, h, d), color, ...pose);
  const post = (color, top, base, h, ...pose) => add(new CylinderGeometry(top, base, h, 10), color, ...pose);
  const ring = (color, r, tube, ...pose) => add(new TorusGeometry(r, tube, 5, 24), color, ...pose);
  const sides = [-1, 1];
  if (model === 'estandarte') {
    box(iron,.74,.04,.055,0,.92,0);
    box('#841f33',.53,.61,.038,0,.59,0);
    for (const s of sides) box(brass,.027,.61,.048,.238*s,.59,0);
    box('#841f33',.366,.366,.036,0,.287,0,0,0,Math.PI/4);
    post(brass,.18,.18,.046,0,.61,.048,Math.PI/2);
    post('#344960',.146,.146,.048,0,.61,.064,Math.PI/2);
    box(brass,.11,.11,.032,0,.61,.105,0,0,Math.PI/4);
  } else if (model === 'ventana') {
    box('#7fbad9',.48,.68,.03,0,.55,0);
    for (const s of sides) box(edge,.065,.75,.054,s*.257,.55,.013);
    for (const y of [.19,.89]) box(stone,.66,.08,.105,0,y,.017);
    box(iron,.03,.69,.041,0,.55,.016);
    box(iron,.49,.032,.041,0,.57,.016);
  } else if (model === 'raices') {
    for (let i=0; i<6; i++) {
      const a=i*1.04;
      box(i%2 ? dark : wood,.51,.074,.081,.43*Math.cos(a),.047,-.43*Math.sin(a),0,a,.13);
      box(dark,.23,.043,.05,.704*Math.cos(a),.021,-.704*Math.sin(a),0,a+.39,0);
    }
  } else if (model === 'carro') {
    // Carreta sobre el costado, caja de tablillas, dos varas y una rueda desprendida.
    for (let i = 0; i < 5; i++) {
      box(i % 2 ? pine : wood, .69, .104, .055, -.1, .12 + i * .102, -.1 - i * .037, -.35);
      box(wood, .69, .15, .043, -.1, .045 + i * .032, .31 - i * .104, 1.27);
    }
    for (const s of sides) {
      box(dark, .055, .6, .08, -.1 + s * .27, .33, -.22, -.35);
      box(pine, .055, .12, .51, -.1 + s * .317, .42, -.005, .31);
      box(wood, .61, .055, .06, .34, .1, s * .145, 0, 0, -.2);
    }
    for (const [x,y,z,rx] of [[-.27,.39,.255,-.28],[.29,.073,-.18,1.48]]) {
      ring(iron,.238,.033,x,y,z,rx);
      ring(pine,.205,.026,x,y,z,rx);
      for (let i=0; i<5; i++) box(pine,.4,.026,.031,x,y,z,rx,0,i*Math.PI/5);
      post(brass,.065,.065,.116,x,y,z,rx+Math.PI/2);
    }
    if (!empty) {
      box('#8b3431',.29,.21,.23,.065,.27,.112,.12,-.11,.16);
      box(brass,.04,.22,.24,.065,.27,.112,.12,-.11,.16);
    }
  } else if (model === 'tapa') {
    for (let i=0; i<6; i++) {
      const a = i * Math.PI / 5;
      box(i%2 ? wood : pine,.754,.055,.14,0,.137*Math.sin(a),.25+.21*Math.cos(a),a-Math.PI/2);
      for (const s of sides) box(brass,.06,.065,.148,s*.236,.14*Math.sin(a),.25+.214*Math.cos(a),a-Math.PI/2);
    }
  } else if (['cofre','sarcofago','caja'].includes(model)) {
    const crypt = model === 'sarcofago', chest = model === 'cofre';
    const panel = crypt ? stone : wood, trim = crypt ? edge : chest ? brass : pine;
    box(coal,.69,.08,.42,0,.07,0);
    for (const s of sides) {
      box(panel,.74,.32,.052,0,.18,s*.22);
      box(panel,.054,.32,.4,s*.342,.18,0);
      // El marco rodea la boca. Al abrirlo se ve el fondo, sin una placa
      // maciza de metal que parezca otra tapa o un cofre lleno de oro.
      for (const face of sides) {
        box(trim,.056,.346,.036,s*(chest ? .236 : .333),.18,face*.242);
        box(trim,.76,.036,.048,0,.18+s*.147,face*.231);
        box(trim,.044,.036,.45,face*.356,.18+s*.147,0);
      }
      if (!crypt) for (const y of [.13,.229]) box(dark,.734,.009,.012,0,y,s*.246);
    }
    if (chest) box(empty ? iron : brass,.108,.13,.05,0,.295,.25);
    else if (!empty) {
      box(panel,.76,.07,.5,0,.37,0);
      box(trim,.72,.036,.072,0,.416,0,0,crypt?0:.49);
      if (crypt) box(edge,.065,.046,.33,.13,.416,0);
    }
  } else if (model === 'barril') {
    for (const s of sides) {
      post(wood,.278-s*.032,.278+s*.032,.33,0,.34+s*.165,0);
      post(iron,.276,.276,.055,0,.34+s*.226,0);
    }
    post(iron,.32,.32,.056,0,.34,0);
    post(empty ? coal : pine,.223,.223,.012,0,.673,0);
  } else if (model === 'yunque') {
    box(wood,.49,.25,.49,0,.125,0);
    post(iron,.17,.31,.25,0,.36,0);
    box('#89929c',.56,.16,.34,-.07,.54,0);
    post(iron,.015,.15,.29,.315,.55,0,0,0,-Math.PI/2);
  } else if (['armario','mesa','silla'].includes(model)) {
    const shelf = model === 'armario', chair = model === 'silla';
    const w = chair ? .43 : .75, h = shelf ? .93 : .4;
    for (const s of sides) for (const d of sides)
      box(dark,.07,h,.07,s*(w/2-.05),h/2,d*.19);
    for (let i=0; i<4; i++) box(i%2 ? pine : wood,w,.07,.117,0,h,(i-1.5)*.12);
    if (!empty && model === 'mesa') {
      box('#d7ba81',.31,.016,.26,-.1,h+.047,0,0,.14);
      post(brass,.052,.044,.127,.21,h+.1,.055);
    }
    if (chair || shelf) box(wood,w,.52,.06,0,.65,-.19);
    if (shelf) for (const y of [.12,.4,.68]) {
      box(wood,w,.055,.45,0,y,0);
      if (!empty) for (let i=0; i<5; i++)
        box([iron,'#852820',pine][i%3],.064,.19-(i%2)*.042,.23,i*.079-.189,y+.12,0);
    }
  } else if (model === 'tienda') {
    for (const s of sides) {
      box('#a94432',.81,.045,.88,s*.201,.36,0,0,0,-s*1.03);
      post(pine,.027,.039,.84,0,.42,s*.414);
    }
    box(brass,.077,.064,.92,0,.711,0);
  } else if (model === 'arbol') {
    post(wood,.08,.15,.78,0,.39,0);
    for (let i=0;i<3;i++) post(['#23453d','#386349','#62804c'][i],.02,.52-i*.093,.79,0,.87+i*.31,0);
  } else if (model === 'columna') {
    post(stone,.21,.251,1.1,0,.6,0);
    for (const y of [.09,1.14]) box(edge,.62,.18,.62,0,y,0);
  } else if (model === 'ruina' || model === 'escombros') {
    for (let i=0;i<9;i++) add(new DodecahedronGeometry(.106+i*.011),i%2 ? stone : edge,
      .31*Math.sin(i*4),.1+i*.012,.27*Math.cos(i*4),i,0,i);
    if (model === 'ruina') for (let i=0;i<4;i++) box(i%2 ? stone : edge,.87-i*.132,.18,.35,-i*.06,.102+i*.183,-.128);
  } else if (model === 'batalla') {
    post('#8b3431',.31,.32,.088,0,.136,0,.31);
    ring(iron,.307,.032,0,.177,.01,1.88);
    box(edge,.83,.03,.072,0,.27,0,0,.59);
    box(brass,.044,.063,.24,-.24,.27,.16,0,.59);
  } else if (model === 'trampa') {
    ring(iron,.35,.052,0,.065,0,Math.PI/2);
    post('#b34226',.18,.21,.12,0,.06,0);
    for (let i=0;i<12;i++) post(edge,0,.06,.19,.35*Math.cos(i*.524),.14,.35*Math.sin(i*.524));
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}
