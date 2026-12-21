import React, {useMemo} from "react";
import {visit} from "unist-util-visit";
import {toString} from "mdast-util-to-string";
import {markdownToAst} from "/imports/api/document";
import {HIDDEN_TAGS, Rezepte} from "/imports/api/models/rezept";
import {useFind} from "meteor/react-meteor-data";

// Ohne Gross-/Kleinschreibung: userAgentData sagt «macOS», navigator.platform «MacIntel».
const isApple = typeof navigator !== 'undefined'
  && /mac|iphone|ipad|ipod/i.test(
    (navigator as Navigator & {userAgentData?: {platform: string}}).userAgentData?.platform
    ?? navigator.platform);

interface TaglistProps {
  activeTags?: string[],
  onToggle: (tag: string, add: boolean) => void
}

// Die Beschreibungen stehen im Rezept «Tags», als Liste mit «tag: Beschreibung».
export function useTagInfo(): Record<string, string> {
  const markdown = useFind(() => Rezepte.find({slug: 'tags', active: true}))[0]?.markdown;

  return useMemo(() => {
    const tagInfo: Record<string, string> = {};
    if (markdown !== undefined) {
      visit(markdownToAst(markdown), 'listItem', node => {
        const [tag, ...description] = toString(node).split(':');
        tagInfo[tag.trim().toLowerCase()] = description.join(':').trim();
      });
    }
    return tagInfo;
  }, [markdown]);
}

export const Taglist = (props: TaglistProps) => {
  const tags = useFind(() => Rezepte.find({active: true}, {fields: {tagNames: 1}}))
    .flatMap(r => r.tagNames)
    .filter(tag => !HIDDEN_TAGS.includes(tag))
    .filter((tag, i, self) => i === self.indexOf(tag))
    .sort((a, b) => a.localeCompare(b));

  const tagInfo = useTagInfo();

  // Zur Auswahl hinzufügen statt ersetzen: Shift überall, dazu die übliche
  // Mehrfachauswahl-Taste der Plattform (⌘ auf Apple-Geräten, Ctrl sonst).
  // Ctrl-Klick ist auf dem Mac ein Rechtsklick, darum dort nicht Ctrl.
  function hasAddModifier(e: React.MouseEvent<HTMLAnchorElement>) {
    return e.shiftKey || (isApple ? e.metaKey : e.ctrlKey);
  }

  return <ul id="taglist" >
        {tags.map(tag => {
          const active = props.activeTags?.includes(tag) ? 'active' : undefined;
          return <li key={tag} className={active}>
            <a onClick={(e) => props.onToggle(tag, hasAddModifier(e))}
               className={active}
               title={tagInfo[tag]}
               style={{'--tag-color': tagColor(tag)} as React.CSSProperties}
            >{tag}</a>
          </li>
        })}
      </ul>
}

export function tagColor(tag: string) {
  return 'hsl(' + hash(tag) + ',30%,50%)';
}

function hash(str) {
  // From http://werxltd.com
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return hash;
}
