import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  ErrorHandler,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { scanOutline } from 'ionicons/icons';
import { PLATE_READER, PlateReader, Readable, Reading } from '../../core/device/plate-reader';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { formatPlate } from '../plate/format-plate';
import { Plate } from '../plate/plate';

const TEXTS: Record<Readable, { readonly button: TextKey; readonly nothing: TextKey }> = {
  plate: { button: 'scan.plate', nothing: 'scan.noPlate' },
  vin: { button: 'scan.vin', nothing: 'scan.noVin' },
};

/**
 * Puts a button next to a field that reads the plate or the VIN of a car with the camera. What was read goes into
 * the field, where the person sees it and can change it. Where nothing can read, the field stands alone.
 */
@Component({
  selector: 'app-scannable',
  imports: [IonIcon, Plate],
  templateUrl: './scannable.html',
  styleUrl: './scannable.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Scannable {
  /** Left out where the camera is of no use. */
  readonly what = input<Readable>();
  /** What the person means, as people write it. */
  readonly scanned = output<string>();

  protected readonly t = inject(Texts).t;
  private readonly plateReader = inject(PLATE_READER);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('button');

  protected readonly reading = signal(false);
  protected readonly candidates = signal<readonly string[]>([]);
  /** What came of the last scan, until the person types. */
  private readonly outcome = signal<Reading['outcome'] | undefined>(undefined);
  private readonly taken = signal('');

  protected readonly reader = computed(() => (this.what() === undefined ? null : this.plateReader));
  private readonly texts = computed(() => TEXTS[this.what() ?? 'plate']);
  protected readonly name = computed(() => this.t(this.texts().button));
  protected readonly said = computed(() => {
    switch (this.outcome()) {
      case 'found':
        return this.candidates().length > 0
          ? this.t('scan.which')
          : this.t('scan.found', { text: this.taken() });
      case 'nothing':
        return this.t(this.texts().nothing);
      case 'refused':
        return this.t('scan.refused');
      default:
        return '';
    }
  });

  constructor() {
    addIcons({ scanOutline });
  }

  protected async scan(reader: PlateReader, what: Readable): Promise<void> {
    if (this.reading()) {
      return;
    }
    this.forget();
    this.reading.set(true);
    // The camera opens only straight from the tap, so nothing may be waited for before this.
    const result = await reader.read(what).catch((error: unknown): Reading => {
      this.errorHandler.handleError(error);
      return { outcome: 'nothing' };
    });
    this.reading.set(false);
    this.outcome.set(result.outcome);
    if (result.outcome === 'found') {
      const [best, ...others] = result.candidates;
      if (others.length === 0) {
        this.take(best);
      } else {
        this.candidates.set(result.candidates);
      }
    }
  }

  /** @param candidate Left out if none of them is right. */
  protected choose(candidate?: string): void {
    if (candidate === undefined) {
      this.forget();
    } else {
      this.take(candidate);
    }
    this.button()?.nativeElement.focus();
  }

  protected forget(): void {
    this.outcome.set(undefined);
    this.candidates.set([]);
  }

  private take(candidate: string): void {
    const text = this.what() === 'plate' ? formatPlate(candidate) : candidate;
    this.candidates.set([]);
    this.taken.set(text);
    this.scanned.emit(text);
  }
}
