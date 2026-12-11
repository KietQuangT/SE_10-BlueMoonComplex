import { getAuthenticated, sendAuthenticatedWrite } from './client';

export type ImportService = 'ELECTRICITY' | 'WATER' | 'INTERNET';
export interface FeeImport { service: ImportService; mode: 'IMPORTED' | 'NOT_COLLECTED' | null; rowCount: number; updatedAt: string | null }
export type FeeImportResult = Pick<FeeImport, 'service' | 'mode' | 'rowCount'>;

const base = (periodId: number) => `/api/v1/billing-periods/${periodId}/imports`;
export const listFeeImports = (periodId: number) => getAuthenticated<FeeImport[]>(base(periodId));
export const uploadFeeImport = (periodId: number, service: ImportService, file: File) =>
  sendAuthenticatedWrite<FeeImportResult>(`${base(periodId)}/${service}`, 'PUT', file, { 'Content-Type': 'text/csv' });
export const markNotCollected = (periodId: number, service: ImportService) =>
  sendAuthenticatedWrite<FeeImportResult>(`${base(periodId)}/${service}/not-collected`, 'POST');
