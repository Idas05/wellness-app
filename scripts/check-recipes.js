// Lists built-in recipes whose meat or allergy labels miss something their ingredients contain,
// like sesame in Everything bagel seasoning. Run: npm run check-recipes
// Meal Prep already filters on the ingredients too, but the labels should still say it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const ts = require('typescript');

const lib = path.join(__dirname, '..', 'src', 'lib');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'recipes-'));
for (const name of ['recipeLibrary', 'recipeLibraryMore', 'hiddenAllergens']) {
  const src = fs.readFileSync(path.join(lib, `${name}.ts`), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  fs.writeFileSync(path.join(out, `${name}.js`), js);
}
const { RECIPE_LIBRARY } = require(path.join(out, 'recipeLibrary.js'));
const { hiddenIn } = require(path.join(out, 'hiddenAllergens.js'));

let bad = 0;
for (const r of RECIPE_LIBRARY) {
  const h = hiddenIn(r.ingredients);
  const allergens = [...h.allergens].filter((a) => !r.contains.includes(a));
  const meats = [...h.meats].filter((m) => !r.meats.includes(m));
  if (!allergens.length && !meats.length) continue;
  bad++;
  console.log(`${r.id}: add ${[...allergens.map((a) => `contains "${a}"`), ...meats.map((m) => `meats "${m}"`)].join(', ')}`);
}
console.log(bad ? `\n${bad} of ${RECIPE_LIBRARY.length} recipes need their labels fixed.` : `All ${RECIPE_LIBRARY.length} recipes match their ingredients.`);
process.exit(bad ? 1 : 0);
