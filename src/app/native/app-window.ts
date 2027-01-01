import { PluginListenerHandle, registerPlugin } from '@capacitor/core';

/** The window around the page. Written by us for both systems: `AppWindow.swift` and `AppWindow.java`. */
interface AppWindowPlugin {
  setTheme(options: { theme: 'system' | 'light' | 'dark' }): Promise<void>;
  /** Android only: a blank picture in the app switcher, and no screenshots. */
  setSecret(options: { secret: boolean }): Promise<void>;
  /** iOS only: a swipe from the left edge. */
  addListener(
    event: 'back',
    listener: (event: { canGoBack: boolean }) => void,
  ): Promise<PluginListenerHandle>;
}

export const AppWindow = registerPlugin<AppWindowPlugin>('AppWindow');
