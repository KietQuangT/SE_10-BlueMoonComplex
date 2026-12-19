import React from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AmbientBackground } from './art/AmbientBackground';
import { AppShell } from './components/AppShell';
import { ErrorRetryPanel, SkeletonRows } from './components/StateFrame';
import { QaDrawer } from './components/QaDrawer';
import { SHOW_DEV_TOOLS } from './lib/devTools';
import { ApiBillingPage } from './screens/s08/ApiBillingPage';
import { ApiVoluntaryPage } from './screens/s08/ApiVoluntaryPage';
import { defaultHomeByRole } from './lib/format';
import { useAppState } from './state/AppStateContext';
import type { RoleCode } from './types/domain';

// Common Screens
import { LoginPage } from './screens/common/LoginPage';
import { ProfilePage } from './screens/common/ProfilePage';
import { ErrorPage, StandaloneErrorPage } from './screens/common/ErrorPage';

// Admin Screens
import { AccountsPage } from './screens/admin/AccountsPage';
import { CreateAccountPage } from './screens/admin/CreateAccountPage';
import { HouseholdsPage } from './screens/admin/HouseholdsPage';
import { HouseholdDetailPage } from './screens/admin/HouseholdDetailPage';
import { HouseholdFormPage } from './screens/admin/HouseholdFormPage';
import { MoveOutPage } from './screens/admin/MoveOutPage';
import { AbsenceApprovalsPage } from './screens/admin/AbsenceApprovalsPage';
import { VoluntaryAdminPage } from './screens/admin/VoluntaryAdminPage';
import { BillingPeriodsPage } from './screens/admin/BillingPeriodsPage';
import { ResidencyReportPage } from './screens/admin/ResidencyReportPage';
import { ReportPackagesPage } from './screens/admin/ReportPackagesPage';
import { ReportDownloadsPage } from './screens/reporting/ReportDownloadsPage';
import { AdminFeedbackWorkspace } from './screens/feedback/AdminFeedbackWorkspace';
import { FeedbackComposerPage } from './screens/feedback/FeedbackComposerPage';
import { ResidentFeedbackPage } from './screens/feedback/ResidentFeedbackPage';
import { AdminEquipmentBookings } from './screens/equipment/AdminEquipmentBookings';
import { AdminEquipmentPage } from './screens/equipment/AdminEquipmentPage';
import { ResidentEquipmentBookings } from './screens/equipment/ResidentEquipmentBookings';
import { ResidentEquipmentPage } from './screens/equipment/ResidentEquipmentPage';
import { FundWorkspace } from './screens/funds/FundWorkspace';
import { ResidentFundReport } from './screens/funds/ResidentFundReport';
import { AdminVisitorsPage } from './screens/visitors/AdminVisitorsPage';
import { ResidentVisitorsPage } from './screens/visitors/ResidentVisitorsPage';
import { VisitorRegistrationPage } from './screens/visitors/VisitorRegistrationPage';

// Accountant Screens
import { CollectionsPage } from './screens/accountant/CollectionsPage';
import { ApiCollectionsPage } from './screens/s09/ApiCollectionsPage';
import { FeeRatesPage } from './screens/accountant/FeeRatesPage';
import { CollectionRatePage } from './screens/accountant/CollectionRatePage';

// Resident Screens
import { InvoicesPage } from './screens/resident/InvoicesPage';
import { InvoiceDetailPage } from './screens/resident/InvoiceDetailPage';
import { ApiInvoicesPage } from './screens/resident/ApiInvoicesPage';
import { ApiInvoiceDetailPage } from './screens/resident/ApiInvoiceDetailPage';
import { MyHouseholdPage } from './screens/resident/MyHouseholdPage';
import { AbsencePage } from './screens/resident/AbsencePage';
import { ResidentVoluntaryPage } from './screens/resident/ResidentVoluntaryPage';

// V2-23 Payment Ledger Screens
import { ResidentPaymentQrPage } from './screens/paymentRequests/ResidentPaymentQrPage';
import { ResidentMockWalletPage } from './screens/paymentRequests/ResidentMockWalletPage';
import { PaymentRequestsWorkspacePage } from './screens/paymentRequests/PaymentRequestsWorkspacePage';
import { PrintableReceiptPage } from './screens/paymentRequests/PrintableReceiptPage';

