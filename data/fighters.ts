// ─────────────────────────────────────────────────────────────────────────────
// The complete ASBR roster — 60 fighters, Baoh included.
//
// Provenance:
//  • Names, Parts and portrait references come from the group's previous
//    tracker (which held 59 JoJo fighters and was missing Baoh — corrected here).
//  • `tierValue` is the friend group's OWN power rating, restored exactly from
//    the old sheet. It is not a competitive tier list.
//  • `ownershipGroup` follows the game's real release split so anyone who
//    doesn't own the season passes can switch those fighters off.
//  • `alignment` seeds Hero vs Villain with sensible defaults. Every one of them
//    is editable in-app, because JoJo allegiances are genuinely arguable.
//  • `assistMetadata` is deliberately absent everywhere: per-fighter Assault /
//    Reversal use counts could not be verified from an authoritative source, and
//    inventing them would be worse than omitting them. The UI degrades cleanly.
// ─────────────────────────────────────────────────────────────────────────────

import type { Fighter, FighterSource } from '@/domain/types';

export const SOURCE_TITLES: Record<FighterSource, string> = {
  1: 'Phantom Blood',
  2: 'Battle Tendency',
  3: 'Stardust Crusaders',
  4: 'Diamond is Unbreakable',
  5: 'Golden Wind',
  6: 'Stone Ocean',
  7: 'Steel Ball Run',
  8: 'JoJolion',
  baoh: 'Baoh the Visitor',
};

export const SOURCE_ORDER: FighterSource[] = [1, 2, 3, 4, 5, 6, 7, 8, 'baoh'];

/** Part identity colours — drive Part War banners and fighter card theming. */
export const SOURCE_THEME: Record<
  FighterSource,
  { primary: string; secondary: string; label: string; numeral: string }
> = {
  1: { primary: '#C2412D', secondary: '#F0D9A8', label: 'PART 1', numeral: 'I' },
  2: { primary: '#D98A1F', secondary: '#2F1B08', label: 'PART 2', numeral: 'II' },
  3: { primary: '#2F6FB5', secondary: '#EAF1FA', label: 'PART 3', numeral: 'III' },
  4: { primary: '#5FA85C', secondary: '#F3F7E9', label: 'PART 4', numeral: 'IV' },
  5: { primary: '#B0489B', secondary: '#FCE8F6', label: 'PART 5', numeral: 'V' },
  6: { primary: '#1FA091', secondary: '#E6FAF6', label: 'PART 6', numeral: 'VI' },
  7: { primary: '#8A6A3A', secondary: '#F6EEDD', label: 'PART 7', numeral: 'VII' },
  8: { primary: '#6C63C4', secondary: '#ECEAFB', label: 'PART 8', numeral: 'VIII' },
  baoh: { primary: '#9E2B2B', secondary: '#F7E2D2', label: 'GUEST', numeral: 'B' },
};

const IMG = 'https://static.jojowiki.com/images';

type Row = Omit<Fighter, 'sourceTitle' | 'aliases' | 'enabled'> & {
  aliases?: string[];
};

