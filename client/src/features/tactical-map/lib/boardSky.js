import { Color, Vector3 } from 'three';

// El cielo que se refleja en el tablero: tres tonos y una ventana de luz.
// SceneLighting lo pinta en la textura de reflejos que leen peanas y puertas.
// Suelo, roca y figuras usan esta misma receta como fórmula: leer la textura en
// cada píxel duplicaba el coste del tablero sin tarjeta gráfica.
const SKIES = {
  amanecer: ['#8fa3c4', '#e8a878', '#3a2f2c'],
  dia: ['#a9c4de', '#dcdccf', '#4a4238'],
  atardecer: ['#6f7298', '#f09a58', '#33282a'],
  noche: ['#4a5f80', '#2b3646', '#1a1714'],
};

export const SKY_FALLOFF = 1.7;
export const GLOW = { radius: 1.6, distance: 8.6 };
const GLOW_ANGLE = 2 * Math.PI * (1 - Math.sqrt(1 - (GLOW.radius / GLOW.distance) ** 2));

export function boardSky(time, sun) {
  const [top, horizon, ground] = (SKIES[time] ?? SKIES.dia).map((color) => new Color(color));
  const glow = top.clone().lerp(new Color(sun.color), 0.6).multiplyScalar(7);
  return { top, horizon, ground, glow, direction: new Vector3(...sun.direction).normalize() };
}

export function skyColor(sky, y, target = new Color()) {
  return target.copy(sky.horizon).lerp(y > 0 ? sky.top : sky.ground, Math.min(1, Math.abs(y) * SKY_FALLOFF));
}

// Lo que recibe una superficie mate según hacia dónde mira: una base, tres
// pendientes y la curva del horizonte, que al amanecer brilla más que el cénit.
// La cúpula solo cambia con la altura; la ventana tira hacia su dirección.
export function skyDiffuse(sky) {
  const base = new Vector3();
  const lift = new Vector3();
  const curve = new Vector3();
  const color = new Color();
  const steps = 200;
  for (let i = 0; i < steps; i += 1) {
    const y = ((i + 0.5) / steps) * 2 - 1;
    const { r, g, b } = skyColor(sky, y, color);
    const sample = new Vector3(r, g, b).divideScalar(steps);
    base.add(sample);
    lift.addScaledVector(sample, 2 * y);
    curve.addScaledVector(sample, 1.25 * (1.5 * y * y - 0.5));
  }
  const window = new Vector3(sky.glow.r, sky.glow.g, sky.glow.b).multiplyScalar(GLOW_ANGLE / (4 * Math.PI));
  const { x, y, z } = sky.direction;
  return [
    base.add(window),
    window.clone().multiplyScalar(2 * x),
    lift.addScaledVector(window, 2 * y),
    window.clone().multiplyScalar(2 * z),
    curve,
  ];
}

// Compartidos por todos los materiales: solo hay un tablero abierto a la vez, y
// al cambiar la hora basta con actualizar los valores.
export const uniforms = {
  skyTop: { value: new Color() }, skyHorizon: { value: new Color() }, skyGround: { value: new Color() },
  skyGlow: { value: new Color() }, skySun: { value: new Vector3() },
  skyDiffuse: { value: [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()] },
};

export function setBoardSky(sky) {
  uniforms.skyTop.value.copy(sky.top);
  uniforms.skyHorizon.value.copy(sky.horizon);
  uniforms.skyGround.value.copy(sky.ground);
  uniforms.skyGlow.value.copy(sky.glow);
  uniforms.skySun.value.copy(sky.direction);
  skyDiffuse(sky).forEach((value, i) => uniforms.skyDiffuse.value[i].copy(value));
}

const HEAD = `
  uniform vec3 skyTop, skyHorizon, skyGround, skyGlow, skySun, skyDiffuse[5];
  vec3 skyMatte(vec3 n) {
    return max(vec3(0.), skyDiffuse[0] + skyDiffuse[1] * n.x + skyDiffuse[2] * n.y + skyDiffuse[3] * n.z
      + skyDiffuse[4] * (1.5 * n.y * n.y - .5));
  }
  vec3 skyMirror(vec3 d, float rough) {
    // Casi todo el suelo es mate y ahí el brillo no se distingue
    if (rough >= .9) return skyMatte(d);
    vec3 dome = mix(skyHorizon, d.y > 0. ? skyTop : skyGround, min(1., abs(d.y) * ${SKY_FALLOFF.toFixed(2)}));
    float tight = 1. / (.02 + rough * rough * rough * rough);
    dome += skyGlow * ${(GLOW_ANGLE / (2 * Math.PI)).toFixed(5)} * tight * exp((dot(d, skySun) - 1.) * tight);
    return mix(dome, skyMatte(d), smoothstep(.4, .9, rough));
  }
`;

// Sustituye las dos lecturas de la textura de reflejos por la fórmula. Conserva
// las condiciones de three: sin entorno en la escena (el Salón) no añade luz.
const LIGHTS = `
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
    iblIrradiance += PI * envMapIntensity * skyMatte((vec4(geometryNormal, 0.) * viewMatrix).xyz);
    vec3 skyRay = normalize(mix(reflect(-geometryViewDir, geometryNormal), geometryNormal, pow4(material.roughness)));
    radiance += envMapIntensity * skyMirror((vec4(skyRay, 0.) * viewMatrix).xyz, material.roughness);
  #endif
`;

export function patchSkyShader(shader) {
  Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = `${HEAD}${shader.fragmentShader.replace('#include <lights_fragment_maps>', LIGHTS)}`;
}
