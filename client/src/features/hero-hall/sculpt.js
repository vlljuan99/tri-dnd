import {
  Uint16BufferAttribute, BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute,
  Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { sculptBeast, sculptUndead, monsterCrest } from './creatures.js';
import { paintModel, paints } from './palette.js';
import { sculptPrimordial } from './primordial.js';

const leather = '#533427', boot = '#332325', metal = '#8092a1', black = '#221d24', ivory = '#ecd6ac';
const up = new Vector3(0,1,0);
const sides = [-1,1];

// Una sola malla por miniatura. Los colores por vértice simulan tinta en los
// pliegues y pincel seco en los relieves. La semilla fija evita parpadeos.
function workbench(small) {
  const pos = [], normals = [], colors = [], indices = [];
  const skinIndices = [], weights = [];
  const joints = [{ name: 'base', parent: null, pivot: [0,0,0] }];
  let current = 0;
  // Los vértices nacen en la pose de reposo y las piezas rígidas siguen a su hueso.
  function joint(name, parent, pivot) {
    current = joints.findIndex((entry) => entry.name === name);
    if (current < 0) {
      current = joints.length;
      joints.push({ name, parent, pivot });
    }
  }
  let seed = 937;
  const rand = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  const point = new Vector3(), normal = new Vector3(), paint = new Color();
  function add(geometry, center, size, color, rotation = [0,0,0]) {
    const index = pos.length / 3;
    const q = rotation.isQuaternion ? rotation : new Quaternion().setFromEuler(new Euler(...rotation));
    const transform = new Matrix4().compose(new Vector3(...center), q, new Vector3(...size));
    geometry.applyMatrix4(transform);
    paint.set(color);
    for (let i=0; i<geometry.attributes.position.count; i++) {
      point.fromBufferAttribute(geometry.attributes.position,i);
      normal.fromBufferAttribute(geometry.attributes.normal,i);
      if (!Number.isFinite(point.x + point.y + point.z)) throw new Error('Pieza no válida ' + center + ' / ' + size);
      skinIndices.push(current,0,0,0);
      weights.push(1,0,0,0);
      pos.push(point.x,point.y,point.z);
      normals.push(normal.x,normal.y,normal.z);
      const wash = (small ? 1.24 : .75) + normal.y*.29 + rand()*.19;
      const glint = Math.max(0,normal.y-.55)*.17;
      colors.push(paint.r*wash+glint,paint.g*wash+glint*.85,paint.b*wash+glint*.65);
    }
    if (geometry.index) for (const i of geometry.index.array) indices.push(index+i);
    else for (let i=index; i<pos.length/3; i++) indices.push(i);
    geometry.dispose();
  }
  function orb(p, size, color, rot) {
    add(new SphereGeometry(1,small ? 6 : 12,small ? 4 : 8),p,size,color,rot);
  }
  function block(p,size,color,rot) { add(new BoxGeometry(),p,size,color,rot); }
  function rod(a,b,r,s,color,n = small ? 6 : 10) {
    const start = new Vector3(...a), end = new Vector3(...b);
    const delta = end.clone().sub(start);
    const q = new Quaternion().setFromUnitVectors(up,delta.clone().normalize());
    add(new CylinderGeometry(s,r,delta.length(),n),start.lerp(end,.5).toArray(),[1,1,1],color,q);
  }
  function band(y, r, s, height, depth, color) {
    add(new CylinderGeometry(s,r,height,small ? 9 : 18),[0,y,0],[1,1,depth],color);
  }
  function ring(p,r,t,color,rot) {
    add(new TorusGeometry(r,t,small ? 4 : 6,small ? 12 : 32),p,[1,1,1],color,rot);
  }
  function facet(a,b,c,color) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute([...a,...b,...c,...c,...b,...a],3));
    geometry.computeVertexNormals();
    add(geometry,[0,0,0],[1,1,1],color);
  }
  function finish() {
    const g = new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(pos,3));
    g.setAttribute('normal',new Float32BufferAttribute(normals,3));
    g.setAttribute('color',new Float32BufferAttribute(colors,3));
    g.userData.joints = joints;
    g.setAttribute('skinIndex',new Uint16BufferAttribute(skinIndices,4));
    g.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
    g.setIndex(indices);
    g.computeBoundingSphere();
    return g;
  }
  return { joint, facet, orb, block, rod, ring, band, finish, rand, small };
}

