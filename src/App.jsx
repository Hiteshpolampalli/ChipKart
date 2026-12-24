import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Compass } from '@phosphor-icons/react';
import { useAuth, useCan } from './lib/auth.jsx';
import { endSplash } from './lib/splash.js';
import { Button, Card, Empty, PageHead } from './components/ui.jsx';
import { Mark } from './components/Brand.jsx';
import Shell from './components/Shell.jsx';
import Gateway from './pages/Gateway.jsx';
import { Forgot, Login, Register, Reset } from './pages/Auth.jsx';
import { CustomerDashboard, EmployeeDashboard } from './pages/Dashboards.jsx';
import Orders from './pages/Orders.jsx';
import OrderDetail from './pages/OrderDetail.jsx';
import Verification from './pages/Verification.jsx';
import VerificationDetail from './pages/VerificationDetail.jsx';
import { SpecDetail, Specifications } from './pages/Specifications.jsx';

const AdminDashboard = lazy(() => import('./pages/AdminDashboard.jsx'));
const OrderForm = lazy(() => import('./pages/OrderForm.jsx'));
const PlaceOrder = lazy(() => import('./pages/PlaceOrder.jsx'));
const Products = lazy(() => import('./pages/Products.jsx'));
const Mismatches = lazy(() => import('./pages/Mismatches.jsx'));
const VerificationUpload = lazy(() => import('./pages/VerificationUpload.jsx'));
const Track = lazy(() => import('./pages/Track.jsx'));
const Inventory = lazy(() => import('./pages/Inventory.jsx'));
const Production = lazy(() => import('./pages/Production.jsx'));
const Customers = lazy(() => import('./pages/People.jsx').then((m) => ({ default: m.Customers })));
const Employees = lazy(() => import('./pages/People.jsx').then((m) => ({ default: m.Employees })));
const Invoices = lazy(() => import('./pages/Invoices.jsx'));
const InvoiceDetail = lazy(() => import('./pages/InvoiceDetail.jsx'));
const Analytics = lazy(() => import('./pages/Analytics.jsx'));
const Notifications = lazy(() => import('./pages/Notifications.jsx'));
const Deadlines = lazy(() => import('./pages/Deadlines.jsx'));
const Feedback = lazy(() => import('./pages/Feedback.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));

const NotFound = () => (
  <><PageHead sticker="mismatch" title="Page not found" /><Card><Empty icon={Compass} title="There is nothing at this address" action={<Button to="/" kind="primary">Go to dashboard</Button>}>The page may have moved, or your role does not include it.</Empty></Card></>
);

export default function App() {
  const { user, ended } = useAuth();
  const can = useCan();
  const loc = useLocation();
  const ready = user !== undefined;
  useEffect(() => { if (ready) endSplash(); }, [ready]);
  if (!ready) return <div className="grid min-h-dvh place-items-center"><Mark size={44} className="animate-pulse" /></div>;
  if (!user) {
    // After a session ends people go back to their own gateway. Everyone else starts at the two entrances.
    let own = null;
    try { own = ended && localStorage.getItem('soms.portal'); } catch { /* private mode */ }
    const from = loc.state?.from || (loc.pathname === '/' || loc.pathname === '/login' ? null : loc.pathname + loc.search);
    return (
    <Routes>
      <Route path="/" element={own && !loc.state?.gates ? <Navigate to={`/${own}`} replace state={loc.state} /> : <Gateway />} />
      <Route path="/staff" element={<Login key="staff" portal="staff" />} />
      <Route path="/customer" element={<Login key="customer" portal="customer" />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot" element={<Forgot />} />
      <Route path="/reset" element={<Reset />} />
      <Route path="*" element={<Navigate to={own ? `/${own}` : '/'} replace state={{ from }} />} />
    </Routes>
    );
  }
  const is = (...r) => r.includes(user.role);
  const Home = { admin: AdminDashboard, employee: EmployeeDashboard, customer: CustomerDashboard }[user.role];
  const page = (El) => <Suspense fallback={<div className="h-40" />}><El /></Suspense>;
  return (
    <Routes>
      {['/login', '/staff', '/customer', '/register', '/forgot', '/reset'].map((p) => <Route key={p} path={p} element={<Navigate to={loc.state?.from || '/'} replace />} />)}
      <Route element={<Shell />}>
        <Route index element={page(Home)} />
        <Route path="orders" element={<Orders />} />
        {can('create') && <Route path="orders/new" element={page(OrderForm)} />}
        {can('create') && <Route path="orders/:id/edit" element={page(OrderForm)} />}
        {is('customer') && <Route path="new-order" element={page(PlaceOrder)} />}
        <Route path="specifications" element={<Specifications />} />
        <Route path="specifications/:id" element={<SpecDetail />} />
        {is('admin', 'employee') && <Route path="mismatches" element={page(Mismatches)} />}
        {is('admin', 'employee') && <Route path="products" element={page(Products)} />}
        <Route path="orders/:id" element={<OrderDetail />} />
        <Route path="verification" element={<Verification />} />
        {is('admin', 'employee') && <Route path="verification/new" element={page(VerificationUpload)} />}
        <Route path="verification/:id" element={<VerificationDetail />} />
        {is('customer') && <Route path="track" element={page(Track)} />}
        {is('admin', 'employee') && <Route path="inventory" element={page(Inventory)} />}
        {is('admin', 'employee') && <Route path="production" element={page(Production)} />}
        {is('admin') && <Route path="customers" element={page(Customers)} />}
        {is('admin') && <Route path="employees" element={page(Employees)} />}
        {is('admin', 'customer') && <Route path="invoices" element={page(Invoices)} />}
        {is('admin', 'customer') && <Route path="invoices/:id" element={page(InvoiceDetail)} />}
        {is('admin') && <Route path="analytics" element={page(Analytics)} />}
        <Route path="notifications" element={page(Notifications)} />
        {is('admin') && <Route path="deadlines" element={page(Deadlines)} />}
        {is('admin', 'customer') && <Route path="feedback" element={page(Feedback)} />}
        {is('admin') ? <Route path="settings/:tab?" element={page(Settings)} /> : <Route path="profile/:tab?" element={page(Settings)} />}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
