import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { showToast } from '../components/Toast'
import API_URL from '../config'

type RegisterForm = {
  fullName: string
  contact: string
  password: string
}

type RegisterErrors = {
  fullName?: string
  contact?: string
  password?: string
}

function RegisterScreen() {
  const navigate = useNavigate()
  const [form, setForm] = useState<RegisterForm>({
    fullName: '',
    contact: '',
    password: '',
  })

  const [errors, setErrors] = useState<RegisterErrors>({})
  const [isSubmitting, setIsSubmitting] = useState(false)

  const initials = useMemo(() => {
    const trimmedName = form.fullName.trim()
    const trimmedContact = form.contact.trim()

    if (trimmedName.length > 0) {
      const nameParts = trimmedName.split(/\s+/).filter(Boolean)
      return nameParts
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join('')
    }

    if (trimmedContact.length === 0) {
      return 'MC'
    }

    if (trimmedContact.includes('@')) {
      return trimmedContact.slice(0, 2).toUpperCase()
    }

    return trimmedContact.slice(-2).toUpperCase()
  }, [form.fullName, form.contact])

  function validateRegisterForm(): RegisterErrors {
    const nextErrors: RegisterErrors = {}
    const trimmedName = form.fullName.trim()
    const trimmedContact = form.contact.trim()

    if (trimmedName.length < 2) {
      nextErrors.fullName = 'Name must be at least 2 characters.'
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const phoneRegex = /^[0-9+\-\s]{8,20}$/

    if (!emailRegex.test(trimmedContact) && !phoneRegex.test(trimmedContact)) {
      nextErrors.contact = 'Enter a valid mobile number or email address.'
    }

    if (form.password.length < 6) {
      nextErrors.password = 'Password must be at least 6 characters.'
    }

    return nextErrors
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    const validationErrors = validateRegisterForm()
    setErrors(validationErrors)

    if (Object.keys(validationErrors).length > 0) {
      return
    }

    setIsSubmitting(true)

    const trimmedContact = form.contact.trim()
    const isEmail = trimmedContact.includes('@')

    try {
      const response = await fetch(`${API_URL}/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          full_name: form.fullName.trim(),
          email: isEmail ? trimmedContact : null,
          phone_number: isEmail ? null : trimmedContact,
          password: form.password,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Registration failed')
      }

      showToast(`Welcome, ${data.full_name}! Your account was created.`)
      setForm({ fullName: '', contact: '', password: '' })
      setErrors({})
      setTimeout(() => {
        navigate('/login')
      }, 800)
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Something went wrong', 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="register-page">
      <section className="register-intro">
        <p className="kicker">Milk App</p>
        <h1>Join the Fresh Milk Circle</h1>
        <p className="subtitle">
          Register quickly using mobile or email with password. You can complete
          profile details later.
        </p>

        <div className="glass-card">
          <div className="avatar-preview">{initials}</div>
          <div>
            <p className="label">Profile preview</p>
            <p className="value">{form.fullName.trim() || 'Your name'}</p>
            <p className="muted">{form.contact.trim() || 'Mobile or email'}</p>
          </div>
        </div>
      </section>

      <section className="register-panel" aria-label="Register form">
        <h2>Create account</h2>
        <form className="register-form" onSubmit={handleSubmit} noValidate>
          <label>
            Name
            <input
              type="text"
              placeholder="e.g., Harsha Kumar"
              value={form.fullName}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, fullName: e.target.value }))
              }
              aria-invalid={Boolean(errors.fullName)}
            />
            {errors.fullName && <span className="error-text">{errors.fullName}</span>}
          </label>

          <label>
            Mobile number or email
            <input
              type="text"
              placeholder="9876543210 or you@example.com"
              value={form.contact}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, contact: e.target.value }))
              }
              aria-invalid={Boolean(errors.contact)}
            />
            {errors.contact && <span className="error-text">{errors.contact}</span>}
          </label>

          <label>
            Password
            <input
              type="password"
              placeholder="Minimum 6 characters"
              value={form.password}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, password: e.target.value }))
              }
              aria-invalid={Boolean(errors.password)}
            />
            {errors.password && <span className="error-text">{errors.password}</span>}
          </label>

          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creating account...' : 'Register now'}
          </button>
        </form>

        <Link to="/login" className="signup-button">
          Already have an account? Login
        </Link>
      </section>
    </main>
  )
}

export default RegisterScreen
