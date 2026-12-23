import { useMemo } from 'react';
import { Color } from 'three';

const colors = { head: '#ff7536', torso: '#ac4934', tail: '#cf9460', leftWing: '#45bfce', rightWing: '#45bfce' };

// Todas las casillas en una sola geometría. La malla no intercepta la selección
// del suelo ni las fichas que se encuentren bajo las alas.
export default function DragonFootprint({ anatomy, selected, size, plan }) {
  const { vertices, tint } = useMemo(() => {
    const positions = [], shades = [];
    for (const [part, cells] of Object.entries(anatomy.zones)) {
      const lost = anatomy.parts.some(p => p.id === part && p.state === 'inutilizada');
      const color = new Color(!plan && selected !== part ? '#7a4931' : lost ? '#564e54' : selected === part ? '#fff29b' : colors[part] ?? '#e9b562');
      const half = part.endsWith('Wing') ? .39 : .475;
      for (const [x,y] of cells) {
        for (const [dx,dy] of [[-1,-1],[-1,1],[1,1],[-1,-1],[1,1],[1,-1]]) {
          positions.push((x+dx*half)*size,0,(y+dy*half)*size);
          shades.push(color.r,color.g,color.b);
        }
      }
    }
    return { vertices: new Float32Array(positions), tint: new Float32Array(shades) };
  }, [anatomy, selected, size, plan]);
  return (
    <mesh position={[0,-.076,0]} raycast={() => null} renderOrder={3}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[vertices,3]} />
        <bufferAttribute attach="attributes-color" args={[tint,3]} />
      </bufferGeometry>
      <meshBasicMaterial vertexColors transparent opacity={plan ? .84 : selected ? .44 : .15} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}
