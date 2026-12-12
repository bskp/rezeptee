import {extractTags, normalizeForSearch, searchRezepte, searchScore, withSearchFields} from "./search";
import assert from "assert";

const rezept = (name: string, ingredientNames: string[] = [], text = '', tagNames: string[] = []) =>
  withSearchFields({
    name,
    ingredientNames,
    tagNames,
    markdown: [name, '======', ...tagNames.map(tag => '#' + tag), ...ingredientNames.map(i => '- ' + i), text].join('\n'),
  });

const zwiebelkuchen = rezept('Zwiebelkuchen', ['zwiebeln', 'crème fraîche'],
  'Im Backofen bei 200° backen.', ['vegetarisch', 'wähe']);

// Namen pro Sektion, wie sie in der Sidebar stehen.
const search = (rezepte: ReturnType<typeof rezept>[], query: string) =>
  searchRezepte(rezepte, query.split(' ').filter(term => term !== ''))
    .map(({fundort, rezepte}) => [fundort, rezepte.map(r => r.name)]);

const finds = (r: ReturnType<typeof rezept>, query: string) =>
  searchRezepte([r], query.split(' ')).some(section => section.rezepte.length > 0);

describe('Suche', () => {
  describe('Treffer', () => {
    it('findet Titel, Zutaten und Text', () => {
      assert.ok(finds(zwiebelkuchen, 'zwiebelkuchen'));
      assert.ok(finds(zwiebelkuchen, 'zwiebeln'));
      assert.ok(finds(zwiebelkuchen, 'backofen'));
      assert.ok(finds(zwiebelkuchen, 'Backofen'));
    });

    it('findet Wortteile', () => {
      assert.ok(finds(rezept('Scharfer Rüeblisalat'), 'salat'));
    });

    it('ignoriert Akzente', () => {
      assert.ok(finds(zwiebelkuchen, 'creme'));
      assert.ok(finds(zwiebelkuchen, 'fraîche'));
    });

    it('unterscheidet Umlaute', () => {
      assert.ok(finds(rezept('Salat', ['olivenöl']), 'Öl'));
      assert.ok(!finds(rezept('Kohl'), 'öl'));
      assert.ok(!finds(rezept('Gemüse'), 'mus'));
      assert.ok(finds(zwiebelkuchen, '#Wähe'));
      assert.ok(!finds(zwiebelkuchen, '#wahe'));
    });

    it('behandelt ß wie ss', () => {
      assert.ok(finds(rezept('Grüße aus der Küche'), 'grüsse'));
      assert.ok(finds(rezept('Strasse'), 'straße'));
    });

    it('findet Tags exakt und als Präfix', () => {
      assert.ok(finds(zwiebelkuchen, '#vegetarisch'));
      assert.ok(finds(zwiebelkuchen, '#veg'));
    });

    it('findet Tags auch ohne Treffer im Text', () => {
      assert.ok(finds({...rezept('Rösti'), tagNames: ['meta']}, '#meta'));
    });

    it('findet nichts, was nicht vorkommt', () => {
      assert.ok(!finds(zwiebelkuchen, 'zimt'));
      assert.ok(!finds(zwiebelkuchen, '#vegan'));
    });

    it('verlangt jeden Begriff', () => {
      assert.ok(finds(zwiebelkuchen, 'zwiebel backofen'));
      assert.ok(!finds(zwiebelkuchen, 'zwiebel zimt'));
    });
  });

  describe('Rangfolge', () => {
    const imText = rezept('Auflauf', ['kartoffeln'], 'Dazu passt Rüebli.');
    const inZutaten = rezept('Momos', ['rüebli']);
    const imTitel = rezept('Scharfer Rüeblisalat', ['rüebli'], 'Die Rüebli raffeln.');

    it('ordnet nach Titel, Zutaten, Text und zeigt jedes Rezept einmal', () => {
      assert.deepEqual(search([imText, inZutaten, imTitel], 'rüebli'), [
        ['Im Titel', ['Scharfer Rüeblisalat']],
        ['Als Zutat', ['Momos']],
        ['Im Text', ['Auflauf']],
      ]);
    });

    it('lässt leere Sektionen weg', () => {
      assert.deepEqual(search([imText, imTitel], 'rüebli').map(([fundort]) => fundort), ['Im Titel', 'Im Text']);
      assert.deepEqual(search([imText, imTitel], 'zimt'), []);
    });

    it('zählt einen Begriff pro Feld nur einmal', () => {
      const brot = rezept('Sauerteigbrot', [], 'Mehl '.repeat(150));
      assert.equal(searchScore(brot, 'mehl'), searchScore(rezept('Brot', [], 'Mehl'), 'mehl'));
      assert.deepEqual(search([brot], 'mehl'), [['Im Text', ['Sauerteigbrot']]]);
    });

    it('zählt die Punkte mehrerer Begriffe zusammen', () => {
      const rezepte = [
        rezept('A', [], 'ingwer rüebli'),
        rezept('B', ['ingwer'], 'rüebli'),
        rezept('C', ['ingwer', 'rüebli']),
        rezept('D Rüebli', [], 'ingwer'),
        rezept('E Rüebli', ['ingwer']),
        rezept('F Rüebli-Ingwer'),
      ];
      assert.deepEqual(search(rezepte, 'rüebli ingwer'), [
        ['Im Titel', ['F Rüebli-Ingwer', 'E Rüebli', 'D Rüebli']],
        ['Als Zutat', ['C', 'B']],
        ['Im Text', ['A']],
      ]);
    });

    it('ordnet ganze Wörter vor Wortteilen', () => {
      const rezepte = [
        rezept('Farinata', ['kichererbsenmehl']),
        rezept('Panisse', ['kichererbsen-mehl']),
        rezept('Zopf', ['mehl']),
        rezept('Mehlsuppe'),
        rezept('Suppe aus Mehl'),
      ];
      assert.deepEqual(search(rezepte, 'Mehl'), [
        ['Im Titel', ['Suppe aus Mehl', 'Mehlsuppe']],
        ['Als Zutat', ['Zopf', 'Farinata', 'Panisse']],
      ]);
    });

    it('lässt viele Zutaten nicht in den Titel rutschen', () => {
      const zutaten = ['mehl', 'butter', 'zucker', 'eier', 'milch', 'salz', 'hefe', 'rahm', 'zimt', 'vanille'];
      assert.deepEqual(search([rezept('Gebäck', zutaten)], zutaten.join(' ')), [['Als Zutat', ['Gebäck']]]);
    });

    it('verträgt Sonderzeichen', () => {
      assert.deepEqual(search([rezept('Dip', [], 'Salz (grob) c++')], '(grob) c++'), [['Im Text', ['Dip']]]);
      assert.deepEqual(search([rezept('Dip')], '[('), []);
    });

    it('behält bei Gleichstand die Reihenfolge', () => {
      const rezepte = ['Apfel', 'Birne', 'Zimt'].map(name => rezept(name, ['zucker']));
      assert.deepEqual(search(rezepte, 'zucker'), [['Als Zutat', ['Apfel', 'Birne', 'Zimt']]]);
    });

    it('gibt für Tags keine Punkte', () => {
      const rezepte = [
        rezept('Momos', ['rüebli'], '', ['vegetarisch']),
        rezept('Poulet-Rüebli'),
        rezept('Rüebli-Gulasch', [], '', ['vegetarisch']),
      ];
      assert.deepEqual(search(rezepte, '#vegetarisch rüebli'), [
        ['Im Titel', ['Rüebli-Gulasch']],
        ['Als Zutat', ['Momos']],
      ]);
      assert.deepEqual(search(rezepte, '#vegetarisch'), [[undefined, ['Momos', 'Rüebli-Gulasch']]]);
    });

    it('lässt ohne Begriff alles stehen', () => {
      assert.deepEqual(search([imText, inZutaten, imTitel], ''),
        [[undefined, ['Auflauf', 'Momos', 'Scharfer Rüeblisalat']]]);
    });
  });

  describe('Getippte Tags', () => {
    const known = new Set(['vegi', 'hauptgang', '24h+']);

    it('löst fertige Tags aus dem Text', () => {
      assert.deepEqual(extractTags('#vegi ', known), {tags: ['vegi'], text: ''});
      assert.deepEqual(extractTags('salz #24h+ ', known), {tags: ['24h+'], text: 'salz '});
      assert.deepEqual(extractTags('#Vegi ', known), {tags: ['vegi'], text: ''});
    });

    it('verträgt mehrere Tags auf einmal', () => {
      assert.deepEqual(extractTags('#hauptgang #vegi salz', known), {tags: ['hauptgang', 'vegi'], text: 'salz'});
      assert.deepEqual(extractTags('#vegi salz #hauptgang öl', known), {tags: ['vegi', 'hauptgang'], text: 'salz öl'});
    });

    it('lässt Angefangenes und Unbekanntes stehen', () => {
      for (const text of ['#veg', '#vegi', '#foo salz', 'vegi ', 'c#vegi ']) {
        assert.deepEqual(extractTags(text, known), {tags: [], text});
      }
    });
  });

  describe('Transform', () => {
    it('ergänzt die Suchfelder', () => {
      const r = withSearchFields({name: 'Crème Brûlée', ingredientNames: ['rahm', 'eier'], markdown: 'Süß'});
      assert.equal(r.searchName, normalizeForSearch('Crème Brûlée'));
      assert.equal(r.searchIngredients, 'rahm\neier');
      assert.equal(r.searchText, 'süss');
    });

    it('verträgt projizierte Dokumente', () => {
      // So kommt es bei Rezepte.find(…, {fields: {tagNames: 1}}) an.
      const projiziert = withSearchFields<{ _id: string, tagNames: string[], markdown?: string }>(
        {_id: 'x', tagNames: ['vegi']}
      );
      assert.equal(projiziert.searchName + projiziert.searchIngredients + projiziert.searchText, '');
      assert.deepEqual(projiziert.tagNames, ['vegi']);
    });
  });
});
