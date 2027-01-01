import { HttpInterceptorFn } from '@angular/common/http';
import { EnvironmentProviders, Provider } from '@angular/core';

/** What a phone does in its own way. Nothing here: the app for the stores is built with `providers.app.ts` instead. */
export const nativeProviders: (Provider | EnvironmentProviders)[] = [];
export const nativeInterceptors: HttpInterceptorFn[] = [];
