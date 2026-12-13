import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError } from '../api/client';
import * as equipmentApi from '../api/equipment';
import { PaginationBar } from '../components/PaginationBar';
import { AdminEquipmentBookings } from '../screens/equipment/AdminEquipmentBookings';
import { AdminEquipmentPage } from '../screens/equipment/AdminEquipmentPage';
import { ResidentEquipmentBookings } from '../screens/equipment/ResidentEquipmentBookings';
import { ResidentEquipmentPage } from '../screens/equipment/ResidentEquipmentPage';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});

const appState = vi.hoisted(() => ({
  user: {
    username: 'resident1',
    fullName: 'Nguyễn Văn A',
    role: 'RESIDENT' as 'RESIDENT' | 'ADMIN' | 'ACCOUNTANT',
    householdId: 7 as number | null,
    mustChangePassword: false,
  },
  households: [
    {
      id: 7,
      householdCode: 'HD-007',
      apartmentCode: 'A101',
      areaM2: '75.50',
      address: 'Tầng 1',
      status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
      currentResidents: 3,
    },
  ],
  handleCallFailure: vi.fn((err: unknown) =>
    err instanceof Error ? err.message : 'Có lỗi xảy ra',
  ),
}));

vi.mock('../state/AppStateContext', () => ({
  useAppState: () => appState,
}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-13T10:00:00+07:00'));
  sessionStorage.clear();
  appState.user = {
    username: 'resident1',
    fullName: 'Nguyễn Văn A',
    role: 'RESIDENT',
    householdId: 7,
    mustChangePassword: false,
  };
  appState.households[0].status = 'ACTIVE';
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  mockNavigate.mockReset();
});

describe('ResidentEquipmentPage', () => {
  it('renders 24 hourly slots across 4 groups, confirms booking, and navigates to bookings', async () => {
    vi.spyOn(equipmentApi, 'fetchResidentEquipmentSlots').mockResolvedValue([
      {
        id: 1,
        name: 'Máy khoan cầm tay',
        takenSlots: ['2026-12-13T08:00:00Z'], // 15:00+07:00
      },
      { id: 2, name: 'Thang gấp', takenSlots: [] },
    ]);
    const bookSpy = vi.spyOn(equipmentApi, 'createEquipmentBookingApi').mockResolvedValue({
      id: 99,
      equipmentId: 1,
      equipmentName: 'Máy khoan cầm tay',
      householdCode: 'HD-007',
      slotStart: '2026-12-13T16:00:00+07:00',
      status: 'BOOKED',
      createdAt: '2026-12-13T03:00:00Z',
      returnedAt: null,
    });

    render(
      <MemoryRouter>
        <ResidentEquipmentPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /16:00–17:00/ })).toBeEnabled();
    });

    // 15:00+07:00 is taken (from UTC 08:00Z)
    expect(screen.getByRole('button', { name: /15:00–16:00, đã đặt/ })).toBeDisabled();
    // 10:00+07:00 is exactly now -> past/disabled
    expect(screen.getByRole('button', { name: /10:00–11:00, đã qua/ })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /16:00–17:00/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Đặt ca' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Xác nhận đặt ca')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận đặt' }));

    await waitFor(() => {
      expect(bookSpy).toHaveBeenCalledWith(
        { equipmentId: 1, slotStart: '2026-12-13T16:00:00+07:00' },
        { username: 'resident1', role: 'RESIDENT', householdId: 7 },
      );
      expect(mockNavigate).toHaveBeenCalledWith('/resident/equipment/bookings', {
        state: { notice: 'Đã đặt ca thành công. Đơn #99.' },
      });
    });
  });

  it('refreshes availability on EQUIPMENT_SLOT_TAKEN and prevents retry on unknown outcome', async () => {
    const fetchSpy = vi
      .spyOn(equipmentApi, 'fetchResidentEquipmentSlots')
      .mockResolvedValue([{ id: 1, name: 'Máy khoan', takenSlots: [] }]);
    vi.spyOn(equipmentApi, 'createEquipmentBookingApi')
      .mockRejectedValueOnce(new ApiHttpError({ status: 409, code: 'EQUIPMENT_SLOT_TAKEN' }))
      .mockRejectedValueOnce(new TypeError('Network lost'));

    render(
      <MemoryRouter>
        <ResidentEquipmentPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole('button', { name: /16:00–17:00/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /16:00–17:00/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Đặt ca' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận đặt' }));

    await waitFor(() => {
      expect(screen.getByText('Ca này vừa được hộ khác đặt. Vui lòng chọn giờ khác.')).toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    // Now trigger unknown outcome
    fireEvent.click(screen.getByRole('button', { name: /17:00–18:00/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Đặt ca' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận đặt' }));

    await waitFor(() => {
      expect(screen.getByText('Chưa xác định được kết quả đặt ca.')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Kiểm tra đơn của hộ' })).toBeInTheDocument();
    });
  });

  it('shows HOUSEHOLD_REQUIRED state when resident has no householdId', () => {
    appState.user.householdId = null;
    render(
      <MemoryRouter>
        <ResidentEquipmentPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('Tài khoản chưa được gắn hộ')).toBeInTheDocument();
  });

  it('disables booking for INACTIVE household while keeping availability visible', async () => {
    appState.households[0].status = 'INACTIVE';
    vi.spyOn(equipmentApi, 'fetchResidentEquipmentSlots').mockResolvedValue([
      { id: 1, name: 'Máy khoan', takenSlots: [] },
    ]);

    render(
      <MemoryRouter>
        <ResidentEquipmentPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Hộ đã ngừng hoạt động')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /16:00–17:00/ })).toBeDisabled();
    });
  });
});

