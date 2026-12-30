import { registerPlugin } from '@capacitor/core';

/** What only the system can do. Written by us for both: `PhoneSystem.swift` and `PhoneSystem.java`. */
interface PhoneSystemPlugin {
  /** Those that the camera has taken for the page. iOS keeps none for us. */
  deletePhotos(): Promise<void>;
  /** Android only: somebody may have switched them off in the settings although the app has the permission. */
  areMessagesShown(options: { channel: string }): Promise<{ shown: boolean }>;
  /** Android only: whether anything from Firebase gets into the app, also while it is closed. */
  letMessagesIn(options: { on: boolean }): Promise<void>;
  openNotificationSettings(): Promise<void>;
}

export const PhoneSystem = registerPlugin<PhoneSystemPlugin>('PhoneSystem');
