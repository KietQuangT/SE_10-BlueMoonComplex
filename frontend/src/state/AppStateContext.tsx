import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiHttpError,
  clearCsrfMemory,
  createAccountApi,
  fetchCurrentUser,
  loginWithCredentials,
  logoutCurrentSession,
  manageAccountApi,
} from '../api/client';
import { messageForError } from '../api/errors';
import {
  createHouseholdApi,
  createDeclaration,
  approveDeclaration,
  rejectDeclaration,
  createResidentApi,
  fetchHouseholds,
  fetchMyHousehold,
  fetchDeclarations,
  fetchMyDeclarations,
  fetchMyResidents,
  fetchResidencyChanges,
  fetchResidents,
  moveOutApi,
  toHousehold,
  toResident,
  updateHouseholdApi,
} from '../api/residency';
import {
  DEMO_SESSIONS,
  INITIAL_ACCOUNTS,
  INITIAL_COLLECTION_RATE,
  INITIAL_HOUSEHOLDS,
  INITIAL_INVOICES,
  INITIAL_PAYMENTS,
  INITIAL_RESIDENCY_CHANGES,
  INITIAL_RESIDENTS,
  INITIAL_VOLUNTARY_CAMPAIGNS,
} from '../data/mockData';
import { maskIdentityNumber } from '../lib/format';
import type {
  AccountRecord,
  CollectionRateSummary,
  CreateAccountPayload,
  ForcedUiState,
  Household,
  InvoiceRecord,
  PaymentTransaction,
  ResidencyChangeRecord,
  ResidentMember,
  SessionUser,
  VoluntaryCampaign,
} from '../types/domain';

export type DataSourceMode = 'api' | 'demo';

export interface AbsenceFormDraft {
  residentId: string;
  effectiveDate: string;
  endDateAssumed: string;
  reason: string;
}

/**
 * Bản nháp phản ánh (V2-32): chỉ giữ trong bộ nhớ của phiên làm việc, không ghi localStorage/URL.
 * `householdId` là hộ của tài khoản lúc soạn; đổi hộ thì màn soạn bỏ bản nháp.
 */
export interface FeedbackFormDraft {
  description: string;
  images: File[];
  householdId: number | null;
  /** Lần gửi trước mất phản hồi: chưa biết đã tạo bản ghi hay chưa nên không được tự gửi lại. */
  uncertain: boolean;
}

export const EMPTY_FEEDBACK_DRAFT: FeedbackFormDraft = { description: '', images: [], householdId: null, uncertain: false };

/** Đánh dấu "chưa biết đã gửi hay chưa" — bỏ qua khi bản nháp đã bị xóa (đăng xuất/đổi tài khoản) trong lúc chờ phản hồi. */
export function markFeedbackUncertain(draft: FeedbackFormDraft, householdId: number | null): FeedbackFormDraft {
  if (draft.description === '' && draft.images.length === 0) return draft;
  return { ...draft, householdId, uncertain: true };
}

/**
 * Bản nháp đăng ký khách thăm (V2-40): chỉ giữ trong bộ nhớ, không ghi localStorage/URL/log.
 * `owner` = tài khoản + vai + hộ lúc soạn; khác chủ thì màn soạn bỏ bản nháp (người cùng hộ cũng không dùng chung).
 */
export interface VisitorFormDraft {
  name: string;
  date: string;
  time: string;
  plate: string;
  owner: string | null;
  /** Lần gửi trước mất phản hồi: chưa biết đã tạo lượt khách hay chưa nên không được tự gửi lại. */
  uncertain: boolean;
}

export const EMPTY_VISITOR_DRAFT: VisitorFormDraft = { name: '', date: '', time: '', plate: '', owner: null, uncertain: false };

export function visitorDraftOwner(user: Pick<SessionUser, 'username' | 'role' | 'householdId'>): string {
  return `${user.username}|${user.role}|${user.householdId ?? ''}`;
}

export function isVisitorDraftEmpty(d: VisitorFormDraft): boolean {
  return d.name === '' && d.date === '' && d.time === '' && d.plate === '';
}

/** Đánh dấu "chưa biết đã gửi hay chưa" — bỏ qua khi bản nháp đã bị xóa hoặc đã thuộc chủ khác trong lúc chờ phản hồi. */
export function markVisitorUncertain(draft: VisitorFormDraft, owner: string): VisitorFormDraft {
  if (isVisitorDraftEmpty(draft) || draft.owner !== owner) return draft;
  return { ...draft, uncertain: true };
}

