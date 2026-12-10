import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import Login from './pages/Login';
import CustomerHome from './pages/CustomerHome';
import DriverHome from './pages/DriverHome';
import AdminHome from './pages/AdminHome';
import CustomerLines from './pages/CustomerLines';
import DriverLines from './pages/DriverLines';
import TrackRide from './pages/TrackRide';

function RequireAuth() {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8 text-center text-slate-500">جاري التحميل...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return null;
  const path = user.role === 'driver' ? '/driver' : user.role === 'admin' ? '/admin' : '/customer';
  return <Navigate to={path} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/track/:token" element={<TrackRide />} />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/customer" element={<CustomerHome />} />
        <Route path="/customer/lines" element={<CustomerLines />} />
        <Route path="/driver" element={<DriverHome />} />
        <Route path="/driver/lines" element={<DriverLines />} />
        <Route path="/admin" element={<AdminHome />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
