import { useState } from 'react'
import { useStore } from '../../stores/StoreContext'
import { deleteHistory } from '../../services/historyService'

export const useHistoryActions = (history, onDelete) => {
  const { auth } = useStore()
  const [isDeleting, setIsDeleting] = useState(false)
  const [showConfirmModal, setShowConfirmModal] = useState(false)

  const handleEdit = () => {
  }

  const handleDelete = async () => {
    if (!auth?.user) return
    
    setIsDeleting(true)
    try {
      await deleteHistory(history.id)
      if (onDelete) {
        onDelete(history.id)
      }
    } catch (err) {
      console.error('Ошибка удаления истории:', err)
    } finally {
      setIsDeleting(false)
      setShowConfirmModal(false)
    }
  }

  const handleDeleteClick = () => {
    setShowConfirmModal(true)
  }

  const handleCancelDelete = () => {
    setShowConfirmModal(false)
    setIsDeleting(false)
  }

  return {
    isDeleting,
    showConfirmModal,
    handleEdit,
    handleDelete: handleDeleteClick,
    handleConfirmDelete: handleDelete,
    handleCancelDelete
  }
} 
