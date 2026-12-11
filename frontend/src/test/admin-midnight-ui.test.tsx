import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HouseholdsPage } from '../screens/admin/HouseholdsPage';
import { HouseholdDetailPage } from '../screens/admin/HouseholdDetailPage';
import { HouseholdFormPage } from '../screens/admin/HouseholdFormPage';
import { MoveOutPage } from '../screens/admin/MoveOutPage';
import { AbsenceApprovalsPage } from '../screens/admin/AbsenceApprovalsPage';
import { AccountsPage } from '../screens/admin/AccountsPage';
import { CreateAccountPage } from '../screens/admin/CreateAccountPage';

const state = vi.hoisted(() => ({
  user: { username: 'admin', fullName: 'Quản trị', role: 'ADMIN' as const, householdId: null, mustChangePassword: false },
  mode: 'demo' as 'demo' | 'api',
  forcedUiState: 'normal' as 'normal' | 'empty' | 'loading' | 'error',
  setForcedUiState: vi.fn(),
  dataLoadError: false,
  reloadHouseholds: vi.fn(),
  loadHouseholdDetail: vi.fn(),
  handleCallFailure: vi.fn(() => 'Lỗi kết nối'),
  saveHousehold: vi.fn(async () => ({ ok: true, id: 1 })),
  addResident: vi.fn(async () => ({ ok: true })),
  recordMoveOut: vi.fn(async () => ({ ok: true })),
  decideAbsenceDemo: vi.fn(async () => {}),
  manageAccount: vi.fn(async () => ({ ok: true })),
  provisionAccount: vi.fn(async () => ({ emailStatus: 'SENT' })),
  households: [
    {
      id: 1,
      householdCode: 'H-001',
      apartmentCode: 'A01',
      areaM2: '78.50',
      address: 'Tầng 05, Tòa nhà BlueMoon Complex, Khu đô thị Văn Phú',
      status: 'ACTIVE' as const,
      currentResidents: 3 as number | null,
    },
    {
      id: 2,
      householdCode: 'H-002',
      apartmentCode: 'B07',
      areaM2: '56.00',
      address: 'Tầng 06',
      status: 'INACTIVE' as const,
      currentResidents: 0 as number | null,
    },
  ],
  residents: [
    {
      id: 10,
      householdId: 1,
      fullName: 'Nguyễn Văn An',
      identityNumberMasked: '********1234',
      dateOfBirth: '1982-05-12',
      relationshipToHead: 'Chủ hộ',
      residencyStatus: 'Đang cư trú' as const,
    },
  ],
  residencyChanges: [
    {
      id: 100,
      residentId: 10,
      householdId: 1,
      changeType: 'TAM_VANG' as const,
      effectiveDate: '2026-12-11',
      endDateAssumed: '2026-12-20',
      reason: 'Công tác dài ngày tại tỉnh ngoài',
      status: 'PENDING' as const,
      recordedBy: 1,
    },
  ],
  accounts: [
    {
      id: 1,
      fullName: 'Quản trị viên',
      username: 'admin',
      email: 'admin@example.test',
      role: 'ADMIN' as const,
      householdCode: null,
      householdId: null,
      status: 'ACTIVE' as const,
      locked: false,
    },
    {
      id: 2,
      fullName: 'Nguyễn Văn An',
      username: 'cu.a01',
      email: 'a01@example.test',
      role: 'RESIDENT' as const,
      householdCode: 'H-001',
      householdId: 1,
      status: 'INACTIVE' as const,
      locked: false,
    },
    {
      id: 3,
      fullName: 'Lê Thị Thu',
      username: 'kt.thu',
      email: 'thu@example.test',
      role: 'ACCOUNTANT' as const,
      householdCode: null,
      householdId: null,
      status: 'ACTIVE' as const,
      locked: true,
    },
  ],
}));

vi.mock('../state/AppStateContext', () => ({
  useAppState: () => state,
}));

