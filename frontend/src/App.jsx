import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { PrivateRoute } from './components/PrivateRoute';
import { Layout } from './components/Layout';

import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { AccountListPage } from './pages/AccountListPage';
import { AccountFormPage } from './pages/AccountFormPage';
import { AccountLedgerPage } from './pages/AccountLedgerPage';
import { ItemListPage } from './pages/ItemListPage';
import { ItemFormPage } from './pages/ItemFormPage';
import { ItemGroupListPage } from './pages/ItemGroupListPage';
import { PurchaseEntryPage } from './pages/PurchaseEntryPage';
import { SaleEntryPage } from './pages/SaleEntryPage';
import { CashReceiptPage } from './pages/CashReceiptPage';
import { CashPaymentPage } from './pages/CashPaymentPage';

import { TrialBalancePage } from './pages/TrialBalancePage';
import { ProfitLossPage } from './pages/ProfitLossPage';
import { BalanceSheetPage } from './pages/BalanceSheetPage';
import { OutstandingPage } from './pages/OutstandingPage';
import { GSTR1SummaryPage } from './pages/GSTR1SummaryPage';
import { AgentCommissionPage } from './pages/AgentCommissionPage';

import { StockReportPage } from './pages/StockReportPage';
import { ConsumptionRatioPage } from './pages/ConsumptionRatioPage';
import { ProductionEntryPage } from './pages/ProductionEntryPage';
import { DepartmentListPage } from './pages/DepartmentListPage';

import { SaleOrderPage } from './pages/SaleOrderPage';
import { PurchaseOrderPage } from './pages/PurchaseOrderPage';
import { AdvanceEntryPage } from './pages/AdvanceEntryPage';
import { AgentListPage } from './pages/AgentListPage';
import { PartyRatePage } from './pages/PartyRatePage';
import { TransporterListPage } from './pages/TransporterListPage';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<LoginPage />} />

          {/* Protected App Layout */}
          <Route
            path="/"
            element={
              <PrivateRoute>
                <Layout />
              </PrivateRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />

            {/* Masters */}
            <Route path="accounts" element={<AccountListPage isPartyOnly={false} />} />
            <Route path="accounts/new" element={<AccountFormPage defaultIsParty={false} />} />
            <Route path="accounts/:id" element={<AccountFormPage defaultIsParty={false} />} />
            <Route path="accounts/:id/ledger" element={<AccountLedgerPage />} />

            <Route path="parties" element={<AccountListPage isPartyOnly={true} />} />
            <Route path="parties/new" element={<AccountFormPage defaultIsParty={true} />} />

            <Route path="items" element={<ItemListPage />} />
            <Route path="items/new" element={<ItemFormPage />} />
            <Route path="items/:id" element={<ItemFormPage />} />
            <Route path="item-groups" element={<ItemGroupListPage />} />

            {/* Inventory & Production */}
            <Route path="inventory/production" element={<ProductionEntryPage />} />
            <Route path="inventory/stock" element={<StockReportPage />} />
            <Route path="inventory/boms" element={<ConsumptionRatioPage />} />
            <Route path="inventory/departments" element={<DepartmentListPage />} />

            {/* Transactions */}
            <Route path="transactions/purchase" element={<PurchaseEntryPage />} />
            <Route path="transactions/sale" element={<SaleEntryPage />} />
            <Route path="transactions/receipt" element={<CashReceiptPage />} />
            <Route path="transactions/payment" element={<CashPaymentPage />} />

            {/* Orders & Advances */}
            <Route path="orders/sale" element={<SaleOrderPage />} />
            <Route path="orders/purchase" element={<PurchaseOrderPage />} />
            <Route path="advances" element={<AdvanceEntryPage />} />

            {/* Agents */}
            <Route path="agents" element={<AgentListPage />} />

            {/* Masters — Party-wise Rates */}
            <Route path="masters/party-rates" element={<PartyRatePage />} />

            {/* Masters — Transporters */}
            <Route path="masters/transporters" element={<TransporterListPage />} />

            {/* Reports */}
            <Route path="reports/trial-balance" element={<TrialBalancePage />} />
            <Route path="reports/profit-loss" element={<ProfitLossPage />} />
            <Route path="reports/balance-sheet" element={<BalanceSheetPage />} />
            <Route path="reports/outstanding" element={<OutstandingPage />} />
            <Route path="reports/gstr1" element={<GSTR1SummaryPage />} />
            <Route path="reports/agent-commission" element={<AgentCommissionPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
