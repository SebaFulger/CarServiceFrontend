import { Injectable } from '@angular/core';
import { PlateReader, Readable, Reading } from '../core/device/plate-reader';
import { drawPhoto } from '../shared/attachments/photo';
import { toBase64 } from './base64';
import { front } from './front';
import { platesIn } from './plates';
import { TextReader } from './text-reader';
import { vinsIn } from './vins';

/** A photo arrives within moments of coming back from the camera. */
const ARRIVAL_MS = 3000;

/** Takes one photo with the camera of the phone, reads it there, and throws it away (ADR 0018). */
@Injectable({ providedIn: 'root' })
export class PhonePlateReader implements PlateReader {
  async read(what: Readable): Promise<Reading> {
    if ((await TextReader.camera()).state === 'refused') {
      // iOS would open a camera that sees nothing.
      return { outcome: 'refused' };
    }
    const photo = await takePhoto();
    if (photo === undefined) {
      const { state } = await TextReader.camera();
      return { outcome: state === 'allowed' ? 'cancelled' : 'refused' };
    }
    const { file, preview } = await drawPhoto(photo);
    preview.close();
    const { passes } = await TextReader.read({ image: await toBase64(file) });
    const candidates = what === 'plate' ? platesIn(passes) : vinsIn(passes);
    return candidates.length > 0 ? { outcome: 'found', candidates } : { outcome: 'nothing' };
  }
}

/** The camera of the phone opens for a field like this, as it does for the photos of a job. */
function takePhoto(): Promise<File | undefined> {
  return new Promise((resolve) => {
    const field = document.createElement('input');
    field.type = 'file';
    field.accept = 'image/*';
    field.setAttribute('capture', 'environment');
    field.hidden = true;
    const settle = () => {
      back.unsubscribe();
      field.remove();
      resolve(field.files?.[0]);
    };
    // Not every web view says that somebody has closed the camera.
    const back = front.subscribe((here) => {
      if (here) {
        setTimeout(settle, ARRIVAL_MS);
      }
    });
    field.addEventListener('change', settle);
    field.addEventListener('cancel', settle);
    document.body.append(field);
    field.click();
  });
}
