import { useEffect, useMemo, useState } from 'react'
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
  delivery_address?: string | null
  notes?: string | null
  status: string
  total_amount: number
  paid_amount: number
  payment_status: string
  payment_method?: string | null
  invoice_number?: string | null
  created_at: string
}

type OrderType = 'one-time' | 'daily' | 'weekly' | 'monthly'

const MILK_TYPES = ['Cow Milk', 'Buffalo Milk', 'Low Fat Milk', 'Toned Milk']
const today = new Date().toISOString().split('T')[0]

type OrderForm = {
  milk_type: string
  quantity_liters: string
  delivery_date: string
  delivery_slot: string
  delivery_address: string
  notes: string
}

type ApiErrorResponse = {
  detail?: string
}

type RazorpayCreateOrderResponse = {
  key_id: string
  order_id: number
  razorpay_order_id: string
  amount: number
  currency: string
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void }
  }
}

function CustomerOrdersScreen() {
  const [orders, setOrders] = useState<CustomerOrder[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isUpdating, setIsUpdating] = useState(false)
  const [isPaying, setIsPaying] = useState(false)
  const [editingOrderId, setEditingOrderId] = useState<number | null>(null)
  const [paymentGuide, setPaymentGuide] = useState('')
  const [orderType, setOrderType] = useState<OrderType>('one-time')
  const [contactNumber, setContactNumber] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [fromDateFilter, setFromDateFilter] = useState('')
  const [toDateFilter, setToDateFilter] = useState('')
  const [form, setForm] = useState<OrderForm>({
    milk_type: 'Cow Milk',
    quantity_liters: '1',
    delivery_date: '',
    delivery_slot: 'Morning',
    delivery_address: '',
    notes: '',
  })
  const [editForm, setEditForm] = useState<OrderForm>({
    milk_type: 'Cow Milk',
    quantity_liters: '1',
    delivery_date: '',
    delivery_slot: 'Morning',
    delivery_address: '',
    notes: '',
  })

  const role = (sessionStorage.getItem('milk_user_role') || 'customer').toLowerCase()
  const userId = sessionStorage.getItem('milk_user_id')

  const backPath = useMemo(() => {
    if (role === 'admin') {
      return '/dashboard'
    }
    return '/customer-dashboard'
  }, [role])

  function getAuthHeaders() {
    const token = sessionStorage.getItem('milk_token') || ''
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }
  }

  async function loadOrders() {
    if (!userId) {
      showToast('Login required to place orders.', 'error')
      setIsLoading(false)
      return
    }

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
      const endpoint = query
        ? `${API_URL}/orders/user/${userId}?${query}`
        : `${API_URL}/orders/user/${userId}`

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
  }, [userId])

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

  function updateFormField(field: keyof OrderForm, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  async function handleCreateOrder(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!userId) {
      showToast('Login required to place order.', 'error')
      return
    }

    if (!form.delivery_date) {
      showToast('Please select delivery date.', 'error')
      return
    }

    const quantity = Number(form.quantity_liters)
    if (!Number.isFinite(quantity) || quantity <= 0) {
      showToast('Quantity must be greater than 0.', 'error')
      return
    }

    setIsSubmitting(true)
    try {
      const response = await fetch(`${API_URL}/orders`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          user_id: Number(userId),
          milk_type: form.milk_type.trim(),
          quantity_liters: quantity,
          delivery_date: form.delivery_date,
          delivery_slot: form.delivery_slot.trim(),
          delivery_address: form.delivery_address.trim() || null,
          notes: form.notes.trim() || null,
        }),
      })

      const data: CustomerOrder | ApiErrorResponse = await response.json()
      if (!response.ok) {
        throw new Error((data as ApiErrorResponse).detail || 'Failed to create order')
      }

      const createdOrder = data as CustomerOrder
      setOrders((prev) => [createdOrder, ...prev])
      showToast('Milk order placed successfully.')
      setForm((prev) => ({
        ...prev,
        quantity_liters: '1',
        delivery_date: '',
        delivery_address: '',
        notes: '',
      }))
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create order', 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function loadRazorpayScript() {
    if (window.Razorpay) {
      return true
    }

    return new Promise<boolean>((resolve) => {
      const script = document.createElement('script')
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.async = true
      script.onload = () => resolve(true)
      script.onerror = () => resolve(false)
      document.body.appendChild(script)
    })
  }

  async function startRazorpayPayment(order: CustomerOrder) {
    setPaymentGuide('')

    const remaining = Math.max(0, Number(order.total_amount) - Number(order.paid_amount))
    if (remaining <= 0) {
      showToast('This order is already fully paid.', 'error')
      return
    }

    const scriptReady = await loadRazorpayScript()
    if (!scriptReady || !window.Razorpay) {
      showToast('Failed to load Razorpay checkout. Please try again.', 'error')
      return
    }

    setIsPaying(true)
    try {
      const createResponse = await fetch(`${API_URL}/orders/${order.id}/razorpay/create-order`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ amount: remaining }),
      })

      const createData: RazorpayCreateOrderResponse | ApiErrorResponse = await createResponse.json()
      if (!createResponse.ok) {
        throw new Error((createData as ApiErrorResponse).detail || 'Failed to create payment order')
      }

      const checkoutData = createData as RazorpayCreateOrderResponse
      const isTestMode = checkoutData.key_id.startsWith('rzp_test_')
      if (isTestMode) {
        setPaymentGuide('Test mode detected: if QR scan fails, choose UPI in checkout and pay using success@razorpay.')
      }

      const razorpay = new window.Razorpay({
        key: checkoutData.key_id,
        amount: Math.round(checkoutData.amount * 100),
        currency: checkoutData.currency,
        name: 'Milk App',
        description: `Payment for Order #${order.id}`,
        order_id: checkoutData.razorpay_order_id,
        handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            const verifyResponse = await fetch(`${API_URL}/orders/${order.id}/razorpay/verify`, {
              method: 'POST',
              headers: getAuthHeaders(),
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                amount: checkoutData.amount,
              }),
            })

            const verifyData: CustomerOrder | ApiErrorResponse = await verifyResponse.json()
            if (!verifyResponse.ok) {
              throw new Error((verifyData as ApiErrorResponse).detail || 'Payment verification failed')
            }

            const updated = verifyData as CustomerOrder
            setOrders((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
            showToast('Payment successful via Razorpay.')
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Payment verification failed', 'error')
          } finally {
            setIsPaying(false)
          }
        },
        modal: {
          ondismiss: () => {
            setIsPaying(false)
          },
        },
        prefill: {
          name: sessionStorage.getItem('milk_user_name') || '',
          contact: sessionStorage.getItem('milk_user_mobile') || '',
          email: sessionStorage.getItem('milk_user_email') || '',
        },
        theme: {
          color: '#2f8a5d',
        },
      })

      razorpay.open()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Payment failed', 'error')
      setIsPaying(false)
    }
  }

  async function copyTestUpiId() {
    const testUpiId = 'success@razorpay'
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(testUpiId)
      } else {
        const tempInput = document.createElement('input')
        tempInput.value = testUpiId
        document.body.appendChild(tempInput)
        tempInput.select()
        document.execCommand('copy')
        document.body.removeChild(tempInput)
      }
      showToast('Copied test UPI ID: success@razorpay')
    } catch {
      showToast('Could not copy UPI ID. Use success@razorpay manually.', 'error')
    }
  }

  async function viewInvoice(orderId: number) {
    try {
      const response = await fetch(`${API_URL}/orders/${orderId}/invoice/download`, {
        headers: getAuthHeaders(),
      })

      if (!response.ok) {
        let detail = 'Failed to download invoice'
        try {
          const errData: ApiErrorResponse = await response.json()
          detail = errData.detail || detail
        } catch {
          // Keep default fallback when server error is not JSON.
        }
        throw new Error(detail)
      }

      const blob = await response.blob()
      const contentDisposition = response.headers.get('content-disposition') || ''
      const match = contentDisposition.match(/filename="?([^";]+)"?/i)
      const fileName = match?.[1] || `invoice-${orderId}.pdf`

      const objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = fileName
      document.body.appendChild(anchor)
      anchor.click()
      document.body.removeChild(anchor)
      URL.revokeObjectURL(objectUrl)

      showToast('Invoice PDF downloaded successfully.')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to download invoice', 'error')
    }
  }

  function startEditOrder(order: CustomerOrder) {
    setEditingOrderId(order.id)
    setEditForm({
      milk_type: order.milk_type,
      quantity_liters: String(order.quantity_liters),
      delivery_date: order.delivery_date,
      delivery_slot: order.delivery_slot || 'Morning',
      delivery_address: order.delivery_address || '',
      notes: order.notes || '',
    })
  }

  function cancelEditOrder() {
    setEditingOrderId(null)
  }

  async function handleUpdateOrder(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!editingOrderId) {
      return
    }

    const quantity = Number(editForm.quantity_liters)
    if (!Number.isFinite(quantity) || quantity <= 0) {
      showToast('Quantity must be greater than 0.', 'error')
      return
    }

    setIsUpdating(true)
    try {
      const response = await fetch(`${API_URL}/orders/${editingOrderId}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          milk_type: editForm.milk_type.trim(),
          quantity_liters: quantity,
          delivery_date: editForm.delivery_date,
          delivery_slot: editForm.delivery_slot.trim(),
          delivery_address: editForm.delivery_address.trim() || null,
          notes: editForm.notes.trim() || null,
        }),
      })

      const data: CustomerOrder | ApiErrorResponse = await response.json()
      if (!response.ok) {
        throw new Error((data as ApiErrorResponse).detail || 'Failed to update order')
      }

      const updatedOrder = data as CustomerOrder
      setOrders((prev) => prev.map((order) => (order.id === updatedOrder.id ? updatedOrder : order)))
      setEditingOrderId(null)
      showToast('Order updated successfully.')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update order', 'error')
    } finally {
      setIsUpdating(false)
    }
  }

  async function handleCancelOrder(orderId: number) {
    setIsUpdating(true)
    try {
      const response = await fetch(`${API_URL}/orders/${orderId}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ status: 'cancelled' }),
      })

      const data: CustomerOrder | ApiErrorResponse = await response.json()
      if (!response.ok) {
        throw new Error((data as ApiErrorResponse).detail || 'Failed to cancel order')
      }

      const updatedOrder = data as CustomerOrder
      setOrders((prev) => prev.map((order) => (order.id === updatedOrder.id ? updatedOrder : order)))
      showToast('Order cancelled successfully.')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to cancel order', 'error')
    } finally {
      setIsUpdating(false)
    }
  }

  return (
    <main className="orders-page">
      <section className="orders-hero">
        <div className="hero-topline">
          <p className="kicker">Milk App</p>
          <ProfileMenu userName={sessionStorage.getItem('milk_user_name') || 'Customer'} roleLabel={sessionStorage.getItem('milk_user_role') || 'customer'} />
        </div>
        <h1>Customer Milk Orders</h1>
        <p className="subtitle">Place your milk order and track your delivery requests.</p>
        <div className="dashboard-actions">
          <Link to={backPath} className="ghost-link">Back to Dashboard</Link>
        </div>
      </section>

      <section className="orders-card">
        <h3>Place New Order</h3>

        {/* Order type selector */}
        <div style={{ display: 'flex', gap: 8, marginBottom: '1.2rem', flexWrap: 'wrap' }}>
          {(['one-time', 'daily', 'weekly', 'monthly'] as OrderType[]).map(type => (
            <button
              key={type}
              type="button"
              onClick={() => setOrderType(type)}
              style={{
                padding: '8px 20px', borderRadius: 999, border: '1px solid',
                fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer', transition: 'all 0.15s',
                borderColor: orderType === type ? '#2f8a5d' : '#cfe2d9',
                background: orderType === type ? 'linear-gradient(135deg,#2f8a5d,#58ad85)' : '#f7fbf9',
                color: orderType === type ? '#fff' : '#2f5244',
              }}
            >
              {type === 'one-time' ? 'One-Time' : type.charAt(0).toUpperCase() + type.slice(1)}
            </button>
          ))}
        </div>

        {/* One-time order form */}
        {orderType === 'one-time' && (
          <form className="orders-form" onSubmit={handleCreateOrder}>
            <label>
              Milk Type
              <select value={form.milk_type} onChange={(e) => updateFormField('milk_type', e.target.value)}>
                {MILK_TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label>
              Quantity (Liters)
              <input type="number" min="0.5" step="0.5" value={form.quantity_liters}
                onChange={(e) => updateFormField('quantity_liters', e.target.value)} />
            </label>
            <label>
              Delivery Date
              <input type="date" value={form.delivery_date} min={today}
                onChange={(e) => updateFormField('delivery_date', e.target.value)} />
            </label>
            <label>
              Delivery Slot
              <select value={form.delivery_slot} onChange={(e) => updateFormField('delivery_slot', e.target.value)}>
                <option value="Morning">Morning</option>
                <option value="Evening">Evening</option>
              </select>
            </label>
            <label>
              Contact Number <span style={{ fontWeight: 400, color: '#7da090' }}>(for delivery person)</span>
              <input type="tel" placeholder="e.g. 9876543210" value={contactNumber}
                onChange={e => setContactNumber(e.target.value)} />
            </label>
            <label>
              Delivery Address
              <input type="text" placeholder="House number, street, area"
                value={form.delivery_address} onChange={(e) => updateFormField('delivery_address', e.target.value)} />
            </label>
            <label>
              Notes
              <input type="text" placeholder="Any special instruction" value={form.notes}
                onChange={(e) => updateFormField('notes', e.target.value)} />
            </label>
            <div className="orders-form-actions">
              <button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Placing...' : 'Place Order'}
              </button>
            </div>
          </form>
        )}

        {/* Subscription redirect card */}
        {orderType !== 'one-time' && (
          <div style={{ borderRadius: 16, border: '1px solid #cfe2d9', background: '#f7fbf9', padding: '2rem', textAlign: 'center' }}>
            <p style={{ fontSize: '2rem', margin: '0 0 0.5rem' }}>🔄</p>
            <h3 style={{ margin: '0 0 0.5rem', color: '#1b4735' }}>
              {orderType.charAt(0).toUpperCase() + orderType.slice(1)} Plan
            </h3>
            <p style={{ color: '#537565', margin: '0 0 1.4rem', maxWidth: 340, marginInline: 'auto' }}>
              {orderType === 'daily' && 'Set up automatic daily delivery — milk delivered every morning or evening without placing orders each day.'}
              {orderType === 'weekly' && 'Choose specific days of the week for your milk delivery. Your orders are auto-generated each week.'}
              {orderType === 'monthly' && 'A 30-day recurring plan. Milk is delivered daily and orders are auto-generated for the entire month.'}
            </p>
            <Link to="/my-subscriptions" className="ghost-link" style={{ display: 'inline-flex' }}>
              Set Up {orderType.charAt(0).toUpperCase() + orderType.slice(1)} Plan
            </Link>
          </div>
        )}

        {paymentGuide && (
          <div className="status info payment-guide">
            <span>{paymentGuide}</span>
            <button type="button" onClick={copyTestUpiId}>Copy test UPI ID</button>
          </div>
        )}
      </section>

      <section className="orders-card">
        <h3>My Orders</h3>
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
          <p className="status">No orders yet. Place your first milk order above.</p>
        )}

        {!isLoading && orders.length > 0 && (
          <div className="table-wrap">
            <table className="orders-data-table">
              <thead>
                <tr>
                  <th>Milk</th>
                  <th>Qty</th>
                  <th>Date</th>
                  <th>Slot</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Payment Action</th>
                  <th>Manage</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td>{order.milk_type}</td>
                    <td className="orders-tight-cell">{order.quantity_liters}L</td>
                    <td>{new Date(order.delivery_date).toLocaleDateString()}</td>
                    <td>{order.delivery_slot || '-'}</td>
                    <td className="orders-tight-cell">{order.status}</td>
                    <td className="orders-tight-cell">
                      {order.payment_status} ({order.paid_amount}/{order.total_amount})
                    </td>
                    <td className="orders-payment-action-cell">
                      <div className="orders-row-actions payment-actions">
                        {order.status !== 'cancelled' && order.payment_status !== 'paid' && (
                          <button
                            type="button"
                            className="orders-mini-btn primary"
                            onClick={() => {
                              startRazorpayPayment(order)
                            }}
                            disabled={isUpdating || isPaying}
                          >
                            Pay
                          </button>
                        )}
                        <button
                          type="button"
                          className="orders-mini-btn"
                          onClick={() => viewInvoice(order.id)}
                          disabled={isUpdating || isPaying}
                        >
                          Invoice
                        </button>
                      </div>
                    </td>
                    <td className="orders-manage-action-cell">
                      {order.status !== 'cancelled' ? (
                        <div className="orders-row-actions manage-actions">
                          <button
                            type="button"
                            className="orders-icon-btn"
                            onClick={() => startEditOrder(order)}
                            disabled={isUpdating}
                            aria-label="Edit order"
                            title="Edit order"
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                              <path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zm17.71-10.04a1.003 1.003 0 0 0 0-1.42l-2.5-2.5a1.003 1.003 0 0 0-1.42 0L14.84 5.24l3.75 3.75 2.12-1.78z" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className="orders-icon-btn danger"
                            onClick={() => handleCancelOrder(order.id)}
                            disabled={isUpdating}
                            aria-label="Cancel order"
                            title="Cancel order"
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                              <path d="M16 9v10H8V9h8m-1.5-6h-5l-1 1H5v2h14V4h-3.5l-1-1z" />
                            </svg>
                          </button>
                        </div>
                      ) : (
                        <span className="orders-na">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editingOrderId && (
        <section className="orders-card">
          <h3>Edit Order #{editingOrderId}</h3>
          <form className="orders-form" onSubmit={handleUpdateOrder}>
            <label>
              Milk Type
              <select
                value={editForm.milk_type}
                onChange={(e) => setEditForm((prev) => ({ ...prev, milk_type: e.target.value }))}
              >
                <option value="Cow Milk">Cow Milk</option>
                <option value="Buffalo Milk">Buffalo Milk</option>
                <option value="Low Fat Milk">Low Fat Milk</option>
                <option value="Toned Milk">Toned Milk</option>
              </select>
            </label>

            <label>
              Quantity (Liters)
              <input
                type="number"
                min="0.5"
                step="0.5"
                value={editForm.quantity_liters}
                onChange={(e) => setEditForm((prev) => ({ ...prev, quantity_liters: e.target.value }))}
              />
            </label>

            <label>
              Delivery Date
              <input
                type="date"
                value={editForm.delivery_date}
                onChange={(e) => setEditForm((prev) => ({ ...prev, delivery_date: e.target.value }))}
              />
            </label>

            <label>
              Delivery Slot
              <select
                value={editForm.delivery_slot}
                onChange={(e) => setEditForm((prev) => ({ ...prev, delivery_slot: e.target.value }))}
              >
                <option value="Morning">Morning</option>
                <option value="Evening">Evening</option>
              </select>
            </label>

            <label>
              Delivery Address
              <input
                type="text"
                value={editForm.delivery_address}
                onChange={(e) => setEditForm((prev) => ({ ...prev, delivery_address: e.target.value }))}
              />
            </label>

            <label>
              Notes
              <input
                type="text"
                value={editForm.notes}
                onChange={(e) => setEditForm((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </label>

            <div className="orders-form-actions">
              <button type="button" className="ghost-link" onClick={cancelEditOrder}>
                Cancel Edit
              </button>
              <button type="submit" disabled={isUpdating}>
                {isUpdating ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </section>
      )}

    </main>
  )
}

export default CustomerOrdersScreen
