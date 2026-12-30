import { registerPlugin } from '@capacitor/core';

/** The window around the page. Written by us for both systems: `AppWindow.swift` and `AppWindow.java`. */
interface AppWindowPlugin {
  setTheme(options: { theme: 'system' | 'light' | 'dark' }): Promise<void>;
  /** Android only: a blank picture in the app switcher, and no screenshots. */
  setSecret(options: { secret: boolean }): Promise<void>;
  /**
   * iOS only: whether the lock lets anybody see other pages. The system shows them by itself when somebody swipes from
   * the edge. It is closed at the start and whenever the app has been away, until the page says otherwise.
   */
  setOpen(options: { open: boolean }): Promise<void>;
}

export const AppWindow = registerPlugin<AppWindowPlugin>('AppWindow');
