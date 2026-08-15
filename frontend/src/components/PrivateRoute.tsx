import { Navigate } from 'react-router-dom'

type Props = {
  children: React.ReactNode
  /** If set, only users with this role may access the route. */
  role?: 'admin' | 'customer'
}

function PrivateRoute({ children, role }: Props) {
  const token = sessionStorage.getItem('milk_token')
  const userRole = (sessionStorage.getItem('milk_user_role') || '').toLowerCase()

  if (!token || !userRole) {
    return <Navigate to="/login" replace />
  }

  if (role && userRole !== role) {
    const fallback = userRole === 'admin' ? '/dashboard' : '/customer-dashboard'
    return <Navigate to={fallback} replace />
  }

  return <>{children}</>
}

export default PrivateRoute
