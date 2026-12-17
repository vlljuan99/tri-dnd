import { Bone, Skeleton } from 'three';

// El hueso base mantiene la peana inmóvil. Los pivotes de la escultura
// se expresan en coordenadas del modelo y aquí pasan a espacio del padre.
export function rigFigure(geometry) {
  const byName = new Map();
  const bones = geometry.userData.joints.map(({ name, parent, pivot }) => {
    const bone = new Bone();
    bone.name = name;
    bone.position.fromArray(pivot);
    if (parent) {
      const anchor = byName.get(parent);
      bone.position.sub(anchor.rest);
      anchor.bone.add(bone);
    }
    byName.set(name,{ bone, rest: bone.position.clone().fromArray(pivot) });
    return bone;
  });
  const root = bones[0];
  root.updateMatrixWorld(true);
  return { root, skeleton: new Skeleton(bones), byName };
}

const pulse = (t) => t > 0 && t < 1 ? Math.sin(Math.PI*t) : 0;
const beasts = ['wolf','spider','dragon'];

// Fases normalizadas por la duración real del paso y de la acción.
// El golpe se adelanta ligeramente al contacto y se recupera sin saltos.
export function poseFigure(rig, visual, { stride = 0, walk = 0, attack = 0, kind = 'melee', recoil = 0 }, time=0, disabled) {
  const rotate = (name,x,y=0,z=0) => rig.byName.get(name)?.bone.rotation.set(x,y,z);
  const animal = beasts.includes(visual.creature);
  const wave = Math.sin(stride);
  const step = wave * walk;
  const swing = pulse(attack);
  const lift = pulse(attack/.52);
  const follow = pulse((attack-.24)/.76);
  const spell = kind === 'cast', ranged = kind === 'ranged';
  const power = ranged || spell ? 0 : follow;
  if (visual.creature === 'primordial') {
    const breath = Math.sin(time*1.65);
    const headDown = disabled?.has('head');
    rotate('torso',-.014*breath+.055*power-.12*recoil,step*.049);
    for(let i=0;i<6;i++) rotate('neck'+i,headDown ? .052 : .065*power-.04*lift-.014*breath,.019*Math.sin(time*.93-i*.16));
    rotate('head',headDown ? .30 : .14+.047*breath-.25*swing,.077*Math.sin(time*.93));
    rotate('jaw',headDown ? 0 : .09+.051*breath+.49*swing);
    for(let i=0;i<12;i++) rotate('tail'+i,0,disabled?.has('tail') ? 0 : (.021+.019*walk)*Math.sin(time*1.47-i*.38));
    for(const s of [-1,1]){
      const left = s < 0;
      const wingDown = disabled?.has(left ? 'leftWing' : 'rightWing');
      const frontDown = disabled?.has(left ? 'frontLeft' : 'frontRight');
      const backDown = disabled?.has(left ? 'hindLeft' : 'hindRight');
      rotate('wing'+s,-.035*breath,0,wingDown ? -s*.43 : s*(.031*breath+.14*swing-.054*walk));
      const liftLeg=Math.cos(stride)*walk*s;
      rotate('hip'+s,backDown ? -.38 : -.37*s*step);
      rotate('knee'+s,backDown ? .78 : .51*Math.max(0,liftLeg));
      rotate('arm'+s,frontDown ? .38 : .37*s*step);
      rotate('elbow'+s,frontDown ? -.78 : -.51*Math.max(0,-liftLeg));
    }
    return;
  }
  const arms = visual.primary === 'staff' ? .26 : .48;
  const turn = step*.105 + (ranged ? -.48 : -.24)*lift + .46*power;
  rotate('torso',.087*walk+.163*power-.25*recoil,turn,step*.038);
  rotate('head',-.078*walk+(animal ? .41 : .078)*power-.16*recoil,-turn*.67);
  rotate('tail',0,step*.62);
  for (const s of [-1,1]) {
    const side = step*s;
    const knee = Math.max(0, Math.cos(stride)*s)*walk;
    const arm = animal ? -side*.49 : side*arms;
    const main = s === -1;
    const stretch = spell ? -swing*1.03 : ranged ? -(main ? 1.05 : .58)*swing : main ? -.93*lift-.29*power : -.25*swing;
    const bend = spell ? -.27*lift : ranged ? (main ? .23 : -.58)*swing : main ? -.51*lift+.37*power : -.22*swing;
    rotate('hip'+s, -.43*side-.23*knee-.12*swing,0,-s*.071*power);
    rotate('knee'+s, .72*knee+.16*swing);
    rotate('foot'+s, .23*side-.36*knee);
    rotate('arm'+s,arm+(animal ? -.54*power : stretch)+.19*recoil,
      animal ? 0 : (main ? .067 : -.22)*swing, animal ? 0 : s*(.22*swing+.13*recoil));
    rotate('elbow'+s,animal ? .62*knee : bend-.12*walk-.27*recoil);
    rotate('hand'+s,main ? .26*lift+1.16*power-.14*arm : -.26*arm,0,main ? -.45*lift+.35*power : 0);
    rotate('wing'+s,0,0,s*(step*.33+.52*swing));
    if (visual.creature === 'spider') {
      for (let i=0;i<4;i++) {
        const direction = i%2 ? -1 : 1;
        rotate('leg'+s+':'+i,0,step*direction*.33,s*walk*Math.max(0,direction*s*wave)*.26);
      }
    }
  }
}

export function previewMotion(t, visual) {
  const walk = t < 1.52 ? Math.min(1,t*6,(1.52-t)*6) : 0;
  return { walk, stride: t*Math.PI*4, attack:(t-1.6)/.98,
    kind: ['bow','crossbow'].includes(visual.primary) ? 'ranged' : visual.primary==='staff' ? 'cast' : 'melee' };
}
