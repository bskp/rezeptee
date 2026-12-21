import React, {Fragment, useContext, useEffect, useRef, useState} from "react";
import {NavLink, useNavigate} from "react-router-dom";
import {tagColor, Taglist, useTagInfo} from "/imports/ui/Taglist";
import {useMatomo} from "@datapunt/matomo-tracker-react";
import {RezeptContext} from "/imports/ui/RezeptContext";
import {useFind} from "meteor/react-meteor-data";
import {META_TAG, Rezepte, RezeptLoaded} from "/imports/api/models/rezept";
import {extractTags, searchRezepte} from "/imports/api/search";

interface SidebarProps {
  toggler: () => void,
}

export const Sidebar = (props: SidebarProps) => {
  // useFind wendet den Transform der Collection an, seine Typen kennen ihn nur nicht.
  const rezepte = useFind(() => Rezepte.find({active: true}, {sort: {name: 1}})) as RezeptLoaded[];

  const [filter, setFilter] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const tagInfo = useTagInfo();
  const {trackSiteSearch} = useMatomo();
  const rezeptContext = useContext(RezeptContext);
  const activeTags = rezeptContext?.tagNames ?? [];
  const currentSlug = rezeptContext?.slug;
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null)
  const sideBarToggle = () => props.toggler();

  const knownTags = new Set(rezepte.flatMap(rez => rez.tagNames));

  function toggleTag(tag: string, add: boolean = true) {
    if (add) {
      setTags(tags => tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags, tag]);
    } else {
      setTags(tags => tags.includes(tag) ? [] : [tag]);
    }
  }

  // Fertig getippte Tags wandern aus dem Suchfeld zu den gewählten.
  function applyInput(text: string) {
    const typed = extractTags(text, knownTags);
    setTags(tags => [...new Set([...tags, ...typed.tags])]);
    setFilter(typed.text);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key == 'Escape') {
      setFilter("");
      event.currentTarget.blur();
      event.preventDefault();
    }
    if (event.key == 'Enter' && filter !== '') {
      applyInput(filter.trimEnd() + ' ');
    }
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    applyInput(event.currentTarget.value);
  }

  const terms = filter.toLowerCase().split(" ").filter(term => term !== '');

  // Meta-Seiten sind ausgeblendet — ausser man sucht ausdrücklich nach ihnen.
  const showMeta = tags.includes(META_TAG) || terms.includes('#' + META_TAG);
  const searchable = rezepte
    .filter(rez => showMeta || !rez.tagNames.includes(META_TAG))
    .filter(rez => tags.every(tag => rez.tagNames.includes(tag)));

  const sections = searchRezepte(searchable, terms);
  const filtered = sections.flatMap(section => section.rezepte);

  // Pfeil hoch/runter blättert durch die aktuell gefilterte Liste. Der Listener
  // wird nur einmal registriert; den jeweils aktuellen Stand liest er aus einem
  // Ref, damit er nicht bei jedem Tastendruck neu aufgehängt werden muss.
  const navState = useRef({slugs: [] as string[], currentSlug, navigate, sideBarToggle});
  useEffect(() => {
    navState.current = {slugs: filtered.map(rez => rez.slug), currentSlug, navigate, sideBarToggle};
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;

      // In Textfeldern (Editor, andere Inputs) haben die Pfeiltasten Vorrang —
      // ausser im Suchfeld der Sidebar, von wo aus das Blättern praktisch ist.
      const target = event.target as HTMLElement | null;
      if (target && target !== input.current &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' || target.isContentEditable)) return;

      const {slugs, currentSlug} = navState.current;
      if (slugs.length === 0) return;

      const currentIndex = currentSlug ? slugs.indexOf(currentSlug) : -1;
      let nextIndex: number;
      if (currentIndex === -1) {
        nextIndex = event.key === 'ArrowDown' ? 0 : slugs.length - 1;
      } else {
        nextIndex = currentIndex + (event.key === 'ArrowDown' ? 1 : -1);
        if (nextIndex < 0 || nextIndex >= slugs.length) return;
      }

      event.preventDefault();
      navState.current.navigate('/' + slugs[nextIndex]);
      navState.current.sideBarToggle();
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleBlur = () => {
    if (!filter && tags.length === 0) {
      return;
    }
    trackSiteSearch({
      keyword: [...tags.map(tag => '#' + tag), filter].join(' ').trim(),
      category: '',
      count: filtered.length
    })
  };

  const introCreateNew = <>
    <li key="intro"><NavLink to="/" onClick={sideBarToggle}>Einführung</NavLink></li>
    <li key="changes"><NavLink to="/changes" onClick={sideBarToggle}>Übersicht</NavLink></li>
    <li key="create"><NavLink to="/create" onClick={sideBarToggle}>Neues Rezept…</NavLink></li>
  </>

  return <aside id="sidebar">
    <div id="filter">
      <input type="text"
             id="suchtext"
             ref={input}
             autoComplete="off"
             placeholder="Etwas kochen mit…"
             onKeyDown={handleKeyDown}
             onChange={handleChange}
             onBlur={handleBlur}
             value={filter}/>

      <span onClick={() => {
        setFilter('')
        input.current?.focus()
      }} id="clear_filter">×</span>

      {tags.length > 0 && <ul id="tagfilter">
        {tags.map(tag =>
          <Fragment key={tag}>
            <li style={{backgroundColor: tagColor(tag)}} onClick={() => toggleTag(tag)}>
              {tag}
            </li>
            {tagInfo[tag] && <p>{tagInfo[tag]}</p>}
          </Fragment>
        )}
      </ul>}
    </div>
    <Taglist activeTags={activeTags} onToggle={toggleTag}/>
    <ul id="rezepte">
      {filter == '' && tags.length === 0 ? introCreateNew : undefined}
      <hr/>
      {sections.map(({fundort, rezepte}) => <Fragment key={fundort ?? 'alle'}>
        {fundort && <li className="fundort">{fundort}</li>}
        {rezepte.map(rezept => {
            return <li key={rezept._id}>
              <NavLink to={'/' + rezept.slug} onClick={sideBarToggle}>{rezept.name}</NavLink>
            </li>;
          }
        )}
      </Fragment>)}
      {filtered.length === 0 && (terms.length > 0 || tags.length > 0) &&
          <li className="leer">
              Dazu gibt's noch kein Rezept.
            {tags.length > 0 &&
                <p>Entferne Schlagwort-Filter, indem du darauf klickst.</p>}
            {terms.length > 0 &&
                <p>Die Suche schnell löschen: Escape!</p>}
          </li>}
    </ul>
  </aside>
}

