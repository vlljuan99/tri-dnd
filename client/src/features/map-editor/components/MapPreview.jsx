import { useEffect, useMemo, useRef, useState } from 'react';
import { composeBoardFromMap } from '../../tactical-map/domain/composite.js';
import { buildBoardElevation } from '../../tactical-map/domain/pathfinding.js';
import TacticalMapCanvas from '../../tactical-map/components/TacticalMapCanvas.jsx';

const ignore = () => {};

// Vista del DM. No se monta el controlador de la partida ni se envían comandos a la mesa.
export default function MapPreview({ source, floorId, onClose }) {
  const panel = useRef();
  const [grid, setGrid] = useState(true);
  const [command, setCommand] = useState(null);
  const map = useMemo(() => {
    const { characterTokens, serverTokens, ...floor } = composeBoardFromMap(source, floorId);
    return { ...floor, id: 'preview-' + source.id, tokens: [...characterTokens, ...serverTokens] };
  }, [source, floorId]);
  const board = useMemo(() => ({ gridSize: map.gridSize, elevation: buildBoardElevation(map) }), [map]);
  const terrain = useMemo(() => map.rooms.flatMap(room => room.terrainCells.map(([c,r]) =>
    ({ col: room.col+c, row: room.row+r }))), [map]);
  useEffect(() => {
    const node = panel.current;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog ref={panel} onCancel={onClose} aria-label="Vista previa 3D"
      className="m-auto h-[92dvh] w-[96vw] overflow-hidden rounded-md border border-gold/40 bg-night-950 p-0 text-bone backdrop:bg-black/80">
      <div className="flex h-full flex-col">
        <div className="flex flex-wrap items-center gap-3 border-b border-gold/25 px-4 py-3 text-xs">
          <span className="mr-auto font-display text-gold">{map.name} · Vista del DM</span>
          <button type="button" onClick={() => setCommand({ type: 'rotate', dir: 1 })}>Girar</button>
          <button type="button" onClick={() => setCommand({ type: 'reset-view' })}>Restablecer</button>
          <button type="button" aria-pressed={grid} onClick={() => setGrid(!grid)}>{grid ? 'Ocultar' : 'Mostrar'} rejilla</button>
          <button type="button" className="rounded border border-gold/50 px-3 py-1 text-gold" onClick={onClose}>Volver al plano</button>
        </div>
        <div className="relative min-h-0 flex-1">
          <TacticalMapCanvas map={map} board={board} campaignName={map.name} role="dm" figures showGrid={grid}
            cinema={0} cameraCommand={command} terrainCells={terrain} onSelectToken={ignore} onGroundClick={ignore} />
        </div>
      </div>
    </dialog>
  );
}