const ROWS: Row[] = [
  // ── Part 1 · Phantom Blood ────────────────────────────────────────────────
  {
    id: 'jonathan-joestar',
    name: 'Jonathan Joestar',
    aliases: ['JoJo', 'Jonathan'],
    source: 1,
    tierValue: 7,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/f/ff/latest/20220310011837/Jonathan_ASB_R.png`,
  },
  {
    id: 'dio-brando',
    name: 'Dio Brando',
    aliases: ['Dio'],
    source: 1,
    tierValue: 5,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/d/de/latest/20220310012037/Dio_Brando_ASB_R.png`,
  },
  {
    id: 'will-a-zeppeli',
    name: 'Will A. Zeppeli',
    aliases: ['Baron Zeppeli', 'Zeppeli'],
    source: 1,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/b/b6/latest/20220310011921/Zeppeli_ASB_R.png`,
  },
  {
    id: 'speedwagon',
    name: 'Robert E. O. Speedwagon',
    aliases: ['Speedwagon'],
    source: 1,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/5/5f/latest/20220526174703/Speedwagon_ASB_R.png`,
  },

  // ── Part 2 · Battle Tendency ──────────────────────────────────────────────
  {
    id: 'joseph-joestar',
    name: 'Joseph Joestar',
    aliases: ['JoJo', 'Young Joseph'],
    source: 2,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/1/1c/latest/20220310012451/Joseph_ASB_R.png`,
  },
  {
    id: 'caesar-zeppeli',
    name: 'Caesar Anthonio Zeppeli',
    aliases: ['Caesar'],
    source: 2,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/b/b7/latest/20220309233353/Caesar_ASB_R.png`,
  },
  {
    id: 'lisa-lisa',
    name: 'Lisa Lisa',
    aliases: ['Elizabeth Joestar'],
    source: 2,
    tierValue: 10,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/6/63/latest/20220310012554/LisaLisa_ASB_R.png`,
  },
  {
    id: 'wamuu',
    name: 'Wamuu',
    aliases: ['Wham'],
    source: 2,
    tierValue: 3,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/8/8e/latest/20220310012810/Wamuu_ASB_R.png`,
  },
  {
    id: 'esidisi',
    name: 'Esidisi',
    aliases: ['ACDC'],
    source: 2,
    tierValue: 3,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/4/4f/latest/20220310012905/Esidisi_ASB_R.png`,
  },
  {
    id: 'kars',
    name: 'Kars',
    aliases: ['Ultimate Life Form'],
    source: 2,
    tierValue: 3,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/9/93/latest/20220310012649/Kars_ASB_R.png`,
  },
  {
    id: 'stroheim',
    name: 'Rudol von Stroheim',
    aliases: ['Stroheim'],
    source: 2,
    tierValue: 1,
    alignment: 'neutral',
    ownershipGroup: 'dlc',
    imageUrl: `${IMG}/2/22/latest/20230203160120/Stroheim_ASB_R.png`,
  },

  // ── Part 3 · Stardust Crusaders ───────────────────────────────────────────
  {
    id: 'jotaro-kujo',
    name: 'Jotaro Kujo',
    aliases: ['JoJo', 'Star Platinum'],
    source: 3,
    tierValue: 5,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/5/58/latest/20220310013401/Jotaro_ASB_R.png`,
  },
  {
    id: 'dio',
    name: 'DIO',
    aliases: ['The World'],
    source: 3,
    tierValue: 5,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/1/15/latest/20220310014807/DIO_ASB_R.png`,
  },
  {
    id: 'kakyoin',
    name: 'Noriaki Kakyoin',
    aliases: ['Kakyoin', 'Hierophant Green'],
    source: 3,
    tierValue: 5,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/5/51/latest/20220310013835/Kakyoin_ASB_R.png`,
  },
  {
    id: 'polnareff',
    name: 'Jean Pierre Polnareff',
    aliases: ['Polnareff', 'Silver Chariot'],
    source: 3,
    tierValue: 5,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/e/e3/latest/20220310014248/Polnareff_ASB_R.png`,
  },
  {
    id: 'avdol',
    name: 'Muhammad Avdol',
    aliases: ['Avdol', 'Magicians Red'],
    source: 3,
    tierValue: 5,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/f/fd/latest/20220310013919/Avdol_ASB_R.png`,
  },
  {
    id: 'joseph-p3',
    name: 'Joseph Joestar, Part 3',
    aliases: ['Old Joseph', 'Hermit Purple'],
    source: 3,
    tierValue: 5,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/f/f7/latest/20220310014107/Old_Joseph_ASB_R.png`,
  },
  {
    id: 'iggy',
    name: 'Iggy',
    aliases: ['The Fool'],
    source: 3,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/0/09/latest/20220310014541/Iggy_ASB_R.png`,
    focal: { x: 50, y: 34 },
  },
  {
    id: 'hol-horse',
    name: 'Hol Horse',
    aliases: ['Emperor'],
    source: 3,
    tierValue: 7,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/3/3b/latest/20220310014416/HolHorse_ASB_R.png`,
  },
  {
    id: 'vanilla-ice',
    name: 'Vanilla Ice',
    aliases: ['Cream'],
    source: 3,
    tierValue: 1,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/0/0f/latest/20220310014645/Vanilla_Ice_ASB_R.png`,
  },
  {
    id: 'pet-shop',
    name: 'Pet Shop',
    aliases: ['Horus'],
    source: 3,
    tierValue: 3,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/4/42/latest/20220526180054/PetShop_ASB_R.png`,
    focal: { x: 50, y: 32 },
  },
  {
    id: 'mariah',
    name: 'Mariah',
    aliases: ['Bastet'],
    source: 3,
    tierValue: 7,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/a/af/latest/20220526174702/Mariah_ASB_R.png`,
  },

  // ── Part 4 · Diamond is Unbreakable ───────────────────────────────────────
  {
    id: 'josuke-p4',
    name: 'Josuke Higashikata, Part 4',
    aliases: ['Josuke', 'Crazy Diamond'],
    source: 4,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/f/f4/latest/20220310010932/Josuke_ASB_R.png`,
  },
  {
    id: 'jotaro-p4',
    name: 'Jotaro Kujo, Part 4',
    aliases: ['Jotaro P4'],
    source: 4,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/0/06/latest/20220701144132/Part_IV_Jotaro_ASBR.png`,
  },
  {
    id: 'yoshikage-kira',
    name: 'Yoshikage Kira',
    aliases: ['Kira', 'Killer Queen'],
    source: 4,
    tierValue: 1,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/e/ee/latest/20220310005326/Yoshikage_Kira_ASB_R.png`,
  },
  {
    id: 'kosaku-kira',
    name: 'Kosaku Kawajiri',
    aliases: ['Kosaku Kira', 'Bites the Dust'],
    source: 4,
    tierValue: 3,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/0/00/latest/20220310022030/Kosaku_Kira_ASB_R.png`,
  },
  {
    id: 'okuyasu',
    name: 'Okuyasu Nijimura',
    aliases: ['Okuyasu', 'The Hand'],
    source: 4,
    tierValue: 5,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/1/11/latest/20220310010802/Okuyasu_ASB_R.png`,
  },
  {
    id: 'koichi',
    name: 'Koichi Hirose',
    aliases: ['Koichi', 'Echoes'],
    source: 4,
    tierValue: 7,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/6/63/latest/20220310010637/Koichi_ASB_R.png`,
  },
  {
    id: 'rohan',
    name: 'Rohan Kishibe',
    aliases: ['Rohan', "Heaven's Door"],
    source: 4,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/7/75/latest/20220310010016/Rohan_ASB_R.png`,
  },
  {
    id: 'keicho',
    name: 'Keicho Nijimura',
    aliases: ['Keicho', 'Bad Company'],
    source: 4,
    tierValue: 5,
    alignment: 'villain',
    ownershipGroup: 'dlc',
    imageUrl: `${IMG}/5/52/latest/20230303142250/Keicho_ASB_R.png`,
  },
  {
    id: 'akira-otoishi',
    name: 'Akira Otoishi',
    aliases: ['Akira', 'Red Hot Chili Pepper'],
    source: 4,
    tierValue: 5,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/6/66/latest/20220310005958/Akira_ASB_R.png`,
  },
  {
    id: 'shigechi',
    name: 'Shigekiyo Yangu',
    aliases: ['Shigechi', 'Harvest'],
    source: 4,
    tierValue: 10,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/a/a6/latest/20220310010345/Shigechi_ASB_R.png`,
  },
  {
    id: 'yukako',
    name: 'Yukako Yamagishi',
    aliases: ['Yukako', 'Love Deluxe'],
    source: 4,
    tierValue: 1,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/1/19/latest/20220701144338/Yukako_Yamagishi_ASBR.png`,
  },
  {
    id: 'yuya-fungami',
    name: 'Yuya Fungami',
    aliases: ['Yuya', 'Highway Star'],
    source: 4,
    tierValue: 5,
    alignment: 'hero',
    ownershipGroup: 'dlc',
    imageUrl: `${IMG}/c/c1/latest/20231010014709/Yuya_Fungami_ASB_R.png`,
  },

  // ── Part 5 · Golden Wind ──────────────────────────────────────────────────
  {
    id: 'giorno',
    name: 'Giorno Giovanna',
    aliases: ['Giorno', 'Gold Experience'],
    source: 5,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/5/5e/latest/20220310020749/Giorno_ASB_R.png`,
  },
  {
    id: 'bucciarati',
    name: 'Bruno Bucciarati',
    aliases: ['Bucciarati', 'Sticky Fingers'],
    source: 5,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/1/1c/latest/20220310020201/Bucciarati_ASB_R.png`,
  },
  {
    id: 'mista',
    name: 'Guido Mista',
    aliases: ['Mista', 'Sex Pistols'],
    source: 5,
    tierValue: 7,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/d/d1/latest/20220310021024/Mista_ASB_R.png`,
  },
  {
    id: 'narancia',
    name: 'Narancia Ghirga',
    aliases: ['Narancia', 'Aerosmith'],
    source: 5,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/5/51/latest/20220310020952/Narancia_ASB_R.png`,
  },
  {
    id: 'abbacchio',
    name: 'Leone Abbacchio',
    aliases: ['Abbacchio', 'Moody Blues'],
    source: 5,
    tierValue: 7,
    alignment: 'hero',
    ownershipGroup: 'dlc',
    imageUrl: `${IMG}/0/06/latest/20230821015146/Abbacchio_ASB_R.png`,
  },
  {
    id: 'fugo',
    name: 'Pannacotta Fugo',
    aliases: ['Fugo', 'Purple Haze'],
    source: 5,
    tierValue: 5,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/2/21/latest/20220310020518/Fugo_ASB_R.png`,
  },
  {
    id: 'trish',
    name: 'Trish Una',
    aliases: ['Trish', 'Spice Girl'],
    source: 5,
    tierValue: 7,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/e/e0/latest/20220826023631/Trish_ASBR.png`,
  },
  {
    id: 'diavolo',
    name: 'Diavolo',
    aliases: ['King Crimson'],
    source: 5,
    tierValue: 3,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/8/8c/latest/20220310020355/Diavolo_ASB_R.png`,
  },
  {
    id: 'risotto',
    name: 'Risotto Nero',
    aliases: ['Risotto', 'Metallica'],
    source: 5,
    tierValue: 3,
    alignment: 'villain',
    ownershipGroup: 'dlc',
    imageUrl: `${IMG}/e/e3/latest/20221007131526/Risotto_Nero_ASB_R.png`,
  },
  {
    id: 'prosciutto-pesci',
    name: 'Prosciutto & Pesci',
    aliases: ['Prosciutto', 'Pesci', 'The Grateful Dead'],
    source: 5,
    tierValue: 3,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/f/fd/latest/20220826023632/Prosciutto_Pesci_ASBR.png`,
    focal: { x: 50, y: 26 },
  },
  {
    id: 'ghiaccio',
    name: 'Ghiaccio',
    aliases: ['White Album'],
    source: 5,
    tierValue: 9,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/c/cd/latest/20220826023633/Ghiaccio_ASBR.png`,
  },

  // ── Part 6 · Stone Ocean ──────────────────────────────────────────────────
  {
    id: 'jolyne',
    name: 'Jolyne Cujoh',
    aliases: ['Jolyne', 'Stone Free'],
    source: 6,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/d/df/latest/20220310021705/Jolyne_ASB_R.png`,
  },
  {
    id: 'ermes',
    name: 'Ermes Costello',
    aliases: ['Ermes', 'Kiss'],
    source: 6,
    tierValue: 5,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/a/a9/latest/20220310021856/Ermes_ASB_R.png`,
  },
  {
    id: 'weather-report',
    name: 'Weather Report',
    aliases: ['Weather', 'Wes Bluemarine'],
    source: 6,
    tierValue: 1,
    alignment: 'hero',
    ownershipGroup: 'free-update',
    imageUrl: `${IMG}/f/f1/latest/20221125153813/Weather_Report_ASBR.png`,
  },
  {
    id: 'anasui',
    name: 'Narciso Anasui',
    aliases: ['Anasui', 'Diver Down'],
    source: 6,
    tierValue: 5,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/c/cb/latest/20220310021951/Anasui_ASB_R.png`,
  },
  {
    id: 'pucci',
    name: 'Enrico Pucci',
    aliases: ['Pucci', 'Whitesnake'],
    source: 6,
    tierValue: 5,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/3/39/latest/20220310021542/Pucci_ASB_R.png`,
  },
  {
    id: 'pucci-final',
    name: 'Father Pucci, Final',
    aliases: ['Pucci Final', 'Made in Heaven'],
    source: 6,
    tierValue: 5,
    alignment: 'villain',
    ownershipGroup: 'free-update',
    imageUrl: `${IMG}/b/b8/latest/20221125153812/Enrico_Pucci_%28Final%29_ASBR.png`,
  },
  {
    id: 'foo-fighters',
    name: 'Foo Fighters',
    aliases: ['F.F.'],
    source: 6,
    tierValue: 7,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/c/cc/latest/20220701142851/Foo_Fighters_ASBR_Render.png`,
  },

  // ── Part 7 · Steel Ball Run ───────────────────────────────────────────────
  {
    id: 'gyro',
    name: 'Gyro Zeppeli',
    aliases: ['Gyro', 'Ball Breaker'],
    source: 7,
    tierValue: 5,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/a/a1/latest/20220310015657/Gyro_ASB_R.png`,
  },
  {
    id: 'johnny',
    name: 'Johnny Joestar',
    aliases: ['Johnny', 'Tusk'],
    source: 7,
    tierValue: 9,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/e/eb/latest/20220310015319/Johnny_ASB_R.png`,
  },
  {
    id: 'valentine',
    name: 'Funny Valentine',
    aliases: ['Valentine', 'Dirty Deeds Done Dirt Cheap'],
    source: 7,
    tierValue: 3,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/c/c3/latest/20220310015804/Funny_Valentine_ASB_R.png`,
  },
  {
    id: 'diego',
    name: 'Diego Brando',
    aliases: ['Dio', 'Scary Monsters'],
    source: 7,
    tierValue: 3,
    alignment: 'villain',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/d/db/latest/20220526174701/Diego_ASB_R.png`,
  },
  {
    id: 'diego-the-world',
    name: 'Diego Brando, THE WORLD',
    aliases: ['Alternate World Diego', 'Diego THE WORLD'],
    source: 7,
    tierValue: 7,
    alignment: 'villain',
    ownershipGroup: 'dlc',
    imageUrl: `${IMG}/e/e9/latest/20230601020731/Alternate_World_Diego_ASBR.png`,
  },

  // ── Part 8 · JoJolion ─────────────────────────────────────────────────────
  {
    id: 'josuke-p8',
    name: 'Josuke Higashikata, Part 8',
    aliases: ['Gappy', 'Soft & Wet'],
    source: 8,
    tierValue: 3,
    alignment: 'hero',
    ownershipGroup: 'base',
    imageUrl: `${IMG}/5/55/latest/20220310011554/Josuke_JJL_ASB_R.png`,
  },
  {
    id: 'wonder-of-u',
    name: 'Wonder of U',
    aliases: ['Toru'],
    source: 8,
    tierValue: 1,
    alignment: 'villain',
    ownershipGroup: 'dlc',
    imageUrl: `${IMG}/9/96/latest/20231122023751/Wonder_of_U_ASB_R.png`,
  },

  // ── Guest ─────────────────────────────────────────────────────────────────
  {
    // The fighter the old tracker was missing entirely. He belongs to no JoJo
    // Part, so Part War never sees him.
    //
    // No portrait URL could be verified on the CDN the rest of the roster uses,
    // and pointing at a guessed path would just cost a 404 and a flash of empty
    // frame. Leaving both image fields unset makes <FighterPortrait/> render the
    // deliberate inked silhouette immediately, with no wasted request. Setting
    // either field later is all that's needed to give him artwork.
    id: 'baoh',
    name: 'Baoh',
    aliases: ['Ikuro Hashizawa', 'Baoh the Visitor'],
    source: 'baoh',
    tierValue: 7,
    alignment: 'hero',
    ownershipGroup: 'base',
  },
];

export const FIGHTERS: Fighter[] = ROWS.map((row) => ({
  ...row,
  aliases: row.aliases ?? [],
  sourceTitle: SOURCE_TITLES[row.source],
  enabled: true,
}));

export const FIGHTERS_BY_ID: Record<string, Fighter> = Object.fromEntries(
  FIGHTERS.map((f) => [f.id, f]),
);

export const FIGHTER_IDS: string[] = FIGHTERS.map((f) => f.id);

/** The tier map the group started from — the target of "Restore Previous Defaults". */
export const DEFAULT_TIERS: Record<string, Fighter['tierValue']> =
  Object.fromEntries(FIGHTERS.map((f) => [f.id, f.tierValue]));

export const DEFAULT_ALIGNMENTS: Record<string, Fighter['alignment']> =
  Object.fromEntries(FIGHTERS.map((f) => [f.id, f.alignment]));

export function fighterById(id: string): Fighter | undefined {
  return FIGHTERS_BY_ID[id];
}
