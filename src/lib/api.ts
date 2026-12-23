/** Recipes and exercises for the pages. Every request goes through our own server function; see lib/catalog.ts. */
import { catalog } from "./catalog";

export { searchRecipes, getRecipeById, generateMealPlan } from "./spoonacular";

export const searchExercises = (query: string) => catalog<any[]>("exercises.name", { value: query });
export const getExercisesByBodyPart = (bodyPart: string) => catalog<any[]>("exercises.bodyPart", { value: bodyPart });
export const getExercisesByEquipment = (equipment: string) => catalog<any[]>("exercises.equipment", { value: equipment });
