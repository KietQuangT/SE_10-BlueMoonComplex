import React, { useEffect, useState } from 'react';
import { fetchAccountPage } from '../../api/client';
import { returnResident } from '../../api/residency';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Link, useParams } from 'react-router-dom';
import { useAppState } from '../../state/AppStateContext';
import { formatAreaM2, formatBusinessDate } from '../../lib/format';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ContractBadge, StatusBadge } from '../../components/Badge';
import { ChangeStatusBadge, ResidencyBadge, changeTypeLabel } from '../../components/ResidencyBadge';
import { Icon } from '../../components/Icon';
import { ErrorPage } from '../common/ErrorPage';
import { SHOW_DEV_TOOLS } from '../../lib/devTools';
import { VehicleRegistrySection } from '../vehicles/VehicleRegistrySection';

/** M-13 — Chi tiết hộ: thông tin, thành viên, lịch sử biến động, tài khoản gắn hộ (đề xuất). */
export function HouseholdDetailPage(): React.ReactElement {
  const { id } = useParams();
  const { households, residents, residencyChanges, accounts, user, mode, loadHouseholdDetail, handleCallFailure } = useAppState();
  const [returnId, setReturnId] = useState<number | null>(null);
  const [returnError, setReturnError] = useState('');
  const [returnBusy, setReturnBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'vehicles'>('overview');
  const [apiLinkedAccounts, setApiLinkedAccounts] = useState<typeof accounts>([]);
  useEffect(() => {
    setActiveTab('overview');
    if (mode === 'api' && id) {
      void loadHouseholdDetail(Number(id));
      let active = true;
      const controller = new AbortController();
      void (async () => {
        try {
          const hid = Number(id);
          const found: typeof accounts = [];
          let page = 0;
          let totalPages = 1;
          while (page < totalPages) {
            const res = await fetchAccountPage(page, controller.signal);
            if (!active) return;
            for (const a of res.content) {
              if (a.householdId === hid) {
                found.push({ ...a, email: a.email ?? '', householdCode: null });
              }
            }
            totalPages = res.totalPages;
            page += 1;
          }
          if (active) setApiLinkedAccounts(found);
        } catch {
          if (active) setApiLinkedAccounts([]);
        }
      })();
      return () => {
        active = false;
        controller.abort();
      };
    } else {
      setApiLinkedAccounts([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, id]);
  const household = households.find((h) => String(h.id) === id);
  if (!household) return <ErrorPage code={404} />;

  const members = residents.filter((r) => r.householdId === household.id && r.residencyStatus !== 'Đã chuyển đi');
  const history = residencyChanges.filter((c) => c.householdId === household.id);
  const linkedAccounts = mode === 'api' ? apiLinkedAccounts : accounts.filter((a) => a.householdId === household.id);
  const nameOf = (rid: number) => residents.find((r) => r.id === rid)?.fullName ?? 'Không rõ';

  return (
    <>
      <Link to="/admin/households" className="btn btn-ghost btn-sm back-link">
        <Icon name="arrow-left" size={16} />
        Về danh sách hộ
      </Link>
      <ScreenHeader
        screenCode="M-13"
        title={`Hộ ${household.householdCode} · Căn ${household.apartmentCode}`}
        description={household.address ? `${household.address} · Chung cư BlueMoon` : 'Chung cư BlueMoon'}
        contract={mode === 'api' ? 'api-live' : 'db-ready'}
        tierLabel="Mức B"
        actions={
          <>
            <Link to={`/admin/households/${household.id}/edit`} className="btn btn-secondary">
              Sửa thông tin hộ
            </Link>
            <Link to={`/admin/households/${household.id}/residents/new`} className="btn btn-primary">
              <Icon name="plus" size={16} />
              Thêm nhân khẩu
            </Link>
          </>
        }
      />

      {returnError && returnId == null && (
        <div className="banner banner-error" role="alert">
          <div className="banner-content">
            <Icon name="alert" />
            <span>{returnError}</span>
          </div>
        </div>
      )}

      <div className="v260-house-tabs" role="group" aria-label="Mục chi tiết hộ">
        <button
          type="button"
          className={activeTab === 'overview' ? 'active' : ''}
          aria-pressed={activeTab === 'overview'}
          onClick={() => setActiveTab('overview')}
        >
          Tổng quan hộ
        </button>
        <button
          type="button"
          className={activeTab === 'vehicles' ? 'active' : ''}
          aria-pressed={activeTab === 'vehicles'}
          onClick={() => setActiveTab('vehicles')}
        >
          Phương tiện
        </button>
      </div>

      {activeTab === 'vehicles' ? (
        mode === 'api' ? (
          <VehicleRegistrySection
            viewerRole="ADMIN"
            householdId={household.id}
            householdCode={household.householdCode}
            apartmentCode={household.apartmentCode}
            householdStatus={household.status}
            actor={user?.username ?? ''}
            onCallFailure={handleCallFailure}
          />
        ) : (
          <div className="surface-box">
            <div className="state-panel">
              <h3>Sổ phương tiện chỉ hoạt động ở chế độ máy chủ</h3>
              <p>Đăng nhập vào máy chủ để xem và quản lý phương tiện của hộ gia đình.</p>
            </div>
          </div>
        )
      ) : (
      <div className="split-layout">
        <div className="admin-detail-main">
          <section className="surface-box" aria-labelledby="members-heading">
            <div className="panel-head">
              <div className="panel-head-copy">
                <h2 id="members-heading" className="box-title">
                  Thành viên hiện tại ({members.length})
                </h2>
                <p>Gồm người đang tạm vắng.</p>
              </div>
              <div className="panel-head-actions">
                <Link to={`/admin/households/${household.id}/residents/new`} className="btn btn-secondary btn-sm">
                  <Icon name="plus" size={14} />
                  Thêm nhân khẩu
                </Link>
              </div>
            </div>
            {members.length === 0 ? (
              <div className="state-panel">
                <h3>Hộ chưa có nhân khẩu</h3>
                <p>Thêm nhân khẩu đầu tiên cho hộ này.</p>
                <Link to={`/admin/households/${household.id}/residents/new`} className="btn btn-primary">
                  Thêm nhân khẩu
                </Link>
              </div>
            ) : (
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Thành viên hiện tại">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th scope="col">Họ tên</th>
                      <th scope="col">Quan hệ với chủ hộ</th>
                      <th scope="col">Ngày sinh</th>
                      <th scope="col">Số giấy tờ</th>
                      <th scope="col">Trạng thái cư trú</th>
                      <th scope="col" className="align-right">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => (
                      <tr key={m.id}>
                        <td>
                          <strong>{m.fullName}</strong>
                        </td>
                        <td>{m.relationshipToHead || '—'}</td>
                        <td className="tabular">{formatBusinessDate(m.dateOfBirth)}</td>
                        <td className="tabular">{m.identityNumberMasked ?? 'Chưa có'}</td>
                        <td>
                          <ResidencyBadge status={m.residencyStatus} />
                        </td>
                        <td className="align-right">
                          <span className="row-actions">
                            {mode === 'api' && user?.role === 'ADMIN' && m.residencyStatus === 'Tạm vắng' && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setReturnError('');
                                  setReturnId(m.id);
                                }}
                              >
                                Đã quay lại
                              </button>
                            )}
                            <Link
                              to={`/admin/move-outs?household=${household.id}&resident=${m.id}`}
                              className="btn btn-ghost btn-sm"
                            >
                              Ghi nhận chuyển đi
                            </Link>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {SHOW_DEV_TOOLS && (
              <p className="field-hint admin-dev-hint">
                Số giấy tờ và số điện thoại mặc định che; quy tắc hiện đầy đủ theo vai trò chờ quyết định. Tập giá trị
                trạng thái cư trú chờ chốt.
              </p>
            )}
          </section>

          <section className="surface-box" aria-labelledby="history-heading">
            <div className="panel-head">
              <div className="panel-head-copy">
                <h2 id="history-heading" className="box-title">
                  Lịch sử biến động
                </h2>
              </div>
            </div>
            {history.length === 0 ? (
              <div className="state-panel">
                <h3>Chưa có biến động</h3>
                <p>Khai báo tạm vắng và chuyển đi của hộ sẽ được ghi tại đây.</p>
              </div>
            ) : (
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Lịch sử biến động">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th scope="col">Loại</th>
                      <th scope="col">Nhân khẩu</th>
                      <th scope="col">Ngày hiệu lực</th>
                      <th scope="col">Lý do</th>
                      <th scope="col">Đến ngày</th>
                      <th scope="col">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((c) => (
                      <tr key={c.id}>
                        <td>{changeTypeLabel(c.changeType)}</td>
                        <td>
                          <strong>{nameOf(c.residentId)}</strong>
                        </td>
                        <td className="tabular">{formatBusinessDate(c.effectiveDate)}</td>
                        <td className="admin-wrap-cell">
                          {c.reason || '—'}
                          {c.rejectReasonAssumed && (
                            <span className="reject-reason">Lý do từ chối: {c.rejectReasonAssumed}</span>
                          )}
                        </td>
                        <td className="tabular">{formatBusinessDate(c.endDateAssumed)}</td>
                        <td>
                          <ChangeStatusBadge status={c.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="admin-detail-side" aria-label="Thông tin căn hộ và tài khoản">
          <section className="surface-box" aria-labelledby="household-info-heading">
            <div className="panel-head">
              <div className="panel-head-copy">
                <h2 id="household-info-heading" className="box-title">
                  Thông tin căn hộ
                </h2>
              </div>
            </div>
            <div className="surface-box-pad">
              <dl className="detail-dl">
                <div>
                  <dt>Mã hộ</dt>
                  <dd className="tabular">{household.householdCode}</dd>
                </div>
                <div>
                  <dt>Căn hộ</dt>
                  <dd className="tabular">{household.apartmentCode}</dd>
                </div>
                <div>
                  <dt>Diện tích</dt>
                  <dd className="tabular">{formatAreaM2(household.areaM2)}</dd>
                </div>
                <div>
                  <dt>Trạng thái</dt>
                  <dd>
                    {household.status === 'ACTIVE' ? (
                      <StatusBadge tone="paid" label="Hoạt động" />
                    ) : (
                      <StatusBadge tone="neutral" label="Không hoạt động" />
                    )}
                  </dd>
                </div>
                <div className="detail-span-2">
                  <dt>Địa chỉ</dt>
                  <dd>{household.address || '—'}</dd>
                </div>
              </dl>
            </div>
          </section>

          <section className="surface-box" aria-labelledby="linked-accounts-heading">
            <div className="panel-head">
              <div className="panel-head-copy">
                <h2 id="linked-accounts-heading" className="box-title">
                  Tài khoản gắn với hộ
                </h2>
              </div>
              <ContractBadge kind="assumed" />
            </div>
            <div className="surface-box-pad">
              {linkedAccounts.length === 0 ? (
                <p className="screen-desc">Hộ chưa có tài khoản Cư dân.</p>
              ) : (
                <ul className="plain-list admin-account-list">
                  {linkedAccounts.map((a) => (
                    <li key={a.id} className="admin-account-item">
                      <div className="admin-account-meta">
                        <strong>{a.fullName}</strong>
                        <span className="tabular">{a.username}</span>
                      </div>
                      {a.status === 'ACTIVE' ? (
                        <StatusBadge tone="paid" label="Hoạt động" />
                      ) : (
                        <StatusBadge tone="neutral" label="Vô hiệu" />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="form-foot">
              <Link to="/admin/accounts" className="btn btn-ghost btn-sm">
                Mở danh sách tài khoản
              </Link>
            </div>
          </section>
        </aside>
      </div>
      )}
      <ConfirmDialog open={returnId != null} title={`Xác nhận ${members.find((m) => m.id === returnId)?.fullName ?? ''} đã quay lại?`} consequence="Trạng thái nhân khẩu chuyển sang Đang cư trú." confirmLabel="Đã quay lại" busy={returnBusy} onCancel={() => setReturnId(null)} onConfirm={() => { void (async () => {
        if (returnId == null) return;
        setReturnBusy(true); setReturnError('');
        try { await returnResident(returnId); await loadHouseholdDetail(household.id); setReturnId(null); }
        catch (err) { setReturnError(handleCallFailure(err)); await loadHouseholdDetail(household.id); }
        finally { setReturnBusy(false); }
      })(); }}>{returnError && <p className="field-error" role="alert">{returnError}</p>}</ConfirmDialog>
    </>
  );
}
