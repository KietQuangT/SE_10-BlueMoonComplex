import {
  ApiHttpError,
  fetchCurrentUser,
  getAuthenticated,
  sendAuthenticatedWrite,
} from './client';

export type VehicleType = 'CAR' | 'MOTORBIKE';
export type VehicleStatus = 'ACTIVE' | 'INACTIVE';

export interface VehicleDto {
  id: number;
  householdId: number;
  vehicleType: VehicleType;
  plate: string;
  status: VehicleStatus;
  createdAt: string;
  stoppedAt: string | null;
}

export interface CreateVehiclePayload {
  vehicleType: VehicleType;
  plate: string;
}

export const VEHICLE_LIMITS: Record<VehicleType, number> = {
  CAR: 2,
  MOTORBIKE: 3,
};

export class VehicleActorChangedError extends Error {
  constructor(message = 'Tài khoản quản trị đang đăng nhập đã thay đổi.') {
    super(message);
    this.name = 'VehicleActorChangedError';
  }
}

export class MalformedVehicleResponseError extends Error {
  constructor(message = 'Dữ liệu phương tiện từ máy chủ không đúng định dạng. Vui lòng thử lại.') {
    super(message);
    this.name = 'MalformedVehicleResponseError';
  }
}

/**
 * Matches Java `\p{javaWhitespace}` plus `.` and `-` used in `VehiclePlate.normalize()`.
 * Intentionally excludes NBSP (\u00A0), figure space (\u2007), and narrow NBSP (\u202F),
 * matching OpenJDK `Character.isWhitespace(int)`.
 */
const JAVA_PLATE_SEPARATOR_RE =
  /[\t\n\v\f\r\u001c-\u001f\u0020\u1680\u2000-\u2006\u2008-\u200a\u2028\u2029\u205f\u3000.-]/g;

const ORIGINAL_ALLOWED_RE = /^[a-zA-ZĐđ0-9]+$/;
const NORMALIZED_PLATE_RE = /^[A-ZĐ0-9]{4,15}$/;

export interface PlateNormalizationResult {
  normalized: string | null;
  error: string | null;
}

function uppercasePlateLocaleRoot(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const code = ch.charCodeAt(0);
    if (code >= 0x61 && code <= 0x7a) {
      out += String.fromCharCode(code - 32);
    } else if (ch === 'đ') {
      out += 'Đ';
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Matches `VehiclePlate.normalize()` on the backend:
 * 1. Strip Java whitespace (`\p{javaWhitespace}`), `.`, and `-` (NBSP `\u00A0` is NOT stripped).
 * 2. Validate remaining original characters against `[a-zA-ZĐđ0-9]+` BEFORE uppercasing.
 * 3. Uppercase ASCII `a-z` -> `A-Z` and `đ` -> `Đ` (keeping `Đ` distinct from `D`).
 * 4. Validate normalized length 4–15 (`[A-ZĐ0-9]{4,15}`).
 */
export function normalizeVehiclePlate(raw: string): PlateNormalizationResult {
  const original = raw.replace(JAVA_PLATE_SEPARATOR_RE, '');
  if (!original) {
    return { normalized: null, error: 'Nhập biển số xe.' };
  }
  if (!ORIGINAL_ALLOWED_RE.test(original)) {
    return {
      normalized: null,
      error: 'Biển số chỉ gồm chữ cái không dấu, Đ/đ và chữ số (có thể phân tách bằng khoảng trắng, dấu chấm hoặc gạch nối).',
    };
  }
  const plate = uppercasePlateLocaleRoot(original);
  if (!NORMALIZED_PLATE_RE.test(plate)) {
    return {
      normalized: null,
      error: 'Biển số sau chuẩn hóa phải dài từ 4 đến 15 ký tự.',
    };
  }
  return { normalized: plate, error: null };
}

export function isAmbiguousVehicleOutcome(err: unknown): boolean {
  if (!(err instanceof ApiHttpError)) return true;
  return err.problem.status >= 500 || err.problem.status === 408 || err.problem.status === 429;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFinitePositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

export function validateVehicleDto(raw: unknown): VehicleDto {
  if (!isObject(raw)) {
    throw new MalformedVehicleResponseError();
  }
  if (
    !isFinitePositiveInt(raw.id) ||
    !isFinitePositiveInt(raw.householdId) ||
    (raw.vehicleType !== 'CAR' && raw.vehicleType !== 'MOTORBIKE') ||
    typeof raw.plate !== 'string' ||
    !raw.plate.length ||
    (raw.status !== 'ACTIVE' && raw.status !== 'INACTIVE') ||
    typeof raw.createdAt !== 'string' ||
    (raw.stoppedAt !== null && raw.stoppedAt !== undefined && typeof raw.stoppedAt !== 'string')
  ) {
    throw new MalformedVehicleResponseError();
  }
  return {
    id: raw.id,
    householdId: raw.householdId,
    vehicleType: raw.vehicleType,
    plate: raw.plate,
    status: raw.status,
    createdAt: raw.createdAt,
    stoppedAt: typeof raw.stoppedAt === 'string' ? raw.stoppedAt : null,
  };
}

function validateVehicleList(raw: unknown): VehicleDto[] {
  if (!Array.isArray(raw)) {
    throw new MalformedVehicleResponseError();
  }
  return raw.map(validateVehicleDto);
}

async function assertAdminActor(expectedActor: string): Promise<void> {
  const current = await fetchCurrentUser();
  if (current.role !== 'ADMIN' || current.username !== expectedActor) {
    throw new VehicleActorChangedError();
  }
}

/**
 * GET /api/v1/households/{householdId}/vehicles
 * Allowed for ADMIN and ACCOUNTANT. Returns active and inactive records.
 */
export async function fetchHouseholdVehicles(householdId: number): Promise<VehicleDto[]> {
  const raw = await getAuthenticated<unknown>(
    `/api/v1/households/${encodeURIComponent(householdId)}/vehicles`,
  );
  return validateVehicleList(raw);
}

/**
 * GET /api/v1/resident/vehicles
 * Allowed for RESIDENT. Strictly zero query parameters; returns active vehicles of own household only.
 */
export async function fetchResidentVehicles(): Promise<VehicleDto[]> {
  const raw = await getAuthenticated<unknown>('/api/v1/resident/vehicles');
  return validateVehicleList(raw);
}

/**
 * POST /api/v1/households/{householdId}/vehicles
 * Allowed for ADMIN only. No invented Idempotency-Key header.
 */
export async function createHouseholdVehicle(
  householdId: number,
  payload: CreateVehiclePayload,
  expectedActor: string,
): Promise<VehicleDto> {
  const raw = await sendAuthenticatedWrite<unknown>(
    `/api/v1/households/${encodeURIComponent(householdId)}/vehicles`,
    'POST',
    {
      vehicleType: payload.vehicleType,
      plate: payload.plate,
    },
    undefined,
    () => assertAdminActor(expectedActor),
  );
  return validateVehicleDto(raw);
}

/**
 * POST /api/v1/vehicles/{id}/stop
 * Allowed for ADMIN only. No reason field, no invented Idempotency-Key header.
 */
export async function stopVehicleApi(
  vehicleId: number,
  expectedActor: string,
): Promise<VehicleDto> {
  const raw = await sendAuthenticatedWrite<unknown>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/stop`,
    'POST',
    undefined,
    undefined,
    () => assertAdminActor(expectedActor),
  );
  return validateVehicleDto(raw);
}
