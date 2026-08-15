import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import ProfileMenu from '../components/ProfileMenu'
import API_URL from '../config'

type Order = {
  id: number
  order_no: string | null
  milk_type: string
  quantity_liters: number
  delivery_date: string
  delivery_slot: string | null
  status: string
  payment_status: string
}

function CustomerHome() {
  const [orders, setOrders] = useState<Order[]>([])
  const loginUserName = sessionStorage.getItem('milk_user_name') || 'Customer'
  const loginRoleName = sessionStorage.getItem('milk_user_role') || 'customer'
  const userId = sessionStorage.getItem('milk_user_id')
  const token = sessionStorage.getItem('milk_token') || ''

  useEffect(() => {
    if (!userId) return
    const today = new Date().toISOString().split('T')[0]
    fetch(`${API_URL}/orders/user/${userId}?from_date=${today}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.ok ? r.json() : [])
      .then(data => setOrders(Array.isArray(data) ? data.slice(0, 7) : []))
      .catch(() => { /* silently ignore on dashboard */ })
  }, [userId])

  const totalLiters = useMemo(() => orders.reduce((s, o) => s + Number(o.quantity_liters), 0), [orders])
  const nextOrder = orders[0]

  return (
    <main className="customer-home-page">
      <section className="customer-hero">
        <div className="hero-topline">
          <p className="kicker">Milk App</p>
          <ProfileMenu userName={loginUserName} roleLabel={loginRoleName} />
        </div>
        <h1>Fresh Milk Customer Dashboard</h1>
        <p className="subtitle">
          Track deliveries, see your upcoming orders, and manage your profile quickly.
        </p>
        <div className="dashboard-actions">
          <Link to="/my-orders" className="ghost-link">Create Order</Link>
          <Link to="/my-orders" className="ghost-link">My Orders</Link>
          <Link to="/my-subscriptions" className="ghost-link">My Subscriptions</Link>
          <Link to="/my-bills" className="ghost-link">My Bills</Link>
        </div>
      </section>

      <section className="milk-summary-grid" aria-label="Customer milk summary">
        <article className="milk-card splash">
          <p className="label">Upcoming Deliveries</p>
          <h2>{orders.length}</h2>
          <p className="muted">{totalLiters.toFixed(1)}L total scheduled</p>
        </article>
        <article className="milk-card">
          <p className="label">Next Delivery</p>
          {nextOrder ? (
            <>
              <h2>{new Date(nextOrder.delivery_date).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}</h2>
              <p className="muted">{nextOrder.quantity_liters}L {nextOrder.milk_type}</p>
            </>
          ) : (
            <>
              <h2>—</h2>
              <p className="muted">No upcoming deliveries</p>
            </>
          )}
        </article>
      </section>

      <section className="customer-schedule-card">
        <div className="dashboard-table-head">
          <h3>Upcoming Deliveries</h3>
          <Link to="/my-orders" style={{ fontSize: '0.85rem', color: '#2b7d57', fontWeight: 700, textDecoration: 'none' }}>View all</Link>
        </div>
        {orders.length === 0 ? (
          <p className="status">No upcoming orders. <Link to="/my-orders">Place one now</Link>.</p>
        ) : (
          <div className="delivery-list">
            {orders.map(order => (
              <div key={order.id} className="delivery-row">
                <strong>{new Date(order.delivery_date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
                <span style={{ color: '#537565', fontSize: '0.88rem' }}>{order.order_no || `#${order.id}`}</span>
                <span>{order.milk_type}</span>
                <span>{order.quantity_liters}L</span>
                <span style={{
                  fontSize: '0.8rem', fontWeight: 700, padding: '2px 10px', borderRadius: 999,
                  color: order.status === 'delivered' ? '#14532d' : order.status === 'confirmed' ? '#1e40af' : '#92400e',
                  background: order.status === 'delivered' ? '#f0fdf4' : order.status === 'confirmed' ? '#eff6ff' : '#fffbeb',
                }}>
                  {order.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}

export default CustomerHome
