/**
 * The models the food-photo analyser tries, in order, fastest first.
 *
 * As of December 2026: gpt-4.1-nano was shut down on 23 October 2026 and
 * OpenAI names gpt-5.6-luna as its replacement; gpt-4.1 and gpt-4.1-mini are
 * scheduled for removal on 14 January 2027 with gpt-6-luna as theirs.
 * gpt-4.1-mini stays last in the list as the one measured on the live server
 * (about 4 to 5 seconds per photo) until that date. A model the API reports
 * as gone is skipped for an hour (see visionAsk), so a retired name costs
 * nothing after its first failure. A comma-separated setting
 * (OPENAI_FOOD_VISION_MODELS) replaces the list, first choice first.
 */
export const DEFAULT_VISION_MODELS = ['gpt-5.6-luna', 'gpt-6-luna', 'gpt-4.1-mini'];

export function visionModels(setting: string | undefined): string[] {
  const named = (setting ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  return named.length ? [...new Set(named)] : DEFAULT_VISION_MODELS;
}
