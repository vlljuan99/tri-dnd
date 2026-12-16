const bone = '#d7c6a0', soot = '#231e2a', iron = '#777780', gold = '#c78740', ember = '#fc5821';
const sides = [-1,1];

function wings({ joint, rod, orb, facet }, height, scale, color) {
  for (const s of sides) {
    const p = (x,y,z) => [x*s*scale,height+y*scale,z*scale];
    const root=p(.25,0,-.17), tip=p(1.37,.89,-.42);
    joint('wing'+s,'torso',root);
    rod(root,tip,.093,.037,soot);
    const spars = [p(.34,-.19,-.29),p(.69,-.47,-.72),p(1.05,-.21,-.78),p(1.48,.02,-.64),p(1.65,.43,-.44)];
    facet(root,tip,spars[0],color);
    for(let i=0;i<spars.length;i++) {
      const a=spars[i], b=spars[i+1];
      rod(tip,a,.036,.009,soot,5);
      if (!b) break;
      const mid=a.map((v,k)=>(v+b[k])*.5);
      mid[1]+=.14*scale;
      facet(tip,a,mid,color);
      facet(tip,mid,b,'#7c3028');
    }
    orb(tip,[.064,.09,.062],bone);
  }
}

export function monsterCrest(tools,m,y) {
  const { rod,orb } = tools;
  if (m.creature === 'imp') wings(tools,1.42,.84,'#ae4327');
  if (m.creature === 'azer' || m.creature === 'imp') {
    for(let i=-3;i<=3;i++) {
      rod([i*.077,y+.266,0],[i*.117,y+.68-.056*Math.abs(i),-.14],.094,0,Math.abs(i)%2 ? '#ffae28' : ember);
    }
  }
  if (m.creature === 'captain') {
    for(let i=-2;i<=2;i++) orb([0,y+.34,i*.104],[.062,.17,.126],'#8c1f24',[-.27,0,0]);
  }
  if (['bandit','archer','cultist'].includes(m.creature)) {
    orb([0,y-.16,.165],[.316,.171,.218],soot);
    rod([-.27,y-.074,.221],[.27,y-.074,.221],.068,.068,'#59292b');
  }
  if (m.creature === 'goblin') {
    for (const s of sides) rod([s*.22,y-.01,0],[s*.686,y+.228,-.1],.161,0,'#648457',5);
  }
}

export function sculptUndead(tools,m,accessory) {
  const { joint,orb,rod,block,ring }=tools;
  joint('torso','base',[0,1.35,0]);
  rod([0,1.33,0],[0,2.52,0],.09,.075,bone);
  orb([0,1.38,0],[.324,.16,.19],bone);
  for (let i=0;i<5;i++) {
    const y=1.69+i*.109;
    const r=.26+.028*i;
    for (const s of sides) {
      rod([0,y,-.04],[s*r,y-.062,.06],.049,.039,bone);
      rod([s*r,y-.062,.06],[0,y-.126,.194],.042,.029,bone);
    }
  }
  rod([-.454,2.256,0],[.454,2.256,0],.084,.084,bone);
  for (const s of sides) {
    const hip=[s*.18,1.36,0], knee=[s*.24,.717,.099+s*.16], ankle=[s*.31,.144,s*.16];
    joint('hip'+s,'base',hip);
    rod(hip,knee,.092,.073,bone);
    joint('knee'+s,'hip'+s,knee);
    orb(knee,[.107,.11,.115],bone);
    for (const d of sides) rod(knee,[ankle[0]+d*.053,.145,ankle[2]],.052,.035,bone);
    joint('foot'+s,'knee'+s,ankle);
    orb([ankle[0],.106,ankle[2]+.081],[.13,.098,.237],bone);
    const arm=[s*.45,2.26,0], elbow=[s*.6,1.81,.11], hand=[s*.669,1.57,.519];
    joint('arm'+s,'torso',arm);
    orb(arm,[.217,.129,.232],iron);
    rod(arm,elbow,.084,.067,bone);
    joint('elbow'+s,'arm'+s,elbow);
    orb(elbow,[.101,.102,.107],bone);
    for(const d of sides) rod([elbow[0]+d*.044,elbow[1],elbow[2]],hand,.045,.032,bone);
    joint('hand'+s,'elbow'+s,hand);
    orb(hand,[.115,.13,.115],bone);
    accessory(tools,s<0 ? m.primary : m.secondary,hand,m,s);
  }
  joint('head','torso',[0,2.4,0]);
  orb([0,2.77,.028],[.365,.355,.331],bone);
  block([0,2.496,.153],[.4,.217,.289],bone);
  for(const s of sides) {
    orb([s*.131,2.724,.312],[.103,.1,.047],soot);
    orb([s*.132,2.72,.354],[.039,.042,.022],ember);
  }
  orb([0,2.624,.33],[.045,.066,.029],soot);
  for(let i=-2;i<=2;i++) block([i*.07,2.498,.307],[.021,.096,.024],soot);
  ring([0,2.265,.129],.087,.025,gold);
  return tools.finish();
}

