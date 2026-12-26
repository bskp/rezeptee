// Jede Sammlung hat ihre eigene Subdomain: «anja» für anja.rezept.ee (lokal
// anja.localhost), null für die Hauptsammlung.
export function spaceFromHostname(hostname: string): string | null {
  const chunks = hostname.split('.');
  if (chunks.length == 3 && chunks[1] == 'rezept' && chunks[2] == 'ee') return chunks[0];
  if (chunks.length == 2 && chunks[1] == 'localhost') return chunks[0];
  return null;
}

// Die aktiven Rezepte einer Sammlung.
export function activeInSpace(space: string | null) {
  return space !== null ?
    {active: true, collections: space}
    :
    {
      active: true,
      $or: [
        {collections: {$exists: false}},
        {collections: {$size: 0}},
        {collections: 'global'}
      ]
    };
}
