import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { showToast } from '../components/Toast'
import ProfileMenu from '../components/ProfileMenu'
import API_URL from '../config'


type UserResponse = {
  id: number
  full_name: string
      role_name?: string | null
      email?: string | null
      phone_number?: string | null
      city: string
      state: string
      password_wrong_count: number
      password_reset_required: boolean
      account_locked: boolean
  created_at: string
}

function UserList() {
      const [users, setUsers] = useState<UserResponse[]>([])
      const [isLoading, setIsLoading] = useState(true)

      useEffect(() => {
            async function fetchUsers() {
                  try {
                        const response = await fetch(`${API_URL}/users`, {
                        headers: {
                              Authorization: `Bearer ${sessionStorage.getItem('milk_token') || ''}`,
                        },
                  })
                        if (!response.ok) {
                              throw new Error('Failed to fetch users')
                        }
                        const data: UserResponse[] = await response.json()
                        setUsers(data)
                  } catch (error) {
                        showToast(error instanceof Error ? error.message : 'Something went wrong', 'error')
                  } finally {
                        setIsLoading(false)
                  }
            }

            fetchUsers()
      }, [])

      return (
            <main className="users-page">
                  <section className="users-hero">
                        <div className="hero-topline">
                              <p className="kicker">Milk App</p>
                              <ProfileMenu userName={sessionStorage.getItem('milk_user_name') || 'Admin'} roleLabel={sessionStorage.getItem('milk_user_role') || 'admin'} />
                        </div>
                        <h1>Customer Registration Table</h1>
                        <p className="subtitle">
                              All registered customer accounts are listed below.
                        </p>
                        <div className="users-actions">
                              <Link to="/register" className="ghost-link">
                                    Add new customer
                              </Link>
                        </div>
                  </section>

                  <section className="users-table-card">
                        {isLoading && <p className="status">Loading customers...</p>}

                        {!isLoading && users.length === 0 && (
                              <p className="status">No customer registrations yet.</p>
                        )}

                        {!isLoading && users.length > 0 && (
                              <div className="table-wrap">
                                    <table>
                                          <thead>
                                                <tr>
                                                      <th>ID</th>
                                                      <th>Customer Name</th>
                                                      <th>Role</th>
                                                      <th>Email</th>
                                                      <th>Phone</th>
                                                      <th>City</th>
                                                      <th>State</th>
                                                      <th>Wrong Count</th>
                                                      <th>Reset Required</th>
                                                      <th>Locked</th>
                                                      <th>Registered On</th>
                                                      <th>Action</th>
                                                </tr>
                                          </thead>
                                          <tbody>
                                                {users.map((user) => (
                                                      <tr key={user.id}>
                                                            <td>{user.id}</td>
                                                            <td>{user.full_name}</td>
                                                            <td>{user.role_name || 'customer'}</td>
                                                            <td>{user.email || '-'}</td>
                                                            <td>{user.phone_number || '-'}</td>
                                                            <td>{user.city}</td>
                                                            <td>{user.state}</td>
                                                            <td>{user.password_wrong_count}</td>
                                                            <td>{user.password_reset_required ? 'Yes' : 'No'}</td>
                                                            <td>{user.account_locked ? 'Yes' : 'No'}</td>
                                                            <td>
                                                                  {new Date(user.created_at).toLocaleDateString()}
                                                            </td>
                                                            <td>
                                                                  <Link to={`/users/${user.id}/`} className="table-link">
                                                                        View details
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

export default UserList

