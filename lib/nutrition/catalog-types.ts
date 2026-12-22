export type MealSlot = "pequeno" | "almoco" | "lanche" | "jantar";

/** Quantities for a full batch, including any optional ingredients. */
export interface ShopItem {
  name: string;
  qty: number | null;
  maximum: number | null;
  unit: string;
  optional: boolean;
}

/** Nutrition values are estimates per portion, never per batch. */
export interface Recipe {
  id: string;
  name: string;
  title: string;
  photo: string;
  illustrative?: boolean;
  volume: number;
  page: number;
  servings: number;
  portion: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  slots: MealSlot[];
  autoPlan: boolean;
  items: string[];
  shop: ShopItem[];
  steps: string[];
  alert: string;
  diet?:string;
  allergens?:string[];
  exclusions: string[];
  minutes?: number;
  video?: string;
}
