import {parse, RezeptParsed, RezeptStored, START_TAG} from "/imports/api/models/rezept";

// Der Server liefert die Seite fertig gerendert aus (server/render.tsx). React
// ersetzt dieses HTML beim Start. Damit dabei nichts flackert, zeigt die App
// dasselbe Rezept, bis die Subscription geladen ist, und übernimmt die
// Scrollposition.
export const SERVER_REZEPT_ID = 'server-rezept';

let rezept: RezeptParsed | null | undefined;

// Ohne Slug ist die Startseite gemeint.
export function getServerRezept(slug: string | undefined): RezeptParsed | undefined {
  if (rezept === undefined) {
    const json = document.getElementById(SERVER_REZEPT_ID)?.textContent;
    rezept = json ? parse(JSON.parse(json) as RezeptStored) : null;
  }
  if (rezept === null) return undefined;

  const matches = slug === undefined ? rezept.tagNames.includes(START_TAG) : rezept.slug === slug;
  return matches ? rezept : undefined;
}

// Sobald die Subscription einmal geladen war, gilt nur noch die Collection:
// Sonst tauchte nach dem Bearbeiten kurz wieder der alte Stand auf.
export function discardServerRezept() {
  rezept = null;
}

let scrollTaken = false;

// Gilt während des ersten Renderns: Solange steht das Server-HTML noch. React
// darf diesen Render wiederholen, darum hakt erst der Effekt die Position ab.
export function getServerScrollTop(): number {
  return scrollTaken ? 0 : document.getElementById('content')?.scrollTop ?? 0;
}

export function discardServerScrollTop() {
  scrollTaken = true;
}
