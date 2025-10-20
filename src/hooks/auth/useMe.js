import { useEffect } from "react"
import { useStore } from '../../stores/StoreContext'

export const useMe = () => {
  const { auth } = useStore()

  useEffect(() => {
    auth.fetchProfile()
  }, [auth])

  return { 
    user: auth.user, 
    loading: auth.loading, 
    error: auth.error 
  }
}
