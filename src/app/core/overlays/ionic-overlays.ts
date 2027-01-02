import { initialize } from '@ionic/core/components';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

export { ActionSheetController, AlertController, ToastController } from '@ionic/angular';

/**
 * This file is its own chunk, loaded with the first dialog or right after sign-in.
 * `provideIonicAngular` does the same in the root, but adds almost 300 kB to the initial bundle.
 */
initialize({
  mode: 'md',
  animated: !matchMedia('(prefers-reduced-motion: reduce)').matches,
});

addIcons({ closeOutline });
