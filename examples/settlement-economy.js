import {createPasture} from './pasture.js';

const roles = ['Builder', 'Forager', 'Woodcutter', 'Mason', 'Farmer', 'Hunter', 'Dairy farmer', 'Herder',
  'Hemp grower', 'Cotton grower', 'Weaver', 'Miner', 'Smith', 'Vintner', 'Brewer', 'Warden'];
export const familyTrades = ['home', 'berries', 'wood', 'stone', 'grain', 'game', 'cheese', 'meat',
  'hemp', 'cotton', 'cloth', 'iron', 'gear', 'wine', 'beer', 'defence'];
const products = {
  wood: ['chop', 4, 1], stone: ['quarry', 3, 2], iron: ['mine', 2, 3], berries: ['gather', 8, 1],
  hemp: ['harvest', 4, 1], cotton: ['pick', 4, 1], grapes: ['harvest', 4, 2],
  milk: ['milk', 4, 2], meat: ['butcher', 5, 3], game: ['hunt', 4, 3],
  grain: ['harvest', 8, 1], beer: ['brew', 2, 5, {grain: 3}], wine: ['press', 2, 6, {grapes: 3}],
  cheese: ['churn', 2, 6, {milk: 3}], cloth: ['weave', 2, 5, {hemp: 2, cotton: 2}],
  gear: ['forge', 1, 12, {iron: 2, cloth: 1, wood: 1}]
};
const foods = ['berries', 'grain', 'game', 'meat', 'cheese', 'milk'];
const capacity = 128;
const count = (value, maximum, fallback = 0) => Number.isSafeInteger(value) && value >= 0 ? Math.min(value, maximum) : fallback;

function homeCost(target) {
  const cost = {wood: 4 + Math.floor(target / 4), stone: 3 + Math.floor(target / 5)};
  if (target >= 6) cost.game = 1;
  if (target >= 8) cost.cheese = 1;
  if (target >= 9) cost.meat = 1;
  if (target >= 11) cost.cloth = 1;
  if (target >= 13) cost.gear = 1;
  if (target >= 15) cost.wine = 1;
  if (target >= 16) cost.beer = 1;
  return cost;
}

