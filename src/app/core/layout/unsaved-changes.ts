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
  /** Becomes true if the save that is under way succeeds. */
  private saving?: Promise<boolean>;
  /** Answers whoever is being asked whether to leave during that save. */
  private answer?: (leave: boolean) => void;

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
    // Whatever the last page was saving is none of the business of this one.
    this.saving = undefined;
    inject(DestroyRef).onDestroy(() => {
      if (this.form === form) {
        this.form = undefined;
      }
    });
  }

  /** Call it for every save, with a promise that becomes true if it succeeds. */
  during(save: Promise<boolean>): void {
    this.saving = save;
    void save.then((saved) => {
      if (this.saving === save) {
        this.saving = undefined;
        // After a failure the person stays, because the page says what went wrong.
        this.settle(saved);
      }
    });
  }

  /**
   * Call it as soon as the form is saved. Someone who was about to leave then goes on to where they were
   * heading. Returns whether there was anyone.
   */
  letGo(): boolean {
    return this.settle(true);
  }

  async mayLeave(): Promise<boolean> {
    if (!this.exist()) {
      return true;
    }
    return this.saving === undefined
      ? this.overlays.confirm({
          title: this.t('unsaved.title'),
          text: this.t('unsaved.text'),
          confirm: this.t('unsaved.leave'),
          cancel: this.t('unsaved.stay'),
          destructive: true,
        })
      : this.mayLeaveDuring(this.saving);
  }

  private async mayLeaveDuring(save: Promise<boolean>): Promise<boolean> {
    const leave = await new Promise<boolean>((resolve) => {
      this.answer = resolve;
      void this.overlays
        .confirm({
          title: this.t('unsaved.savingTitle'),
          text: this.t('unsaved.savingText'),
          confirm: this.t('unsaved.savingLeave'),
          cancel: this.t('unsaved.stay'),
        })
        .then((answer) => {
          if (this.answer === resolve) {
            this.answer = undefined;
          }
          resolve(answer);
        });
    });
    if (leave) {
      void save.then((saved) => {
        if (!saved) {
          void this.overlays.notify(this.t('unsaved.savingFailed'));
        }
      });
    }
    return leave;
  }

  private settle(leave: boolean): boolean {
    const { answer } = this;
    if (answer === undefined) {
      return false;
    }
    this.answer = undefined;
    this.overlays.close();
    answer(leave);
    return true;
  }

  /** True while something is typed that is saved nowhere yet. */
  exist(): boolean {
    // Once the session is over there is nowhere to save to, and the page must not stay open.
    const over = this.session.status() !== 'authenticated' || this.session.sitting.aborted;
    return this.form?.dirty === true && !over;
  }
}

export const unsavedChangesGuard: CanDeactivateFn<unknown> = () =>
  inject(UnsavedChanges).mayLeave();
