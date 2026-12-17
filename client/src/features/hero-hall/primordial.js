import { BufferGeometry, Color, Float32BufferAttribute, Uint16BufferAttribute, Vector3 } from 'three';

const { sin, cos, PI } = Math;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const offset = (a, x, y, z) => [a[0] + x, a[1] + y, a[2] + z];
const rock = '#302e39',
  slate = '#514c59',
  shadow = '#201924',
  gold = '#cb8650';
const ivory = '#ffdb99',
  rust = '#923c24',
  lava = '#ff6022';
const sides = [-1, 1];

// La forja une secciones curvas, placas y membranas en un solo búfer.
// El calor es un atributo de vértice, no una luz por escama.
function forge(detail) {
  const pos = [],
    colors = [],
    heat = [],
    indices = [],
    bones = [],
    weights = [],
    joints = [];
  const palette = new Map();
  let current;
  function joint(name, parent, pivot) {
    current = joints.push({ name, parent, pivot }) - 1;
  }
  joint('base', null, [0, 0, 0]);
  function vertex(p, color, light = 1, fire = 0) {
    let c = palette.get(color);
    if (!c) {
      c = new Color(color);
      palette.set(color, c);
    }
    colors.push(c.r * light, c.g * light, c.b * light);
    heat.push(fire);
    bones.push(current, 0, 0, 0);
    weights.push(1, 0, 0, 0);
    pos.push(...p);
    return heat.length - 1;
  }
  function quad(a, b, c, d, flip = false) {
    if (flip) indices.push(a, d, c, a, c, b);
    else indices.push(a, b, c, a, c, d);
  }
  // Anillos perpendiculares al eje de cada tramo. El pincel seco se concentra en el lomo.
  function tube(path, radii, color, n = detail ? 10 : 6, fire = 0, flat = 1) {
    const axis = new Vector3(),
      u = new Vector3(),
      v = new Vector3(),
      prev = new Vector3();
    const first = heat.length;
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      axis
        .fromArray(path[Math.min(i + 1, path.length - 1)])
        .sub(prev.fromArray(path[Math.max(0, i - 1)]))
        .normalize();
      if (!i) u.set(Math.abs(axis.x) < 0.88 ? 1 : 0, Math.abs(axis.x) < 0.88 ? 0 : 1, 0);
      v.crossVectors(axis, u).normalize();
      u.crossVectors(v, axis).normalize();
      const r = Math.max(0.0001, radii[i]);
      for (let j = 0; j < n; j++) {
        const a = (j * PI * 2) / n,
          x = cos(a) * r,
          y = sin(a) * r * flat;
        const tint = Array.isArray(color) ? color[i] : color;
        const k = vertex(
          offset(p, u.x * x + v.x * y, u.y * x + v.y * y, u.z * x + v.z * y),
          tint,
          0.82 + 0.29 * (u.y * cos(a) + v.y * sin(a)) + 0.12 * (j % 2),
          fire,
        );
        if (i) {
          const next = j + 1 === n ? k + 1 - n : k + 1;
          quad(k - n, next - n, next, k);
        }
      }
    }
    const last = heat.length - n;
    for (let i = 1; i < n - 1; i++) indices.push(first, first + i + 1, first + i, last, last + i, last + i + 1);
  }
  function bulb(p, rx, ry, rz, c, fire = 0, n = detail ? 10 : 6) {
    const path = [],
      radii = [],
      count = detail ? 6 : 4;
    for (let j = 0; j <= count; j++) {
      const a = (PI * j) / count;
      path.push(offset(p, 0, 0, -rz * cos(a)));
      radii.push(rx * sin(a));
    }
    tube(path, radii, c, n, fire, ry / rx);
  }
  function spike(a, b, r, c = slate, tip = gold, bend = 0) {
    const mid = offset(mix(a, b, 0.52), 0, bend, 0);
    tube([a, mid, b], [r, r * 0.61, 0], [c, c, tip], detail ? 8 : 5);
  }
  // Escamas solapadas en forma de escudo con nervio central y bisel de cobre.
  function plate(p, width, length, angle, c, lit = false) {
    const x = cos(angle),
      y = sin(angle);
    const point = (w, h, z) => offset(p, x * w + y * h, -y * w + x * h, z);
    const a = vertex(point(0, 0, length * 0.53), shadow);
    const b = vertex(point(width, 0.012, length * 0.07), c);
    const d = vertex(point(-width, 0.012, length * 0.07), c);
    const e = vertex(point(0, width * 0.5, -length * 0.65), lit ? lava : gold, 0.85, lit ? 0.7 : 0);
    const f = vertex(point(0, width * 0.88, -length * 0.13), c, 1.55);
    indices.push(a, b, f, b, e, f, e, d, f, d, a, f, a, d, e, a, e, b);
  }
  function finish() {
    const g = new BufferGeometry();
    for (const [name, data, size] of [
      ['position', pos, 3],
      ['color', colors, 3],
      ['heat', heat, 1],
      ['skinWeight', weights, 4],
    ])
      g.setAttribute(name, new Float32BufferAttribute(data, size));
    g.setAttribute('skinIndex', new Uint16BufferAttribute(bones, 4));
    g.setIndex(indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.userData.joints = joints;
    return g;
  }
  return { detail, vertex, quad, tube, bulb, spike, plate, joint, finish };
}

