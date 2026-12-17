import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Landing } from './pages/Landing';
import { NotFound } from './pages/NotFound';
import { CustomerMenu } from './pages/customer/CustomerMenu';
import { OrderTracking } from './pages/customer/OrderTracking';
import { MerchantLogin } from './pages/merchant/Login';
import { MerchantLayout } from './pages/merchant/MerchantLayout';
import { Dashboard } from './pages/merchant/Dashboard';
import { Orders } from './pages/merchant/Orders';
import { Kitchen } from './pages/merchant/Kitchen';
import { Cashier } from './pages/merchant/Cashier';
import { MenuManage } from './pages/merchant/MenuManage';
import { Tables } from './pages/merchant/Tables';
import { Marketing } from './pages/merchant/Marketing';
import { Reports } from './pages/merchant/Reports';
import { Settings } from './pages/merchant/Settings';
import { Staff } from './pages/merchant/Staff';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!pathname.startsWith('/merchant/kitchen')) window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/t/:token" element={<CustomerMenu mode="dine_in" />} />
        <Route path="/s/:slug" element={<CustomerMenu mode="takeaway" />} />
        <Route path="/order/:orderNo" element={<OrderTracking />} />

        <Route path="/merchant/login" element={<MerchantLogin />} />
        <Route path="/merchant" element={<MerchantLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="orders" element={<Orders />} />
          <Route path="kitchen" element={<Kitchen />} />
          <Route path="cashier" element={<Cashier />} />
          <Route path="menu" element={<MenuManage />} />
          <Route path="tables" element={<Tables />} />
          <Route path="marketing" element={<Marketing />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<Settings />} />
          <Route path="staff" element={<Staff />} />
        </Route>

        <Route path="/login" element={<Navigate to="/merchant/login" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}