beforeEach(() => {
  state.mode = 'demo';
  state.forcedUiState = 'normal';
  state.dataLoadError = false;
  state.households = [
    {
      id: 1,
      householdCode: 'H-001',
      apartmentCode: 'A01',
      areaM2: '78.50',
      address: 'Tầng 05, Tòa nhà BlueMoon Complex, Khu đô thị Văn Phú',
      status: 'ACTIVE',
      currentResidents: 3,
    },
    {
      id: 2,
      householdCode: 'H-002',
      apartmentCode: 'B07',
      areaM2: '56.00',
      address: 'Tầng 06',
      status: 'INACTIVE',
      currentResidents: 0,
    },
  ];
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Admin Midnight Print screens (A01–A06)', () => {
  it('A01 HouseholdsPage renders real stats strip and syncs status tabs with table filtering', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <HouseholdsPage />
      </MemoryRouter>,
    );

    const strip = container.querySelector('.wayfinding-strip');
    expect(strip).not.toBeNull();
    expect(within(strip as HTMLElement).getByText('Tổng số hộ')).toBeInTheDocument();
    expect(within(strip as HTMLElement).getByText('Nhân khẩu hiện tại')).toBeInTheDocument();
    expect(within(strip as HTMLElement).getByText('3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Không hoạt động' }));
    expect(screen.getByText('B07')).toBeInTheDocument();
    expect(screen.queryByText('A01')).not.toBeInTheDocument();

    // When API list does not know resident counts (null), show real inactive household count instead of fabricating 0
    state.households = state.households.map((h) => ({ ...h, currentResidents: null }));
    rerender(
      <MemoryRouter>
        <HouseholdsPage />
      </MemoryRouter>,
    );
    const updatedStrip = container.querySelector('.wayfinding-strip') as HTMLElement;
    expect(within(updatedStrip).queryByText('Nhân khẩu hiện tại')).not.toBeInTheDocument();
    expect(within(updatedStrip).getByText('Hộ không hoạt động')).toBeInTheDocument();
  });

  it('A01 keeps the household list mounted through loading, an API error, and recovery', () => {
    const page = () => <MemoryRouter><HouseholdsPage /></MemoryRouter>;
    state.mode = 'api';
    const { container, rerender } = render(page());
    const heading = screen.getByRole('heading', { name: 'Hộ gia đình' });
    expect(screen.getByText('A01')).toBeInTheDocument();

    state.forcedUiState = 'loading';
    rerender(page());
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();

    state.forcedUiState = 'normal';
    state.dataLoadError = true;
    rerender(page());
    expect(screen.getByRole('alert')).toHaveTextContent('Không thể tải dữ liệu');

    state.dataLoadError = false;
    rerender(page());
    expect(screen.getByText('A01')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hộ gia đình' })).toBe(heading);
  });

  it('A02 HouseholdDetailPage renders split layout with side facts & linked accounts panels', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/admin/households/1']}>
        <Routes>
          <Route path="/admin/households/:id" element={<HouseholdDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(container.querySelector('.split-layout')).not.toBeNull();
    expect(container.querySelector('.admin-detail-main')).not.toBeNull();
    expect(container.querySelector('.admin-detail-side')).not.toBeNull();
    expect(screen.getByText('Thông tin căn hộ')).toBeInTheDocument();
    expect(screen.getByText('Tài khoản gắn với hộ')).toBeInTheDocument();
    expect(screen.getByText('cu.a01')).toBeInTheDocument();
  });

  it('A03 HouseholdFormPage renders panel header/footer and preserves household & CCCD validation', () => {
    const { container, unmount } = render(
      <MemoryRouter initialEntries={['/admin/households/new']}>
        <Routes>
          <Route path="/admin/households/new" element={<HouseholdFormPage mode="household" />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(container.querySelector('.admin-form-wrap .panel-head')).not.toBeNull();
    expect(container.querySelector('.admin-form-wrap .form-foot')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm hộ' }));
    expect(screen.getByText('Nhập mã hộ.')).toBeInTheDocument();
    expect(screen.getByText('Nhập mã căn hộ.')).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={['/admin/households/1/residents/new']}>
        <Routes>
          <Route path="/admin/households/:id/residents/new" element={<HouseholdFormPage mode="resident" />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Họ tên'), { target: { value: 'Trần Thu Hà' } });
    fireEvent.change(screen.getByLabelText('Số giấy tờ định danh (tùy chọn)'), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm nhân khẩu' }));
    expect(screen.getByText('Số giấy tờ gồm 9 đến 12 chữ số.')).toBeInTheDocument();
  });

  it('A04 MoveOutPage renders form panel footer and switches cleanly to archive tab', () => {
    const { container } = render(
      <MemoryRouter>
        <MoveOutPage />
      </MemoryRouter>,
    );

    expect(container.querySelector('.admin-form-wrap .form-foot')).not.toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Lưu trữ/ }));
    expect(screen.getByText('Chưa có hồ sơ lưu trữ')).toBeInTheDocument();
  });

  it('A05 AbsenceApprovalsPage places tab strip directly inside surface-box and populates split detail panel', () => {
    const { container } = render(
      <MemoryRouter>
        <AbsenceApprovalsPage />
      </MemoryRouter>,
    );

    const tabs = container.querySelector('.surface-box > .tab-strip');
    expect(tabs).not.toBeNull();
    expect(tabs?.closest('.box-toolbar')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Nguyễn Văn An' }));
    const detailAside = screen.getByLabelText('Chi tiết đơn');
    expect(within(detailAside).getByText('Đơn của Nguyễn Văn An')).toBeInTheDocument();
    expect(within(detailAside).getByRole('button', { name: 'Duyệt đơn' })).toBeInTheDocument();
  });

  it('A06 AccountsPage status tabs filter accounts and CreateAccountPage uses panel footer', () => {
    const { unmount, container } = render(
      <MemoryRouter>
        <AccountsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Đang khóa tạm thời' }));
    expect(screen.getByText('Lê Thị Thu')).toBeInTheDocument();
    expect(screen.queryByText('Quản trị viên')).not.toBeInTheDocument();
    unmount();

    const { container: formContainer } = render(
      <MemoryRouter>
        <CreateAccountPage />
      </MemoryRouter>,
    );
    expect(formContainer.querySelector('.admin-form-wrap .panel-head')).not.toBeNull();
    expect(formContainer.querySelector('.admin-form-wrap .form-foot')).not.toBeNull();
    expect(container).toBeTruthy();
  });
});
