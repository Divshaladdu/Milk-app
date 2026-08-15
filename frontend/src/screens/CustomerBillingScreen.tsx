import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import ProfileMenu from '../components/ProfileMenu'
import { showToast } from '../components/Toast'
import API_URL from '../config'

type Bill = {
  id: number; user_id: number; month: number; year: number
  total_orders: number; total_liters: number; total_amount: number
  paid_amount: number; payment_status: string; invoice_number: string | null
  generated_at: string
}

const MONTHS = ['', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December']

function getAuthHeaders() {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('milk_token') || ''}` }
}

function CustomerBillingScreen() {
  const [bills, setBills] = useState<Bill[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const userId = sessionStorage.getItem('milk_user_id')
  const role = (sessionStorage.getItem('milk_user_role') || 'customer').toLowerCase()
  const loginUserName = sessionStorage.getItem('milk_user_name') || 'Customer'

  async function loadBills() {
    if (!userId) return
    setIsLoading(true)
    try {
      const res = await fetch(`${API_URL}/billing/user/${userId}`, { headers: getAuthHeaders() })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to load bills')
      setBills(data)
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed to load', 'error') }
    finally { setIsLoading(false) }
  }

  useEffect(() => { loadBills() }, [userId])

  async function handleDownloadPDF(billId: number) {
    try {
      const res = await fetch(`${API_URL}/billing/${billId}/pdf`, { headers: getAuthHeaders() })
      if (!res.ok) throw new Error('Failed to download')
      const blob = await res.blob()
      const cd = res.headers.get('content-disposition') || ''
      const match = cd.match(/filename="?([^";]+)"?/i)
      const filename = match?.[1] || `bill-${billId}.pdf`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = filename
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      URL.revokeObjectURL(url)
      showToast('Bill downloaded.')
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed', 'error') }
  }

  const backPath = role === 'admin' ? '/dashboard' : '/customer-dashboard'

  const totalDue = bills.reduce((s, b) => s + b.total_amount - b.paid_amount, 0)

  return (
    <main className="customer-home-page">
      <section className="customer-hero">
        <div className="hero-topline">
          <p className="kicker">Milk App</p>
          <ProfileMenu userName={loginUserName} roleLabel={role} />
        </div>
        <h1>My Monthly Bills</h1>
        <p className="subtitle">View your milk delivery bills and download PDF invoices.</p>
        <div className="dashboard-actions">
          <Link to={backPath} className="ghost-link">Back to Dashboard</Link>
        </div>
      </section>

      {totalDue > 0 && (
        <section className="milk-card splash" style={{ borderRadius: 18, padding: '1.2rem 1.5rem' }}>
          <p className="label">Outstanding Balance</p>
          <h2 style={{ color: '#dc2626' }}>₹{totalDue.toFixed(2)}</h2>
          <p className="muted">Across {bills.filter(b => b.payment_status !== 'paid').length} unpaid bill(s)</p>
        </section>
      )}

      <section className="customer-schedule-card">
        <div className="dashboard-table-head"><h3>All Bills</h3></div>
        {isLoading && <p className="status">Loading your bills...</p>}
        {!isLoading && bills.length === 0 && (
          <p className="status">No bills yet. Bills are generated monthly by the admin.</p>
        )}
        {bills.length > 0 && (
          <div className="delivery-list">
            {bills.map(b => {
              const balance = b.total_amount - b.paid_amount
              const statusColor = b.payment_status === 'paid' ? '#14532d' : b.payment_status === 'partial' ? '#92400e' : '#7f1d1d'
              const statusBg = b.payment_status === 'paid' ? '#f0fdf4' : b.payment_status === 'partial' ? '#fffbeb' : '#fef2f2'
              return (
                <div key={b.id} style={{ border: '1px solid #e3eee9', borderRadius: 14, padding: '14px 16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                    <div>
                      <strong style={{ color: '#1b4735', fontSize: '1rem' }}>
                        {MONTHS[b.month]} {b.year}
                      </strong>
                      <p style={{ margin: '3px 0 0', color: '#537565', fontSize: '0.88rem' }}>
                        {b.total_orders} orders &nbsp;|&nbsp; {b.total_liters}L delivered
                      </p>
                    </div>
                    <span style={{ padding: '3px 12px', borderRadius: 999, fontSize: '0.8rem', fontWeight: 700, color: statusColor, background: statusBg }}>
                      {b.payment_status}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 24, marginBottom: 10, fontSize: '0.9rem' }}>
                    <span>Total: <strong>₹{b.total_amount.toFixed(2)}</strong></span>
                    <span>Paid: <strong style={{ color: '#16a34a' }}>₹{b.paid_amount.toFixed(2)}</strong></span>
                    {balance > 0 && <span>Due: <strong style={{ color: '#dc2626' }}>₹{balance.toFixed(2)}</strong></span>}
                  </div>
                  <button type="button" className="ghost-link" style={{ fontSize: '0.85rem', padding: '5px 14px' }}
                    onClick={() => handleDownloadPDF(b.id)}>
                    Download PDF Invoice
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </main>
  )
}

export default CustomerBillingScreen
