import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { showToast } from '../components/Toast'
import API_URL from '../config'

type LoginMode = 'password' | 'otp'

type LoginApiResponse = {
  message: string
  user_id: number
  full_name: string
  contact: string
  role?: string
  token: string
}

type OtpRequestResponse = {
  message: string
  otp_for_demo: string
  expires_in_minutes: number
}

type ApiErrorResponse = {
  detail?: string
}

type LoginForm = {
  contact: string
  password: string
  otp: string
}

function LoginScreen() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<LoginMode>('password')
  const [form, setForm] = useState<LoginForm>({
    contact: '',
    password: '',
    otp: '',
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isOtpRequested, setIsOtpRequested] = useState(false)
  const [demoOtp, setDemoOtp] = useState('')

  function redirectByRole(role?: string) {
    if ((role || '').toLowerCase() === 'admin') {
      navigate('/dashboard')
      return
    }
    navigate('/customer-dashboard')
  }

  function persistLoginUser(data: LoginApiResponse) {
    sessionStorage.setItem('milk_user_name', data.full_name)
    sessionStorage.setItem('milk_user_role', (data.role || 'customer').toLowerCase())
    sessionStorage.setItem('milk_user_contact', data.contact)
    sessionStorage.setItem('milk_user_id', String(data.user_id))
    sessionStorage.setItem('milk_token', data.token)
  }

  async function handlePasswordLogin() {
    const response = await fetch(`${API_URL}/login/password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contact: form.contact.trim(),
        password: form.password,
      }),
    })

    const data: LoginApiResponse | ApiErrorResponse = await response.json()
    if (!response.ok) {
      throw new Error((data as ApiErrorResponse).detail || 'Password login failed')
    }

    const okData = data as LoginApiResponse
    persistLoginUser(okData)
    showToast(`Welcome back, ${okData.full_name}! Login successful.`)
    setTimeout(() => {
      redirectByRole(okData.role)
    }, 500)
  }

  async function handleOtpRequest() {
    const response = await fetch(`${API_URL}/login/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contact: form.contact.trim() }),
    })

    const data: OtpRequestResponse | ApiErrorResponse = await response.json()
    if (!response.ok) {
      throw new Error((data as ApiErrorResponse).detail || 'Failed to request OTP')
    }

    const okData = data as OtpRequestResponse
    setIsOtpRequested(true)
    setDemoOtp(okData.otp_for_demo)
    showToast('OTP sent successfully.')
  }

  async function handleOtpVerify() {
    const response = await fetch(`${API_URL}/login/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contact: form.contact.trim(),
        otp: form.otp.trim(),
      }),
    })

    const data: LoginApiResponse | ApiErrorResponse = await response.json()
    if (!response.ok) {
      throw new Error((data as ApiErrorResponse).detail || 'OTP login failed')
    }

    const okData = data as LoginApiResponse
    persistLoginUser(okData)
    showToast(`Welcome back, ${okData.full_name}! OTP login successful.`)
    setTimeout(() => {
      redirectByRole(okData.role)
    }, 500)
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()

    const trimmedContact = form.contact.trim()
    if (!trimmedContact) {
      showToast('Please enter mobile number or email.', 'error')
      return
    }

    if (mode === 'password' && form.password.length < 6) {
      showToast('Password must be at least 6 characters.', 'error')
      return
    }

    if (mode === 'otp' && isOtpRequested && form.otp.trim().length !== 6) {
      showToast('Enter valid 6-digit OTP.', 'error')
      return
    }

    setIsSubmitting(true)
    try {
      if (mode === 'password') {
        await handlePasswordLogin()
      } else if (!isOtpRequested) {
        await handleOtpRequest()
      } else {
        await handleOtpVerify()
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Something went wrong', 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-panel" aria-label="Login form">
        <p className="kicker">Milk App</p>
        <h1>Login</h1>
        <p className="subtitle">Use mobile or email with password or OTP.</p>

        <div className="auth-tabs" role="tablist" aria-label="Login modes">
          <button
            type="button"
            className={mode === 'password' ? 'active' : ''}
            onClick={() => {
              setMode('password')
              setIsOtpRequested(false)
              setDemoOtp('')
              setForm((prev) => ({ ...prev, otp: '' }))
            }}
          >
            Password login
          </button>
          <button
            type="button"
            className={mode === 'otp' ? 'active' : ''}
            onClick={() => {
              setMode('otp')
              setIsOtpRequested(false)
              setDemoOtp('')
              setForm((prev) => ({ ...prev, otp: '' }))
            }}
          >
            OTP login
          </button>
        </div>

        <form className="register-form" onSubmit={handleSubmit} noValidate>
          <label>
            Mobile number or email
            <input
              type="text"
              placeholder="9876543210 or you@example.com"
              value={form.contact}
              onChange={(e) => setForm((prev) => ({ ...prev, contact: e.target.value }))}
            />
          </label>

          {mode === 'password' && (
            <label>
              Password
              <input
                type="password"
                placeholder="Enter password"
                value={form.password}
                onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
              />
            </label>
          )}

          {mode === 'otp' && isOtpRequested && (
            <label>
              OTP
              <input
                type="text"
                placeholder="Enter 6-digit OTP"
                value={form.otp}
                onChange={(e) => setForm((prev) => ({ ...prev, otp: e.target.value }))}
              />
            </label>
          )}

          <button type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? 'Please wait...'
              : mode === 'password'
                ? 'Login'
                : isOtpRequested
                  ? 'Verify OTP and Login'
                  : 'Send OTP'}
          </button>
        </form>

        {demoOtp && (
          <div style={{
            marginTop: '1rem', borderRadius: 12, border: '1px solid #a7f3d0',
            background: '#f0fdf4', padding: '12px 16px', textAlign: 'center',
          }}>
            <p style={{ margin: '0 0 4px', fontSize: '0.8rem', color: '#537565', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Demo OTP</p>
            <p style={{ margin: 0, fontSize: '2rem', fontWeight: 800, letterSpacing: '0.3em', color: '#134e3a', fontFamily: 'monospace' }}>{demoOtp}</p>
            <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: '#7da090' }}>Valid for 5 minutes</p>
          </div>
        )}

        <Link to="/register" className="signup-button">
          Sign Up
        </Link>

        <p className="login-footnote">
          New user? <Link to="/register">Create account</Link>
        </p>
      </section>
    </main>
  )
}

export default LoginScreen
