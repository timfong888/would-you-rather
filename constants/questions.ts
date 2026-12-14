import { KIDS_QUESTIONS } from './kidsQuestions';
import { TEEN_QUESTIONS } from './teenQuestions';
import { isCategoryAvailable } from './platformFilter';
import { computeTranches } from '../lib/tranche-rule';

export type CategoryId =
  | 'high-life'
  | 'moral-compass'
  | 'midnight-secrets'
  | 'social-blunders'
  | 'time-traveler'
  | 'deep-desires'
  | 'career-climber'
  | 'tech-dystopia'
  | 'wildest-dreams'
  | 'tiny-choices'
  | 'make-believe'
  | 'giggle-factory'
  | 'road-trip-rally'
  | 'dinner-table'
  | 'heart-to-heart'
  | 'future-me'
  | 'real-talk'
  | 'holiday-table';

export type CategoryTier = 'free' | 'premium';

/**
 * Who a category is written for (docs/specs/kids-family-categories.md §2.3).
 * - `kids`: youngest age under 13. COPPA applies: no tracking, no persisted IDs (isKidsPath).
 * - `teen`: 13 to 17. Follows the adult analytics rules, but its purchases keep the parental gate.
 * - `adult`: everything else.
 * Every kids rule in the app derives from this, so a new category cannot silently miss the rule.
 */
export type Audience = 'adult' | 'kids' | 'teen';

/** [youngest, oldest] age the questions are written for. */
export type AgeRange = readonly [number, number];

/** First age that is not a "kid" for COPPA purposes. */
export const KIDS_UNDER_AGE = 13;
/** First age treated as an adult. */
export const ADULT_FROM_AGE = 18;
const ADULT_AGES: AgeRange = [ADULT_FROM_AGE, 99];

/** The audience a youngest age implies. Tests check every category's `audience` against this. */
export function audienceForAges(ages: AgeRange): Audience {
  if (ages[0] < KIDS_UNDER_AGE) return 'kids';
  if (ages[0] < ADULT_FROM_AGE) return 'teen';
  return 'adult';
}

/** Free questions at the start of every grown-up category (Tim, 2026-11-25, issue #238). */
export const FREE_QUESTION_COUNT = 5;
/** @deprecated use FREE_QUESTION_COUNT. Kept so older imports compile. */
export const FREE_TRIAL_COUNT = FREE_QUESTION_COUNT;
/** The free count grown-up premium categories had before #238. Only the frozen public (SEO) rule still uses it. */

export interface CategoryDef {
  id: CategoryId;
  label: string;
  emoji: string;
  color: string;
  tier: CategoryTier;
  featured?: boolean;
  audience: Audience;
  ages: AgeRange;
}

