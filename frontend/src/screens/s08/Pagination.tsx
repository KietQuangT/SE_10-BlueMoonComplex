export function Pagination({ page, size, total, onPage, label }: { page: number; size: number; total: number; onPage: (page: number) => void; label: string }) {
  const last = Math.max(1, Math.ceil(total / size));
  const numbers = Array.from({ length: last }, (_, i) => i + 1).filter((n) => last <= 7 || n === 1 || n === last || Math.abs(n - page) <= 1);
  return <nav className="bill-pager" aria-label={label}>
    <small aria-live="polite">{total ? `${(page - 1) * size + 1}–${Math.min(page * size, total)}` : '0'} / {total} hộ</small>
    <div className="bill-pages">
      <button type="button" className="btn btn-secondary btn-sm" aria-label="Trang trước" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹</button>
      {numbers.map((n, i) => <span key={n}>
        {i > 0 && n - numbers[i - 1] > 1 && <small>… </small>}
        <button type="button" className="btn btn-secondary btn-sm" aria-label={`Trang ${n}`} aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>{n}</button>
      </span>)}
      <button type="button" className="btn btn-secondary btn-sm" aria-label="Trang sau" disabled={page >= last} onClick={() => onPage(page + 1)}>›</button>
    </div>
  </nav>;
}