interface AppStateValue {
  mode: DataSourceMode;
  setMode: (next: DataSourceMode) => void;
  backendReachable: boolean | null;
  authLoading: boolean;
  user: SessionUser | null;
  returnToPath: string | null;
  voluntaryExitState: { loggedOut?: boolean; passwordChanged?: boolean } | null;
  sessionExpiredBanner: boolean;
  clearSessionExpiredBanner: () => void;
  forcedUiState: ForcedUiState;
  setForcedUiState: (next: ForcedUiState) => void;
  qaDrawerOpen: boolean;
  setQaDrawerOpen: (open: boolean) => void;

  // Draft preserved across 401 session expiration (M-04 rule)
  absenceDraft: AbsenceFormDraft;
  setAbsenceDraft: React.Dispatch<React.SetStateAction<AbsenceFormDraft>>;
  feedbackDraft: FeedbackFormDraft;
  setFeedbackDraft: React.Dispatch<React.SetStateAction<FeedbackFormDraft>>;
  visitorDraft: VisitorFormDraft;
  setVisitorDraft: React.Dispatch<React.SetStateAction<VisitorFormDraft>>;

  // Auth Actions
  login: (username: string, password: string) => Promise<SessionUser>;
  loginDemoAs: (presetKey: keyof typeof DEMO_SESSIONS) => SessionUser;
  logout: () => Promise<void>;
  triggerSessionExpired: (currentPath: string) => void;
  completePasswordChangeDemo: () => Promise<void>;

  // Domain State (seeded from mock-data.json, interactive in Demo & hybrid S02)
  households: Household[];
  residents: ResidentMember[];
  accounts: AccountRecord[];
  residencyChanges: ResidencyChangeRecord[];
  invoices: InvoiceRecord[];
  payments: PaymentTransaction[];
  voluntaryCampaigns: VoluntaryCampaign[];
  collectionRate: CollectionRateSummary;

  // Real-API data loading (api mode only)
  dataLoadError: boolean;
  householdListError: boolean;
  householdsLoading: boolean;
  residentDataLoading?: boolean;
  absenceCount: number;
  refreshAbsenceCount: () => Promise<void>;
  handleCallFailure: (err: unknown) => string;
  reloadHouseholds: () => Promise<void>;
  loadHouseholdDetail: (householdId: number) => Promise<void>;

