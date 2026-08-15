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

function AdminBillingScreen() {
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [bills, setBills] = useState<Bill[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [payAmount, setPayAmount] = useState<Record<number, string>>({})

  const loginUserName = sessionStorage.getItem('milk_user_name') || 'Admin'
  const loginRoleName = sessionStorage.getItem('milk_user_role') || 'admin'

  async function loadBills() {
    setIsLoading(true)
    try {
      const res = await fetch(`${API_URL}/billing?month=${month}&year=${year}`, { headers: getAuthHeaders() })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to load bills')
      setBills(data)
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed to load', 'error') }
    finally { setIsLoading(false) }
  }

  useEffect(() => { loadBills() }, [month, year])

  async function handleGenerate() {
    setIsGenerating(true)
    try {
      const res = await fetch(`${API_URL}/billing/generate?month=${month}&year=${year}`, {
        method: 'POST', headers: getAuthHeaders(),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to generate')
      showToast(`Bills generated: ${data.bills_created} new, ${data.bills_updated} updated.`)
      await loadBills()
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed', 'error') }
    finally { setIsGenerating(false) }
  }

  async function handlePayment(billId: number) {
    const amt = parseFloat(payAmount[billId] || '0')
    if (!amt || amt <= 0) { showToast('Enter a valid amount.', 'error'); return }
    try {
      const res = await fetch(`${API_URL}/billing/${billId}/payment`, {
        method: 'POST', headers: getAuthHeaders(),
        body: JSON.stringify({ amount: amt, payment_method: 'cash' }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Failed to record payment')
      showToast('Payment recorded.')
      setPayAmount(p => ({ ...p, [billId]: '' }))
      await loadBills()
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed', 'error') }
  }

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
      showToast('Bill PDF downloaded.')
    } catch (err) { showToast(err instanceof Error ? err.message : 'Failed', 'error') }
  }

  const totalAmount = bills.reduce((s, b) => s + b.total_amount, 0)
  const totalPaid = bills.reduce((s, b) => s + b.paid_amount, 0)
  const unpaidCount = bills.filter(b => b.payment_status !== 'paid').length

  return (
    <main className="dashboard-page">
      <section className="dashboard-hero">
        <div className="hero-topline">
          <p className="kicker">Milk App</p>
          <ProfileMenu userName={loginUserName} roleLabel={loginRoleName} />
        </div>
        <h1>Monthly Billing</h1>
        <p className="subtitle">Generate and manage monthly milk bills for all customers.</p>
        <div className="dashboard-actions">
          <Link to="/dashboard" className="ghost-link">Back to Dashboard</Link>
        </div>
      </section>

      {/* Month selector + generate */}
      <section className="dashboard-table-card" style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap', padding: '1rem 1.2rem' }}>
        <select value={month} onChange={e => setMonth(Number(e.target.value))}
          style={{ borderRadius: 8, border: '1px solid #cfe2d9', padding: '8px 12px', fontSize: '0.95rem' }}>
          {MONTHS.slice(1).map((m, i) => <option key={i+1} value={i+1}>{m}</option>)}
        </select>
        <input type="number" value={year} min="2020" max="2099"
          onChange={e => setYear(Number(e.target.value))}
          style={{ width: 90, borderRadius: 8, border: '1px solid #cfe2d9', padding: '8px 12px', fontSize: '0.95rem' }} />
        <button className="ghost-link" type="button" onClick={handleGenerate} disabled={isGenerating}>
          {isGenerating ? 'Generating...' : `Generate ${MONTHS[month]} ${year} Bills`}
        </button>
      </section>

      {/* Summary stats */}
      <section className="dashboard-grid">
        <article className="stat-card">
          <p className="label">Total Bills</p><h2>{bills.length}</h2>
        </article>
        <article className="stat-card">
          <p className="label">Total Amount</p><h2>₹{totalAmount.toFixed(0)}</h2>
        </article>
        <article className="stat-card">
          <p className="label">Collected</p><h2>₹{totalPaid.toFixed(0)}</h2>
        </article>
        <article className="stat-card">
          <p className="label">Pending Customers</p><h2>{unpaidCount}</h2>
        </article>
      </section>

      {/* Bills table */}
      <section className="dashboard-table-card">
        <div className="dashboard-table-head">
          <h3>{MONTHS[month]} {year} Bills</h3>
        </div>
        {isLoading && <p className="status">Loading bills...</p>}
        {!isLoading && bills.length === 0 && (
          <p className="status">No bills for this period. Click Generate to create them.</p>
        )}
        {bills.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>User ID</th><th>Orders</th><th>Liters</th>
                  <th>Total</th><th>Paid</th><th>Balance</th><th>Status</th>
                  <th>Record Payment</th><th>PDF</th>
                </tr>
              </thead>
              <tbody>
                {bills.map(b => {
                  const balance = b.total_amount - b.paid_amount
                  const statusColor = b.payment_status === 'paid' ? '#16a34a' : b.payment_status === 'partial' ? '#d97706' : '#dc2626'
                  return (
                    <tr key={b.id}>
                      <td>#{b.user_id}</td>
                      <td>{b.total_orders}</td>
                      <td>{b.total_liters}L</td>
                      <td>₹{b.total_amount.toFixed(2)}</td>
                      <td>₹{b.paid_amount.toFixed(2)}</td>
                      <td style={{ fontWeight: 600, color: balance > 0 ? '#dc2626' : '#16a34a' }}>
                        ₹{balance.toFixed(2)}
                      </td>
                      <td><span style={{ fontWeight: 700, color: statusColor }}>{b.payment_status}</span></td>
                      <td>
                        {b.payment_status !== 'paid' && (
                          <div style={{ display: 'flex', gap: 4 }}>
                            <input type="number" min="1" step="0.01" placeholder="₹"
                              value={payAmount[b.id] || ''}
                              onChange={e => setPayAmount(p => ({ ...p, [b.id]: e.target.value }))}
                              style={{ width: 70, borderRadius: 6, border: '1px solid #cfe2d9', padding: '3px 6px', fontSize: '0.82rem' }} />
                            <button type="button" className="ghost-link" style={{ fontSize: '0.8rem', padding: '3px 10px' }}
                              onClick={() => handlePayment(b.id)}>Pay</button>
                          </div>
                        )}
                      </td>
                      <td>
                        <button type="button" className="ghost-link" style={{ fontSize: '0.8rem', padding: '3px 10px' }}
                          onClick={() => handleDownloadPDF(b.id)}>PDF</button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  )
}

export default AdminBillingScreen
