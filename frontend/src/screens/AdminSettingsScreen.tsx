import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import ProfileMenu from '../components/ProfileMenu'
import { showToast } from '../components/Toast'
import API_URL from '../config'

type MilkRate = { milk_type: string; rate_per_liter: number; updated_at: string }

const MILK_TYPES = ['Cow Milk', 'Buffalo Milk', 'Low Fat Milk', 'Toned Milk']

function getAuthHeaders() {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('milk_token') || ''}` }
}

function AdminSettingsScreen() {
  const [rates, setRates] = useState<MilkRate[]>([])
  const [editing, setEditing] = useState<Record<string, string>>({})
  const [isLoading, setIsLoading] = useState(true)
  const loginUserName = sessionStorage.getItem('milk_user_name') || 'Admin'
  const loginRoleName = sessionStorage.getItem('milk_user_role') || 'admin'

  async function loadRates() {
    setIsLoading(true)
    try {
      const res = await fetch(`${API_URL}/settings/milk-rates`, { headers: getAuthHeaders() })
      const data = await res.json()
      if (res.ok) {
        setRates(data)
        const map: Record<string, string> = {}
        data.forEach((r: MilkRate) => { map[r.milk_type] = String(r.rate_per_liter) })
        setEditing(map)
      }
    } catch { /* ignore */ }
    finally { setIsLoading(false) }
  }

  useEffect(() => { loadRates() }, [])

  async function handleSave(milkType: string) {
    const rate = parseFloat(editing[milkType] || '0')
    if (!rate || rate <= 0) { showToast('Rate must be greater than 0', 'error'); return }
    try {
      const encoded = encodeURIComponent(milkType)
      const res = await fetch(`${API_URL}/settings/milk-rates/${encoded}`, {
        method: 'PUT', headers: getAuthHeaders(),
        body: JSON.stringify({ rate_per_liter: rate }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to update')
      showToast(`${milkType} rate updated to ₹${rate}/L`)
      await loadRates()
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed', 'error') }
  }

  // Ensure all known types appear even if not yet in DB
  const rateMap = Object.fromEntries(rates.map(r => [r.milk_type, r]))
  const displayTypes = [...new Set([...MILK_TYPES, ...rates.map(r => r.milk_type)])]

  return (
    <main className="dashboard-page">
      <section className="dashboard-hero">
        <div className="hero-topline">
          <p className="kicker">Milk App</p>
          <ProfileMenu userName={loginUserName} roleLabel={loginRoleName} />
        </div>
        <h1>Settings</h1>
        <p className="subtitle">Configure milk rates per litre. Changes apply to all new orders immediately.</p>
        <div className="dashboard-actions">
          <Link to="/dashboard" className="ghost-link">Back to Dashboard</Link>
        </div>
      </section>

      <section className="dashboard-table-card" style={{ maxWidth: 560 }}>
        <div className="dashboard-table-head">
          <h3>Milk Rates (per Litre)</h3>
        </div>

        {isLoading && <p className="status">Loading rates...</p>}

        {!isLoading && displayTypes.map(milkType => {
          const existing = rateMap[milkType]
          const lastUpdated = existing
            ? new Date(existing.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
            : null

          return (
            <div key={milkType} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 0', borderBottom: '1px solid #e3eee9' }}>
              <div style={{ flex: 1 }}>
                <strong style={{ color: '#1b4735' }}>{milkType}</strong>
                {lastUpdated && <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#7da090' }}>Last updated: {lastUpdated}</p>}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ color: '#537565', fontWeight: 600 }}>₹</span>
                <input
                  type="number" min="1" step="0.5"
                  value={editing[milkType] ?? ''}
                  onChange={e => setEditing(p => ({ ...p, [milkType]: e.target.value }))}
                  style={{ width: 90, borderRadius: 8, border: '1px solid #cfe2d9', padding: '7px 10px', fontSize: '1rem', fontWeight: 700, color: '#1b4735', textAlign: 'right' }}
                />
                <span style={{ color: '#537565', fontSize: '0.85rem' }}>/L</span>
              </div>
              <button
                type="button"
                className="ghost-link"
                style={{ fontSize: '0.85rem', padding: '6px 16px' }}
                onClick={() => handleSave(milkType)}
              >
                Save
              </button>
            </div>
          )
        })}

        <p style={{ marginTop: '1.2rem', fontSize: '0.82rem', color: '#9ca3af' }}>
          Note: Changing a rate does not retroactively update existing orders.
        </p>
      </section>
    </main>
  )
}

export default AdminSettingsScreen