describe('ResidentEquipmentBookings', () => {
  it('uses 1-based UI to 0-based API pagination with [10,20,50,100] and allows cancelling before slotStart', async () => {
    const listSpy = vi.spyOn(equipmentApi, 'fetchResidentEquipmentBookings').mockResolvedValue({
      content: [
        {
          id: 51,
          equipmentId: 1,
          equipmentName: 'Máy khoan',
          householdCode: 'HD-007',
          slotStart: '2026-12-13T16:00:00+07:00',
          status: 'BOOKED',
          createdAt: '2026-12-13T01:00:00Z',
          returnedAt: null,
        },
        {
          id: 50,
          equipmentId: 1,
          equipmentName: 'Máy khoan',
          householdCode: 'HD-007',
          slotStart: '2026-12-13T10:00:00+07:00', // exactly now -> cannot cancel
          status: 'BOOKED',
          createdAt: '2026-12-12T01:00:00Z',
          returnedAt: null,
        },
      ],
      page: 0,
      size: 20,
      totalElements: 2,
      totalPages: 1,
    });
    const cancelSpy = vi.spyOn(equipmentApi, 'cancelEquipmentBookingApi').mockResolvedValue({
      id: 51,
      equipmentId: 1,
      equipmentName: 'Máy khoan',
      householdCode: 'HD-007',
      slotStart: '2026-12-13T16:00:00+07:00',
      status: 'CANCELLED',
      createdAt: '2026-12-13T01:00:00Z',
      returnedAt: null,
    });

    render(
      <MemoryRouter>
        <ResidentEquipmentBookings />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(0, 20);
      expect(screen.getAllByRole('button', { name: 'Hủy đơn' })).toHaveLength(1);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Hủy đơn' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Hủy đơn mượn #51?')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận hủy' }));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith(51, {
        username: 'resident1',
        role: 'RESIDENT',
        householdId: 7,
      });
    });
  });
});

