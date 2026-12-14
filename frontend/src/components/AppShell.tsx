import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAppState } from '../state/AppStateContext';
import { formatAreaM2, roleDisplayName } from '../lib/format';
import type { RoleCode } from '../types/domain';
import { Icon, type IconName } from './Icon';
import { MotionToggle } from '../art/MotionToggle';
import { ThemeToggle } from './ThemeToggle';
import { ErrorPage } from '../screens/common/ErrorPage';
import { useStackedTables } from '../lib/stackTables';
import '../screens/notifications/notifications.css';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
  count?: number;
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

function useNavGroups(role: RoleCode): NavGroup[] {
  const { residencyChanges, invoices, user, mode, absenceCount } = useAppState();
  const pendingAbsence = mode === 'api' ? absenceCount : residencyChanges.filter(
    (c) => c.status === 'PENDING' && c.changeType === 'TAM_VANG',
  ).length;
  const unpaidMine = invoices.filter(
    (i) => i.householdId === user?.householdId && i.status === 'CHUA_DONG',
  ).length;
  const pendingMine = mode === 'api' ? absenceCount : residencyChanges.filter(
    (c) => c.householdId === user?.householdId && c.status === 'PENDING',
  ).length;

  switch (role) {
    case 'ADMIN':
      return [
        {
          heading: 'Tài khoản',
          items: [
            { to: '/admin/accounts', label: 'Danh sách tài khoản', icon: 'user-cog', end: true },
            { to: '/admin/accounts/new', label: 'Tạo tài khoản', icon: 'plus' },
          ],
        },
        {
          heading: 'Hộ và cư trú',
          items: [
            { to: '/admin/households', label: 'Hộ gia đình', icon: 'building' },
            { to: '/admin/move-outs', label: 'Chuyển đi và lưu trữ', icon: 'archive' },
            { to: '/admin/visitors', label: 'Khách thăm', icon: 'user-plus' },
            {
              to: '/admin/absence-approvals',
              label: 'Duyệt tạm vắng',
              icon: 'calendar',
              count: pendingAbsence,
            },
          ],
        },
        {
          heading: 'Phí',
          items: [
            { to: '/accountant/fee-rates', label: 'Đơn giá phí', icon: 'coins' },
            { to: '/admin/voluntary', label: 'Đóng góp tự nguyện', icon: 'heart' },
            { to: '/admin/billing-periods', label: 'Kỳ thu bắt buộc', icon: 'receipt' },
            { to: '/admin/collections', label: 'Tra cứu thu tiền', icon: 'wallet' },
            { to: '/admin/payment-requests', label: 'Yêu cầu thanh toán', icon: 'qr' },
          ],
        },
        {
          heading: 'Quỹ',
          items: [{ to: '/admin/funds', label: 'Sổ thu chi quỹ', icon: 'list' }],
        },
        {
          heading: 'Cộng đồng',
          items: [
            { to: '/admin/notifications', label: 'Thông báo', icon: 'bell' },
            { to: '/admin/feedback', label: 'Phản ánh', icon: 'message' },
            { to: '/admin/equipment/bookings', label: 'Mượn dụng cụ', icon: 'box' },
          ],
        },
        {
          heading: 'Báo cáo',
          items: [
            { to: '/reports', label: 'Báo cáo', icon: 'file-spreadsheet' },
            { to: '/admin/reports/packages', label: 'Gói cho cơ quan', icon: 'package-check' },
          ],
        },
      ];
    case 'ACCOUNTANT':
      return [
        {
          heading: 'Phí',
          items: [
            { to: '/accountant/collections', label: 'Thu tiền mặt', icon: 'wallet' },
            { to: '/accountant/payment-requests', label: 'Yêu cầu thanh toán', icon: 'qr' },
            { to: '/accountant/fee-rates', label: 'Đơn giá phí', icon: 'coins' },
            { to: '/accountant/billing-periods', label: 'Kỳ thu bắt buộc', icon: 'receipt' },
            { to: '/accountant/voluntary', label: 'Đóng góp tự nguyện', icon: 'heart' },
          ],
        },
        {
          heading: 'Quỹ',
          items: [{ to: '/accountant/funds', label: 'Sổ thu chi quỹ', icon: 'list' }],
        },
        {
          heading: 'Báo cáo',
          items: [
            {
              to: '/reports',
              label: 'Báo cáo',
              icon: 'file-spreadsheet',
            },
          ],
        },
      ];
    case 'RESIDENT':
      return [
        {
          heading: 'Hộ của tôi',
          items: [
            {
              to: '/resident/invoices',
              label: 'Hóa đơn và lịch sử',
              icon: 'receipt',
              count: mode === 'demo' ? unpaidMine : undefined,
            },
            { to: '/resident/household', label: 'Hộ gia đình của tôi', icon: 'users' },
            { to: '/resident/equipment', label: 'Mượn dụng cụ', icon: 'box' },
            {
              to: '/resident/absence',
              label: 'Khai báo tạm vắng',
              icon: 'calendar',
              count: pendingMine,
            },
            { to: '/resident/voluntary', label: 'Đóng góp tự nguyện', icon: 'heart' },
            { to: '/resident/visitors', label: 'Khách thăm', icon: 'user-plus' },
          ],
        },
        {
          heading: 'Cộng đồng',
          items: [
            { to: '/resident/notifications', label: 'Thông báo', icon: 'bell' },
            { to: '/resident/feedback', label: 'Phản ánh', icon: 'message' },
            { to: '/resident/funds', label: 'Báo cáo quỹ', icon: 'wallet' },
          ],
        },
      ];
    default:
      return [];
  }
}

