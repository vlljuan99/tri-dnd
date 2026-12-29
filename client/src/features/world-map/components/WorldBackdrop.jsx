// Fondo de un mapa de mundo. Sin imagen se pinta un pliego con cuadrícula: los
// lugares se colocan y se recorren igual.
const GRID = 'linear-gradient(rgb(214 180 93 / 0.09) 1px, transparent 1px), linear-gradient(90deg, rgb(214 180 93 / 0.09) 1px, transparent 1px)';

export default function WorldBackdrop({ map, className = '', heightClass, ...props }) {
  if (map.imageUrl) {
    return (
      <img src={map.imageUrl} alt={map.name} draggable={false} className={`${heightClass} w-auto ${className}`} {...props} />
    );
  }
  return (
    <div
      role="img"
      aria-label={`${map.name}, sin imagen`}
      style={{ backgroundImage: GRID, backgroundSize: '5% 7.5%' }}
      className={`aspect-[3/2] w-[min(70rem,calc((100vh-13rem)*1.5))] max-w-full bg-night-900 ${className}`}
      {...props}
    />
  );
}