// V2-30 / V2-31 Community Desk Notification Screens
import { AdminNotificationsPage } from './screens/notifications/AdminNotificationsPage';
import { NotificationComposerPage } from './screens/notifications/NotificationComposerPage';
import { ResidentNotificationsPage } from './screens/notifications/ResidentNotificationsPage';

// Authority Screen

function AuthLoading({ message }: { message: string }): React.ReactElement {
  return (
    <main className="auth-loading surface-box state-panel" role="status">
      <h1>{message}</h1>
      <div className="skeleton-stack" aria-hidden="true">
        <div className="skeleton-line" />
        <div className="skeleton-line alt" />
        <div className="skeleton-line" />
      </div>
    </main>
  );
}

function FeedbackApiOnly(): React.ReactElement {
  return (
    <div className="wayfinding-page">
      <div className="surface-box surface-box-pad">
        <h1 className="screen-title mb-2">Phản ánh</h1>
        <p className="text-secondary">Phản ánh chỉ khả dụng trong chế độ kết nối máy chủ (API).</p>
      </div>
    </div>
  );
}

function EquipmentApiOnly(): React.ReactElement {
  return (
    <div className="wayfinding-page">
      <div className="surface-box surface-box-pad">
        <h1 className="screen-title mb-2">Mượn dụng cụ</h1>
        <p className="text-secondary">Tính năng mượn dụng cụ chỉ khả dụng trong chế độ kết nối máy chủ (API).</p>
      </div>
    </div>
  );
}

function FundsApiOnly({ title = 'Sổ thu chi quỹ' }: { title?: string }): React.ReactElement {
  return (
    <div className="wayfinding-page">
      <div className="surface-box surface-box-pad">
        <h1 className="screen-title mb-2">{title}</h1>
        <p className="text-secondary">{title} chỉ khả dụng trong chế độ kết nối máy chủ (API).</p>
      </div>
    </div>
  );
}

function VisitorsApiOnly(): React.ReactElement {
  return (
    <div className="wayfinding-page">
      <div className="surface-box surface-box-pad">
        <h1 className="screen-title mb-2">Khách thăm</h1>
        <p className="text-secondary">Khách thăm chỉ khả dụng trong chế độ kết nối máy chủ (API).</p>
      </div>
    </div>
  );
}

function RootIndexRedirect(): React.ReactElement {
  const { user, authLoading } = useAppState();

  if (authLoading) {
    return <AuthLoading message="Đang tải thông tin đăng nhập..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.mustChangePassword) {
    return <Navigate to="/profile?tab=password" replace />;
  }

  return <Navigate to={defaultHomeByRole(user.role)} replace />;
}

function RequireAuth(): React.ReactElement {
  const { user, authLoading, voluntaryExitState } = useAppState();
  const location = useLocation();

  if (authLoading) {
    return <AuthLoading message="Đang xác thực phiên làm việc..." />;
  }

  if (!user) {
    return <Navigate to="/login" state={voluntaryExitState ?? { from: location.pathname }} replace />;
  }

  if (user.mustChangePassword && location.pathname !== '/profile') {
    return <Navigate to="/profile?tab=password" replace />;
  }

  return <AppShell />;
}

function RequireRole({ roles }: { roles: RoleCode[] }): React.ReactElement {
  const { user } = useAppState();

  if (!user || !roles.includes(user.role)) {
    return <ErrorPage code={403} />;
  }

  return <Outlet />;
}

function RequireHouseholds(): React.ReactElement {
  const { mode, householdsLoading, householdListError, reloadHouseholds } = useAppState();
  if (mode === 'api' && householdsLoading) return <SkeletonRows rows={6} />;
  if (mode === 'api' && householdListError) return <ErrorRetryPanel onRetry={reloadHouseholds} />;
  return <Outlet />;
}

