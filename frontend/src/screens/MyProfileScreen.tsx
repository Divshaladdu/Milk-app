import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { showToast } from '../components/Toast'
import ProfileMenu from '../components/ProfileMenu'
import API_URL from '../config'

type UserResponse = {
  id: number
  full_name: string
  role_name?: string | null
  email?: string | null
  phone_number?: string | null
  address_line1: string
  address_line2?: string | null
  city: string
  state: string
  postal_code: string
  country: string
  password_wrong_count: number
  password_reset_required: boolean
  account_locked: boolean
  created_at: string
}

type UserUpdatePayload = {
  full_name: string
  email: string
  phone_number: string
  address_line1: string
  address_line2: string
  city: string
  state: string
  postal_code: string
  country: string
}

type ApiErrorResponse = {
  detail?: string
}

function MyProfileScreen() {
  const [user, setUser] = useState<UserResponse | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [form, setForm] = useState<UserUpdatePayload>({
    full_name: '',
    email: '',
    phone_number: '',
    address_line1: '',
    address_line2: '',
    city: '',
    state: '',
    postal_code: '',
    country: '',
  })

  const userId = sessionStorage.getItem('milk_user_id')
  const role = (sessionStorage.getItem('milk_user_role') || 'customer').toLowerCase()

  const backPath = useMemo(() => {
    if (role === 'admin') {
      return '/dashboard'
    }
    return '/customer-dashboard'
  }, [role])

  useEffect(() => {
    if (!userId) {
      setIsLoading(false)
      setError('Login required to view profile.')
      return
    }

    async function loadMyProfile() {
      try {
        const response = await fetch(`${API_URL}/users/${userId}`, {
          headers: {
            Authorization: `Bearer ${sessionStorage.getItem('milk_token') || ''}`,
          },
        })
        if (!response.ok) {
          throw new Error('Failed to fetch profile details')
        }
        const data: UserResponse = await response.json()
        setUser(data)
        setForm({
          full_name: data.full_name || '',
          email: data.email || '',
          phone_number: data.phone_number || '',
          address_line1: data.address_line1 || '',
          address_line2: data.address_line2 || '',
          city: data.city || '',
          state: data.state || '',
          postal_code: data.postal_code || '',
          country: data.country || '',
        })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong')
      } finally {
        setIsLoading(false)
      }
    }

    loadMyProfile()
  }, [userId])

  if (!userId) {
    return <Navigate to="/login" replace />
  }

  function startEditing() {
    if (!user) {
      return
    }
    setForm({
      full_name: user.full_name || '',
      email: user.email || '',
      phone_number: user.phone_number || '',
      address_line1: user.address_line1 || '',
      address_line2: user.address_line2 || '',
      city: user.city || '',
      state: user.state || '',
      postal_code: user.postal_code || '',
      country: user.country || '',
    })
    setIsEditing(true)
  }

  function cancelEditing() {
    setIsEditing(false)
  }

  function updateFormField(field: keyof UserUpdatePayload, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  async function handleProfileUpdate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!form.email.trim() && !form.phone_number.trim()) {
      showToast('Either email or phone number is required.', 'error')
      return
    }

    setIsSaving(true)
    try {
      const payload = {
        full_name: form.full_name.trim(),
        email: form.email.trim() || null,
        phone_number: form.phone_number.trim() || null,
        address_line1: form.address_line1.trim(),
        address_line2: form.address_line2.trim() || null,
        city: form.city.trim(),
        state: form.state.trim(),
        postal_code: form.postal_code.trim(),
        country: form.country.trim(),
      }

      const response = await fetch(`${API_URL}/users/${userId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionStorage.getItem('milk_token') || ''}`,
        },
        body: JSON.stringify(payload),
      })

      const data: UserResponse | ApiErrorResponse = await response.json()
      if (!response.ok) {
        throw new Error((data as ApiErrorResponse).detail || 'Failed to update profile')
      }

      const updatedUser = data as UserResponse
      setUser(updatedUser)
      sessionStorage.setItem('milk_user_name', updatedUser.full_name)
      showToast('Profile updated successfully.')
      setIsEditing(false)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update profile', 'error')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <main className="profile-page">
      <section className="profile-hero">
        <div className="hero-topline">
          <p className="kicker">Milk App</p>
          <ProfileMenu userName={sessionStorage.getItem('milk_user_name') || 'User'} roleLabel={sessionStorage.getItem('milk_user_role') || 'customer'} />
        </div>
        <h1>My Profile</h1>
        <p className="subtitle">This page shows your personal account information.</p>
        <div className="dashboard-actions">
          <Link to={backPath} className="ghost-link">Back to Dashboard</Link>
        </div>
      </section>

      <section className="profile-card" aria-label="My profile details">
        {isLoading && <p className="status">Loading profile...</p>}
        {error && <p className="status error">{error}</p>}

        {!isLoading && !error && user && !isEditing && (
          <div className="profile-card-head">
            <h3>Profile Details</h3>
            <button
              type="button"
              className="profile-edit-icon-btn"
              onClick={startEditing}
              aria-label="Edit profile"
              title="Edit profile"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zm17.71-10.04a1.003 1.003 0 0 0 0-1.42l-2.5-2.5a1.003 1.003 0 0 0-1.42 0L14.84 5.24l3.75 3.75 2.12-1.78z" />
              </svg>
            </button>
          </div>
        )}

        {!isLoading && !error && user && isEditing && (
          <form className="profile-form" onSubmit={handleProfileUpdate}>
            <label>
              Full Name
              <input
                type="text"
                value={form.full_name}
                onChange={(e) => updateFormField('full_name', e.target.value)}
              />
            </label>
            <label>
              Email
              <input
                type="email"
                value={form.email}
                onChange={(e) => updateFormField('email', e.target.value)}
              />
            </label>
            <label>
              Phone
              <input
                type="text"
                value={form.phone_number}
                onChange={(e) => updateFormField('phone_number', e.target.value)}
              />
            </label>
            <label>
              Address Line 1
              <input
                type="text"
                value={form.address_line1}
                onChange={(e) => updateFormField('address_line1', e.target.value)}
              />
            </label>
            <label>
              Address Line 2
              <input
                type="text"
                value={form.address_line2}
                onChange={(e) => updateFormField('address_line2', e.target.value)}
              />
            </label>
            <label>
              City
              <input
                type="text"
                value={form.city}
                onChange={(e) => updateFormField('city', e.target.value)}
              />
            </label>
            <label>
              State
              <input
                type="text"
                value={form.state}
                onChange={(e) => updateFormField('state', e.target.value)}
              />
            </label>
            <label>
              Postal Code
              <input
                type="text"
                value={form.postal_code}
                onChange={(e) => updateFormField('postal_code', e.target.value)}
              />
            </label>
            <label>
              Country
              <input
                type="text"
                value={form.country}
                onChange={(e) => updateFormField('country', e.target.value)}
              />
            </label>

            <div className="profile-form-actions">
              <button type="button" className="ghost-link" onClick={cancelEditing}>
                Cancel
              </button>
              <button type="submit" className="profile-save-btn" disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        )}

        {!isLoading && !error && user && !isEditing && (
          <div className="profile-grid">
            <div><p className="label">Full Name</p><p className="value">{user.full_name}</p></div>
            <div><p className="label">Role</p><p className="value">{user.role_name || 'customer'}</p></div>
            <div><p className="label">Email</p><p className="value">{user.email || '-'}</p></div>
            <div><p className="label">Phone</p><p className="value">{user.phone_number || '-'}</p></div>
            <div><p className="label">Address Line 1</p><p className="value">{user.address_line1}</p></div>
            <div><p className="label">Address Line 2</p><p className="value">{user.address_line2 || '-'}</p></div>
            <div><p className="label">City</p><p className="value">{user.city}</p></div>
            <div><p className="label">State</p><p className="value">{user.state}</p></div>
            <div><p className="label">Postal Code</p><p className="value">{user.postal_code}</p></div>
            <div><p className="label">Country</p><p className="value">{user.country}</p></div>
            <div><p className="label">Password Reset Required</p><p className="value">{user.password_reset_required ? 'Yes' : 'No'}</p></div>
            <div><p className="label">Account Status</p><p className="value">{user.account_locked ? 'Locked' : 'Active'}</p></div>
            <div><p className="label">Registered At</p><p className="value">{new Date(user.created_at).toLocaleString()}</p></div>
          </div>
        )}
      </section>
    </main>
  )
}

export default MyProfileScreen
