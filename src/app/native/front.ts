import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Observable } from 'rxjs';

/**
 * Says true when the app comes to the front and false when it has left. A question of the system that lies over the
 * app, such as the one for a finger or for the camera, is neither.
 */
export const front = new Observable<boolean>((observer) => {
  // On Android "pause" also means that something lies on top. On iOS "isActive" does, but only there is "pause" the end.
  const ios = Capacitor.getPlatform() === 'ios';
  let away = false;
  const move = (nowAway: boolean) => {
    if (away !== nowAway) {
      away = nowAway;
      observer.next(!nowAway);
    }
  };
  const listeners = [
    App.addListener('appStateChange', ({ isActive }) => {
      if (isActive || !ios) {
        move(!isActive);
      }
    }),
    ...(ios
      ? [
          App.addListener('pause', () => {
            move(true);
          }),
        ]
      : []),
  ];
  return () => {
    for (const listener of listeners) {
      void listener.then((handle) => handle.remove());
    }
  };
});
