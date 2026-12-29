import {
  afterNextRender,
  contentChildren,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormGroup, FormGroupDirective } from '@angular/forms';
import { Attempt, Work } from '../../core/api/attempt';
import { FieldError } from '../../core/api/models';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Field } from './field';

/**
 * What happens when any form is sent: mistakes are shown and the first one gets the focus, a second tap
 * is ignored and the fieldsets take no input while the first is under way, and what the server refuses
 * lands next to its field.
 */
@Directive({ selector: 'form[appSaveForm]' })
export class SaveForm {
  /** Sends the form and leaves the page. Throws if the server refuses. */
  readonly appSaveForm = input.required<Work>();

  private readonly form = inject(FormGroupDirective);
  private readonly fields = contentChildren(Field, { descendants: true });
  private readonly element = inject<ElementRef<HTMLFormElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly page = inject(DestroyRef);
  private readonly unsavedChanges = inject(UnsavedChanges);
  /** Leaving a form means agreeing that its text is lost. */
  private readonly attempt = new Attempt({ endsWithPage: true });

  readonly busy = this.attempt.busy;
  /** What went wrong and does not belong to a field. */
  readonly problem = this.attempt.problem;
  /**
   * True if the form is still here after it was saved, because the next page did not open. It has the old
   * version, so it must not be sent again.
   */
  readonly saved = signal(false);

  constructor() {
    this.form.ngSubmit.pipe(takeUntilDestroyed()).subscribe(() => void this.submit());
  }

  private async submit(): Promise<void> {
    if (this.busy() || this.saved()) {
      return;
    }
    const { control: form } = this.form;
    // Errors from the server stay until a field changes. Their cause may be gone, so ask again.
    Object.values(form.controls).forEach((control) => {
      control.updateValueAndValidity();
    });
    this.attempt.forget();
    if (form.valid) {
      await this.send(form);
      this.placeFieldErrors(form);
    }
    if (form.invalid && !this.page.destroyed) {
      afterNextRender(
        () => {
          this.element.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
        },
        { injector: this.injector },
      );
    }
  }

  /** A correction typed by now would miss the request, and the app would still say that it is saved. */
  private async send(form: FormGroup): Promise<void> {
    const fieldsets = this.element.querySelectorAll('fieldset');
    const focused = document.activeElement;
    fieldsets.forEach((fieldset) => (fieldset.disabled = true));
    const save = this.attempt
      .run((pageOpen) => this.appSaveForm()(() => pageOpen() && !this.unsavedChanges.letGo()))
      .then(() => this.problem() === undefined);
    this.unsavedChanges.during(save);
    // A page marks its form as pristine once it is saved. Signing in, for one, saves nothing.
    this.saved.set((await save) && form.pristine);
    fieldsets.forEach((fieldset) => (fieldset.disabled = this.saved()));
    // The browser takes the focus from a field that is disabled, as after Enter.
    if (document.activeElement === document.body && focused instanceof HTMLElement) {
      focused.focus();
    }
  }

  private placeFieldErrors(form: FormGroup): void {
    const errors = this.problem()?.fieldErrors ?? [];
    const unplaced = errors.filter((error) => !this.place(error, form));
    if (errors.length > 0 && unplaced.length === 0) {
      this.attempt.forget();
    }
  }

  /** Not everything that is sent has a field that could say what is wrong with it. */
  private place({ field, code }: FieldError, form: FormGroup): boolean {
    const control = (form.controls as Partial<Record<string, AbstractControl>>)[field];
    const shown = this.fields().some((candidate) => candidate.isFor(control));
    if (shown) {
      control?.setErrors({ [code]: true });
    }
    return shown;
  }
}
