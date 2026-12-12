import React from 'react';
import { Link } from 'react-router-dom';
import { useAppState } from '../../state/AppStateContext';
import { formatAreaM2, formatBusinessDate } from '../../lib/format';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ContractBadge } from '../../components/Badge';
import { ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { ResidencyBadge } from '../../components/ResidencyBadge';

/** M-30 — Hộ gia đình của tôi (chỉ xem; CCCD che 4 số cuối, không hiện SĐT — Q3). */
export function MyHouseholdPage(): React.ReactElement {
  const { user, households, residents, mode, forcedUiState, setForcedUiState } = useAppState();
  const household = households.find((h) => h.id === user?.householdId);
  const members =
    forcedUiState === 'empty'
      ? []
      : residents.filter((r) => r.householdId === user?.householdId && r.residencyStatus !== 'Đã chuyển đi');

  const header = (
    <ScreenHeader
      screenCode="M-30"
      title="Hộ gia đình của tôi"
      description={
        household
          ? `Căn ${household.apartmentCode} · ${formatAreaM2(household.areaM2)} · Mã hộ ${household.householdCode}`
          : undefined
      }
      contract={mode === 'api' ? 'api-live' : 'db-ready'}
      tierLabel="Mức A"
      actions={
        mode === 'api' ? (
          <Link className="btn btn-secondary" to="/resident/feedback">
            Phản ánh của tôi
          </Link>
        ) : undefined
      }
    />
  );

  if (forcedUiState === 'loading') {
    return (
      <>
        {header}
        <SkeletonRows rows={4} />
      </>
    );
  }
  if (forcedUiState === 'error') {
    return (
      <>
        {header}
        <ErrorRetryPanel onRetry={() => setForcedUiState('normal')} />
      </>
    );
  }

  return (
    <>
      {header}
      <div className="resident-split">
        <section className="surface-box" aria-labelledby="members-title">
          <div className="box-toolbar">
            <h2 id="members-title" className="box-title">
              Thành viên đang cư trú ({members.length})
            </h2>
            <span className="field-hint">
              Số giấy tờ che còn 4 số cuối; không hiển thị số điện thoại <ContractBadge kind="pending-rule" />
            </span>
          </div>
          {members.length === 0 ? (
            <div className="state-panel">
              <h3>Chưa có thành viên nào được ghi nhận</h3>
              <p>Hồ sơ nhân khẩu của hộ chưa được Ban quản trị nhập. Liên hệ Văn phòng Ban quản lý.</p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Họ tên</th>
                    <th scope="col">Quan hệ với chủ hộ</th>
                    <th scope="col">
                      Ngày sinh
                    </th>
                    <th scope="col">
                      Số giấy tờ
                    </th>
                    <th scope="col">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <strong>{m.fullName}</strong>
                      </td>
                      <td>{m.relationshipToHead}</td>
                      <td className="tabular">{formatBusinessDate(m.dateOfBirth)}</td>
                      <td className="tabular">{m.identityNumberMasked ?? 'Chưa có'}</td>
                      <td>
                        <ResidencyBadge status={m.residencyStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        {household && (
          <section className="surface-box" aria-labelledby="resident-apartment-title">
            <div className="box-toolbar">
              <h2 id="resident-apartment-title" className="box-title">Thông tin căn hộ</h2>
            </div>
            <div className="surface-box-pad">
              <dl className="resident-facts detail-dl">
                <div><dt>Mã hộ</dt><dd>{household.householdCode}</dd></div>
                <div><dt>Căn hộ</dt><dd>{household.apartmentCode}</dd></div>
                <div><dt>Diện tích</dt><dd>{formatAreaM2(household.areaM2)}</dd></div>
                <div><dt>Địa chỉ</dt><dd>{household.address}</dd></div>
              </dl>
            </div>
          </section>
        )}
      </div>
      <p className="screen-desc">Thiếu ai hoặc thông tin chưa đúng? Liên hệ Ban quản trị để cập nhật hồ sơ.</p>
    </>
  );
}
