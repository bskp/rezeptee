import {markdownToAst} from "./document";
import assert from "assert";
import React from "react";
import {removePosition} from "unist-util-remove-position";
import {renderMdast} from "./render_mdast/render.jsx";
import {matchHeading, matchParagraph, matchType} from "./render_mdast/utils";

const mdast = {
  'type': 'root',
  'children': [
    {
      'type': 'heading',
      'depth': 1,
      'children': [{
        'type': 'text',
        'value': 'The Titel'
      }]
    },
    {
      'type': 'paragraph',
      'children': [{
        'type': 'text',
        'value': '«A good lead.»'
      }]
    }
  ]
}

const schema = {
  rules: [
    {
      matchMdast: matchType('root'),
      component: ({ children }) => React.createElement('div', null, children),
      rules: [
        {
          matchMdast: matchHeading(1),
          component: ({ children }) => React.createElement('h1', null, children),
        },
        {
          matchMdast: matchParagraph,
          component: ({ children }) => React.createElement('p', null, children),
        }
      ]
    }
  ]
}

const mdast_result = {
  "children": [
  {
    "children": [
      {
        "type": "text",
        "value": "A h1 title"
      }
    ],
    "depth": 1,
    "type": "heading"
  }
],
"type": "root"
}

describe('Markdown to react parsing', () => {
  it('Markdown to mdast', () => {

    const md = "A h1 title\n=======\n";

    let actual = markdownToAst(md);
    actual = removePosition(actual, true);
    assert.deepEqual(actual, mdast_result);
  });

  it('mdast to react', () => {
    assert.doesNotThrow(() => {
        console.log(renderMdast(mdast, schema));
      }
    )
  });

  it('Test ingredientProcessor', () => {
    assert.doesNotThrow( () => {
      const md = `
Testtitel
=========

    1 Zwiebel
    100g Teigis

`;
      const tree = markdownToAst(md);
      console.dir(tree);
    });
  });

  describe('Listen nach Zutaten', () => {
    const types = (md: string) => (markdownToAst(md) as any).children.map(node => node.type);

    it('dürfen weiterzählen', () => {
      const mdast = markdownToAst("    400g Mehl\n\n3. Kneten\n4. Backen") as any;
      assert.deepEqual(mdast.children.map(node => node.type), ['ingredientList', 'list']);
      assert.equal(mdast.children[1].start, 3);
      assert.equal(mdast.children[1].children.length, 2);
    });

    it('dürfen mehrstellig weiterzählen', () => {
      assert.deepEqual(types("    400g Mehl\n\n10. Kneten"), ['ingredientList', 'list']);
    });

    it('brauchen keine Leerzeile', () => {
      assert.deepEqual(types("    400g Mehl\n3. Kneten"), ['ingredientList', 'list']);
    });

    it('unterbrechen einen Absatz weiterhin nicht', () => {
      assert.deepEqual(types("Das Brot gibt es seit\n1984. Immer noch gut."), ['paragraph']);
      assert.deepEqual(types("    400g Mehl\n\nDas Brot gibt es seit\n3. Generation"), ['ingredientList', 'paragraph']);
    });

    it('lassen Zutaten mit Zahlen in Ruhe', () => {
      assert.deepEqual(types("    400g Mehl\n    3. Wahl Eier"), ['ingredientList']);
    });
  });
});
