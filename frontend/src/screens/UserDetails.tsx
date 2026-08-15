
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import API_URL from '../config'


type UserResponse = {
  id: number
  full_name: string
	role_name?: string | null
	email?: string | null
	phone_number?: string | null
	address_line1: string
	address_line2?: string | null
	city: string
	state: string
	postal_code: string
	country: string
	password_wrong_count: number
	password_reset_required: boolean
	account_locked: boolean
	created_at: string
}

function UserDetails() {
	const { id } = useParams()
	const [user, setUser] = useState<UserResponse | null>(null)

	const getUserDetails = async () => {

		try {
				const response = await fetch(`${API_URL}/users/${id}`, {
					headers: {
						Authorization: `Bearer ${sessionStorage.getItem('milk_token') || ''}`,
					},
				})
				if (!response.ok) {
					throw new Error('Failed to fetch user details')
				}
				const data = await response.json()
				setUser(data)
		} catch (error) {
			console.error(error)
		}
	}

    useEffect(() => {
        getUserDetails()
    }, [id])

    return (
        <section>
            <h1>User ID: {id}</h1>
			<h2>User Details:</h2>
			{user && (
				<ul>
					<li>Full Name: {user.full_name}</li>
					<li>Role: {user.role_name || 'customer'}</li>
					<li>Email: {user.email || '-'}</li>
					<li>Phone: {user.phone_number || '-'}</li>
					<li>Address: {user.address_line1}</li>
					<li>Address 2: {user.address_line2 || '-'}</li>
					<li>City: {user.city}</li>
					<li>State: {user.state}</li>
					<li>Postal Code: {user.postal_code}</li>
					<li>Country: {user.country}</li>
					<li>Password Wrong Count: {user.password_wrong_count}</li>
					<li>Password Reset Required: {user.password_reset_required ? 'Yes' : 'No'}</li>
					<li>Account Locked: {user.account_locked ? 'Yes' : 'No'}</li>
					<li>Registered At: {new Date(user.created_at).toLocaleString()}</li>
				</ul>
			)}
        </section>
    ) 
}
export default UserDetails