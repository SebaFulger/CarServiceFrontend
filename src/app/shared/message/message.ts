import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Says why there is nothing else to see here. The content is what can be done about it. */
@Component({
  selector: 'app-message',
  template: `
    @if (heading(); as heading) {
      <h2>{{ heading }}</h2>
    }
    <p>{{ text() }}</p>
    <div class="actions"><ng-content /></div>
  `,
  styleUrl: './message.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Message {
  readonly heading = input<string>();
  readonly text = input.required<string>();
}
