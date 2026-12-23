import { syncedLoad, syncedSave } from './cloudKv';
import { roundGrams } from './mealPrep';
import type { LibraryRecipe } from './recipeLibrary';

/**
 * The grocery list. It's built from the Meal Prep recipes you add, so changing how many servings you're making
 * changes the amounts, plus anything you type in yourself. Synced like the rest of the app.
 */

export type GroceryRecipe = {
  id: string;
  name: string;
  /** The portion Meal Prep sized the recipe to (1 = the recipe as written). */
  portion: number;
  /** How many of those portions you're making. */
  servings: number;
  ingredients: string[];
  addedAt: number;
};

export type GroceryExtra = { id: string; name: string; addedAt: number };

export type GroceryList = {
  recipes: GroceryRecipe[];
  extras: GroceryExtra[];
  /** Keys of items you've ticked off (see `itemKey`). */
  checked: string[];
};

export const EMPTY_LIST: GroceryList = { recipes: [], extras: [], checked: [] };

const KEY = 'wellness.groceryList.v1';

/** Changed on two devices at once: keep everything from both. */
function merge(a: GroceryList, b: GroceryList): GroceryList {
  const recipes = new Map<string, GroceryRecipe>();
  for (const r of [...(a?.recipes ?? []), ...(b?.recipes ?? [])]) if (!recipes.has(r.id) || r.addedAt > recipes.get(r.id)!.addedAt) recipes.set(r.id, r);
  const extras = new Map<string, GroceryExtra>();
  for (const x of [...(a?.extras ?? []), ...(b?.extras ?? [])]) extras.set(x.id, x);
  return { recipes: [...recipes.values()], extras: [...extras.values()], checked: [...new Set([...(a?.checked ?? []), ...(b?.checked ?? [])])] };
}

export async function loadGrocery(): Promise<GroceryList> {
  const list = await syncedLoad<GroceryList>(KEY, EMPTY_LIST, merge);
  return { ...EMPTY_LIST, ...list };
}

export async function saveGrocery(list: GroceryList): Promise<void> {
  await syncedSave(KEY, list);
}

export function addRecipe(list: GroceryList, r: LibraryRecipe, portion: number): GroceryList {
  const existing = list.recipes.find((x) => x.id === r.id);
  if (existing) return { ...list, recipes: list.recipes.map((x) => (x.id === r.id ? { ...x, servings: x.servings + 1 } : x)) };
  return { ...list, recipes: [...list.recipes, { id: r.id, name: r.name, portion, servings: 1, ingredients: r.ingredients, addedAt: Date.now() }] };
}

// ---- Turning ingredient lines into things to buy ----

export type Aisle = 'Produce' | 'Meat & fish' | 'Dairy & eggs' | 'Plant-based & fridge' | 'Bread & grains' | 'Cans & jars' | 'Frozen' | 'Pantry & spices' | 'Other';
export const AISLES: Aisle[] = ['Produce', 'Meat & fish', 'Dairy & eggs', 'Plant-based & fridge', 'Bread & grains', 'Cans & jars', 'Frozen', 'Pantry & spices', 'Other'];

export type GroceryItem = {
  key: string;
  name: string;
  /** Total grams, if the recipes give grams. */
  grams: number;
  /** Total count, for things like eggs. */
  count: number;
  /** Seasonings and the like with no amount: you probably have them already. */
  noAmount: boolean;
  aisle: Aisle;
  /** Names of the recipes that need it. */
  from: string[];
  extra?: boolean;
};

const FRACTIONS: Record<string, number> = { '¼': 0.25, '⅓': 1 / 3, '½': 0.5, '⅔': 2 / 3, '¾': 0.75 };
const NUM = '(\\d+(?:\\.\\d+)?)?([¼⅓½⅔¾])?';
const AMOUNT_START = new RegExp(`^${NUM}\\s+`);
/** Not things you buy. */
const SKIP = /^(water|hot water|cold water|ice water|about \d.*)$/i;
const PREP = /^(diced|sliced|cubed|chopped|toasted|drained|grated|halved|crumbled|patted dry|sliced thin|chunked|crushed|shredded|minced|peeled|rinsed|cooked|beaten)$/i;

