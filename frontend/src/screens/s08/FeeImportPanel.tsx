import { useEffect, useState } from 'react';
import { ApiHttpError } from '../../api/client';
import { listFeeImports, markNotCollected, uploadFeeImport, type FeeImport, type ImportService } from '../../api/feeImports';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormDialog } from '../../components/FormDialog';
import { useAppState } from '../../state/AppStateContext';

export const SERVICE_LABEL: Record<ImportService, string> = { ELECTRICITY: 'Điện', WATER: 'Nước', INTERNET: 'Internet' };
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
  periodCode: string;
  service: ImportService;
  canWrite: boolean;
  pending: boolean;
  dirty: boolean;
  missing: string[];
  generation: number;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onChanged: () => void;
  onAuthError: (error: unknown) => void;
}

export function FeeImportPanel({ periodId, periodCode, service, canWrite, pending, dirty, missing, generation, busy, onBusy, onChanged, onAuthError }: Props) {
  const { handleCallFailure } = useAppState();
  const [imports, setImports] = useState<FeeImport[]>([]);
  const [file, setFile] = useState<File | undefined>();
  const [retry, setRetry] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [dialog, setDialog] = useState<'upload' | 'skip' | null>(null);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const [lines, setLines] = useState<{ line: number; code: string }[]>([]);
  const label = SERVICE_LABEL[service];
  const state = imports.find((i) => i.service === service);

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

  const run = async (kind: 'upload' | 'skip') => {
    if (busy) return;
    if (kind === 'upload' && !file) { setError('Chọn tệp CSV.'); return; }
    onBusy(true); setDialog(null); setSuccess(''); setError(''); setLines([]);
    try {
      if (kind === 'upload') {
        const result = await uploadFeeImport(periodId, service, file!);
        setSuccess(`Đã nhập ${result.rowCount} dòng ${label}.`);
      } else {
        await markNotCollected(periodId, service);
        setSuccess(`Đã đánh dấu ${label} không thu kỳ này.`);
      }
      onChanged();
    } catch (e) {
      fail(e);
    } finally {
      // Chọn lại tệp sau mỗi lần gửi: trình duyệt từ chối đọc File đã bị sửa trên đĩa.
      setFile(undefined);
      onBusy(false);
    }
  };

  return <div role="group" aria-label={label} className="bill-import">
    <div className="bill-import-bar">
      <p>
        <span className={`bill-status ${state?.mode === 'IMPORTED' ? 'good' : state?.mode ? '' : 'warn'}`}>{!state ? (loadFailed ? 'Chưa tải được trạng thái' : 'Đang tải…') : state.mode === 'IMPORTED' ? `Đã nhập ${state.rowCount} dòng` : state.mode === 'NOT_COLLECTED' ? 'Kỳ này không thu' : 'Chưa nhập'}</span>
      </p>
      {canWrite && <div className="s08-actions">
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !state} onClick={() => { setError(''); setLines([]); setFile(undefined); setDialog('upload'); }}>Tải CSV</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !state || state.mode === 'NOT_COLLECTED'} onClick={() => setDialog('skip')}>Không thu kỳ này</button>
      </div>}
      {loadFailed && <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => { setError(''); setRetry((n) => n + 1); }}>Tải lại trạng thái import</button>}
    </div>
    {canWrite && pending && <p className="notice-box notice-warning">Nhập lại khi đang chờ duyệt sẽ chặn phát hành; cần rút và trình lại.</p>}
    {canWrite && state?.mode === 'NOT_COLLECTED' && <p className="field-hint">Bấm nhầm? Tải lại tệp CSV để bỏ đánh dấu.</p>}
    {missing.length > 0 && <details><summary>Còn thiếu {missing.length} hộ</summary><p className="field-hint">{missing.join(', ')}</p></details>}
    {success && <p className="banner banner-success" role="status">{success}</p>}
    {error && !dialog && <div className="banner banner-error" role="alert">
      <p>{error}</p>
      {lines.length > 0 && <ul>{lines.map((l, i) => <li key={i}>Dòng {l.line}: {LINE_ERROR[l.code] ?? 'Dòng không hợp lệ'}</li>)}</ul>}
    </div>}
    <FormDialog open={dialog === 'upload'} title={`Tải CSV · ${label}`} submitLabel="Nhập dữ liệu" busy={busy}
      description={`Tệp mới thay toàn bộ số tiền, hộ đã bỏ tick và lý do của dịch vụ này, và được ghi ngay.${dirty ? ' Các chỉnh sửa chưa lưu trên màn này sẽ mất.' : ''}`}
      onCancel={() => { setDialog(null); setError(''); }} onSubmit={(e) => { e.preventDefault(); void run('upload'); }}>
      <label className="form-field">Tệp CSV {label}<input className="input" type="file" accept=".csv,text/csv" onChange={(e) => { setError(''); setFile(e.target.files?.[0]); }} /></label>
      <p className="field-hint">Dòng đầu là <code>{CSV_HEADER}</code>, dịch vụ <code>{service}</code>, kỳ <code>{periodCode}</code>. Hộ không dùng vẫn cần một dòng số tiền 0.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
    </FormDialog>
    <ConfirmDialog
      open={dialog === 'skip'}
      title={`Không thu ${label} kỳ này`}
      consequence={`Số tiền, hộ đã bỏ tick và lý do của dịch vụ này (nếu có) sẽ bị xóa và không khôi phục được. Muốn thu lại thì tải lại tệp CSV.${dirty ? ' Các chỉnh sửa chưa lưu trên màn này sẽ mất.' : ''}`}
      confirmLabel="Xác nhận không thu"
      busy={busy}
      onCancel={() => setDialog(null)}
      onConfirm={() => void run('skip')}
    />
  </div>;
}
