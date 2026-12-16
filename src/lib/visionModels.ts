/**
 * The models the food-photo analyser tries, in order. The faster model goes
 * first; the large one is the fallback. A comma-separated setting
 * (OPENAI_FOOD_VISION_MODELS) replaces the list, first choice first.
 */
export const DEFAULT_VISION_MODELS = ['gpt-4.1-mini', 'gpt-4.1'];

export function visionModels(setting: string | undefined): string[] {
  const named = (setting ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  return named.length ? [...new Set(named)] : DEFAULT_VISION_MODELS;
}
