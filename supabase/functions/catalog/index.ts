import { handle } from "./handler.ts";

Deno.serve(request => handle(request, {
  databaseUrl: Deno.env.get("SUPABASE_URL")!, serviceKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  recipesKey: Deno.env.get("SPOONACULAR_KEY"), exercisesKey: Deno.env.get("RAPIDAPI_KEY"), fetch,
}));