export function App(): React.ReactElement {
  const { mode, user } = useAppState();
  const residentRouteKey = `${mode}:${user?.username ?? ''}:${user?.householdId ?? ''}`;
  return (
    <BrowserRouter>
      <AmbientBackground />
      <Routes>
        {/* Public Login Route */}
        <Route path="/login" element={<LoginPage />} />

        {/* Standalone Error Routes */}
        <Route path="/error/:code" element={<StandaloneErrorPage />} />

        {/* Authenticated Workspace wrapped in AppShell */}
        <Route element={<RequireAuth />}>
          <Route path="/" element={<RootIndexRedirect />} />
          <Route path="/profile" element={<ProfilePage />} />

          {/* ADMIN Routes */}
          <Route element={<RequireRole roles={['ADMIN']} />}>
            <Route path="/admin/funds" element={mode === 'api' ? <FundWorkspace /> : <FundsApiOnly />} />
            <Route path="/admin/accounts" element={<AccountsPage />} />
            <Route path="/admin/households/new" element={<HouseholdFormPage mode="household" />} />
            <Route element={<RequireHouseholds />}>
              <Route path="/admin/accounts/new" element={<CreateAccountPage />} />
              <Route path="/admin/households" element={<HouseholdsPage />} />
              <Route path="/admin/households/:id" element={<HouseholdDetailPage />} />
              <Route path="/admin/households/:id/edit" element={<HouseholdFormPage mode="household" />} />
              <Route path="/admin/households/:id/residents/new" element={<HouseholdFormPage mode="resident" />} />
              <Route path="/admin/move-outs" element={<MoveOutPage />} />
            </Route>
            <Route path="/admin/absence-approvals" element={<AbsenceApprovalsPage />} />
            <Route path="/admin/voluntary" element={mode === 'api' ? <ApiVoluntaryPage /> : <VoluntaryAdminPage />} />
            <Route path="/admin/billing-periods" element={mode === 'api' ? <ApiBillingPage /> : <BillingPeriodsPage />} />
            <Route path="/admin/collections" element={mode === 'api' ? <ApiCollectionsPage key={user?.username} /> : <CollectionsPage readOnly />} />
            <Route
              path="/admin/payment-requests"
              element={
                mode === 'api' ? (
                  <PaymentRequestsWorkspacePage key={user?.username} />
                ) : (
                  <div className="wayfinding-page">
                    <div className="surface-box surface-box-pad">
                      <h1 className="screen-title mb-2">Yêu cầu thanh toán</h1>
                      <p className="text-secondary">
                        Danh sách yêu cầu thanh toán QR chỉ khả dụng trong chế độ kết nối máy chủ (API).
                      </p>
                    </div>
                  </div>
                )
              }
            />
            <Route
              path="/admin/reports/residency"
              element={mode === 'api' ? <Navigate to="/reports" replace /> : <ResidencyReportPage />}
            />
            <Route path="/admin/reports/packages" element={<ReportPackagesPage />} />
            <Route
              path="/admin/notifications"
              element={
                mode === 'api' ? (
                  <AdminNotificationsPage key={user?.username} />
                ) : (
                  <div className="wayfinding-page">
                    <div className="surface-box surface-box-pad">
                      <h1 className="screen-title mb-2">Thông báo</h1>
                      <p className="text-secondary">
                        Quản lý thông báo chỉ khả dụng trong chế độ kết nối máy chủ (API).
                      </p>
                    </div>
                  </div>
                )
              }
            />
            <Route
              path="/admin/notifications/new"
              element={
                mode === 'api' ? (
                  <NotificationComposerPage key={user?.username} />
                ) : (
                  <div className="wayfinding-page">
                    <div className="surface-box surface-box-pad">
                      <h1 className="screen-title mb-2">Soạn thông báo</h1>
                      <p className="text-secondary">
                        Soạn thông báo chỉ khả dụng trong chế độ kết nối máy chủ (API).
                      </p>
                    </div>
                  </div>
                )
              }
            />
            <Route
              path="/admin/feedback"
              element={mode === 'api' ? <AdminFeedbackWorkspace key={residentRouteKey} /> : <FeedbackApiOnly />}
            />
            <Route
              path="/admin/equipment"
              element={mode === 'api' ? <AdminEquipmentPage key={user?.username} /> : <EquipmentApiOnly />}
            />
            <Route
              path="/admin/equipment/bookings"
              element={mode === 'api' ? <AdminEquipmentBookings key={user?.username} /> : <EquipmentApiOnly />}
            />
            <Route
              path="/admin/visitors"
              element={mode === 'api' ? <AdminVisitorsPage key={residentRouteKey} /> : <VisitorsApiOnly />}
            />
          </Route>

          <Route element={<RequireRole roles={['ACCOUNTANT', 'ADMIN']} />}><Route path="/accountant/fee-rates" element={<FeeRatesPage />} /></Route>

          {/* S11-UI: Shared Reports Route for ADMIN and ACCOUNTANT */}
          <Route element={<RequireRole roles={['ADMIN', 'ACCOUNTANT']} />}>
            <Route path="/reports" element={<ReportDownloadsPage />} />
          </Route>

          {/* ACCOUNTANT Routes */}
          <Route element={<RequireRole roles={['ACCOUNTANT']} />}>
            <Route path="/accountant/funds" element={mode === 'api' ? <FundWorkspace /> : <FundsApiOnly />} />
            <Route
              path="/accountant/billing-periods"
              element={
                mode === 'api' ? (
                  <ApiBillingPage />
                ) : (
                  <div className="wayfinding-page">
                    <div className="surface-box surface-box-pad">
                      <h1 className="screen-title mb-2">Kỳ thu bắt buộc</h1>
                      <p className="text-secondary">Kỳ thu chưa khả dụng trong chế độ Demo.</p>
                    </div>
                  </div>
                )
              }
            />
            <Route
              path="/accountant/voluntary"
              element={
                mode === 'api' ? (
                  <ApiVoluntaryPage />
                ) : (
                  <div className="wayfinding-page">
                    <div className="surface-box surface-box-pad">
                      <h1 className="screen-title mb-2">Đóng góp tự nguyện</h1>
                      <p className="text-secondary">Đóng góp chưa khả dụng trong chế độ Demo.</p>
                    </div>
                  </div>
                )
              }
            />
            <Route path="/accountant/collections" element={mode === 'api' ? <ApiCollectionsPage key={user?.username} /> : <CollectionsPage />} />
            <Route
              path="/accountant/payment-requests"
              element={
                mode === 'api' ? (
                  <PaymentRequestsWorkspacePage key={user?.username} />
                ) : (
                  <div className="wayfinding-page">
                    <div className="surface-box surface-box-pad">
                      <h1 className="screen-title mb-2">Yêu cầu thanh toán</h1>
                      <p className="text-secondary">
                        Danh sách yêu cầu thanh toán QR chỉ khả dụng trong chế độ kết nối máy chủ (API).
                      </p>
                    </div>
                  </div>
                )
              }
            />
            <Route
              path="/accountant/receipts/:id"
              element={
                mode === 'api' ? (
                  <PrintableReceiptPage key={user?.username} roleScope="ACCOUNTANT" />
                ) : (
                  <div className="wayfinding-page">
                    <div className="surface-box surface-box-pad">
                      <h1 className="screen-title mb-2">Biên lai</h1>
                      <p className="text-secondary">
                        Biên lai in chỉ khả dụng trong chế độ kết nối máy chủ (API).
                      </p>
                    </div>
                  </div>
                )
              }
            />
            <Route
              path="/accountant/collection-rate"
              element={mode === 'api' ? <Navigate to="/reports" replace /> : <CollectionRatePage />}
            />
          </Route>

          {/* RESIDENT Routes */}
          <Route element={<RequireRole roles={['RESIDENT']} />}>
            <Route
              path="/resident/invoices"
              element={mode === 'api' ? <ApiInvoicesPage key={residentRouteKey} /> : <InvoicesPage />}
            />
            <Route
              path="/resident/invoices/:id"
              element={mode === 'api' ? <ApiInvoiceDetailPage key={residentRouteKey} /> : <InvoiceDetailPage />}
            />
            <Route
              path="/resident/payment-request"
              element={
                mode === 'api' ? (
                  <ResidentPaymentQrPage key={residentRouteKey} />
                ) : (
                  <div className="wayfinding-page">
                    <div className="surface-box surface-box-pad">
                      <h1 className="screen-title mb-2">Thanh toán QR</h1>
                      <p className="text-secondary">
                        Thanh toán QR mô phỏng chỉ khả dụng trong chế độ kết nối máy chủ (API).
                      </p>
                    </div>
                  </div>
                )
              }
            />
            <Route
              path="/resident/payment-wallet"
              element={
                mode === 'api' ? (
                  <ResidentMockWalletPage key={residentRouteKey} />
                ) : (
                  <div className="wayfinding-page">
                    <div className="surface-box surface-box-pad">
                      <h1 className="screen-title mb-2">Ví mô phỏng</h1>
                      <p className="text-secondary">
                        Ví mô phỏng chỉ khả dụng trong chế độ kết nối máy chủ (API).
                      </p>
                    </div>
                  </div>
                )
              }
            />
            <Route
              path="/resident/receipts/:id"
              element={
                mode === 'api' ? (
                  <PrintableReceiptPage key={residentRouteKey} roleScope="RESIDENT" />
                ) : (
                  <div className="wayfinding-page">
                    <div className="surface-box surface-box-pad">
                      <h1 className="screen-title mb-2">Biên lai</h1>
                      <p className="text-secondary">
                        Biên lai in chỉ khả dụng trong chế độ kết nối máy chủ (API).
                      </p>
                    </div>
                  </div>
                )
              }
            />
            <Route
              path="/resident/feedback"
              element={mode === 'api' ? <ResidentFeedbackPage key={residentRouteKey} /> : <FeedbackApiOnly />}
            />
            <Route
              path="/resident/feedback/new"
              element={mode === 'api' ? <FeedbackComposerPage key={residentRouteKey} /> : <FeedbackApiOnly />}
            />
            <Route
              path="/resident/funds"
              element={mode === 'api' ? <ResidentFundReport key={residentRouteKey} /> : <FundsApiOnly title="Báo cáo quỹ" />}
            />
            <Route
              path="/resident/equipment"
              element={mode === 'api' ? <ResidentEquipmentPage key={residentRouteKey} /> : <EquipmentApiOnly />}
            />
            <Route
              path="/resident/equipment/bookings"
              element={mode === 'api' ? <ResidentEquipmentBookings key={residentRouteKey} /> : <EquipmentApiOnly />}
            />
            <Route
              path="/resident/visitors"
              element={mode === 'api' ? <ResidentVisitorsPage key={residentRouteKey} /> : <VisitorsApiOnly />}
            />
            <Route
              path="/resident/visitors/new"
              element={mode === 'api' ? <VisitorRegistrationPage key={residentRouteKey} /> : <VisitorsApiOnly />}
            />
            <Route path="/resident/household" element={<MyHouseholdPage />} />
            <Route path="/resident/absence" element={<AbsencePage />} />
            <Route path="/resident/voluntary" element={mode === 'api' ? <ApiVoluntaryPage /> : <ResidentVoluntaryPage />} />
            <Route
              path="/resident/notifications"
              element={
                mode === 'api' ? (
                  <ResidentNotificationsPage key={residentRouteKey} />
                ) : (
                  <div className="wayfinding-page">
                    <div className="surface-box surface-box-pad">
                      <h1 className="screen-title mb-2">Thông báo</h1>
                      <p className="text-secondary">
                        Thông báo cư dân chỉ khả dụng trong chế độ kết nối máy chủ (API).
                      </p>
                    </div>
                  </div>
                )
              }
            />
          </Route>

        </Route>

        {/* Catch-all 404 */}
        <Route path="*" element={<StandaloneErrorPage />} />
      </Routes>

      {/* Global Developer & QA Simulation Drawer */}
      {SHOW_DEV_TOOLS && <QaDrawer />}
    </BrowserRouter>
  );
}
