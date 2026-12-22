import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChildren,
} from '@angular/core';

export interface SegmentedOption<Value extends string> {
  readonly value: Value;
  readonly text: string;
  /** What screen readers say when the text is an abbreviation. */
  readonly name?: string;
}

let instances = 0;

/** One choice out of a few that all fit on a line. Native radio buttons do the work. */
@Component({
  selector: 'app-segmented',
  templateUrl: './segmented.html',
  styleUrl: './segmented.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Segmented<Value extends string> {
  readonly legend = input.required<string>();
  readonly legendHidden = input(false);
  readonly options = input.required<readonly SegmentedOption<Value>[]>();
  readonly value = input.required<Value>();
  readonly chosen = output<Value>();

  protected readonly name = `segmented-${instances++}`;
  private readonly inputs = viewChildren<ElementRef<HTMLInputElement>>('radio');

  /** Shows the current value again after a choice could not be carried out. */
  reset(): void {
    for (const { nativeElement: radio } of this.inputs()) {
      radio.checked = radio.value === this.value();
    }
  }
}
