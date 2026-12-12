// Gross-/Kleinschreibung und Akzente spielen beim Suchen keine Rolle:
// «creme» findet «Crème», «strasse» findet «Straße». Umlaute sind dagegen eigene
// Buchstaben, sonst fände «Öl» auch «Kohl» und «Mus» auch «Gemüse».
export function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{ASCII}äöü]/gu, char => char.normalize('NFD').replace(/\p{Diacritic}/gu, ''))
    .replaceAll('ß', 'ss');
}

// Alle Felder sind mit normalizeForSearch aufbereitet.
type SearchFields = {
  searchName: string;
  searchIngredients: string;
  // Das ganze Markdown, samt Titel und Zutaten.
  searchText: string;
}

export type Searchable = SearchFields & { tagNames: string[] };

// Transform der Rezepte-Collection. Minimongo wendet eine Projektion vor dem
// Transform an: Bei find(…, {fields: {tagNames: 1}}) fehlen die übrigen Felder.
export function withSearchFields<T extends { name?: string, ingredientNames?: string[], markdown?: string }>(
  rezept: T
): T & SearchFields {
  return {
    ...rezept,
    searchName: normalizeForSearch(rezept.name ?? ''),
    searchIngredients: normalizeForSearch((rezept.ingredientNames ?? []).join('\n')),
    searchText: normalizeForSearch(rezept.markdown ?? ''),
  };
}

// Löst fertig getippte Tags aus dem Suchtext, also solche mit Leerschlag danach.
// Was kein bekannter Tag ist, bleibt stehen.
export function extractTags(text: string, knownTags: Set<string>): { tags: string[], text: string } {
  const tags: string[] = [];
  const rest = text.replace(/(?<!\S)#(\S+)\s+/g, (match, name: string) => {
    const tag = name.toLowerCase();
    if (!knownTags.has(tag)) return match;
    tags.push(tag);
    return '';
  });
  return {tags, text: rest};
}

// Tags stehen als «#tag» im Text, «#veg» findet darum schon beim Tippen
// «#vegetarisch».
function matchesTag(rezept: Searchable, term: string): boolean {
  return rezept.tagNames.includes(term.substring(1).toLowerCase()) ||
    rezept.searchText.includes(normalizeForSearch(term));
}

// Die Abstände sind so gross, dass auch viele Begriffe zusammen nicht in die
// nächste Sektion rutschen: «mehl butter zucker eier milch» bleibt bei den Zutaten.
const SCORE_NAME = 10_000;
const SCORE_INGREDIENT = 100;
const SCORE_TEXT = 1;

// Ganze Wörter zählen mehr als Wortteile, aber weniger als zwei Treffer im selben
// Feld: «rüebli ingwer» soll «Rüebli-Ingwer» vor «Rüebli» mit Ingwer zeigen.
const WHOLE_WORD_FACTOR = 1.5;

// Der Bindestrich gehört zum Wort: «Kichererbsen-Mehl» ist so wenig ein ganzes
// «Mehl» wie «Kichererbsenmehl».
function wholeWord(needle: string): RegExp {
  const escaped = needle.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}-])${escaped}(?![\\p{L}\\p{N}-])`, 'u');
}

// Wie oft ein Begriff in einem Feld vorkommt, spielt keine Rolle: Sonst käme ein
// Rezept, das im Text ständig «Mehl» erwähnt, auf gleich viele Punkte wie eines
// mit Mehl als Zutat.
export function searchScore(rezept: Searchable, term: string): number {
  const needle = normalizeForSearch(term);
  const word = wholeWord(needle);
  const matchFactor = (field: string) => !field.includes(needle) ? 0 : word.test(field) ? WHOLE_WORD_FACTOR : 1;

  return SCORE_NAME * matchFactor(rezept.searchName) +
    SCORE_INGREDIENT * matchFactor(rezept.searchIngredients) +
    SCORE_TEXT * matchFactor(rezept.searchText);
}

const SECTIONS = [
  {fundort: 'Im Titel', minScore: SCORE_NAME},
  {fundort: 'Als Zutat', minScore: SCORE_INGREDIENT},
  {fundort: 'Im Text', minScore: SCORE_TEXT},
];

export type SearchSection<T> = { fundort?: string, rezepte: T[] };

// Jeder Begriff muss irgendwo im Rezept vorkommen. Die Punkte aller Begriffe
// bestimmen Reihenfolge und Sektion, bei Gleichstand bleibt die Reihenfolge von
// «rezepte» erhalten. Tags filtern nur: Ohne weiteren Begriff gibt es darum
// eine einzige Sektion ohne Fundort.
export function searchRezepte<T extends Searchable>(rezepte: T[], terms: string[]): SearchSection<T>[] {
  const tags = terms.filter(term => term.startsWith('#'));
  const words = terms.filter(term => !term.startsWith('#'));

  const tagged = rezepte.filter(rezept => tags.every(tag => matchesTag(rezept, tag)));
  if (words.length === 0) return [{rezepte: tagged}];

  const hits = tagged
    .map(rezept => ({rezept, scores: words.map(word => searchScore(rezept, word))}))
    .filter(({scores}) => scores.every(score => score > 0))
    .map(({rezept, scores}) => ({rezept, score: scores.reduce((sum, score) => sum + score, 0)}))
    .sort((a, b) => b.score - a.score);

  return SECTIONS
    .map(({fundort, minScore}, i) => {
      const maxScore = SECTIONS[i - 1]?.minScore ?? Infinity;
      return {
        fundort,
        rezepte: hits.filter(({score}) => score >= minScore && score < maxScore).map(({rezept}) => rezept),
      };
    })
    .filter(section => section.rezepte.length > 0);
}