function terrain({ band, orb, rod, rand, small }, m) {
  const stone = paints[m.base];
  if (!small) {
    band(-.115,1.12,1.065,.16,1,black);
    band(-.09,1.122,1.11,.03,1,paints[m.trim]);
    band(-.169,1.124,1.119,.022,1,bronzeColor(m));
    for (let i=0;i<32;i++) {
      const t=i*Math.PI/16, x=Math.sin(t), z=Math.cos(t);
      rod([1.088*x,-.133,1.088*z],[1.119*x,-.133,1.119*z],.014,.011,paints[m.trim],5);
    }
  }
  band(-.022,1.06,1.025,.075,1,stone);
  for (let i=0; i<(small ? 10 : 55); i++) {
    const angle = rand()*6.283, distance = .5+rand()*.45;
    const x = Math.cos(angle)*distance, z = Math.sin(angle)*distance;
    const r = .032+rand()*.075;
    orb([x,.014,z],[r,r*.55,r*.85],i%4 ? stone : '#82786b');
    if (!small && i%10 === 1 && m.base !== 'snow') {
      for (let k=-2; k<=2; k++) rod([x,.02,z],[x+k*.031,.13+rand()*.12,z+rand()*.07],.022,0,m.base === 'moss' ? '#859248' : '#b99756',4);
    }
  }
}