export function sculptBeast(tools,m) {
  const { joint,rod,orb }=tools;
  const spider=m.creature==='spider', dragon=m.creature==='dragon';
  const fur = spider ? '#322439' : dragon ? '#952c26' : '#655d5a';
  const y=spider ? .55 : dragon ? 1.02 : .822;
  joint('torso','base',[0,y,0]);
  orb([0,y,-.16],[.456,.41,.763],fur);
  orb([0,y+.07,.362],[.393,.428,.442],fur);
  if (spider) {
    orb([0,.66,-.46],[.555,.521,.599],soot);
    for(const s of sides) {
      for(let i=0;i<4;i++) {
        const a=[s*.266,.58,.435-i*.287], b=[s*(1.015-.07*Math.abs(i-1.5)),.964,.86-i*.553];
        joint('leg'+s+':'+i,'base',a);
        rod(a,b,.088,.062,fur);
        rod(b,[s*1.04,.034,.95-i*.63],.073,.022,soot);
        orb(b,[.082,.071,.074],ember);
      }
    }
  } else {
    for (const s of sides) for(const end of [-1,1]) {
      const name=end===1 ? 'arm' : 'hip', lower=end===1 ? 'elbow' : 'knee';
      const a=[s*.281,y,end*.491], b=[s*.317,y*.527,end*.515-.096], foot=[s*.334,.129,end*.599];
      joint(name+s,'base',a);
      rod(a,b,.184,.131,fur);
      joint(lower+s,name+s,b);
      rod(b,foot,.105,.076,fur);
      orb(foot,[.134,.118,.185],soot);
    }
    joint('tail','torso',[0,y,-.71]);
    rod([0,y,-.71],[.279,y*.61,-1.089],.163,.126,fur);
    rod([.279,y*.61,-1.089],[.526,y*.7,-1.22],.134,0,dragon ? gold : bone);
    if (dragon) {
      wings(tools,y+.194,.95,'#b03a25');
      for (let i=0;i<6;i++) {
        const h=y+.421-.019*i;
        rod([0,h-.08,.37-.17*i],[0,h+.19,.249-.17*i],.087,0,gold,5);
      }
    }
  }
  const neck=spider ? .644 : dragon ? 1.719 : 1.213;
  joint('head','torso',[0,y,.371]);
  rod([0,y,.371],[0,neck,.673],.348,.279,fur);
  orb([0,neck,.693],[.354,.326,.361],fur);
  if (!spider) {
    rod([0,neck-.064,.807],[0,neck-.118,1.202],.236,.134,dragon ? fur : bone);
    orb([0,neck-.086,1.193],[.124,.092,.08],soot);
  }
  for(const s of sides) {
    if (!spider) {
      rod([s*.197,neck+.178,.602],[s*.297,neck+.513,.425],.134,0,dragon ? bone : fur);
      for (let i=0;i<4;i++) rod([s*.246,neck-.08,.61-i*.088],[s*.455,neck-.25,.476-i*.146],.105,0,fur);
    }
    if (dragon) {
      rod([s*.211,neck+.066,.756],[s*.448,neck+.218,.656],.112,0,gold,5);
      rod([s*.17,neck+.163,.739],[s*.409,neck+.369,.284],.091,0,bone,6);
      orb([s*.067,neck-.022,1.207],[.024,.028,.039],soot);
    }
    orb([s*.17,neck+.034,.989],[.065,.047,.034],dragon || spider ? ember : '#ffcc53');
    rod([s*.135,neck-.153,1.014],[s*.126,neck-.34,1.054],.048,0,bone);
    if (spider) orb([s*.079,neck+.131,.965],[.04,.04,.031],ember);
  }
  return tools.finish();
}
