import { CLIMATE, DECIDE_INTERVAL, FIRE, FLOCK, MARSH, RIDE, SHEPHERD, SPECIES, STALK, TICKS_PER_DAY, WARY, WEATHER, ZONES } from './config';
import { dayOf, daylight, seasonOf } from './calendar';
import { Zone } from './habits';
import { Index, arrived, isHunter, jostle, move, zoneOf } from './body';
import { decideDog, decideSheep, updateFlock } from './flock';
import { decideGrazer } from './grazers';
import { decideHunter, organisePacks, pursue, updateHunts } from './hunters';
import { checkIce, drink } from './ice';
import { chill, founder, inherit, runOf, swelter, upkeep, walkOf } from './genes';
import { taught } from './ambush';
import { bury, gaveBirth } from './lineage';
import { decideGoat, updateAlpine } from './alpine';
import { catchInsects, decideBuffalo, decideFrog, decideHeron, strike, updateMarsh } from './marsh';
import { inYard } from './obstacles';
import { eat } from './needs';
import { updatePowers } from './powers';
import { control } from './prowl';
import { rideOf } from './ride';
import { updateSettler } from './settlers';
import { updateShepherd } from './shepherd';
import { flowField, tileAt } from './terrain';
import { fadeTrust, getUsed } from './wary';
import { State, type Animal, type DeathCause, type Species, type World } from './types';

const index = new Index();

export function spawn(w: World, species: Species, x: number, y: number, age: number): Animal {
  const a: Animal = {
    id: w.nextId++,
    species,
    female: w.rng.chance(0.5),
    x,
    y,
    bound: 0,
    heading: w.rng.range(-Math.PI, Math.PI),
    energy: 0.75,
    water: 0.9,
    age,
    maxAge: SPECIES[species].maxAge * w.rng.range(0.75, 1.15),
    pregnant: 0,
    cooldown: 0,
    state: State.Wander,
    tx: x,
    ty: y,
    targetId: -1,
    chase: 0,
    offspring: 0,
    mate: 0,
    reserve: 0,
    food: null,
    intent: null,
    leader: 0,
    reasons: [],
    haunts: [],
    weary: 0,
    post: null,
    since: 0,
    alarmBy: -1,
    alarmUntil: 0,
    veer: 0,
    trust: 0,
    genes: founder(w, w.nextId - 1),
    sire: null,
  };
  w.animals.push(a);
  return a;
}

export function refreshBurrows(w: World) {
  const goals = w.terrain.land.filter((i) => w.burrow[i]);
  const field = flowField(w.terrain.water, goals);
  w.toBurrow = field.next;
  w.burrowDist = field.dist;
  w.burrowsDirty = false;
}

export function updateAnimals(w: World) {
  if (w.burrowsDirty) refreshBurrows(w);
  const day = dayOf(w.tick);
  const season = seasonOf(day);
  const light = daylight(day);
  index.rebuild(w.animals);
  const dead = (w.justDied = new Map<number, DeathCause>());
  const cold = Math.max(0, 5 - w.weather.temp + w.weather.snow * WEATHER.snowCold) * CLIMATE.coldPerDegree;
  const temp = w.weather.temp;
  const thirst = 1 + w.weather.heat * WEATHER.droughtThirst;
  if (w.tick % 30 === 1) organisePacks(w, index);
  updateHunts(w, index);
  updateFlock(w);
  updateShepherd(w);
  updateSettler(w);
  if (w.tick % TICKS_PER_DAY === 0) fadeTrust(w);
  if (w.tick % SHEPHERD.every === 0) getUsed(w, SHEPHERD.every);
  updateMarsh(w);
  updateAlpine(w);
  updatePowers(w, dead);

  // Con mới sinh được nối vào cuối mảng và chỉ bắt đầu sống từ tick sau.
  const count = w.animals.length;
  const ride = rideOf(w);
  for (let n = 0; n < count; n++) {
    const a = w.animals[n];
    if (dead.has(a.id)) continue;
    const s = SPECIES[a.species];

    const running = a.state === State.Flee || a.state === State.Hunt || a.state === State.Guard;
    const idle = a.state === State.Rest || a.state === State.Hide || a.state === State.Alert;
    const tame = a.species === 'sheep' || a.species === 'dog';
    const effort = running ? (tame ? FLOCK.trot : ride?.id === a.id ? RIDE.effort : 1.8) : a.intent === 'hibernate' ? MARSH.sleepCost : idle ? 0.55 : 1;
    a.age += 1 / TICKS_PER_DAY;
    a.energy -= (s.energyPerDay * upkeep(a.genes) * swelter(a.genes, temp) * effort * (1 + (cold ? cold * exposed(w, a) * chill(a.genes) : 0))) / TICKS_PER_DAY;
    a.water -= (s.thirstPerDay * thirst * swelter(a.genes, temp) * (idle ? 0.6 : 1)) / TICKS_PER_DAY;
    if (a.cooldown > 0) a.cooldown -= 1 / TICKS_PER_DAY;

    // Đói thì mới dùng tới mỡ hoặc mồi giấu.
    if (a.energy < 0.35 && a.reserve > 0) {
      const used = Math.min(a.reserve, 0.004);
      a.reserve -= used;
      a.energy += used;
    }

    const burning = w.burning.length > 0 && a.state !== State.Hide && w.fire[tileAt(a.x, a.y)] > 0;
    if (burning) a.energy -= FIRE.burn;

    if (a.energy <= 0) dead.set(a.id, burning ? 'fire' : 'hunger');
    else if (a.water <= 0) dead.set(a.id, 'thirst');
    else if (a.age > a.maxAge) dead.set(a.id, 'age');
    if (dead.has(a.id)) continue;

    if (a.pregnant > 0) {
      a.pregnant -= 1 / TICKS_PER_DAY;
      if (a.pregnant <= 0) giveBirth(w, a);
    }

    if (ride?.id === a.id) control(w, a, ride, index, dead);
    else if ((w.tick + a.id) % DECIDE_INTERVAL === 0) {
      if (a.species === 'sheep') decideSheep(w, a, index, season, light);
      else if (a.species === 'dog') decideDog(w, a, index, season, light);
      else if (a.species === 'frog') decideFrog(w, a, index, season, light);
      else if (a.species === 'heron') decideHeron(w, a, index, season, light);
      else if (a.species === 'buffalo') decideBuffalo(w, a, index, season, light);
      else if (a.species === 'goat') decideGoat(w, a, index, season, light);
      else if (isHunter(a)) decideHunter(w, a, index, season, light);
      else decideGrazer(w, a, index, season, light);
    }
    act(w, a, index, dead);
    if (w.iceShare && !dead.has(a.id)) checkIce(w, a, dead);
  }

  if (dead.size) {
    for (const a of w.animals) {
      const cause = dead.get(a.id);
      if (!cause) continue;
      w.deaths[a.species][cause]++;
      bury(w, a, cause, season === 3);
    }
    w.animals = w.animals.filter((a) => !dead.has(a.id));
  }
  jostle(w);
}

