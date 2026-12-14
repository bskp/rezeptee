import {FileObj} from "meteor/ostrio:files";
import {Meteor} from "meteor/meteor";
import fs from "fs";
import gm from "gm";
import {fsStorage, Imgs} from "/imports/api/models/imgs";

const im = gm.subClass({ imageMagick: true });

// Erhöhen, wenn sich an «full» etwas ändert: Der Server rechnet die
// bestehenden Bilder dann beim nächsten Start neu.
const FULL_RECIPE = 1;

// Auf der Seite ist ein Bild höchstens 26em breit, gut 620px. Doppelt so viel
// reicht auch für hochauflösende Bildschirme.
const toFull = (i: gm.State) => i.quality(50).resize(1280, undefined, '>');
const toThumbnail = (i: gm.State) => i.quality(90).resize(300, undefined, '>');

// Dreht das Bild richtig herum und entfernt die Metadaten, darunter den Ort der
// Aufnahme. Nur das Farbprofil bleibt.
const open = (path: string) => im(path).autoOrient().out('+profile', '!icc,*');

const createSizeVersion = async (
  img: FileObj<any>,
  versionLabel: string,
  transform: (i: gm.State) => gm.State,
  meta = {}
) => {
  const dir = `${fsStorage}/${versionLabel}`;
  const versionPath = `${dir}/${img._id}.avif`;
  const tmpPath = `${dir}/${img._id}.tmp.avif`;

  // Erst am Schluss umbenennen, sonst bekäme jemand ein halbes Bild zu sehen.
  await fs.promises.mkdir(dir, {recursive: true});
  await new Promise<void>((resolve, reject) =>
    transform(open(img.path)).write(tmpPath, error => error ? reject(error) : resolve())
  );
  await fs.promises.rename(tmpPath, versionPath);
  const {size} = await fs.promises.stat(versionPath);

  await Imgs.collection.updateAsync(img._id, {
    $set: {
      [`versions.${versionLabel}`]: {
        path: versionPath,
        size,
        type: 'image/avif',
        name: img.name,
        meta
      }
    }
  });
}

const createFull = (img: FileObj<any>) => createSizeVersion(img, 'full', toFull, {recipe: FULL_RECIPE});
const createThumbnail = (img: FileObj<any>) => createSizeVersion(img, 'thumbnail', toThumbnail);

const processUpload = async (img: FileObj<any>) => {
  const {width, height} = await new Promise<gm.Dimensions>((resolve, reject) =>
    im(img.path).size((error, size) => error ? reject(error) : resolve(size))
  );
  await Imgs.collection.updateAsync(img._id, {
    $set: {
      'meta.width': width,
      'meta.height': height,
      'versions.original.meta.width': width,
      'versions.original.meta.height': height
    }
  });
  await createThumbnail(img);
  await createFull(img);
}

// Imgs is available both on server and client, but we'll only ever need the
// resizing callback on server. By defining the callback here, we keep it out
// of the client bundle.
Imgs.onAfterUpload = file => {
  // Nicht abwarten, der Upload soll sofort fertig sein.
  processUpload(file).catch(error => console.error(`Bild ${file._id} nicht verkleinert`, error));
};

// Fehlt eine verkleinerte Version, liefert ostrio:files das Original aus, also
// mehrere MB. Darum holt der Server Fehlendes und Veraltetes nach: eines nach
// dem anderen und die neusten Bilder zuerst.
const processPending = async () => {
  const pending = (await Imgs.collection.find({
    $or: [
      {'versions.full.meta.recipe': {$ne: FULL_RECIPE}},
      {'versions.thumbnail': {$exists: false}}
    ]
  }).fetchAsync())
    // Von ein paar alten Einträgen fehlt die Datei.
    .filter(img => fs.existsSync(img.path))
    .reverse();
  if (pending.length === 0) return;

  console.log(`Verkleinere ${pending.length} Bilder…`);
  let failed = 0;
  for (const img of pending) {
    try {
      if (!img.versions.thumbnail) await createThumbnail(img);
      await createFull(img);
    } catch (error) {
      failed++;
      console.error(`Bild ${img._id} nicht verkleinert`, error);
    }
  }
  console.log(`${pending.length - failed} Bilder verkleinert, ${failed} fehlgeschlagen`);
}

Meteor.startup(() => {
  processPending().catch(error => console.error('Bilder nicht verkleinert', error));
});
