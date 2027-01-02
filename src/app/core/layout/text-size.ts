/** What the system font of an iPhone measures if nobody has changed the setting, in pixels. */
const USUAL = 17;
/** The size that our layout is drawn for. Below it buttons would be too small for a thumb, and iOS would zoom into fields. */
const SMALLEST = 16;
/** Twice the usual size. The largest settings of iOS would leave room for three words on a screen. */
const LARGEST = 32;

/**
 * Lets everything grow with the text size that is set on an iPhone, also while the app is open. Android enlarges the
 * text by itself, and so do browsers. Only the app calls it, once.
 */
export function followTextSize(): void {
  const sample = document.createElement('div');
  sample.className = 'system-text';
  sample.ariaHidden = 'true';
  document.body.append(sample);
  new ResizeObserver(([{ contentRect }]) => {
    const size = (contentRect.height / USUAL) * SMALLEST;
    document.documentElement.style.fontSize = `${Math.min(Math.max(size, SMALLEST), LARGEST)}px`;
  }).observe(sample);
}
