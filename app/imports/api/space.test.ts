import {activeInSpace, spaceFromHostname} from "./space";
import assert from "assert";

describe('Sammlungen', () => {
  it('stecken in der Subdomain', () => {
    assert.equal(spaceFromHostname('anja.rezept.ee'), 'anja');
    assert.equal(spaceFromHostname('anja.localhost'), 'anja');
  });

  it('fehlen auf der Hauptseite und anderen Hosts', () => {
    for (const hostname of ['rezept.ee', 'localhost', '127.0.0.1', 'anja.example.com']) {
      assert.equal(spaceFromHostname(hostname), null);
    }
  });

  it('grenzen die Rezepte ein', () => {
    assert.deepEqual(activeInSpace('anja'), {active: true, collections: 'anja'});
    assert.ok('$or' in activeInSpace(null));
  });
});