type Part = { name: string; grams: number; count: number };

const num = (whole?: string, frac?: string) => (whole ? parseFloat(whole) : 0) + (frac ? FRACTIONS[frac] : 0);

/** "lemon, garlic, thyme" → three seasonings with no amount. */
function plainNames(text: string): Part[] {
  return text
    .replace(/\bif you have it\b/i, '')
    .split(/,\s*|\s+and\s+|\s*\+\s*/)
    .map((s) => s.replace(/^(a\s+)?(pinch|handful|squeeze|dash|splash|drizzle) of\s+/i, '').trim())
    .map((s) => s.replace(/,?\s*\boptional\b/i, '').trim())
    .filter((s) => s && !PREP.test(s) && !SKIP.test(s))
    .map((name) => ({ name, grams: 0, count: 0 }));
}

/** One ingredient line from a recipe, split into the separate things in it. */
export function parseLine(line: string): Part[] {
  const text = line.replace(/\s*\([^)]*\)/g, '').trim();
  // "6 g each cumin and paprika" → 6 g of each.
  const each = text.match(new RegExp(`^${NUM}\\s*g each\\s+(.+)$`, 'i'));
  if (each) {
    const g = num(each[1], each[2]);
    const names = plainNames(each[3]);
    // "kidney, black and pinto beans": the last word belongs to each of them.
    const last = names[names.length - 1]?.name.split(' ');
    if (last && last.length > 1 && names.slice(0, -1).every((p) => !p.name.includes(' '))) for (const p of names.slice(0, -1)) p.name = `${p.name} ${last[last.length - 1]}`;
    return names.map((p) => ({ ...p, grams: g }));
  }
  // "60 g onion and 60 g bell pepper, diced" → two things. Split only where the next piece starts with an amount.
  const pieces = text.split(new RegExp(`(?:,\\s*|\\s+and\\s+|\\s*\\+\\s*)(?=(?:\\d|[¼⅓½⅔¾])[^\\s]*\\s)`));
  const out: Part[] = [];
  for (const piece of pieces) {
    const m = piece.match(AMOUNT_START);
    if (!m || (!m[1] && !m[2])) {
      out.push(...plainNames(piece));
      continue;
    }
    const value = num(m[1], m[2]);
    let rest = piece.slice(m[0].length);
    const grams = /^g\s+/.test(rest);
    if (grams) rest = rest.replace(/^g\s+/, '');
    // "oil, garlic, ginger": the amount is for the first one, the rest are extras. ", diced" is just how to cut it.
    const [first, ...others] = rest.split(/\s*,\s*|\s*\+\s*/);
    if (!SKIP.test(first.trim())) out.push({ name: first.trim(), grams: grams ? value : 0, count: grams ? 0 : value });
    for (const o of others) if (!PREP.test(o.trim())) out.push(...plainNames(o));
  }
  return out;
}

/** Eggs and egg are the same thing to buy; so are "hard-boiled eggs". */
function canonical(name: string): string {
  let n = name.toLowerCase().replace(/\s+/g, ' ').trim();
  n = n.replace(/^hard-boiled /, '').replace(/^beaten /, '');
  if (n === 'egg') n = 'eggs';
  if (n === 'garlic clove' || n === 'garlic cloves' || n === 'cloves garlic') n = 'garlic';
  if (n === 'salt and pepper') n = 'salt';
  // "carrots" and "carrot", "potatoes" and "potato" are one item.
  if (/oes$/.test(n)) n = n.slice(0, -2);
  else if (/[^su]s$/.test(n) && n !== 'eggs' && !/\b(oats|greens|hummus|molasses|couscous|chives|brussels sprouts)$/.test(n)) n = n.slice(0, -1);
  return n;
}