export function createSettlementEconomy(saved, haulers) {
  let families = Math.max(1, count(saved?.families, roles.length, 1));
  let day = Math.max(1, count(saved?.day, Number.MAX_SAFE_INTEGER, 1));
  let hungry = count(saved?.hungry, families);
  let defence = count(saved?.defence, roles.length);
  let gold = count(saved?.gold, Number.MAX_SAFE_INTEGER);
  const stock = Object.fromEntries(Object.keys(products).map(kind => [kind,
    count(saved?.stock?.[kind], capacity, kind === 'berries' && !saved ? 4 : 0)]));
  let granary = Math.max(24, stock.grain, count(saved?.granary, capacity));
  let alarm = count(saved?.alarm, 4);
  const pasture = createPasture(saved?.pasture,stock,saved?.herd);
  const expansion = {wood: 6, stone: 4};
  const needsSpace = () => families >= 5 && granary < capacity && stock.grain + products.grain[1] >= granary;
  const turns = roles.map((role, index) => count(saved?.turns?.[index], Number.MAX_SAFE_INTEGER - 1));
  const pending = Array(roles.length).fill(null);
  const food = () => foods.reduce((total, kind) => total + stock[kind], pasture.stored);
  const status = () => ({day, families, food: food(), hungry, defence, gold, granary, alarm, herd:pasture.herd,pasture:pasture.snapshot(),
    expansion:needsSpace()?{...expansion}:null, stock: {...stock}, roles: roles.slice(0, families)});
  const snapshot = () => ({...status(), turns: turns.slice()});
  const defenceGoal = () => Math.min(roles.length, families + 1 + alarm);
  const costOf = site => {
    if (site === 'storage') return expansion;
    if (site === 'home') return homeCost(families + 1);
    if (site === 'defence') return defence >= 10 ? {wood: 2, stone: 1, gear: 1} : {wood: 2, stone: 1};
    return products[site][3] ?? {};
  };
  const missing = cost => Object.keys(cost).find(kind => stock[kind] < cost[kind]);

  function plan(familyIndex) {
    if (food() < families + hungry && familyIndex <= 2) return 'berries';
    if (familyIndex === 1 && families < roles.length && defence < defenceGoal()) return 'defence';
    if (familyIndex === 1 && needsSpace()) return 'storage';
    if (familyIndex === 5) return stock.grain < 48 && stock.grain + 8 <= granary ? 'grain' : undefined;
    if (familyIndex === 1 && families < roles.length) {
      if (food() < 2 * (families + 1) + hungry) return 'berries';
      return 'home';
    }
    if (familyIndex === 1) return ['gear', 'cloth', 'cheese', 'beer', 'wine'].find(kind => stock[kind] < 12);
    const site = familyTrades[familyIndex - 1];
    if (site === 'meat' && food() >= families * 2 && stock.meat >= 1) return;
    if (site === 'defence') return defence < defenceGoal() ? site : undefined;
    return stock[site] < 24 ? site : undefined;
  }

  function nextJob(familyIndex) {
    if (!Number.isInteger(familyIndex) || familyIndex < 1 || familyIndex > families) return null;
    const index = familyIndex - 1;
    if (pending[index]) return {...pending[index]};
    if (familyIndex === 8 || familyIndex === 4 && families >= 5 && families < 8) {
      const chore = pasture.next();
      if (chore) {
        pending[index] = {...chore, familyIndex, pasture:true, id:`${familyIndex}:${turns[index]}:${chore.site}`};
        return {...pending[index]};
      }
    }
    let site = plan(familyIndex);
    if (!site) return null;
    for (let ingredient = missing(costOf(site)); ingredient; ingredient = missing(costOf(site))) site = ingredient;
    if (site === 'meat' && !pasture.surplus() || site === 'milk' && !pasture.canMilk()) return null;
    if (site === 'wood' && haulers && !haulers[index].canLog) return null;
    if (site === 'grain' && stock.grain + 8 > granary) return null;
    const action = site === 'home' || site === 'storage' ? 'build' : site === 'defence' ? 'fortify' : products[site][0];
    const job = {familyIndex, site, action, id: `${familyIndex}:${turns[index]}:${site}`};
    if (site === 'meat') job.kind = pasture.surplus();
    if (site === 'home') job.targetFamily = families + 1;
    pending[index] = job;
    return {...job};
  }

  function complete(job) {
    const familyIndex = job?.familyIndex;
    if (!Number.isInteger(familyIndex) || familyIndex < 1 || familyIndex > families) return false;
    const index = familyIndex - 1;
    const expected = pending[index];
    if (!expected || Object.keys(expected).some(key => job[key] !== expected[key])) return false;
    pending[index] = null;
    turns[index] = (turns[index] + 1) % Number.MAX_SAFE_INTEGER;
    const {site} = expected;
    if (expected.pasture) return pasture.complete(expected);
    const cost = costOf(site);
    if (missing(cost)) return false;
    if (site === 'home' && (expected.targetFamily !== families + 1 || defence < defenceGoal() ||
      food() < families + 1 + hungry + (cost.game ?? 0) + (cost.cheese ?? 0) + (cost.meat ?? 0))) return false;
    if (site === 'defence' && defence >= defenceGoal()) return false;
    if (site === 'storage' && !needsSpace()) return false;
    if (site === 'grain' && stock.grain + 8 > granary) return false;
    if (needsSpace() && site !== 'storage' && site !== 'defence' &&
      Object.keys(expansion).some(kind => cost[kind] && stock[kind] - cost[kind] < expansion[kind])) return false;
    if (products[site] && stock[site] >= capacity) return false;
    for (const [kind, amount] of Object.entries(cost)) stock[kind] -= amount;
    if (site === 'home') families++;
    else if (site === 'storage') granary = Math.min(capacity, granary + 24);
    else if (site === 'defence') defence++;
    else {
      const yieldCount = site === 'milk' ? pasture.milk() : site === 'meat' ? pasture.harvest(expected.kind) : products[site][1];
      if (!yieldCount) return false;
      stock[site] = Math.min(capacity, stock[site] + yieldCount);
    }
    return true;
  }

  function trade(kind, quantity = 1) {
    if (typeof kind !== 'string' || !Object.hasOwn(products, kind) || !Number.isSafeInteger(quantity) ||
      quantity < 1 || quantity > stock[kind]) return 0;
    if (needsSpace() && stock[kind] - quantity < (expansion[kind] ?? 0)) return 0;
    const earned = quantity * products[kind][2];
    if (!Number.isSafeInteger(gold + earned)) return 0;
    stock[kind] -= quantity;
    gold += earned;
    return earned;
  }

  function advanceDay() {
    day = Math.min(Number.MAX_SAFE_INTEGER, day + 1);
    pasture.dawn();
    hungry = families - pasture.eat(families);
    for (const kind of foods) {
      const eaten = Math.min(stock[kind], hungry);
      stock[kind] -= eaten;
      hungry -= eaten;
    }
    if (day % 7 === 0 && defence > 0) defence--;
    return status();
  }

  function raidStores(kind, take = false, amount = 1) {
    if (kind === 'cow' && families >= 3 && pasture.canTakeCow() && amount === 1) {
      if (take) { pasture.takeCow(); alarm = Math.min(4,alarm+2); }
      return true;
    }
    if (families < 3 || !['wood','grain','meat'].includes(kind) || !Number.isSafeInteger(amount) || amount < 1 || stock[kind] < amount) return false;
    if (take) { stock[kind] -= amount; alarm = Math.min(4,alarm+1); }
    return true;
  }

  function restore(kind) {
    if (kind === 'cow') return pasture.returnCow();
    if (!['wood','grain','meat'].includes(kind) || stock[kind] >= (kind === 'grain' ? granary : capacity)) return false;
    stock[kind]++;
    return true;
  }
  return {snapshot, status, nextJob, complete, trade, advanceDay, raidStores, restore, pasture, get herd(){return pasture.herd;}};
}
