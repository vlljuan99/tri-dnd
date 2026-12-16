import { useState } from 'react';
import { api } from '../../api.js';
import { defaults, paints } from './palette.js';

const labels = {
  ivory: 'Marfil', sand: 'Arena', umber: 'Siena', ebony: 'Ébano', jade: 'Jade', ash: 'Ceniza',
  copper: 'Cobre', wine: 'Granate', coal: 'Carbón', chestnut: 'Castaño', auburn: 'Caoba',
  wheat: 'Trigo', silver: 'Plata', snow: 'Nieve', pine: 'Pino', sea: 'Mar', indigo: 'Índigo',
  ochre: 'Ocre', gold: 'Oro', slate: 'Pizarra', moss: 'Musgo', class: 'De clase',
};
const groups = {
  Figura: [
    ['height','Estatura', { short: 'Baja', normal: 'Media', tall: 'Alta' }],
    ['physique','Complexión', { slim: 'Delgada', regular: 'Media', stout: 'Robusta' }],
    ['skin','Piel',['ivory','sand','umber','ebony','jade','ash','copper','wine']],
    ['pose','Pose',{ guard:'Guardia', advance:'Avance', rest:'Reposo' }],
  ],
  Cabeza: [
    ['head','Cabeza',{ auto:'Según equipo y clase', open:'Descubierta', hood:'Capucha' }],
    ['hair','Peinado',{ cropped:'Corto', braid:'Trenzas', mane:'Melena', crest:'Cresta', bald:'Rapado' }],
    ['beard','Barba',{ none:'Sin barba', short:'Corta', long:'Larga' }],
    ['hairColor','Cabello',['coal','chestnut','auburn','wheat','silver','snow']],
  ],
  Pintura: [
    ['cloth','Capa',['class','wine','pine','sea','indigo','ochre','ivory','coal']],
    ['trim','Metal',['gold','silver','copper']],
    ['base','Peana',['slate','moss','sand','snow']],
  ],
};

export default function Workshop({ hero, visual, setPaint, onSave, onClose, webGL }) {
  const [tab, setTab] = useState('Figura');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selected = { ...defaults(visual), ...visual.paint };
  const dragon = visual.race === 'dragonborn';
  function choose(key, value) {
    const next = { ...visual.paint, [key]:value };
    if (key === 'hair') next.head = 'open';
    setPaint(next);
  }
  async function save() {
    setBusy(true);
    try {
      const { character } = await api('/characters/' + hero.id, { method: 'PUT', body: { miniature: visual.paint } });
      onSave(character);
    } catch (cause) {
      setError(cause.message);
      setBusy(false);
    }
  }
  return (
    <section className="paint-workshop" aria-label="Personalizar miniatura">
      <h3>{hero.name}</h3>
      <p className="hero-muted">{webGL ? 'Los cambios de aspecto no alteran la ficha ni el tamaño en el tablero.' : 'Vista previa 3D no disponible en este dispositivo.'}</p>
      <div className="hero-modes">
        {Object.keys(groups).map((name) => <button key={name} onClick={() => setTab(name)} aria-pressed={tab === name}>{name}</button>)}
      </div>
      <fieldset disabled={busy}>
        {groups[tab].map(([key,title,options]) => {
          if (dragon && ['hair','hairColor','beard'].includes(key)) return null;
          return Array.isArray(options) ? (
            <fieldset key={key} className="paint-swatches">
              <legend>{title} · {labels[selected[key]]}</legend>
              {options.map((color) => (
                <button key={color} title={labels[color]} aria-label={title + ' · ' + labels[color]}
                  aria-pressed={selected[key] === color} onClick={() => choose(key,color)}>
                  <span style={{ background: paints[color] ?? 'conic-gradient(#4e688d,#902e35,#4e688d)' }} />
                </button>
              ))}
            </fieldset>
          ) : (
            <label key={key}>{title}
              <select value={selected[key]} onChange={(e) => choose(key,e.target.value)}>
                {Object.entries(options).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          );
        })}
        {tab === 'Cabeza' && <p className="hero-muted">{dragon ? 'El dracónido conserva sus escamas y cuernos.' : 'Elegir peinado descubre la cabeza para que puedas verlo.'}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="hero-actions">
          <button className="hero-upgrade" onClick={save}>{busy ? 'Guardando…' : 'Guardar miniatura'}</button>
          <button onClick={onClose}>Cancelar</button>
        </div>
        <button className="hero-remove" onClick={() => setPaint({})}>Restablecer apariencia</button>
      </fieldset>
    </section>
  );
}
