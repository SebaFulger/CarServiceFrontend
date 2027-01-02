import { registerPlugin } from '@capacitor/core';

/** What only the system can do. Written by us for both: `PhoneSystem.swift` and `PhoneSystem.java`. */
interface PhoneSystemPlugin {
  /** What the camera has taken for the page, and on iOS also what somebody has chosen. Each lies there as it was. */
  deletePhotos(): Promise<void>;
  /** What the web view has kept of pictures from the storage. */
  clearCaches(): Promise<void>;
  /** Android only: somebody may have switched them off in the settings although the app has the permission. */
  areMessagesShown(options: { channel: string }): Promise<{ shown: boolean }>;
  /** Android only: whether anything from Firebase gets into the app, also while it is closed. */
  letMessagesIn(options: { on: boolean }): Promise<void>;
  openNotificationSettings(): Promise<void>;
}

export const PhoneSystem = registerPlugin<PhoneSystemPlugin>('PhoneSystem');