function crown({ tube, bulb, spike, plate, joint, detail }) {
  const root = [0, 2.44, 1.66];
  joint('head', 'neck5', root);
  const p = (x, y, z) => offset(root, x, y, z);
  tube(
    [p(0, 0, -0.17), p(0, 0.045, 0.12), p(0, 0, 0.39), p(0, -0.067, 0.65), p(0, -0.065, 0.97), p(0, -0.09, 1.06)],
    [0.18, 0.406, 0.385, 0.255, 0.241, 0.15],
    rock,
    detail ? 18 : 9,
    0,
    0.79,
  );
  bulb(p(0, -0.18, 0.68), 0.236, 0.05, 0.38, '#ff4014', 1.45);
  for (const s of sides) {
    const q = (x, y, z) => p(x * s, y, z);
    // Cuernos estriados y corona asimétrica de roca.
    const path = [],
      radii = [],
      tints = [];
    const count = detail ? 24 : 7;
    for (let j = 0; j <= count; j++) {
      const t = j / count;
      path.push(q(0.23 + 0.52 * t - 0.17 * t * t, 0.17 + 0.63 * t + 0.075 * sin(t * PI * 2), 0.12 - 0.72 * t));
      radii.push(0.155 * (1 - t) * (j % 2 ? 0.89 : 1));
      tints.push(t > 0.81 ? ivory : t > 0.55 ? gold : j % 2 ? rock : '#794938');
    }
    tube(path, radii, tints, detail ? 13 : 6);
    for (let j = 0; j < 4; j++) {
      const a = q(0.29, 0.14 - j * 0.093, 0.24 + j * 0.05);
      spike(a, q(0.58 + 0.06 * sin(j), 0.46 - j * 0.185, -0.37 + j * 0.14), 0.125, slate, gold, 0.04);
      plate(a, 0.104, 0.38, s * 1.1, rock, true);
    }
    spike(q(0.12, 0.22, 0.21), q(0.18, 0.65, -0.19), 0.105);
    bulb(q(0.328, 0.026, 0.419), 0.084, 0.081, 0.14, shadow);
    bulb(q(0.358, 0.04, 0.45), 0.072, 0.048, 0.105, '#ffcc39', 2.6);
    if (detail) bulb(q(0.419, 0.041, 0.478), 0.017, 0.041, 0.012, shadow);
    tube(
      [q(0.17, 0.064, 0.713), q(0.355, 0.127, 0.401), q(0.39, 0.21, 0.17), q(0.48, 0.306, -0.04)],
      [0.043, 0.095, 0.086, 0],
      [gold, slate, rock, gold],
    );
    tube(
      [q(0.17, -0.128, 1.032), q(0.248, -0.127, 0.72), q(0.343, -0.12, 0.36), q(0.41, -0.09, 0.21)],
      [0.033, 0.056, 0.091, 0.013],
      [gold, rock, slate, gold],
    );
    bulb(q(0.14, 0.013, 0.946), 0.066, 0.045, 0.087, shadow);
    bulb(q(0.14, 0.039, 0.96), 0.037, 0.023, 0.052, lava, 1.1);
    spike(q(0.168, -0.015, 0.87), q(0.206, 0.117, 0.834), 0.045);
    const teeth = detail ? 9 : 4;
    for (let j = 0; j < teeth; j++) {
      const z = 0.4 + (0.59 * j) / (teeth - 1),
        x = 0.258 - 0.107 * (z - 0.4);
      spike(
        q(x, -0.155, z),
        q(x * 0.95, -0.269 - (j % 3 === 0 ? 0.092 : 0), z - 0.025),
        detail ? 0.034 : 0.044,
        ivory,
        ivory,
      );
    }
    if (detail)
      for (let j = 0; j < 6; j++) {
        const x = 0.22 + 0.09 * sin(j * 0.9);
        spike(q(x, 0.24 - 0.06 * j, 0.14), q(x + 0.19, 0.28 - 0.08 * j, -0.09), 0.072, rock, gold);
      }
  }
  for (let i = 0; i < 5; i++)
    plate(p(0, 0.286 - 0.051 * i, 0.24 + i * 0.15), 0.135 - 0.012 * i, 0.235, 0, slate, i === 1);
  spike(p(0, 0.036, 0.802), p(0, 0.274, 0.702), 0.079);
  joint('jaw', 'head', p(0, -0.154, 0.248));
  tube(
    [p(0, -0.15, 0.18), p(0, -0.261, 0.38), p(0, -0.34, 0.77), p(0, -0.348, 1.022)],
    [0.11, 0.285, 0.215, 0.157],
    [shadow, rock, slate, rock],
    detail ? 14 : 7,
    0,
    0.44,
  );
  bulb(p(0, -0.277, 0.68), 0.178, 0.056, 0.32, '#ec3411', 1.1);
  for (const s of sides) {
    spike(p(0.14 * s, -0.319, 0.44), p(0.21 * s, -0.653, 0.19), 0.085);
    for (let j = 0; j < (detail ? 6 : 3); j++) {
      const z = 0.486 + j * (detail ? 0.093 : 0.21);
      spike(p(s * (0.29 - 0.13 * z), -0.31, z), p(s * (0.29 - 0.13 * z), -0.218, z + 0.014), 0.027, ivory, ivory);
    }
  }
}

