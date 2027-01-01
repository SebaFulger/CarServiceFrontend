import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Calendar, OpeningHours } from '../../core/api/models';
import { weeksOfMonth } from '../../core/i18n/days';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { hasFallenAway } from '../../shared/appointments/appointment';
import { closureOn, openingOn } from '../../shared/appointments/open-days';

/** How many appointments there are on each day of a month. A day opens its own page, and only there are names. */
@Component({
  selector: 'app-month',
  imports: [RouterLink],
  template: `
    <table class="numeric">
      <caption class="visually-hidden">
        {{
          formats.month(day())
        }}
      </caption>
      <thead>
        <tr>
          @for (day of weeks()[0]; track day.day) {
            <th scope="col">
              <span aria-hidden="true">{{ shortNameOf(day.day) }}</span>
              <span class="visually-hidden">{{ formats.weekday(day.day, 'long') }}</span>
            </th>
          }
        </tr>
      </thead>
      <tbody>
        @for (week of weeks(); track week[0].day) {
          <tr>
            @for (day of week; track day.day) {
              <td [class.closed]="day.isClosed" [class.other]="!day.inMonth">
                <a
                  routerLink="."
                  [queryParams]="{ view: null, day: day.day }"
                  queryParamsHandling="merge"
                  [attr.aria-current]="day.day === today() ? 'date' : null"
                >
                  <span aria-hidden="true">{{ day.number }}</span>
                  <span class="visually-hidden">{{ formats.longDay(day.day) }}</span>
                  &ngsp;
                  @if (day.count > 0) {
                    <strong>
                      <span class="short" aria-hidden="true">{{ day.count }}</span>
                      <span class="long">{{ count('count.appointments', day.count) }}</span>
                    </strong>
                  }
                  @if (day.isClosed) {
                    &ngsp;<span class="long">{{ t('calendar.closed') }}</span>
                  }
                </a>
              </td>
            }
          </tr>
        }
      </tbody>
    </table>
  `,
  styleUrl: './month.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Month {
  /** Any day of the month. */
  readonly day = input.required<string>();
  readonly calendar = input.required<Calendar>();
  /** Left out as long as nobody knows them. */
  readonly openingHours = input<readonly OpeningHours[]>();
  readonly today = input.required<string>();

  protected readonly formats = inject(Formats);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  protected readonly count = this.texts.count;

  /** Without its point, which seven columns have no room for with enlarged text. */
  protected shortNameOf(day: string): string {
    return this.formats.weekday(day, 'short').replace('.', '');
  }

  protected readonly weeks = computed(() => {
    const calendar = this.calendar();
    const hours = this.openingHours();
    const month = this.day().slice(0, 7);
    const counts = new Map<string, number>();
    for (const appointment of calendar.appointments) {
      if (!hasFallenAway(appointment)) {
        counts.set(appointment.day, (counts.get(appointment.day) ?? 0) + 1);
      }
    }
    return weeksOfMonth(this.day()).map((week) =>
      week.map((day) => ({
        day,
        number: Number(day.slice(8)),
        inMonth: day.startsWith(month),
        count: counts.get(day) ?? 0,
        isClosed:
          closureOn(day, calendar) !== undefined ||
          (hours !== undefined && openingOn(day, hours) === undefined),
      })),
    );
  });
}