function headDetails(tools, m, y) {
  const { orb, rod, band, block, small } = tools;
  const { race, headSize: u, dye, hair, beard } = m;
  const skin = paints[m.skin], hairPaint = paints[m.hairColor], trim = paints[m.trim];
  const p = (x,h,z) => [x*u,y+h*u,z*u];
  const ball = (x,h,z,rx,ry,rz,c,rot) => orb(p(x,h,z), [rx*u,ry*u,rz*u],c,rot);
  const dragon = race === 'dragonborn';
  const hood = m.head === 'hood' || (m.head === 'auto' && ['rogue','ranger','warlock'].includes(m.style));
  const helm = m.head === 'auto' && m.armor === 'Heavy' && !dragon;
  const hat = m.head === 'auto' && !helm && m.style === 'wizard' && !dragon;
  const covered = hood || helm || hat;
  ball(0,0,0,.308,.363,.31,skin);
  ball(0,-.116,.074,.268,.24,.231,skin);
  if (dragon) {
    rod(p(0,-.096,.154),p(0,-.144,.515),.193,.117,skin,6);
    rod(p(0,-.224,.156),p(0,-.242,.49),.126,.073,skin,6);
    for (const s of sides) {
      ball(.06*s,-.113,.505,.018,.016,.02,black);
      rod(p(.15*s,-.212,.297),p(.142*s,-.295,.326),.032,0,ivory);
      rod(p(.223*s,-.067,.14),p(.412*s,.033,-.231),.112,0,skin,5);
    }
    for (let i=0;i<4;i++) rod(p(0,.307-i*.017,.14-.113*i),p(0,.446-i*.019,.066-.12*i),.071,0,skin,5);
  } else {
    ball(0,-.065,.303,.05,.077,.055,skin);
    if (!small) ball(0,-.158,.293,.074,.012,.014,leather);
  }
  for (const s of sides) {
    const ears = { elf:.27, 'half-elf':.16, gnome:.2, 'half-orc':.15, tiefling:.16 };
    if (ears[race]) rod(p(.235*s,-.056,0),p((.28+ears[race])*s,.16,.006),.098,0,skin);
    else if (!dragon) ball(.294*s,-.025,0,.055,.086,.055,skin);
    const eyeY = dragon ? .06 : .008;
    ball(.126*s,eyeY,.282,.052,.025,.02,dragon ? '#ffca44' : black,[0,.36*s,s*.08]);
    if (!small) {
      ball(.126*s,eyeY+.005,.301,.012,.014,.006,dragon ? black : ivory);
      if (!dragon) {
        rod(p(.06*s,.009,.302),p(.18*s,.026,.26),.009,.013,hairPaint);
        ball(.155*s,-.075,.249,.077,.047,.03,new Color(skin).multiplyScalar(.91),[0,.62*s,0]);
      }
    }
    rod(p(.052*s,eyeY+.037,.302),p(.218*s,eyeY+.064,.215),dragon ? .045 : .022,.011,dragon ? skin : hairPaint);
    if (race === 'half-orc') rod(p(.128*s,-.218,.265),p(.11*s,-.105,.34),.043,0,ivory);
    if (dragon || race === 'tiefling') {
      const tip = p(.39*s,.344,-.197);
      rod(p(.195*s,.19,.018),tip,.103,.071,dragon ? ivory : leather);
      rod(tip,p(.331*s,.548,-.309),.069,0,dragon ? ivory : leather);
    }
  }
  if (beard !== 'none' && !dragon) {
    const length = beard === 'long' ? .61 : .33;
    for (let i=-3;i<=3;i++) {
      const t = i/3;
      const a=p(t*.2,-.18,.27-.08*t*t), b=p(t*.144,-.18-length*(1-.41*t*t),.464);
      rod(a,b,.082,.021,hairPaint);
      if (!small) rod([a[0],a[1],a[2]+.073],[b[0],b[1],b[2]+.018],.013,.003,new Color(hairPaint).multiplyScalar(1.47),5);
    }
    for (const s of sides) ball(.088*s,-.144,.309,.115,.038,.05,hairPaint,[0,0,-s*.28]);
    if (beard === 'long') rod(p(0,-.61,.423),p(0,-.67,.44),.127,.108,trim);
  }
  if (!covered && hair !== 'bald' && !dragon) {
    ball(0,.204,-.045,.33,.222,.337,hairPaint);
    for (let i=-3;i<=3;i++) {
      const t=i/3;
      ball(.24*t,.231-.077*t*t,.186-.063*t*t,.096,.134,.093,hairPaint,[0,0,hair === 'mane' ? t*.75 : -.43]);
    }
    if (hair === 'crest') {
      for (let i=0;i<6;i++) ball(0,.355-i*.012,.16-.09*i,.073,.226,.083,hairPaint,[-.5,0,0]);
    }
    if (hair === 'mane' || hair === 'braid') {
      for (const s of sides) {
        ball(.273*s,-.02,-.055,.107,.316,.242,hairPaint);
        if (hair === 'mane') {
          for (let i=0;i<4;i++) {
            const end=p(s*(.29+i*.034),-.87+i*.109,.32-i*.058);
            rod(p(s*.292,.027,.048),end,.091,.047,hairPaint);
            rod(end,p(s*(.23+i*.039),-.99+i*.109,.351-i*.058),.047,0,hairPaint);
          }
          continue;
        }
        for (let i=0;i<6;i++) {
          const braid = hair === 'braid';
          ball(s*(.29+(i%2)*.035),-.17-i*.109,.12+i*.048,braid ? .07 : .112,.116,.076,braid && i === 4 ? trim : hairPaint);
        }
      }
      ball(0,-.072,-.205,.34,.44,.144,hairPaint);
    }
  }
  if (hood || helm) {
    const fabric = helm ? metal : dye;
    ball(0,.228,-.028,.393,.239,.414,fabric);
    ball(0,.041,-.183,.395,.403,.25,fabric);
    for (const s of sides) {
      rod(p(s*.343,-.37,.04),p(s*.268,.222,.047),.136,.122,fabric);
      rod(p(s*.341,-.35,.17),p(s*.255,.185,.193),.026,.024,trim);
    }
    if (helm) {
      band(y+.152*u,.394*u,.385*u,.062,1,trim);
      block(p(0,.049,.339),[.053,.237,.068],trim);
    }
  }
  if (hat) {
    band(y+.163*u,.551*u,.41*u,.069,1,dye);
    band(y+.13*u,.55*u,.55*u,.016,1,trim);
    rod(p(0,.19,0),p(.032,.53,-.043),.382*u,.142*u,dye);
    rod(p(.032,.523,-.043),p(.208,.687,-.072),.147*u,0,dye);
    band(y+.236*u,.37*u,.334*u,.065,1,leather);
  }
}