export interface Question {
  id: string;
  category: CategoryId;
  optionA: string;
  optionB: string;
  /**
   * Content volume. Volume 1 is the original set; volume 2+ are expansion
   * packs. Free categories give away all of volume 1 and gate the rest.
   * Omitted means volume 1.
   */
  volume?: number;
  /**
   * Which SEO landing page this question was written for (constants/seoPages.ts).
   * Used by the Kids & Family bank so each page publishes its own questions.
   */
  tags?: string[];
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

const ALL_CATEGORIES: CategoryDef[] = [
  {
    id: 'high-life',
    label: 'The High Life',
    emoji: '👑',
    color: '#C9A84C',
    tier: 'premium',
    featured: true,
    audience: 'adult',
    ages: ADULT_AGES,
  },
  {
    id: 'moral-compass',
    label: 'Moral Compass',
    emoji: '🧭',
    color: '#2D6A4F',
    tier: 'free',
    featured: true,
    audience: 'adult',
    ages: ADULT_AGES,
  },
  {
    id: 'midnight-secrets',
    label: 'Midnight Secrets',
    emoji: '🌙',
    color: '#7B2FBE',
    tier: 'premium',
    featured: true,
    audience: 'adult',
    ages: ADULT_AGES,
  },
  {
    id: 'social-blunders',
    label: 'Social Blunders',
    emoji: '😳',
    color: '#1B4FA8',
    tier: 'free',
    audience: 'adult',
    ages: ADULT_AGES,
  },
  {
    id: 'time-traveler',
    label: 'Time Traveler',
    emoji: '⏳',
    color: '#C0392B',
    tier: 'premium',
    audience: 'adult',
    ages: ADULT_AGES,
  },
  {
    id: 'deep-desires',
    label: 'Deep Desires',
    emoji: '💜',
    color: '#8B2252',
    tier: 'premium',
    audience: 'adult',
    ages: ADULT_AGES,
  },
  {
    id: 'career-climber',
    label: 'Career Climber',
    emoji: '🪜',
    color: '#1A7F64',
    tier: 'free',
    audience: 'adult',
    ages: ADULT_AGES,
  },
  {
    id: 'tech-dystopia',
    label: 'Tech Dystopia',
    emoji: '🤖',
    color: '#2C4A6E',
    tier: 'free',
    audience: 'adult',
    ages: ADULT_AGES,
  },
  {
    id: 'wildest-dreams',
    label: 'Wildest Dreams',
    emoji: '🌟',
    color: '#4B1C8C',
    tier: 'premium',
    audience: 'adult',
    ages: ADULT_AGES,
  },
  // Kids and teen topic categories (spec §2.2). Each has 8 free questions; the rest are volume 2.
  {
    id: 'tiny-choices',
    label: 'Tiny Choices',
    emoji: '🐣',
    color: '#D9822B',
    tier: 'free',
    audience: 'kids',
    ages: [3, 5],
  },
  {
    id: 'make-believe',
    label: 'Make-Believe',
    emoji: '🏰',
    color: '#7A5BD6',
    tier: 'free',
    audience: 'kids',
    ages: [4, 8],
  },
  {
    id: 'giggle-factory',
    label: 'Giggle Factory',
    emoji: '😂',
    color: '#E0559B',
    tier: 'free',
    audience: 'kids',
    ages: [5, 10],
  },
  {
    id: 'road-trip-rally',
    label: 'Road Trip Rally',
    emoji: '🚗',
    color: '#2E86C1',
    tier: 'free',
    audience: 'kids',
    ages: [4, 12],
  },
  {
    id: 'dinner-table',
    label: 'Dinner Table',
    emoji: '🍽️',
    color: '#3F9B6B',
    tier: 'free',
    audience: 'kids',
    ages: [6, 12],
  },
  {
    id: 'heart-to-heart',
    label: 'Heart to Heart',
    emoji: '💛',
    color: '#D9486C',
    tier: 'free',
    audience: 'kids',
    ages: [7, 12],
  },
  {
    id: 'future-me',
    label: 'Future Me',
    emoji: '🚀',
    color: '#14908F',
    tier: 'free',
    audience: 'kids',
    ages: [11, 17],
  },
  {
    id: 'real-talk',
    label: 'Real Talk',
    emoji: '💬',
    color: '#34495E',
    tier: 'free',
    audience: 'teen',
    ages: [13, 17],
  },
  {
    id: 'holiday-table',
    label: 'Holiday Table',
    emoji: '🎄',
    color: '#B5333E',
    tier: 'free',
    audience: 'kids',
    ages: [4, 12],
  },
];

/** Categories shipped on this platform (iOS v1 leaves two out; see constants/iosV1.ts). */
export const CATEGORIES: CategoryDef[] = ALL_CATEGORIES.filter((c) => isCategoryAvailable(c.id));

// ---------------------------------------------------------------------------
// Quick-play category groups
// ---------------------------------------------------------------------------

// Only the kids-audience categories are safe for children. moral-compass and the other adult banks
// include crime, infidelity and workplace themes, so they are not "family friendly".
// Derived from `audience`, never a list of ids (spec §2.3). Uses the full list, not the platform-filtered
// CATEGORIES: the kids rule must not depend on which categories a platform ships.
export const FAMILY_FRIENDLY: CategoryId[] = ALL_CATEGORIES.filter((c) => c.audience === 'kids').map((c) => c.id);
/** Categories whose purchase screens sit behind the parental gate: kids and teen. */
export const PARENTAL_GATE_CATEGORIES: CategoryId[] = ALL_CATEGORIES.filter((c) => c.audience !== 'adult').map((c) => c.id);

/**
 * Category ids that no longer exist but may still be linked (old shares, bookmarks, search results). They stay
 * kids routes so a stale link never fires analytics before it redirects (docs/specs/kids-family-categories.md §2.3).
 */
export const RETIRED_KIDS_CATEGORY_IDS: readonly string[] = ['kids-family'];

/** The audience of a category id, or undefined for an id that is not a category. */
export function getCategoryAudience(id: string): Audience | undefined {
  return ALL_CATEGORIES.find((c) => c.id === id)?.audience;
}

/** True for a category written for under-13s: the no-tracking rule applies to its routes. */
export function isKidsCategoryId(id: string): boolean {
  return getCategoryAudience(id) === 'kids';
}
export const DARING: CategoryId[] = ['midnight-secrets', 'deep-desires', 'time-traveler', 'wildest-dreams', 'high-life'];

// Questions
// ---------------------------------------------------------------------------

const ALL_QUESTIONS: Question[] = [
  // -------------------------------------------------------------------------
  // The High Life (hl-1 through hl-35)
  // -------------------------------------------------------------------------
  {
    id: 'hl-1',
    category: 'high-life',
    optionA: 'Have a private yacht with a full crew, available to you for life',
    optionB: 'Have a private jet with unlimited fuel, available to you for life',
  },
  {
    id: 'hl-2',
    category: 'high-life',
    optionA: 'Live in a luxury penthouse in the heart of New York City',
    optionB: 'Live in a private beachside villa on your own island in the Maldives',
  },
  {
    id: 'hl-3',
    category: 'high-life',
    optionA: 'Have a personal chef who can cook any cuisine on demand, any time',
    optionB: 'Have a personal trainer who guarantees you peak fitness and health for life',
  },
  {
    id: 'hl-4',
    category: 'high-life',
    optionA: 'Own every car you have ever dreamed of',
    optionB: 'Own a private island retreat designed exactly to your taste',
  },
  {
    id: 'hl-5',
    category: 'high-life',
    optionA: 'Have front-row seats to any event in the world — concerts, sports, premieres — for free, forever',
    optionB: 'Stay at any five-star hotel anywhere in the world for free, forever',
  },
  {
    id: 'hl-6',
    category: 'high-life',
    optionA: 'Always fly private but always travel alone',
    optionB: 'Always fly first class but always surrounded by your favorite people',
  },
  {
    id: 'hl-7',
    category: 'high-life',
    optionA: 'Have a live-in personal stylist who makes you look flawless every single day',
    optionB: 'Have a live-in personal chef who prepares every meal to perfection',
  },
  {
    id: 'hl-8',
    category: 'high-life',
    optionA: 'Win a secret $5 million lottery that no one can ever know about',
    optionB: 'Become publicly celebrated for a talent you are genuinely proud of, earning $80k per year',
  },
  {
    id: 'hl-9',
    category: 'high-life',
    optionA: 'Live rent-free in the most stunning mansion in the world but it is extremely remote',
    optionB: 'Pay market rent for a perfectly located apartment in your favorite city',
  },
  {
    id: 'hl-10',
    category: 'high-life',
    optionA: 'Have a butler who anticipates your every need before you ask',
    optionB: 'Have a personal AI assistant that flawlessly manages every detail of your life',
  },
  {
    id: 'hl-11',
    category: 'high-life',
    optionA: "Dine at the world's top Michelin-starred restaurants for free every night",
    optionB: 'Have a home garden that magically produces any ingredient you desire, year-round',
  },
  {
    id: 'hl-12',
    category: 'high-life',
    optionA: "Have a custom wardrobe designed for you by the world's top fashion houses each season",
    optionB: 'Have a personal jeweler who crafts bespoke jewelry for every occasion in your life',
  },
  {
    id: 'hl-13',
    category: 'high-life',
    optionA: 'Travel everywhere in a chauffeur-driven Rolls Royce',
    optionB: 'Have a private helicopter for all city travel',
  },
  {
    id: 'hl-14',
    category: 'high-life',
    optionA: "Spend a week at the world's most exclusive private resort with every luxury imaginable",
    optionB: 'Spend two weeks in a fully-staffed luxury wilderness lodge completely off the grid',
  },
  {
    id: 'hl-15',
    category: 'high-life',
    optionA: 'Have lifetime VIP access to every major concert, sporting event, and film premiere',
    optionB: 'Have a private home cinema that streams any film or show before it is released publicly',
  },
  {
    id: 'hl-16',
    category: 'high-life',
    optionA: 'Own a working vineyard and winery in Tuscany with a villa on the grounds',
    optionB: 'Own a luxury ski chalet in Aspen with guaranteed powder snow every season',
  },
  {
    id: 'hl-17',
    category: 'high-life',
    optionA: 'Have a personal sommelier who curates and stocks your private wine cellar',
    optionB: 'Have a Michelin-starred chef who meal-preps your weekly meals at home',
  },
  {
    id: 'hl-18',
    category: 'high-life',
    optionA: 'Have a full medical team on call for you and your family, 24 hours a day',
    optionB: 'Have a team of top-tier lawyers on retainer ready to handle any situation for you',
  },
  {
    id: 'hl-19',
    category: 'high-life',
    optionA: 'Take a month-long luxury world cruise on the most opulent ship ever built',
    optionB: 'Spend a month at an exclusive private spa resort perfectly tailored to your preferences',
  },
  {
    id: 'hl-20',
    category: 'high-life',
    optionA: "Own the world's most valuable private watch collection",
    optionB: "Own the world's most impressive private art collection",
  },
  {
    id: 'hl-21',
    category: 'high-life',
    optionA: 'Have a private island with a fully staffed resort for your exclusive use',
    optionB: 'Have a penthouse in every major city in the world, always ready for your arrival',
  },
  {
    id: 'hl-22',
    category: 'high-life',
    optionA: 'Own a fleet of custom supercars that you rotate through every month',
    optionB: 'Own a custom superyacht that is always crewed and ready to sail anywhere',
  },
  {
    id: 'hl-23',
    category: 'high-life',
    optionA: 'Have a personal stylist who dresses you flawlessly for every occasion',
    optionB: 'Have a personal trainer and nutritionist who keep you at peak condition effortlessly',
  },
  {
    id: 'hl-24',
    category: 'high-life',
    optionA: 'Attend every major fashion week in the world with front-row seats for life',
    optionB: 'Have a renowned fashion house create a limited capsule collection exclusively for you each year',
  },
  {
    id: 'hl-25',
    category: 'high-life',
    optionA: 'Have a private chef who recreates the best meal you have ever eaten on demand',
    optionB: 'Have permanent reservations at every three-Michelin-star restaurant in the world',
  },
  {
    id: 'hl-26',
    category: 'high-life',
    optionA: 'Own a private members club that every A-lister in the world wants to join',
    optionB: 'Have lifetime membership to every exclusive private club on earth',
  },
  {
    id: 'hl-27',
    category: 'high-life',
    optionA: 'Have a luxury spa treatment delivered to wherever you are in the world within an hour',
    optionB: 'Have the world\'s best sleep specialist design a custom sleep environment for your home',
  },
  {
    id: 'hl-28',
    category: 'high-life',
    optionA: 'Own the most prestigious box at every major sporting arena across three continents',
    optionB: 'Have the ability to get courtside, rinkside, or pitchside seats to any live sporting event instantly',
  },
  {
    id: 'hl-29',
    category: 'high-life',
    optionA: 'Fly anywhere in the world on a private jet with zero planning required',
    optionB: 'Travel everywhere by private high-speed train through a network that connects every major city',
  },
  {
    id: 'hl-30',
    category: 'high-life',
    optionA: 'Have a personal security team that is completely invisible yet always effective',
    optionB: 'Live in a home with the most advanced private security system ever built',
  },
  {
    id: 'hl-31',
    category: 'high-life',
    optionA: 'Commission a world-famous architect to design your dream home from scratch',
    optionB: 'Own a fully restored historic palace or estate as your primary residence',
  },
  {
    id: 'hl-32',
    category: 'high-life',
    optionA: 'Have a private concierge who handles every logistical detail of your life flawlessly',
    optionB: 'Have a personal assistant who anticipates your professional needs before you articulate them',
  },
  {
    id: 'hl-33',
    category: 'high-life',
    optionA: 'Own a vineyard in France, a tea estate in Japan, and a coffee farm in Ethiopia',
    optionB: 'Have a master distiller create an entirely new spirit category named after you',
  },
  {
    id: 'hl-34',
    category: 'high-life',
    optionA: 'Have the most exclusive table at the most sought-after restaurant in every city you visit',
    optionB: 'Have a private chef\'s table experience prepared by a different world-class chef every week',
  },
  {
    id: 'hl-35',
    category: 'high-life',
    optionA: 'Fund and name a wing of the most iconic museum in the world',
    optionB: 'Commission an original symphony, novel, or film entirely for your personal collection',
  },

  // -------------------------------------------------------------------------
  // Moral Compass (mc-1 through mc-20)
  // -------------------------------------------------------------------------
  {
    id: 'mc-1',
    category: 'moral-compass',
    optionA: 'Tell a brutal truth that you know will hurt someone you love deeply',
    optionB: 'Tell a kind lie that protects their feelings but keeps them in the dark',
  },
  {
    id: 'mc-2',
    category: 'moral-compass',
    optionA: 'Report a close friend to the authorities for a serious crime they committed',
    optionB: 'Keep their secret and live with the guilt for the rest of your life',
  },
  {
    id: 'mc-3',
    category: 'moral-compass',
    optionA: 'Cheat on a high-stakes exam to help your child pass and secure their future',
    optionB: 'Let them fail but use it as a lesson in integrity and hard work',
  },
  {
    id: 'mc-4',
    category: 'moral-compass',
    optionA: "Take credit for a coworker's brilliant idea to save your job",
    optionB: 'Give them full credit and risk losing your own position in the process',
  },
  {
    id: 'mc-5',
    category: 'moral-compass',
    optionA: "Read your teenager's private messages when you genuinely fear for their safety",
    optionB: 'Respect their privacy completely and trust them, even with uncertainty',
  },
  {
    id: 'mc-6',
    category: 'moral-compass',
    optionA: 'Donate your entire life savings to save strangers from a disaster',
    optionB: "Keep it to protect your own family's future security",
  },
  {
    id: 'mc-7',
    category: 'moral-compass',
    optionA: "Tell your best friend that their partner is definitely cheating on them",
    optionB: 'Stay out of it entirely to protect the friendship no matter what',
  },
  {
    id: 'mc-8',
    category: 'moral-compass',
    optionA: 'Return a wallet you found on the street containing $5,000 cash and no ID',
    optionB: 'Keep the money since there is no way to trace its rightful owner',
  },
  {
    id: 'mc-9',
    category: 'moral-compass',
    optionA: 'Tell the complete truth in every situation for a full year, even when it hurts',
    optionB: 'Tell compassionate white lies whenever kindness seems more important than honesty',
  },
  {
    id: 'mc-10',
    category: 'moral-compass',
    optionA: 'Call out a bigoted joke at a family gathering and cause real conflict',
    optionB: 'Stay silent to keep the peace, even though it bothers you deeply',
  },
  {
    id: 'mc-11',
    category: 'moral-compass',
    optionA: "Take a job at a company whose ethics you disagree with that pays three times more",
    optionB: 'Stay at a lower-paying job you love and believe in',
  },
  {
    id: 'mc-12',
    category: 'moral-compass',
    optionA: "Expose a beloved public figure's private hypocrisy that genuinely harms others",
    optionB: 'Let it stay private out of respect for their personal life',
  },
  {
    id: 'mc-13',
    category: 'moral-compass',
    optionA: 'Know every negative thing people say about you behind your back',
    optionB: 'Never know, but feel occasional nagging social anxiety about it',
  },
  {
    id: 'mc-14',
    category: 'moral-compass',
    optionA: 'Forgive someone who clearly regrets hurting you but has never apologized',
    optionB: 'Withhold forgiveness until they acknowledge and own what they did',
  },
  {
    id: 'mc-15',
    category: 'moral-compass',
    optionA: 'Break a minor law if doing so clearly prevents a greater harm',
    optionB: 'Follow the law even when it feels morally wrong in that moment',
  },
  {
    id: 'mc-16',
    category: 'moral-compass',
    optionA: 'Save the one person you love most from a disaster',
    optionB: 'Save five strangers at the cost of being unable to save the person you love',
  },
  {
    id: 'mc-17',
    category: 'moral-compass',
    optionA: 'Live strictly by your absolute moral code even when it leads to worse real-world outcomes',
    optionB: 'Bend your values when doing so would clearly produce better results for everyone',
  },
  {
    id: 'mc-18',
    category: 'moral-compass',
    optionA: 'Be completely honest with your child about a painful truth in your family history',
    optionB: 'Protect their innocence and let them discover it when they are old enough',
  },
  {
    id: 'mc-19',
    category: 'moral-compass',
    optionA: "Intervene and stop a close friend from making a life-altering mistake they are excited about",
    optionB: 'Respect their autonomy and stay quiet even though you know the likely outcome',
  },
  {
    id: 'mc-20',
    category: 'moral-compass',
    optionA: "Write a brutally honest review that could end a struggling artist's career",
    optionB: "Write a generous review that isn't fully truthful to give them a chance",
  },

  // -------------------------------------------------------------------------
  // Midnight Secrets (ms-1 through ms-35)
  // -------------------------------------------------------------------------
  {
    id: 'ms-1',
    category: 'midnight-secrets',
    optionA: 'Know every secret your partner has ever kept from you',
    optionB: "Have complete trust and never know anything they haven't chosen to share",
  },
  {
    id: 'ms-2',
    category: 'midnight-secrets',
    optionA: 'Know the exact date you will die, but not how',
    optionB: 'Know exactly how you will die, but not when',
  },
  {
    id: 'ms-3',
    category: 'midnight-secrets',
    optionA: 'Find out that your closest friend has secretly resented you for years',
    optionB: 'Never know, and keep living the friendship as it appears on the surface',
  },
  {
    id: 'ms-4',
    category: 'midnight-secrets',
    optionA: "Know everyone's unfiltered first impression of you when they meet you",
    optionB: 'Hear exactly what people say about you the moment you leave the room',
  },
  {
    id: 'ms-5',
    category: 'midnight-secrets',
    optionA: 'Discover that a childhood memory you deeply treasure never actually happened',
    optionB: 'Find out a painful memory from your past was actually far worse than you remember',
  },
  {
    id: 'ms-6',
    category: 'midnight-secrets',
    optionA: 'Know the one thing your partner most secretly fears about your relationship',
    optionB: 'Know the one thing they love most about you but have never said out loud',
  },
  {
    id: 'ms-7',
    category: 'midnight-secrets',
    optionA: 'Have your most embarrassing past moments erased from your own memory',
    optionB: "Have those same moments erased from everyone else's memory but not yours",
  },
  {
    id: 'ms-8',
    category: 'midnight-secrets',
    optionA: 'Know the exact moment someone stopped being in love with you',
    optionB: 'Never know, even years after the relationship ends',
  },
  {
    id: 'ms-9',
    category: 'midnight-secrets',
    optionA: 'Read the completely uncensored thoughts your family members have about your life choices',
    optionB: 'Know the secret dreams they hold for your future that they would never tell you',
  },
  {
    id: 'ms-10',
    category: 'midnight-secrets',
    optionA: 'Learn a hard truth that would shatter an important relationship in your life',
    optionB: 'Live in blissful ignorance of that truth forever',
  },
  {
    id: 'ms-11',
    category: 'midnight-secrets',
    optionA: 'Know every mistake you are going to make in the next year, before you make them',
    optionB: 'Know all the wonderful things coming your way in the next year, but not the hard ones',
  },
  {
    id: 'ms-12',
    category: 'midnight-secrets',
    optionA: 'Have your deepest secret revealed to three people you genuinely trust',
    optionB: 'Have a minor but embarrassing secret broadcast to the entire world',
  },
  {
    id: 'ms-13',
    category: 'midnight-secrets',
    optionA: 'Know in advance which of your friends would truly show up for you in a real crisis',
    optionB: 'Not know until the actual crisis, and discover it in the moment',
  },
  {
    id: 'ms-14',
    category: 'midnight-secrets',
    optionA: 'Discover the one invisible thing that is holding you back from your biggest dream',
    optionB: 'Discover the one small action you could take tomorrow that would change everything',
  },
  {
    id: 'ms-15',
    category: 'midnight-secrets',
    optionA: 'Know with full clarity exactly how and when the world as we know it ends',
    optionB: 'Remain completely oblivious and live out your days in happiness',
  },
  {
    id: 'ms-16',
    category: 'midnight-secrets',
    optionA: 'Hear the honest truth about why your last significant relationship ended',
    optionB: 'Keep the story you have told yourself, even if it is not quite true',
  },
  {
    id: 'ms-17',
    category: 'midnight-secrets',
    optionA: 'Be able to hear every lie being spoken to you the moment it is said, but never confront it',
    optionB: 'Be unable to detect lies at all and simply trust people at face value',
  },
  {
    id: 'ms-18',
    category: 'midnight-secrets',
    optionA: 'Know exactly what your future self thinks of the choices you are making right now',
    optionB: 'Receive a letter from your younger self about what truly mattered most',
  },
  {
    id: 'ms-19',
    category: 'midnight-secrets',
    optionA: 'Discover that your entire personality was shaped by one overlooked moment in childhood',
    optionB: 'Believe your character is entirely your own creation and always has been',
  },
  {
    id: 'ms-20',
    category: 'midnight-secrets',
    optionA: 'Know exactly how many people in your life genuinely love you versus merely tolerate you',
    optionB: 'Assume everyone genuinely cares and live happily inside that belief',
  },
  {
    id: 'ms-21',
    category: 'midnight-secrets',
    optionA: 'Have one conversation with yourself from ten years ago',
    optionB: 'Have one conversation with yourself from ten years from now',
  },
  {
    id: 'ms-22',
    category: 'midnight-secrets',
    optionA: 'Know the exact moment you stopped being the person you planned to become',
    optionB: 'Never know and keep moving forward with quiet uncertainty',
  },
  {
    id: 'ms-23',
    category: 'midnight-secrets',
    optionA: 'Tell one person the most honest thing you have never said to anyone',
    optionB: 'Hear the most honest thing that one person has never told you',
  },
  {
    id: 'ms-24',
    category: 'midnight-secrets',
    optionA: 'Know whether the most defining choice of your life was actually the right one',
    optionB: 'Never know but feel at peace with how things turned out',
  },
  {
    id: 'ms-25',
    category: 'midnight-secrets',
    optionA: 'Understand why the relationship that hurt you most ended the way it did',
    optionB: 'Know exactly what you could have done differently and whether it would have mattered',
  },
  {
    id: 'ms-26',
    category: 'midnight-secrets',
    optionA: 'Have every secret you have ever kept revealed to only you in one night',
    optionB: 'Have the one secret you most need to let go of simply vanish from your memory',
  },
  {
    id: 'ms-27',
    category: 'midnight-secrets',
    optionA: 'Know which version of yourself everyone secretly wishes you still were',
    optionB: 'Know which version of yourself you are becoming that no one has noticed yet',
  },
  {
    id: 'ms-28',
    category: 'midnight-secrets',
    optionA: 'Find out the kindest thing someone has ever privately thought about you',
    optionB: 'Find out the harshest honest thing someone has ever privately thought about you',
  },
  {
    id: 'ms-29',
    category: 'midnight-secrets',
    optionA: 'Know which of your beliefs you hold out of genuine conviction versus out of fear',
    optionB: 'Know which of your fears are protecting you and which ones are just limiting you',
  },
  {
    id: 'ms-30',
    category: 'midnight-secrets',
    optionA: 'Revisit the last conversation you had with someone who is no longer in your life',
    optionB: 'Have one final conversation with someone you lost before you were ready to say goodbye',
  },
  {
    id: 'ms-31',
    category: 'midnight-secrets',
    optionA: 'Know whether the life you are living is the one you actually chose',
    optionB: 'Know exactly what life you would have chosen if you had allowed yourself to',
  },
  {
    id: 'ms-32',
    category: 'midnight-secrets',
    optionA: 'Have one dream that felt more real than your waking life replayed in full detail',
    optionB: 'Have one half-remembered memory from childhood returned to you in complete clarity',
  },
  {
    id: 'ms-33',
    category: 'midnight-secrets',
    optionA: 'Know which part of yourself you have been slowly abandoning without realising it',
    optionB: 'Know which part of yourself has quietly grown stronger without you giving it credit',
  },
  {
    id: 'ms-34',
    category: 'midnight-secrets',
    optionA: 'Tell the person you have been hardest on that you forgive them',
    optionB: 'Tell the person you have been hardest on that the person is yourself',
  },
  {
    id: 'ms-35',
    category: 'midnight-secrets',
    optionA: 'Know the exact thought you will have in the last quiet moment before you fall asleep tonight',
    optionB: 'Know the first honest thought you will have when you wake up tomorrow',
  },

  // -------------------------------------------------------------------------
  // Social Blunders (sb-1 through sb-20)
  // -------------------------------------------------------------------------
  {
    id: 'sb-1',
    category: 'social-blunders',
    optionA: 'Loudly trip and fall in front of your crush in front of an audience',
    optionB: 'Accidentally call your teacher "Mom" in front of your entire class',
  },
  {
    id: 'sb-2',
    category: 'social-blunders',
    optionA: 'Send a brutally honest message about your boss directly to your boss by mistake',
    optionB: 'Accidentally send a very personal message to your entire contact list',
  },
  {
    id: 'sb-3',
    category: 'social-blunders',
    optionA: 'Show up to a formal black-tie event in casual clothes when everyone else is dressed up',
    optionB: 'Show up in a full tuxedo or gown to a casual backyard hangout',
  },
  {
    id: 'sb-4',
    category: 'social-blunders',
    optionA: 'Burst into uncontrollable laughter at a funeral',
    optionB: 'Fall completely asleep and snore at your own birthday party',
  },
  {
    id: 'sb-5',
    category: 'social-blunders',
    optionA: 'Be caught talking to yourself in an animated, fully committed way in a public place',
    optionB: 'Be spotted ugly-crying at a movie in a packed, sold-out theater',
  },
  {
    id: 'sb-6',
    category: 'social-blunders',
    optionA: "Enthusiastically wave back at someone who wasn't actually waving at you, in front of a crowd",
    optionB: 'Call someone the wrong name multiple times in a very important conversation',
  },
  {
    id: 'sb-7',
    category: 'social-blunders',
    optionA: 'Have your phone go off at full volume with your most embarrassing ringtone during a job interview',
    optionB: "Accidentally like a three-year-old photo while deep-stalking someone's social media",
  },
  {
    id: 'sb-8',
    category: 'social-blunders',
    optionA: 'Loudly mispronounce a simple common word during a big presentation',
    optionB: "Completely forget someone's name the instant after being introduced at a very important event",
  },
  {
    id: 'sb-9',
    category: 'social-blunders',
    optionA: 'Be caught in a small lie by the exact person you told it about',
    optionB: 'Have to publicly confess an embarrassing truth about yourself in a large group setting',
  },
  {
    id: 'sb-10',
    category: 'social-blunders',
    optionA: 'Spill an entire drink on someone you just met at an important party',
    optionB: "Accidentally sit in someone's reserved seat and refuse to move out of sheer confusion",
  },
  {
    id: 'sb-11',
    category: 'social-blunders',
    optionA: 'Realize mid-conversation that you have had spinach in your teeth all day and no one said anything',
    optionB: 'Discover at the end of a full day of meetings that your fly has been unzipped the whole time',
  },
  {
    id: 'sb-12',
    category: 'social-blunders',
    optionA: 'Accidentally hit "reply all" on a company-wide email with something deeply personal in it',
    optionB: 'Have your private calendar projected on the main screen during a company all-hands meeting',
  },
  {
    id: 'sb-13',
    category: 'social-blunders',
    optionA: 'Be the only person in a group who laughs loudly at a joke no one else found funny',
    optionB: 'Be the only person who does not laugh when everyone around you is in hysterics',
  },
  {
    id: 'sb-14',
    category: 'social-blunders',
    optionA: 'Go in for a handshake when someone clearly wanted a hug, leaving both of you awkward',
    optionB: 'Go in for a hug when someone clearly offered a handshake, in front of a group',
  },
  {
    id: 'sb-15',
    category: 'social-blunders',
    optionA: 'Walk confidently into the wrong meeting room and begin talking before you realize it',
    optionB: 'Wave enthusiastically at a stranger for nearly a minute before realizing they are not your friend',
  },
  {
    id: 'sb-16',
    category: 'social-blunders',
    optionA: 'Start telling a joke to a group and completely forget the punchline mid-delivery',
    optionB: 'Tell a story and realize halfway through that it is deeply embarrassing for someone else in the room',
  },
  {
    id: 'sb-17',
    category: 'social-blunders',
    optionA: 'Walk straight into a full glass door in a busy, crowded office lobby',
    optionB: 'Catch your bag on a store display and pull the whole thing crashing down',
  },
  {
    id: 'sb-18',
    category: 'social-blunders',
    optionA: "Call your new partner by your ex's name in front of both of your families",
    optionB: 'Confidently use the wrong pronoun for someone during introductions at a large gathering',
  },
  {
    id: 'sb-19',
    category: 'social-blunders',
    optionA: 'Answer your phone and start a full conversation before realizing the call never connected and everyone heard',
    optionB: 'Have a stranger overhear your entire side of a very private phone conversation in public',
  },
  {
    id: 'sb-20',
    category: 'social-blunders',
    optionA: 'Be caught dramatically lip-syncing and completely wrong to a song when someone walks in',
    optionB: 'Be found rehearsing a speech alone with full gestures and facial expressions, unaware anyone was watching',
  },

  // -------------------------------------------------------------------------
  // Time Traveler (tt-1 through tt-35)
  // -------------------------------------------------------------------------
  {
    id: 'tt-1',
    category: 'time-traveler',
    optionA: 'Go back and fix your single biggest life regret, but lose one cherished memory as the price',
    optionB: 'Keep the memory exactly as it is and live with the regret forever',
  },
  {
    id: 'tt-2',
    category: 'time-traveler',
    optionA: 'Live in Ancient Rome at the height of its power for one full year',
    optionB: 'Live in Ancient Egypt during the era of the great pyramid builders',
  },
  {
    id: 'tt-3',
    category: 'time-traveler',
    optionA: 'Travel 100 years into the future, experiencing it fully, but never return to the present',
    optionB: 'Go back 100 years into the past and get permanently stuck in that era',
  },
  {
    id: 'tt-4',
    category: 'time-traveler',
    optionA: 'Spend a week in the future seeing what your own life becomes',
    optionB: 'Spend a week in the past seeing what your parents were truly like at your current age',
  },
  {
    id: 'tt-5',
    category: 'time-traveler',
    optionA: 'Re-live any single day of your life exactly as it was, with all the same feelings',
    optionB: 'Change the outcome of one past conversation you have always deeply regretted',
  },
  {
    id: 'tt-6',
    category: 'time-traveler',
    optionA: 'Travel back to give your teenage self one piece of advice you wish you had heard',
    optionB: 'Travel forward to receive one piece of advice from your 80-year-old self',
  },
  {
    id: 'tt-7',
    category: 'time-traveler',
    optionA: 'Fully live through one decade from history that you get to choose',
    optionB: 'Have one uninterrupted hour of conversation with any historical figure ever',
  },
  {
    id: 'tt-8',
    category: 'time-traveler',
    optionA: 'Use your time travel ability to prevent a personal tragedy in your own life',
    optionB: 'Use it to prevent a historical disaster that killed thousands of people',
  },
  {
    id: 'tt-9',
    category: 'time-traveler',
    optionA: 'Witness the first moon landing as a member of the Apollo crew',
    optionB: 'Witness the signing of the most significant peace treaty in human history as it happened',
  },
  {
    id: 'tt-10',
    category: 'time-traveler',
    optionA: 'Know the exact moment in history when things began going irreversibly wrong for humanity',
    optionB: 'Know the single change that would have made human history go right',
  },
  {
    id: 'tt-11',
    category: 'time-traveler',
    optionA: 'Travel to any future civilization but only as a silent observer who cannot interact',
    optionB: 'Travel to any past civilization and live as a full participant in that society',
  },
  {
    id: 'tt-12',
    category: 'time-traveler',
    optionA: 'Live your entire life in reverse — starting old and growing younger — but with full memory intact',
    optionB: 'Live your life forward as normal but with one chance for a complete do-over at any point',
  },
  {
    id: 'tt-13',
    category: 'time-traveler',
    optionA: 'Be present at the founding moment of a major world religion',
    optionB: 'Be present at the most magnificent peak of an ancient empire in all its glory',
  },
  {
    id: 'tt-14',
    category: 'time-traveler',
    optionA: 'Know the exact date of every major disaster for the next 100 years but be unable to stop them',
    optionB: 'Not know any disasters in advance but have the power to stop one of your choosing',
  },
  {
    id: 'tt-15',
    category: 'time-traveler',
    optionA: 'Spend a year in the medieval period with all your current knowledge fully intact',
    optionB: 'Spend a year 200 years in the future as a purely silent observer',
  },
  {
    id: 'tt-16',
    category: 'time-traveler',
    optionA: 'Go back and change the outcome of one important relationship from your past',
    optionB: 'Fast-forward through the hardest years of your current life with no memory of them',
  },
  {
    id: 'tt-17',
    category: 'time-traveler',
    optionA: "Be transported to a pivotal moment in your family's history and witness it firsthand",
    optionB: 'Be transported to the single most pivotal moment in all of world history',
  },
  {
    id: 'tt-18',
    category: 'time-traveler',
    optionA: 'Have the ability to pause time for 24 hours, once per year',
    optionB: 'Have the ability to rewind time exactly one week, once per year',
  },
  {
    id: 'tt-19',
    category: 'time-traveler',
    optionA: 'See a detailed documentary from the future about how your life turns out',
    optionB: 'See a detailed documentary from the future about how the world turns out',
  },
  {
    id: 'tt-20',
    category: 'time-traveler',
    optionA: 'Travel back to witness the single greatest artistic performance in all of human history',
    optionB: 'Travel forward to witness the greatest scientific breakthrough humanity ever achieves',
  },
  {
    id: 'tt-21',
    category: 'time-traveler',
    optionA: 'Spend one week living as a person from a completely different century and culture',
    optionB: 'Spend one week living as a version of yourself from a parallel timeline',
  },
  {
    id: 'tt-22',
    category: 'time-traveler',
    optionA: 'Go back and silently observe the moment your parents first met',
    optionB: 'Go forward and silently observe your own family reunion twenty years from now',
  },
  {
    id: 'tt-23',
    category: 'time-traveler',
    optionA: 'Visit the exact moment in history when a language you speak was first spoken',
    optionB: 'Visit the exact moment in history when a belief you hold was first formed as an idea',
  },
  {
    id: 'tt-24',
    category: 'time-traveler',
    optionA: 'Travel back to witness the founding of the greatest city that no longer exists',
    optionB: 'Travel forward to witness the founding of a city that does not yet exist',
  },
  {
    id: 'tt-25',
    category: 'time-traveler',
    optionA: 'Arrive five minutes before the most pivotal decision of your life and watch yourself make it',
    optionB: 'Arrive five years after and see exactly how that decision rippled outward',
  },
  {
    id: 'tt-26',
    category: 'time-traveler',
    optionA: 'Spend a day in the most peaceful era of human history',
    optionB: 'Spend a day in the most creatively explosive era of human history',
  },
  {
    id: 'tt-27',
    category: 'time-traveler',
    optionA: 'Retrieve one object from a lost civilisation that history forgot entirely',
    optionB: 'Deliver one anonymous message to a civilisation that is about to make a catastrophic mistake',
  },
  {
    id: 'tt-28',
    category: 'time-traveler',
    optionA: 'Visit your childhood home exactly as it was on the best day you can remember',
    optionB: 'Visit a place from your past that you can never return to in the present',
  },
  {
    id: 'tt-29',
    category: 'time-traveler',
    optionA: 'Witness the day the internet was first switched on and see the room it happened in',
    optionB: 'Witness the day humanity first receives a confirmed signal from beyond our solar system',
  },
  {
    id: 'tt-30',
    category: 'time-traveler',
    optionA: 'Jump one hundred years forward for a single hour to see how the world looks',
    optionB: 'Jump one thousand years forward for one minute and return with one object as proof',
  },
  {
    id: 'tt-31',
    category: 'time-traveler',
    optionA: 'Go back and sit in the audience for the most underrated performance of the last century',
    optionB: 'Go back and sit in the room for the conversation that changed the century but no one recorded',
  },
  {
    id: 'tt-32',
    category: 'time-traveler',
    optionA: 'Experience one full day from the perspective of a person who lived three hundred years ago',
    optionB: 'Experience one full day from the perspective of a person who will live three hundred years from now',
  },
  {
    id: 'tt-33',
    category: 'time-traveler',
    optionA: 'Travel back to the moment a great friendship began and remember exactly why it did',
    optionB: 'Travel forward to see which of your current friendships outlasts everything else',
  },
  {
    id: 'tt-34',
    category: 'time-traveler',
    optionA: 'Spend a night in a world where one major historical event never happened',
    optionB: 'Spend a night in a world where one historical mistake was corrected and see what changed',
  },
  {
    id: 'tt-35',
    category: 'time-traveler',
    optionA: 'Return to a single ordinary Tuesday from your past that you have almost completely forgotten',
    optionB: 'Visit a single ordinary Tuesday from your future that has not happened yet',
  },

  // -------------------------------------------------------------------------
  // Deep Desires (dd-1 through dd-35)
  // -------------------------------------------------------------------------
  {
    id: 'dd-1',
    category: 'deep-desires',
    optionA: 'Be globally famous and admired by millions, but profoundly lonely in your private life',
    optionB: 'Be completely unknown to the world but deeply loved by a small circle of people',
  },
  {
    id: 'dd-2',
    category: 'deep-desires',
    optionA: 'Achieve your single biggest life goal, but lose your best friend in the process',
    optionB: 'Keep that friendship intact forever, but never reach that goal',
  },
  {
    id: 'dd-3',
    category: 'deep-desires',
    optionA: 'Find your true soulmate but have to permanently give up your dream career',
    optionB: 'Live out your dream career fully but never find that once-in-a-lifetime love',
  },
  {
    id: 'dd-4',
    category: 'deep-desires',
    optionA: 'Be financially secure for life doing work that bores you completely',
    optionB: 'Be financially unstable doing the work you feel you were born to do',
  },
  {
    id: 'dd-5',
    category: 'deep-desires',
    optionA: 'Know your exact life purpose from this moment forward with perfect clarity',
    optionB: 'Spend your life searching for it, experiencing a richer and more varied journey',
  },
  {
    id: 'dd-6',
    category: 'deep-desires',
    optionA: 'Have a life full of extraordinary adventures and experiences but very little stability',
    optionB: 'Have a life of deep stability, security, and peace but limited adventure',
  },
  {
    id: 'dd-7',
    category: 'deep-desires',
    optionA: 'Be remembered long after you are gone for something extraordinary you created',
    optionB: 'Be deeply and profoundly missed by those who knew you for the kind of person you were',
  },
  {
    id: 'dd-8',
    category: 'deep-desires',
    optionA: 'Love someone completely and unconditionally who can only love you back seventy percent',
    optionB: 'Be loved completely and unconditionally by someone you can only give seventy percent to',
  },
  {
    id: 'dd-9',
    category: 'deep-desires',
    optionA: 'Spend your remaining years pursuing one grand passion that fulfills you completely',
    optionB: 'Divide your time across many things that bring steady but smaller joy',
  },
  {
    id: 'dd-10',
    category: 'deep-desires',
    optionA: 'Have perfect clarity about who you truly are as a person',
    optionB: 'Have perfect clarity about what you truly want from your life',
  },
  {
    id: 'dd-11',
    category: 'deep-desires',
    optionA: 'Fall into the most transformative love of your life knowing with certainty it will not last',
    optionB: 'Stay in a comfortable, stable love that never quite reaches those extraordinary heights',
  },
  {
    id: 'dd-12',
    category: 'deep-desires',
    optionA: 'Achieve everything you have ever dreamed of by age 40 and spend the rest in quiet fulfillment',
    optionB: 'Spend your whole life in devoted pursuit of your dreams, never quite arriving but always reaching',
  },
  {
    id: 'dd-13',
    category: 'deep-desires',
    optionA: 'Live a life that makes your parents deeply proud, even if it is not fully your own',
    optionB: 'Live a life that is entirely and authentically yours, even if it disappoints those who love you',
  },
  {
    id: 'dd-14',
    category: 'deep-desires',
    optionA: 'Have everything you want but never experience the hunger of wanting something deeply',
    optionB: 'Deeply long for things and only occasionally experience something truly extraordinary',
  },
  {
    id: 'dd-15',
    category: 'deep-desires',
    optionA: 'Have every form of career success imaginable but struggle deeply in love',
    optionB: 'Have a lasting, profound love but never quite find professional meaning or fulfillment',
  },
  {
    id: 'dd-16',
    category: 'deep-desires',
    optionA: 'Know before you die that you made the right choices in your life',
    optionB: 'Wonder your entire life but die feeling completely at peace regardless',
  },
  {
    id: 'dd-17',
    category: 'deep-desires',
    optionA: 'Be told exactly what your greatest strengths are by the people who know you best',
    optionB: 'Be told the single thing holding you back from your full potential',
  },
  {
    id: 'dd-18',
    category: 'deep-desires',
    optionA: 'Have one perfect day completely in flow — effortlessly doing what you love — on infinite repeat',
    optionB: 'Have every day be slightly imperfect but always marked by genuine growth',
  },
  {
    id: 'dd-19',
    category: 'deep-desires',
    optionA: 'Make one bold life choice right now with no safety net and no guaranteed outcome',
    optionB: 'Make a safe, careful choice that guarantees a decent but unremarkable life',
  },
  {
    id: 'dd-20',
    category: 'deep-desires',
    optionA: 'Be the person who inspired countless others to reach their dreams, even if you never reached yours',
    optionB: 'Be the person who reached their own dreams fully but inspired no one else in the process',
  },
  {
    id: 'dd-21',
    category: 'deep-desires',
    optionA: 'Build something that outlasts you by a thousand years',
    optionB: 'Live a life so fully felt that you need nothing to outlast you',
  },
  {
    id: 'dd-22',
    category: 'deep-desires',
    optionA: 'Know with certainty that you are on the right path',
    optionB: 'Have the courage to change paths without needing to be certain',
  },
  {
    id: 'dd-23',
    category: 'deep-desires',
    optionA: 'Be given exactly what you have always wanted but could never ask for',
    optionB: 'Ask for what you have always wanted and have someone actually say yes',
  },
  {
    id: 'dd-24',
    category: 'deep-desires',
    optionA: 'Find a purpose so clear that every decision becomes simple',
    optionB: 'Live with beautiful complexity and never stop discovering what matters to you',
  },
  {
    id: 'dd-25',
    category: 'deep-desires',
    optionA: 'Be truly known by one person in a way you have never allowed before',
    optionB: 'Know yourself so completely that no one else needs to',
  },
  {
    id: 'dd-26',
    category: 'deep-desires',
    optionA: 'Have a year of complete freedom to do only what you care most about',
    optionB: 'Have a single day so perfectly aligned with who you are that it changes everything',
  },
  {
    id: 'dd-27',
    category: 'deep-desires',
    optionA: 'Create something that moves a stranger deeply without ever knowing it happened',
    optionB: 'Be moved so deeply by a stranger\'s work that you are changed by it',
  },
  {
    id: 'dd-28',
    category: 'deep-desires',
    optionA: 'Let go of the version of your life you thought you were supposed to have',
    optionB: 'Fully step into the version of your life you have been afraid to claim',
  },
  {
    id: 'dd-29',
    category: 'deep-desires',
    optionA: 'Have the life you desire handed to you without having earned it',
    optionB: 'Earn exactly the life you desire through the full cost of getting there',
  },
  {
    id: 'dd-30',
    category: 'deep-desires',
    optionA: 'Be loved for who you are right now, imperfections and all',
    optionB: 'Be loved for who you are becoming, even before you get there',
  },
  {
    id: 'dd-31',
    category: 'deep-desires',
    optionA: 'Stop wanting something that has never come and finally feel peace about it',
    optionB: 'Keep wanting it and trust that the wanting itself is leading somewhere',
  },
  {
    id: 'dd-32',
    category: 'deep-desires',
    optionA: 'Have the life you have always imagined for yourself but never the ability to imagine beyond it',
    optionB: 'Never get the life you imagined but keep gaining the capacity to imagine bigger ones',
  },
  {
    id: 'dd-33',
    category: 'deep-desires',
    optionA: 'Spend a year doing only the work you were made for, then return to ordinary life',
    optionB: 'Spend your whole life doing ordinary work but carry the work you were made for inside you',
  },
  {
    id: 'dd-34',
    category: 'deep-desires',
    optionA: 'Know the one thing holding you back and have the will to remove it',
    optionB: 'Have the will to move forward without ever needing to know what held you back',
  },
  {
    id: 'dd-35',
    category: 'deep-desires',
    optionA: 'Have everything you asked for in your twenties',
    optionB: 'Have everything you will understand you needed by the end',
  },

  // -------------------------------------------------------------------------
  // Career Climber (cc-1 through cc-20)
  // -------------------------------------------------------------------------
  {
    id: 'cc-1',
    category: 'career-climber',
    optionA: 'Be the most respected professional in your entire industry but earn the lowest salary',
    optionB: 'Be the highest-paid person in your field but widely regarded as the least respected',
  },
  {
    id: 'cc-2',
    category: 'career-climber',
    optionA: 'Have your absolute dream job with a brutal three-hour daily commute each way',
    optionB: 'Have a perfectly fine but uninspiring job that is literally five minutes from home',
  },
  {
    id: 'cc-3',
    category: 'career-climber',
    optionA: 'Work eighty hours a week doing work you are genuinely and passionately in love with',
    optionB: 'Work thirty-five hours a week doing work you feel completely indifferent about',
  },
  {
    id: 'cc-4',
    category: 'career-climber',
    optionA: 'Have a boss who pushes you hard past your limits and drives real results',
    optionB: 'Have a completely hands-off boss who leaves you alone but offers no challenge or growth',
  },
  {
    id: 'cc-5',
    category: 'career-climber',
    optionA: 'Be promoted into a management role you never wanted but that pays significantly more',
    optionB: 'Stay in the role you love with no promotion path and no growth opportunity',
  },
  {
    id: 'cc-6',
    category: 'career-climber',
    optionA: 'Take a massive career risk with a forty percent chance of a life-changing breakthrough',
    optionB: 'Play it safe with a strategy that guarantees steady, reliable, but modest progress',
  },
  {
    id: 'cc-7',
    category: 'career-climber',
    optionA: 'Work at a startup where you have huge individual impact but face constant instability',
    optionB: 'Work at a large corporation where you are stable and comfortable but largely anonymous',
  },
  {
    id: 'cc-8',
    category: 'career-climber',
    optionA: 'Give the best and most polished presentation of your entire career and receive zero recognition',
    optionB: 'Give a mediocre and forgettable presentation and receive a major promotion for it',
  },
  {
    id: 'cc-9',
    category: 'career-climber',
    optionA: 'Have a brilliant mentor who is brutally direct and sometimes harsh in their feedback',
    optionB: 'Be left entirely to your own devices to figure everything out without guidance',
  },
  {
    id: 'cc-10',
    category: 'career-climber',
    optionA: 'Work fully remotely forever but be consistently passed over for promotions and visibility',
    optionB: 'Be in the office every day but be the first person considered for every opportunity',
  },
  {
    id: 'cc-11',
    category: 'career-climber',
    optionA: 'Be told by your entire team that you are the best leader they have ever had',
    optionB: "Be told by your company's executives that you are the top performer they have ever seen",
  },
  {
    id: 'cc-12',
    category: 'career-climber',
    optionA: 'Land your absolute dream job but have to relocate to a city you genuinely dislike',
    optionB: 'Stay in the city you love working in a job that is just perfectly okay',
  },
  {
    id: 'cc-13',
    category: 'career-climber',
    optionA: 'Start your own business knowing that seventy percent of startups ultimately fail',
    optionB: 'Climb the corporate ladder knowing you will retire comfortably but never build anything of your own',
  },
  {
    id: 'cc-14',
    category: 'career-climber',
    optionA: 'Be seen by everyone as creative, exciting, and visionary but unfortunately unreliable',
    optionB: 'Be seen as consistent, dependable, and trustworthy but never recognized as innovative',
  },
  {
    id: 'cc-15',
    category: 'career-climber',
    optionA: 'Get a massive and meaningful raise but work directly under a genuinely terrible manager',
    optionB: 'Turn down the raise and continue working with a team you absolutely love',
  },
  {
    id: 'cc-16',
    category: 'career-climber',
    optionA: 'Have complete autonomy in your role but receive no feedback on how you are actually doing',
    optionB: 'Get highly specific and useful feedback constantly but be micromanaged at every turn',
  },
  {
    id: 'cc-17',
    category: 'career-climber',
    optionA: 'Spend the next five years building a career you are deeply uncertain about',
    optionB: 'Spend five years exploring and experimenting to find what truly lights you up professionally',
  },
  {
    id: 'cc-18',
    category: 'career-climber',
    optionA: 'Have a career that makes you feel genuinely powerful and influential',
    optionB: 'Have a career that makes you feel deeply purposeful and meaningfully connected to others',
  },
  {
    id: 'cc-19',
    category: 'career-climber',
    optionA: 'Always be the smartest and most knowledgeable person in every room and meeting',
    optionB: 'Always be the person everyone turns to for leadership, calm, and genuine trust',
  },
  {
    id: 'cc-20',
    category: 'career-climber',
    optionA: 'Retire at age 45 with enough money to live comfortably but nothing left to build or pursue',
    optionB: 'Work until 65, spending those years building something truly significant and lasting',
  },

  // -------------------------------------------------------------------------
  // Tech Dystopia (td-1 through td-20)
  // -------------------------------------------------------------------------
  {
    id: 'td-1',
    category: 'tech-dystopia',
    optionA: 'Live in a world where AI handles all creative work so humans never need to create again',
    optionB: 'Live in a world where AI handles all physical labor so humans never work physically again',
  },
  {
    id: 'td-2',
    category: 'tech-dystopia',
    optionA: 'Have a brain chip that makes you ten times smarter but gives up some privacy in your thoughts',
    optionB: 'Live without any chip at all and remain at your entirely natural level of intelligence',
  },
  {
    id: 'td-3',
    category: 'tech-dystopia',
    optionA: 'Have every conversation you have recorded and stored forever by a central AI',
    optionB: 'Have no record of any conversation ever, risking the loss of every meaningful exchange',
  },
  {
    id: 'td-4',
    category: 'tech-dystopia',
    optionA: 'Live in a world where your emotional mood is continuously monitored by your employer',
    optionB: 'Live in a world where your physical health data is monitored and shared without full consent',
  },
  {
    id: 'td-5',
    category: 'tech-dystopia',
    optionA: 'Have a personal AI that knows you better than you know yourself and acts on it',
    optionB: 'Have complete privacy from all AI but navigate every important decision entirely alone',
  },
  {
    id: 'td-6',
    category: 'tech-dystopia',
    optionA: 'Never be tracked digitally again but permanently lose access to all technology conveniences',
    optionB: 'Be fully and permanently trackable but gain access to extraordinarily powerful AI tools',
  },
  {
    id: 'td-7',
    category: 'tech-dystopia',
    optionA: "Live in a society where everyone's public reputation score affects every aspect of daily life",
    optionB: 'Live in a society where reputation is entirely private but corruption is completely rampant',
  },
  {
    id: 'td-8',
    category: 'tech-dystopia',
    optionA: 'Have an AI compose every email, message, and letter on your behalf, perfectly',
    optionB: 'Write every single word of your own communications with absolutely no AI assistance ever',
  },
  {
    id: 'td-9',
    category: 'tech-dystopia',
    optionA: 'Live in a world where social media platforms no longer exist in any form',
    optionB: 'Live in a world where social media exists but shows only completely unfiltered, unedited reality',
  },
  {
    id: 'td-10',
    category: 'tech-dystopia',
    optionA: 'Have a neural link giving you instant access to all of human knowledge, but lose all quiet thought',
    optionB: 'Have a fully private and disconnected mind but struggle to access and retain information quickly',
  },
  {
    id: 'td-11',
    category: 'tech-dystopia',
    optionA: 'Have an AI therapist with complete access to every detail of your mental and emotional life',
    optionB: 'Have no mental health support system of any kind but retain total emotional privacy',
  },
  {
    id: 'td-12',
    category: 'tech-dystopia',
    optionA: 'Have technology that accurately predicts your health problems ten years before they emerge',
    optionB: 'Have total medical privacy with no predictive health technology in your life at all',
  },
  {
    id: 'td-13',
    category: 'tech-dystopia',
    optionA: 'Live in a city where self-driving everything makes transport effortless but no one manually drives',
    optionB: 'Live in a city where humans still drive everything but traffic is completely chaotic',
  },
  {
    id: 'td-14',
    category: 'tech-dystopia',
    optionA: 'Have technology that detects lies in real time during any conversation you have',
    optionB: 'Live in a world where everyone else has this lie-detection technology except you',
  },
  {
    id: 'td-15',
    category: 'tech-dystopia',
    optionA: 'Use AI to fully simulate any life experience — travel, relationships, adventure — from home',
    optionB: 'Experience everything firsthand, in real life, slower and with genuine risk and cost',
  },
  {
    id: 'td-16',
    category: 'tech-dystopia',
    optionA: 'Live in a world where all memories can be digitally backed up and perfectly restored',
    optionB: "Live in a world where memories are entirely your own — precious, imperfect, and irreplaceable",
  },
  {
    id: 'td-17',
    category: 'tech-dystopia',
    optionA: 'Have your entire social media presence managed by an AI version of you that represents you perfectly',
    optionB: 'Run all your own accounts completely authentically, messily, and entirely by yourself',
  },
  {
    id: 'td-18',
    category: 'tech-dystopia',
    optionA: 'Live in a world where deep fakes are illegal but total surveillance is the trade-off',
    optionB: 'Live in a world where deep fakes run rampant but surveillance does not exist at all',
  },
  {
    id: 'td-19',
    category: 'tech-dystopia',
    optionA: 'Have a robot that handles every chore and errand inside and around your home',
    optionB: 'Have a full-time human assistant who manages your professional and social schedule',
  },
  {
    id: 'td-20',
    category: 'tech-dystopia',
    optionA: 'Live in the last city on Earth that refuses all smart technology and AI integration',
    optionB: "Live in the world's most advanced smart city where everything is continuously AI-optimized",
  },

  // -------------------------------------------------------------------------
  // Wildest Dreams (wd-1 through wd-35)
  // -------------------------------------------------------------------------
  {
    id: 'wd-1',
    category: 'wildest-dreams',
    optionA: 'Be able to fly freely through the air but only at a casual walking pace',
    optionB: 'Run at a hundred miles per hour but only ever on the ground',
  },
  {
    id: 'wd-2',
    category: 'wildest-dreams',
    optionA: 'Speak to animals fluently but they only ever want to complain about their problems',
    optionB: 'Read human minds perfectly but only ever pick up mundane and trivial thoughts',
  },
  {
    id: 'wd-3',
    category: 'wildest-dreams',
    optionA: 'Pause time completely for ten seconds, once every day',
    optionB: 'Rewind time by exactly one minute, once every week',
  },
  {
    id: 'wd-4',
    category: 'wildest-dreams',
    optionA: 'Breathe underwater naturally and permanently without any equipment',
    optionB: 'Survive in the vacuum of outer space without any suit or equipment',
  },
  {
    id: 'wd-5',
    category: 'wildest-dreams',
    optionA: 'Have the power to completely heal any illness in one person, once per year',
    optionB: 'Have the power to prevent any accident from happening, once per month',
  },
  {
    id: 'wd-6',
    category: 'wildest-dreams',
    optionA: 'Be completely invisible for one full hour per day, but you never know exactly when it will happen',
    optionB: 'Choose exactly when to become invisible, but only for five minutes each week',
  },
  {
    id: 'wd-7',
    category: 'wildest-dreams',
    optionA: 'Have an incredibly powerful superpower that only works when absolutely no one is watching',
    optionB: 'Have a more modest superpower that works anytime, but everyone around you can always see it',
  },
  {
    id: 'wd-8',
    category: 'wildest-dreams',
    optionA: 'Be able to fluently speak and understand every language currently spoken on Earth, but forget your own',
    optionB: 'Speak only your native language but have the ability to understand every language ever spoken in history',
  },
  {
    id: 'wd-9',
    category: 'wildest-dreams',
    optionA: 'Instantly copy any skill you observe someone perform once, but you can never practice or improve it',
    optionB: 'Achieve full mastery of one single skill of your choice in an instant, but only ever that one',
  },
  {
    id: 'wd-10',
    category: 'wildest-dreams',
    optionA: 'Live in a world where every person chooses one minor superpower of their own',
    optionB: 'Live in a world where superpowers are randomly and unpredictably distributed at birth',
  },
  {
    id: 'wd-11',
    category: 'wildest-dreams',
    optionA: 'Teleport instantly to anywhere you have already visited, but never somewhere you have not been',
    optionB: 'Take one single teleport anywhere on Earth you choose, including places you have never seen',
  },
  {
    id: 'wd-12',
    category: 'wildest-dreams',
    optionA: 'Own a fire-breathing dragon that obeys your every command but everyone in the world can see it',
    optionB: 'Have an invisible dragon only you can perceive, who gives you brilliant advice on anything',
  },
  {
    id: 'wd-13',
    category: 'wildest-dreams',
    optionA: 'Have the ability to make any plant grow to full size instantly with a touch',
    optionB: 'Have the ability to make any broken or malfunctioning machine work perfectly just by touching it',
  },
  {
    id: 'wd-14',
    category: 'wildest-dreams',
    optionA: 'Live permanently on the moon in a magical, fully comfortable habitat with a breathtaking view of Earth',
    optionB: 'Live in a stunning, fully magical underwater palace deep in the most beautiful ocean on Earth',
  },
  {
    id: 'wd-15',
    category: 'wildest-dreams',
    optionA: 'Have functional gills that let you live freely as both a land creature and a sea creature',
    optionB: 'Have wings that let you glide gracefully through the air, requiring a running start and unable to hover',
  },
  {
    id: 'wd-16',
    category: 'wildest-dreams',
    optionA: 'Stop all time except for yourself for exactly one minute, once every day',
    optionB: 'Slow all time to half speed for five full minutes, once every day',
  },
  {
    id: 'wd-17',
    category: 'wildest-dreams',
    optionA: 'Step inside any book you choose and live in its fictional world for twenty-four hours',
    optionB: 'Step inside any film you choose and live in its world for twenty-four hours',
  },
  {
    id: 'wd-18',
    category: 'wildest-dreams',
    optionA: 'Shrink to the size of a mouse at will whenever you like, but need a full hour to return to normal',
    optionB: 'Grow to thirty feet tall for ten explosive minutes, exactly once per day',
  },
  {
    id: 'wd-19',
    category: 'wildest-dreams',
    optionA: 'Conjure any food you have ever tasted before, instantly and in unlimited quantity',
    optionB: 'Conjure any drink that exists in the universe, including flavors you have never encountered',
  },
  {
    id: 'wd-20',
    category: 'wildest-dreams',
    optionA: 'Live in a parallel universe identical to ours except for one single major difference you get to pick',
    optionB: 'Stay in your current world but permanently change one thing about it of your choosing',
  },
  {
    id: 'wd-21',
    category: 'wildest-dreams',
    optionA: 'Have the ability to pause time for everyone except yourself, once a day',
    optionB: 'Have the ability to rewind the last sixty seconds of any situation, once a day',
  },
  {
    id: 'wd-22',
    category: 'wildest-dreams',
    optionA: 'Be able to communicate telepathically with one person of your choice for the rest of your life',
    optionB: 'Be able to communicate perfectly in any language including ones that no longer exist',
  },
  {
    id: 'wd-23',
    category: 'wildest-dreams',
    optionA: 'Have a door in your home that opens onto any natural landscape in the world',
    optionB: 'Have a window in your home that shows you any place in the world in real time',
  },
  {
    id: 'wd-24',
    category: 'wildest-dreams',
    optionA: 'Be able to make any plant grow instantly at full size with a touch',
    optionB: 'Be able to make any wound on a living creature heal completely with a touch',
  },
  {
    id: 'wd-25',
    category: 'wildest-dreams',
    optionA: 'Have the ability to record your dreams perfectly and replay them',
    optionB: 'Have the ability to design your dreams entirely before you fall asleep',
  },
  {
    id: 'wd-26',
    category: 'wildest-dreams',
    optionA: 'Be able to instantly learn any physical skill by watching it performed once',
    optionB: 'Be able to instantly master any instrument or art form after one hour of practice',
  },
  {
    id: 'wd-27',
    category: 'wildest-dreams',
    optionA: 'Have a pocket that is infinitely deep and can hold anything without weight',
    optionB: 'Have a bag that always contains exactly what you will need in the next hour',
  },
  {
    id: 'wd-28',
    category: 'wildest-dreams',
    optionA: 'Be able to see the full history of any object by touching it',
    optionB: 'Be able to see the full future of any object by touching it',
  },
  {
    id: 'wd-29',
    category: 'wildest-dreams',
    optionA: 'Control the weather in a one-mile radius around you at all times',
    optionB: 'Have the sun always shine for you personally while everything else stays as it is',
  },
  {
    id: 'wd-30',
    category: 'wildest-dreams',
    optionA: 'Be able to shrink to the size of an insect and explore the world at that scale',
    optionB: 'Be able to grow to the size of a building and see the world from that height',
  },
  {
    id: 'wd-31',
    category: 'wildest-dreams',
    optionA: 'Have the ability to read the mind of any animal you interact with',
    optionB: 'Have the ability to perfectly communicate any idea to any animal',
  },
  {
    id: 'wd-32',
    category: 'wildest-dreams',
    optionA: 'Be able to step into any painting or photograph and explore it as a real place',
    optionB: 'Be able to bring any scene from a book to life around you for ten minutes',
  },
  {
    id: 'wd-33',
    category: 'wildest-dreams',
    optionA: 'Have the ability to make any two people understand each other completely for one minute',
    optionB: 'Have the ability to make any one person understand you completely, once',
  },
  {
    id: 'wd-34',
    category: 'wildest-dreams',
    optionA: 'Be able to hear music that no one else can hear whenever you close your eyes',
    optionB: 'Be able to see colours that no existing human eye can perceive',
  },
  {
    id: 'wd-35',
    category: 'wildest-dreams',
    optionA: 'Have the ability to remember every book you have ever read with perfect clarity',
    optionB: 'Have the ability to read any book and experience it exactly as the author intended',
  },

  // -------------------------------------------------------------------------
  // Wildest Dreams — Tranche 3 (wd-36 through wd-55) [issue #555]
  // Wired but not sellable: T3_SELLABLE = false until Tim approves a build.
  // -------------------------------------------------------------------------
  {
    id: 'wd-36',
    category: 'wildest-dreams',
    optionA: 'Be able to erase any single memory from your own life completely and permanently',
    optionB: 'Be able to restore in full detail any memory you have ever lost or forgotten',
  },
  {
    id: 'wd-37',
    category: 'wildest-dreams',
    optionA: 'Have luck always break in your favour for every small daily inconvenience',
    optionB: 'Have luck break in your favour exactly once in a genuinely life-changing moment of your choice',
  },
  {
    id: 'wd-38',
    category: 'wildest-dreams',
    optionA: 'Age at exactly half the normal rate for the rest of your life',
    optionB: 'Choose the age you appear to be right now and remain at that apparent age forever',
  },
  {
    id: 'wd-39',
    category: 'wildest-dreams',
    optionA: 'Create a fully independent duplicate of yourself for one week every year',
    optionB: 'Exist as two simultaneous versions of yourself that share every memory in real time',
  },
  {
    id: 'wd-40',
    category: 'wildest-dreams',
    optionA: 'Feel exactly what another person is feeling at any moment you choose, without them knowing',
    optionB: 'Make any person feel precisely what you are feeling for one full minute, once a day',
  },
  {
    id: 'wd-41',
    category: 'wildest-dreams',
    optionA: 'Never be physically lost anywhere in the world for the rest of your life',
    optionB: 'Never forget how to do anything you have ever learned, no matter how long ago',
  },
  {
    id: 'wd-42',
    category: 'wildest-dreams',
    optionA: 'Hear with perfect clarity the song that is playing inside any person\'s head right now',
    optionB: 'Know instantly the one song that most precisely captures how any person is feeling at this moment',
  },
  {
    id: 'wd-43',
    category: 'wildest-dreams',
    optionA: 'Have every physical injury on your body fully healed within sixty seconds',
    optionB: 'Never develop any new illness, condition, or physical weakness for the rest of your life',
  },
  {
    id: 'wd-44',
    category: 'wildest-dreams',
    optionA: 'Move any object you can see using only your mind, with the force of your own arms',
    optionB: 'Hold any object you touch completely immovable against any force in the universe',
  },
  {
    id: 'wd-45',
    category: 'wildest-dreams',
    optionA: 'Perfectly replicate any voice, accent, or sound you have ever heard',
    optionB: 'Sing with the exact voice of any person who has ever lived, switching freely between them',
  },
  {
    id: 'wd-46',
    category: 'wildest-dreams',
    optionA: 'Slow your perception of time so that every hour feels like a full unhurried day',
    optionB: 'Speed up your perception so that any tedious wait or commute feels like it lasts seconds',
  },
  {
    id: 'wd-47',
    category: 'wildest-dreams',
    optionA: 'See the full emotional history of any place you enter the moment you walk in',
    optionB: 'See the single most defining memory of any person\'s life the moment you first meet them',
  },
  {
    id: 'wd-48',
    category: 'wildest-dreams',
    optionA: 'Give any one person in your life the talent they would have loved most but never had',
    optionB: 'Permanently remove any one fear from any one person you choose, once and for all',
  },
  {
    id: 'wd-49',
    category: 'wildest-dreams',
    optionA: 'Permanently change one rule of nature for the entire world, chosen by you',
    optionB: 'Temporarily suspend one rule of nature for yourself alone for one hour each day',
  },
  {
    id: 'wd-50',
    category: 'wildest-dreams',
    optionA: 'Relive any single memory you choose exactly as it happened, with all the same feelings',
    optionB: 'Step inside a memory that belongs to someone else and experience it entirely as they did',
  },
  {
    id: 'wd-51',
    category: 'wildest-dreams',
    optionA: 'Sense when any important turning point in your own life is approaching, days before it arrives',
    optionB: 'Recognise in real time exactly what matters most about any situation you are inside',
  },
  {
    id: 'wd-52',
    category: 'wildest-dreams',
    optionA: 'Make any two strangers instantly feel they have known each other their entire lives',
    optionB: 'Make any single stranger feel completely safe and at ease in your presence the moment you meet',
  },
  {
    id: 'wd-53',
    category: 'wildest-dreams',
    optionA: 'Know the full name of every person who is thinking about you right now',
    optionB: 'Know the full name of every person who will play a significant role in your future',
  },
  {
    id: 'wd-54',
    category: 'wildest-dreams',
    optionA: 'Pause your experience of grief for any length of time and return to it only when you are ready',
    optionB: 'Feel complete and genuine closure about any finished chapter of your life, once per year',
  },
  {
    id: 'wd-55',
    category: 'wildest-dreams',
    optionA: 'Conjure yourself into any place in the world you have always longed to visit, for one hour, once a month',
    optionB: 'Conjure any person you have never met for one genuine uninterrupted conversation, once a year',
  },

  // =========================================================================
  // EXPANSION PACKS (volume 2)
  // Paid continuation for the free categories. Free categories give away all
  // of volume 1; everything with volume >= 2 is unlocked with the category.
  // =========================================================================

  // -------------------------------------------------------------------------
  // Moral Compass — Expansion Pack (mc-21 through mc-40)
  // -------------------------------------------------------------------------
  { id: 'mc-21', category: 'moral-compass', volume: 2, optionA: 'Find twenty dollars on the playground and hand it to a teacher', optionB: 'Keep it, since nobody saw you pick it up' },
  { id: 'mc-22', category: 'moral-compass', volume: 2, optionA: 'Admit you broke the window and lose your allowance for a month', optionB: 'Stay quiet and let everyone think the wind did it' },
  { id: 'mc-23', category: 'moral-compass', volume: 2, optionA: 'Share your lunch with a classmate who forgot theirs and go a little hungry', optionB: 'Eat your whole lunch because you need the energy for practice' },
  { id: 'mc-24', category: 'moral-compass', volume: 2, optionA: 'Tell your friend their drawing needs work when they ask for honest feedback', optionB: 'Say it is perfect so they feel great today' },
  { id: 'mc-25', category: 'moral-compass', volume: 2, optionA: 'Give the last seat on the bus to an older person and stand the whole ride', optionB: 'Keep the seat because you got there first' },
  { id: 'mc-26', category: 'moral-compass', volume: 2, optionA: 'Win a game because the referee missed your foul and say nothing', optionB: 'Tell the referee and risk losing the game' },
  { id: 'mc-27', category: 'moral-compass', volume: 2, optionA: 'Stick up for the new kid being teased, even if your friends get annoyed', optionB: 'Stay quiet so you do not lose your friends' },
  { id: 'mc-28', category: 'moral-compass', volume: 2, optionA: 'Return the extra toy the store accidentally put in your bag', optionB: 'Keep it since it was the store\'s mistake' },
  { id: 'mc-29', category: 'moral-compass', volume: 2, optionA: 'Tell your parents your sibling broke the rule they asked you about', optionB: 'Cover for your sibling and take the blame yourself' },
  { id: 'mc-30', category: 'moral-compass', volume: 2, optionA: 'Give your birthday money to an animal shelter', optionB: 'Save it for the game you have wanted all year' },
  { id: 'mc-31', category: 'moral-compass', volume: 2, optionA: 'Let a teammate who tried hard take the final shot even if they might miss', optionB: 'Take the shot yourself because you are more likely to make it' },
  { id: 'mc-32', category: 'moral-compass', volume: 2, optionA: 'Tell the truth and get a friend in trouble', optionB: 'Tell a small lie and keep your friend out of trouble' },
  { id: 'mc-33', category: 'moral-compass', volume: 2, optionA: 'Clean up a mess you did not make because the room needs to be ready', optionB: 'Leave it and let the person who made it deal with it' },
  { id: 'mc-34', category: 'moral-compass', volume: 2, optionA: 'Get a trophy you did not really earn', optionB: 'Get no trophy but know you played your very best' },
  { id: 'mc-35', category: 'moral-compass', volume: 2, optionA: 'Invite the kid nobody invites to your party', optionB: 'Only invite your closest friends so everyone is comfortable' },
  { id: 'mc-36', category: 'moral-compass', volume: 2, optionA: 'Say sorry first even when you think the fight was not your fault', optionB: 'Wait for the other person to apologize first' },
  { id: 'mc-37', category: 'moral-compass', volume: 2, optionA: 'Use your one wish to fix something for your family', optionB: 'Use your one wish to fix something for the whole world' },
  { id: 'mc-38', category: 'moral-compass', volume: 2, optionA: 'Spend your Saturday helping a neighbor move', optionB: 'Spend your Saturday doing exactly what you want' },
  { id: 'mc-39', category: 'moral-compass', volume: 2, optionA: 'Tell a grown-up about a friend who is being hurt, even if they begged you not to', optionB: 'Keep the promise you made to your friend' },
  { id: 'mc-40', category: 'moral-compass', volume: 2, optionA: 'Forgive someone who never says sorry', optionB: 'Stay upset until they finally apologize' },

  // -------------------------------------------------------------------------
  // Social Blunders — Expansion Pack (sb-21 through sb-40)
  // -------------------------------------------------------------------------
  { id: 'sb-21', category: 'social-blunders', volume: 2, optionA: 'Wave enthusiastically at someone who was waving at the person behind you', optionB: 'Call your teacher "Mom" in front of the whole class' },
  { id: 'sb-22', category: 'social-blunders', volume: 2, optionA: 'Have your stomach growl loudly during the quietest moment of a test', optionB: 'Sneeze so hard your glasses fly across the room' },
  { id: 'sb-23', category: 'social-blunders', volume: 2, optionA: 'Trip and fall on stage at the school play', optionB: 'Forget every one of your lines but stay standing' },
  { id: 'sb-24', category: 'social-blunders', volume: 2, optionA: 'Walk around all day with spinach in your teeth and nobody tells you', optionB: 'Walk around all day with your shirt on inside out' },
  { id: 'sb-25', category: 'social-blunders', volume: 2, optionA: 'Laugh so hard that milk comes out of your nose at a fancy dinner', optionB: 'Hiccup nonstop through your best friend\'s birthday speech' },
  { id: 'sb-26', category: 'social-blunders', volume: 2, optionA: 'Accidentally send a silly selfie to the whole class group chat', optionB: 'Accidentally like a photo from five years ago on someone\'s profile' },
  { id: 'sb-27', category: 'social-blunders', volume: 2, optionA: 'Sing happy birthday loudly to the wrong person', optionB: 'Give a hug to someone who was only reaching for a handshake' },
  { id: 'sb-28', category: 'social-blunders', volume: 2, optionA: 'Show up to a costume party in full costume when nobody else dressed up', optionB: 'Show up in normal clothes when everyone else is in costume' },
  { id: 'sb-29', category: 'social-blunders', volume: 2, optionA: 'Have your voice crack in the middle of your class presentation', optionB: 'Have your phone go off with an embarrassing ringtone during it' },
  { id: 'sb-30', category: 'social-blunders', volume: 2, optionA: 'Get caught talking to yourself in the mirror', optionB: 'Get caught dancing alone in the kitchen' },
  { id: 'sb-31', category: 'social-blunders', volume: 2, optionA: 'Forget the name of someone you have met five times', optionB: 'Call someone by the wrong name all year long' },
  { id: 'sb-32', category: 'social-blunders', volume: 2, optionA: 'Push on a door that clearly says PULL while people watch', optionB: 'Say "you too" when the waiter tells you to enjoy your meal' },
  { id: 'sb-33', category: 'social-blunders', volume: 2, optionA: 'Spill a whole tray of food in the busy cafeteria', optionB: 'Sit down at the wrong lunch table and only notice after a full minute' },
  { id: 'sb-34', category: 'social-blunders', volume: 2, optionA: 'Have a sneeze turn into a very loud honk', optionB: 'Have a yawn turn into a very loud roar' },
  { id: 'sb-35', category: 'social-blunders', volume: 2, optionA: 'Tell a joke and get complete silence', optionB: 'Laugh loudly at a joke before realizing it was not a joke' },
  { id: 'sb-36', category: 'social-blunders', volume: 2, optionA: 'Wear two different shoes to school and notice at lunch', optionB: 'Wear pajama pants to school and notice at the front door' },
  { id: 'sb-37', category: 'social-blunders', volume: 2, optionA: 'Get stuck in a hug that goes on way too long', optionB: 'Get stuck in a handshake neither of you knows how to end' },
  { id: 'sb-38', category: 'social-blunders', volume: 2, optionA: 'Reply "haha" to serious news because you did not read it properly', optionB: 'Send a message meant for your friend to your grandparent' },
  { id: 'sb-39', category: 'social-blunders', volume: 2, optionA: 'Burp loudly during a moment of silence', optionB: 'Fall asleep and snore during a movie with friends' },
  { id: 'sb-40', category: 'social-blunders', volume: 2, optionA: 'Realize you have been pronouncing a common word wrong your whole life', optionB: 'Realize you have been singing the wrong lyrics to your favorite song for years' },

  // -------------------------------------------------------------------------
  // Career Climber — Expansion Pack (cc-21 through cc-40)
  // -------------------------------------------------------------------------
  { id: 'cc-21', category: 'career-climber', volume: 2, optionA: 'Be the captain of a team that usually loses', optionB: 'Be a regular player on a team that always wins' },
  { id: 'cc-22', category: 'career-climber', volume: 2, optionA: 'Be a famous chef who works every night and weekend', optionB: 'Be an unknown chef with every evening free for family' },
  { id: 'cc-23', category: 'career-climber', volume: 2, optionA: 'Have a job where you travel to a new country every month', optionB: 'Have a job where you work from home and never commute' },
  { id: 'cc-24', category: 'career-climber', volume: 2, optionA: 'Be the smartest person in the room but nobody listens to you', optionB: 'Be average but everyone listens to what you say' },
  { id: 'cc-25', category: 'career-climber', volume: 2, optionA: 'Invent something that helps millions but nobody knows your name', optionB: 'Be famous for something small that fades in a year' },
  { id: 'cc-26', category: 'career-climber', volume: 2, optionA: 'Be a veterinarian who sometimes gets bitten', optionB: 'Be a zookeeper who sometimes gets sprayed' },
  { id: 'cc-27', category: 'career-climber', volume: 2, optionA: 'Be the boss and make every hard decision', optionB: 'Be the trusted expert whose advice the boss always follows' },
  { id: 'cc-28', category: 'career-climber', volume: 2, optionA: 'Work four long days a week with three-day weekends', optionB: 'Work five short days a week with every afternoon free' },
  { id: 'cc-29', category: 'career-climber', volume: 2, optionA: 'Be an astronaut who spends a year away from everyone you love', optionB: 'Be the mission controller who stays home but never leaves Earth' },
  { id: 'cc-30', category: 'career-climber', volume: 2, optionA: 'Start your own small business that might fail', optionB: 'Take a safe job at a big company that will never be exciting' },
  { id: 'cc-31', category: 'career-climber', volume: 2, optionA: 'Be a teacher who changes one student\'s life every year', optionB: 'Be an author whose book is read by a million people once' },
  { id: 'cc-32', category: 'career-climber', volume: 2, optionA: 'Give a speech to a thousand people', optionB: 'Write a report that a thousand people must read' },
  { id: 'cc-33', category: 'career-climber', volume: 2, optionA: 'Be the best at a job you find boring', optionB: 'Be merely okay at a job you absolutely love' },
  { id: 'cc-34', category: 'career-climber', volume: 2, optionA: 'Work with your best friend and risk the friendship', optionB: 'Work with strangers and keep the friendship separate' },
  { id: 'cc-35', category: 'career-climber', volume: 2, optionA: 'Be a professional athlete for ten years then retire', optionB: 'Be a doctor for forty years' },
  { id: 'cc-36', category: 'career-climber', volume: 2, optionA: 'Get a promotion but have to move far from home', optionB: 'Stay in your current role near everyone you know' },
  { id: 'cc-37', category: 'career-climber', volume: 2, optionA: 'Be the first person to do something new and risky', optionB: 'Be the person who makes something good even better' },
  { id: 'cc-38', category: 'career-climber', volume: 2, optionA: 'Build video games for a living but never have time to play them', optionB: 'Play video games every evening but build spreadsheets all day' },
  { id: 'cc-39', category: 'career-climber', volume: 2, optionA: 'Be a scientist who discovers something in fifty years', optionB: 'Be a firefighter who saves someone this year' },
  { id: 'cc-40', category: 'career-climber', volume: 2, optionA: 'Have a mentor who is tough but makes you great', optionB: 'Have a mentor who is kind but lets you coast' },

  // -------------------------------------------------------------------------
  // Tech Dystopia — Expansion Pack (td-21 through td-40)
  // -------------------------------------------------------------------------
  { id: 'td-21', category: 'tech-dystopia', volume: 2, optionA: 'Have a robot that does all your homework but you learn nothing', optionB: 'Have a robot that quizzes you nonstop until you know everything' },
  { id: 'td-22', category: 'tech-dystopia', volume: 2, optionA: 'Live in a house that knows exactly what you want before you ask', optionB: 'Live in a house that cannot hear or see you at all' },
  { id: 'td-23', category: 'tech-dystopia', volume: 2, optionA: 'Give up video games forever', optionB: 'Give up watching videos forever' },
  { id: 'td-24', category: 'tech-dystopia', volume: 2, optionA: 'Have a phone that only works for one hour a day', optionB: 'Have a phone that works all day but everyone can see your screen' },
  { id: 'td-25', category: 'tech-dystopia', volume: 2, optionA: 'Ride in a self-driving car that is never wrong but never fun', optionB: 'Drive yourself and sometimes get lost' },
  { id: 'td-26', category: 'tech-dystopia', volume: 2, optionA: 'Have a robot pet that never gets sick but never really loves you', optionB: 'Have a real pet that needs care and sometimes gets sick' },
  { id: 'td-27', category: 'tech-dystopia', volume: 2, optionA: 'Learn any skill instantly by downloading it to your brain', optionB: 'Learn every skill the slow way but remember it forever' },
  { id: 'td-28', category: 'tech-dystopia', volume: 2, optionA: 'Have a watch that tells you exactly how long every task will take', optionB: 'Have a watch that tells you exactly how someone feels about you' },
  { id: 'td-29', category: 'tech-dystopia', volume: 2, optionA: 'Go to school in virtual reality from your bedroom', optionB: 'Go to a real school with no screens allowed anywhere' },
  { id: 'td-30', category: 'tech-dystopia', volume: 2, optionA: 'Have a drone deliver anything you want in ten minutes', optionB: 'Have a 3D printer that makes anything you want in an hour' },
  { id: 'td-31', category: 'tech-dystopia', volume: 2, optionA: 'Have a translator in your ear so you understand every language', optionB: 'Have a device that lets you talk to animals' },
  { id: 'td-32', category: 'tech-dystopia', volume: 2, optionA: 'Have a robot friend who agrees with everything you say', optionB: 'Have a robot friend who argues with you about everything' },
  { id: 'td-33', category: 'tech-dystopia', volume: 2, optionA: 'Have a map that shows where everyone you know is right now', optionB: 'Have a map that shows where everyone you know will be tomorrow' },
  { id: 'td-34', category: 'tech-dystopia', volume: 2, optionA: 'Never have to charge any device ever again', optionB: 'Never have to wait for anything to load ever again' },
  { id: 'td-35', category: 'tech-dystopia', volume: 2, optionA: 'Have a camera that records your whole life so you never forget anything', optionB: 'Have no camera at all and keep only the memories in your head' },
  { id: 'td-36', category: 'tech-dystopia', volume: 2, optionA: 'Have a robot that cooks perfect meals but picks what you eat', optionB: 'Cook your own meals and eat whatever you want' },
  { id: 'td-37', category: 'tech-dystopia', volume: 2, optionA: 'Have an app that tells you when anyone is lying', optionB: 'Have an app that tells you when anyone is sad' },
  { id: 'td-38', category: 'tech-dystopia', volume: 2, optionA: 'Live in a city with no cars, only flying buses', optionB: 'Live in a city with no buses, only tiny personal pods' },
  { id: 'td-39', category: 'tech-dystopia', volume: 2, optionA: 'Have a hologram of your favorite musician perform in your living room', optionB: 'Have a robot that can play any instrument teach you to play' },
  { id: 'td-40', category: 'tech-dystopia', volume: 2, optionA: 'Have a screen-free day every single week', optionB: 'Have unlimited screen time but only on Sundays' },

  // Kids categories (kf-*, under 13) and the teen category (tn-*): see constants/kidsQuestions.ts and teenQuestions.ts
  ...KIDS_QUESTIONS,
  ...TEEN_QUESTIONS,
];

export const QUESTIONS: Question[] = ALL_QUESTIONS.filter((q) => isCategoryAvailable(q.category));

// ---------------------------------------------------------------------------
// Helper functions
// ---------------------------------------------------------------------------

export function getQuestionById(id: string): Question | undefined {
  return QUESTIONS.find((q) => q.id === id);
}

export function getCategoryById(id: CategoryId): CategoryDef | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

export function getCategoryQuestions(categoryId: CategoryId): Question[] {
  return QUESTIONS.filter((q) => q.category === categoryId);
}

// ---------------------------------------------------------------------------
// Access / gating helpers
//
// Every screen must decide "is this question playable?" the same way, so the
// rule lives here and nowhere else (issue #238, docs/specs/plan.md):
//   - every category (grown-up, kids and teen): the first FREE_QUESTION_COUNT (5)
//     questions are free; one purchase opens all the rest (D22, #255)
//   - owner access, premium_all and test unlocks open everything
// ---------------------------------------------------------------------------

export function getQuestionVolume(q: Question): number {
  return q.volume ?? 1;
}

/** Number of questions at the start of the category that are free to play. */
export function getFreeQuestionCount(category: CategoryDef): number {
  const questions = getCategoryQuestions(category.id);
  return Math.min(FREE_QUESTION_COUNT, questions.length);
}

/** Number of questions in the category that sit behind an unlock. */
export function getLockedQuestionCount(category: CategoryDef): number {
  return getCategoryQuestions(category.id).length - getFreeQuestionCount(category);
}

/** True when the category has anything to sell. */
export function hasPaidContent(category: CategoryDef): boolean {
  return getLockedQuestionCount(category) > 0;
}

/** Expansion-pack questions (volume >= 2) for a category. */
export function getExpansionQuestions(categoryId: CategoryId): Question[] {
  return getCategoryQuestions(categoryId).filter((q) => getQuestionVolume(q) >= 2);
}

/** One paid slice of a category: positions are 1-based, inclusive. */
export interface Tranche {
  k: number;
  first: number;
  last: number;
}

/**
 * Tranches for a category per Tim's rule (2026-12-03, #238):
 *   positions 1-5 free / 6-20 tranche 1 / 21-end tranche 2 (when the category has >20 questions).
 * Delegates to lib/tranche-rule.ts so iOS and web share one rule.
 */
export function getTranches(category: CategoryDef): Tranche[] {
  return computeTranches(getCategoryQuestions(category.id).length).map(({ k, first, last }) => ({ k, first, last }));
}

/**
 * What a player may open: `true` = everything (owner access, premium_all, a test
 * unlock), `false` = only the free questions, or the set of owned tranche numbers.
 */
export type Access = boolean | ReadonlySet<number>;

/**
 * Whether the question at `questionIndex` (0-based position within the category's
 * ordered list) is locked. Access is decided per tranche from the set of owned
 * tranche numbers, never from a prefix or a count.
 */
export function isQuestionLocked(category: CategoryDef, questionIndex: number, access: Access): boolean {
  if (access === true) return false;
  if (questionIndex < getFreeQuestionCount(category)) return false;
  if (access === false) return true;
  const position = questionIndex + 1;
  const tranche = getTranches(category).find((t) => position >= t.first && position <= t.last);
  return !tranche || !access.has(tranche.k);
}

/** Questions the user can play right now, in category order. */
export function getAccessibleQuestions(category: CategoryDef, access: Access): Question[] {
  return getCategoryQuestions(category.id).filter((_, i) => !isQuestionLocked(category, i, access));
}

/**
 * The sell switch for kids and teen categories (F5b, #255). The 9 category products exist in App Store Connect and
 * RevenueCat, so a kids or teen paywall sells the $1.99 category product and the web free unlock opens them like
 * any other category. Set to false to stop selling them again ("MORE AVAILABLE SOON").
 */
export const SELLABLE_YOUNG_TRANCHES = true;

/**
 * Per-category allowlist of provisioned tranche-3 App Store products.
 * Add a category's id here only after its t3 product is submitted, approved,
 * and wired in RevenueCat. An empty set means no t3 product is sold today.
 * A global boolean would inadvertently enable every 55-question category at once
 * (e.g. giggle-factory), so this is intentionally per-category (issue #555).
 */
export const T3_SELLABLE_CATEGORIES: ReadonlySet<CategoryId> = new Set<CategoryId>([
  // 'wildest-dreams', // add when wyr_unlock_wildest_dreams_3 is approved in App Store Connect
]);

/** True when the given category's tranche-3 product is provisioned and sellable. */
export function isT3Sellable(categoryId: CategoryId): boolean {
  return T3_SELLABLE_CATEGORIES.has(categoryId);
}

/** True when the player can actually buy `category` today: grown-up categories always, kids and teen while SELLABLE_YOUNG_TRANCHES is on. */
export function isTrancheSellable(category: CategoryDef): boolean {
  return category.audience === 'adult' || SELLABLE_YOUNG_TRANCHES;
}

/**
 * True when `nextTranche` can be purchased today on this platform.
 * On native iOS, tranche-2 products don't exist in App Store Connect yet
 * (only k === 1 is listed). Pass isWeb=WEB_FREE_UI (not Platform.OS === 'web')
 * so the paywall, category and complete screens all agree on sellable —
 * a discrepancy between screens creates a silent dead-end loop.
 */
export function isNextTrancheBuyable(category: CategoryDef, nextTranche: Tranche, isWeb: boolean): boolean {
  if (!isTrancheSellable(category)) return false;
  if (nextTranche.k >= 3 && !isT3Sellable(category.id)) return false;
  return isWeb || nextTranche.k === 1;
}

/** The all-categories pack (`premium_all`) opens tranche 1 of every sellable category, so every category paywall may offer it (Tim, 2026-12-03, #238). */
export function offersAllCategoriesPack(category: CategoryDef): boolean {
  return isTrancheSellable(category);
}

/** The first paid tranche the player does not own yet, or undefined when nothing locked remains. */
export function getNextTranche(category: CategoryDef, access: Access): Tranche | undefined {
  if (access === true) return undefined;
  return getTranches(category).find((t) => access === false || !access.has(t.k));
}

/** True when `questionIndex` (0-based) is the first question of a paid tranche. */
export function isTrancheStart(category: CategoryDef, questionIndex: number): boolean {
  return getTranches(category).some((t) => t.first - 1 === questionIndex);
}

/**
 * How many questions from the start are open without a gap: the free set plus consecutive owned
 * tranches. This is what "completed" means on the complete screen. A tranche owned after a gap
 * (a refunded tranche 1 with tranche 2 kept) is not counted: those questions were not played.
 */
export function openPrefixCount(category: CategoryDef, access: Access): number {
  const n = getCategoryQuestions(category.id).length;
  let i = 0;
  while (i < n && !isQuestionLocked(category, i, access)) i++;
  return i;
}

/** True when the player owns at least one paid tranche (or everything). */
export function hasAnyTranche(access: Access): boolean {
  return access === true || (access instanceof Set && access.size > 0);
}

/**
 * True only for the exact last-open to first-locked step: the current question is open
 * and the next one starts a paid tranche. A share recipient on a locked question is not
 * "finishing" anything, so they go to the paywall instead of the complete screen.
 */
export function endsOpenSet(category: CategoryDef, currentIdx: number, access: Access): boolean {
  return (
    !isQuestionLocked(category, currentIdx, access) &&
    isQuestionLocked(category, currentIdx + 1, access) &&
    isTrancheStart(category, currentIdx + 1)
  );
}

/** Size of a tranche in questions. */
export function trancheSize(t: Tranche): number {
  return t.last - t.first + 1;
}

/** True while at least one question in the category is still locked for this player. */
export function hasLockedRemaining(category: CategoryDef, access: Access): boolean {
  return getNextTranche(category, access) !== undefined;
}

/**
 * How many questions each category publishes to search engines and in category JSON-LD.
 * Pinned per category id on purpose: it must not move when a category is retagged or the
 * free count changes (Tim, 2026-11-25: questions 6 to 20 of Moral Compass, Social Blunders,
 * Career Climber and Tech Dystopia stay public). Premium grown-up categories publish 3,
 * those four publish their 20 volume-1 questions, kids and teen publish 8. A category
 * not listed here falls back to its free count.
 */
export const PUBLIC_QUESTION_COUNTS: Readonly<Partial<Record<CategoryId, number>>> = {
  'high-life': 3,
  'midnight-secrets': 3,
  'time-traveler': 3,
  'deep-desires': 3,
  'wildest-dreams': 3,
  'moral-compass': 20,
  'social-blunders': 20,
  'career-climber': 20,
  'tech-dystopia': 20,
  'tiny-choices': 8,
  'make-believe': 8,
  'giggle-factory': 8,
  'road-trip-rally': 8,
  'dinner-table': 8,
  'heart-to-heart': 8,
  'future-me': 8,
  'real-talk': 8,
  'holiday-table': 8,
};

export function getPublicQuestionCount(category: CategoryDef): number {
  const n = getCategoryQuestions(category.id).length;
  return Math.min(PUBLIC_QUESTION_COUNTS[category.id] ?? getFreeQuestionCount(category), n);
}

export function isQuestionPublic(category: CategoryDef, questionIndex: number): boolean {
  return questionIndex < getPublicQuestionCount(category);
}

export function getPublicQuestions(category: CategoryDef): Question[] {
  return getCategoryQuestions(category.id).slice(0, getPublicQuestionCount(category));
}

/** @deprecated use isQuestionLocked — kept for callers on older branches. */
export function isPremiumGated(category: CategoryDef, questionIndex: number): boolean {
  return isQuestionLocked(category, questionIndex, false);
}
