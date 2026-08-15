import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { showToast } from '../components/Toast'
import ProfileMenu from '../components/ProfileMenu'
import API_URL from '../config'

type Subscription = {
  id: number
  user_id: number
  milk_type: string
  quantity_liters: number
  delivery_slot: string | null
  frequency: string
  active_days: string[] | null
  start_date: string
  end_date: string | null
  is_active: boolean
  paused_until: string | null
  created_at: string
}

type GenerateResult = {
  target_date: string
  orders_created: number
  subscriptions_skipped: number
}

function getAuthHeaders() {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${sessionStorage.getItem('milk_token') || ''}`,
  }
}

function AdminSubscriptionsScreen() {
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [generateDate, setGenerateDate] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const [generateResult, setGenerateResult] = useState<GenerateResult | null>(null)
  const [filterActive, setFilterActive] = useState<'all' | 'active' | 'inactive'>('all')

  async function loadSubscriptions() {
    setIsLoading(true)
    try {
      const res = await fetch(`${API_URL}/subscriptions`, { headers: getAuthHeaders() })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to load')
      setSubscriptions(data)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Something went wrong', 'error')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => { loadSubscriptions() }, [])

  async function handleGenerateOrders() {
    setGenerateResult(null)
    setIsGenerating(true)
    try {
      const url = generateDate
        ? `${API_URL}/subscriptions/generate-orders?target_date=${generateDate}`
        : `${API_URL}/subscriptions/generate-orders`
      const res = await fetch(url, { method: 'POST', headers: getAuthHeaders() })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to generate orders')
      setGenerateResult(data)
      showToast(`Orders generated for ${data.target_date}`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to generate orders', 'error')
    } finally {
      setIsGenerating(false)
    }
  }

  async function handleCancel(subId: number) {
    if (!window.confirm('Cancel this subscription?')) return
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

  const filtered = subscriptions.filter(s => {
    if (filterActive === 'active') return s.is_active
    if (filterActive === 'inactive') return !s.is_active
    return true
  })

  const totalActive = subscriptions.filter(s => s.is_active).length
  const totalPaused = subscriptions.filter(s => s.is_active && s.paused_until && s.paused_until >= new Date().toISOString().split('T')[0]).length

  return (
    <main className="dashboard-page">
      <section className="dashboard-hero">
        <div className="hero-topline">
          <p className="kicker">Milk App</p>
          <ProfileMenu userName={sessionStorage.getItem('milk_user_name') || 'Admin'} roleLabel={sessionStorage.getItem('milk_user_role') || 'admin'} />
        </div>
        <h1>Subscription Management</h1>
        <p className="subtitle">View all customer subscription plans and generate daily orders.</p>
        <div className="dashboard-actions">
          <Link to="/dashboard" className="ghost-link">Back to Dashboard</Link>
        </div>
      </section>

      <section className="dashboard-grid" aria-label="Subscription summary" style={{ marginBottom: '1.5rem' }}>
        <article className="stat-card">
          <p className="label">Total Subscriptions</p>
          <h2>{subscriptions.length}</h2>
        </article>
        <article className="stat-card">
          <p className="label">Active</p>
          <h2>{totalActive}</h2>
        </article>
        <article className="stat-card">
          <p className="label">Currently Paused</p>
          <h2>{totalPaused}</h2>
        </article>
      </section>

      {/* Generate orders panel */}
      <section style={{ maxWidth: 700, margin: '0 auto 2rem', background: 'var(--card-bg,#fff)', borderRadius: 12, padding: '1.2rem 1.5rem', boxShadow: '0 2px 10px rgba(0,0,0,.07)' }}>
        <h3 style={{ marginBottom: '0.8rem' }}>Generate Daily Orders</h3>
        <p style={{ color: '#555', marginBottom: '0.8rem' }}>Creates orders for all active subscriptions. Leave date blank to generate for tomorrow.</p>
        <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="date" value={generateDate} onChange={e => setGenerateDate(e.target.value)}
            style={{ borderRadius: 6, border: '1px solid #ccc', padding: '6px 10px' }} />
          <button className="ghost-link" type="button" onClick={handleGenerateOrders} disabled={isGenerating}>
            {isGenerating ? 'Generating…' : 'Generate Orders'}
          </button>
        </div>
        {generateResult && (
          <div style={{ marginTop: '0.8rem', background: '#f0fdf4', borderRadius: 8, padding: '0.7rem 1rem', color: '#134e3a' }}>
            <strong>Date:</strong> {generateResult.target_date} &nbsp;|&nbsp;
            <strong>Created:</strong> {generateResult.orders_created} &nbsp;|&nbsp;
            <strong>Skipped:</strong> {generateResult.subscriptions_skipped}
          </div>
        )}
      </section>

      {/* Filter */}
      <section style={{ maxWidth: 700, margin: '0 auto 1rem', display: 'flex', gap: '0.5rem' }}>
        {(['all', 'active', 'inactive'] as const).map(f => (
          <button key={f} type="button" onClick={() => setFilterActive(f)}
            style={{ padding: '4px 16px', borderRadius: 20, border: '1px solid #ccc', background: filterActive === f ? '#134e3a' : '#f0f0f0', color: filterActive === f ? '#fff' : '#333', cursor: 'pointer', textTransform: 'capitalize' }}>
            {f}
          </button>
        ))}
      </section>

      {/* Subscriptions table */}
      <section style={{ maxWidth: 700, margin: '0 auto' }}>
        {isLoading && <p className="status">Loading…</p>}
        {!isLoading && filtered.length === 0 && <p className="status">No subscriptions found.</p>}
        {filtered.map(sub => (
          <article key={sub.id} style={{ background: 'var(--card-bg,#fff)', borderRadius: 12, padding: '1rem 1.5rem', marginBottom: '0.8rem', boxShadow: '0 2px 8px rgba(0,0,0,.06)', borderLeft: `4px solid ${sub.is_active ? '#134e3a' : '#ccc'}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
              <strong>#{sub.id} — User #{sub.user_id}</strong>
              <span style={{ color: sub.is_active ? '#134e3a' : '#999', fontWeight: 600 }}>
                {!sub.is_active ? 'Cancelled' : sub.paused_until ? `Paused until ${sub.paused_until}` : 'Active'}
              </span>
            </div>
            <p style={{ margin: '0.2rem 0', color: '#444' }}>
              {sub.milk_type} — {sub.quantity_liters}L &nbsp;|&nbsp; {sub.frequency}
              {sub.frequency === 'custom' ? ` (${(sub.active_days || []).join(', ')})` : ''}
            </p>
            <p style={{ margin: '0.2rem 0', color: '#666', fontSize: '0.9rem' }}>
              Slot: {sub.delivery_slot || '—'} &nbsp;|&nbsp; {sub.start_date} {sub.end_date ? `→ ${sub.end_date}` : '(ongoing)'}
            </p>
            {sub.is_active && (
              <button type="button" onClick={() => handleCancel(sub.id)}
                style={{ marginTop: '0.6rem', padding: '3px 12px', borderRadius: 6, border: '1px solid #dc2626', background: 'transparent', color: '#dc2626', cursor: 'pointer', fontSize: '0.85rem' }}>
                Cancel
              </button>
            )}
          </article>
        ))}
      </section>
    </main>
  )
}

export default AdminSubscriptionsScreen
