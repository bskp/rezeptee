import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {MemoryRouter} from "react-router-dom";
import {Meteor} from "meteor/meteor";
import {onPageLoad} from "meteor/server-render";
import {WebApp} from "meteor/webapp";
import {META_TAG, parse, Rezepte, RezeptStored, START_TAG} from "/imports/api/models/rezept";
import {renderMdast} from "/imports/api/render_mdast/render";
import {activeInSpace, spaceFromHostname} from "/imports/api/space";
import schema from "/imports/ui/recipe-schema";
import {FACTOR_PARAM_NAME, FactorContext, parseFactor} from "/imports/ui/Viewer";
import {SERVER_REZEPT_ID} from "/imports/ui/serverRendered";

// Rezepte und Startseiten kommen fertig gerendert beim Browser an. So sind sie
// auch ohne JavaScript lesbar. Alles Weitere (Suche, Mengen umrechnen,
// Bearbeiten) übernimmt die App, sobald sie geladen ist.

// Diese Seiten gibt es nur in der App, siehe die Routen in App.tsx.
const APP_ONLY = /^\/(create|changes|[^/]+\/(edit|history))\/?$/;

// Die leere Hülle, mit der die App das Rezept selber lädt.
const EMPTY_PAGE = {title: 'Rezept.ee', html: ''};

type RenderedPage = {
  title: string,
  html: string,
  rezept?: RezeptStored,
  statusCode?: number
};

// Gleich aufgebaut wie in ContentWrapper, samt leerer Seitenleiste: So
// verschiebt sich nichts, wenn die App übernimmt.
const Page = ({children}: {children: React.ReactNode}) =>
  <div className="contentwrapper">
    <section id="content" style={{transform: 'translateX(0)'}}>
      <div className="page">{children}</div>
    </section>
    <aside id="sidebar"/>
    <div id="mode_flip"/>
  </div>;

const RezeptList = ({rezepte}: {rezepte: Pick<RezeptStored, '_id' | 'slug' | 'name'>[]}) =>
  <noscript>
    <h2>Alle Rezepte</h2>
    <ul>
      {rezepte.map(({_id, slug, name}) => <li key={_id}><a href={'/' + slug}>{name}</a></li>)}
    </ul>
    <p>Suchen, umrechnen und bearbeiten geht nur mit JavaScript.</p>
  </noscript>;

const LinkToStart = () =>
  <noscript>
    <hr/>
    <p><a href="/">Alle Rezepte</a></p>
  </noscript>;

async function renderPage(path: string, space: string | null, factor: number): Promise<RenderedPage> {
  if (APP_ONLY.test(path)) {
    return {
      title: 'Rezept.ee',
      html: renderToStaticMarkup(
        <noscript><Page><p>Diese Seite braucht JavaScript.</p><p><a href="/">Alle Rezepte</a></p></Page></noscript>
      )
    };
  }

  const isStart = path === '/';
  const slug = path.match(/^\/([^/]+)\/?$/)?.[1];
  const selector = activeInSpace(space);

  const stored = isStart ? await Rezepte.findOneAsync({...selector, tagNames: START_TAG})
    : slug !== undefined ? await Rezepte.findOneAsync({...selector, slug})
      : undefined;

  if (stored === undefined && !isStart) {
    return {
      title: 'Rezept nicht gefunden',
      html: renderToStaticMarkup(<Page><h1>Rezept nicht gefunden.</h1><LinkToStart/></Page>),
      statusCode: 404
    };
  }

  const footer = isStart ?
    <RezeptList rezepte={await Rezepte.find(
      {...selector, tagNames: {$nin: [META_TAG, START_TAG]}},
      {fields: {name: 1, slug: 1}, sort: {name: 1}}
    ).fetchAsync()}/>
    :
    <LinkToStart/>;

  if (stored === undefined) {
    const title = space ? `${space}.rezept.ee` : 'rezept.ee';
    return {title, html: renderToStaticMarkup(<Page><h1>{title}</h1>{footer}</Page>)};
  }

  const {mdast, createdAt: _createdAt, ...rezept} = parse(stored);
  return {
    title: rezept.name,
    rezept,
    html: renderToStaticMarkup(
      <MemoryRouter initialEntries={[path]}>
        <FactorContext.Provider value={{factor, setFactor: () => {}}}>
          <Page>{renderMdast(mdast, schema)}{footer}</Page>
        </FactorContext.Provider>
      </MemoryRouter>
    )
  };
}

// «</script>» im Rezepttext darf das umgebende Element nicht schliessen.
const toScriptJson = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');

// Wer den Link hat, darf mitlesen, in Suchmaschinen gehört die Sammlung nicht.
// public/robots.txt hält anständige Crawler ganz fern. Der Header gilt für jene,
// die trotzdem kommen, und deckt auch die Bilder ab.
// @ts-ignore
WebApp.rawHandlers.use((_req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  next();
});

onPageLoad(async sink => {
  // Den Typen des Pakets fehlt «request».
  const {path, url, headers} = (sink as any).request;

  let page: RenderedPage;
  try {
    const hostname = new URL(`http://${headers.host}`).hostname;
    page = await renderPage(
      decodeURIComponent(path),
      spaceFromHostname(hostname),
      parseFactor(url.query[FACTOR_PARAM_NAME])
    );
  } catch (error) {
    console.error(`Server-Rendering von ${path} fehlgeschlagen`, error);
    page = EMPTY_PAGE;
  }

  // Zum Vergleichen: ?ssr=0 schaltet das Server-Rendering lokal ab.
  if (url.query.ssr === '0') {
    page = EMPTY_PAGE;
  }

  sink.appendToHead(renderToStaticMarkup(<title>{page.title}</title>));
  // Ohne JavaScript bliebe die Seitenleiste leer.
  sink.appendToHead('<noscript><style>#sidebar, #mode_flip { display: none !important; }</style></noscript>');
  sink.renderIntoElementById('react-target', page.html);
  if (page.rezept) {
    sink.appendToBody(`<script type="application/json" id="${SERVER_REZEPT_ID}">${toScriptJson(page.rezept)}</script>`);
  }
  if (page.statusCode) {
    sink.setStatusCode(page.statusCode);
  }
});
