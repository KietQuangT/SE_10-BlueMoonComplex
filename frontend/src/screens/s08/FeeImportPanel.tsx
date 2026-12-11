import { useEffect, useState } from 'react';
import { ApiHttpError } from '../../api/client';
import { listFeeImports, markNotCollected, uploadFeeImport, type FeeImport, type ImportService } from '../../api/feeImports';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAppState } from '../../state/AppStateContext';

export const SERVICE_LABEL: Record<ImportService, string> = { ELECTRICITY: 'Điện', WATER: 'Nước', INTERNET: 'Internet' };
const SERVICES = Object.keys(SERVICE_LABEL) as ImportService[];
const CSV_HEADER = 'household_code,period,service,amount';
// Riêng cho dòng CSV: import nhận số 0, khác câu INVALID_AMOUNT chung trong api/errors.ts.
const LINE_ERROR: Record<string, string> = {
  COLUMN_COUNT: 'Sai số cột hoặc có dấu nháy',
  FORMULA: 'Ô bắt đầu bằng ký tự công thức',
  UNKNOWN_HOUSEHOLD: 'Không tìm thấy mã hộ',
  HOUSEHOLD_NOT_ACTIVE: 'Hộ không còn hoạt động',
  DUPLICATE_HOUSEHOLD: 'Hộ bị lặp',
  PERIOD_MISMATCH: 'Kỳ không khớp kỳ thu',
  SERVICE_MISMATCH: 'Dịch vụ không khớp ô tải lên',
  INVALID_AMOUNT: 'Số tiền phải là số nguyên từ 0 đến 9999999999',
};
const UNREADABLE = `Tệp không đọc được. Kiểm tra UTF-8, dòng tiêu đề ${CSV_HEADER} và có ít nhất một dòng dữ liệu.`;

interface Props {
  periodId: number;
  canWrite: boolean;
  pending: boolean;
  missing: { service: string; householdCodes: string[] }[];
  generation: number;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onChanged: () => void;
  onAuthError: (error: unknown) => void;
}

