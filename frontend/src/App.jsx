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

            {/* Transactions */}
            <Route path="transactions/purchase" element={<PurchaseEntryPage />} />
            <Route path="transactions/sale" element={<SaleEntryPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
