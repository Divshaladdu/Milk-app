import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import ProfileMenu from '../components/ProfileMenu'
import { showToast } from '../components/Toast'
import API_URL from '../config'

type UserRow = {
  id: number
  full_name: string
  email?: string | null
  phone_number?: string | null
  created_at: string
  account_locked: boolean
  role_name?: string | null
}

function AdminDashboard() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const loginUserName = sessionStorage.getItem('milk_user_name') || 'Admin'
  const loginRoleName = sessionStorage.getItem('milk_user_role') || 'admin'

  useEffect(() => {
    async function loadUsers() {
      try {
        const response = await fetch(`${API_URL}/users`, {
          headers: {
            Authorization: `Bearer ${sessionStorage.getItem('milk_token') || ''}`,
          },
        })
        if (!response.ok) {
          throw new Error('Failed to load customer data')
        }
        const data: UserRow[] = await response.json()
        setUsers(data)
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Something went wrong', 'error')
      } finally {
        setIsLoading(false)
      }
    }

    loadUsers()
  }, [])

  const totalCustomers = users.length
  const totalAdmins = useMemo(
    () => users.filter((user) => (user.role_name || '').toLowerCase() === 'admin').length,
    [users],
  )
  const lockedCustomers = useMemo(
    () => users.filter((user) => user.account_locked).length,
    [users],
  )
  const latestCustomers = useMemo(() => {
    return [...users]
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      )
      .slice(0, 6)
  }, [users])

  return (
    <main className="dashboard-page">
      <section className="dashboard-hero">
        <div className="hero-topline">
          <p className="kicker">Milk App</p>
          <ProfileMenu userName={loginUserName} roleLabel={loginRoleName} />
        </div>
        <h1>Admin Dashboard</h1>
        <p className="subtitle">
          Manage platform users, monitor roles, and track account health.
        </p>
        <div className="dashboard-actions">
          <Link to="/register" className="ghost-link">Create user</Link>
          <Link to="/users" className="ghost-link">Open users table</Link>
          <Link to="/admin-orders" className="ghost-link">Manage orders</Link>
          <Link to="/admin-subscriptions" className="ghost-link">Subscriptions</Link>
          <Link to="/admin-delivery" className="ghost-link">Delivery routes</Link>
          <Link to="/admin-billing" className="ghost-link">Monthly billing</Link>
          <Link to="/admin-settings" className="ghost-link">Milk rates</Link>
        </div>
      </section>

      <section className="dashboard-grid" aria-label="Admin summary">
        <article className="stat-card">
          <p className="label">Total Users</p>
          <h2>{totalCustomers}</h2>
        </article>
        <article className="stat-card">
          <p className="label">Admin Users</p>
          <h2>{totalAdmins}</h2>
        </article>
        <article className="stat-card">
          <p className="label">Locked Accounts</p>
          <h2>{lockedCustomers}</h2>
        </article>
      </section>

      <section className="dashboard-table-card">
        <div className="dashboard-table-head">
          <h3>Recent User Activity</h3>
          <Link to="/users" className="table-link">Open full table</Link>
        </div>

        {isLoading && <p className="status">Loading dashboard...</p>}

        {!isLoading && latestCustomers.length === 0 && (
          <p className="status">No users found.</p>
        )}

        {!isLoading && latestCustomers.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Contact</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {latestCustomers.map((user) => (
                  <tr key={user.id}>
                    <td>{user.full_name}</td>
                    <td>{user.role_name || 'customer'}</td>
                    <td>{user.email || user.phone_number || '-'}</td>
                    <td>{user.account_locked ? 'Locked' : 'Active'}</td>
                    <td>
                      <Link to={`/users/${user.id}/`} className="table-link">
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  )
}

export default AdminDashboard
