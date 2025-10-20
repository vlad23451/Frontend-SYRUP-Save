import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { login, register } from '../../services/authService'
import { useStore } from '../../stores/StoreContext'
import { useToast } from '../../contexts/ToastContext'

export const useAuthForm = (isRegister) => {
  const [loginInput, setLoginInput] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { auth } = useStore()
  const { error: showErrorToast } = useToast()

  const handleSubmit = async (e, extra = {}) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      let response

      if (isRegister) {
        response = await register(loginInput, password, extra.about)
        
        if (response.user) {
          auth.setUser({ ...response.user })
          try { 
            const userId = response.user_id || response.user.id || response.user.user_id
            if (userId) localStorage.setItem('user_id', String(userId))
          } catch {}
        } else {
          auth.setUser(null)
          try { localStorage.removeItem('user_id') } catch {}
        }
      } else {
        response = await login(loginInput, password)
        
        if (response.user) {
          auth.setUser({ ...response.user })
          try { 
            const userId = response.user_id || response.user.id || response.user.user_id
            if (userId) localStorage.setItem('user_id', String(userId))
          } catch {}
        } else {
          auth.setUser(null)
          try { localStorage.removeItem('user_id') } catch {}
        }
      }
      
      const from = location.state?.from?.pathname || '/'
      navigate(from, { replace: true })
    } catch (error) {
      if (error.isLoginError && error.status === 400) {
        showErrorToast('Неверный логин или пароль', 5000)
        setError('')
      } else {
        setError(error.message)
      }
    } finally {
      setLoading(false)
    }
  }

  return {loginInput,
          setLoginInput,
          password,
          setPassword,
          error,
          loading,
          handleSubmit}
}
