import type { AllergenId } from './mealPrep';

/**
 * Ingredients that contain an allergen (or fish/shellfish) without naming it, like the sesame in
 * Everything bagel seasoning or the anchovies in Worcestershire sauce.
 *
 * Meal Prep checks every recipe's ingredient lines against this list on top of its hand-written labels,
 * so a missed label can't put an allergen in front of someone who said they're allergic.
 * `npm run check-recipes` lists recipes whose labels disagree with their ingredients.
 */

type Hidden = { match: RegExp; allergens?: AllergenId[]; meats?: ('fish' | 'shellfish')[] };

export const HIDDEN: Hidden[] = [
  // Sesame
  { match: /everything (bagel )?seasoning|za'?atar|tahini|hummus/, allergens: ['sesame'] },
  // Wheat / gluten
  {
    match:
      /granola|soy sauce|teriyaki|hoisin|oyster sauce|gochujang|seitan|bread ?crumbs|panko|naan|couscous|bulgur|farro|barley|udon|ramen|soba|egg noodles|wonton|pizza dough|crackers|rye bread|baguette|ciabatta|sourdough|pita|bagel thin|english muffin|burger bun|flour tortilla|\bpasta\b|spaghetti(?! squash)|gnocchi|all-purpose flour|whole-wheat|garlic, flour|falafel/,
    allergens: ['gluten'],
  },
  // Soy
  { match: /soy sauce|soy milk|\btamari\b|teriyaki|hoisin|miso|edamame|tofu|tempeh|gochujang/, allergens: ['soy'] },
  // Milk
  {
    match:
      /butter(?!nut)|cheese|cheddar|parmesan|mozzarella|ricotta|feta|halloumi|paneer|queso|yogurt|skyr|kefir|\bmilk\b|whey|sour cream|ranch|caesar|tzatziki|pesto|naan/,
    allergens: ['milk'],
  },
  // Egg
  { match: /\beggs?\b|mayo|caesar/, allergens: ['egg'] },
  // Tree nuts
  { match: /almond|cashew|pecan|pistachio|walnut|hazelnut|macadamia|pine nut|pesto|trail mix/, allergens: ['treenut'] },
  // Peanuts
  { match: /peanut|trail mix/, allergens: ['peanut'] },
  // Fish
  { match: /fish sauce|worcestershire|caesar|anchov|salmon|tuna|cod\b|sardine|tilapia|halibut|trout/, allergens: ['fish'], meats: ['fish'] },
  // Shellfish
  { match: /oyster sauce|shrimp|prawn|crab\b|lobster|scallop|clam|mussel/, allergens: ['shellfish'], meats: ['shellfish'] },
  // Often made with shrimp paste or fish sauce, but vegetarian versions are easy to find, so only allergies skip them.
  { match: /curry paste|kimchi/, allergens: ['shellfish', 'fish'] },
];

// Words that mean the allergen-free version is used ("gluten-free granola", "almond milk", "dairy-free cheese").
const FREE_OF: Partial<Record<AllergenId, RegExp>> = {
  gluten: /gluten-free|\bgf\b|chickpea pasta|lentil pasta|rice noodles/,
  milk: /dairy-free|vegan (cheese|butter)|(almond|oat|soy|coconut|rice|cashew) milk|(peanut|almond|cashew|sunflower|seed|nut|apple) butter|cocoa butter/,
  peanut: /peanut-free/,
};

/** The allergens and seafood that a recipe's ingredient lines contain, whether or not it is labelled. */
export function hiddenIn(ingredients: string[]): { allergens: Set<AllergenId>; meats: Set<'fish' | 'shellfish'> } {
  const allergens = new Set<AllergenId>();
  const meats = new Set<'fish' | 'shellfish'>();
  for (const raw of ingredients) {
    const line = raw.toLowerCase();
    for (const h of HIDDEN) {
      if (!h.match.test(line)) continue;
      for (const a of h.allergens ?? []) {
        // "almond milk" isn't milk, and "granola (gluten-free if needed)" already says what to buy.
        if (FREE_OF[a]?.test(line)) continue;
        allergens.add(a);
      }
      for (const m of h.meats ?? []) meats.add(m);
    }
  }
  return { allergens, meats };
}
