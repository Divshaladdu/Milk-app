import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import ProfileMenu from '../components/ProfileMenu'
import { showToast } from '../components/Toast'
import API_URL from '../config'

type Subscription = {
  id: number
  user_id: number
  milk_type: string
  quantity_liters: number
  delivery_slot: string | null
  delivery_address: string | null
  frequency: string
  active_days: string[] | null
  start_date: string
  end_date: string | null
  is_active: boolean
  paused_until: string | null
  created_at: string
}

type SubscriptionForm = {
  milk_type: string
  quantity_liters: string
  delivery_slot: string
  delivery_address: string
  frequency: string
  active_days: string[]
  start_date: string
  end_date: string
}

type SubscriptionUpdateForm = {
  milk_type: string
  quantity_liters: string
  delivery_slot: string
  delivery_address: string
  frequency: string
  active_days: string[]
  end_date: string
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MILK_TYPES = ['Cow Milk', 'Buffalo Milk', 'Low Fat Milk', 'Toned Milk']
const today = new Date().toISOString().split('T')[0]

const emptyForm: SubscriptionForm = {
  milk_type: 'Cow Milk',
  quantity_liters: '1',
  delivery_slot: 'Morning',
  delivery_address: '',
  frequency: 'daily',
  active_days: [],
  start_date: today,
  end_date: '',
}

function getAuthHeaders() {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${sessionStorage.getItem('milk_token') || ''}`,
  }
}

function frequencyLabel(sub: Subscription): string {
  if (sub.frequency === 'daily') return 'Every day'
  if (sub.frequency === 'weekdays') return 'Mon - Fri'
  if (sub.frequency === 'custom' && sub.active_days?.length)
    return sub.active_days.join(', ')
  return sub.frequency
}

function toEditForm(sub: Subscription): SubscriptionUpdateForm {
  return {
    milk_type: sub.milk_type,
    quantity_liters: String(sub.quantity_liters),
    delivery_slot: sub.delivery_slot || 'Morning',
    delivery_address: sub.delivery_address || '',
    frequency: sub.frequency,
    active_days: sub.active_days || [],
    end_date: sub.end_date || '',
  }
}

function statusBadge(sub: Subscription): { label: string; color: string; bg: string } {
  if (!sub.is_active) return { label: 'Cancelled', color: '#6b7280', bg: '#f3f4f6' }
  const todayStr = new Date().toISOString().split('T')[0]
  if (sub.paused_until && sub.paused_until >= todayStr)
    return { label: `Paused until ${sub.paused_until}`, color: '#92400e', bg: '#fffbeb' }
  return { label: 'Active', color: '#14532d', bg: '#f0fdf4' }
}

function CustomerSubscriptionScreen() {
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<SubscriptionForm>(emptyForm)
  const [pauseDate, setPauseDate] = useState<Record<number, string>>({})
  const [editingSubId, setEditingSubId] = useState<number | null>(null)
  const [editForm, setEditForm] = useState<SubscriptionUpdateForm>({
    milk_type: 'Cow Milk',
    quantity_liters: '1',
    delivery_slot: 'Morning',
    delivery_address: '',
    frequency: 'daily',
    active_days: [],
    end_date: '',
  })

  const loginUserName = sessionStorage.getItem('milk_user_name') || 'Customer'
  const loginRoleName = sessionStorage.getItem('milk_user_role') || 'customer'

  async function loadSubscriptions() {
    setIsLoading(true)
    try {
      const res = await fetch(`${API_URL}/subscriptions/me`, {
        headers: getAuthHeaders(),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to load subscriptions')
      setSubscriptions(data)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Something went wrong', 'error')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => { loadSubscriptions() }, [])

  function toggleDay(day: string) {
    setForm(prev => ({
      ...prev,
      active_days: prev.active_days.includes(day)
        ? prev.active_days.filter(d => d !== day)
        : [...prev.active_days, day],
    }))
  }

  function toggleEditDay(day: string) {
    setEditForm(prev => ({
      ...prev,
      active_days: prev.active_days.includes(day)
        ? prev.active_days.filter(d => d !== day)
        : [...prev.active_days, day],
    }))
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (form.frequency === 'custom' && form.active_days.length === 0) {
      showToast('Select at least one delivery day for custom frequency.', 'error')
      return
    }
    setIsSubmitting(true)
    try {
      const body: Record<string, unknown> = {
        milk_type: form.milk_type,
        quantity_liters: Number(form.quantity_liters),
        delivery_slot: form.delivery_slot || null,
        delivery_address: form.delivery_address.trim() || null,
        frequency: form.frequency,
        active_days: form.frequency === 'custom' ? form.active_days : null,
        start_date: form.start_date,
        end_date: form.end_date || null,
      }
      const res = await fetch(`${API_URL}/subscriptions/create_subscription`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to create subscription')
      showToast('Subscription created successfully.')
      setShowForm(false)
      setForm(emptyForm)
      await loadSubscriptions()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create subscription', 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handlePause(subId: number) {
    const until = pauseDate[subId]
    if (!until) { showToast('Select a pause-until date first.', 'error'); return }
    try {
      const res = await fetch(`${API_URL}/subscriptions/${subId}/pause`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ paused_until: until }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to pause')
      showToast('Subscription paused.')
      await loadSubscriptions()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to pause', 'error')
    }
  }

  async function handleResume(subId: number) {
    try {
      const res = await fetch(`${API_URL}/subscriptions/${subId}/resume`, {
        method: 'PUT',
        headers: getAuthHeaders(),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to resume')
      showToast('Subscription resumed.')
      await loadSubscriptions()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to resume', 'error')
    }
  }

  async function handleCancel(subId: number) {
    if (!window.confirm('Cancel this subscription? You can create a new one anytime.')) return
    try {
      const res = await fetch(`${API_URL}/subscriptions/${subId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.detail || 'Failed to cancel')
      }
      showToast('Subscription cancelled.')
      await loadSubscriptions()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to cancel', 'error')
    }
  }

  function startEdit(sub: Subscription) {
    setEditingSubId(sub.id)
    setEditForm(toEditForm(sub))
  }

  function stopEdit() {
    setEditingSubId(null)
  }

  async function handleUpdate(subId: number, e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (editForm.frequency === 'custom' && editForm.active_days.length === 0) {
      showToast('Select at least one delivery day for custom frequency.', 'error')
      return
    }

    const quantity = Number(editForm.quantity_liters)
    if (!Number.isFinite(quantity) || quantity <= 0) {
      showToast('Quantity must be greater than 0.', 'error')
      return
    }

    try {
      const res = await fetch(`${API_URL}/subscriptions/${subId}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          milk_type: editForm.milk_type,
          quantity_liters: quantity,
          delivery_slot: editForm.delivery_slot || null,
          delivery_address: editForm.delivery_address.trim() || null,
          frequency: editForm.frequency,
          active_days: editForm.frequency === 'custom' ? editForm.active_days : null,
          end_date: editForm.end_date || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to update plan')
      showToast('Subscription updated successfully.')
      setEditingSubId(null)
      await loadSubscriptions()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update plan', 'error')
    }
  }

  const active = subscriptions.filter(s => s.is_active)
  const inactive = subscriptions.filter(s => !s.is_active)

  return (
    <main className="customer-home-page">

      <section className="customer-hero">
        <div className="hero-topline">
          <p className="kicker">Milk App</p>
          <ProfileMenu userName={loginUserName} roleLabel={loginRoleName} />
        </div>
        <h1>My Subscriptions</h1>
        <p className="subtitle">
          Set up a recurring milk plan. Deliveries are auto-scheduled - no need to place orders manually.
        </p>
        <div className="dashboard-actions">
          <Link to="/customer-dashboard" className="ghost-link">Back to Dashboard</Link>
          <button
            type="button"
            className="ghost-link"
            onClick={() => { setShowForm(s => !s) }}
          >
            {showForm ? 'Close' : '+ New Plan'}
          </button>
        </div>
      </section>

      {showForm && active.length === 0 && (
        <section className="register-panel" style={{ maxWidth: 560, justifySelf: 'center', width: '100%' }}>
          <h2>New Delivery Plan</h2>
          <form className="register-form" onSubmit={handleCreate}>

            <label>
              Milk Type
              <select
                value={form.milk_type}
                onChange={e => setForm(p => ({ ...p, milk_type: e.target.value }))}
                required
                style={{ borderRadius: 14, border: '1px solid #cfe2d9', background: '#f7fbf9', padding: '13px 14px', font: 'inherit', fontSize: '1rem', color: '#1e3b2f' }}
              >
                {MILK_TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
            </label>

            <label>
              Quantity per delivery (Liters)
              <input
                type="number" min="0.5" step="0.5"
                value={form.quantity_liters}
                onChange={e => setForm(p => ({ ...p, quantity_liters: e.target.value }))}
                required
              />
            </label>

            <label>
              Delivery Slot
              <select
                value={form.delivery_slot}
                onChange={e => setForm(p => ({ ...p, delivery_slot: e.target.value }))}
                style={{ borderRadius: 14, border: '1px solid #cfe2d9', background: '#f7fbf9', padding: '13px 14px', font: 'inherit', fontSize: '1rem', color: '#1e3b2f' }}
              >
                <option>Morning</option>
                <option>Evening</option>
              </select>
            </label>

            <label>
              Delivery Address
              <input
                type="text"
                placeholder="Leave blank to use profile address"
                value={form.delivery_address}
                onChange={e => setForm(p => ({ ...p, delivery_address: e.target.value }))}
              />
            </label>

            <label>
              Frequency
              <select
                value={form.frequency}
                onChange={e => setForm(p => ({ ...p, frequency: e.target.value, active_days: [] }))}
                style={{ borderRadius: 14, border: '1px solid #cfe2d9', background: '#f7fbf9', padding: '13px 14px', font: 'inherit', fontSize: '1rem', color: '#1e3b2f' }}
              >
                <option value="daily">Daily - every day</option>
                <option value="weekdays">Weekdays only (Mon - Fri)</option>
                <option value="custom">Custom days</option>
              </select>
            </label>

            {form.frequency === 'custom' && (
              <div>
                <p style={{ margin: '0 0 10px', color: '#2f5244', fontWeight: 600, fontSize: '0.94rem' }}>
                  Delivery days
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {DAYS.map(day => (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleDay(day)}
                      style={{
                        padding: '7px 16px',
                        borderRadius: 999,
                        border: '1px solid',
                        borderColor: form.active_days.includes(day) ? '#2f8a5d' : '#cfe2d9',
                        background: form.active_days.includes(day)
                          ? 'linear-gradient(135deg,#2f8a5d,#58ad85)'
                          : '#f7fbf9',
                        color: form.active_days.includes(day) ? '#fff' : '#2f5244',
                        fontWeight: 600,
                        cursor: 'pointer',
                        fontSize: '0.9rem',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {day}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label>
                Start Date
                <input type="date" value={form.start_date} min={today}
                  onChange={e => setForm(p => ({ ...p, start_date: e.target.value }))} required />
              </label>
              <label>
                End Date <span style={{ fontWeight: 400, color: '#7da090' }}>(optional)</span>
                <input type="date" value={form.end_date} min={form.start_date || today}
                  onChange={e => setForm(p => ({ ...p, end_date: e.target.value }))} />
              </label>
            </div>

            <button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating plan...' : 'Start Subscription'}
            </button>

          </form>
        </section>
      )}

      {isLoading && <p className="status">Loading your plans...</p>}

      {!isLoading && active.length === 0 && (
        <section className="customer-schedule-card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <p style={{ fontSize: '2rem', margin: '0 0 0.5rem' }}>🥛</p>
          <h3 style={{ margin: '0 0 0.4rem', color: '#1b4735' }}>No active plans yet</h3>
          <p style={{ color: '#537565', margin: '0 0 1.4rem' }}>
            Set up a recurring delivery plan and milk will be scheduled automatically every day.
          </p>
          <button
            type="button"
            className="ghost-link"
            style={{ margin: '0 auto' }}
            onClick={() => { setShowForm(true) }}
          >
            + Create Your First Plan
          </button>
        </section>
      )}

      {active.length > 0 && (
        <section className="customer-schedule-card">
          <div className="dashboard-table-head">
            <h3>Active Plans</h3>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', color: '#537565' }}>
                {active.length} plan{active.length !== 1 ? 's' : ''}
              </span>
              <button
                type="button"
                className="ghost-link"
                style={{ fontSize: '0.85rem', padding: '4px 14px' }}
                onClick={() => { setShowForm(s => !s) }}
              >
                {showForm ? 'Close' : '+ Add Plan'}
              </button>
            </div>
          </div>

          {showForm && (
            <div style={{ borderRadius: 14, border: '1px solid #cfe2d9', background: '#f7fbf9', padding: '1.4rem', marginBottom: '1rem' }}>
              <h3 style={{ margin: '0 0 1rem', color: '#122f26', fontSize: '1.1rem' }}>New Delivery Plan</h3>
              <form className="register-form" onSubmit={handleCreate}>
                <label>
                  Milk Type
                  <select value={form.milk_type} onChange={e => setForm(p => ({ ...p, milk_type: e.target.value }))} required
                    style={{ borderRadius: 14, border: '1px solid #cfe2d9', background: '#fff', padding: '13px 14px', font: 'inherit', fontSize: '1rem', color: '#1e3b2f' }}>
                    {MILK_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </label>
                <label>
                  Quantity per delivery (Liters)
                  <input type="number" min="0.5" step="0.5" value={form.quantity_liters}
                    onChange={e => setForm(p => ({ ...p, quantity_liters: e.target.value }))} required />
                </label>
                <label>
                  Delivery Slot
                  <select value={form.delivery_slot} onChange={e => setForm(p => ({ ...p, delivery_slot: e.target.value }))}
                    style={{ borderRadius: 14, border: '1px solid #cfe2d9', background: '#fff', padding: '13px 14px', font: 'inherit', fontSize: '1rem', color: '#1e3b2f' }}>
                    <option>Morning</option>
                    <option>Evening</option>
                  </select>
                </label>
                <label>
                  Delivery Address
                  <input type="text" placeholder="Leave blank to use profile address" value={form.delivery_address}
                    onChange={e => setForm(p => ({ ...p, delivery_address: e.target.value }))} />
                </label>
                <label>
                  Frequency
                  <select value={form.frequency} onChange={e => setForm(p => ({ ...p, frequency: e.target.value, active_days: [] }))}
                    style={{ borderRadius: 14, border: '1px solid #cfe2d9', background: '#fff', padding: '13px 14px', font: 'inherit', fontSize: '1rem', color: '#1e3b2f' }}>
                    <option value="daily">Daily - every day</option>
                    <option value="weekdays">Weekdays only (Mon - Fri)</option>
                    <option value="custom">Custom days</option>
                  </select>
                </label>
                {form.frequency === 'custom' && (
                  <div>
                    <p style={{ margin: '0 0 10px', color: '#2f5244', fontWeight: 600, fontSize: '0.94rem' }}>Delivery days</p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {DAYS.map(day => (
                        <button key={day} type="button" onClick={() => toggleDay(day)}
                          style={{ padding: '7px 16px', borderRadius: 999, border: '1px solid', cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem', transition: 'all 0.15s ease',
                            borderColor: form.active_days.includes(day) ? '#2f8a5d' : '#cfe2d9',
                            background: form.active_days.includes(day) ? 'linear-gradient(135deg,#2f8a5d,#58ad85)' : '#fff',
                            color: form.active_days.includes(day) ? '#fff' : '#2f5244' }}>
                          {day}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <label>Start Date<input type="date" value={form.start_date} min={today} onChange={e => setForm(p => ({ ...p, start_date: e.target.value }))} required /></label>
                  <label>End Date <span style={{ fontWeight: 400, color: '#7da090' }}>(opt.)</span><input type="date" value={form.end_date} min={form.start_date || today} onChange={e => setForm(p => ({ ...p, end_date: e.target.value }))} /></label>
                </div>
                <button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Creating...' : 'Start Subscription'}
                </button>
              </form>
            </div>
          )}
          <div className="delivery-list">
            {active.map(sub => {
              const badge = statusBadge(sub)
              const todayStr = new Date().toISOString().split('T')[0]
              const isPaused = !!(sub.paused_until && sub.paused_until >= todayStr)
              const isEditing = editingSubId === sub.id
              return (
                <div key={sub.id} style={{ border: '1px solid #e3eee9', borderRadius: 14, padding: '14px 16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                    <div>
                      <strong style={{ color: '#1b4735', fontSize: '1rem' }}>
                        {sub.milk_type} - {sub.quantity_liters}L
                      </strong>
                      <p style={{ margin: '3px 0 0', color: '#537565', fontSize: '0.88rem' }}>
                        {frequencyLabel(sub)} &nbsp;|&nbsp; {sub.delivery_slot || 'Morning'} &nbsp;|&nbsp; From {sub.start_date}{sub.end_date ? ` to ${sub.end_date}` : ''}
                      </p>
                    </div>
                    <span style={{
                      padding: '3px 12px', borderRadius: 999, fontSize: '0.8rem', fontWeight: 700,
                      color: badge.color, background: badge.bg, whiteSpace: 'nowrap',
                    }}>
                      {badge.label}
                    </span>
                  </div>

                  {isEditing && (
                    <form onSubmit={(e) => handleUpdate(sub.id, e)} style={{ border: '1px solid #d7e7df', borderRadius: 12, background: '#f7fbf9', padding: '12px', marginTop: 10 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
                        <label>
                          Milk Type
                          <select
                            value={editForm.milk_type}
                            onChange={e => setEditForm(p => ({ ...p, milk_type: e.target.value }))}
                            required
                            style={{ borderRadius: 10, border: '1px solid #cfe2d9', background: '#fff', padding: '10px 12px', font: 'inherit', fontSize: '0.95rem', color: '#1e3b2f' }}
                          >
                            {MILK_TYPES.map(t => <option key={t}>{t}</option>)}
                          </select>
                        </label>
                        <label>
                          Quantity (Liters)
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            value={editForm.quantity_liters}
                            onChange={e => setEditForm(p => ({ ...p, quantity_liters: e.target.value }))}
                            required
                          />
                        </label>
                        <label>
                          Delivery Slot
                          <select
                            value={editForm.delivery_slot}
                            onChange={e => setEditForm(p => ({ ...p, delivery_slot: e.target.value }))}
                            style={{ borderRadius: 10, border: '1px solid #cfe2d9', background: '#fff', padding: '10px 12px', font: 'inherit', fontSize: '0.95rem', color: '#1e3b2f' }}
                          >
                            <option>Morning</option>
                            <option>Evening</option>
                          </select>
                        </label>
                        <label>
                          End Date (optional)
                          <input
                            type="date"
                            min={today}
                            value={editForm.end_date}
                            onChange={e => setEditForm(p => ({ ...p, end_date: e.target.value }))}
                          />
                        </label>
                      </div>

                      <label style={{ marginTop: 10, display: 'block' }}>
                        Delivery Address
                        <input
                          type="text"
                          placeholder="Leave blank to use profile address"
                          value={editForm.delivery_address}
                          onChange={e => setEditForm(p => ({ ...p, delivery_address: e.target.value }))}
                        />
                      </label>

                      <label style={{ marginTop: 10, display: 'block' }}>
                        Frequency
                        <select
                          value={editForm.frequency}
                          onChange={e => setEditForm(p => ({ ...p, frequency: e.target.value, active_days: [] }))}
                          style={{ borderRadius: 10, border: '1px solid #cfe2d9', background: '#fff', padding: '10px 12px', font: 'inherit', fontSize: '0.95rem', color: '#1e3b2f' }}
                        >
                          <option value="daily">Daily - every day</option>
                          <option value="weekdays">Weekdays only (Mon - Fri)</option>
                          <option value="custom">Custom days</option>
                        </select>
                      </label>

                      {editForm.frequency === 'custom' && (
                        <div style={{ marginTop: 10 }}>
                          <p style={{ margin: '0 0 8px', color: '#2f5244', fontWeight: 600, fontSize: '0.9rem' }}>Delivery days</p>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {DAYS.map(day => (
                              <button
                                key={day}
                                type="button"
                                onClick={() => toggleEditDay(day)}
                                style={{
                                  padding: '6px 14px',
                                  borderRadius: 999,
                                  border: '1px solid',
                                  borderColor: editForm.active_days.includes(day) ? '#2f8a5d' : '#cfe2d9',
                                  background: editForm.active_days.includes(day)
                                    ? 'linear-gradient(135deg,#2f8a5d,#58ad85)'
                                    : '#fff',
                                  color: editForm.active_days.includes(day) ? '#fff' : '#2f5244',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  fontSize: '0.86rem',
                                }}
                              >
                                {day}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                        <button type="submit" className="ghost-link" style={{ fontSize: '0.85rem', padding: '5px 14px' }}>
                          Save Changes
                        </button>
                        <button
                          type="button"
                          onClick={stopEdit}
                          style={{ padding: '5px 14px', borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', color: '#374151', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}
                        >
                          Discard
                        </button>
                      </div>
                    </form>
                  )}

                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
                    {!isEditing && (
                      <button
                        type="button"
                        className="ghost-link"
                        style={{ fontSize: '0.88rem', padding: '5px 14px' }}
                        onClick={() => startEdit(sub)}
                      >
                        Edit Plan
                      </button>
                    )}
                    {isPaused ? (
                      <button type="button" className="ghost-link" style={{ fontSize: '0.88rem', padding: '5px 14px' }}
                        onClick={() => handleResume(sub.id)}>
                        Resume Delivery
                      </button>
                    ) : (
                      <>
                        <input type="date" min={today} value={pauseDate[sub.id] || ''}
                          onChange={e => setPauseDate(p => ({ ...p, [sub.id]: e.target.value }))}
                          style={{ borderRadius: 8, border: '1px solid #cfe2d9', padding: '5px 10px', fontSize: '0.88rem', color: '#1e3b2f' }} />
                        <button type="button" className="ghost-link" style={{ fontSize: '0.88rem', padding: '5px 14px' }}
                          onClick={() => handlePause(sub.id)}>
                          Pause until date
                        </button>
                      </>
                    )}
                    <button type="button" onClick={() => handleCancel(sub.id)}
                      style={{ padding: '5px 14px', borderRadius: 8, border: '1px solid #fca5a5', background: '#fff1f1', color: '#b91c1c', fontSize: '0.88rem', fontWeight: 600, cursor: 'pointer' }}>
                      Cancel Plan
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {inactive.length > 0 && (
        <section className="customer-schedule-card">
          <div className="dashboard-table-head">
            <h3>Past Plans</h3>
          </div>
          <div className="delivery-list">
            {inactive.map(sub => (
              <div key={sub.id} style={{ border: '1px solid #e5e7eb', borderRadius: 14, padding: '12px 16px', opacity: 0.65 }}>
                <strong style={{ color: '#6b7280' }}>{sub.milk_type} - {sub.quantity_liters}L</strong>
                <p style={{ margin: '2px 0 0', color: '#9ca3af', fontSize: '0.85rem' }}>
                  {frequencyLabel(sub)} &nbsp;|&nbsp; {sub.start_date}{sub.end_date ? ` - ${sub.end_date}` : ''} &nbsp;|&nbsp; Cancelled
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

    </main>
  )
}

export default CustomerSubscriptionScreen
