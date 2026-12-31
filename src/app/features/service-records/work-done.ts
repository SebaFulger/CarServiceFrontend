import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  viewChildren,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Maintenance } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { Session } from '../../core/session/session';
import { WorkTypes } from './work-types';

/**
 * One tick for each usual job that comes back. If this car was due for one that nobody has ticked, it asks. Saving goes on
 * without an answer. It takes no room where there is nothing to tick.
 */
@Component({
  selector: 'app-work-done',
  imports: [RouterLink],
  templateUrl: './work-done.html',
  styleUrl: './work-done.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkDone {
  readonly types = input.required<WorkTypes>();

  protected readonly session = inject(Session);
  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly injector = inject(Injector);
  private readonly boxes = viewChildren<ElementRef<HTMLInputElement>>('box');

  protected readonly question = computed(() => {
    const missing = this.types().missing();
    return missing && { id: missing.jobTemplate.id, text: this.ask(missing) };
  });

  protected answer(id: string, isDone: boolean): void {
    if (isDone) {
      this.types().tick(id);
    } else {
      this.types().leaveOut(id);
    }
    // The buttons are gone. What they were about shows the answer.
    afterNextRender(
      () => {
        this.boxes()
          .find(({ nativeElement }) => nativeElement.value === id)
          ?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  private ask(item: Maintenance): string {
    const { jobTemplate, nextDueKm, nextDueOn } = item;
    const { name } = jobTemplate;
    return nextDueKm !== undefined && this.types().isReachedByMileage(item)
      ? this.t('workForm.dueAt', { name, mileage: this.formats.kilometres(nextDueKm) })
      : this.t('workForm.dueOn', { name, day: this.formats.day(nextDueOn ?? '') });
  }
}