  // Domain Actions
  saveHousehold: (
    input: Omit<Household, 'id' | 'currentResidents'> & { id?: number },
  ) => Promise<{ ok: boolean; error?: string; id?: number }>;
  addResident: (input: Parameters<AppStateValue['addResidentDemo']>[0]) => Promise<{ ok: boolean; error?: string }>;
  recordMoveOut: (
    residentId: number,
    effectiveDate: string,
    reason: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  /** S04 (api mode: real endpoint, ADMIN only; demo mode: local state). */
  manageAccount: (
    accountId: number,
    action: 'disable' | 'enable' | 'unlock',
  ) => Promise<{ ok: boolean; error?: string }>;
  provisionAccount: (payload: CreateAccountPayload) => Promise<{ emailStatus: string }>;
  disableAccountDemo: (accountId: number) => void;
  unlockAccountDemo: (accountId: number) => void;
  saveHouseholdDemo: (input: Omit<Household, 'id' | 'currentResidents'> & { id?: number }) => {
    ok: boolean;
    error?: string;
  };
  addResidentDemo: (input: {
    householdId: number;
    fullName: string;
    identityNumberRaw: string;
    dateOfBirth: string;
    phone: string;
    relationshipToHead: string;
    residencyStatus: ResidentMember['residencyStatus'];
  }) => { ok: boolean; error?: string };
  recordMoveOutDemo: (residentId: number, effectiveDate: string, reason: string) => void;
  submitAbsenceDemo: (input: {
    residentId: number;
    effectiveDate: string;
    endDateAssumed: string;
    reason: string;
  }) => Promise<void>;
  decideAbsenceDemo: (
    changeId: number,
    decision: 'APPROVED' | 'REJECTED',
    rejectReason?: string,
  ) => Promise<void>;
  collectInvoiceCashDemo: (invoiceId: number, note?: string) => PaymentTransaction | null;
  publishVoluntaryCampaignDemo: (name: string, description: string, opensOn: string, closesOn: string) => void;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<DataSourceMode>('api');
  const [backendReachable, setBackendReachable] = useState<boolean | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [returnToPath, setReturnToPath] = useState<string | null>(null);
  const [sessionExpiredBanner, setSessionExpiredBanner] = useState<boolean>(false);
  const [forcedUiState, setForcedUiState] = useState<ForcedUiState>('normal');
  const [qaDrawerOpen, setQaDrawerOpen] = useState<boolean>(false);
  const [absenceCount, setAbsenceCount] = useState(0);
  const [dataLoadError, setDataLoadError] = useState<boolean>(false);
  const [householdListError, setHouseholdListError] = useState(false);
  const [householdsLoadedFor, setHouseholdsLoadedFor] = useState<string | null>(null);
  const [householdsReloading, setHouseholdsReloading] = useState(false);
  const householdSession = useRef(0);
  const invalidateHouseholdRetry = () => {
    householdSession.current += 1;
    setHouseholdsReloading(false);
  };

  const emptyDraft = (): AbsenceFormDraft => ({ residentId: '', effectiveDate: '', endDateAssumed: '', reason: '' });
  const demoDraft = (): AbsenceFormDraft => ({ residentId: '1', effectiveDate: '2026-11-12', endDateAssumed: '2026-11-18', reason: '' });
  const [absenceDraft, setAbsenceDraft] = useState<AbsenceFormDraft>(emptyDraft);
  const [feedbackDraft, setFeedbackDraft] = useState<FeedbackFormDraft>(EMPTY_FEEDBACK_DRAFT);
  const [visitorDraft, setVisitorDraft] = useState<VisitorFormDraft>(EMPTY_VISITOR_DRAFT);
  const draftOwner = useRef<string | null>(null);
  const draftMode = useRef<DataSourceMode>('api');
  const selectDraftOwner = (nextMode: DataSourceMode, username?: string) => {
    if (draftMode.current !== nextMode || (username != null && draftOwner.current !== username)) {
      setAbsenceDraft(nextMode === 'api' ? emptyDraft() : demoDraft());
      setFeedbackDraft(EMPTY_FEEDBACK_DRAFT);
      setVisitorDraft(EMPTY_VISITOR_DRAFT);
    }
    draftMode.current = nextMode;
    if (username != null) draftOwner.current = username;
  };

  const [households, setHouseholds] = useState<Household[]>([]);
  const [residents, setResidents] = useState<ResidentMember[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [residencyChanges, setResidencyChanges] =
    useState<ResidencyChangeRecord[]>([]);
  const [residentDataLoading, setResidentDataLoading] = useState(false);
  const [voluntaryExitState, setVoluntaryExitState] = useState<{ loggedOut?: boolean; passwordChanged?: boolean } | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>(INITIAL_INVOICES);
  const [payments, setPayments] = useState<PaymentTransaction[]>(INITIAL_PAYMENTS);
  const [voluntaryCampaigns, setVoluntaryCampaigns] =
    useState<VoluntaryCampaign[]>(INITIAL_VOLUNTARY_CAMPAIGNS);
  const [collectionRate] = useState<CollectionRateSummary>(INITIAL_COLLECTION_RATE);

  useEffect(() => {
    let cancelled = false;
    async function bootstrapSession() {
      setAuthLoading(true);
      try {
        const me = await fetchCurrentUser();
        if (!cancelled) {
          setBackendReachable(true);
          selectDraftOwner('api', me.username);
          setModeState('api');
          setUser(me);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiHttpError) {
          // Server answered with 401/403 -> backend IS running!
          setBackendReachable(true);
          setUser(null);
        } else {
          // Network/proxy refused -> backend container not started yet
          setBackendReachable(false);
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setAuthLoading(false);
        }
      }
    }
    bootstrapSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const resetDemoData = () => {
    setHouseholds(INITIAL_HOUSEHOLDS);
    setResidents(INITIAL_RESIDENTS);
    setAccounts(INITIAL_ACCOUNTS);
    setResidencyChanges(INITIAL_RESIDENCY_CHANGES);
  };

  const setMode = (next: DataSourceMode) => {
    if (next !== mode) invalidateHouseholdRetry();
    if (next === 'demo' && mode === 'api') resetDemoData();
    if (next === 'api' && mode === 'demo') {
      setHouseholds([]);
      setAccounts([]);
      setHouseholdsLoadedFor(null);
      setDataLoadError(false);
      setHouseholdListError(false);
    }
    selectDraftOwner(next);
    setModeState(next);
    setForcedUiState('normal');
  };

  const login = async (username: string, password: string): Promise<SessionUser> => {
    if (mode === 'demo') {
      const normalized = username.trim().toLowerCase();
      const matched = Object.values(DEMO_SESSIONS).find(
        (s) => s.username.toLowerCase() === normalized,
      );
      if (!matched || password.trim().length < 4) {
        throw new ApiHttpError({
          status: 401,
          detail: 'Tên đăng nhập hoặc mật khẩu không đúng.',
        });
      }
      selectDraftOwner(mode, matched.username);
      invalidateHouseholdRetry();
      setVoluntaryExitState(null);
      setUser(matched);
      setSessionExpiredBanner(false);
      return matched;
    }

    const loggedIn = await loginWithCredentials(username, password);
    const verifiedMe = await fetchCurrentUser().catch(() => loggedIn);
    setBackendReachable(true);
    selectDraftOwner(mode, verifiedMe.username);
    invalidateHouseholdRetry();
    setVoluntaryExitState(null);
    setHouseholds([]);
    setAccounts([]);
    setHouseholdsLoadedFor(null);
    setUser(verifiedMe);
    setSessionExpiredBanner(false);
    return verifiedMe;
  };

  const loginDemoAs = (presetKey: keyof typeof DEMO_SESSIONS): SessionUser => {
    invalidateHouseholdRetry();
    setVoluntaryExitState(null);
    const chosen = DEMO_SESSIONS[presetKey];
    if (mode === 'api') resetDemoData();
    selectDraftOwner('demo', chosen.username);
    setModeState('demo');
    setUser(chosen);
    setSessionExpiredBanner(false);
    setForcedUiState('normal');
    return chosen;
  };

  const logout = async (): Promise<void> => {
    invalidateHouseholdRetry();
    setVoluntaryExitState(null);
    if (mode === 'api') {
      await logoutCurrentSession().catch(() => undefined);
    } else {
      clearCsrfMemory();
    }
    setUser(null);
    setReturnToPath(null);
    setFeedbackDraft(EMPTY_FEEDBACK_DRAFT);
    setVisitorDraft(EMPTY_VISITOR_DRAFT);
    setForcedUiState('normal');
  };

  const triggerSessionExpired = (currentPath: string) => {
    invalidateHouseholdRetry();
    setVoluntaryExitState(null);
    setUser(null);
    setReturnToPath(currentPath);
    setSessionExpiredBanner(true);
    setForcedUiState('normal');
  };

  const completePasswordChangeDemo = async () => {
    invalidateHouseholdRetry();
    setVoluntaryExitState({ passwordChanged: true });
    if (mode === 'api') {
      await logoutCurrentSession().catch(() => undefined);
    }
    setUser(null);
    setReturnToPath(null);
  };

  const provisionAccount = async (
    payload: CreateAccountPayload,
  ): Promise<{ emailStatus: string }> => {
    if (mode === 'api') {
      try {
        const created = await createAccountApi(payload);
        const hh = households.find((h) => h.id === created.householdId);
        setAccounts((prev) => [
          ...prev,
          {
            id: created.id,
            fullName: created.fullName,
            username: created.username,
            email: created.email,
            role: created.role,
            householdId: created.householdId,
            householdCode: hh ? hh.householdCode : null,
            status: 'ACTIVE',
            locked: false,
          },
        ]);
        return { emailStatus: created.emailStatus };
      } catch (err) {
        if (err instanceof ApiHttpError && err.problem.status === 401) {
          triggerSessionExpired('/admin/accounts/new');
        }
        throw err;
      }
    }

    // Demo mode validation mirroring backend S02 CreateAccountRequest & ConflictException
    const normalizedEmail = payload.email.trim().toLowerCase();
    const normalizedUsername = payload.username.trim().toLowerCase();
    if (accounts.some((a) => a.email.toLowerCase() === normalizedEmail)) {
      throw new ApiHttpError({ status: 409, code: 'EMAIL_ALREADY_USED' });
    }
    if (accounts.some((a) => a.username.toLowerCase() === normalizedUsername)) {
      throw new ApiHttpError({ status: 409, code: 'USERNAME_ALREADY_USED' });
    }
    if (payload.role === 'RESIDENT') {
      const hh = households.find((h) => h.id === payload.householdId && h.status === 'ACTIVE');
      if (!hh) {
        throw new ApiHttpError({ status: 400, code: 'HOUSEHOLD_INVALID' });
      }
    }

    const hh = households.find((h) => h.id === payload.householdId);
    setAccounts((prev) => [
      ...prev,
      {
        id: prev.length + 10,
        fullName: payload.fullName.trim(),
        username: payload.username.trim(),
        email: normalizedEmail,
        role: payload.role,
        householdId: payload.role === 'RESIDENT' ? payload.householdId : null,
        householdCode: payload.role === 'RESIDENT' && hh ? hh.householdCode : null,
        status: 'ACTIVE',
        locked: false,
      },
    ]);
    return { emailStatus: 'SIMULATED' };
  };

  const disableAccountDemo = (accountId: number) => {
    setAccounts((prev) =>
      prev.map((a) => (a.id === accountId ? { ...a, status: 'INACTIVE', locked: false } : a)),
    );
  };

  const unlockAccountDemo = (accountId: number) => {
    setAccounts((prev) =>
      prev.map((a) =>
        a.id === accountId ? { ...a, locked: false, lockedForMinutes: undefined } : a,
      ),
    );
  };

  /** Session expired mid-call: route to login and keep the page to return to. */
  const handleCallFailure = (err: unknown): string => {
    if (err instanceof ApiHttpError && err.problem.status === 401) {
      triggerSessionExpired(window.location.pathname);
    }
    return messageForError(err);
  };

  const refreshAbsenceCount = async () => {
    if (mode !== 'api' || !user) return;
    try {
      const page = user.role === 'ADMIN' ? await fetchDeclarations({ status: 'PENDING', page: 0, size: 1 }) : user.role === 'RESIDENT' ? await fetchMyDeclarations(0, 100) : null;
      if (user.role === 'ADMIN') setAbsenceCount(page?.totalElements ?? 0);
      else if (page) {
        let count = page.content.filter((d) => d.status === 'PENDING').length;
        for (let i = 1; i < page.totalPages; i++) count += (await fetchMyDeclarations(i, 100)).content.filter((d) => d.status === 'PENDING').length;
        setAbsenceCount(count);
      }
    } catch (err) { handleCallFailure(err); }
  };

  const reloadHouseholds = async () => {
    if (mode !== 'api' || user?.role !== 'ADMIN') return;
    const session = householdSession.current;
    setHouseholdsReloading(true);
    try {
      const list = await fetchHouseholds();
      if (session !== householdSession.current) return;
      setHouseholds(list);
      setDataLoadError(false);
      setHouseholdListError(false);
    } catch (err) {
      if (session !== householdSession.current) return;
      handleCallFailure(err);
      setDataLoadError(true);
      setHouseholdListError(true);
    } finally {
      if (session === householdSession.current) setHouseholdsReloading(false);
    }
  };

  const loadHouseholdDetail = async (householdId: number) => {
    if (mode !== 'api') return;
    try {
      const [members, changes] = await Promise.all([
        fetchResidents(householdId),
        fetchResidencyChanges(householdId),
      ]);
      setResidents((prev) => [...prev.filter((r) => r.householdId !== householdId), ...members]);
      setResidencyChanges((prev) => [...prev.filter((c) => c.householdId !== householdId), ...changes]);
      setHouseholds((prev) =>
        prev.map((h) =>
          h.id === householdId
            ? { ...h, currentResidents: members.filter((m) => m.residencyStatus !== 'Đã chuyển đi').length }
            : h,
        ),
      );
      setDataLoadError(false);
    } catch (err) {
      handleCallFailure(err);
      setDataLoadError(true);
    }
  };

  // api mode: replace the seeded sample data with what the server returns for this user.
  useEffect(() => {
    if (mode !== 'api' || !user) return;
    if (user.mustChangePassword) return;
    let cancelled = false;
    setResidents([]);
    setResidencyChanges([]);
    void refreshAbsenceCount();
    (async () => {
      try {
        if (user.role === 'ADMIN') {
          const list = await fetchHouseholds();
          if (cancelled) return;
          setHouseholds(list);
          setResidents([]);
          setResidencyChanges([]);
          setAccounts([]); // no list endpoint for accounts yet: only accounts created in this session appear
          setHouseholdsLoadedFor(user.username);
          setHouseholdListError(false);
        } else if (user.role === 'RESIDENT' && user.householdId != null) {
          setResidentDataLoading(true);
          const [myHousehold, mine] = await Promise.all([
            fetchMyHousehold().catch(() => null),
            fetchMyResidents(user.householdId),
          ]);
          if (cancelled) return;
          setHouseholds(myHousehold ? [myHousehold] : []);
          setResidents(mine);
        }
        setDataLoadError(false);
      } catch (err) {
        if (cancelled) return;
        handleCallFailure(err);
        setDataLoadError(true);
        if (user.role === 'ADMIN') {
          setHouseholdsLoadedFor(user.username);
          setHouseholdListError(true);
        }
      } finally {
        if (!cancelled) setResidentDataLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, user?.username]);

  const saveHousehold: AppStateValue['saveHousehold'] = async (input) => {
    if (mode !== 'api') return saveHouseholdDemo(input);
    try {
      if (input.id) {
        const saved = await updateHouseholdApi(input.id, { areaM2: input.areaM2, address: input.address });
        setHouseholds((prev) =>
          prev.map((h) => (h.id === saved.id ? { ...toHousehold(saved), currentResidents: h.currentResidents } : h)),
        );
        return { ok: true, id: saved.id };
      }
      const created = await createHouseholdApi({
        householdCode: input.householdCode.trim(),
        apartmentCode: input.apartmentCode.trim(),
        areaM2: input.areaM2,
        address: input.address,
      });
      setHouseholds((prev) => [...prev, toHousehold(created)]);
      return { ok: true, id: created.id };
    } catch (err) {
      return { ok: false, error: handleCallFailure(err) };
    }
  };

  const addResident: AppStateValue['addResident'] = async (input) => {
    if (mode !== 'api') return addResidentDemo(input);
    try {
      const created = await createResidentApi(input.householdId, {
        fullName: input.fullName.trim(),
        identityNumber: input.identityNumberRaw.trim(),
        dateOfBirth: input.dateOfBirth,
        phone: input.phone.trim(),
        relationshipToHead: input.relationshipToHead.trim(),
      });
      setResidents((prev) => [...prev, toResident(created)]);
      setHouseholds((prev) =>
        prev.map((h) => (h.id === input.householdId ? { ...h, currentResidents: (h.currentResidents ?? 0) + 1 } : h)),
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: handleCallFailure(err) };
    }
  };

  const recordMoveOut: AppStateValue['recordMoveOut'] = async (residentId, effectiveDate, reason) => {
    if (mode !== 'api') {
      recordMoveOutDemo(residentId, effectiveDate, reason);
      return { ok: true };
    }
    try {
      const updated = await moveOutApi(residentId, effectiveDate, reason);
      await loadHouseholdDetail(updated.householdId);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: handleCallFailure(err) };
    }
  };

  const manageAccount: AppStateValue['manageAccount'] = async (accountId, action) => {
    if (mode !== 'api') {
      if (action === 'unlock') unlockAccountDemo(accountId);
      else if (action === 'disable') disableAccountDemo(accountId);
      else setAccounts((prev) => prev.map((a) => (a.id === accountId ? { ...a, status: 'ACTIVE' } : a)));
      return { ok: true };
    }
    try {
      await manageAccountApi(accountId, action);
      setAccounts((prev) =>
        prev.map((a) => {
          if (a.id !== accountId) return a;
          if (action === 'disable') return { ...a, status: 'INACTIVE' };
          if (action === 'enable') return { ...a, status: 'ACTIVE' };
          return { ...a, locked: false, lockedForMinutes: undefined };
        }),
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: handleCallFailure(err) };
    }
  };

  const saveHouseholdDemo: AppStateValue['saveHouseholdDemo'] = (input) => {
    const codeNorm = input.householdCode.trim().toUpperCase();
    const aptNorm = input.apartmentCode.trim().toUpperCase();
    const conflictCode = households.some(
      (h) => h.id !== input.id && h.householdCode.toUpperCase() === codeNorm,
    );
    if (conflictCode) {
      return { ok: false, error: 'Mã hộ đã tồn tại trên hệ thống. Vui lòng kiểm tra lại.' };
    }
    const conflictApt = households.some(
      (h) => h.id !== input.id && h.apartmentCode.toUpperCase() === aptNorm,
    );
    if (conflictApt) {
      return { ok: false, error: 'Mã căn hộ đã được gán cho hộ khác. Vui lòng chọn căn hộ khác.' };
    }
    if (input.id) {
      setHouseholds((prev) =>
        prev.map((h) =>
          h.id === input.id
            ? {
                ...h,
                householdCode: codeNorm,
                apartmentCode: aptNorm,
                areaM2: input.areaM2,
                address: input.address,
                status: input.status,
              }
            : h,
        ),
      );
    } else {
      setHouseholds((prev) => [
        ...prev,
        {
          id: prev.length + 10,
          householdCode: codeNorm,
          apartmentCode: aptNorm,
          areaM2: input.areaM2,
          address: input.address,
          status: input.status,
          currentResidents: 0,
        },
      ]);
    }
    return { ok: true };
  };

  const addResidentDemo: AppStateValue['addResidentDemo'] = (input) => {
    const masked = maskIdentityNumber(input.identityNumberRaw);
    if (
      masked &&
      residents.some(
        (r) => r.residencyStatus !== 'Đã chuyển đi' && r.identityNumberMasked === masked,
      )
    ) {
      // AGENTS.md: Lỗi trùng không được chứa số giấy tờ!
      return {
        ok: false,
        error:
          'Số giấy tờ định danh bị trùng với một nhân khẩu đang cư trú. Vui lòng đối chiếu hồ sơ gốc.',
      };
    }
    const nextResident: ResidentMember = {
      id: residents.length + 10,
      householdId: input.householdId,
      fullName: input.fullName.trim(),
      identityNumberMasked: masked,
      dateOfBirth: input.dateOfBirth || null,
      relationshipToHead: input.relationshipToHead.trim() || 'Thành viên',
      residencyStatus: input.residencyStatus,
    };
    setResidents((prev) => [...prev, nextResident]);
    if (input.residencyStatus !== 'Đã chuyển đi') {
      setHouseholds((prev) =>
        prev.map((h) =>
          h.id === input.householdId ? { ...h, currentResidents: (h.currentResidents ?? 0) + 1 } : h,
        ),
      );
    }
    return { ok: true };
  };

  const recordMoveOutDemo = (residentId: number, effectiveDate: string, reason: string) => {
    const target = residents.find((r) => r.id === residentId);
    if (!target) return;
    setResidents((prev) =>
      prev.map((r) => (r.id === residentId ? { ...r, residencyStatus: 'Đã chuyển đi' } : r)),
    );
    setHouseholds((prev) =>
      prev.map((h) =>
        h.id === target.householdId
          ? { ...h, currentResidents: Math.max(0, (h.currentResidents ?? 0) - 1) }
          : h,
      ),
    );
    setResidencyChanges((prev) => [
      {
        id: prev.length + 10,
        residentId: target.id,
        householdId: target.householdId,
        changeType: 'CHUYEN_DI',
        effectiveDate,
        endDateAssumed: null,
        reason,
        status: 'APPROVED',
        recordedBy: 1,
        approvedByAssumed: 1,
        approvedAtAssumed: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const submitAbsenceDemo: AppStateValue['submitAbsenceDemo'] = async (input) => {
    if (mode === 'api') {
      try { await createDeclaration({ residentId: input.residentId, effectiveDate: input.effectiveDate, ...(input.endDateAssumed ? { endDate: input.endDateAssumed } : {}), reason: input.reason }); await refreshAbsenceCount(); }
      catch (err) { handleCallFailure(err); throw err; }
      return;
    }
    const target = residents.find((r) => r.id === input.residentId);
    const householdId = target ? target.householdId : user?.householdId || 1;
    setResidencyChanges((prev) => [
      {
        id: prev.length + 10,
        residentId: input.residentId,
        householdId,
        changeType: 'TAM_VANG',
        effectiveDate: input.effectiveDate,
        endDateAssumed: input.endDateAssumed || null,
        reason: input.reason.trim(),
        status: 'PENDING',
        recordedBy: 3,
      },
      ...prev,
    ]);
  };

  const decideAbsenceDemo = async (
    changeId: number,
    decision: 'APPROVED' | 'REJECTED',
    rejectReason?: string,
  ) => {
    if (mode === 'api') {
      try { if (decision === 'APPROVED') await approveDeclaration(changeId); else await rejectDeclaration(changeId, rejectReason ?? ''); await refreshAbsenceCount(); }
      catch (err) { handleCallFailure(err); throw err; }
      return;
    }
    const targetChange = residencyChanges.find((c) => c.id === changeId);
    setResidencyChanges((prev) =>
      prev.map((c) =>
        c.id === changeId
          ? {
              ...c,
              status: decision,
              approvedByAssumed: 1,
              approvedAtAssumed: new Date().toISOString(),
              rejectReasonAssumed: decision === 'REJECTED' ? rejectReason || null : null,
            }
          : c,
      ),
    );
    if (decision === 'APPROVED' && targetChange) {
      setResidents((prev) =>
        prev.map((r) =>
          r.id === targetChange.residentId ? { ...r, residencyStatus: 'Tạm vắng' } : r,
        ),
      );
    }
  };

  const collectInvoiceCashDemo = (invoiceId: number, note?: string): PaymentTransaction | null => {
    const inv = invoices.find((i) => i.id === invoiceId);
    if (!inv || inv.status === 'DA_DONG') return null;
    const tx: PaymentTransaction = {
      id: payments.length + 10,
      invoiceId: inv.id,
      apartmentCode: inv.apartmentCode,
      period: inv.period,
      amount: inv.remaining,
      paidAt: new Date().toISOString(),
      receivedBy: user?.fullName || 'Demo Kế Toán',
      note,
    };
    setInvoices((prev) =>
      prev.map((i) =>
        i.id === invoiceId ? { ...i, status: 'DA_DONG', paid: i.total, remaining: '0' } : i,
      ),
    );
    setPayments((prev) => [tx, ...prev]);
    return tx;
  };

  const publishVoluntaryCampaignDemo = (
    name: string,
    description: string,
    opensOn: string,
    closesOn: string,
  ) => {
    setVoluntaryCampaigns((prev) => [
      {
        id: prev.length + 10,
        name: name.trim(),
        description: description.trim(),
        status: 'PUBLISHED',
        opensOn,
        closesOn,
        note: 'Tự nguyện, không tính vào công nợ',
        contributionsCount: 0,
        totalCollectedDisplay: '0',
      },
      ...prev,
    ]);
  };

  const value = useMemo<AppStateValue>(
    () => ({
      mode,
      setMode,
      backendReachable,
      authLoading,
      user,
      returnToPath,
      voluntaryExitState,
      sessionExpiredBanner,
      clearSessionExpiredBanner: () => setSessionExpiredBanner(false),
      forcedUiState,
      setForcedUiState,
      qaDrawerOpen,
      setQaDrawerOpen,
      absenceDraft,
      setAbsenceDraft,
      feedbackDraft,
      setFeedbackDraft,
      visitorDraft,
      setVisitorDraft,
      login,
      loginDemoAs,
      logout,
      triggerSessionExpired,
      completePasswordChangeDemo,
      households,
      residents,
      accounts,
      residencyChanges,
      invoices,
      payments,
      voluntaryCampaigns,
      collectionRate,
      provisionAccount,
      dataLoadError,
      householdListError,
      householdsLoading: mode === 'api' && user?.role === 'ADMIN' && (householdsLoadedFor !== user.username || householdsReloading),
      residentDataLoading,
      absenceCount,
      refreshAbsenceCount,
      handleCallFailure,
      reloadHouseholds,
      loadHouseholdDetail,
      saveHousehold,
      addResident,
      recordMoveOut,
      manageAccount,
      disableAccountDemo,
      unlockAccountDemo,
      saveHouseholdDemo,
      addResidentDemo,
      recordMoveOutDemo,
      submitAbsenceDemo,
      decideAbsenceDemo,
      collectInvoiceCashDemo,
      publishVoluntaryCampaignDemo,
    }),
    [
      mode,
      backendReachable,
      authLoading,
      user,
      returnToPath,
      voluntaryExitState,
      sessionExpiredBanner,
      forcedUiState,
      qaDrawerOpen,
      absenceDraft,
      feedbackDraft,
      visitorDraft,
      households,
      residents,
      accounts,
      residencyChanges,
      invoices,
      payments,
      voluntaryCampaigns,
      collectionRate,
      absenceCount,
      dataLoadError,
      householdListError,
      householdsLoadedFor,
      householdsReloading,
      residentDataLoading,
    ],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used inside AppStateProvider');
  }
  return ctx;
}
