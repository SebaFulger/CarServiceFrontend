import type { components, operations } from './schema';

type Schemas = components['schemas'];
type Query<Operation extends keyof operations> = NonNullable<
  operations[Operation]['parameters']['query']
>;

export type ApiError = Schemas['ApiError'];
export type ErrorCode = Schemas['ErrorCode'];
export type FieldError = Schemas['FieldError'];
export type FieldErrorCode = Schemas['FieldErrorCode'];
export type Role = Schemas['Role'];
/** Named like this because `Language` is the service that knows the one on the screen. */
export type ApiLanguage = Schemas['Language'];
export type SortDirection = Schemas['SortDirection'];

export type LegalDocument = Schemas['LegalDocument'];
export type LegalDocumentKind = Schemas['LegalDocumentKind'];
export type AcceptTermsRequest = Schemas['AcceptTermsRequest'];
export type Features = Schemas['Features'];

export type RegisterRequest = Schemas['RegisterRequest'];
export type RegistrationPreview = Schemas['RegistrationPreview'];
export type ConfirmRegistrationRequest = Schemas['ConfirmRegistrationRequest'];
export type LinkRequest = Schemas['LinkRequest'];
export type PasswordResetRequest = Schemas['PasswordResetRequest'];
export type ResetPasswordRequest = Schemas['ResetPasswordRequest'];
export type InvitationPreview = Schemas['InvitationPreview'];
export type AcceptInvitationRequest = Schemas['AcceptInvitationRequest'];
export type EmailChangePreview = Schemas['EmailChangePreview'];
export type ConfirmEmailChangeRequest = Schemas['ConfirmEmailChangeRequest'];
export type LoginRequest = Schemas['LoginRequest'];
export type SessionResponse = Schemas['Session'];
export type CurrentUser = Schemas['CurrentUser'];
export type ShopSummary = Schemas['ShopSummary'];
export type ChangePasswordRequest = Schemas['ChangePasswordRequest'];
export type UpdateCurrentUserRequest = Schemas['UpdateCurrentUserRequest'];
export type DeleteOwnAccountRequest = Schemas['DeleteOwnAccountRequest'];
export type ChangeEmailRequest = Schemas['ChangeEmailRequest'];

export type User = Schemas['User'];
export type UserSort = Schemas['UserSort'];
export type UserPage = Schemas['UserPage'];
export type UserQuery = Query<'listUsers'>;
export type UpdateUserRequest = Schemas['UpdateUserRequest'];

export type Invitation = Schemas['Invitation'];
export type InvitationPage = Schemas['InvitationPage'];
export type InviteUserRequest = Schemas['InviteUserRequest'];

export type Shop = Schemas['Shop'];
export type Currency = Schemas['Currency'];

export type UpdateShopRequest = Schemas['UpdateShopRequest'];
/** Named like this because `ShopSettings` is the service that knows how the shop writes money. */
export type ApiShopSettings = Schemas['ShopSettings'];
export type OpeningHours = Schemas['OpeningHours'];
export type UpdateShopSettingsRequest = Schemas['UpdateShopSettingsRequest'];
export type Weekday = Schemas['Weekday'];
export type CustomerErasure = Schemas['CustomerErasure'];
export type ErasureRefusal = Schemas['ErasureRefusal'];
export type EraseCustomerRequest = Schemas['EraseCustomerRequest'];
export type CloseShopRequest = Schemas['CloseShopRequest'];
export type ShopClosure = Schemas['ShopClosure'];

export type AuditAction = Schemas['AuditAction'];
export type AuditChange = Schemas['AuditChange'];
export type AuditEntry = Schemas['AuditEntry'];
export type AuditField = Schemas['AuditField'];
export type AuditEntryPage = Schemas['AuditEntryPage'];
export type AuditQuery = Query<'listAuditLog'>;
export type AuditSubject = Schemas['AuditSubject'];

export type Customer = Schemas['Customer'];
export type CustomerPage = Schemas['CustomerPage'];
export type CustomerQuery = Query<'listCustomers'>;
export type CustomerSort = Schemas['CustomerSort'];
export type ContactChannel = Schemas['ContactChannel'];
export type CreateCustomerRequest = Schemas['CreateCustomerRequest'];
export type UpdateCustomerRequest = Schemas['UpdateCustomerRequest'];
export type CustomerSummary = Schemas['CustomerSummary'];

export type Vehicle = Schemas['Vehicle'];
export type VehicleSummary = Schemas['VehicleSummary'];
export type VehiclePage = Schemas['VehiclePage'];
export type VehicleQuery = Query<'listVehicles'>;
export type VehicleSort = Schemas['VehicleSort'];
export type CreateVehicleRequest = Schemas['CreateVehicleRequest'];
export type UpdateVehicleRequest = Schemas['UpdateVehicleRequest'];
export type ChangeVehicleCustomerRequest = Schemas['ChangeVehicleCustomerRequest'];
export type Fuel = Schemas['Fuel'];
export type VinCheck = Schemas['VinCheck'];