// El borde festoneado queda suspendido entre los dedos. La curvatura y
// las estrías van en la malla, sin transparencias ni textura por ala.
function wing({ tube, spike, bulb, vertex, quad, joint, detail }, s) {
  const p = (x, y, z) => [x * s, y, z];
  const anchor = p(0.48, 1.34, 0.27),
    elbow = p(1.33, 2.1, -0.66),
    wrist = p(2.22, 3.54, 0.06);
  joint('wing' + s, 'torso', anchor);
  const fingers = [
    anchor,
    elbow,
    p(0.79, 1.04, -1.13),
    p(1.56, 1.07, -1.98),
    p(2.66, 1.21, -2.14),
    p(3.66, 1.58, -1.91),
    p(4.29, 2.42, -1.42),
    p(4.56, 3.08, -0.87),
  ];
  function membrane(j, t, f) {
    const end = mix(fingers[j], fingers[j + 1], f);
    const a = mix(wrist, end, t);
    const arc = sin(f * PI);
    return offset(
      a,
      s * 0.09 * sin(t * PI),
      0.19 * sin(t * PI) + arc * t * t * (j < 2 ? 0.04 : 0.36),
      0.24 * sin(t * PI) - 0.18 * t * arc + 0.13 * t * t * arc,
    );
  }
  const rows = detail ? 16 : 6,
    cols = detail ? 10 : 4;
  for (let j = 0; j < fingers.length - 1; j++) {
    for (let i = 0; i <= rows; i++)
      for (let k = 0; k <= cols; k++) {
        const t = 0.015 + (0.985 * i) / rows,
          f = k / cols;
        const vein = k === 1 || k === cols - 1;
        const brightness = 0.54 + 0.45 * sin(t * PI) + 0.17 * cos(PI * 6 * f) + 0.09 * sin(37 * t + 2 * f);
        const idx = vertex(
          membrane(j, t, f),
          i === rows ? gold : vein ? '#bb4b25' : t < 0.42 ? '#632535' : '#952f24',
          brightness,
          vein ? 0.15 : 0.024,
        );
        if (i && k) quad(idx - cols - 2, idx - cols - 1, idx, idx - 1, s < 0);
      }
    if (detail && j >= 2)
      for (const f of [0.18, 0.47, 0.8]) {
        const points = [0.19, 0.44, 0.67, 0.91].map((t) => offset(membrane(j, t, f), 0, 0, 0.009));
        tube(points, [0.013, 0.009, 0.006, 0], rust, 4, 0.09);
      }
  }
  tube([anchor, elbow, wrist], [0.17, 0.145, 0.096], slate);
  tube([anchor, mix(anchor, elbow, 0.54), elbow], [0.14, 0.18, 0.102], rock);
  for (let j = 2; j < fingers.length; j++) {
    const path = [0, 0.24, 0.5, 0.75, 1].map((t) => membrane(j - 1, t, 1));
    tube(path, [0.082, 0.071, 0.058, 0.039, 0.014], [rock, slate, rock, rock, gold]);
    const tip = fingers[j];
    spike(tip, offset(tip, s * 0.056, -0.125, -0.066), 0.029, gold, ivory);
  }
  tube([wrist, p(2.87, 3.58, -0.06), p(3.81, 3.46, -0.44), fingers.at(-1)], [0.113, 0.092, 0.068, 0.015], rock);
  bulb(wrist, 0.166, 0.134, 0.15, slate);
  spike(wrist, p(2.39, 4.03, 0.22), 0.106, rock, ivory, 0.086);
  for (let i = 0; i < 6; i++) {
    const a = mix(elbow, wrist, 0.105 + i * 0.147);
    spike(a, offset(a, -s * (0.33 - 0.029 * i), 0.32, -0.17), 0.095, rock, gold);
    if (detail) bulb(offset(a, 0, 0, 0.105), 0.049, 0.051, 0.041, lava, 0.7);
  }
}

