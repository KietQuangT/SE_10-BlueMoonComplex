import { getAuthenticated, sendAuthenticatedWrite } from './client';
import type { Period } from './billing';

export interface Charge { feeTypeId: number; code: string; name: string; calculationMethod: string; excludable: boolean; excludedCount: number; importMode: 'IMPORTED' | 'NOT_COLLECTED' | null }
export interface ChargeHousehold { householdId: number; householdCode: string; apartmentCode: string; selected: boolean; reason: string | null; amount: string | number | null }
export interface ChargeDetail { version: number; households: ChargeHousehold[] }
export interface ChargeUpdate { version: number; excluded: { householdId: number; reason: string }[]; amounts: { householdId: number; amount: string }[] }

const base = (periodId: number) => `/api/v1/billing-periods/${periodId}`;
export const listCharges = (periodId: number) => getAuthenticated<Charge[]>(`${base(periodId)}/charges`);
export const getCharge = (periodId: number, feeTypeId: number) => getAuthenticated<ChargeDetail>(`${base(periodId)}/charges/${feeTypeId}`);
export const saveCharge = (periodId: number, feeTypeId: number, body: ChargeUpdate) =>
  sendAuthenticatedWrite<ChargeDetail>(`${base(periodId)}/charges/${feeTypeId}`, 'PUT', body);
export const getPeriodDetail = (periodId: number) => getAuthenticated<Period>(base(periodId));
