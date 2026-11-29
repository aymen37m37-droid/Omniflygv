import React, { Suspense, lazy } from "react";
import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, ProtectedRoute } from "@/components/auth-provider";
import NotFound from "@/pages/not-found";
import Login from "@/pages/login";

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    const delays = [250, 600];
    let lastError: unknown;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        return await factory();
      } catch (err) {
        lastError = err;
        if (attempt < delays.length) {
          await new Promise((r) => setTimeout(r, delays[attempt]));
        }
      }
    }
    if (typeof window !== "undefined") {
      try {
        const key = "omnifly_chunk_reload_at";
        const lastReload = Number(sessionStorage.getItem(key) || "0");
        if (!lastReload || Date.now() - lastReload > 15000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
          return await new Promise<{ default: T }>(() => {});
        }
      } catch {}
    }
    throw lastError;
  });
}

const TravelDashboardPage = lazyWithRetry(() => import("./pages/travel-dashboard"));
const Pos = lazyWithRetry(() => import("@/pages/pos"));
const Dashboard = lazyWithRetry(() => import("@/pages/dashboard"));
const Products = lazyWithRetry(() => import("@/pages/products"));
const Categories = lazyWithRetry(() => import("@/pages/categories"));
const Orders = lazyWithRetry(() => import("@/pages/orders"));
const Customers = lazyWithRetry(() => import("@/pages/customers"));
const Users = lazyWithRetry(() => import("@/pages/users"));
const Reports = lazyWithRetry(() => import("@/pages/reports"));
const Settings = lazyWithRetry(() => import("@/pages/settings"));
const PrintLog = lazyWithRetry(() => import("@/pages/print-log"));
const HR = lazyWithRetry(() => import("@/pages/hr"));
const Returns = lazyWithRetry(() => import("@/pages/returns"));
const Accounting = lazyWithRetry(() => import("@/pages/accounting"));
const DocumentPrintSettingsPage = lazyWithRetry(() => import("@/pages/document-print-settings"));
const OnyxErp = lazyWithRetry(() => import("@/pages/onyx-erp"));
const Licenses = lazyWithRetry(() => import("@/pages/licenses"));
const Suppliers = lazyWithRetry(() => import("@/pages/suppliers"));
const Expenses = lazyWithRetry(() => import("@/pages/expenses"));
const Inventory = lazyWithRetry(() => import("@/pages/inventory"));
const Branches = lazyWithRetry(() => import("@/pages/branches"));
const Tables = lazyWithRetry(() => import("@/pages/tables"));
const Shifts = lazyWithRetry(() => import("@/pages/shifts"));
const Currencies = lazyWithRetry(() => import("@/pages/currencies"));
const Audit = lazyWithRetry(() => import("@/pages/audit"));
const SystemGuidePage = lazyWithRetry(() => import("@/pages/system-guide"));
const BrochuresPage = lazyWithRetry(() => import("./pages/brochures"));
const BackupRestorePage = lazyWithRetry(() => import("./pages/backup-restore"));
const CashierStatement = lazyWithRetry(() => import("./pages/cashier-statement"));
const PassengersPage = lazyWithRetry(() => import("./pages/passengers"));
const TravelBookingsPage = lazyWithRetry(() => import("./pages/travel-bookings"));
const TravelVisasPage = lazyWithRetry(() => import("./pages/travel-visas"));
const TravelHotelsPage = lazyWithRetry(() => import("@/pages/travel-hotels"));
const TravelDocumentsPage = lazyWithRetry(() => import("./pages/travel-documents"));
const TravelAirlinesPage = lazyWithRetry(() => import("./pages/travel-airlines"));
const TravelAirportsPage = lazyWithRetry(() => import("./pages/travel-airports"));
const TravelHotelsDbPage = lazyWithRetry(() => import("./pages/travel-hotels-db"));
const TravelRefundsPage = lazyWithRetry(() => import("./pages/travel-refunds"));
const TravelModificationsPage = lazyWithRetry(() => import("./pages/travel-modifications"));
const TravelPackagesPage = lazyWithRetry(() => import("./pages/travel-packages"));
const TravelTransportPage = lazyWithRetry(() => import("./pages/travel-transport"));
const TravelBusTicketsPage = lazyWithRetry(() => import("./pages/travel-bus-tickets"));
const TravelInsurancePage = lazyWithRetry(() => import("./pages/travel-insurance"));
const TravelSuppliersPage = lazyWithRetry(() => import("./pages/travel-suppliers"));
const TravelInvoicesPage = lazyWithRetry(() => import("./pages/travel-invoices"));
const TravelQuotationsPage = lazyWithRetry(() => import("./pages/travel-quotations"));
const TravelProcurementPage = lazyWithRetry(() => import("./pages/travel-procurement"));
const TravelCommissionsPage = lazyWithRetry(() => import("./pages/travel-commissions"));
const TravelReportsPage = lazyWithRetry(() => import("./pages/travel-reports"));
const TravelDailyOperationsPage = lazyWithRetry(() => import("./pages/travel-daily-operations"));
const TravelTasksPage = lazyWithRetry(() => import("./pages/travel-tasks"));
const TravelSettingsPage = lazyWithRetry(() => import("./pages/travel-settings"));
const TravelWizardBookingPage = lazyWithRetry(() => import("./pages/travel-wizard-booking"));
const TravelApprovalsPage = lazyWithRetry(() => import("./pages/travel-approvals"));
const TravelBranchesHubPage = lazyWithRetry(() => import("./pages/travel-branches-hub"));
const TravelManagerDashboardPage = lazyWithRetry(() => import("./pages/travel-manager-dashboard"));
const TravelGdsTerminalPage = lazyWithRetry(() => import("./pages/travel-gds-terminal"));
const TravelB2bPortalPage = lazyWithRetry(() => import("./pages/travel-b2b-portal"));
const TravelB2cPortalPage = lazyWithRetry(() => import("./pages/travel-b2c-portal"));
const TravelBspReconciliationPage = lazyWithRetry(() => import("./pages/travel-bsp-reconciliation"));
const TravelNotificationsHubPage = lazyWithRetry(() => import("./pages/travel-notifications-hub"));
const TravelAtbPrintingPage = lazyWithRetry(() => import("./pages/travel-atb-printing"));
const TravelNdcHubPage = lazyWithRetry(() => import("./pages/travel-ndc-hub"));
const TravelHotelAggregatorPage = lazyWithRetry(() => import("./pages/travel-hotel-aggregator"));
const TravelCharterAllotmentsPage = lazyWithRetry(() => import("./pages/travel-charter-allotments"));
const TravelZatcaCompliancePage = lazyWithRetry(() => import("./pages/travel-zatca-compliance"));
const TravelVccPaymentsPage = lazyWithRetry(() => import("./pages/travel-vcc-payments"));
const TravelSmartItineraryPage = lazyWithRetry(() => import("./pages/travel-smart-itinerary"));
const CustomerPortalPage = lazyWithRetry(() => import("./pages/customer-portal"));
const WebsiteManagementPage = lazyWithRetry(() => import("./pages/website-management"));
const SyncCenterPage = lazyWithRetry(() => import("./pages/sync-center"));
const RecycleBinPage = lazyWithRetry(() => import("./pages/recycle-bin"));
const WhatsAppChatPage = lazyWithRetry(() => import("./pages/whatsapp-chat"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      refetchOnMount: false,
      refetchOnReconnect: false,
      retry: 1,
    },
  },
});

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50" dir="rtl">
      <div className="flex flex-col items-center gap-3 text-slate-600">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <span className="text-xs font-bold">جاري تحميل الشاشة...</span>
      </div>
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Switch>
      {/* Public Client Travel Website & Booking Portal (Global + Multi-Tenant) */}
      <Route path="/portal" component={CustomerPortalPage} />
      <Route path="/portal/:tenantCode" component={CustomerPortalPage} />
      <Route path="/site/:tenantCode" component={CustomerPortalPage} />
      <Route path="/online" component={CustomerPortalPage} />
      <Route path="/booking" component={CustomerPortalPage} />
      <Route path="/website" component={CustomerPortalPage} />

      {/* Admin Website CMS & Bookings Management */}
      <Route path="/website-management">
        <ProtectedRoute requireAdmin><WebsiteManagementPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/website-management">
        <ProtectedRoute requireAdmin><WebsiteManagementPage /></ProtectedRoute>
      </Route>

      <Route path="/login" component={Login} />
      <Route path="/travel-dashboard">
        <ProtectedRoute requireAdmin><TravelDashboardPage /></ProtectedRoute>
      </Route>
      <Route path="/travel">
        <ProtectedRoute requireAdmin><TravelDashboardPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/dashboard">
        <ProtectedRoute requireAdmin><TravelDashboardPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-operations">
        <ProtectedRoute requireAdmin><TravelDailyOperationsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/operations">
        <ProtectedRoute requireAdmin><TravelDailyOperationsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-tasks">
        <ProtectedRoute requireAdmin><TravelTasksPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/tasks">
        <ProtectedRoute requireAdmin><TravelTasksPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-settings">
        <ProtectedRoute requireAdmin><TravelSettingsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/settings">
        <ProtectedRoute requireAdmin><TravelSettingsPage /></ProtectedRoute>
      </Route>
      <Route path="/passengers">
        <ProtectedRoute requireAdmin><PassengersPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/passengers">
        <ProtectedRoute requireAdmin><PassengersPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-documents">
        <ProtectedRoute requireAdmin><TravelDocumentsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/documents">
        <ProtectedRoute requireAdmin><TravelDocumentsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-airlines">
        <ProtectedRoute requireAdmin><TravelAirlinesPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/airlines">
        <ProtectedRoute requireAdmin><TravelAirlinesPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-airports">
        <ProtectedRoute requireAdmin><TravelAirportsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/airports">
        <ProtectedRoute requireAdmin><TravelAirportsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-hotels-db">
        <ProtectedRoute requireAdmin><TravelHotelsDbPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/hotels-db">
        <ProtectedRoute requireAdmin><TravelHotelsDbPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/hotels-catalog">
        <ProtectedRoute requireAdmin><TravelHotelsDbPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-bookings">
        <ProtectedRoute requireAdmin><TravelBookingsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/bookings">
        <ProtectedRoute requireAdmin><TravelBookingsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-wizard">
        <ProtectedRoute requireAdmin><TravelWizardBookingPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/wizard">
        <ProtectedRoute requireAdmin><TravelWizardBookingPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-approvals">
        <ProtectedRoute requireAdmin><TravelApprovalsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/approvals">
        <ProtectedRoute requireAdmin><TravelApprovalsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-branches-hub">
        <ProtectedRoute requireAdmin><TravelBranchesHubPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/branches">
        <ProtectedRoute requireAdmin><TravelBranchesHubPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/branches-hub">
        <ProtectedRoute requireAdmin><TravelBranchesHubPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-manager-dashboard">
        <ProtectedRoute requireAdmin><TravelManagerDashboardPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/manager">
        <ProtectedRoute requireAdmin><TravelManagerDashboardPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/manager-dashboard">
        <ProtectedRoute requireAdmin><TravelManagerDashboardPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-refunds">
        <ProtectedRoute requireAdmin><TravelRefundsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/refunds">
        <ProtectedRoute requireAdmin><TravelRefundsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-modifications">
        <ProtectedRoute requireAdmin><TravelModificationsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/modifications">
        <ProtectedRoute requireAdmin><TravelModificationsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-visas">
        <ProtectedRoute requireAdmin><TravelVisasPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/visas">
        <ProtectedRoute requireAdmin><TravelVisasPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-hotels">
        <ProtectedRoute requireAdmin><TravelHotelsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/hotels">
        <ProtectedRoute requireAdmin><TravelHotelsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-tours">
        <ProtectedRoute requireAdmin><TravelPackagesPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/tours">
        <ProtectedRoute requireAdmin><TravelPackagesPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-packages">
        <ProtectedRoute requireAdmin><TravelPackagesPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/packages">
        <ProtectedRoute requireAdmin><TravelPackagesPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-transport">
        <ProtectedRoute requireAdmin><TravelTransportPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/transport">
        <ProtectedRoute requireAdmin><TravelTransportPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-bus-tickets">
        <ProtectedRoute requireAdmin><TravelBusTicketsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/bus-tickets">
        <ProtectedRoute requireAdmin><TravelBusTicketsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-bus-bookings">
        <ProtectedRoute requireAdmin><TravelBusTicketsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/bus-bookings">
        <ProtectedRoute requireAdmin><TravelBusTicketsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/buses">
        <ProtectedRoute requireAdmin><TravelBusTicketsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-insurance">
        <ProtectedRoute requireAdmin><TravelInsurancePage /></ProtectedRoute>
      </Route>
      <Route path="/travel/insurance">
        <ProtectedRoute requireAdmin><TravelInsurancePage /></ProtectedRoute>
      </Route>
      <Route path="/travel-suppliers">
        <ProtectedRoute requireAdmin><TravelSuppliersPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/suppliers">
        <ProtectedRoute requireAdmin><TravelSuppliersPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-invoices">
        <ProtectedRoute requireAdmin><TravelInvoicesPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/invoices">
        <ProtectedRoute requireAdmin><TravelInvoicesPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-quotations">
        <ProtectedRoute requireAdmin><TravelQuotationsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/quotations">
        <ProtectedRoute requireAdmin><TravelQuotationsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-procurement">
        <ProtectedRoute requireAdmin><TravelProcurementPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/procurement">
        <ProtectedRoute requireAdmin><TravelProcurementPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-commissions">
        <ProtectedRoute requireAdmin><TravelCommissionsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/commissions">
        <ProtectedRoute requireAdmin><TravelCommissionsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-reports">
        <ProtectedRoute requireAdmin><TravelReportsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/reports">
        <ProtectedRoute requireAdmin><TravelReportsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-customer-statement">
        <ProtectedRoute requireAdmin><CashierStatement /></ProtectedRoute>
      </Route>
      <Route path="/travel/customer-statement">
        <ProtectedRoute requireAdmin><CashierStatement /></ProtectedRoute>
      </Route>
      <Route path="/travel/sales-statement">
        <ProtectedRoute requireAdmin><CashierStatement /></ProtectedRoute>
      </Route>
      <Route path="/travel-gds-terminal">
        <ProtectedRoute requireAdmin><TravelGdsTerminalPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/gds">
        <ProtectedRoute requireAdmin><TravelGdsTerminalPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/gds-terminal">
        <ProtectedRoute requireAdmin><TravelGdsTerminalPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-b2b-portal">
        <ProtectedRoute requireAdmin><TravelB2bPortalPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/b2b">
        <ProtectedRoute requireAdmin><TravelB2bPortalPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/b2b-portal">
        <ProtectedRoute requireAdmin><TravelB2bPortalPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-b2c-portal">
        <ProtectedRoute requireAdmin><TravelB2cPortalPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/b2c">
        <ProtectedRoute requireAdmin><TravelB2cPortalPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/b2c-portal">
        <ProtectedRoute requireAdmin><TravelB2cPortalPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-bsp-reconciliation">
        <ProtectedRoute requireAdmin><TravelBspReconciliationPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/bsp">
        <ProtectedRoute requireAdmin><TravelBspReconciliationPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/bsp-reconciliation">
        <ProtectedRoute requireAdmin><TravelBspReconciliationPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-notifications-hub">
        <ProtectedRoute requireAdmin><TravelNotificationsHubPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/notifications">
        <ProtectedRoute requireAdmin><TravelNotificationsHubPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/notifications-hub">
        <ProtectedRoute requireAdmin><TravelNotificationsHubPage /></ProtectedRoute>
      </Route>
      <Route path="/whatsapp">
        <ProtectedRoute requireAdmin><TravelNotificationsHubPage /></ProtectedRoute>
      </Route>
      <Route path="/whatsapp-hub">
        <ProtectedRoute requireAdmin><TravelNotificationsHubPage /></ProtectedRoute>
      </Route>
      <Route path="/whatsapp-chat">
        <ProtectedRoute requireAdmin><WhatsAppChatPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/whatsapp-chat">
        <ProtectedRoute requireAdmin><WhatsAppChatPage /></ProtectedRoute>
      </Route>
      <Route path="/notifications">
        <ProtectedRoute requireAdmin><TravelNotificationsHubPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-atb-printing">
        <ProtectedRoute requireAdmin><TravelAtbPrintingPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/atb-printing">
        <ProtectedRoute requireAdmin><TravelAtbPrintingPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/atb">
        <ProtectedRoute requireAdmin><TravelAtbPrintingPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-ndc-hub">
        <ProtectedRoute requireAdmin><TravelNdcHubPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/ndc">
        <ProtectedRoute requireAdmin><TravelNdcHubPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-hotel-aggregator">
        <ProtectedRoute requireAdmin><TravelHotelAggregatorPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/hotel-aggregator">
        <ProtectedRoute requireAdmin><TravelHotelAggregatorPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/markup-rules">
        <ProtectedRoute requireAdmin><TravelHotelAggregatorPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-charter-allotments">
        <ProtectedRoute requireAdmin><TravelCharterAllotmentsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/charter">
        <ProtectedRoute requireAdmin><TravelCharterAllotmentsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/allotments">
        <ProtectedRoute requireAdmin><TravelCharterAllotmentsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-zatca-compliance">
        <ProtectedRoute requireAdmin><TravelZatcaCompliancePage /></ProtectedRoute>
      </Route>
      <Route path="/travel/zatca">
        <ProtectedRoute requireAdmin><TravelZatcaCompliancePage /></ProtectedRoute>
      </Route>
      <Route path="/travel-vcc-payments">
        <ProtectedRoute requireAdmin><TravelVccPaymentsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/vcc">
        <ProtectedRoute requireAdmin><TravelVccPaymentsPage /></ProtectedRoute>
      </Route>
      <Route path="/travel-smart-itinerary">
        <ProtectedRoute requireAdmin><TravelSmartItineraryPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/smart-itinerary">
        <ProtectedRoute requireAdmin><TravelSmartItineraryPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/ai-itinerary">
        <ProtectedRoute requireAdmin><TravelSmartItineraryPage /></ProtectedRoute>
      </Route>
      <Route path="/backup-restore">
        <ProtectedRoute requireAdmin><BackupRestorePage /></ProtectedRoute>
      </Route>
      <Route path="/backup">
        <ProtectedRoute requireAdmin><BackupRestorePage /></ProtectedRoute>
      </Route>
      <Route path="/system-backup">
        <ProtectedRoute requireAdmin><BackupRestorePage /></ProtectedRoute>
      </Route>
      <Route path="/reports/cashier-statement">
        <ProtectedRoute requireAdmin><CashierStatement /></ProtectedRoute>
      </Route>
      <Route path="/pos">
        <ProtectedRoute><TravelWizardBookingPage /></ProtectedRoute>
      </Route>
      <Route path="/dashboard">
        <ProtectedRoute requireAdmin><TravelDashboardPage /></ProtectedRoute>
      </Route>
      <Route path="/products">
        <ProtectedRoute requireAdmin><TravelBookingsPage /></ProtectedRoute>
      </Route>
      <Route path="/categories">
        <ProtectedRoute requireAdmin><TravelAirlinesPage /></ProtectedRoute>
      </Route>
      <Route path="/orders">
        <ProtectedRoute requireAdmin><TravelInvoicesPage /></ProtectedRoute>
      </Route>
      <Route path="/customers">
        <ProtectedRoute requireAdmin><Customers /></ProtectedRoute>
      </Route>
      <Route path="/users">
        <ProtectedRoute requireAdmin><Users /></ProtectedRoute>
      </Route>
      <Route path="/reports">
        <ProtectedRoute requireAdmin><TravelReportsPage /></ProtectedRoute>
      </Route>
      <Route path="/settings">
        <ProtectedRoute requireAdmin><Settings /></ProtectedRoute>
      </Route>
      <Route path="/print-log">
        <ProtectedRoute requireAdmin><PrintLog /></ProtectedRoute>
      </Route>
      <Route path="/hr">
        <ProtectedRoute requireAdmin><HR /></ProtectedRoute>
      </Route>
      <Route path="/accounting">
        <ProtectedRoute requireAdmin><Accounting /></ProtectedRoute>
      </Route>
      <Route path="/document-print-settings">
        <ProtectedRoute requireAdmin><DocumentPrintSettingsPage /></ProtectedRoute>
      </Route>
      <Route path="/returns">
        <ProtectedRoute requireAdmin><Returns /></ProtectedRoute>
      </Route>
      <Route path="/onyx-erp">
        <ProtectedRoute requireAdmin><OnyxErp /></ProtectedRoute>
      </Route>
      <Route path="/licenses">
        <ProtectedRoute requireDeveloper><Licenses /></ProtectedRoute>
      </Route>
      <Route path="/sync-center">
        <ProtectedRoute requireAdmin><SyncCenterPage /></ProtectedRoute>
      </Route>
      <Route path="/cloud-sync">
        <ProtectedRoute requireAdmin><SyncCenterPage /></ProtectedRoute>
      </Route>
      <Route path="/suppliers">
        <ProtectedRoute requireAdmin><TravelSuppliersPage /></ProtectedRoute>
      </Route>
      <Route path="/purchases">
        <ProtectedRoute requireAdmin><TravelProcurementPage /></ProtectedRoute>
      </Route>
      <Route path="/expenses">
        <ProtectedRoute requireAdmin><Expenses /></ProtectedRoute>
      </Route>
      <Route path="/inventory">
        <ProtectedRoute requireAdmin><Inventory /></ProtectedRoute>
      </Route>
      <Route path="/branches">
        <ProtectedRoute requireAdmin><Branches /></ProtectedRoute>
      </Route>
      <Route path="/tables">
        <ProtectedRoute requireAdmin><Tables /></ProtectedRoute>
      </Route>
      <Route path="/shifts">
        <ProtectedRoute requireAdmin><Shifts /></ProtectedRoute>
      </Route>
      <Route path="/currencies">
        <ProtectedRoute requireAdmin><Currencies /></ProtectedRoute>
      </Route>
      <Route path="/audit">
        <ProtectedRoute requireAdmin><Audit /></ProtectedRoute>
      </Route>
      <Route path="/recycle-bin">
        <ProtectedRoute requireAdmin><RecycleBinPage /></ProtectedRoute>
      </Route>
      <Route path="/travel/recycle-bin">
        <ProtectedRoute requireAdmin><RecycleBinPage /></ProtectedRoute>
      </Route>
      <Route path="/system-guide">
        <ProtectedRoute><SystemGuidePage /></ProtectedRoute>
      </Route>
      <Route path="/brochures">
        <ProtectedRoute><BrochuresPage /></ProtectedRoute>
      </Route>
      <Route path="/">
        {typeof window !== "undefined" && (window.location.hostname.includes("netlify.app") || window.location.hostname.includes("netlify.com") || window.location.search.includes("mode=portal") || window.location.search.includes("portal=1")) ? (
          <CustomerPortalPage />
        ) : (
          <ProtectedRoute requireAdmin><TravelDashboardPage /></ProtectedRoute>
        )}
      </Route>
      <Route component={NotFound} />
    </Switch>
    </Suspense>
  );
}

