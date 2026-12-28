import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { gridDimensions } from '../domain/cells.js';
import { buildBoardField, fieldScale } from '../lib/boardField.js';
import { patchFloorShader } from '../lib/surfaceShader.js';

const MaterialsContext = createContext(null);

function randomGenerator(initialSeed) {
  let seed = initialSeed;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Ruido periódico interpolado: permite repetir la piedra sin costuras visibles.
function noiseField(resolution, random) {
  const values = Float32Array.from({ length: resolution * resolution }, random);
  return (u, v) => {
    const x = u * resolution;
    const y = v * resolution;
    const cellX = Math.floor(x);
    const cellY = Math.floor(y);
    const fx = x - cellX;
    const fy = y - cellY;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const sample = (a, b) => values[((b % resolution + resolution) % resolution) * resolution
      + ((a % resolution + resolution) % resolution)];
    const top = THREE.MathUtils.lerp(sample(cellX, cellY), sample(cellX + 1, cellY), sx);
    const bottom = THREE.MathUtils.lerp(sample(cellX, cellY + 1), sample(cellX + 1, cellY + 1), sx);
    return THREE.MathUtils.lerp(top, bottom, sy);
  };
}

function textureCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  return { canvas, context, pixels: context.createImageData(size, size) };
}

function writePixel(pixels, index, red, green = red, blue = red) {
  pixels.data[index] = red;
  pixels.data[index + 1] = green;
  pixels.data[index + 2] = blue;
  pixels.data[index + 3] = 255;
}

function finishTextures(albedo, height) {
  albedo.context.putImageData(albedo.pixels, 0, 0);
  height.context.putImageData(height.pixels, 0, 0);
  const color = new THREE.CanvasTexture(albedo.canvas);
  color.colorSpace = THREE.SRGBColorSpace;
  const relief = new THREE.CanvasTexture(height.canvas);
  for (const texture of [color, relief]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
  }
  return { color, relief };
}

// El pavimento conserva juntas; las paredes y rocas comparten otra piedra sin
// retícula porque sus juntas y siluetas pertenecen a la geometría.
function stoneTextures() {
  const size = 256;
  const albedo = textureCanvas(size);
  const height = textureCanvas(size);
  const random = randomGenerator(7419);
  const shades = Array.from({ length: 32 }, () => 132 + random() * 38);
  for (let y = 0; y < size; y += 1) {
    const row = Math.floor(y / 32);
    for (let x = 0; x < size; x += 1) {
      const offsetX = (x + (row % 2) * 32) % size;
      const col = Math.floor(offsetX / 64);
      const edge = Math.min(offsetX % 64, 63 - offsetX % 64, y % 32, 31 - y % 32);
      const grain = (random() - 0.5) * 22;
      const weathering = Math.sin(x * 0.21 + Math.sin(y * 0.12)) * 4 + Math.sin(y * 0.42) * 3;
      const shade = edge < 1 ? 48 + grain : shades[row * 4 + col] + grain + weathering - (edge < 3 ? 19 : 0);
      const index = (y * size + x) * 4;
      writePixel(albedo.pixels, index, shade);
      // La altura no hereda las manchas del color: solo junta, bisel y grano.
      writePixel(height.pixels, index, (edge < 1 ? 65 : edge < 3 ? 114 : 145) + grain * 0.55);
    }
  }
  return finishTextures(albedo, height);
}

// Manchas minerales de varias escalas, vetas tenues y poros finos. Las cuatro
// texturas se generan una vez por tablero y no necesitan archivos ni red.
function rockTextures() {
  const size = 256;
  const albedo = textureCanvas(size);
  const height = textureCanvas(size);
  const random = randomGenerator(18427);
  const broad = noiseField(4, random);
  const medium = noiseField(12, random);
  const grain = noiseField(48, random);
  const reliefBroad = noiseField(8, random);
  const reliefFine = noiseField(64, random);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const clouds = broad(u, v) - 0.5;
      const mottling = medium(u, v) - 0.5;
      const flecks = grain(u, v) - 0.5;
      const veinPhase = Math.sin((u * 2 + v * 3) * Math.PI * 2 + clouds * 6 + mottling * 2);
      const vein = Math.pow(Math.max(0, 1 - Math.abs(veinPhase) * 5), 2);
      const dust = (random() - 0.5) * 7;
      const shade = 214 + clouds * 40 + mottling * 24 + flecks * 13 + dust - vein * 9;
      const warmth = clouds * 5 + mottling * 3;
      const index = (y * size + x) * 4;
      writePixel(albedo.pixels, index, shade + warmth, shade, shade - warmth * 0.8);
      const pore = Math.max(0, (0.22 - reliefFine(u, v)) / 0.22);
      const surface = 137 + (reliefBroad(u, v) - 0.5) * 26
        + (reliefFine(u, v) - 0.5) * 20 + (random() - 0.5) * 10 - pore * 26;
      writePixel(height.pixels, index, surface);
    }
  }
  return finishTextures(albedo, height);
}