/** Phần cái lạnh mà con vật phải chịu ở chỗ đang đứng */
function exposed(w: World, a: Animal) {
  if (a.state === State.Hide) return CLIMATE.inBurrow;
  // Lông dài của dê núi, lông dày của cáo tuyết.
  if (a.species === 'goat' || (w.alpine && a.species === 'fox')) return CLIMATE.huddled;
  if (a.intent === 'huddle') return CLIMATE.huddled;
  // Trong lán có mái che và rơm ấm.
  if ((a.species === 'sheep' || a.species === 'dog') && inYard(w, a)) return CLIMATE.inBurrow;
  return zoneOf(w, a) === Zone.Forest ? CLIMATE.inForest : 1;
}

function giveBirth(w: World, a: Animal) {
  a.pregnant = 0;
  const s = SPECIES[a.species];
  a.cooldown = s.birthCooldown;
  a.energy -= 0.15;
  const n = w.rng.int(s.litter[0], s.litter[1]);
  a.offspring += n;
  // Con non nghiêng về giới đang thiếu, để đàn nhỏ không tuyệt chủng chỉ vì xui.
  let balance = 0;
  for (const b of w.animals) if (b.species === a.species) balance += b.female ? 1 : -1;
  const litter: Animal[] = [];
  for (let k = 0; k < n; k++) {
    const child = spawn(w, a.species, a.x, a.y, 0);
    child.genes = inherit(w, child.id, a.genes, a.sire);
    child.energy = 0.6;
    child.haunts = taught(a);
    child.trust = a.trust * WARY.taught;
    child.female = balance < 0 || (balance === 0 && w.rng.chance(0.5));
    balance += child.female ? 1 : -1;
    litter.push(child);
  }
  a.sire = null;
  gaveBirth(w, a, litter);
}

function act(w: World, a: Animal, index: Index, dead: Map<number, DeathCause>) {
  const run = runOf(a);
  if (a.species === 'heron') strike(w, a, index, dead);
  if (a.chase < 0) a.chase++;
  if (a.state === State.Hunt && isHunter(a) && rideOf(w)?.id !== a.id) return pursue(w, a, index, dead);
  if (a.state === State.Rest || a.state === State.Hide || a.state === State.Alert) return;

  if (!arrived(a)) {
    const fleeing = a.state === State.Flee;
    const snowbound = fleeing && a.species === 'deer' && seasonOf(dayOf(w.tick)) === 3 && zoneOf(w, a) !== Zone.Forest;
    const pace =
      a.species === 'sheep' && a.state === State.Travel ? FLOCK.drivePace : a.state === State.Travel ? ZONES.travelPace : a.state === State.Stalk && isHunter(a) ? STALK[a.species].pace : 1;
    const walk = a.state === State.Guard || a.intent === 'fly' || (a.species === 'heron' && a.state === State.Mate) ? run : walkOf(a) * pace;
    move(w, a, fleeing ? run * (snowbound ? ZONES.deerInSnow : 1) : walk);
    return;
  }

  const tile = tileAt(a.x, a.y);
  if (a.state === State.Eat && a.species === 'frog') catchInsects(w, a, index);
  else if (a.state === State.Eat) {
    eat(w, a, tile);
  } else if (a.state === State.Drink) drink(w, a, tile);
}
