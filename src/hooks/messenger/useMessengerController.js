import { useEffect, useState, useCallback, useRef } from 'react'
import { useStore } from '../../stores/StoreContext'
import { getUserId } from '../../utils/localStorageUtils'
import { getLastUnreadMessageTimeFromDOM } from '../../utils/chatUtils'

export const useMessengerController = (selectedChat) => { 
  const { messages, chat, websocket } = useStore()
  const [showCallMenu, setShowCallMenu] = useState(false)
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const [replyingTo, setReplyingTo] = useState(null)
  const [selectedIndices, setSelectedIndices] = useState([])
  const [messageToScrollTo, setMessageToScrollTo] = useState(null)
  const lastMarkSentRef = useRef({ chatId: null, until: null })
  const lastFetchedChatRef = useRef(null)

  useEffect(() => {
    let cancelled = false

    const run = async () => {
      if (!selectedChat) {
        messages.clearMessages?.()
        lastFetchedChatRef.current = null
        return
      }

      const currentChatKey = selectedChat.chat_id || selectedChat.companion_id || selectedChat.companionId || selectedChat.id || selectedChat.companion_login
      
      if (lastFetchedChatRef.current === currentChatKey) {
        return
      }
      
      try {
        if (selectedChat.chat_id) {
          await messages.fetchHistoryByChatId?.(selectedChat.chat_id, 0, 100)
          await messages.loadPinnedMessages?.(selectedChat.chat_id)
          lastFetchedChatRef.current = selectedChat.chat_id
        } else {
          const companionId = selectedChat.companion_id || selectedChat.companionId || selectedChat.id
          if (companionId) {
            chat.setLoadingChatId(true)
            
            try {
              const chatId = await websocket.sendJoinChat(companionId)
              
              const updatedChat = {
                ...selectedChat,
                chat_id: chatId
              }
              
              const updatedItems = chat.items.map(item => 
                item === selectedChat ? updatedChat : item
              )

              chat.setItems(updatedItems)
              chat.selectChat(updatedChat)
              
              await messages.fetchHistoryByChatId?.(chatId, 0, 100)
              await messages.loadPinnedMessages?.(chatId)
              lastFetchedChatRef.current = chatId
              
            } catch (error) {
              console.error('Ошибка получения chat_id через WebSocket:', error)
              await messages.fetchHistoryByCompanionId?.(companionId, 0, 100)
              lastFetchedChatRef.current = companionId
            } finally {
              chat.setLoadingChatId(false)
            }
          } else if (selectedChat.companion_login) {
            await messages.fetchMessages?.(selectedChat.companion_login)
            lastFetchedChatRef.current = selectedChat.companion_login
          } else {
            messages.clearMessages?.()
            lastFetchedChatRef.current = null
          }
        }
      } catch (error) {
        console.error('Ошибка при загрузке истории чата:', error)
      }
      if (cancelled) return
    }
    run()
    
    return () => { cancelled = true }
  }, [selectedChat, messages, chat, websocket])

  useEffect(() => {
    try {
      const currentChatId = chat.selectedChat?.chat_id
      const userId = getUserId()
      if (!currentChatId || !userId) return

      const items = messages.items || []
      const unreadIncoming = items.filter(m => !m.from_me && (m.is_read === false || m.is_read === undefined))
      
      messages.updateUnreadCountForChat(currentChatId)
      
      if (unreadIncoming.length > 0) {
        const lastUnread = unreadIncoming[unreadIncoming.length - 1]
        let untilTimestamp = lastUnread?.timestamp || lastUnread?.time
        
        if (!untilTimestamp) {
          untilTimestamp = getLastUnreadMessageTimeFromDOM()
        }
        
        if (!untilTimestamp) return

        const prev = lastMarkSentRef.current
        if (prev && prev.chatId === currentChatId && prev.until === untilTimestamp) return

        websocket.sendMarkAsRead(currentChatId, userId, untilTimestamp)
        lastMarkSentRef.current = { chatId: currentChatId, until: untilTimestamp }
      }
    } catch (error) {
      console.error('Ошибка при отправке mark_as_read:', error)
    }
  }, [messages, chat, websocket])

  const handleSend = useCallback(async (text, files) => {
    if (!text?.trim() && (!files || files.length === 0)) {
      return
    }
    if (!selectedChat) {
      return
    }

    try {
      const senderId = getUserId()
      
      if (!senderId) {
        console.error('Нет senderId для отправки сообщения')
        return
      }
      
      let chatId = selectedChat.chat_id
            
      if (!chatId) {
        const companionId = selectedChat.companion_id || selectedChat.companionId || selectedChat.id
        if (!companionId) {
          console.error('Нет companionId для чата')
          return
        }

        try {
          chatId = await websocket.sendJoinChat(companionId)
          
          const updatedChat = {
            ...selectedChat,
            is_temporary: false,
            chat_id: chatId,
            companion_id: companionId
          }
          
          const updatedItems = chat.items.map(item => 
            item === selectedChat ? updatedChat : item
          )
          chat.setItems(updatedItems)
          chat.selectChat(updatedChat)
          
        } catch (error) {
          console.error('Ошибка получения chat_id через WebSocket:', error)
          return
        }
      }

      let attachedFileIds = []
      if (files && files.length > 0) {
        try {
          for (const fileInfo of files) {
            if (fileInfo.uploaded && fileInfo.fileId && !fileInfo.uploadError) {
              attachedFileIds.push(fileInfo.fileId)
            } else {
              console.warn('Пропускаем файл с ошибкой или незагруженный:', fileInfo.file.name, fileInfo.uploadError)
            }
          }
        } catch (error) {
          console.error('Ошибка при подготовке файлов:', error)
        }
      }
      
      const sendMessageSuccess = websocket.sendTextMessage(senderId, chatId, text, attachedFileIds)

      if (!sendMessageSuccess) {
        console.error('Ошибка отправки сообщения через WebSocket')
        return
      }

      setReplyingTo(null)
    } catch (error) {
      console.error('Ошибка при отправке сообщения:', error)
    }
  }, [chat, websocket, selectedChat])

  const handleDeleteAt = useCallback((index) => {
    const message = messages.items?.[index]
    if (message?.id) {
      websocket.sendDeleteMessage(message.id)
    } else {
    messages.removeMessageAt?.(index)
    }
  }, [messages, websocket])

  const handleDeleteById = useCallback((messageId) => {
    if (messageId) {
      websocket.sendDeleteMessage(messageId)
    }
  }, [websocket])

  const handleEditById = useCallback((messageId, newText) => {
    if (messageId && newText) {
      websocket.sendEditMessage(messageId, newText)
    }
  }, [websocket])

  const toggleSelect = useCallback((index) => {
    setSelectedIndices(prev => prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index])
  }, [])

  const clearSelection = useCallback(() => setSelectedIndices([]), [])

  const bulkDelete = useCallback(() => {
    if (selectedIndices.length === 0) return
    messages.removeMessagesByIndices?.(selectedIndices)
    setSelectedIndices([])
  }, [messages, selectedIndices])

  const [forwardModalOpen, setForwardModalOpen] = useState(false)
  const [pinnedListOpen, setPinnedListOpen] = useState(false)
  const bulkForward = useCallback(() => {
    if (selectedIndices.length === 0) return
    setForwardModalOpen(true)
  }, [selectedIndices])

  const openPinModal = useCallback(async (message) => {
    if (!message?.id) return
    
    try {
      const currentChatId = selectedChat?.chat_id || selectedChat?.id
      if (!currentChatId) {
        console.error('Нет ID чата для закрепления сообщения')
        return
      }
      
      await messages.pinMessageById?.(message.id, 'all', currentChatId)
    } catch (error) {
      console.error('Ошибка при закреплении сообщения:', error)
    }
  }, [messages, selectedChat])


  const unpinById = useCallback(async (id) => {
    try {
      const currentChatId = selectedChat?.chat_id || selectedChat?.id
      if (!currentChatId) {
        console.error('Нет ID чата для открепления сообщения')
        return
      }
      
      await messages.unpinMessageById?.(id, currentChatId)
    } catch (error) {
      console.error('Ошибка при откреплении сообщения:', error)
    }
  }, [messages, selectedChat])
  
  const loadMoreMessages = useCallback(async () => {
    await messages.loadMoreMessages()
  }, [messages]);
  
  const loadMoreNextMessages = useCallback(async () => {
    await messages.loadMoreNextMessages()
  }, [messages]);

  const handleGoToMessage = useCallback(async (messageId) => {
    const chatId = selectedChat?.chat_id
    if (chatId && messageId) {
      await messages.fetchHistoryAtMessage(chatId, messageId)
      setMessageToScrollTo(messageId)
    }
  }, [messages, selectedChat])
  
  return {
    messages,
    showCallMenu,
    setShowCallMenu,
    showMoreMenu,
    setShowMoreMenu,
    handleSend,
    handleDeleteAt,
    handleDeleteById,
    handleEditById,
    replyingTo,
    handleReply: setReplyingTo,
    handleCancelReply: () => setReplyingTo(null),
    selectedIndices,
    toggleSelect,
    clearSelection,
    bulkDelete,
    bulkForward,
    forwardModalOpen,
    setForwardModalOpen,
    openPinModal,
    pinnedListOpen,
    setPinnedListOpen,
    unpinById,
    getPinned: () => messages.getPinnedMessages?.() || [],
    loadMoreMessages,
    handleGoToMessage,
    messageToScrollTo,
    setMessageToScrollTo,
    hasMoreMessages: messages.hasMore,
    hasMoreNextMessages: messages.hasMoreNext,
    loadMoreNextMessages,
    loading: messages.loading,
    loadingMore: messages.loadingMore,
  }
}
