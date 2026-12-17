// Material de exposición. Las vetas se calculan antes de deformar la figura,
// así que se quedan fijas en cada placa al mover los huesos.
const stone = `
varying vec3 localStone;
vec3 seedCell(vec3 p) {
  p = fract(p * vec3(.1031, .11369, .13787));
  p += dot(p,p.yzx+19.19);
  return fract((p.xxy+p.yxx)*p.zyx);
}
float seam(vec3 p) {
  vec3 cell=floor(p);
  vec3 f=fract(p);
  vec2 nearest=vec2(9.);
  for(int x=-1;x<=1;x++)
  for(int y=-1;y<=1;y++)
  for(int z=-1;z<=1;z++){
    vec3 n=vec3(float(x),float(y),float(z));
    vec3 v=n+.17+.66*seedCell(cell+n)-f;
    float d=dot(v,v);
    nearest.y=min(nearest.y,max(nearest.x,d));
    nearest.x=min(nearest.x,d);
  }
  return nearest.y-nearest.x;
}
`;

const paint = `
  vec3 p=localStone;
  float grain=seedCell(floor(p*186.)).x;
  float darkRock=1.-smoothstep(.069,.17,diffuseColor.r);
  vec3 veins=p*vec3(7.,8.,5.4)+.083*sin(p.zxy*39.)+.031*sin(p.yzx*87.);
  float d=seam(veins);
  float aa=clamp(fwidth(d)*.5,.008,.088);
  float cut=1.-smoothstep(.009,.032+aa,d);
  float bevel=smoothstep(.02,.091,d)*(1.-smoothstep(.091,.173,d));
  float pool=sin(9.*p.x+sin(7.*p.y))+sin(p.y*11.+5.*p.z)+cos(7.*p.z-3.*p.x);
  float fire=darkRock*cut*smoothstep(.35,2.4,pool)*smoothstep(.04,.24,p.y);
  diffuseColor.rgb *= (.81+.34*grain)*(1.+darkRock*(.56*bevel-.53*cut));
  diffuseColor.rgb += vec3(.045,.044,.058)*bevel*darkRock;
  totalEmissiveRadiance += vec3(1.,.092,.005)*fire*pulse;
`;

export function magmaShader(glow, detailed) {
  return (shader) => {
    shader.uniforms.pulse = glow;
    shader.vertexShader =
      'attribute float heat; varying float vHeat; varying vec3 localStone;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvHeat = heat; localStone = position;',
      );
    shader.fragmentShader =
      'uniform float pulse; varying float vHeat;\n' +
      (detailed ? stone : '') +
      shader.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + (detailed ? paint : ''))
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vHeat * pulse;',
        );
  };
}
