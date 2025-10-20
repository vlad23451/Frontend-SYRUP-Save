import React, { useState } from 'react'
import { useAuthForm } from '../../hooks/auth/useAuthForm'
import AuthFields from './AuthFields'
import SwitchAuthLink from './SwitchAuthLink'

const AuthForm = ({ isRegister }) => {
  const { loginInput, setLoginInput, password, setPassword, error, loading, handleSubmit: baseHandleSubmit } = useAuthForm(isRegister)
  const [about, setAbout] = useState("")

  const handleSubmit = (e) => {
    e.preventDefault()
    if (isRegister) {
      baseHandleSubmit(e, { about })
    } else {
      baseHandleSubmit(e)
    }
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <h2 className="auth-title">
        {isRegister ? 'Регистрация' : 'Вход'}
      </h2>
      {error && <div className="auth-error">Ошибка: {error}</div>}
      
      <AuthFields
        loginInput={loginInput}
        setLoginInput={setLoginInput}
        password={password}
        setPassword={setPassword}
        about={about}
        setAbout={setAbout}
        isRegister={isRegister}
        loading={loading}
      />
      
      <button type="submit" disabled={loading} className="auth-submit-btn">
        {loading
          ? isRegister ? "Регистрация..." : "Вход..."
          : isRegister ? "Зарегистрироваться" : "Войти"}
      </button>
      
      <SwitchAuthLink isRegister={isRegister} />
    </form>
  )
}

export default AuthForm 
