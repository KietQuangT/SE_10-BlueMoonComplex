import { formatBusinessDate } from '../../lib/format';
import { useState } from 'react';
import { ResidencyBadge } from '../../components/ResidencyBadge';
import { OpenQuestions, ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { SHOW_DEV_TOOLS } from '../../lib/devTools';
import { useAppState } from '../../state/AppStateContext';

export function ResidencyReportPage() {
  const { households, residents, forcedUiState } = useAppState();

  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedHousehold, setSelectedHousehold] = useState<string>('ALL');

  const filteredResidents = residents.filter((r) => {
    if (selectedStatus !== 'ALL' && r.residencyStatus !== selectedStatus) return false;
    if (selectedHousehold !== 'ALL' && String(r.householdId) !== selectedHousehold) return false;
    return true;
  });

  if (forcedUiState === 'loading') {
    return (
      <div className="wayfinding-page finance-page">
        <ScreenHeader
          screenCode="M-18"
          contract="assumed"
          tierLabel="Mức C"
          title="Báo cáo lưu trú"
          description="Kết xuất danh sách cư trú và nhân khẩu căn hộ theo định dạng bảng tính."
        />
        <SkeletonRows rows={5} />
      </div>
    );
  }

  if (forcedUiState === 'error') {
    return (
      <div className="wayfinding-page finance-page">
        <ScreenHeader
          screenCode="M-18"
          contract="assumed"
          tierLabel="Mức C"
          title="Báo cáo lưu trú"
          description="Kết xuất danh sách cư trú và nhân khẩu căn hộ theo định dạng bảng tính."
        />
        <ErrorRetryPanel onRetry={() => window.location.reload()} />
      </div>
    );
  }

  return (
    <div className="wayfinding-page finance-page">
      <ScreenHeader
          screenCode="M-18"
          contract="assumed"
          tierLabel="Mức C"
          title="Báo cáo lưu trú"
          description="Lọc và xem trước danh sách nhân khẩu cư trú tại chung cư BlueMoon."
          actions={<button
            disabled aria-describedby="residency-export-note"
            className="btn btn-primary"
          >
            <span>Tải tệp Excel</span>
          </button>}
        />

      {SHOW_DEV_TOOLS && (
        <div className="notice-box notice-warning mb-6">
          <p className="font-semibold">Lưu ý về mẫu chuẩn báo cáo pháp lý</p>
          <p className="text-sm mt-1">
            Hiện tại chưa có mẫu danh mục cột chính thức được cơ quan công an địa phương phê duyệt. Giao diện dưới đây hiển thị bản xem trước theo cấu trúc trường hiện có trong hệ thống và chưa cam kết đạt chuẩn pháp lý nhà nước.
          </p>
        </div>
      )}

      <p id="residency-export-note" className="field-hint mb-6">Tải tệp Excel chưa khả dụng. Bạn có thể lọc và xem danh sách bên dưới.</p>

      <section className="surface-box" aria-label="Xem trước danh sách cư trú">
        <div className="box-toolbar">
          <div className="filter-row">
            <label className="inline-field" htmlFor="residency-report-household">
              Hộ gia đình
              <select id="residency-report-household" value={selectedHousehold} onChange={(event) => setSelectedHousehold(event.target.value)} className="select">
                <option value="ALL">Tất cả các hộ</option>
                {households.map((household) => <option key={household.id} value={household.id}>
                  Căn {household.apartmentCode} ({household.householdCode})
                </option>)}
              </select>
            </label>
            <label className="inline-field" htmlFor="residency-report-status">
              Trạng thái cư trú
              <select id="residency-report-status" value={selectedStatus} onChange={(event) => setSelectedStatus(event.target.value)} className="select">
                <option value="ALL">Tất cả trạng thái</option>
                <option value="Đang cư trú">Đang cư trú</option>
                <option value="Tạm vắng">Tạm vắng</option>
                <option value="Đã chuyển đi">Đã chuyển đi (Lưu trữ)</option>
              </select>
            </label>
          </div>
          <span className="field-hint">{filteredResidents.length} nhân khẩu khớp bộ lọc</span>
        </div>

        {filteredResidents.length === 0 ? (
          <EmptyStatePanel title="Không có nhân khẩu nào khớp bộ lọc" description="Thử chọn lại trạng thái cư trú hoặc hộ gia đình khác để xem danh sách xuất." />
        ) : (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Danh sách nhân khẩu">
            <table className="ledger-table">
              <caption className="sr-only">Xem trước danh sách nhân khẩu</caption>
              <thead><tr>
                <th scope="col">Căn hộ</th>
                <th scope="col">Họ và tên</th>
                <th scope="col">Quan hệ với chủ hộ</th>
                <th scope="col">Ngày sinh</th>
                <th scope="col">CCCD/Định danh</th>
                <th scope="col">Trạng thái</th>
              </tr></thead>
              <tbody>{filteredResidents.map((resident) => {
                const household = households.find((entry) => entry.id === resident.householdId);
                return <tr key={resident.id}>
                  <td><strong>{household?.apartmentCode || '-'}</strong></td>
                  <td>{resident.fullName}</td>
                  <td>{resident.relationshipToHead}</td>
                  <td className="tabular">{formatBusinessDate(resident.dateOfBirth)}</td>
                  <td>{resident.identityNumberMasked || 'Chưa cung cấp'}</td>
                  <td><ResidencyBadge status={resident.residencyStatus} /></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
      </section>

      <OpenQuestions
        items={[
          {
            code: 'Q17',
            text: 'Định dạng và danh sách cột chuẩn của báo cáo lưu trú theo yêu cầu của công an phường gồm những trường cụ thể nào?',
            owner: 'Sơn / Công an',
          },
          {
            code: 'Q17.1',
            text: 'Số CCCD khi xuất báo cáo lưu trú cho BQT có được hiện đầy đủ hay vẫn phải che mờ (masking) theo chính sách bảo vệ dữ liệu cá nhân?',
            owner: 'Tuấn / Kiệt',
          },
        ]}
      />
    </div>
  );
}
