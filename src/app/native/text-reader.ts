import { registerPlugin } from '@capacitor/core';

/** Vision on iOS, ML Kit on Android. Written by us for both systems: `TextReader.swift` and `TextReader.java`. */
interface TextReaderPlugin {
  /** The lines of text in a JPEG, in base64. Each pass is another look at the same photo. */
  read(options: { image: string }): Promise<{ passes: string[][] }>;
  /** `unknown` means that opening the camera asks the person, or refuses at once if they never want to be asked. */
  camera(): Promise<{ state: 'allowed' | 'unknown' | 'refused' }>;
}

export const TextReader = registerPlugin<TextReaderPlugin>('TextReader');
