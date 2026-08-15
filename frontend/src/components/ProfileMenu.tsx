import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import API_URL from '../config'

type ProfileMenuProps = {
  userName: string
  roleLabel: string
}

function ProfileMenu({ userName, roleLabel }: ProfileMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const initial = userName.slice(0, 1).toUpperCase() || 'U'

  function handleLogout() {
    const token = sessionStorage.getItem('milk_token')
    if (token) {
      fetch(`${API_URL}/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {/* ignore network errors on logout */})
    }
    sessionStorage.removeItem('milk_user_name')
    sessionStorage.removeItem('milk_user_role')
    sessionStorage.removeItem('milk_user_contact')
    sessionStorage.removeItem('milk_user_id')
    sessionStorage.removeItem('milk_token')
    setIsOpen(false)
  }

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
    }
  }, [])

  return (
    <div className="profile-menu" ref={menuRef}>
      <button
        type="button"
        className="profile-icon-button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="Open profile menu"
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <span className="profile-avatar" aria-hidden="true">
          <span className="profile-icon-text">{initial}</span>
        </span>
        <span className="profile-button-name">{userName}</span>
      </button>

      {isOpen && (
        <div className="profile-dropdown" role="menu" aria-label="Profile options">
          <div className="profile-dropdown-header">
            <p className="profile-user-name">{userName}</p>
            <p className="profile-user-role">{roleLabel}</p>
          </div>
          <Link to="/my-profile" className="profile-dropdown-item" role="menuitem" onClick={() => setIsOpen(false)}>
            My Profile
          </Link>
          <Link to="/login" className="profile-dropdown-item profile-logout" role="menuitem" onClick={handleLogout}>
            Logout
          </Link>
        </div>
      )}
    </div>
  )
}

export default ProfileMenu