import { LicenseExpiryBanner } from "@/components/LicenseExpiryBanner";

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || "حدث خطأ غير متوقع في الواجهة" };
  }

  componentDidCatch(error: Error) {
    console.error("[OmniFly UI ErrorBoundary]", error);
    const msg = String(error?.message || "");
    if (
      typeof window !== "undefined" &&
      (msg.includes("useContext") ||
        msg.includes("Invalid hook call") ||
        msg.includes("dynamically imported module") ||
        msg.includes("Failed to fetch"))
    ) {
      try {
        const key = "omnifly_hook_reload_at";
        const lastReload = Number(sessionStorage.getItem(key) || "0");
        if (!lastReload || Date.now() - lastReload > 15000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
      } catch {}
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen bg-slate-100 flex items-center justify-center p-6 font-sans"
          dir="rtl"
        >
          <div className="max-w-md w-full bg-white rounded-3xl shadow-xl border border-slate-200 p-6 text-center space-y-4">
            <h2 className="text-lg font-black text-slate-900">
              تعذر عرض الصفحة مؤقتاً
            </h2>
            <p className="text-xs text-slate-600 font-medium leading-relaxed">
              {this.state.message}
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black"
              >
                إعادة تحميل الصفحة
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: "" })}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
              >
                إعادة المحاولة
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <WouterRouter base={((import.meta as any).env?.BASE_URL || "").replace(/\/$/, "")}>
            <AuthProvider>
              <LicenseExpiryBanner />
              <Router />
            </AuthProvider>
          </WouterRouter>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}

export default App;