export const itemKey = (name: string) => canonical(name);

const has = (n: string, words: string[]) => words.some((w) => new RegExp(`\\b${w}`).test(n));

export function aisleOf(name: string): Aisle {
  const n = name.toLowerCase();
  if (has(n, ['frozen', 'ice$', 'falafel'])) return 'Frozen';
  if (has(n, ['crushed tomato', 'diced tomato', 'tomato paste', 'marinara', 'salsa', 'broth', 'enchilada', 'coconut milk', 'pumpkin puree', 'olives', 'pickle', 'capers', 'beans', 'chickpeas', 'lentils', 'split peas', 'tuna', 'sardines'])) {
    return n.includes('green beans') ? 'Produce' : 'Cans & jars';
  }
  if (/\b(oil|powder|vinegar|seasoning|sauce|paste|spice|spray)$/.test(n) || has(n, ['peanut butter', 'almond butter', 'soy sauce', 'tamari', 'black pepper', 'black salt', 'sea salt', 'coconut flakes', 'pesto'])) return 'Pantry & spices';
  if (has(n, ['chicken', 'turkey', 'beef', 'sirloin', 'steak', 'pork', 'lamb', 'salmon', 'shrimp', 'cod', 'fish', 'sausage', 'bacon', 'ham\\b', 'crab', 'scallops'])) return 'Meat & fish';
  if (has(n, ['squash'])) return 'Produce';
  // Soy and almond milk, tofu and the like sit in the fridge, but they aren't dairy, so they get their own group.
  if (has(n, ['(almond|soy|oat|rice|cashew|coconut|pea|plant|hemp) milk', 'dairy-free', 'vegan', 'tofu', 'tempeh', 'seitan', 'hummus', 'edamame', 'guacamole', 'kimchi', 'miso'])) return 'Plant-based & fridge';
  if (has(n, ['eggs?$', 'egg whites', 'milk', 'yogurt', 'skyr', 'kefir', 'cheese', 'cheddar', 'feta', 'parmesan', 'mozzarella', 'ricotta', 'paneer', 'halloumi', 'queso', 'butter\\b', 'cottage', 'tzatziki', 'cream'])) return 'Dairy & eggs';
  if (has(n, ['bread', 'tortilla', 'pita', 'bagel', 'muffin', 'ciabatta', 'baguette', 'naan', 'oats', 'rice', 'quinoa', 'pasta', 'spaghetti', 'noodles', 'couscous', 'bulgur', 'farro', 'barley', 'polenta', 'cornmeal', 'gnocchi', 'crackers', 'granola', 'flour', 'bun', 'wrap', 'dough', 'popcorn'])) return 'Bread & grains';
  if (
    has(n, [
      'spinach', 'bell pepper', 'peppers?$', 'onion', 'garlic', 'ginger', 'tomato', 'cucumber', 'lettuce', 'romaine', 'greens', 'avocado', 'banana', 'apple', 'berr', 'blueberr', 'strawberr', 'raspberr', 'mango', 'pineapple', 'grape',
      'cherr', 'lemon', 'lime', 'broccoli', 'zucchini', 'carrot', 'celery', 'mushroom', 'potato', 'cauliflower', 'asparagus', 'green beans', 'cabbage', 'coleslaw', 'sprouts', 'parsley', 'cilantro', 'basil',
      'mint', 'dill', 'chives', 'sage', 'corn\\b', 'kale', 'bok choy', 'salad', 'orange', 'pear', 'peach', 'kiwi', 'melon', 'watermelon', 'cantaloupe', 'eggplant', 'scallion', 'jalape', 'fruit', 'vegetables', 'veggie', 'peas', 'arugula', 'beet', 'radish', 'artichoke', 'lemongrass',
    ])
  )
    return 'Produce';
  if (
    has(n, [
      'oil', 'salt', 'pepper', 'spice', 'cumin', 'paprika', 'cinnamon', 'nutmeg', 'turmeric', 'oregano', 'thyme', 'rosemary', 'herbs', 'seasoning', 'garam', 'masala', 'curry', 'coriander', 'chili', 'chipotle', 'cardamom', 'fenugreek', 'sumac', 'za', 'star anise', 'bay leaf', 'horseradish', 'worcestershire', 'gochujang', 'harissa', 'mirin',
      'honey', 'maple', 'syrup', 'sugar', 'sauce', 'vinegar', 'vinaigrette', 'mustard', 'tahini', 'nut', 'almond', 'walnut', 'pecan', 'pistachio', 'cashew', 'seed', 'chia', 'hemp', 'chocolate', 'cocoa', 'dates', 'dried', 'trail mix', 'nori', 'peanut', 'cornstarch',
      'vanilla', 'baking', 'sriracha', 'glaze', 'dressing', 'ranch', 'raisin', 'protein powder', 'coffee', 'espresso', 'breadcrumbs', 'stock', 'mayo', 'ketchup', 'jam', 'yeast',
    ])
  )
    return 'Pantry & spices';
  return 'Other';
}