const RESIDENT_TABS: NavItem[] = [
  { to: '/resident/invoices', label: 'Hóa đơn', icon: 'receipt' },
  { to: '/resident/household', label: 'Hộ của tôi', icon: 'users' },
  { to: '/resident/absence', label: 'Khai báo', icon: 'calendar' },
  { to: '/resident/voluntary', label: 'Đóng góp', icon: 'heart' },
];

const PROFILE: NavItem = { to: '/profile', label: 'Hồ sơ và đổi mật khẩu', icon: 'user-cog' };
const REPORTS: Readonly<Record<string, string>> = {
  '/admin/reports/residency': 'Báo cáo lưu trú',
  '/admin/notifications/new': 'Soạn thông báo',
  '/accountant/collection-rate': 'Báo cáo tỷ lệ thu',
  '/resident/payment-request': 'Thanh toán QR',
  '/resident/payment-wallet': 'Ví mô phỏng',
  '/resident/feedback/new': 'Gửi phản ánh',
  '/resident/visitors/new': 'Đăng ký khách',
};

export function AppShell(): React.ReactElement {
  const { user, households, logout, mode, forcedUiState } = useAppState();
  const navigate = useNavigate();
  const { pathname, state: routeState } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const railRef = useRef<HTMLElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const returnFocus = useRef(false);
  const previousPath = useRef(pathname);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    previousPath.current = pathname;
    window.scrollTo(0, 0);
    document.getElementById('main-content')?.focus({ preventScroll: true });
  }, [pathname, menuOpen]);

  useEffect(() => {
    if (!menuOpen) {
      if (returnFocus.current) {
        returnFocus.current = false;
        menuButtonRef.current?.focus();
      }
      return;
    }

    const rail = railRef.current;
    const activeItem = rail?.querySelector<HTMLElement>('.rail-link.active')
      ?? rail?.querySelector<HTMLElement>('[role="menuitem"]');
    activeItem?.focus();

    const desktop = window.matchMedia?.('(width > 900px)');
    const onResize = (event: MediaQueryListEvent) => {
      if (event.matches) setMenuOpen(false);
    };
    desktop?.addEventListener('change', onResize);
    return () => desktop?.removeEventListener('change', onResize);
  }, [menuOpen]);

  const groups = useNavGroups(user?.role ?? 'RESIDENT');
  useStackedTables(user?.role === 'RESIDENT');

  if (!user) return <Outlet />;

  const household = households.find((h) => h.id === user.householdId);
  const role = roleDisplayName(user.role);
  const initials = user.fullName.trim().split(/\s+/).slice(-2)
    .map((part) => part[0]).join('').toLocaleUpperCase('vi');
  const navItems = [...groups.flatMap((group) => group.items), PROFILE];
  const activeItem = navItems.find((item) => item.to === pathname)
    ?? navItems.find((item) => !item.end && pathname.startsWith(item.to + '/'));
  const error = forcedUiState === 'unauthorized-401' ? 401 : forcedUiState === 'forbidden-403' ? 403 : undefined;
  const isReceiptRoute =
    pathname.startsWith('/resident/receipts/') || pathname.startsWith('/accountant/receipts/');
  const isFocusedResidentPayment =
    user.role === 'RESIDENT' &&
    (pathname === '/resident/payment-request' ||
      pathname === '/resident/payment-wallet' ||
      pathname.startsWith('/resident/receipts/'));
  const isEquipmentRoute =
    pathname === '/resident/equipment' ||
    pathname.startsWith('/resident/equipment/') ||
    pathname === '/admin/equipment' ||
    pathname.startsWith('/admin/equipment/');
  const pageLabel = error
    ? 'Không thể truy cập'
    : REPORTS[pathname] ?? (isReceiptRoute ? 'Biên lai' : isEquipmentRoute ? 'Mượn dụng cụ' : activeItem?.label);

  const closeMenu = () => {
    returnFocus.current = true;
    setMenuOpen(false);
  };

  const handleRailKey = (event: React.KeyboardEvent<HTMLElement>) => {
    if (!menuOpen) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu();
    } else if (event.key === 'Tab') {
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href], button'));
      const first = controls[0];
      const last = controls.at(-1);
      if (document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
      if (!items.includes(document.activeElement as HTMLElement)) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const receiptOrigin =
    typeof routeState === 'object' && routeState !== null && 'from' in routeState
      ? (routeState as { from?: unknown }).from
      : undefined;
  const renderLink = (item: NavItem) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.end}
      role={menuOpen ? 'menuitem' : undefined}
      className={({ isActive }) => {
        const isAccountantReceipt = pathname.startsWith('/accountant/receipts/');
        const receiptFromQueue = receiptOrigin === '/accountant/payment-requests';
        const extraActive =
          (item.to === '/resident/invoices' && isFocusedResidentPayment) ||
          (item.to === '/admin/equipment/bookings' && pathname.startsWith('/admin/equipment')) ||
          (item.to === '/resident/equipment' && pathname.startsWith('/resident/equipment')) ||
          (isAccountantReceipt &&
            ((receiptFromQueue && item.to === '/accountant/payment-requests') ||
              (!receiptFromQueue && item.to === '/accountant/collections')));
        return `rail-link${isActive || extraActive ? ' active' : ''}`;
      }}
      onClick={() => {
        if (menuOpen && pathname === item.to) closeMenu();
      }}
    >
      <span className="rail-link-main">
        <Icon name={item.icon} size={17} />
        <span>{item.label}</span>
      </span>
      {item.count ? (
        <span className="rail-count" aria-label={`${item.count} mục cần xử lý`}>
          {String(item.count).padStart(2, '0')}
        </span>
      ) : null}
    </NavLink>
  );

  return (
    <div
      className={`app-shell${user.role === 'RESIDENT' ? ' resident-shell' : ''}${isFocusedResidentPayment ? ' v223-focused-shell' : ''}${menuOpen ? ' rail-open' : ''}`}
    >
      <a className="skip-link" href="#main-content" inert={menuOpen}>
        Bỏ qua menu, tới nội dung chính
      </a>
      <aside
        className="app-rail"
        id="app-rail"
        ref={railRef}
        role={menuOpen ? 'dialog' : undefined}
        aria-modal={menuOpen || undefined}
        aria-label="Điều hướng chính"
        onKeyDown={handleRailKey}
      >
        <div className="rail-brand-row">
          <NavLink to="/" className="rail-brand" onClick={() => {
            if (menuOpen && pathname === '/') closeMenu();
          }}>
            <span className="rail-brand-mark"><Icon name="moon" size={23} /></span>
            <span className="rail-brand-text">
              <span className="rail-brand-title">BlueMoon</span>
              <span className="rail-brand-sub">Complex</span>
            </span>
          </NavLink>
          {menuOpen && (
            <button type="button" className="btn btn-ghost rail-icon" aria-label="Đóng menu" onClick={closeMenu}>
              <Icon name="close" size={17} />
            </button>
          )}
        </div>
        <div className="rail-scope">
          <Icon name="building" size={19} />
          <div>
            <strong>Chung cư BlueMoon</strong>
            {household ? (
              <>
                <span>Căn {household.apartmentCode} · {household.householdCode}</span>
                <span>{household.address} · {formatAreaM2(household.areaM2)}</span>
              </>
            ) : <span>Văn Phú · Hà Nội</span>}
          </div>
        </div>
        <nav className="rail-nav" role={menuOpen ? 'menu' : undefined} aria-label="Menu tài khoản và điều hướng">
          {groups.map((group) => (
            <div className="rail-group" key={group.heading} role="group" aria-label={group.heading}>
              <p className="rail-group-heading" aria-hidden="true">{group.heading}</p>
              {group.items.map(renderLink)}
            </div>
          ))}
          <div className="rail-footer">
            {renderLink(PROFILE)}
            <div className="rail-user">
              <span className="rail-avatar" aria-hidden="true">{initials}</span>
              <div>
                <span className="rail-user-name">{user.fullName}</span>
                <span className="rail-role-chip">{role}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost rail-icon"
                aria-label="Đăng xuất"
                role={menuOpen ? 'menuitem' : undefined}
                onClick={handleLogout}
              >
                <Icon name="log-out" size={17} />
              </button>
            </div>
          </div>
        </nav>
      </aside>
      {menuOpen && <div className="drawer-shade" aria-hidden="true" onClick={closeMenu} />}

      <div className="app-workspace" inert={menuOpen}>
        <header className="app-topbar">
          <div className="topbar-scope">
            <button
              type="button"
              className="btn btn-ghost rail-icon menu-toggle"
              ref={menuButtonRef}
              aria-label="Menu"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              aria-controls="app-rail"
              onClick={() => setMenuOpen(true)}
            >
              <Icon name="menu" size={17} />
            </button>
            <nav className="topbar-crumb" aria-label="Đường dẫn">
              <NavLink to="/">BlueMoon</NavLink>
              {pageLabel && (
                <>
                  <span aria-hidden="true">/</span>
                  <strong aria-current="page">{pageLabel}</strong>
                </>
              )}
            </nav>
          </div>
          <div className="topbar-actions">
            {mode === 'demo' && <span className="badge badge-assumed">Chế độ Demo</span>}
            {user.role === 'RESIDENT' ? (
              <NavLink
                to="/resident/notifications"
                className={({ isActive }) =>
                  `btn btn-ghost rail-icon v260-bell-btn${isActive ? ' is-current' : ''}`
                }
                aria-label="Thông báo"
                title="Thông báo"
              >
                <Icon name="bell" size={17} />
              </NavLink>
            ) : null}
            <MotionToggle />
            <ThemeToggle />
          </div>
        </header>

        <main id="main-content" className="app-main" tabIndex={-1}>
          {error ? <ErrorPage code={error} /> : <Outlet />}
        </main>
      </div>

      {user.role === 'RESIDENT' ? (
        <nav className="mobile-bottom-nav" aria-label="Điều hướng cư dân" inert={menuOpen}>
          {RESIDENT_TABS.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) => {
                // Tab "Hộ của tôi" sáng ở màn khách thăm và mượn dụng cụ, vẫn dẫn về trang hộ.
                const underHousehold = tab.to === '/resident/household' &&
                  (pathname.startsWith('/resident/visitors') ||
                    pathname.startsWith('/resident/equipment') ||
                    pathname.startsWith('/resident/funds'));
                return `mobile-nav-item${isActive || underHousehold ? ' active' : ''}`;
              }}
            >
              <Icon name={tab.icon} size={17} />
              {tab.label}
            </NavLink>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
