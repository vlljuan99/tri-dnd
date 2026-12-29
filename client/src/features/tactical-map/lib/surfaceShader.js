import { ShaderChunk, Vector4 } from 'three';

// Acabado común de los suelos: visión nocturna, sombra de contacto y borde.
// La piedra añade además manchas grandes y humedad, que rompen la repetición.
const NOISE = `
  float boardHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float boardNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(boardHash(i), boardHash(i + vec2(1., 0.)), f.x),
      mix(boardHash(i + vec2(0., 1.)), boardHash(i + 1.), f.x), f.y);
  }
`;

// Dos lecturas de la misma losa, la segunda girada media vuelta, repartidas por
// un ruido amplio: el ojo deja de encontrar la baldosa que se repite.
// Tierra, hierba, roca y nieve (floorMix 2) no tienen juntas que respetar: cada
// zona lee la foto desde un punto distinto y ningún bulto cae en fila.
const TWO_READS = `
  uniform float floorMix;
  float boardMix() {
    float n = boardNoise(vBoard * .37 + 5.) * .75 + boardNoise(vBoard * 2.3) * .25;
    return smoothstep(.44, .56, n) * floorMix;
  }
  vec4 boardShifted(sampler2D source, vec2 at) {
    float zone = (boardNoise(vBoard * .29 + 5.) * .8 + boardNoise(vBoard * .9 + 3.) * .2) * 9.;
    float index = floor(zone);
    vec2 dx = dFdx(at), dy = dFdy(at);
    return mix(textureGrad(source, at + sin(vec2(3., 7.) * index) * 3., dx, dy),
      textureGrad(source, at + sin(vec2(3., 7.) * (index + 1.)) * 3., dx, dy), smoothstep(.25, .75, zone - index));
  }
  vec4 boardRead(sampler2D source, vec2 at) {
    if (floorMix > 1.5) return boardShifted(source, at);
    return mix(texture2D(source, at), texture2D(source, vec2(.37, .61) - at), boardMix());
  }
  vec4 boardReadNormal(sampler2D source, vec2 at) {
    if (floorMix > 1.5) return boardShifted(source, at);
    vec4 turned = texture2D(source, vec2(.37, .61) - at);
    turned.xy = 1. - turned.xy;
    return mix(texture2D(source, at), turned, boardMix());
  }
`;
const READS = {
  map_fragment: ['texture2D( map, vMapUv )', 'boardRead( map, vMapUv )'],
  roughnessmap_fragment: ['texture2D( roughnessMap, vRoughnessMapUv )', 'boardRead( roughnessMap, vRoughnessMapUv )'],
  aomap_fragment: ['texture2D( aoMap, vAoMapUv )', 'boardRead( aoMap, vAoMapUv )'],
  normal_fragment_maps: ['texture2D( normalMap, vNormalMapUv )', 'boardReadNormal( normalMap, vNormalMapUv )'],
};

const STONE = `
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .59, .11))), floorGray);
  float patches = boardNoise(vBoard * .23) * .6 + boardNoise(vBoard * .71 + 9.) * .4;
  float stains = boardNoise(vBoard * 1.9 + 31.) * .6 + boardNoise(vBoard * 6.3) * .4;
  diffuseColor.rgb *= mix(.62, 1.34, patches) * mix(.84, 1.14, stains);
  diffuseColor.rgb *= mix(vec3(1.05, 1., .93), vec3(.92, 1., 1.06), smoothstep(.3, .7, stains));
  // Con lluvia la humedad se extiende y aparecen charcos en las manchas.
  float damp = smoothstep(mix(.55, .3, boardWet), mix(.74, .62, boardWet), patches * .55 + stains * .45)
    * max(floorDamp, boardWet * .8);
  roughnessFactor = mix(roughnessFactor, mix(.34, .2, boardWet), damp * .8);
  diffuseColor.rgb *= 1. - damp * mix(.3, .5, boardWet);
`;

// Muros, columnas y desniveles sobre una ilustración: toman la luz y el color
// de la zona pintada que tienen debajo, leída muy desenfocada. Conservan parte
// del suyo para que la pieza siga distinguiéndose del dibujo.
export function patchArtShader(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = `varying vec2 vArt; uniform vec4 artRoom;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vArt = (position.xz - artRoom.xy) / artRoom.zw;`);
  shader.fragmentShader = `varying vec2 vArt; uniform sampler2D artMap; uniform float artLod;\n${shader.fragmentShader}`.replace('#include <color_fragment>', `
    #include <color_fragment>
    vec3 art = textureLod(artMap, vec2(vArt.x, 1. - vArt.y), artLod).rgb;
    float artLight = dot(art, vec3(.2126, .7152, .0722));
    float ownLight = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
    vec3 artHue = clamp(art / max(artLight, .004), .45, 1.9);
    diffuseColor.rgb = mix(diffuseColor.rgb, ownLight * artHue, .6);
    diffuseColor.rgb *= clamp(sqrt(artLight / .09), .56, 1.1);`);
}

export const artUniforms = () => ({
  artMap: { value: null },
  artRoom: { value: new Vector4() },
  artLod: { value: 0 },
});

export function updateArtUniforms(uniforms, texture, room, gridSize) {
  uniforms.artMap.value = texture;
  uniforms.artRoom.value.set(room.col, room.row, room.width, room.height).multiplyScalar(gridSize);
  // El nivel de detalle en el que una muestra abarca más o menos una casilla
  uniforms.artLod.value = Math.max(0, Math.log2((texture.image?.width || 1) / room.width));
}

export function patchFloorShader(shader, uniforms, stone) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = `attribute float nightVision; varying float night; varying vec2 vBoard; uniform float boardGrid;\n${
    shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nnight = nightVision; vBoard = position.xz / boardGrid;')}`;
  let fragment = shader.fragmentShader;
  if (stone) {
    fragment = fragment.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${STONE}`);
    for (const [chunk, [from, to]] of Object.entries(READS)) {
      fragment = fragment.replace(`#include <${chunk}>`, ShaderChunk[chunk].replaceAll(from, to));
    }
  }
  // La máscara nocturna ya viene recortada por la niebla. Se aplica tras
  // iluminar para conservar sombras, relieve y textura.
  fragment = fragment.replace('#include <opaque_fragment>', `
    vec3 field = texture2D(boardField, (vBoard + 1.) / boardSize).rgb;
    outgoingLight *= field.r * mix(.34, 1., smoothstep(.45, .86, field.g));
    outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(.2126, .7152, .0722)) * .72), night);
    #include <opaque_fragment>`);
  shader.fragmentShader = `varying float night; varying vec2 vBoard;
    uniform sampler2D boardField; uniform vec2 boardSize;\n${NOISE}${stone ? `uniform float floorGray, floorDamp, boardWet;\n${TWO_READS}` : ''}${fragment}`;
}
