/**
 * The models the food-photo analyser tries, in order. The smallest and fastest
 * goes first; the next size up is the fallback when it fails or is too slow.
 * The large model (gpt-4.1) is not in the list: on the live server it took 42
 * to 66 seconds per photo. A comma-separated setting
 * (OPENAI_FOOD_VISION_MODELS) replaces the list, first choice first.
 */
export const DEFAULT_VISION_MODELS = ['gpt-4.1-nano', 'gpt-4.1-mini'];

export function visionModels(setting: string | undefined): string[] {
  const named = (setting ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  return named.length ? [...new Set(named)] : DEFAULT_VISION_MODELS;
}