const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/** Everything to buy, added up across recipes and servings, sorted by aisle. */
export function buildItems(list: GroceryList): GroceryItem[] {
  const byKey = new Map<string, GroceryItem>();
  for (const r of list.recipes) {
    const factor = r.portion * r.servings;
    for (const line of r.ingredients) {
      for (const p of parseLine(line)) {
        const key = itemKey(p.name);
        if (!key) continue;
        const item = byKey.get(key) ?? { key, name: cap(key === 'eggs' ? 'eggs' : p.name.trim()), grams: 0, count: 0, noAmount: true, aisle: aisleOf(p.name), from: [] };
        // A recipe that gives egg in grams ("15 g beaten egg"): about 50 g to an egg.
        if (key === 'eggs' && p.grams) item.count += (p.grams / 50) * factor;
        else {
          item.grams += p.grams * factor;
          // Whole things like eggs: round each serving the way the recipe card does, so the two agree.
          if (p.count) item.count += Math.max(1, Math.round(p.count * r.portion)) * r.servings;
        }
        if (p.grams || p.count) item.noAmount = false;
        if (!item.from.includes(r.name)) item.from.push(r.name);
        byKey.set(key, item);
      }
    }
  }
  for (const x of list.extras) {
    const key = `extra:${x.id}`;
    byKey.set(key, { key, name: x.name, grams: 0, count: 0, noAmount: false, aisle: aisleOf(x.name), from: [], extra: true });
  }
  return [...byKey.values()].sort((a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle) || a.name.localeCompare(b.name));
}

/** "450 g", "1.2 kg", "3", or "" for a seasoning. Counts round up, since you can't buy part of an egg. */
export function amountLabel(item: GroceryItem): string {
  const parts: string[] = [];
  if (item.count) parts.push(String(Math.ceil(item.count - 0.01)));
  if (item.grams) {
    const g = roundGrams(item.grams);
    parts.push(g >= 1000 ? `${(Math.round(g / 100) / 10).toLocaleString()} kg` : `${g} g`);
  }
  return parts.join(' + ');
}

/** Plain text you can paste into Notes or a message. */
export function listText(items: GroceryItem[], checked: Set<string>): string {
  const left = items.filter((i) => !checked.has(i.key));
  const lines = ['Grocery list', ''];
  for (const aisle of AISLES) {
    const xs = left.filter((i) => i.aisle === aisle);
    if (!xs.length) continue;
    lines.push(aisle);
    for (const i of xs) {
      const amt = amountLabel(i);
      lines.push(`☐ ${i.name}${amt ? ` · ${amt}` : ''}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}