function accessory({ rod, orb, block, ring, small }, kind, [x,y,z], m, s) {
  if (!kind) return;
  const trim = paints[m.trim];
  const p = (a,b,c=0) => [x+s*a,y+b,z+c];
  if (kind === 'shield') {
    const center = p(0,.06,.142);
    rod(p(0,.06,.06),center,.52,.52,trim,16);
    rod(center,p(0,.06,.184),.484,.46,m.dye,16);
    ring(p(0,.06,.193),.371,.016,trim);
    for (let i=0;i<8;i++) {
      const t = i*Math.PI/4;
      rod(p(0,.06,.204),p(.39*Math.sin(t),.06+.39*Math.cos(t),.204),.032,.006,trim);
    }
    orb(p(0,.06,.202),[.132,.132,.093],trim);
    if (!small) {
      ring(p(0,.06,.212),.147,.014,bronzeColor(m));
      for (let i=0;i<16;i++) {
        const a=i*Math.PI/8, dx=.433*Math.sin(a),dy=.06+.433*Math.cos(a);
        rod(p(dx,dy,.177),p(dx,dy,.21),.022,.013,trim,6);
      }
      rod(p(0,.06,.27),p(0,.06,.328),.067,.035,'#1c7d7e',6);
    }
    return;
  }
  if (kind === 'bow' || kind === 'crossbow') {
    const bow = kind === 'bow';
    for (const dir of sides) {
      const elbow = p(.084,bow ? .434*dir : .065,bow ? .117 : .36*dir);
      const end = p(-.106,bow ? .86*dir : -.12,bow ? .046 : .54*dir);
      rod(p(0,0),elbow,.046,.039,leather);
      rod(elbow,end,.039,.017,trim);
      rod(end,p(-.1,0),.009,.009,ivory);
    }
    if (!bow) block(p(0,0),[.105,1,.118],leather);
    return;
  }
  const long = kind === 'staff' || kind === 'spear';
  const reach = long ? 1.38 : .68;
  rod(p(-.032,long ? -y+.04 : -.258),p(.123,reach),.046,.043,leather);
  if (long) {
    rod(p(.113,1.229),p(.136,1.42),.059,.064,trim);
    if (kind === 'spear') rod(p(.136,1.42),p(.18,1.83),.105,0,metal,4);
    else {
      ring(p(.149,1.571),.153,.026,trim);
      rod(p(.149,1.428),p(.149,1.577),.008,.09,'#187e94',6);
      rod(p(.149,1.577),p(.149,1.716),.09,0,'#83ecf9',6);
      for (const dir of sides) rod(p(.149+dir*.14,1.58),p(.149+dir*.217,1.804),.041,0,trim);
    }
  } else if (kind === 'hammer') {
    block(p(.126,.66),[.57,.28,.238],metal,[0,0,-s*.2]);
  } else if (kind === 'axe') {
    rod(p(.06,.68),p(.398,.606),.115,.277,metal,5);
  } else {
    const tip = kind === 'dagger' ? .61 : 1.17;
    rod(p(-.17,.216),p(.269,.143),.04,.04,trim);
    rod(p(.04,.18),p(.198,tip),.117,.067,'#afc2d0',4);
    rod(p(.198,tip),p(.242,tip+.17),.068,0,'#afc2d0',4);
    orb(p(-.031,-.251),[.061,.071,.061],trim);
    if (!small) {
      for (const dir of sides) {
        rod(p(.04+dir*.172,.18),p(.069+dir*.25,.267),.041,.014,trim,6);
        rod(p(.04,.18,dir*.109),p(.197,tip,dir*.068),.012,.003,'#50718b',5);
      }
      rod(p(.04,.18,.103),p(.04,.18,.143),.061,.041,'#198992',6);
    }
  }
}

