import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { CustomerMessage } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { Plate } from '../plate/plate';
import { MessageWords, needsCall } from './message-words';

/** What a customer was told or will be, line by line, each with what became of it in words. */
@Component({
  selector: 'app-message-rows',
  imports: [Plate],
  template: `
    <ol class="numeric">
      @for (message of messages(); track message.id) {
        <li>
          <p class="about">
            <strong>{{ words.about(message) }}</strong>
            @if (withVehicle()) {
              @if (message.vehicle; as vehicle) {
                <app-plate [number]="vehicle.licensePlate" [small]="true" />
              }
            }
          </p>
          <p [class.call]="needsCall(message)">{{ words.state(message, paused()) }}</p>
          @if (detailOf(message); as detail) {
            <p class="detail">{{ detail }}</p>
          }
        </li>
      }
    </ol>
  `,
  styleUrl: './message-rows.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageRows {
  readonly messages = input.required<readonly CustomerMessage[]>();
  /** Where it is not clear which car they are about. */
  readonly withVehicle = input(false);

  /** Messages are off for all shops, so what waits goes on waiting. */
  readonly paused = input(false);

  protected readonly words = inject(MessageWords);
  protected readonly needsCall = needsCall;
  private readonly formats = inject(Formats);

  /** Where it went, and when, unless the line above says so. */
  protected detailOf({ status, recipient, sentAt, createdAt }: CustomerMessage): string {
    const saysWhen = status === 'SENT' || status === 'WAITING';
    return [recipient, saysWhen ? undefined : this.formats.moment(sentAt ?? createdAt)]
      .filter(Boolean)
      .join(' · ');
  }
}
