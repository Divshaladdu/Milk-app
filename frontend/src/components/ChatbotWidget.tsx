import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation } from 'react-router-dom'

import API_URL from '../config'

type ChatMessage = {
  role: 'user' | 'bot'
  text: string
  suggestions?: string[]
}

type OrderDraft = {
  milk_type?: string | null
  quantity_liters?: number | null
  delivery_date?: string | null
  delivery_slot?: string | null
  delivery_address?: string | null
  notes?: string | null
  confirmation_pending?: boolean
}

type CreatedOrder = {
  id: number
  order_no?: string | null
  milk_type: string
  quantity_liters: number
  delivery_date: string
  delivery_slot?: string | null
}

type ChatResponse = {
  intent: string
  reply: string
  suggestions?: string[]
  order_draft?: OrderDraft | null
  order_created?: CreatedOrder | null
}

const DEFAULT_BOT_MESSAGE = {
  role: 'bot',
  text: 'Hi! Ask me about orders, billing, subscriptions, or say something like: place an order for 2 liters of cow milk tomorrow morning.',
} satisfies ChatMessage

function ChatbotWidget() {
  const location = useLocation()

  const [isOpen, setIsOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([DEFAULT_BOT_MESSAGE])
  const [orderDraft, setOrderDraft] = useState<OrderDraft | null>(null)
  const [authSnapshot, setAuthSnapshot] = useState(() => ({
    token: (sessionStorage.getItem('milk_token') || '').trim(),
    userRole: (sessionStorage.getItem('milk_user_role') || '').trim().toLowerCase(),
  }))

  useEffect(() => {
    const refreshAuth = () => {
      setAuthSnapshot({
        token: (sessionStorage.getItem('milk_token') || '').trim(),
        userRole: (sessionStorage.getItem('milk_user_role') || '').trim().toLowerCase(),
      })
    }

    refreshAuth()
    window.addEventListener('storage', refreshAuth)
    window.addEventListener('focus', refreshAuth)

    return () => {
      window.removeEventListener('storage', refreshAuth)
      window.removeEventListener('focus', refreshAuth)
    }
  }, [location.pathname])

  const token = authSnapshot.token
  const userRole = authSnapshot.userRole

  const shouldShow = useMemo(() => Boolean(token && (userRole === 'admin' || userRole === 'customer')), [token, userRole])

  const sendMessage = async (messageText: string) => {
    const trimmed = messageText.trim()
    if (!trimmed || loading) return

    setMessages(prev => [...prev, { role: 'user', text: trimmed }])
    setInput('')
    setLoading(true)

    try {
      const response = await fetch(`${API_URL}/chatbot/message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message: trimmed, order_draft: orderDraft }),
      })

      if (!response.ok) {
        if (response.status === 401) {
          setMessages(prev => [...prev, { role: 'bot', text: 'Your session expired. Please login again.' }])
        } else {
          setMessages(prev => [...prev, { role: 'bot', text: 'I could not process that right now. Please try again.' }])
        }
        return
      }

      const data = (await response.json()) as ChatResponse
      setOrderDraft(data.order_draft ?? null)
      setMessages(prev => [...prev, { role: 'bot', text: data.reply, suggestions: data.suggestions || [] }])
    } catch {
      setMessages(prev => [...prev, { role: 'bot', text: 'Network issue. Please check your connection and retry.' }])
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void sendMessage(input)
  }

  if (!shouldShow) return null

  return (
    <div className="chatbot-shell" aria-live="polite">
      {isOpen ? (
        <section id="chatbot-panel" className="chatbot-panel" aria-label="Milk assistant">
          <header className="chatbot-header">
            <div>
              <p className="chatbot-kicker">Milk App Assistant</p>
              <h3>Chat Support</h3>
            </div>
            <button type="button" onClick={() => setIsOpen(false)} aria-label="Close chat">
              Close
            </button>
          </header>

          <div className="chatbot-messages">
            {messages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={`chatbot-bubble ${message.role}`}>
                {message.text}
                {message.role === 'bot' && message.suggestions?.length ? (
                  <div className="chatbot-suggestion-list">
                    {message.suggestions.map((suggestion) => (
                      <button
                        key={`${index}-${suggestion}`}
                        type="button"
                        className="chatbot-suggestion-chip"
                        disabled={loading}
                        onClick={() => {
                          void sendMessage(suggestion)
                        }}
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            {loading ? <div className="chatbot-bubble bot">Thinking...</div> : null}
          </div>

          <form className="chatbot-input-row" onSubmit={handleSubmit}>
            <input
              type="text"
              value={input}
              onChange={event => setInput(event.target.value)}
              placeholder="Type your question"
              maxLength={500}
            />
            <button type="submit" disabled={loading || !input.trim()}>
              Send
            </button>
          </form>
        </section>
      ) : null}

      <button
        type="button"
        className="chatbot-fab"
        onClick={() => setIsOpen(prev => !prev)}
        aria-expanded={isOpen}
        aria-controls="chatbot-panel"
      >
        Chat
      </button>
    </div>
  )
}

export default ChatbotWidget
