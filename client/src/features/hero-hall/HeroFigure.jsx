import { Canvas, useThree } from '@react-three/fiber';
import Miniature from './Miniature.jsx';

function FittedFigure({ look, angle, preview }) {
  const size = useThree((state) => state.size);
  const zoom = Math.min(size.width / 2.95, size.height / 4.36);
  return (
    <group scale={zoom} rotation={[.134, angle, 0]} position={[0,-1.73*zoom,0]}>
      <Miniature preview={preview} visual={look.visual} />
    </group>
  );
}

export default function HeroFigure({ look, angle, preview }) {
  return (
    <Canvas orthographic camera={{ position: [0,0,1000], zoom: 1, far: 3000 }}
      frameloop="demand" dpr={[1,1.6]} gl={{ alpha: true, antialias: true }}>
      <hemisphereLight args={['#fff6df','#a4878f',1.45]} />
      <directionalLight position={[-4,6,4]} intensity={3.2} color="#ffdfae" />
      <directionalLight position={[4,3,-3]} intensity={5} color="#89ceff" />
      <directionalLight position={[-2,1,-3]} intensity={3} color="#ffac46" />
      <FittedFigure preview={preview} look={look} angle={angle} />
    </Canvas>
  );
}