export type ServiceRecord = Schemas['ServiceRecord'];
export type ServiceRecordItem = Schemas['ServiceRecordItem'];
export type ServiceRecordStatus = Schemas['ServiceRecordStatus'];
export type WorkLine = Schemas['WorkLine'];
export type WorkLineInput = Schemas['WorkLineInput'];
export type WorkLineKind = Schemas['WorkLineKind'];
export type ServiceRecordPage = Schemas['ServiceRecordPage'];
export type ServiceRecordQuery = Query<'listServiceRecords'>;
export type ServiceRecordSort = Schemas['ServiceRecordSort'];
export type CreateServiceRecordRequest = Schemas['CreateServiceRecordRequest'];
export type UpdateServiceRecordRequest = Schemas['UpdateServiceRecordRequest'];

export type JobTemplate = Schemas['JobTemplate'];
export type JobTemplateSummary = Schemas['JobTemplateSummary'];
export type JobTemplateLine = Schemas['JobTemplateLine'];
export type MaintenanceInterval = Schemas['MaintenanceInterval'];
export type JobTemplatePage = Schemas['JobTemplatePage'];
export type JobTemplateQuery = Query<'listJobTemplates'>;
export type CreateJobTemplateRequest = Schemas['CreateJobTemplateRequest'];
export type UpdateJobTemplateRequest = Schemas['UpdateJobTemplateRequest'];

export type Maintenance = Schemas['Maintenance'];
export type MaintenancePlan = Schemas['MaintenancePlan'];
export type SetMaintenanceRequest = Schemas['SetMaintenanceRequest'];

export type Appointment = Schemas['Appointment'];
export type AppointmentStatus = Schemas['AppointmentStatus'];
export type Calendar = Schemas['Calendar'];
export type CalendarQuery = Query<'getCalendar'>;
export type CreateAppointmentRequest = Schemas['CreateAppointmentRequest'];
export type UpdateAppointmentRequest = Schemas['UpdateAppointmentRequest'];
export type TimeOff = Schemas['TimeOff'];
export type CreateTimeOffRequest = Schemas['CreateTimeOffRequest'];
export type MechanicSummary = Schemas['MechanicSummary'];

export type DueItem = Schemas['DueItem'];
export type DueVehicle = Schemas['DueVehicle'];
export type DueVehiclePage = Schemas['DueVehiclePage'];
export type DueVehicleQuery = Query<'listDueVehicles'>;
export type NoticeKind = Schemas['NoticeKind'];
export type Told = Schemas['Told'];

export type AnnouncementOutlook = Schemas['AnnouncementOutlook'];
export type AppointmentOutlook = Schemas['AppointmentOutlook'];
export type CustomerReach = Schemas['CustomerReach'];
export type FormerCustomer = Schemas['FormerCustomer'];
export type MessageBarrier = Schemas['MessageBarrier'];
export type MessageExamples = Schemas['MessageExamples'];
export type ReminderOutlook = Schemas['ReminderOutlook'];
export type VehicleOutlook = Schemas['VehicleOutlook'];
export type CustomerMessage = Schemas['CustomerMessage'];
export type CustomerMessagePage = Schemas['CustomerMessagePage'];
export type MessageKind = Schemas['MessageKind'];
export type MessageLink = Schemas['MessageLink'];
export type MessageQuery = Query<'listMessages'>;
export type MessageReason = Schemas['MessageReason'];
export type MessageStatus = Schemas['MessageStatus'];

export type JobsAndTotal = Schemas['JobsAndTotal'];
export type Today = Schemas['Today'];
export type WorkReport = Schemas['WorkReport'];
export type WorkReportQuery = Query<'getWorkReport'>;

export type SearchResults = Schemas['SearchResults'];

export type Attachment = Schemas['Attachment'];
export type AttachmentKind = Schemas['AttachmentKind'];
export type AttachmentPage = Schemas['AttachmentPage'];
export type AttachmentQuery = Query<'listAttachments'>;
export type ShareLink = Schemas['ShareLink'];
export type ShareLinkPage = Schemas['ShareLinkPage'];
export type NewShareLink = Schemas['NewShareLink'];
export type CreateShareLinkRequest = Schemas['CreateShareLinkRequest'];
export type SharedReport = Schemas['SharedReport'];
export type SharedJob = Schemas['SharedJob'];
export type WorkExportQuery = Query<'exportServiceRecords'>;

export type AdminSession = Schemas['AdminSession'];
export type AdminShop = Schemas['AdminShop'];
export type AdminShopPage = Schemas['AdminShopPage'];
export type AdminShopQuery = Query<'listShops'>;
export type AdminShopSort = Schemas['AdminShopSort'];
export type ChangeShopStateRequest = Schemas['ChangeShopStateRequest'];
export type ShopState = Schemas['ShopState'];
export type Feature = Schemas['Feature'];
export type FeatureState = Schemas['FeatureState'];
export type SwitchFeatureRequest = Schemas['SwitchFeatureRequest'];

/** What is said about a file when it is sent. */
export type NewAttachment = Query<'uploadAttachment'>;
