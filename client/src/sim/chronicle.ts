import { dayOf } from './calendar';
import type { ChronicleEntry, World } from './types';

const MAX_ENTRIES = 400;

export function record(w: World, kind: ChronicleEntry['kind'], text: string, who?: number) {
  w.chronicle.push({ day: dayOf(w.tick), kind, text, who });
  if (w.chronicle.length > MAX_ENTRIES) w.chronicle.shift();
}
