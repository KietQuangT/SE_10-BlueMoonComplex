import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiHttpError } from '../../api/client';
import {
  clearPendingV223Command,
  fetchCurrentPaymentRequest,
  isUnknownWriteOutcome,
  loadPendingV223Command,
  markResidentHadRequest,
  PaymentRequestActorChangedError,
  savePendingV223Command,
  sendPendingResidentCommand,
  type PendingV223Command,
  type ResidentPaymentRequest,
} from '../../api/paymentRequests';
import { useAppState } from '../../state/AppStateContext';

export interface ResidentCommandResult {
  ok: boolean;
  reconciledCurrent?: ResidentPaymentRequest | null;
  response?: ResidentPaymentRequest;
  reconcileMissing?: boolean;
  unknownOutcome?: boolean;
  error?: string;
  errorCode?: string;
}

function safeLoadResidentPending(actor: string, householdId: number | null): PendingV223Command | null {
  try {
    return loadPendingV223Command('resident', actor, householdId);
  } catch {
    return null;
  }
}

export function useResidentPaymentCommand() {
  const { user, handleCallFailure } = useAppState();
  const actor = user?.username ?? '';
  const householdId = user?.householdId ?? null;

  const actorRef = useRef(actor);
  actorRef.current = actor;
  const householdRef = useRef(householdId);
  householdRef.current = householdId;
  const failureRef = useRef(handleCallFailure);
  failureRef.current = handleCallFailure;

  const [pending, setPending] = useState<PendingV223Command | null>(() => {
    try {
      return actor && householdId != null ? loadPendingV223Command('resident', actor, householdId) : null;
    } catch {
      return null;
    }
  });
  const [storageError, setStorageError] = useState(() => {
    try {
      if (actor && householdId != null) loadPendingV223Command('resident', actor, householdId);
      return '';
    } catch (err) {
      return err instanceof Error
        ? err.message
        : 'Không đọc được thao tác đang chờ đối soát.';
    }
  });
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const previousActorRef = useRef(actor);
  const previousHouseholdRef = useRef(householdId);
  const tokenRef = useRef<symbol | null>(null);

  useEffect(() => {
    if (previousActorRef.current === actor && previousHouseholdRef.current === householdId) {
      return;
    }
    previousActorRef.current = actor;
    previousHouseholdRef.current = householdId;
    tokenRef.current = null;
    busyRef.current = false;
    setBusy(false);
    try {
      setPending(actor && householdId != null ? loadPendingV223Command('resident', actor, householdId) : null);
      setStorageError('');
    } catch (err) {
      setPending(null);
      setStorageError(
        err instanceof Error
          ? err.message
          : 'Không đọc được thao tác đang chờ đối soát.',
      );
    }
  }, [actor, householdId]);

  const execute = useCallback(
    async (command: PendingV223Command, fresh: boolean): Promise<ResidentCommandResult> => {
      const currentActor = actorRef.current;
      const currentHousehold = householdRef.current;
      if (!currentActor || currentHousehold == null || busyRef.current || storageError) {
        return { ok: false, error: storageError || 'Chưa sẵn sàng gửi yêu cầu.' };
      }

      const token = Symbol('v223-resident-cmd');
      tokenRef.current = token;
      busyRef.current = true;
      setBusy(true);

      try {
        if (fresh) {
          savePendingV223Command('resident', currentActor, command, currentHousehold);
          setPending(command);
        }

        const response = await sendPendingResidentCommand(command, currentActor, currentHousehold);
        try {
          clearPendingV223Command('resident', currentActor, currentHousehold);
        } catch {
          if (actorRef.current === currentActor && householdRef.current === currentHousehold) {
            setStorageError('Không xóa được thao tác đã đối soát khỏi bộ nhớ phiên.');
          }
        }
        if (actorRef.current !== currentActor || householdRef.current !== currentHousehold) {
          return { ok: false };
        }
        setPending(null);

        if (command.kind === 'create') {
          markResidentHadRequest(currentActor, currentHousehold);
          try {
            const current = await fetchCurrentPaymentRequest();
            if (actorRef.current !== currentActor || householdRef.current !== currentHousehold) {
              return { ok: false };
            }
            return { ok: true, response, reconciledCurrent: current };
          } catch (reconcileErr) {
            if (actorRef.current !== currentActor || householdRef.current !== currentHousehold) {
              return { ok: false };
            }
            if (
              reconcileErr instanceof ApiHttpError &&
              reconcileErr.problem.status === 404 &&
              reconcileErr.problem.code === 'PAYMENT_REQUEST_NOT_FOUND'
            ) {
              return {
                ok: true,
                response,
                reconciledCurrent: null,
                reconcileMissing: true,
              };
            }
            if (reconcileErr instanceof ApiHttpError && reconcileErr.problem.status === 401) {
              failureRef.current(reconcileErr);
            }
            return {
              ok: false,
              response,
              errorCode: reconcileErr instanceof ApiHttpError ? reconcileErr.problem.code : undefined,
              error:
                'Đã gửi yêu cầu nhưng chưa thể xác minh trạng thái hiện tại. Hãy tải lại để kiểm tra.',
            };
          }
        }

        // Cancel succeeded: reconcile with GET /current in case another household member created a replacement.
        try {
          const current = await fetchCurrentPaymentRequest();
          if (actorRef.current !== currentActor || householdRef.current !== currentHousehold) {
            return { ok: false };
          }
          return { ok: true, response, reconciledCurrent: current };
        } catch (reconcileErr) {
          if (actorRef.current !== currentActor || householdRef.current !== currentHousehold) {
            return { ok: false };
          }
          if (
            reconcileErr instanceof ApiHttpError &&
            reconcileErr.problem.status === 404 &&
            reconcileErr.problem.code === 'PAYMENT_REQUEST_NOT_FOUND'
          ) {
            return { ok: true, response, reconciledCurrent: null };
          }
          if (reconcileErr instanceof ApiHttpError && reconcileErr.problem.status === 401) {
            failureRef.current(reconcileErr);
          }
          return {
            ok: false,
            response,
            errorCode: reconcileErr instanceof ApiHttpError ? reconcileErr.problem.code : undefined,
            error:
              'Đã hủy yêu cầu nhưng chưa thể xác minh trạng thái hiện tại. Hãy kiểm tra lại yêu cầu.',
          };
        }
      } catch (err) {
        if (actorRef.current !== currentActor || householdRef.current !== currentHousehold) {
          if (!isUnknownWriteOutcome(err)) {
            try {
              clearPendingV223Command('resident', currentActor, currentHousehold);
            } catch {
              // Keep pending command for safe replay
            }
          }
          return { ok: false };
        }

        if (fresh && !safeLoadResidentPending(currentActor, currentHousehold)) {
          const msg =
            'Không lưu được thao tác chờ trên trình duyệt. Kiểm tra bộ nhớ phiên trước khi thử lại.';
          setStorageError(msg);
          return { ok: false, error: msg };
        }

        if (err instanceof PaymentRequestActorChangedError) {
          if (fresh) {
            try {
              clearPendingV223Command('resident', currentActor, currentHousehold);
            } catch {
              // Ignore cleanup error for aborted fresh command
            }
            setPending(null);
          }
          return {
            ok: false,
            error:
              'Tài khoản hoặc hộ đang đăng nhập đã thay đổi. Không thực hiện lại thao tác cho phiên khác.',
          };
        }

        if (isUnknownWriteOutcome(err)) {
          setPending(command);
          if (err instanceof ApiHttpError && err.problem.status === 401) {
            failureRef.current(err);
          }
          return {
            ok: false,
            unknownOutcome: true,
            errorCode: err instanceof ApiHttpError ? err.problem.code : undefined,
            error:
              'Chưa xác định được kết quả giao dịch. Hãy thử gửi lại đúng thao tác này để đối soát trước khi tạo thao tác mới.',
          };
        }

        try {
          clearPendingV223Command('resident', currentActor, currentHousehold);
          setPending(null);
        } catch {
          setStorageError('Không xóa được thao tác đã đối soát khỏi bộ nhớ phiên.');
        }

        const code = err instanceof ApiHttpError ? err.problem.code : undefined;
        const message =
          code === 'IDEMPOTENCY_CONFLICT'
            ? 'Thao tác trùng mã định danh nhưng khác nội dung. Hãy tải lại và kiểm tra yêu cầu hiện tại trước khi thử lại.'
            : failureRef.current(err);
        return { ok: false, error: message, errorCode: code };
      } finally {
        if (tokenRef.current === token) {
          tokenRef.current = null;
          busyRef.current = false;
          setBusy(false);
        }
      }
    },
    [storageError],
  );

  return {
    pending,
    storageError,
    busy,
    execute,
  };
}
