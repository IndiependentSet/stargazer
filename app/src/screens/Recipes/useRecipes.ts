import { useResource, type Resource } from '../../hooks/useResource';
import { listRecipes } from '../../services/repositories/recipes';
import type { Recipe } from '../../domain/generation';

/** The shared recipes, for any admin page; `reload` after a save or delete. `enabled` false never asks (the open
    playground has no database). */
export const useRecipes = (enabled = true): Resource<Recipe[]> => useResource(enabled ? 'recipes' : null, listRecipes);
