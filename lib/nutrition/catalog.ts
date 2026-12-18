import "server-only";
import { bookRecipes } from "./recipes";
import type { Recipe } from "./catalog-types";

// Keep this allowlist independent from sorting, recommendations or new books.
const trialIds = ["panquecas", "v2-p27", "v2-p14", "v2-p62", "v2-p16", "v2-p25"];

/** Call only on the server, with the result of the signed-in user's access check. */
export function getNutritionCatalog(paid: boolean): Recipe[] {
  if (paid === true) return bookRecipes.slice();
  return trialIds.map(id => {
    const recipe = bookRecipes.find(item => item.id === id);
    if (!recipe) throw new Error("Falta uma receita do dia de demonstração.");
    return recipe;
  });
}