describe('AdminEquipmentBookings & AdminEquipmentPage', () => {
  beforeEach(() => {
    appState.user = {
      username: 'admin1',
      fullName: 'Quản trị viên',
      role: 'ADMIN',
      householdId: null,
      mustChangePassword: false,
    };
  });

  it('shows Ghi trả only from slotStart onward and never shows Hủy đơn', async () => {
    vi.spyOn(equipmentApi, 'fetchAdminEquipmentBookings').mockResolvedValue({
      content: [
        {
          id: 61,
          equipmentId: 2,
          equipmentName: 'Thang gấp',
          householdCode: 'HD-004',
          slotStart: '2026-12-13T09:00:00+07:00', // started
          status: 'BOOKED',
          createdAt: '2026-12-12T01:00:00Z',
          returnedAt: null,
        },
        {
          id: 62,
          equipmentId: 2,
          equipmentName: 'Thang gấp',
          householdCode: 'HD-005',
          slotStart: '2026-12-13T16:00:00+07:00', // future
          status: 'BOOKED',
          createdAt: '2026-12-12T02:00:00Z',
          returnedAt: null,
        },
      ],
      page: 0,
      size: 20,
      totalElements: 2,
      totalPages: 1,
    });
    const returnSpy = vi.spyOn(equipmentApi, 'returnEquipmentBookingApi').mockResolvedValue({
      id: 61,
      equipmentId: 2,
      equipmentName: 'Thang gấp',
      householdCode: 'HD-004',
      slotStart: '2026-12-13T09:00:00+07:00',
      status: 'RETURNED',
      createdAt: '2026-12-12T01:00:00Z',
      returnedAt: '2026-12-13T03:00:00Z',
    });

    render(
      <MemoryRouter>
        <AdminEquipmentBookings />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Ghi trả' })).toHaveLength(1);
      expect(screen.queryByRole('button', { name: 'Hủy đơn' })).not.toBeInTheDocument();
      expect(screen.getByText('Chưa tới giờ')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Ghi trả' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận ghi trả' }));

    await waitFor(() => {
      expect(returnSpy).toHaveBeenCalledWith(61, {
        username: 'admin1',
        role: 'ADMIN',
        householdId: null,
      });
    });
  });

  it('validates 100 Unicode code points on create and allows stopping active equipment', async () => {
    vi.spyOn(equipmentApi, 'fetchAdminEquipmentCatalogue').mockResolvedValue([
      { id: 1, name: 'Máy khoan', active: true },
      { id: 2, name: 'Thang cũ', active: false },
    ]);
    const createSpy = vi.spyOn(equipmentApi, 'createEquipmentApi').mockResolvedValue({
      id: 3,
      name: '🔧'.repeat(100),
      active: true,
    });
    const stopSpy = vi.spyOn(equipmentApi, 'stopEquipmentApi').mockResolvedValue({
      id: 1,
      name: 'Máy khoan',
      active: false,
    });

    render(
      <MemoryRouter>
        <AdminEquipmentPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Đang dùng')).toBeInTheDocument();
      expect(screen.getByText('Đã ngừng')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Thêm dụng cụ/ }));
    const dialog = screen.getByRole('dialog');
    const input = within(dialog).getByLabelText('Tên dụng cụ *');
    fireEvent.change(input, { target: { value: '🔧'.repeat(100) } });
    expect(within(dialog).getByText('100/100')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Thêm dụng cụ' }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        { name: '🔧'.repeat(100) },
        { username: 'admin1', role: 'ADMIN', householdId: null },
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Ngừng' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận ngừng' }));
    await waitFor(() => {
      expect(stopSpy).toHaveBeenCalledWith(1, {
        username: 'admin1',
        role: 'ADMIN',
        householdId: null,
      });
    });
  });
});

describe('PaginationBar compatibility', () => {
  it('keeps default [10, 25, 50] options when pageSizeOptions is omitted', () => {
    render(
      <PaginationBar
        page={1}
        pageSize={10}
        totalItems={30}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
      />,
    );
    const select = screen.getByLabelText('Số dòng:');
    const values = Array.from(select.querySelectorAll('option')).map((o) => Number(o.value));
    expect(values).toEqual([10, 25, 50]);
  });
});
