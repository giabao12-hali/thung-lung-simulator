import { zoneLabels } from '../scene/Zones';
import { ZONE_NAMES } from '../sim/habits';

export function ZoneLabels() {
  return ZONE_NAMES.map((name, z) => (
    <span
      key={name}
      className="zone-label"
      ref={(el) => {
        zoneLabels[z] = el;
      }}
    >
      {name}
    </span>
  ));
}
