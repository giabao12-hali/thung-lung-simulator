import { zoneLabels } from '../scene/Zones';
import { BIOMES, type Biome } from '../sim/biomes';

export function ZoneLabels({ biome }: { biome: Biome }) {
  return BIOMES[biome].zones.map((name, z) => (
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
