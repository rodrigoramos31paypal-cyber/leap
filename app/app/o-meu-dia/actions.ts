"use server";

import { persistPlan, type SaveResult } from "@/lib/nutrition/saved-plan";

export async function saveNutritionPlan(input:unknown): Promise<SaveResult> {
  try { return await persistPlan(input); }
  catch { return {error:"network"}; }
}
