import { lazy, type ComponentType } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/shell/AppShell";
import { HomePage } from "@/features/home/pages/Home";
import { AppModeProvider } from "@/features/settings/state/AppModeContext";
import { BankingProvider } from "@/features/banking/state/BankingContext";
import { CategoryProvider } from "@/features/banking/state/CategoryContext";
import { CashflowProvider } from "@/features/cashflow/state/CashflowContext";
import { PortfolioProvider } from "@/features/markets/state/PortfolioContext";
import { TaxProvider } from "@/features/tax/state/TaxContext";
import { ToastProvider } from "@/features/settings/state/ToastContext";
import { WealthProvider } from "@/features/wealth/WealthContext";

function lazyNamed(
  loader: () => Promise<Record<string, ComponentType>>,
  name: string,
) {
  return lazy(async () => {
    const mod = await loader();
    return { default: mod[name] };
  });
}

const AccountsPage = lazyNamed(
  () => import("@/features/banking/pages/Accounts"),
  "AccountsPage",
);
const BigPurchasePage = lazyNamed(
  () => import("@/features/plan/pages/BigPurchase"),
  "BigPurchasePage",
);
const CapturePage = lazyNamed(
  () => import("@/features/markets/pages/Capture"),
  "CapturePage",
);
const CashflowPage = lazyNamed(
  () => import("@/features/cashflow/pages/Cashflow"),
  "CashflowPage",
);
const CashflowHistoryPage = lazyNamed(
  () => import("@/features/cashflow/pages/CashflowHistory"),
  "CashflowHistoryPage",
);
const CashflowForecastPage = lazyNamed(
  () => import("@/features/cashflow/pages/CashflowForecast"),
  "CashflowForecastPage",
);
const CryptoPage = lazyNamed(
  () => import("@/features/crypto/pages/Crypto"),
  "CryptoPage",
);
const DebtsPage = lazyNamed(
  () => import("@/features/debts/pages/Debts"),
  "DebtsPage",
);
const EquityPage = lazyNamed(
  () => import("@/features/equity/pages/Equity"),
  "EquityPage",
);
const OverviewPage = lazyNamed(
  () => import("@/features/markets/pages/Overview"),
  "OverviewPage",
);
const PerformancePage = lazyNamed(
  () => import("@/features/markets/pages/Performance"),
  "PerformancePage",
);
const HoldingPage = lazy(() => import("@/features/markets/pages/Holding"));
const AlertsPage = lazy(() => import("@/features/markets/pages/Alerts"));
const NetWorthPage = lazy(() => import("@/features/home/pages/NetWorth"));
const MoreToolsPage = lazyNamed(
  () => import("@/features/markets/pages/MoreTools"),
  "MoreToolsPage",
);
const ScoutPage = lazy(() => import("@/features/markets/pages/Scout"));
const LabsPage = lazyNamed(() => import("@/features/markets/pages/Labs"), "LabsPage");
const PrivatePage = lazyNamed(
  () => import("@/features/private/pages/Private"),
  "PrivatePage",
);
const PropertyPage = lazyNamed(
  () => import("@/features/property/pages/Property"),
  "PropertyPage",
);
const SolarRoiPage = lazyNamed(
  () => import("@/features/solar-roi/pages/SolarRoi"),
  "SolarRoiPage",
);
const RetirementPage = lazyNamed(
  () => import("@/features/plan/pages/Retirement"),
  "RetirementPage",
);
const RiskPage = lazyNamed(
  () => import("@/features/markets/pages/Risk"),
  "RiskPage",
);
const SettingsPage = lazyNamed(
  () => import("@/features/settings/pages/Settings"),
  "SettingsPage",
);
const PolicyPage = lazyNamed(
  () => import("@/features/settings/pages/Policy"),
  "PolicyPage",
);
const StressPage = lazyNamed(
  () => import("@/features/plan/pages/Stress"),
  "StressPage",
);
const TaxPage = lazyNamed(
  () => import("@/features/tax/pages/Tax"),
  "TaxPage",
);
const TaxTrackerPage = lazyNamed(
  () => import("@/features/tax/pages/TaxTracker"),
  "TaxTrackerPage",
);
const CategoriesPage = lazyNamed(
  () => import("@/features/settings/pages/Categories"),
  "CategoriesPage",
);
const WhatsNewPage = lazyNamed(
  () => import("@/features/settings/pages/WhatsNew"),
  "WhatsNewPage",
);
const GuidePage = lazyNamed(
  () => import("@/features/settings/pages/Guide"),
  "GuidePage",
);
const ActivityPage = lazyNamed(
  () => import("@/features/settings/pages/Activity"),
  "ActivityPage",
);