function legs({ tube, spike, bulb, joint, detail }, s, front) {
  const z = (front ? 0.72 : -0.78) + s * (front ? 0.16 : -0.12);
  const p = (x, y, d) => [x * s, y, z + d];
  const top = p(0.49, 1.22, 0),
    knee = p(0.86, 0.694, front ? -0.26 : 0.28);
  const heel = p(0.91, 0.268, front ? 0.26 : -0.22),
    paw = p(0.96, 0.121, front ? 0.34 : -0.09);
  const limb = front ? 'arm' : 'hip',
    shin = front ? 'elbow' : 'knee';
  joint(limb + s, 'torso', top);
  tube([top, mix(top, knee, 0.42), knee], [0.28, 0.373, 0.21], rock);
  bulb(top, 0.348, 0.377, 0.392, slate);
  for (let i = 0; i < (detail ? 5 : 3); i++) {
    const a = mix(top, knee, i * 0.19);
    spike(offset(a, 0.196 * s, 0.167, 0), offset(a, 0.54 * s, 0.314 - i * 0.041, -0.34), 0.141, rock, gold);
    bulb(offset(a, 0.27 * s, 0.083, 0.045), 0.065, 0.044, 0.2, rust, 0.36);
  }
  joint(shin + s, limb + s, knee);
  tube([knee, mix(knee, heel, 0.39), heel, paw], [0.225, 0.205, 0.135, 0.135], slate);
  for (let i = 0; i < 3; i++) {
    const a = mix(knee, heel, 0.18 + i * 0.3);
    spike(a, offset(a, 0.25 * s, 0.118, -0.18), 0.138, rock, gold);
  }
  joint((front ? 'hand' : 'foot') + s, shin + s, heel);
  bulb(paw, 0.25, 0.124, 0.292, rock);
  for (let j = -1; j <= 1; j++) {
    const toe = offset(paw, j * 0.156, 0, 0.145);
    bulb(toe, 0.098, 0.12, 0.19, slate);
    const tip = offset(toe, 0.059 * j, -0.102, 0.314 - 0.035 * Math.abs(j));
    spike(offset(toe, 0, 0.033, 0.098), tip, 0.078, gold, ivory, 0.044);
  }
}

