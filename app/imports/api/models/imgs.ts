import {FilesCollection} from "meteor/ostrio:files";
import {Meteor} from "meteor/meteor";

// Local/dev: images are in a folder, Dockerized: on a volume
export const fsStorage = Meteor.isDevelopment ? `${process.env.PWD}/images` : '/images';

// Erhöhen, wenn sich an «full» etwas ändert: Der Server rechnet die
// bestehenden Bilder dann beim nächsten Start neu. Die Nummer steht auch in der
// Bildadresse, sonst zeigen Browser ein Jahr lang das alte Bild aus dem Cache.
export const FULL_RECIPE = 2;

export const Imgs = new FilesCollection({
  debug: false,
  storagePath: fsStorage,
  permissions: 0o774,
  parentDirPermissions: 0o774,
  collectionName: 'imgs',
  allowClientCode: true, // Allow remove files from Client
  onBeforeUpload: file => {
    if (file.size > 1024 * 1024 * 10) {
      return 'Bild muss kleiner als 10MB sein';
    }
    if (!(/png|jpg|jpeg|webp|avif|heic/i.test(file.extension))) {
      return 'Folgende Bildformate werden unterstützt: .png, .jpg, .webp, .avif, .heic';
    }
    return true;
  },
});