export default function App() {
  return (
    <AppModeProvider>
      <ToastProvider>
      <PortfolioProvider>
        <WealthProvider>
        <CashflowProvider>
        <CategoryProvider>
        <BankingProvider>
        <TaxProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<HomePage />} />
              <Route path="assets" element={<NetWorthPage />} />

              {/* M1 Public Markets — existing work preserved */}
              <Route path="markets" element={<OverviewPage />} />
              <Route path="markets/scout" element={<ScoutPage />} />
              <Route path="markets/labs" element={<LabsPage />} />
              <Route path="markets/alerts" element={<AlertsPage />} />
              {/* Retired pages: old links, alerts and bookmarks land somewhere useful. */}
              <Route path="portfolio" element={<Navigate to="/markets" replace />} />
              <Route path="markets/insights" element={<Navigate to="/markets/scout" replace />} />
              <Route path="markets/review" element={<Navigate to="/markets/scout" replace />} />
              <Route path="markets/journal/*" element={<Navigate to="/markets/scout" replace />} />
              <Route path="coach" element={<Navigate to="/" replace />} />
              <Route path="markets/holding/:symbol" element={<HoldingPage />} />
              <Route path="capture" element={<CapturePage />} />
              <Route
                path="transactions"
                element={<Navigate to="/markets" replace />}
              />
              <Route path="performance" element={<PerformancePage />} />
              <Route path="risk" element={<RiskPage />} />

              {/* Live domain modules */}
              <Route path="equity" element={<EquityPage />} />
              <Route path="private" element={<PrivatePage />} />
              <Route path="crypto" element={<CryptoPage />} />
              <Route path="property" element={<PropertyPage />} />
              <Route path="home-energy" element={<SolarRoiPage />} />
              <Route path="debts" element={<DebtsPage />} />
              <Route path="accounts" element={<AccountsPage />} />
              <Route path="cashflow" element={<CashflowPage />} />
              <Route path="cashflow/history" element={<CashflowHistoryPage />} />
              <Route path="cashflow/forecast" element={<CashflowForecastPage />} />
              <Route
                path="sankey"
                element={<Navigate to="/cashflow/history?view=flow" replace />}
              />
              <Route path="tax" element={<TaxTrackerPage />} />
              <Route path="tax/allowances" element={<TaxPage />} />

              {/* Planning suite M10–M12 · big purchase lives on cashflow forecast */}
              <Route path="plan/purchase" element={<BigPurchasePage />} />
              <Route path="plan/stress" element={<StressPage />} />
              <Route path="plan/retirement" element={<RetirementPage />} />

              <Route path="tools" element={<MoreToolsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="settings/policy" element={<PolicyPage />} />
              <Route path="settings/categories" element={<CategoriesPage />} />
              <Route path="whats-new" element={<WhatsNewPage />} />
              <Route path="guide" element={<GuidePage />} />
              <Route path="settings/activity" element={<ActivityPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
        </TaxProvider>
        </BankingProvider>
        </CategoryProvider>
        </CashflowProvider>
        </WealthProvider>
      </PortfolioProvider>
      </ToastProvider>
    </AppModeProvider>
  );
}