export function sculptPrimordial(detail = true) {
  const tools = forge(detail);
  const { joint, spike, tube, bulb, plate } = tools;
  joint('torso', 'base', [0, 1.1, 0]);
  bulb([0, 1.1, 0], 0.78, 0.687, 1.42, rock, 0, detail ? 22 : 11);
  for (let j = 0; j < 11; j++) {
    const z = 1.09 - j * 0.217,
      r = Math.sqrt(1 - (z / 1.48) ** 2);
    spike([0, 1.1 + 0.63 * r, z], [0, 1.1 + (0.96 + 0.29 * (j % 2)) * r, z - 0.32], 0.132 * r, rock, gold, 0.06);
    for (const s of sides) {
      const a = [s * 0.57 * r, 1.1 + 0.47 * r, z];
      spike(a, offset(a, 0.26 * s, 0.25, -0.32), 0.127 * r, slate, gold);
      if (detail || j % 2 === 0)
        tube(
          [a, [s * 0.76 * r, 1.1, z + 0.061], [s * 0.54 * r, 0.69, z + 0.172]],
          [0.031, 0.057, 0.006],
          lava,
          5,
          0.79,
        );
    }
    for (let k = -5; k <= 5; k++) {
      const a = k * 0.41;
      plate(
        [0.766 * r * sin(a), 1.1 + 0.658 * r * cos(a), z],
        0.168 * r,
        0.411,
        a,
        (k + j) % 2 ? rock : slate,
        (k + 2 * j) % 5 === 0,
      );
    }
  }
  const neck = [
    [0, 1.18, 0.71],
    [0, 1.56, 0.86],
    [0, 1.83, 0.918],
    [0, 2.11, 1.014],
    [0, 2.33, 1.193],
    [0, 2.437, 1.44],
    [0, 2.44, 1.691],
  ];
  for (let i = 0; i < 6; i++) {
    const a = neck[i],
      b = neck[i + 1],
      r = 0.485 - i * 0.042;
    joint('neck' + i, i ? 'neck' + (i - 1) : 'torso', a);
    tube([a, b], [r, r - 0.035], rock);
    bulb(a, r, r * 0.94, r, rock);
    const crest = offset(a, 0, r * i * 0.128, -r * 0.76);
    spike(crest, offset(crest, 0, 0.52, -0.43), r * 0.32, rock, gold, 0.085);
    for (const s of sides) {
      const side = offset(a, s * r * 0.79, 0, 0);
      spike(side, offset(side, s * r * 0.59, 0.135, -0.38), r * 0.33, slate, gold);
      tube(
        [offset(side, 0, 0, r * 0.39), offset(side, s * 0.061, 0.05, 0), offset(side, 0, 0.094, -r * 0.46)],
        [0.01, 0.035, 0.01],
        lava,
        5,
        1.1,
      );
      if (detail)
        for (let j = -1; j <= 1; j++)
          plate(offset(side, s * 0.044, j * 0.108, 0.075), 0.079, 0.226, s * 1.41, slate, j === 0);
    }
    bulb(offset(a, 0, -0.061, r * 0.807), r * 0.68, 0.122, 0.115, i % 2 ? '#885744' : '#ae6a46');
  }
  crown(tools);
  // Cola en S, con el extremo afilado y armado por ambos lados.
  function tail(t) {
    const a = PI * 1.23 * t;
    return [1.01 * (1 - cos(a)), 0.28 + 0.72 * (1 - t) ** 3 + 0.18 * t * t, -0.93 - 1.54 * sin(a) - 0.58 * t];
  }
  for (let i = 0; i < 12; i++) {
    const a = tail(i / 12),
      b = tail((i + 1) / 12),
      r = 0.414 - i * 0.025;
    joint('tail' + i, i ? 'tail' + (i - 1) : 'torso', a);
    tube([a, b], [r, r - 0.018], rock);
    bulb(a, r, r, r, slate);
    spike(offset(a, 0, r * 0.71, 0), offset(a, 0.08, r * 1.86, -0.16), r * 0.39, rock, gold);
    if (detail || i > 7)
      for (const s of sides) {
        const n = (PI * 1.23 * i) / 12;
        const d = (f) => offset(a, s * f * cos(n), r * 0.22, s * f * sin(n));
        spike(d(r * 0.72), offset(d(r * (i > 8 ? 2.16 : 1.41)), 0, 0.105, -0.121), r * 0.34, rock, gold);
        bulb(d(0.95 * r), 0.036, 0.041, 0.045, lava, 0.75);
      }
  }
  spike(tail(1), offset(tail(1), -0.29, 0.155, 0.395), 0.155, slate, ivory);
  for (const s of sides) {
    legs(tools, s, false);
    legs(tools, s, true);
    wing(tools, s);
  }
  return tools.finish();
}