export function FeeImportPanel({ periodId, canWrite, pending, missing, generation, busy, onBusy, onChanged, onAuthError }: Props) {
  const { handleCallFailure } = useAppState();
  const [imports, setImports] = useState<FeeImport[]>([]);
  const [files, setFiles] = useState<Partial<Record<ImportService, File>>>({});
  const [inputKeys, setInputKeys] = useState<Partial<Record<ImportService, number>>>({});
  const [retry, setRetry] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [confirm, setConfirm] = useState<{ service: ImportService; kind: 'replace' | 'skip' } | null>(null);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const [lines, setLines] = useState<{ line: number; code: string }[]>([]);

  const fail = (e: unknown) => {
    const problem = e instanceof ApiHttpError ? e.problem : null;
    if (problem?.status === 401) { onAuthError(e); return; }
    if (problem?.code === 'IMPORT_INVALID') {
      setLines(problem.errors ?? []);
      setError(problem.errors?.length ? 'Tệp có lỗi, chưa nhập dòng nào.' : UNREADABLE);
      return;
    }
    setError(handleCallFailure(e));
  };

  useEffect(() => {
    let live = true;
    setLoadFailed(false);
    setImports([]);
    listFeeImports(periodId).then((v) => { if (live) setImports(v); }).catch((e: unknown) => { if (live) { setImports([]); setLoadFailed(true); fail(e); } });
    return () => { live = false; };
    // fail đổi theo mỗi lần render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodId, generation, retry]);

  const run = async (service: ImportService, kind: 'upload' | 'skip') => {
    const file = files[service];
    if (busy || (kind === 'upload' && !file)) return;
    onBusy(true); setConfirm(null); setSuccess(''); setError(''); setLines([]);
    try {
      if (kind === 'upload') {
        const result = await uploadFeeImport(periodId, service, file!);
        setSuccess(`Đã nhập ${result.rowCount} dòng ${SERVICE_LABEL[service]}.`);
      } else {
        await markNotCollected(periodId, service);
        setSuccess(`Đã đánh dấu ${SERVICE_LABEL[service]} không thu kỳ này.`);
      }
      onChanged();
    } catch (e) {
      fail(e);
    } finally {
      // Chọn lại tệp sau mỗi lần gửi: trình duyệt từ chối đọc File đã bị sửa trên đĩa.
      setFiles((f) => ({ ...f, [service]: undefined }));
      setInputKeys((k) => ({ ...k, [service]: (k[service] ?? 0) + 1 }));
      onBusy(false);
    }
  };

  return <section aria-labelledby="fee-import-title">
    <h3 id="fee-import-title" className="box-title">Điện, nước, internet</h3>
    {canWrite && <p className="field-hint">Mỗi tệp CSV một dịch vụ, dòng đầu là <code>{CSV_HEADER}</code>. Hộ không dùng vẫn cần một dòng số tiền 0.</p>}
    {canWrite && pending && <p className="notice-box notice-warning">Nhập lại khi đang chờ duyệt sẽ chặn phát hành; cần rút và trình lại.</p>}
    {success && <p className="banner banner-success" role="status">{success}</p>}
    {error && <div className="banner banner-error" role="alert">
      <p>{error}</p>
      {lines.length > 0 && <ul>{lines.map((l, i) => <li key={i}>Dòng {l.line}: {LINE_ERROR[l.code] ?? 'Dòng không hợp lệ'}</li>)}</ul>}
    </div>}
    {loadFailed && <div className="s08-actions"><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setError(''); setRetry((n) => n + 1); }}>Tải lại trạng thái import</button></div>}
    <div className="s08-billing-items">{SERVICES.map((service) => {
      const label = SERVICE_LABEL[service];
      const state = imports.find((i) => i.service === service);
      const households = missing.find((m) => m.service === service)?.householdCodes ?? [];
      return <div key={service} role="group" aria-label={label}>
        <h4 className="box-title">{label}</h4>
        <p className="field-hint">{!state ? (loadFailed ? 'Chưa tải được trạng thái' : 'Đang tải…') : state.mode === 'IMPORTED' ? `Đã nhập ${state.rowCount} dòng` : state.mode === 'NOT_COLLECTED' ? 'Kỳ này không thu' : 'Chưa nhập'}</p>
        {canWrite && state?.mode === 'NOT_COLLECTED' && <p className="field-hint">Bấm nhầm? Tải lại tệp CSV để bỏ đánh dấu.</p>}
        {households.length > 0 && <details><summary>Còn thiếu {households.length} hộ</summary><p className="field-hint">{households.join(', ')}</p></details>}
        {canWrite && <>
          <label className="form-field">Tệp CSV {label}<input key={inputKeys[service] ?? 0} className="input" type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; setFiles((f) => ({ ...f, [service]: file })); }} /></label>
          <div className="s08-actions">
            <button type="button" className="btn btn-primary" disabled={busy || !state || !files[service]} onClick={() => { if (state?.mode === 'IMPORTED') setConfirm({ service, kind: 'replace' }); else void run(service, 'upload'); }}>Tải lên</button>
            <button type="button" className="btn btn-secondary" disabled={busy || !state || state.mode === 'NOT_COLLECTED'} onClick={() => setConfirm({ service, kind: 'skip' })}>Không thu kỳ này</button>
          </div>
        </>}
      </div>;
    })}</div>
    <ConfirmDialog
      open={!!confirm}
      title={confirm ? `${confirm.kind === 'skip' ? 'Không thu' : 'Nhập đè'} ${SERVICE_LABEL[confirm.service]} kỳ này` : ''}
      consequence={confirm?.kind === 'skip' ? 'Số tiền đã nhập của dịch vụ này (nếu có) sẽ bị xóa và không khôi phục được. Muốn thu lại thì tải lại tệp CSV.' : 'Tệp mới thay toàn bộ số tiền đã nhập của dịch vụ này.'}
      confirmLabel={confirm?.kind === 'skip' ? 'Xác nhận không thu' : 'Nhập đè'}
      busy={busy}
      onCancel={() => setConfirm(null)}
      onConfirm={() => { if (confirm) void run(confirm.service, confirm.kind === 'skip' ? 'skip' : 'upload'); }}
    />
  </section>;
}
