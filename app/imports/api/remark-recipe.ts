import {map} from "unist-util-map";
import {is} from "unist-util-is";
import {collectionNode, ingredientListNode, quantityNode, tagNode, textNode} from "./mdast-recipe-builders";
import {listItem} from "mdast-builder";
import {splitIngredients} from "./mdast-recipe";
import type {Plugin, Transformer} from 'unified'
import {Code, Paragraph, PhrasingContent, Text} from 'mdast'
import {expandTypographicalFractions} from "./quantityHelpers";


// Nach einem Zutatenblock darf eine Liste auch bei 3 weiterzählen. Micromark
// behandelt den Block wie einen laufenden Absatz, und einen solchen unterbricht
// nur eine Liste, die mit 1 beginnt: «3. Kneten» würde zu Fliesstext.
// Das Konstrukt erkennt selber nichts, es löst nur diese Sperre. Danach kommt
// das normale Listen-Konstrukt zum Zug.
const listAfterIngredients = {
  name: 'listAfterIngredients',
  tokenize(_effects, _ok, nok) {
    const flow = this.events.findLast(([, token]) => token.type === 'chunkFlow');
    if (flow?.[1]._tokenizer?.currentConstruct?.name === 'codeIndented') {
      this.interrupt = false;
    }
    return nok;
  }
}

const CHAR_CODES_0_TO_9 = Array.from({length: 10}, (_, digit) => 48 + digit);

const remarkRecipe: Plugin = function () {
  const data = this.data()

  // Disable ATX-Headers -- Hashes (#) are used for tags instead
  add('micromarkExtensions', {disable: {null: ['headingAtx']}})
  add('micromarkExtensions', {
    document: Object.fromEntries(CHAR_CODES_0_TO_9.map(code => [code, listAfterIngredients]))
  })

  const transformer: Transformer = (tree) => {
    return map(tree, (node) => {
      if (is(node, "code")) {
        // Ingredients
        const rows = (node as Code).value.split("\n");
        return ingredientListNode(
          rows.map(row => listItem(splitIngredients(row)))
        )
      } else if (is(node, "paragraph")) {
        const par = node as Paragraph
        const children = par.children.flatMap(child => {
          if (!is(child, 'text')) return child
          const text = child as Text

          if (text.value.startsWith('#')) {
            // Tag
            return [[...text.value.matchAll(/#(\S+)/g)].map(match => tagNode(match[1]) as PhrasingContent)]
          }
          if (text.value.startsWith('@')) {
            // Collection assignment
            return [[...text.value.matchAll(/@(\S+)/g)].map(match => collectionNode(match[1]) as PhrasingContent)]
          }
          const regex = /([^$]+)(?:(\${1,3})(\d+(?: \d)?(?:[/.,]\d+)?))?/g;
          return [...text.value.matchAll(regex)].map(([match, plaintext, dimension, number]) => {
            const contents = [textNode(plaintext) as PhrasingContent]
            if (number !== undefined) {
              contents.push(quantityNode(expandTypographicalFractions(number), dimension.length) as PhrasingContent);
            }
            return contents;
            }
          )
        });

        par.children = expandNestedArrays(children)
        return par
      }
      return node;
    });
  }
  return transformer

  function add(field, value) {
    const list = (
      data[field] ? data[field] : (data[field] = [])
    ) as unknown[]

    list.push(value)
  }
}

function expandNestedArrays<Type>(nested: (Type | Type[])[]): Type[] {
  let out: Type[] = []
  for (const slot of nested) {
    if (Array.isArray(slot)) {
      out = out.concat(slot)
    } else {
      out.push(slot)
    }
  }
  return out
}

export default remarkRecipe
