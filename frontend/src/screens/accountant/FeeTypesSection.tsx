import { useEffect, useState } from 'react';
import { createFeeType, fetchFeeRates, stopFeeType, type CustomMethod, type FeeRate, type FeeType } from '../../api/fees';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormDialog } from '../../components/FormDialog';
import { Icon } from '../../components/Icon';
import { formatMonthYear, formatVndDecimal } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';

const METHOD: Record<CustomMethod, string> = { PER_HOUSEHOLD: 'Cố định mỗi hộ', AREA: 'Đơn giá × diện tích', PER_MEMBER: 'Đơn giá × số thành viên' };
const EMPTY = { name: '', calculationMethod: 'PER_HOUSEHOLD' as CustomMethod, unitPrice: '' };
const month = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' }).format(new Date());

/** Đơn giá đang áp dụng: mức mới nhất đã tới hạn, chưa có thì mức sắp tới gần nhất. */
function currentRate(rates: FeeRate[]) {
  const sorted = [...rates].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  return sorted.filter((r) => r.effectiveFrom.slice(0, 7) <= month()).pop() ?? sorted[0];
}

export function FeeTypesSection({ types, canWrite, version, onChanged, onSetPrice }: { types: FeeType[]; canWrite: boolean; version: number; onChanged: () => void; onSetPrice: (type: FeeType) => void }) {
  const { handleCallFailure } = useAppState();
  const [form, setForm] = useState(EMPTY);
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<'create' | FeeType | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [rates, setRates] = useState<Record<number, FeeRate | undefined>>({});
  const custom = types.filter((t) => t.custom);
  const price = form.unitPrice.trim().replace(',', '.');
  const ids = custom.map((t) => t.id).join(',');

  useEffect(() => {
    let live = true;
    // Mỗi loại tự tạo đọc đơn giá riêng; lỗi thì ô đơn giá để trống, bảng đơn giá bên dưới vẫn đủ.
    void Promise.all(custom.map((t) => fetchFeeRates(String(t.id), 0, 50).then((p) => [t.id, currentRate(p.content)] as const).catch(() => [t.id, undefined] as const)))
      .then((pairs) => { if (live) setRates(Object.fromEntries(pairs)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, version]);

  const ask = (event: React.FormEvent) => {
    event.preventDefault();
    setSuccess('');
    if (!form.name.trim() || form.name.trim().length > 150) { setError('Nhập tên loại phí, tối đa 150 ký tự.'); return; }
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(price) || !/[1-9]/.test(price)) { setError('Đơn giá phải lớn hơn 0, tối đa 2 chữ số sau dấu phẩy.'); return; }
    setError('');
    setCreating(false);
    setConfirm('create');
  };

  const run = async () => {
    if (!confirm || busy) return;
    setBusy(true); setError('');
    try {
      if (confirm === 'create') {
        await createFeeType({ name: form.name.trim(), calculationMethod: form.calculationMethod, unitPrice: price });
        setSuccess(`Đã tạo loại phí ${form.name.trim()}.`);
        setForm(EMPTY);
      } else {
        await stopFeeType(confirm.id);
        setSuccess(`Đã ngừng loại phí ${confirm.name}.`);
      }
      onChanged();
    } catch (e) {
      setError(handleCallFailure(e));
      if (confirm === 'create') setCreating(true);
    } finally {
      setConfirm(null);
      setBusy(false);
    }
  };

  return <section className="bill-panel" aria-labelledby="fee-types-title">
    <div className="bill-panelhead">
      <div><h2 id="fee-types-title">Loại phí tự tạo</h2><small>Hiệu lực từ tháng tạo · Không sửa giá tháng hiện tại.</small></div>
      {canWrite && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => { setError(''); setSuccess(''); setCreating(true); }}><Icon name="plus" size={16} /> Tạo loại phí</button>}
    </div>
    {success && <p className="banner banner-success" role="status">{success}</p>}
    {error && !creating && <p className="banner banner-error" role="alert">{error}</p>}
    {custom.length === 0 ? <p className="bill-empty">Chưa có loại phí tự tạo.</p> : <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="fee-types-title">
      <table className="ledger-table">
        <thead><tr><th scope="col">Loại phí</th><th scope="col">Cách tính</th><th scope="col" className="align-right">Đơn giá</th><th scope="col">Hiệu lực</th><th scope="col">Trạng thái</th><th scope="col"><span className="sr-only">Hành động</span></th></tr></thead>
        <tbody>{custom.map((t) => {
          const rate = rates[t.id];
          return <tr key={t.id}>
            <td data-label="Loại phí"><strong>{t.name}</strong></td>
            <td data-label="Cách tính">{METHOD[t.calculationMethod as CustomMethod] ?? t.unit}</td>
            <td data-label="Đơn giá" className="align-right tabular">{rate ? formatVndDecimal(rate.unitPrice) : '—'}</td>
            <td data-label="Hiệu lực" className="tabular">{rate ? formatMonthYear(rate.effectiveFrom) : '—'}</td>
            <td data-label="Trạng thái"><span className={`bill-status ${t.stoppedAt ? '' : 'good'}`}>{t.stoppedAt ? 'Đã ngừng' : 'Hoạt động'}</span></td>
            <td data-label="Hành động">{canWrite && !t.stoppedAt && <div className="row-actions">
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy} aria-label={`Đặt giá sau cho ${t.name}`} onClick={() => onSetPrice(t)}>Đặt giá sau</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} aria-label={`Ngừng ${t.name}`} onClick={() => { setError(''); setSuccess(''); setConfirm(t); }}>Ngừng</button>
            </div>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    <p className="finance-table-note field-hint">Phí theo số thành viên tính cả người tạm vắng. Hộ không có thành viên không phát sinh dòng phí.</p>
    <FormDialog open={creating} title="Tạo loại phí" submitLabel="Tiếp tục" busy={busy} description="Loại phí mới có hiệu lực từ tháng này, kể cả kỳ tháng này chưa phát hành. Không muốn thu tháng này thì loại trừ hộ trong kỳ." onCancel={() => { setCreating(false); setError(''); }} onSubmit={ask}>
      <label className="form-field">Tên loại phí<input className="input" maxLength={150} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <label className="form-field">Cách tính<select className="select" value={form.calculationMethod} onChange={(e) => setForm({ ...form, calculationMethod: e.target.value as CustomMethod })}>{Object.entries(METHOD).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="form-field">Đơn giá mỗi tháng<input className="input" inputMode="decimal" value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} /></label>
      {error && <p className="field-error" role="alert">{error}</p>}
    </FormDialog>
    <ConfirmDialog
      open={!!confirm}
      title={confirm === 'create' ? `Tạo loại phí ${form.name.trim()}?` : `Ngừng loại phí ${confirm?.name ?? ''}?`}
      consequence={confirm === 'create' ? 'Áp dụng từ tháng này cho mọi hộ. Đơn giá tháng hiện tại không sửa hoặc xóa được.' : 'Các kỳ chưa phát hành không tính khoản này nữa; hóa đơn đã phát hành giữ nguyên. Không bật lại được.'}
      confirmLabel={confirm === 'create' ? 'Xác nhận tạo' : 'Xác nhận ngừng'}
      confirmTone={confirm === 'create' ? 'primary' : 'danger'}
      busy={busy}
      onCancel={() => { if (confirm === 'create') setCreating(true); setConfirm(null); }}
      onConfirm={() => void run()}
    />
  </section>;
}
