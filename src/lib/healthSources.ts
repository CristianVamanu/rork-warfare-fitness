/**
 * Where the app's nutrition and body numbers come from, shown next to them.
 *
 * Every claim here was checked against the study's PubMed abstract, and the
 * parts that are our own judgement (the activity factor, the size of the
 * calorie change, the water goal) say so instead of borrowing a citation.
 * Keep it in step with lib/tdee.ts: healthSources.test.ts fails if the
 * numbers in the text and the numbers in the maths drift apart.
 */
export interface HealthSource {
  title: string;
  text: string;
  links: { label: string; url: string }[];
}

const pubmed = (id: number) => `https://pubmed.ncbi.nlm.nih.gov/${id}/`;

export const HEALTH_SOURCES: HealthSource[] = [
  {
    title: 'Calories you burn at rest',
    text: 'Worked out from your sex, age, height and weight with the Mifflin-St Jeor equation, which was built from measurements of 498 healthy adults.',
    links: [{ label: 'Mifflin et al. 1990, American Journal of Clinical Nutrition', url: pubmed(2305711) }],
  },
  {
    title: 'Your daily calorie target',
    text: 'We multiply that by how many days you train, then take off 500 a day to lose fat, or add 200 to 300 to gain strength or muscle. The activity and goal steps are our own starting estimates. Real weight change is slower than simple sums suggest and differs between people, so adjust to what your weight actually does.',
    links: [{ label: 'Hall et al. 2011, The Lancet', url: pubmed(21872751) }],
  },
  {
    title: 'Protein',
    text: 'We set 1.8 to 2.2 g per kg of bodyweight, depending on your goal. Research puts 1.4 to 2.0 g as enough for most people who train, with muscle gains levelling off at about 1.6 g. We go higher when you are eating less, because more protein helped people keep muscle in a calorie deficit.',
    links: [
      { label: 'Morton et al. 2018, British Journal of Sports Medicine', url: pubmed(28698222) },
      { label: 'Jäger et al. 2017, International Society of Sports Nutrition', url: pubmed(28642676) },
      { label: 'Longland et al. 2016, American Journal of Clinical Nutrition', url: pubmed(26817506) },
    ],
  },
  {
    title: 'Fat and carbs',
    text: 'Fat is 25% to 35% of your calories, inside the 20% to 35% recommended for healthy adults. Carbs make up the rest.',
    links: [{ label: 'Vannice and Rasmussen 2014, Academy of Nutrition and Dietetics', url: pubmed(24342605) }],
  },
  {
    title: 'Water',
    text: 'A simple daily goal of 2.5 to 3.5 litres, set by how often you train. It is our own guide, not a medical requirement. What you need depends on your size, the heat and how much you sweat.',
    links: [{ label: 'Popkin et al. 2010, Nutrition Reviews', url: pubmed(20646222) }],
  },
  {
    title: 'BMI',
    text: 'The World Health Organization categories for adults. BMI does not tell muscle from fat, so it can read high if you carry a lot of muscle.',
    links: [{ label: 'WHO Technical Report 894', url: pubmed(11234459) }],
  },
];

export const HEALTH_DISCLAIMER = 'These are general estimates for healthy adults, not medical advice. Talk to a doctor before changing how you eat or train, especially if you are pregnant, have a health condition, or have had an eating disorder.';