export function sculpt(visual, small = false) {
  if (visual.creature === 'primordial') return sculptPrimordial(!small);
  const m = paintModel(visual);
  const tools = workbench(small);
  const { rod, orb, band, ring } = tools;
  const { w,h,dye,armor,pose } = m;
  const trim = paints[m.trim], skin = paints[m.skin];
  const chest = armor ? armor === 'Light' ? leather : metal : dye;
  terrain(tools,m);
  const { joint } = tools;
  if (['wolf','spider','dragon'].includes(m.creature)) return sculptBeast(tools,m);
  if (m.creature === 'skeleton') return sculptUndead(tools,m,accessory);

  const stride = m.robe ? .082 : pose === 'advance' ? .26 : pose === 'rest' ? .035 : .14;
  const waist = 1.49*h, shoulders = 2.19*h;
  const headY = shoulders+.16*h+.343*m.headSize;
  // La capa cae por detrás de los hombros y se abre sobre la peana.
  for (let i=-6; i<=6; i++) {
    const t=i/6, hem=.14+Math.abs(t)*.12+(i%2)*.025;
    const edge = [.723*w*t,hem,-.543+.325*t*t];
    rod(edge,[.42*w*t,shoulders,-.247],.102*w,.091*w,i%2 ? dye : new Color(dye).multiplyScalar(.78));
    rod(edge,[edge[0],hem+.049,edge[2]],.104*w,.104*w,trim);
  }
  if (m.race === 'tiefling' || m.race === 'dragonborn') {
    const tail = [[0,waist,-.35],[-.167,.86*h,-.684],[-.5,.46*h,-.838],[-.934,.29*h,-.534],[-1.03,.47*h,-.218]];
    const r = m.race === 'dragonborn' ? .19 : .092;
    for (let i=1;i<tail.length;i++) rod(tail[i-1],tail[i],r*(5-i)/4,r*(4-i)/4,skin);
  }
  for (const s of sides) {
    const ankle = [s*.296*w,.16*h,s*stride], knee = [s*.264*w,.732*h,s*stride*.74+.068];
    joint('hip'+s,'base',[s*.18*w,waist,0]);
    if (!m.robe) rod(knee,[s*.18*w,waist,0],.152*w,.195*w,boot);
    joint('knee'+s,'hip'+s,knee);
    rod(ankle,knee,.116*w,.171*w,leather);
    if (!m.robe) orb(knee,[.177*w,.175*h,.167*w],armor ? metal : leather);
    joint('foot'+s,'knee'+s,ankle);
    orb([ankle[0],.07,ankle[2]+.066],[.167*w,.061,.267],black,[0,s*.22,0]);
    orb([ankle[0],.025,ankle[2]+.046],[.197*w,.019,.296],black);
    if (!small) {
      orb([ankle[0]+s*.046,.117,ankle[2]+.244],[.139*w,.097,.116],armor ? metal : leather);
    }
    orb([ankle[0],.137,ankle[2]+.066],[.158*w,.133,.259],boot,[0,s*.22,0]);
    joint('knee'+s);
    if (!small && !m.robe) {
      const [x,y,z] = knee;
      rod([x,y,z+.133*w],[x,y,z+.201*w],.119*w,.076*w,trim,6);
      rod([x,y,z+.196*w],[x,y,z+.21*w],.069*w,.056*w,chest,6);
      rod([x,y-.091,z+.148*w],[x,.25*h,ankle[2]+.109*w],.022,.009,bronzeColor(m),6);
    }
    for (const f of m.robe ? [.23] : [.23,.7]) rod([ankle[0],f*.69*h+.09,ankle[2]],[ankle[0],f*.69*h+.15,ankle[2]],(.136+f*.07)*w,(.137+f*.07)*w,bronzeColor(m));
  }
  joint('torso','base',[0,waist,0]);
  band(1.265*h,.458*w,.344*w,.492*h,.8,dye);
  if (m.robe) {
    band(.912*h,.611*w,.382*w,1.11*h,1,dye);
    band(.36*h,.616*w,.609*w,.044*h,1,trim);
    for (let i=-4;i<=4;i++) {
      const a=i*.282;
      rod([Math.sin(a)*.573*w,.398*h,Math.cos(a)*.566*w],[Math.sin(a)*.32*w,waist,Math.cos(a)*.286*w],.058*w,.038*w,dye);
    }
  }
  band(1.844*h,.324*w,.506*w,.78*h,.729,chest);
  band(waist,.392*w,.38*w,.165*h,.871,leather);
  if (m.robe || armor) {
    const bottom=m.robe ? .46*h : 1.01*h, spread=m.robe ? .59*w : .37*w;
    const rise=waist-bottom;
    const length=Math.hypot(rise,spread-.35*w);
    const slant=-Math.atan2(spread-.35*w,rise);
    const center=[0,waist-rise/2,(spread+.35*w)/2];
    tools.block(center,[.278*w,length,.036],trim,[slant,0,0]);
    tools.block([0,center[1],center[2]+.014],[.226*w,length*.93,.039],dye,[slant,0,0]);
    tools.block([0,center[1],center[2]+.039],[.101*w,.101*w,.021],trim,[slant,0,.785]);
  }
  const front = .353*w;
  rod([-.236*w,waist+.05,front-.081],[.34*w,shoulders,front-.054],.066,.068,leather);
  orb([0,waist,front],[.123,.096,.055],trim);
  orb([0,waist,front+.048],[.069,.05,.024],dye);
  orb([-.337*w,waist-.075,.221*w],[.136,.135,.104],leather);
  orb([-.337*w,waist-.059,.316*w],[.028,.028,.018],trim);
  if (armor === 'Heavy') {
    for (let i=0;i<3;i++) band((1.68+.13*i)*h,(.393+.02*i)*w,(.378+.021*i)*w,.134*h,.832,metal);
  }
  if (!small) {
    for (let i=0;i<6;i++) {
      const t=(i+1)/7;
      const a=[(-.236+.576*t)*w,waist+.05+(shoulders-waist-.05)*t,front-.022+.026*t];
      rod(a,[a[0],a[1],a[2]+.019],.017,.013,trim,5);
    }
    for(const s of sides) {
      const from=[0,2.025*h,.342*w], end=[s*.315*w,2.163*h,.276*w];
      rod(from,end,.016,.009,trim,6);
    }
    rod([0,2.022*h,.343*w],[0,2.022*h,.385*w],.069,.048,trim,6);
    rod([0,2.022*h,.38*w],[0,2.022*h,.413*w],.046,.026,'#198992',6);
  }
  rod([0,shoulders,0],[0,headY,0],.193,.17,skin);
  band(2.245*h,.52*w,.283*w,.167*h,.59,dye);
  ring([-.344*w,2.211*h,.252*w],.074,.022,trim);
  for (const s of sides) {
    const shoulder = [.495*s*w,shoulders,0];
    const elbow = [.637*s*w,1.803*h,.036];
    const hand = [.695*s*w,(pose === 'rest' ? 1.36 : pose === 'advance' && s < 0 ? 1.958 : 1.636)*h,pose === 'rest' ? .218 : .474];
    joint('arm'+s,'torso',shoulder);
    rod(shoulder,elbow,.178*w,.152*w,dye);
    orb(elbow,[.151*w,.144*w,.149*w],leather);
    orb(shoulder,[.261*w,.189*h,.274*w],chest);
    orb([shoulder[0],shoulders-.071*h,0],[.264*w,.096*h,.277*w],trim);
    if (!small) for (let i=0;i<4;i++) orb([shoulder[0]+s*(i-1.5)*.074,shoulders-.066,.253*w],[.021,.021,.022],trim);
    joint('elbow'+s,'arm'+s,elbow);
    rod(elbow,hand,.149*w,.099*w,leather);
    if (!small) {
      for (const k of [.31,.45,.59]) {
        const lerp=(f)=>hand.map((v,i)=>v*f+elbow[i]*(1-f));
        rod(lerp(k),lerp(k+.045),(.172-k*.05)*w,(.16-k*.05)*w,armor ? metal : bronzeColor(m));
      }
    }
    const cuff = hand.map((v,i)=>v*.74+elbow[i]*.26);
    rod(cuff,hand.map((v,i)=>v*.65+elbow[i]*.35),.137*w,.142*w,trim);
    joint('hand'+s,'elbow'+s,hand);
    orb(hand,[.129*w,.141*h,.13*w],skin);
    orb([hand[0]-.091*s,hand[1]+.045,hand[2]+.047],[.065,.085,.064],skin);
    if (!small) {
      for (let i=0;i<4;i++) orb([hand[0]+s*(i-1.5)*.043,hand[1]-.041,hand[2]+.077],[.035,.061,.055],skin);
    }
    accessory(tools,s<0 ? m.primary : m.secondary,hand,m,s);
  }
  joint('head','torso',[0,headY-.26*m.headSize,0]);
  headDetails(tools,m,headY);
  monsterCrest(tools,m,headY);
  return tools.finish();
}

function bronzeColor(m) { return m.trim === 'silver' ? metal : '#a66f37'; }
