// Decide qué grupos de pruebas de navegador necesita un despliegue. Recibe por
// la entrada estándar los archivos que cambian respecto a producción y escribe
// la matriz de GitHub Actions. «general» va siempre. Los recorridos del dragón,
// los más lentos, se saltan solo si TODO lo que cambia está en la lista de
// abajo. Un archivo desconocido, o una lista vacía, los ejecuta.
import { readFileSync } from 'node:fs';

const ajenosAlDragon = [
  /\.md$/,
  /^(docs\/|LICENSE$)/,
  /^server\/data\/translations\//,
  /^client\/src\/(pages\/|features\/(campaign-archive\/|main-menu\/MainMenu\.jsx$))/,
  /^e2e\/(creator-art|dice-reveal|hero-hall|hud|main-menu|primordial|privacy|smoke)\.spec\.js$/,
];

const cambios = readFileSync(0, 'utf8').split('\n').map((linea) => linea.trim()).filter(Boolean);
const dragon = !cambios.length || cambios.some((archivo) => !ajenosAlDragon.some((patron) => patron.test(archivo)));

console.log(JSON.stringify([
  { nombre: 'general', archivos: 'e2e.(?!primordial-(flight|combat))' },
  ...(dragon ? [
    { nombre: 'vuelo', archivos: 'primordial-flight' },
    { nombre: 'combate', archivos: 'primordial-combat' },
  ] : []),
]));