// Piedra fotografiada (CC0, ver NOTICE.md): color, relieve y un mapa con la
// oclusión en R y la aspereza en G. Se pide al abrir el tablero; mientras
// llega, o si falla, se juega sobre la piedra generada por código.
function loadStone(name) {
  const loader = new THREE.TextureLoader();
  return Promise.allSettled(['color', 'normal', 'arm'].map((kind) =>
    loader.loadAsync(`/texturas/${name}-${kind}.webp`))).then((results) => {
    const loaded = results.map((result) => result.value);
    if (loaded.some((texture) => !texture)) {
      loaded.forEach((texture) => texture?.dispose());
      return null;
    }
    const [color, normal, arm] = loaded;
    color.colorSpace = THREE.SRGBColorSpace;
    for (const texture of loaded) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 8;
    }
    return { color, normal, arm };
  });
}

const disposeStone = (stone) => Object.values(stone ?? {}).forEach((texture) => texture.dispose());

function useStone(name) {
  const [stone, setStone] = useState(null);
  useEffect(() => {
    let current = null;
    let gone = false;
    loadStone(name).then((loaded) => {
      if (gone) disposeStone(loaded);
      else setStone(current = loaded);
    });
    return () => { gone = true; disposeStone(current); };
  }, [name]);
  return stone;
}

export function BoardMaterials({ map, rooms, children }) {
  const drawn = useMemo(() => ({ floor: stoneTextures(), rock: rockTextures() }), []);
  useEffect(() => () => { disposeStone(drawn.floor); disposeStone(drawn.rock); }, [drawn]);
  const slab = useStone('losa');
  const rock = useStone('roca');

  // Los uniforms son siempre los mismos objetos: al abrirse una sala cambia la
  // textura, sin recompilar materiales.
  const { cols, rows } = gridDimensions(map);
  const field = useMemo(() => {
    const { data, width, height } = buildBoardField(rooms, cols, rows);
    const texture = new THREE.DataTexture(data, width, height);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }, [rooms, cols, rows]);
  useEffect(() => () => field.dispose(), [field]);
  const uniforms = useMemo(() => ({
    boardField: { value: null }, boardSize: { value: new THREE.Vector2() }, boardGrid: { value: 1 },
  }), []);
  uniforms.boardField.value = field;
  uniforms.boardSize.value.set(...fieldScale(cols, rows));
  uniforms.boardGrid.value = map.gridSize;

  const natural = map.terrainStyle === 'natural';
  const resources = useMemo(() => ({ drawn, slab, rock, uniforms, natural }), [drawn, slab, rock, uniforms, natural]);
  return <MaterialsContext.Provider value={resources}>{children}</MaterialsContext.Provider>;
}

export const useBoardUniforms = () => useContext(MaterialsContext).uniforms;

// La bruma usa el mismo ruido periódico que la piedra, sin costuras al
// desplazarse. Una sola textura de un canal para todas sus capas.
export function mistTexture() {
  const random = randomGenerator(6819);
  const fields = [80, 40, 20, 10, 5].map((scale) => noiseField(scale, random));
  const size = 256;
  const data = new Uint8Array(size * size);
  for (let i = 0; i < data.length; i++) {
    const u = (i % size) / size;
    const v = Math.floor(i / size) / size;
    let value = 0;
    for (const field of fields) value = value * 0.62 + field(u, v);
    data[i] = Math.floor(value * 105);
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// La ilustración del DM con el mismo acabado que la piedra. Su propia
// luminancia hace de relieve: las antorchas del tablero la recorren.
export function ImageFloorMaterial({ texture, ...props }) {
  const uniforms = useBoardUniforms();
  return <meshStandardMaterial map={texture} bumpMap={texture} bumpScale={0.9}
    onBeforeCompile={(shader) => patchFloorShader(shader, uniforms, false)}
    vertexColors emissive="#ffffff" emissiveMap={texture} emissiveIntensity={0.3} roughness={0.82} {...props} />;
}

// Las fotos son más oscuras que la piedra generada; el tinte las compensa y
// enfría la losa de interior, mientras el exterior conserva su tono tierra.
const SLAB_TINT = new THREE.Color(1.0, 1.24, 1.44);
const EARTH_TINT = new THREE.Color(1.2, 1.28, 1.25);
const ROCK_TINT = new THREE.Color(3.9, 4.1, 4.4);
const BOULDER_TINT = new THREE.Color(2.3, 2.5, 2.75);

export function StoneMaterial(props) {
  const { drawn, slab, uniforms, natural } = useContext(MaterialsContext);
  const patch = (shader) => patchFloorShader(shader, uniforms, true);
  if (!slab) {
    return <meshStandardMaterial key="dibujada" map={drawn.floor.color} bumpMap={drawn.floor.relief} bumpScale={0.045}
      color="#aaa99d" roughness={0.92} onBeforeCompile={patch} {...props} />;
  }
  return <meshStandardMaterial key="losa" map={slab.color} normalMap={slab.normal} normalScale={[1.25, 1.25]}
    aoMap={slab.arm} roughnessMap={slab.arm} color={natural ? EARTH_TINT : SLAB_TINT} onBeforeCompile={patch} {...props} />;
}

export function RockMaterial(props) {
  const { drawn, rock, natural } = useContext(MaterialsContext);
  if (!rock) {
    return <meshStandardMaterial key="dibujada" map={drawn.rock.color} bumpMap={drawn.rock.relief} bumpScale={0.025}
      color="#ffffff" roughness={0.96} {...props} />;
  }
  return <meshStandardMaterial key="roca" map={rock.color} normalMap={rock.normal} normalScale={[1.1, 1.1]}
    roughnessMap={rock.arm} color={natural ? BOULDER_TINT : ROCK_TINT} {...props} />;
}
