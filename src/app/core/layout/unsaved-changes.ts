import { DestroyRef, inject, Injectable } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { CanDeactivateFn } from '@angular/router';
import { Texts } from '../i18n/texts';
import { Overlays } from '../overlays/overlays';
import { Session } from '../session/session';

/** Knows whether leaving the page would lose something that was typed. */
@Injectable({ providedIn: 'root' })
export class UnsavedChanges {
  private readonly overlays = inject(Overlays);
  private readonly session = inject(Session);
  private readonly t = inject(Texts).t;
  private form?: FormGroup;

  constructor() {
    // Closing the tab or reloading does not go through the router. The browser asks in its own words.
    const warn = (event: BeforeUnloadEvent) => {
      if (this.exist()) {
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', warn);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('beforeunload', warn);
    });
  }

  /** Call it while the page is being created. The page marks the form as pristine once it is saved. */
  watch(form: FormGroup): void {
    this.form = form;
    inject(DestroyRef).onDestroy(() => {
      if (this.form === form) {
        this.form = undefined;
      }
    });
  }

  async mayLeave(): Promise<boolean> {
    return (
      !this.exist() ||
      this.overlays.confirm({
        title: this.t('unsaved.title'),
        text: this.t('unsaved.text'),
        confirm: this.t('unsaved.leave'),
        cancel: this.t('unsaved.stay'),
        destructive: true,
      })
    );
  }

  private exist(): boolean {
    // Once the session is over there is nowhere to save to, and the page must not stay open.
    const over = this.session.status() !== 'authenticated' || this.session.sitting.aborted;
    return this.form?.dirty === true && !over;
  }
}

export const unsavedChangesGuard: CanDeactivateFn<unknown> = () =>
  inject(UnsavedChanges).mayLeave();
