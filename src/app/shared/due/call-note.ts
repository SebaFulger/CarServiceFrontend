import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
} from '@angular/core';
import { VehicleSummary } from '../../core/api/models';
import { Texts } from '../../core/i18n/texts';
import { Notice } from '../notice/notice';
import { formatPlate } from '../plate/format-plate';
import { NotedCalls } from './noted-calls';

/** Notes that somebody has spoken to the customer of a car, and lets them take that back for some seconds. */
@Component({
  selector: 'app-call-note',
  imports: [Notice],
  template: `
    <!-- One button for both, so that the focus stays where it is. -->
    <button
      class="button button-quiet"
      type="button"
      [attr.aria-label]="t(canUndo() ? 'due.undoNamed' : 'due.talkedNamed', { plate: plate() })"
      [attr.aria-disabled]="isOver() || null"
      (click)="press($event)"
    >
      {{ isOver() ? t('action.saving') : t(canUndo() ? 'due.undo' : 'due.talked') }}
    </button>
    <span role="status">{{ canUndo() ? t('due.noted') : '' }}</span>
    @if (call()?.problem; as problem) {
      <app-notice>{{ problem }}</app-notice>
    }
  `,
  styleUrl: './call-note.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CallNote implements OnInit {
  readonly vehicle = input.required<VehicleSummary>();

  protected readonly t = inject(Texts).t;
  private readonly calls = inject(NotedCalls);

  protected readonly plate = computed(() => formatPlate(this.vehicle().licensePlate));
  protected readonly call = computed(() => this.calls.of(this.vehicle().id));
  protected readonly canUndo = computed(() => this.call()?.state === 'open');
  protected readonly isOver = computed(() => {
    const state = this.call()?.state;
    return state === 'sending' || state === 'sent';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.calls.left(this.vehicle().id);
    });
  }

  ngOnInit(): void {
    this.calls.appeared(this.vehicle().id);
  }

  protected press({ detail }: MouseEvent): void {
    if (this.isOver()) {
      return;
    }
    if (!this.canUndo()) {
      this.calls.note(this.vehicle());
    } else if (detail < 2) {
      // The second tap of a double tap would undo the first.
      this.calls.takeBack(this.vehicle().id);
    }
  }
}
