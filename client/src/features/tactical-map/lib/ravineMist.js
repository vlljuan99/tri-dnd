// El fondo y la roca usan la misma muestra en píxeles de pantalla.
// El cuarto canal modula la altura aparente de los jirones de niebla.
export const mistField = `
  uniform sampler2D haze;
  uniform vec3 mistView;
  uniform vec3 mistTint;
  uniform float valley;
  vec4 readMist() {
    vec2 coord = gl_FragCoord.xy / mistView.xy - .5;
    vec2 uv = coord * vec2(mistView.x / mistView.y, 1.) * .72;
    vec2 drift = mistView.z * vec2(.005, -.001);
    float fog = texture2D(haze, uv + drift).r;
    fog = mix(fog, texture2D(haze, uv * 1.9 - drift + fog * .09).r, .42);
    float rim = 1. - smoothstep(.14, .72, length(coord));
    vec3 shade = vec3(.002, .003, .006) + mistTint * (.12 + .88 * rim) * pow(fog, 2.7);
    if (valley > 0.) {
      float veil = texture2D(haze, uv * vec2(1.7, 4.1) - drift * .8 + fog * .17).r;
      fog = mix(fog, veil, .35);
      shade += mistTint * (.11 + rim) * smoothstep(.26, .83, fog) * .39;
    }
    return vec4(shade, fog);
  }
`;

// Mezclar tras el mapeo tonal, en el mismo espacio lineal que el cielo.
// Así el último anillo coincide con el fondo incluso al cambiar la hora.
// Se mantiene la profundidad opaca y la senda queda fuera del efecto.
export function patchRavineMist(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = 'attribute float mistDepth; varying float vMistDepth;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', `#include <begin_vertex>
    vMistDepth = mistDepth;`
  );
  shader.fragmentShader = mistField + '\nvarying float vMistDepth;\n' + shader.fragmentShader.replace(
    '#include <colorspace_fragment>', `
    if (vMistDepth > .0) {
      vec4 cloud = readMist();
      float curtain = smoothstep(.0, .90, vMistDepth + (cloud.a - .45) * .35 * sin(vMistDepth * 3.141593));
      vec3 scatter = mistTint * cloud.a * curtain * (1. - curtain) * 1.14;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, cloud.rgb, curtain) + scatter;
    }
    #include <colorspace_fragment>`
  );
}
