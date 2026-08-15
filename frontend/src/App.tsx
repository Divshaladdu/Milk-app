import './App.css';
import RegisterScreen from './screens/RegisterScreen';
import { Routes, Route, Navigate } from 'react-router-dom'
import UserList from './screens/UserList';
import UserDetails from './screens/UserDetails';
import LoginScreen from './screens/LoginScreen';
import AdminDashboard from './screens/AdminDashboard';
import CustomerHome from './screens/CustomerHome';
import MyProfileScreen from './screens/MyProfileScreen';
import CustomerOrdersScreen from './screens/CustomerOrdersScreen';
import AdminOrdersScreen from './screens/AdminOrdersScreen';
import CustomerSubscriptionScreen from './screens/CustomerSubscriptionScreen';
import AdminSubscriptionsScreen from './screens/AdminSubscriptionsScreen';
import AdminDeliveryScreen from './screens/AdminDeliveryScreen';
import AdminBillingScreen from './screens/AdminBillingScreen';
import CustomerBillingScreen from './screens/CustomerBillingScreen';
import AdminSettingsScreen from './screens/AdminSettingsScreen';
import PrivateRoute from './components/PrivateRoute';
import { Toast } from './components/Toast';
import ChatbotWidget from './components/ChatbotWidget';


function App() {
  return (
    <>
      <Toast />
      <Routes>
      <Route path="/register" element={<RegisterScreen />} />
      <Route path="/login" element={<LoginScreen />} />
      <Route path="/dashboard" element={<PrivateRoute role="admin"><AdminDashboard /></PrivateRoute>} />
      <Route path="/customer-dashboard" element={<PrivateRoute role="customer"><CustomerHome /></PrivateRoute>} />
      <Route path="/my-orders" element={<PrivateRoute role="customer"><CustomerOrdersScreen /></PrivateRoute>} />
      <Route path="/my-subscriptions" element={<PrivateRoute role="customer"><CustomerSubscriptionScreen /></PrivateRoute>} />
      <Route path="/admin-orders" element={<PrivateRoute role="admin"><AdminOrdersScreen /></PrivateRoute>} />
      <Route path="/admin-subscriptions" element={<PrivateRoute role="admin"><AdminSubscriptionsScreen /></PrivateRoute>} />
      <Route path="/admin-delivery" element={<PrivateRoute role="admin"><AdminDeliveryScreen /></PrivateRoute>} />
      <Route path="/admin-billing" element={<PrivateRoute role="admin"><AdminBillingScreen /></PrivateRoute>} />
      <Route path="/my-bills" element={<PrivateRoute><CustomerBillingScreen /></PrivateRoute>} />
      <Route path="/admin-settings" element={<PrivateRoute role="admin"><AdminSettingsScreen /></PrivateRoute>} />
      <Route path="/my-profile" element={<PrivateRoute><MyProfileScreen /></PrivateRoute>} />
      <Route path="/users" element={<PrivateRoute role="admin"><UserList /></PrivateRoute>} />
      <Route path="/users/:id/" element={<PrivateRoute role="admin"><UserDetails /></PrivateRoute>} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
      <ChatbotWidget />
    </>
  );
}

export default App;