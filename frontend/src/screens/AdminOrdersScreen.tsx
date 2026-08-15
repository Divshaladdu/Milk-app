import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { showToast } from '../components/Toast'
import ProfileMenu from '../components/ProfileMenu'
import API_URL from '../config'

type CustomerOrder = {
  id: number
  user_id: number
  milk_type: string
  quantity_liters: number
  delivery_date: string
  delivery_slot?: string | null
  status: string
  total_amount: number
  paid_amount: number
  payment_status: string
  payment_method?: string | null
  invoice_number?: string | null
  created_at: string
}

type CustomerOrderInvoice = {
  order_id: number
  invoice_number: string
  user_id: number
  milk_type: string
  quantity_liters: number
  delivery_date: string
  total_amount: number
  paid_amount: number
  balance_amount: number
  payment_status: string
  payment_method?: string | null
  status: string
  created_at: string
}

type ApiErrorResponse = {
  detail?: string
}

function AdminOrdersScreen() {
  const [orders, setOrders] = useState<CustomerOrder[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [fromDateFilter, setFromDateFilter] = useState('')
  const [toDateFilter, setToDateFilter] = useState('')
  const [invoicePreview, setInvoicePreview] = useState<CustomerOrderInvoice | null>(null)

  function getAuthHeaders() {
    const token = sessionStorage.getItem('milk_token') || ''
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }
  }

  async function loadOrders() {
    setIsLoading(true)
    try {
      const params = new URLSearchParams()
      if (statusFilter) {
        params.set('status', statusFilter)
      }
      if (searchQuery.trim()) {
        params.set('search', searchQuery.trim())
      }
      if (fromDateFilter) {
        params.set('from_date', fromDateFilter)
      }
      if (toDateFilter) {
        params.set('to_date', toDateFilter)
      }

      const query = params.toString()
      const endpoint = query ? `${API_URL}/orders?${query}` : `${API_URL}/orders`

      const response = await fetch(endpoint, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error((data as ApiErrorResponse).detail || 'Failed to load orders')
      }
      setOrders(data as CustomerOrder[])
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Something went wrong', 'error')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadOrders()
  }, [])

  function applyFilters(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    loadOrders()
  }

  function clearFilters() {
    setSearchQuery('')
    setStatusFilter('')
    setFromDateFilter('')
    setToDateFilter('')
    setTimeout(() => {
      loadOrders()
    }, 0)
  }

  async function updateOrderStatus(orderId: number, status: string) {
    try {
      const response = await fetch(`${API_URL}/orders/${orderId}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ status }),
      })
      const data: CustomerOrder | ApiErrorResponse = await response.json()
      if (!response.ok) {
        throw new Error((data as ApiErrorResponse).detail || 'Failed to update order status')
      }
      const updated = data as CustomerOrder
      setOrders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
      showToast('Order status updated.')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update order status', 'error')
    }
  }

  async function viewInvoice(orderId: number) {
    try {
      const response = await fetch(`${API_URL}/orders/${orderId}/invoice`, {
        headers: getAuthHeaders(),
      })
      const data: CustomerOrderInvoice | ApiErrorResponse = await response.json()
      if (!response.ok) {
        throw new Error((data as ApiErrorResponse).detail || 'Failed to load invoice')
      }
      setInvoicePreview(data as CustomerOrderInvoice)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load invoice', 'error')
    }
  }

  return (
    <main className="orders-page">
      <section className="orders-hero">
        <div className="hero-topline">
          <p className="kicker">Milk App</p>
          <ProfileMenu userName={sessionStorage.getItem('milk_user_name') || 'Admin'} roleLabel={sessionStorage.getItem('milk_user_role') || 'admin'} />
        </div>
        <h1>Admin Order Management</h1>
        <p className="subtitle">Track and update all customer milk orders.</p>
        <div className="dashboard-actions">
          <Link to="/dashboard" className="ghost-link">Back to Dashboard</Link>
        </div>
      </section>

      <section className="orders-card">
        <h3>All Customer Orders</h3>
        <form className="orders-filter-form" onSubmit={applyFilters}>
          <input
            type="text"
            placeholder="Search milk, slot, payment, invoice"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Status</option>
            <option value="placed">Placed</option>
            <option value="confirmed">Confirmed</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <input type="date" value={fromDateFilter} onChange={(e) => setFromDateFilter(e.target.value)} />
          <input type="date" value={toDateFilter} onChange={(e) => setToDateFilter(e.target.value)} />
          <button type="submit">Apply</button>
          <button type="button" className="ghost-link" onClick={clearFilters}>Clear</button>
        </form>
        {isLoading && <p className="status">Loading orders...</p>}

        {!isLoading && orders.length === 0 && (
          <p className="status">No orders found.</p>
        )}

        {!isLoading && orders.length > 0 && (
          <div className="table-wrap">
            <table className="orders-data-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>User ID</th>
                  <th>Milk</th>
                  <th>Qty</th>
                  <th>Date</th>
                  <th>Slot</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td>{order.id}</td>
                    <td>{order.user_id}</td>
                    <td>{order.milk_type}</td>
                    <td className="orders-tight-cell">{order.quantity_liters}L</td>
                    <td>{new Date(order.delivery_date).toLocaleDateString()}</td>
                    <td>{order.delivery_slot || '-'}</td>
                    <td className="orders-tight-cell">{order.status}</td>
                    <td className="orders-tight-cell">{order.payment_status} ({order.paid_amount}/{order.total_amount})</td>
                    <td className="orders-actions-cell">
                      <div className="orders-actions-stack">
                        <div className="orders-row-actions admin-main-actions">
                          <button type="button" className="orders-mini-btn primary" onClick={() => updateOrderStatus(order.id, 'confirmed')}>
                            Confirm
                          </button>
                          <button type="button" className="orders-mini-btn primary" onClick={() => updateOrderStatus(order.id, 'delivered')}>
                            Deliver
                          </button>
                          <button type="button" className="orders-mini-btn" onClick={() => viewInvoice(order.id)}>
                            Invoice
                          </button>
                        </div>
                        <div className="orders-row-actions manage-actions">
                          <button
                            type="button"
                            className="orders-icon-btn danger"
                            onClick={() => updateOrderStatus(order.id, 'cancelled')}
                            aria-label="Cancel order"
                            title="Cancel order"
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                              <path d="M16 9v10H8V9h8m-1.5-6h-5l-1 1H5v2h14V4h-3.5l-1-1z" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {invoicePreview && (
        <section className="orders-card">
          <h3>Invoice: {invoicePreview.invoice_number}</h3>
          <div className="invoice-grid">
            <div><p className="label">Order ID</p><p className="value">{invoicePreview.order_id}</p></div>
            <div><p className="label">User ID</p><p className="value">{invoicePreview.user_id}</p></div>
            <div><p className="label">Milk Type</p><p className="value">{invoicePreview.milk_type}</p></div>
            <div><p className="label">Quantity</p><p className="value">{invoicePreview.quantity_liters}L</p></div>
            <div><p className="label">Delivery Date</p><p className="value">{new Date(invoicePreview.delivery_date).toLocaleDateString()}</p></div>
            <div><p className="label">Total Amount</p><p className="value">{invoicePreview.total_amount}</p></div>
            <div><p className="label">Paid Amount</p><p className="value">{invoicePreview.paid_amount}</p></div>
            <div><p className="label">Balance</p><p className="value">{invoicePreview.balance_amount}</p></div>
            <div><p className="label">Payment Status</p><p className="value">{invoicePreview.payment_status}</p></div>
            <div><p className="label">Payment Method</p><p className="value">{invoicePreview.payment_method || '-'}</p></div>
          </div>
          <div className="orders-form-actions">
            <button type="button" className="ghost-link" onClick={() => setInvoicePreview(null)}>
              Close Invoice
            </button>
          </div>
        </section>
      )}
    </main>
  )
}

export default AdminOrdersScreen
