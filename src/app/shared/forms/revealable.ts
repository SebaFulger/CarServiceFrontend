import {
  ChangeDetectionStrategy,
  Component,
  contentChild,
  effect,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { eyeOffOutline, eyeOutline } from 'ionicons/icons';
import { Texts } from '../../core/i18n/texts';
import { FieldControl } from './field-control';

/** Puts a button in a password field that shows what was typed. */
@Component({
  selector: 'app-revealable',
  imports: [IonIcon],
  template: `
    <ng-content />
    <button
      class="icon-button"
      type="button"
      [attr.aria-label]="t('field.showPassword')"
      [attr.aria-pressed]="shown()"
      (click)="shown.set(!shown())"
    >
      <ion-icon [name]="shown() ? 'eye-off-outline' : 'eye-outline'" aria-hidden="true" />
    </button>
  `,
  styleUrl: './revealable.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Revealable {
  protected readonly t = inject(Texts).t;
  protected readonly shown = signal(false);
  private readonly input = contentChild.required<FieldControl, ElementRef<HTMLInputElement>>(
    FieldControl,
    { read: ElementRef },
  );

  constructor() {
    addIcons({ eyeOffOutline, eyeOutline });
    effect(() => {
      this.input().nativeElement.type = this.shown() ? 'text' : 'password';
    });
  }
}
