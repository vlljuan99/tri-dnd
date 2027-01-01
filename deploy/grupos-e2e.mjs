// Decide qué grupos de pruebas de navegador necesita un despliegue. Recibe por
// la entrada estándar los archivos que cambian respecto a producción y escribe
// la matriz de GitHub Actions. «general» y «personajes» van siempre, separados
// para no agotar el tiempo de un trabajo. Los recorridos del dragón,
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

// Creador, ficha y taller. Lo que no encaje aquí cae en «general».
const personajes = '(auditoria-teclado|compartir|competencias|creador|creator|estilo|ficha|taller|turn-help|turno-entrenamiento|wizard)';

console.log(JSON.stringify([
  { nombre: 'general', archivos: `e2e.(?!primordial-(flight|combat)|${personajes})` },
  { nombre: 'personajes', archivos: `e2e.${personajes}` },
  ...(dragon ? [
    { nombre: 'vuelo', archivos: 'primordial-flight' },
    { nombre: 'combate', archivos: 'primordial-combat' },
  ] : []),
]));
