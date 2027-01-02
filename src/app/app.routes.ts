import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { OUTBOX } from './core/device/outbox';
import { TextKey } from './core/i18n/text-key';
import { ON_DEMAND } from './core/layout/preload-when-signed-in';
import { unsavedChangesGuard } from './core/layout/unsaved-changes';
import { LEGAL_DOCUMENTS, LEGAL_PAGES } from './shared/legal/legal-pages';
import {
  languageGuard,
  roleGuard,
  settledGuard,
  signedInGuard,
  signedOutGuard,
} from './core/session/guards';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'landing.title' satisfies TextKey,
    canActivate: [signedOutGuard],
    loadComponent: async () => (await import('./features/landing/landing')).Landing,
  },
  {
    path: 'sign-in',
    title: 'auth.signIn' satisfies TextKey,
    canActivate: [signedOutGuard],
    loadComponent: async () => (await import('./features/auth/sign-in')).SignIn,
  },
  {
    path: 'register',
    title: 'auth.registerTitle' satisfies TextKey,
    canActivate: [signedOutGuard],
    loadComponent: async () => (await import('./features/auth/register')).Register,
  },
  {
    path: 'forgot-password',
    title: 'forgot.title' satisfies TextKey,
    canActivate: [signedOutGuard],
    loadComponent: async () => (await import('./features/auth/forgot-password')).ForgotPassword,
  },
  {
    path: 'confirm-registration',
    title: 'link.confirmAccount' satisfies TextKey,
    canActivate: [settledGuard],
    loadComponent: async () =>
      (await import('./features/auth/confirm-registration')).ConfirmRegistration,
  },
  {
    path: 'confirm-email',
    title: 'link.confirmEmail' satisfies TextKey,
    canActivate: [settledGuard],
    loadComponent: async () => (await import('./features/auth/confirm-email')).ConfirmEmail,
  },
  {
    path: 'reset-password',
    title: 'reset.title' satisfies TextKey,
    canActivate: [settledGuard],
    loadComponent: async () => (await import('./features/auth/reset-password')).ResetPassword,
  },
  {
    path: 'accept-invitation',
    title: 'invitation.title' satisfies TextKey,
    canActivate: [settledGuard],
    loadComponent: async () => (await import('./features/auth/accept-invitation')).AcceptInvitation,
  },
  {
    path: 'delete-account',
    title: 'deletion.title' satisfies TextKey,
    canActivate: [settledGuard],
    data: { [ON_DEMAND]: true },
    loadComponent: async () => (await import('./features/account/deletion-info')).DeletionInfo,
  },
  ...LEGAL_DOCUMENTS.map((document) => ({
    path: LEGAL_PAGES[document].address.slice(1),
    title: LEGAL_PAGES[document].name,
    canActivate: [settledGuard, languageGuard],
    data: { document, [ON_DEMAND]: true },
    loadComponent: async () => (await import('./features/legal/legal-page')).LegalPage,
  })),
  {
    path: 's',
    title: 'shared.title' satisfies TextKey,
    loadComponent: async () =>
      (await import('./features/shared-report/shared-report')).SharedReport,
  },
  {
    path: 'm',
    title: 'stop.title' satisfies TextKey,
    data: { [ON_DEMAND]: true },
    loadComponent: async () =>
      (await import('./features/stop-messages/stop-messages')).StopMessages,
  },
  {
    path: '',
    loadComponent: async () => (await import('./core/layout/shell/shell')).Shell,
    canActivate: [signedInGuard],
    children: [
      {
        path: 'today',
        title: 'today.title' satisfies TextKey,
        loadComponent: async () => (await import('./features/today/today')).TodayPage,
      },
      {
        path: 'search',
        title: 'search.title' satisfies TextKey,
        loadComponent: async () => (await import('./features/search/search')).Search,
      },
      {
        path: 'vehicles',
        title: 'vehicles.title' satisfies TextKey,
        loadComponent: async () => (await import('./features/vehicles/vehicle-list')).VehicleList,
      },
      {
        path: 'vehicles/new',
        title: 'vehicleForm.createTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/vehicles/vehicle-form')).VehicleForm,
      },
      {
        path: 'vehicles/:id',
        title: 'vehicle.title' satisfies TextKey,
        loadComponent: async () => (await import('./features/vehicles/vehicle-sheet')).VehicleSheet,
      },
      {
        path: 'vehicles/:id/edit',
        title: 'vehicleForm.editTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/vehicles/vehicle-form')).VehicleForm,
      },
      {
        path: 'vehicles/:id/owner',
        title: 'owner.title' satisfies TextKey,
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/vehicles/owner-form')).OwnerForm,
      },
      {
        path: 'vehicles/:id/maintenance/new',
        title: 'maintenance.addTitle' satisfies TextKey,
        data: { change: 'add' },
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/vehicles/maintenance-form')).MaintenanceForm,
      },
      {
        path: 'vehicles/:id/maintenance/:jobTemplateId/interval',
        title: 'maintenance.intervalTitle' satisfies TextKey,
        data: { change: 'interval' },
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/vehicles/maintenance-form')).MaintenanceForm,
      },
      {
        path: 'vehicles/:id/maintenance/:jobTemplateId/done',
        title: 'maintenance.doneTitle' satisfies TextKey,
        data: { change: 'done' },
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/vehicles/maintenance-form')).MaintenanceForm,
      },
      {
        path: 'vehicles/:vehicleId/service-records/new',
        title: 'workForm.createTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/service-records/service-record-form')).ServiceRecordForm,
      },
      {
        path: 'customers',
        title: 'customers.title' satisfies TextKey,
        loadComponent: async () =>
          (await import('./features/customers/customer-list')).CustomerList,
      },
      {
        path: 'customers/new',
        title: 'customerForm.createTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/customers/customer-form')).CustomerForm,
      },
      {
        path: 'customers/:id',
        title: 'customer.title' satisfies TextKey,
        loadComponent: async () =>
          (await import('./features/customers/customer-sheet')).CustomerSheet,
      },
      {
        path: 'customers/:id/edit',
        title: 'customerForm.editTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/customers/customer-form')).CustomerForm,
      },
      {
        path: 'customers/:id/erase',
        title: 'erase.title' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/customers/erase-form')).EraseForm,
      },
      {
        path: 'service-records',
        title: 'work.title' satisfies TextKey,
        loadComponent: async () =>
          (await import('./features/service-records/service-record-list')).ServiceRecordList,
      },
      {
        path: 'service-records/new',
        title: 'workForm.createTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/service-records/service-record-form')).ServiceRecordForm,
      },
      {
        path: 'service-records/:id',
        title: 'workSheet.title' satisfies TextKey,
        loadComponent: async () =>
          (await import('./features/service-records/service-record-sheet')).ServiceRecordSheet,
      },
      {
        path: 'service-records/:id/edit',
        title: 'workForm.editTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/service-records/service-record-form')).ServiceRecordForm,
      },
      {
        path: 'outbox',
        title: 'outbox.title' satisfies TextKey,
        // Only a phone keeps something to send. In a browser there is no such page.
        canMatch: [() => inject(OUTBOX) !== null],
        data: { [ON_DEMAND]: true },
        loadComponent: async () => (await import('./features/outbox/outbox-page')).OutboxPage,
      },
      {
        path: 'calendar',
        title: 'calendar.title' satisfies TextKey,
        loadComponent: async () => (await import('./features/calendar/calendar')).CalendarPage,
      },
      {
        path: 'appointments/new',
        title: 'appointmentForm.createTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/calendar/appointment-form')).AppointmentForm,
      },
      {
        path: 'appointments/:id',
        title: 'appointment.title' satisfies TextKey,
        loadComponent: async () =>
          (await import('./features/calendar/appointment-sheet')).AppointmentSheet,
      },
      {
        path: 'appointments/:id/edit',
        title: 'appointmentForm.editTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER', 'MECHANIC')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/calendar/appointment-form')).AppointmentForm,
      },
      {
        path: 'time-off/new',
        title: 'timeOff.title' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/calendar/time-off-form')).TimeOffForm,
      },
      {
        path: 'due',
        title: 'due.title' satisfies TextKey,
        loadComponent: async () => (await import('./features/due/due-list')).DueList,
      },
      {
        path: 'reports',
        title: 'reports.title' satisfies TextKey,
        canActivate: [roleGuard('OWNER', 'READ_ONLY')],
        loadComponent: async () => (await import('./features/reports/reports')).Reports,
      },
      {
        path: 'job-templates',
        title: 'templates.title' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        loadComponent: async () =>
          (await import('./features/job-templates/job-template-list')).JobTemplateList,
      },
      {
        path: 'job-templates/new',
        title: 'templateForm.createTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/job-templates/job-template-form')).JobTemplateForm,
      },
      {
        path: 'job-templates/:id',
        title: 'templateForm.editTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () =>
          (await import('./features/job-templates/job-template-form')).JobTemplateForm,
      },
      {
        path: 'team',
        title: 'team.title' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        loadComponent: async () => (await import('./features/team/team-list')).TeamList,
      },
      {
        path: 'team/new',
        title: 'invite.title' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/team/invite-form')).InviteForm,
      },
      {
        path: 'team/:id',
        title: 'colleague.editTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/team/colleague-form')).ColleagueForm,
      },
      {
        path: 'shop',
        title: 'shop.title' satisfies TextKey,
        loadComponent: async () => (await import('./features/shop/shop-sheet')).ShopSheet,
      },
      {
        path: 'shop/edit',
        title: 'shop.editTitle' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/shop/shop-form')).ShopForm,
      },
      {
        path: 'shop/settings',
        title: 'settings.title' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/shop/settings-form')).SettingsForm,
      },
      {
        path: 'shop/close',
        title: 'closing.title' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/shop/closing-form')).ClosingForm,
      },
      {
        path: 'exports',
        title: 'exports.title' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        loadComponent: async () => (await import('./features/exports/exports')).Exports,
      },
      {
        path: 'audit-log',
        title: 'log.title' satisfies TextKey,
        canActivate: [roleGuard('OWNER')],
        loadComponent: async () => (await import('./features/audit-log/audit-log')).AuditLog,
      },
      {
        path: 'account',
        title: 'account.title' satisfies TextKey,
        loadComponent: async () => (await import('./features/account/account')).Account,
      },
      {
        path: 'account/name',
        title: 'ownName.title' satisfies TextKey,
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/account/name-form')).NameForm,
      },
      {
        path: 'account/email',
        title: 'ownEmail.title' satisfies TextKey,
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/account/email-form')).EmailForm,
      },
      {
        path: 'account/password',
        title: 'password.title' satisfies TextKey,
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/account/password-form')).PasswordForm,
      },
      {
        path: 'account/delete',
        title: 'deletion.title' satisfies TextKey,
        canDeactivate: [unsavedChangesGuard],
        loadComponent: async () => (await import('./features/account/deletion-form')).DeletionForm,
      },
      {
        path: 'no-access',
        title: 'noAccess.title' satisfies TextKey,
        loadComponent: async () => (await import('./features/no-access/no-access')).NoAccess,
      },
    ],
  },
  {
    path: 'admin',
    title: 'admin.name' satisfies TextKey,
    data: { [ON_DEMAND]: true },
    loadChildren: async () => (await import('./features/admin/admin.routes')).adminRoutes,
  },
  {
    path: '**',
    title: 'notFound.title' satisfies TextKey,
    loadComponent: async () => (await import('./features/not-found/not-found')).NotFound,
  },
];
