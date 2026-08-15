import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import ProfileMenu from '../components/ProfileMenu'
import { showToast } from '../components/Toast'
import API_URL from '../config'

type Zone = { id: number; zone_name: string; description: string | null; sort_order: number }
type User = { id: number; full_name: string; email: string | null; phone_number: string | null; zone_id: number | null; delivery_sequence: number }
type Delivery = {
  order_id: number; user_id: number; customer_name: string; phone_number: string
  address: string; city: string; zone_name: string; milk_type: string
  quantity_liters: number; delivery_slot: string; status: string; payment_status: string
}

function getAuthHeaders() {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('milk_token') || ''}` }
}

const today = new Date().toISOString().split('T')[0]

function AdminDeliveryScreen() {
  const [zones, setZones] = useState<Zone[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [deliveries, setDeliveries] = useState<Delivery[]>([])
  const [routeDate, setRouteDate] = useState(today)
  const [totalDeliveries, setTotalDeliveries] = useState(0)
  const [newZoneName, setNewZoneName] = useState('')
  const [newZoneOrder, setNewZoneOrder] = useState('0')
  const [isLoadingRoute, setIsLoadingRoute] = useState(false)
  const [isDownloading, setIsDownloading] = useState(false)
  const [activeTab, setActiveTab] = useState<'zones' | 'assign' | 'route'>('route')

  const loginUserName = sessionStorage.getItem('milk_user_name') || 'Admin'
  const loginRoleName = sessionStorage.getItem('milk_user_role') || 'admin'

  async function loadZones() {
    try {
      const res = await fetch(`${API_URL}/delivery/zones`, { headers: getAuthHeaders() })
      const data = await res.json()
      if (res.ok) setZones(data)
    } catch { /* ignore */ }
  }

  async function loadUsers() {
    try {
      const res = await fetch(`${API_URL}/users`, { headers: getAuthHeaders() })
      const data = await res.json()
      if (res.ok) setUsers(data.filter((u: User & { role_name?: string }) => (u.role_name || '').toLowerCase() === 'customer'))
    } catch { /* ignore */ }
  }

  async function loadRoute() {
    setIsLoadingRoute(true)
    try {
      const res = await fetch(`${API_URL}/delivery/route?target_date=${routeDate}`, { headers: getAuthHeaders() })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to load route')
      setDeliveries(data.deliveries)
      setTotalDeliveries(data.total)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load route', 'error')
    } finally {
      setIsLoadingRoute(false)
    }
  }

  useEffect(() => { loadZones(); loadUsers(); loadRoute() }, [])
  useEffect(() => { loadRoute() }, [routeDate])

  async function handleCreateZone(e: React.FormEvent) {
    e.preventDefault()
    if (!newZoneName.trim()) return
    try {
      const res = await fetch(`${API_URL}/delivery/zones`, {
        method: 'POST', headers: getAuthHeaders(),
        body: JSON.stringify({ zone_name: newZoneName.trim(), sort_order: Number(newZoneOrder) }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to create zone')
      showToast('Zone created.')
      setNewZoneName(''); setNewZoneOrder('0')
      await loadZones()
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed', 'error') }
  }

  async function handleDeleteZone(id: number) {
    if (!window.confirm('Delete this zone?')) return
    try {
      const res = await fetch(`${API_URL}/delivery/zones/${id}`, { method: 'DELETE', headers: getAuthHeaders() })
      if (!res.ok) { const d = await res.json(); throw new Error(d.detail) }
      showToast('Zone deleted.')
      await loadZones(); await loadUsers()
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed', 'error') }
  }

  async function handleAssignZone(userId: number, zoneId: string, seq: string) {
    try {
      const res = await fetch(`${API_URL}/delivery/users/${userId}/zone`, {
        method: 'PUT', headers: getAuthHeaders(),
        body: JSON.stringify({ zone_id: zoneId ? Number(zoneId) : null, delivery_sequence: Number(seq) || 0 }),
      })
      if (!res.ok) { const d = await res.json(); throw new Error(d.detail) }
      showToast('Zone assigned.')
      await loadUsers()
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed', 'error') }
  }

  async function handleDownloadPDF() {
    setIsDownloading(true)
    try {
      const res = await fetch(`${API_URL}/delivery/sheet/pdf?target_date=${routeDate}`, { headers: getAuthHeaders() })
      if (!res.ok) throw new Error('Failed to generate PDF')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = `delivery-sheet-${routeDate}.pdf`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      URL.revokeObjectURL(url)
      showToast('Delivery sheet downloaded.')
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed', 'error') }
    finally { setIsDownloading(false) }
  }

  const grouped = deliveries.reduce((acc, d) => {
    const z = d.zone_name; acc[z] = acc[z] || []; acc[z].push(d); return acc
  }, {} as Record<string, Delivery[]>)

  return (
    <main className="dashboard-page">
      <section className="dashboard-hero">
        <div className="hero-topline">
          <p className="kicker">Milk App</p>
          <ProfileMenu userName={loginUserName} roleLabel={loginRoleName} />
        </div>
        <h1>Delivery Management</h1>
        <p className="subtitle">Manage delivery zones, assign customers, and download daily route sheets.</p>
        <div className="dashboard-actions">
          <Link to="/dashboard" className="ghost-link">Back to Dashboard</Link>
        </div>
      </section>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {(['route', 'zones', 'assign'] as const).map(tab => (
          <button key={tab} type="button" onClick={() => setActiveTab(tab)}
            style={{ padding: '8px 20px', borderRadius: 999, border: '1px solid', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer',
              borderColor: activeTab === tab ? '#2f8a5d' : '#cfe2d9',
              background: activeTab === tab ? 'linear-gradient(135deg,#2f8a5d,#58ad85)' : '#f7fbf9',
              color: activeTab === tab ? '#fff' : '#2f5244' }}>
            {tab === 'route' ? "Today's Route" : tab === 'zones' ? 'Manage Zones' : 'Assign Customers'}
          </button>
        ))}
      </div>

      {/* Today's Route */}
      {activeTab === 'route' && (
        <section className="dashboard-table-card">
          <div className="dashboard-table-head">
            <h3>Delivery Route</h3>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input type="date" value={routeDate} onChange={e => setRouteDate(e.target.value)}
                style={{ borderRadius: 8, border: '1px solid #cfe2d9', padding: '6px 10px', fontSize: '0.88rem' }} />
              <span style={{ fontSize: '0.85rem', color: '#537565' }}>{totalDeliveries} deliveries</span>
              <button className="ghost-link" type="button" onClick={handleDownloadPDF} disabled={isDownloading}
                style={{ fontSize: '0.85rem', padding: '5px 14px' }}>
                {isDownloading ? 'Generating...' : 'Download PDF'}
              </button>
            </div>
          </div>
          {isLoadingRoute && <p className="status">Loading route...</p>}
          {!isLoadingRoute && deliveries.length === 0 && <p className="status">No deliveries for this date.</p>}
          {Object.entries(grouped).map(([zone, items]) => (
            <div key={zone} style={{ marginBottom: '1.2rem' }}>
              <p style={{ fontWeight: 700, color: '#1b4735', margin: '0.8rem 0 0.4rem', fontSize: '0.95rem' }}>
                📍 {zone} ({items.length})
              </p>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>#</th><th>Customer</th><th>Phone</th><th>Address</th><th>Milk</th><th>Qty</th><th>Slot</th><th>Payment</th></tr></thead>
                  <tbody>
                    {items.map((d, i) => (
                      <tr key={d.order_id}>
                        <td>{i + 1}</td><td>{d.customer_name}</td><td>{d.phone_number || '-'}</td>
                        <td>{d.address}</td><td>{d.milk_type}</td><td>{d.quantity_liters}L</td>
                        <td>{d.delivery_slot}</td>
                        <td style={{ color: d.payment_status === 'paid' ? '#16a34a' : '#d97706', fontWeight: 600 }}>{d.payment_status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Manage Zones */}
      {activeTab === 'zones' && (
        <section className="dashboard-table-card">
          <div className="dashboard-table-head"><h3>Delivery Zones</h3></div>
          <form onSubmit={handleCreateZone} style={{ display: 'flex', gap: 8, marginBottom: '1rem', flexWrap: 'wrap' }}>
            <input placeholder="Zone name (e.g. Zone A, Whitefield)" value={newZoneName}
              onChange={e => setNewZoneName(e.target.value)} required
              style={{ flex: 1, minWidth: 200, borderRadius: 8, border: '1px solid #cfe2d9', padding: '8px 12px' }} />
            <input type="number" placeholder="Sort order" value={newZoneOrder} min="0"
              onChange={e => setNewZoneOrder(e.target.value)}
              style={{ width: 110, borderRadius: 8, border: '1px solid #cfe2d9', padding: '8px 12px' }} />
            <button type="submit" className="ghost-link">+ Add Zone</button>
          </form>
          {zones.length === 0 && <p className="status">No zones yet. Add your first zone above.</p>}
          {zones.map(z => (
            <div key={z.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: 10, border: '1px solid #e3eee9', marginBottom: 8 }}>
              <div>
                <strong style={{ color: '#1b4735' }}>{z.zone_name}</strong>
                <span style={{ marginLeft: 12, color: '#7da090', fontSize: '0.85rem' }}>Sort: {z.sort_order}</span>
                {z.description && <span style={{ marginLeft: 8, color: '#999', fontSize: '0.85rem' }}>{z.description}</span>}
              </div>
              <button type="button" onClick={() => handleDeleteZone(z.id)}
                style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid #fca5a5', background: '#fff1f1', color: '#b91c1c', cursor: 'pointer', fontSize: '0.85rem' }}>
                Delete
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Assign Customers */}
      {activeTab === 'assign' && (
        <section className="dashboard-table-card">
          <div className="dashboard-table-head"><h3>Assign Customers to Zones</h3></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Customer</th><th>Phone</th><th>Zone</th><th>Sequence</th><th>Save</th></tr></thead>
              <tbody>
                {users.map(u => <AssignRow key={u.id} user={u} zones={zones} onSave={handleAssignZone} />)}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  )
}

function AssignRow({ user, zones, onSave }: { user: User; zones: Zone[]; onSave: (id: number, zone: string, seq: string) => void }) {
  const [zoneId, setZoneId] = useState(String(user.zone_id || ''))
  const [seq, setSeq] = useState(String(user.delivery_sequence))
  return (
    <tr>
      <td>{user.full_name}</td>
      <td>{user.phone_number || '-'}</td>
      <td>
        <select value={zoneId} onChange={e => setZoneId(e.target.value)}
          style={{ borderRadius: 6, border: '1px solid #cfe2d9', padding: '4px 8px', fontSize: '0.88rem' }}>
          <option value="">-- Unassigned --</option>
          {zones.map(z => <option key={z.id} value={String(z.id)}>{z.zone_name}</option>)}
        </select>
      </td>
      <td>
        <input type="number" min="0" value={seq} onChange={e => setSeq(e.target.value)}
          style={{ width: 60, borderRadius: 6, border: '1px solid #cfe2d9', padding: '4px 8px', fontSize: '0.88rem' }} />
      </td>
      <td>
        <button type="button" className="ghost-link" style={{ fontSize: '0.82rem', padding: '4px 12px' }}
          onClick={() => onSave(user.id, zoneId, seq)}>Save</button>
      </td>
    </tr>
  )
}

export default AdminDeliveryScreen
