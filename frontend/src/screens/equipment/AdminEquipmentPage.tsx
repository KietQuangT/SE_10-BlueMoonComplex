import React, { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import {
  createEquipmentApi,
  equipmentErrorMessage,
  fetchAdminEquipmentCatalogue,
  isUncertainEquipmentOutcome,
  stopEquipmentApi,
  type EquipmentActor,
  type EquipmentDto,
} from '../../api/equipment';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormDialog } from '../../components/FormDialog';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { useAppState } from '../../state/AppStateContext';
import { codePointLength, sanitizeDisplayText, stripJavaSemantics } from './safeText';
import { useEquipmentCallFailure } from './useEquipmentCallFailure';
import './equipment.css';

export function AdminEquipmentPage(): React.ReactElement {
  const { user } = useAppState();
  const handleEquipmentFailure = useEquipmentCallFailure();

  const [items, setItems] = useState<EquipmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'warning'; text: string } | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [addBusy, setAddBusy] = useState(false);

  const [stopTarget, setStopTarget] = useState<EquipmentDto | null>(null);
  const [stopBusy, setStopBusy] = useState(false);

  const addGuardRef = useRef(false);
  const stopGuardRef = useRef(false);
  const fetchGenRef = useRef(0);
  const mountedRef = useRef(true);
  const noticeRef = useRef<HTMLDivElement>(null);
  const focusStopNoticeRef = useRef(false);

  const actor: EquipmentActor = useMemo(
    () => ({
      username: user?.username ?? '',
      role: 'ADMIN',
      householdId: null,
    }),
    [user?.username],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      fetchGenRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (stopTarget || !focusStopNoticeRef.current || !noticeRef.current) return;
    focusStopNoticeRef.current = false;
    noticeRef.current.focus();
  }, [stopTarget, notice]);

  const loadCatalogue = useCallback(async () => {
    const gen = ++fetchGenRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const list = await fetchAdminEquipmentCatalogue();
      if (!mountedRef.current || gen !== fetchGenRef.current) return;
      setItems(list);
    } catch (err) {
      if (!mountedRef.current || gen !== fetchGenRef.current) return;
      if (handleEquipmentFailure(err)) return;
      setLoadError(equipmentErrorMessage(err, 'catalogue'));
    } finally {
      if (mountedRef.current && gen === fetchGenRef.current) {
        setLoading(false);
      }
    }
  }, [handleEquipmentFailure]);

  useEffect(() => {
    void loadCatalogue();
  }, [loadCatalogue]);

  const handleOpenAdd = () => {
    setNameInput('');
    setNameError(null);
    setAddOpen(true);
  };

  const handleSubmitAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (addGuardRef.current) return;

    const stripped = stripJavaSemantics(nameInput);
    const len = codePointLength(stripped);
    if (len < 1 || len > 100) {
      setNameError('Nhập tên dụng cụ từ 1 đến 100 ký tự.');
      return;
    }

    addGuardRef.current = true;
    setAddBusy(true);
    setNameError(null);

    try {
      const created = await createEquipmentApi({ name: stripped }, actor);
      if (!mountedRef.current) return;
      setAddOpen(false);
      setNameInput('');
      setNotice({
        kind: 'success',
        text: `Đã thêm dụng cụ "${sanitizeDisplayText(created.name)}".`,
      });
      await loadCatalogue();
    } catch (err) {
      if (!mountedRef.current) return;
      if (handleEquipmentFailure(err)) return;

      if (isUncertainEquipmentOutcome(err)) {
        setAddOpen(false);
        setNotice({
          kind: 'warning',
          text: 'Chưa xác định được kết quả thêm dụng cụ. Danh mục đã được tải lại để bạn kiểm tra.',
        });
        await loadCatalogue();
        return;
      }

      const code = err instanceof ApiHttpError ? err.problem.code : undefined;
      if (code === 'EQUIPMENT_NAME_EXISTS' || code === 'VALIDATION') {
        setNameError(equipmentErrorMessage(err, 'catalogue'));
        return;
      }

      setAddOpen(false);
      setNotice({
        kind: 'error',
        text: equipmentErrorMessage(err, 'catalogue'),
      });
    } finally {
      addGuardRef.current = false;
      if (mountedRef.current) {
        setAddBusy(false);
      }
    }
  };

  const handleConfirmStop = async () => {
    if (!stopTarget || stopGuardRef.current) return;

    stopGuardRef.current = true;
    setStopBusy(true);

    try {
      const updated = await stopEquipmentApi(stopTarget.id, actor);
      if (!mountedRef.current) return;
      focusStopNoticeRef.current = true;
      setStopTarget(null);
      setNotice({
        kind: 'success',
        text: `Đã ngừng dụng cụ #${updated.id}. Các đơn đã có vẫn giữ nguyên.`,
      });
      await loadCatalogue();
    } catch (err) {
      if (!mountedRef.current) return;
      setStopTarget(null);
      if (handleEquipmentFailure(err)) return;
      focusStopNoticeRef.current = true;

      if (isUncertainEquipmentOutcome(err)) {
        setNotice({
          kind: 'warning',
          text: 'Chưa xác định được kết quả ngừng dụng cụ. Danh mục đã được tải lại để bạn kiểm tra.',
        });
        await loadCatalogue();
        return;
      }

      const code = err instanceof ApiHttpError ? err.problem.code : undefined;
      setNotice({
        kind: code === 'EQUIPMENT_STOPPED' ? 'warning' : 'error',
        text: equipmentErrorMessage(err, 'catalogue'),
      });
      if (code === 'EQUIPMENT_STOPPED' || code === 'EQUIPMENT_NOT_FOUND') {
        await loadCatalogue();
      }
    } finally {
      stopGuardRef.current = false;
      if (mountedRef.current) {
        setStopBusy(false);
      }
    }
  };

  const count = codePointLength(nameInput);

  return (
    <div className="eqp-page">
      <ScreenHeader
        screenCode="EQP-04"
        title="Mượn dụng cụ"
        description="Quản lý đơn mượn và danh mục dụng cụ dùng chung."
        contract="api-live"
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading || addBusy || stopBusy}
            onClick={() => void loadCatalogue()}
          >
            <Icon name="refresh" size={16} />
            Tải lại
          </button>
        }
      />

      <nav className="eqp-tabs" aria-label="Mục quản lý dụng cụ">
        <Link className="eqp-tab" to="/admin/equipment/bookings">
          Đơn mượn
        </Link>
        <Link className="eqp-tab active" to="/admin/equipment" aria-current="page">
          Danh mục dụng cụ
        </Link>
      </nav>

      {notice ? (
        <div
          ref={noticeRef}
          tabIndex={-1}
          className={`eqp-notice is-${notice.kind === 'success' ? 'success' : notice.kind === 'error' ? 'error' : 'info'}`}
          role={notice.kind === 'success' ? 'status' : 'alert'}
        >
          <strong>
            {notice.kind === 'success'
              ? 'Thành công'
              : notice.kind === 'error'
                ? 'Không thể thực hiện'
                : 'Cần kiểm tra lại'}
          </strong>
          <p>{notice.text}</p>
        </div>
      ) : null}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : loadError ? (
        <ErrorRetryPanel message={loadError} onRetry={() => void loadCatalogue()} />
      ) : items.length === 0 ? (
        <EmptyStatePanel
          title="Chưa có dụng cụ"
          description="Thêm dụng cụ để cư dân có thể đặt ca. Mỗi dòng tương ứng một chiếc dụng cụ."
          actionLabel="Thêm dụng cụ"
          onAction={handleOpenAdd}
        />
      ) : (
        <>
          <section className="eqp-panel eqp-table-wrap">
            <div className="eqp-section-head">
              <div>
                <h2>Danh mục dụng cụ</h2>
                <small>Mỗi dòng tương ứng một chiếc dụng cụ.</small>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={addBusy || stopBusy}
                onClick={handleOpenAdd}
              >
                <Icon name="plus" size={16} />
                Thêm dụng cụ
              </button>
            </div>
            <table className="eqp-table">
              <thead>
                <tr>
                  <th scope="col">Tên dụng cụ</th>
                  <th scope="col">Mã món</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td data-label="Tên dụng cụ">
                      <strong>
                        <bdi>{sanitizeDisplayText(item.name)}</bdi>
                      </strong>
                    </td>
                    <td data-label="Mã món" className="tabular">
                      #{item.id}
                    </td>
                    <td data-label="Trạng thái">
                      <span className={`eqp-status ${item.active ? 'is-active' : 'is-stopped'}`}>
                        {item.active ? 'Đang dùng' : 'Đã ngừng'}
                      </span>
                    </td>
                    <td data-label="Thao tác">
                      {item.active ? (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={stopBusy || addBusy}
                          onClick={() => setStopTarget(item)}
                        >
                          Ngừng
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <p className="eqp-footnote">
            Ngừng dụng cụ chỉ ngăn đặt ca mới. Các đơn đã có vẫn giữ nguyên.
          </p>
        </>
      )}

      <FormDialog
        open={addOpen}
        title="Thêm dụng cụ"
        description="Tên dụng cụ đang dùng không được trùng nhau."
        submitLabel="Thêm dụng cụ"
        busy={addBusy}
        onSubmit={(e) => void handleSubmitAdd(e)}
        onCancel={() => {
          if (!addBusy) setAddOpen(false);
        }}
      >
        <div className="field">
          <label className="field-label" htmlFor="eqp-create-name">
            Tên dụng cụ *
          </label>
          <input
            id="eqp-create-name"
            type="text"
            className="input"
            autoComplete="off"
            placeholder="Ví dụ: Máy khoan cầm tay"
            value={nameInput}
            onChange={(e) => {
              setNameInput(e.target.value);
              if (nameError) setNameError(null);
            }}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? 'eqp-create-name-err' : undefined}
          />
          <div className="eqp-field-meta">
            <span id="eqp-create-name-err" className="eqp-field-error" role={nameError ? 'alert' : undefined}>
              {nameError ?? ''}
            </span>
            <small className="text-secondary tabular">{count}/100</small>
          </div>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={stopTarget !== null}
        title="Ngừng sử dụng dụng cụ?"
        consequence="Dụng cụ không còn xuất hiện ở màn đặt ca. Các đơn đã có vẫn giữ nguyên. Không thể bật lại món này."
        confirmLabel="Xác nhận ngừng"
        confirmTone="danger"
        busy={stopBusy}
        onConfirm={() => void handleConfirmStop()}
        onCancel={() => {
          if (!stopBusy) setStopTarget(null);
        }}
      >
        {stopTarget ? (
          <div className="eqp-facts">
            <div className="eqp-fact-row">
              <span>Dụng cụ</span>
              <strong>
                <bdi>{sanitizeDisplayText(stopTarget.name)}</bdi>
              </strong>
            </div>
            <div className="eqp-fact-row">
              <span>Mã món</span>
              <strong className="tabular">#{stopTarget.id}</strong>
            </div>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
