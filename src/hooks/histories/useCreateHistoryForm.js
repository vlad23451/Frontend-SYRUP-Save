import { useState } from 'react'
import { createHistory } from '../../services/historyService'
import { useMediaUpload } from '../common/useMediaUpload'

export const useCreateHistoryForm = (authorId, onSuccess, onClose) => {
  const [formData, setFormData] = useState({ title: "", description: "" })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  
  const {
    attachedFiles,
    mediaError,
    isAttachingFiles,
    hasFiles,
    handleFilesChange,
    attachFilesToHistory,
    clearFiles,
    setMediaError
  } = useMediaUpload()

  const handleChange = (e) => {
    setFormData(prev => ({
      ...prev,
      [e.target.name]: e.target.value
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError("")
    setMediaError('')

    try {
      const createdHistory = await createHistory({
        title: formData.title,
        description: formData.description,
        author_id: authorId   
      })
      
      if (hasFiles) {
        const filesAttached = await attachFilesToHistory(createdHistory.id)
        if (!filesAttached) {
          setError("История создана, но не удалось прикрепить файлы. Попробуйте прикрепить их при редактировании.")
          setLoading(false)
          return
        }
      }
      
      setFormData({ title: "", description: "" })
      clearFiles()
      onSuccess()
      onClose()
    } catch (err) {
      setError("Ошибка при создании истории: " + err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleClose = () => {
    if (!loading && !isAttachingFiles) {
      setFormData({ title: "", description: "" })
      setError("")
      clearFiles()
      onClose()
    }
  }

  const isLoading = loading || isAttachingFiles
  
  const formError = error || mediaError

  return { 
    formData, 
    loading: isLoading, 
    error: formError, 
    handleChange, 
    handleSubmit, 
    handleClose,
    attachedFiles,
    handleFilesChange,
    setMediaError: setError
  }
} 
