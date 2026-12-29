import { Sigil } from '../../features/main-menu/GameArt.jsx';
import { inputClass } from './styles.js';

export default function StepCampana({ char, patch, campaigns }) {
  return <div className="wizard-origin">
    <div className="wizard-landscape">
      <p>¿Dónde empieza tu aventura?</p>
      <span>Elige una campaña o crea un personaje para llevarlo a una mesa más adelante.</span>
    </div>
    <label className="flex min-w-0 flex-col gap-2">
      <span className="wizard-caption"><Sigil name="map" size={18} /> Tu campaña</span>
      <select className={inputClass} value={char.campaign_id ?? ''}
        onChange={(e) => patch({ campaign_id: e.target.value ? Number(e.target.value) : null })}>
        <option value="">Sin campaña por ahora</option>
        {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <span>La campaña fija hasta qué nivel subes al empezar y permite elegir las especies y clases que comparte tu DM.</span>
    </label>
    <div className="wizard-hint">
      <Sigil name="hero" size={30} />
      <p>Empieza por la especie y la clase. En <strong>Identidad</strong> podrás darle nombre, pintar su miniatura y elegir un retrato.</p>
    </div>
  </div>;
}
