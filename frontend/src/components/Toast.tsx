import { useEffect, useState } from 'react'

type ToastType = 'success' | 'error'

type ToastItem = {
  id: number
  message: string
  type: ToastType
}

let _addToast: ((msg: string, type: ToastType) => void) | null = null

export function showToast(message: string, type: ToastType = 'success') {
  _addToast?.(message, type)
}

let _nextId = 0
const DURATION = 2200

export function Toast() {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  useEffect(() => {
    _addToast = (message, type) => {
      const id = ++_nextId
      setToasts(prev => [...prev, { id, message, type }])
      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id))
      }, DURATION)
    }
    return () => { _addToast = null }
  }, [])

  if (toasts.length === 0) return null

  // Only show the latest toast as a centered overlay
  const latest = toasts[toasts.length - 1]

  return (
    <>
      <style>{`
        @keyframes toast-pop {
          0%   { opacity: 0; transform: translate(-50%, -50%) scale(0.7); }
          60%  { transform: translate(-50%, -50%) scale(1.06); }
          100% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        }
        @keyframes toast-icon-draw {
          0%   { stroke-dashoffset: 100; }
          100% { stroke-dashoffset: 0; }
        }
        @keyframes toast-fade-out {
          0%   { opacity: 1; }
          80%  { opacity: 1; }
          100% { opacity: 0; }
        }
        .toast-overlay-bg {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,0.35);
          z-index: 9998;
          animation: toast-fade-out ${DURATION}ms ease forwards;
          pointer-events: none;
        }
        .toast-center-card {
          position: fixed;
          top: 50%;
          left: 50%;
          z-index: 9999;
          transform: translate(-50%, -50%);
          background: #fff;
          border-radius: 24px;
          padding: 40px 48px 36px;
          text-align: center;
          box-shadow: 0 32px 80px rgba(0,0,0,0.25);
          min-width: 280px;
          max-width: 360px;
          animation: toast-pop 0.4s cubic-bezier(0.34,1.56,0.64,1) both,
                     toast-fade-out ${DURATION}ms ease forwards;
          pointer-events: none;
        }
        .toast-big-icon {
          width: 80px;
          height: 80px;
          border-radius: 50%;
          display: grid;
          place-items: center;
          margin: 0 auto 20px;
        }
        .toast-big-icon.success {
          background: linear-gradient(145deg, #d1fae5, #a7f3d0);
          box-shadow: 0 8px 24px rgba(22,163,74,0.25);
        }
        .toast-big-icon.error {
          background: linear-gradient(145deg, #fee2e2, #fecaca);
          box-shadow: 0 8px 24px rgba(220,38,38,0.25);
        }
        .toast-big-icon svg {
          width: 44px;
          height: 44px;
          stroke-dasharray: 100;
          stroke-dashoffset: 0;
          animation: toast-icon-draw 0.5s ease 0.2s both;
        }
        .toast-center-title {
          font-size: 1.2rem;
          font-weight: 700;
          margin: 0 0 8px;
          color: #111827;
        }
        .toast-center-msg {
          font-size: 0.95rem;
          color: #6b7280;
          margin: 0;
          line-height: 1.5;
        }
        .toast-progress {
          margin-top: 22px;
          height: 4px;
          border-radius: 99px;
          background: #f3f4f6;
          overflow: hidden;
        }
        .toast-progress-bar {
          height: 100%;
          border-radius: 99px;
          animation: toast-icon-draw ${DURATION}ms linear both;
        }
        .toast-progress-bar.success { background: linear-gradient(90deg,#4ade80,#16a34a); }
        .toast-progress-bar.error   { background: linear-gradient(90deg,#f87171,#dc2626); }
        @keyframes shrink {
          from { width: 100%; }
          to   { width: 0%; }
        }
      `}</style>
      <div className="toast-overlay-bg" />
      <div className="toast-center-card">
        <div className={`toast-big-icon ${latest.type}`}>
          {latest.type === 'success' ? (
            <svg viewBox="0 0 52 52" fill="none" stroke="#16a34a" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="12,27 22,37 40,17" />
            </svg>
          ) : (
            <svg viewBox="0 0 52 52" fill="none" stroke="#dc2626" strokeWidth="4.5" strokeLinecap="round">
              <line x1="16" y1="16" x2="36" y2="36" />
              <line x1="36" y1="16" x2="16" y2="36" />
            </svg>
          )}
        </div>
        <p className="toast-center-title">
          {latest.type === 'success' ? 'Success!' : 'Something went wrong'}
        </p>
        <p className="toast-center-msg">{latest.message}</p>
        <div className="toast-progress">
          <div className={`toast-progress-bar ${latest.type}`} style={{ animation: `shrink ${DURATION}ms linear forwards` }} />
        </div>
      </div>
    </>
  )
}


