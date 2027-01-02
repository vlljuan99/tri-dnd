export const fluidVertexShader = `
  attribute float aOpacity;
  varying vec2 vCoord;
  varying float vOpacity;
  void main() {
    vCoord = uv;
    vOpacity = aOpacity;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Un solo programa para los cinco fluidos. La orilla sale del campo horneado
// del tablero: marca poca profundidad, espuma o costra enfriada según el tipo.
export const fluidFragmentShader = `
  precision highp float;
  uniform float uTime;
  uniform float uKind;
  uniform float uOpacity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform sampler2D boardField;
  uniform vec2 boardSize;
  varying vec2 vCoord;
  varying float vOpacity;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
      mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0., gain = .5;
    for (int i = 0; i < 4; i++) { sum += noise(p) * gain; p = mat2(1.6, 1.2, -1.2, 1.6) * p; gain *= .5; }
    return sum;
  }
  // Solo las dos octavas grandes, con la media de las que faltan: para deformar
  // basta y cuesta la mitad.
  float swell(vec2 p) { return noise(p) * .5 + noise(mat2(1.6, 1.2, -1.2, 1.6) * p) * .25 + .094; }
  float ripples(vec2 p) {
    // Trenes de onda cruzados y deformados: ondulan sin dejar garabatos.
    vec2 q = p + (vec2(noise(p * .9 + uTime * .05), noise(p * .9 + 19. - uTime * .04)) - .5) * 1.6;
    return (sin(dot(q, vec2(5.1, 2.3)) + uTime * .8) + sin(dot(q, vec2(-3.2, 5.9)) - uTime * .65)
      + sin(dot(q, vec2(9.3, -4.1)) + uTime * 1.1) * .5) * .16 + .5;
  }
  // Distancia a las grietas entre placas de costra.
  float cracks(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    float a = 9., b = 9.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 q = o + vec2(hash(i + o), hash(i + o + 41.)) - f;
      float d = dot(q, q);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return sqrt(b) - sqrt(a);
  }
  // Brillo de una superficie ondulada bajo la luz principal del tablero.
  float glint(vec2 p, float tight) {
    float h = ripples(p);
    vec3 n = normalize(vec3(h - ripples(p + vec2(.06, 0.)), .2, h - ripples(p + vec2(0., .06))));
    vec3 eye = normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]));
    return pow(max(0., dot(n, normalize(eye + normalize(vec3(-.4, .9, -.3))))), tight);
  }

  void main() {
    float bank = texture2D(boardField, (vCoord + 1.) / boardSize).b;
    // Fuera de la orilla no se ve nada: no hay nada que calcular
    if (bank <= .5 || vOpacity <= 0.) { gl_FragColor = vec4(0.); return; }
    float wave = noise(vCoord * 3.4 + uTime * .05) - .5;
    float shore = bank - .12 * abs(wave) - .055 * noise(vCoord * 9.7);
    float depth = smoothstep(.48, .98, shore + wave * .08);
    // El borde ondula hacia dentro: nunca moja una casilla seca.
    float edge = smoothstep(.5, .57, shore);
    vec3 color;
    float alpha;

    if (uKind < .5) {
      float drift = fbm(vCoord * 1.1 + uTime * .02);
      color = mix(uColorB, uColorA, depth * .85 + drift * .25);
      float foam = (1. - smoothstep(.02, .12, abs(depth - .1 - wave * .12))) * noise(vCoord * 11. + uTime * .2);
      color += vec3(.5, .58, .56) * foam * .42;
      color += vec3(.5, .66, .7) * glint(vCoord, 22.) * .11;
      alpha = mix(.28, .74, depth);
    } else if (uKind < 1.5) {
      vec2 p = vCoord * 1.25 + vec2(uTime * .035, uTime * .012);
      p += (vec2(swell(vCoord * 1.7 + uTime * .03), swell(vCoord * 1.7 + 17. - uTime * .02)) - .5) * .9;
      float gap = cracks(p);
      float heat = swell(vCoord * .7 - uTime * .04);
      float molten = 1. - smoothstep(.02, .16 + heat * .34, gap);
      vec3 crust = mix(vec3(.075, .035, .03), vec3(.3, .055, .02), heat) * (.7 + .6 * noise(vCoord * 9.));
      color = mix(crust, mix(vec3(.86, .16, .015), vec3(1., .72, .2), molten * molten), molten);
      color += vec3(.42, .07, 0.) * (1. - smoothstep(0., .5, gap)) * .6;
      color = mix(vec3(.09, .04, .03), color, smoothstep(0., .35, depth));
      alpha = 1.;
    } else if (uKind < 2.5) {
      float smoke = fbm(vCoord * .9 + vec2(uTime * .06, -uTime * .03) + fbm(vCoord * 1.6 - uTime * .04));
      color = mix(uColorA, uColorB, smoke);
      alpha = smoothstep(.2, .75, smoke) * 1.5;
      edge = smoothstep(.5, .8, bank);
    } else if (uKind < 3.5) {
      float sludge = fbm(vCoord * 1.5 + fbm(vCoord * 2.2 + uTime * .03));
      color = mix(uColorA, uColorB, sludge * .8);
      vec2 cell = floor(vCoord * 3.), at = fract(vCoord * 3.) - .5;
      float beat = fract(uTime * .22 + hash(cell));
      float d = length(at - (vec2(hash(cell + 3.), hash(cell + 7.)) - .5) * .5);
      float radius = beat * .2 * step(.6, hash(cell + 11.));
      color += uColorB * (1. - smoothstep(0., .04, abs(d - radius))) * (1. - beat) * .8 * step(.01, radius);
      color += vec3(.5, .56, .3) * glint(vCoord * .7, 60.) * .3;
      alpha = mix(.8, 1.3, depth);
    } else {
      float swirl = fbm(vCoord * 1.3 + vec2(uTime * .05, -uTime * .04) + fbm(vCoord * 2. + uTime * .05));
      float veins = 1. - smoothstep(0., .09, abs(swirl - .48));
      color = mix(uColorA, uColorB, swirl * .5) + uColorB * veins * (.45 + .2 * sin(uTime * 1.15));
      color += glint(vCoord, 80.) * .3;
      alpha = mix(.7, 1.25, depth);
    }
    gl_FragColor = vec4(color, clamp(uOpacity * alpha, 0., 1.) * vOpacity * edge);
  }
`;
