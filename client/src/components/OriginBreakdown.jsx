import { originBreakdown } from '../lib/origins.js';
import { useCompendiumNames } from './wizard/CreatorSelection.jsx';

const KINDS = [['skills', 'Habilidades'], ['languages', 'Idiomas'], ['tools', 'Herramientas']];

/** Qué habilidad, idioma o herramienta viene de cada fuente. */
export default function OriginBreakdown({ char, raceDetail, classDetail }) {
  const names = useCompendiumNames('proficiencies', char.campaign_id);
  const languages = useCompendiumNames('languages', char.campaign_id);
  const sources = originBreakdown(char, { raceDetail, classDetail, names, languages });
  if (!sources.length) return <p className="text-sm text-bone/60">Sin competencias todavía.</p>;
  return (
    <dl className="grid gap-3 sm:grid-cols-2" data-testid="desglose-competencias">
      {sources.map((source) => (
        <div key={source.id} className="min-w-0 rounded-sm border border-bone/15 p-3" data-source={source.id}>
          <dt className="text-xs font-semibold uppercase tracking-wider text-gold">{source.title}</dt>
          {KINDS.filter(([kind]) => source[kind].length).map(([kind, label]) => (
            <dd key={kind} className="mt-1 text-sm text-bone/80"><span className="text-bone/55">{label}: </span>{source[kind].join(', ')}</dd>
          ))}
        </div>
      ))}
    </dl>
  );
}
