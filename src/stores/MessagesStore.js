import { makeAutoObservable, runInAction } from 'mobx'

import WebSocketStore from './WebSocketStore'
import ChatStore from './ChatStore'
import UserStatusStore from './UserStatusStore'
import { getChatHistory, getChatHistoryByMessageId } from '../services/chatService'
import { getUserId } from '../utils/localStorageUtils'
import { pinMessage, unpinMessage, getPinnedMessages } from '../services/pinnedMessagesService'
import { PrivateMediaService } from '../services/privateMediaService'

class MessagesStore {
  items = []
  loading = false
  error = null
  pinned = []
  loadingMore = false
  hasMore = true
  hasMoreNext = true
  currentChatId = null
  prevSkip = null
  nextSkip = null

  constructor() {
    makeAutoObservable(this)
  }

  setLoading(loading) {
    this.loading = loading
  }

  setError(error) {
    this.error = error
  }

  setLoadingMore(loading) {
    this.loadingMore = loading
  }

  setHasMore(hasMore) {
    this.hasMore = hasMore
  }

  setHasMoreNext(hasMoreNext) {
    this.hasMoreNext = hasMoreNext
  }

  setCurrentChatId(chatId) {
    this.currentChatId = chatId
  }

  setItems(data) {
    const items = data?.messages || data || []
    this.items = items.map(
      (m) => (
        { ...m, id: m.id || `${Date.now()}_${Math.random().toString(36).slice(2,8)}` }
      ))
  }

  prependItems(data, expectedLimit = 100) {
    // Добавляем старые сообщения в начало списка
    const items = data?.messages || data || []
    
    const newItems = items.map(
      (m) => (
        { ...m, id: m.id || `${Date.now()}_${Math.random().toString(36).slice(2,8)}` }
      ))
    
    // Бэкенд возвращает сообщения в обратном порядке (последние первыми)
    // Для старых сообщений нам нужно развернуть порядок
    const reversedNewItems = [...newItems].reverse()
    
    // Убираем дубликаты по ID
    const existingIds = new Set(this.items.map(m => m.id))
    const uniqueNewItems = reversedNewItems.filter(m => !existingIds.has(m.id))
    
    this.items = [...uniqueNewItems, ...this.items]
    
    // Если получили меньше сообщений чем запрашивали, значит больше нет
    if (items.length < expectedLimit) {
      this.hasMore = false
    }
  }

  appendItems(data, expectedLimit = 100) {
    const items = data?.messages || data || []
    
    const newItems = items.map(
      (m) => (
        { ...m, id: m.id || `${Date.now()}_${Math.random().toString(36).slice(2,8)}` }
      ))
    
    const reversedNewItems = [...newItems].reverse()
    
    const existingIds = new Set(this.items.map(m => m.id))
    const uniqueNewItems = reversedNewItems.filter(m => !existingIds.has(m.id))
    
    this.items = [...this.items, ...uniqueNewItems]
    
    if (items.length < expectedLimit) {
      this.hasMoreNext = false
    }
  }

  _processMessagesData(data, isInitialLoad = true) {
    const items = data?.messages || data || []
    
    if (data?.is_online !== undefined && data?.last_seen !== undefined && data?.user_id) {
      UserStatusStore.updateUserStatus(data.user_id, {
        is_online: data.is_online,
        last_seen: data.last_seen,
        timestamp: new Date().toISOString()
      })
    }

    const processedItems = items.map(
      (m) => (
        { ...m, id: m.id || `${Date.now()}_${Math.random().toString(36).slice(2,8)}` }
      ))
    
    if (isInitialLoad) {
      return processedItems.reverse()
    }
    
    return processedItems
  }

  clearMessages() {
    this.items = []
    this.loading = false
    this.error = null
    this.hasMore = true
    this.hasMoreNext = true
    this.currentChatId = null
    this.loadingMore = false
    this.prevSkip = null
    this.nextSkip = null
  }

  addMessage(message) {
    const withId = { ...message,
              id: message.id || `${Date.now()}_${Math.random().toString(36).slice(2,8)}` }
    this.items = [...this.items, withId]
  }

  async sendVoiceMessage(chatId, audioBlob, duration) {
    const userId = getUserId()
    if (!userId || !chatId || !audioBlob) {
      console.error('Недостаточно данных для отправки голосового сообщения')
      return
    }

    const placeholderId = `voice_temp_${Date.now()}`
    const placeholderMessage = {
      id: placeholderId,
      chat_id: chatId,
      from_me: true,
      type: 'voice_message',
      audio_url: URL.createObjectURL(audioBlob), // Временно используем Blob URL для предпросмотра
      duration: duration,
      timestamp: new Date().toISOString(),
      status: 'sending'
    }
    this.addMessage(placeholderMessage)

    try {
      const audioId = await PrivateMediaService.uploadAudio(audioBlob)
      
      if (audioId) {
        // Отправляем WebSocket сообщение с ID файла
        WebSocketStore.sendVoiceMessage(chatId, userId, audioId, duration)

        // Обновляем временное сообщение в сторе с реальным ID и статусом
        runInAction(() => {
          this.items = this.items.map(m => 
            m.id === placeholderId 
              ? { ...m, id: audioId, audio_url: `/private-media/files/${audioId}`, status: 'sent' } 
              : m
          )
        })
      }
    } catch (error) {
      console.error('Ошибка отправки голосового сообщения:', error)
      runInAction(() => {
        // Помечаем сообщение как ошибку
        this.items = this.items.map(m => 
          m.id === placeholderId 
            ? { ...m, status: 'failed', error: error.message } 
            : m
        )
      })
    }
  }

  async sendVideoCircleMessage(chatId, videoBlob, duration) {
    const userId = getUserId()
    if (!userId || !chatId || !videoBlob) {
      console.error('Недостаточно данных для отправки видео кружка')
      return
    }

    const placeholderId = `video_circle_temp_${Date.now()}`
    const placeholderMessage = {
      id: placeholderId,
      chat_id: chatId,
      from_me: true,
      type: 'video_circle_message',
      video_url: URL.createObjectURL(videoBlob), // Временно используем Blob URL для предпросмотра
      duration: duration,
      timestamp: new Date().toISOString(),
      status: 'sending'
    }
    this.addMessage(placeholderMessage)

    try {
      const videoId = await PrivateMediaService.uploadVideoCircle(videoBlob)
      
      if (videoId) {
        // Отправляем WebSocket сообщение с ID файла
        WebSocketStore.sendVideoCircleMessage(chatId, userId, videoId, duration)

        // Обновляем временное сообщение в сторе с реальным ID и статусом
        runInAction(() => {
          this.items = this.items.map(m => 
            m.id === placeholderId 
              ? { ...m, id: videoId, video_url: `/private-media/files/${videoId}`, status: 'sent' } 
              : m
          )
        })
      }
    } catch (error) {
      console.error('Ошибка отправки видео кружка:', error)
      runInAction(() => {
        // Помечаем сообщение как ошибку
        this.items = this.items.map(m => 
          m.id === placeholderId 
            ? { ...m, status: 'failed', error: error.message } 
            : m
        )
      })
    }
  }

  removeMessageAt(index) {
    const removed = this.items[index]
    this.items = this.items.filter((_, i) => i !== index)
    if (removed?.id) {
      this.pinned = this.pinned.filter(p => p.id !== removed.id)
    }
  }

  removeMessageById(messageId) {
    const removed = this.items.find(m => m.id === messageId)
    this.items = this.items.filter(m => m.id !== messageId)
    if (removed?.id) {
      this.pinned = this.pinned.filter(p => p.id !== removed.id)
    }
  }

  editMessageAt(index, newText) {
    this.items = this.items.map((m, i) => (i === index ? { ...m, text: newText } : m))
  }

  editMessageById(messageId, newText) {
    runInAction(() => {
      this.items = this.items.map(m => 
        m.id === messageId ? { 
          ...m, 
          text: newText, 
          edited_at: new Date().toISOString()
        } : m
      )
    })
  }

  removeMessagesByIndices(indices) {
    const removeSet = new Set(indices)
    const removedIds = this.items.filter((_, i) => removeSet.has(i)).map(m => m.id).filter(Boolean)
    this.items = this.items.filter((_, i) => !removeSet.has(i))
    if (removedIds.length) {
      const rem = new Set(removedIds)
      this.pinned = this.pinned.filter(p => !rem.has(p.id))
    }
  }

  async pinMessageById(messageId, scope = 'me', chatId = null) {
    if (!messageId) return

    try {
      const currentChatId = chatId || this.getCurrentChatId()
      if (!currentChatId) {
        console.error('Нет ID чата для закрепления сообщения')
        return
      }

      await pinMessage(currentChatId, messageId)
      
      await this.loadPinnedMessages(currentChatId)
    } catch (error) {
      console.error('Ошибка при закреплении сообщения:', error)
      throw error
    }
  }

  async unpinMessageById(messageId, chatId = null) {
    if (!messageId) return

    try {
      const currentChatId = chatId || this.getCurrentChatId()
      if (!currentChatId) {
        console.error('Нет ID чата для открепления сообщения')
        return
      }

      await unpinMessage(currentChatId, messageId)
      
      await this.loadPinnedMessages(currentChatId)
    } catch (error) {
      console.error('Ошибка при откреплении сообщения:', error)
      throw error
    }
  }

  async loadPinnedMessages(chatId) {
    if (!chatId) return

    try {
      const response = await getPinnedMessages(chatId)
      
      runInAction(() => {
        this.pinned = (response.pinned_messages || []).map(pinned => ({
          id: pinned.id,
          messageId: pinned.message.id,
          scope: 'all',
          pinnedAt: pinned.pinned_at,
          pinnedBy: pinned.pinned_by_user,
          message: pinned.message,
          chatTitle: pinned.chat_title,
          companionLogin: pinned.companion_login,
          companionAvatarUrl: pinned.companion_avatar_url
        }))
      })
    } catch (error) {
      console.error('Ошибка при загрузке закрепленных сообщений:', error)
    }
  }

  getCurrentChatId() {
    const chatStore = this.getChatStore()
    return chatStore?.selectedChat?.chat_id || chatStore?.selectedChat?.id
  }

  getChatStore() {
    return window.__mobxStores?.chat
  }

  getPinnedMessages() {
    return this.pinned
  }

  markOwnMessagesReadUntil(chatId, untilTimestamp, readerUserId) {
    try {
      const currentUserId = getUserId()
      if (!currentUserId || String(currentUserId) === String(readerUserId)) return

      const untilMs = Date.parse(untilTimestamp)
      if (Number.isNaN(untilMs)) return

      let readCount = 0

      runInAction(() => {
        this.items = (this.items || []).map((m) => {
          if (!m) return m

          if (String(m.chat_id) !== String(chatId)) return m
          
          if (m.from_me === true) return m
          
          const timeStr = m.timestamp || m.time
          const t = Date.parse(timeStr)

          if (!Number.isNaN(t)) {
            if (t <= untilMs) {
              readCount++
              return { ...m, is_read: true }
            }
            return m
          }
          
          if (typeof timeStr === 'string' && typeof untilTimestamp === 'string') {
            if (timeStr === untilTimestamp) {
              readCount++
              return { ...m, is_read: true }
            }
            
            const norm = (s) => s.replace(/Z$/, '').replace(/\+\d{2}:?\d{2}$/, '').slice(0, 19)
            if (norm(timeStr) === norm(untilTimestamp)) {
              readCount++
              return { ...m, is_read: true }
            }
          }
          return m
        })
      })  

      if (readCount > 0) {
        import('./ChatStore').then(({ default: ChatStore }) => {
          ChatStore.updateUnreadCountFromReadMessages(chatId, readCount)
        })
      }
    } catch (error) {console.error(error)}
  }

  isNewChat(selectedChat) {
    return !selectedChat || !selectedChat.chat_id
  }

  updateUnreadCountForChat(chatId) {
    const unreadCount = (this.items || []).filter(m => 
      m.chat_id === chatId && 
      !m.from_me && 
      (m.is_read === false || m.is_read === undefined)
    ).length

    import('./ChatStore').then(({ default: ChatStore }) => {
      if (unreadCount === 0) {
        ChatStore.markChatAsRead(chatId)
      } else {
        ChatStore.unreadCounts.set(chatId, unreadCount)
      }
    })
  }

  async fetchHistoryByCompanionId(companionId, skip = 0, limit = 100) {
    this.setLoading(true)
    this.setError(null)
    this.setHasMore(true)
    this.setHasMoreNext(false)
    this.prevSkip = null
    this.nextSkip = null
    try {
      const selectedChat = ChatStore.selectedChat
      
      const isNew = this.isNewChat(selectedChat)
      
      if (isNew) {
        const chatId = await WebSocketStore.sendJoinChat(companionId)
        const data = await getChatHistory(chatId, skip, limit)
        runInAction(() => {
          this.items = this._processMessagesData(data)
          this.loading = false
          this.currentChatId = chatId
          if ((data?.messages || data || []).length < limit) {
            this.hasMore = false
          }
          this.prevSkip = data.prev_skip
          this.nextSkip = data.next_skip
        })
      } else {
        const chatId = selectedChat.chat_id
        const data = await getChatHistory(chatId, skip, limit)
        runInAction(() => {
          this.items = this._processMessagesData(data)
          this.loading = false
          this.currentChatId = chatId
          if ((data?.messages || data || []).length < limit) {
            this.hasMore = false
          }
          this.prevSkip = data.prev_skip
          this.nextSkip = data.next_skip
        })
      }
    } catch (error) {
      runInAction(() => {
        this.error = error.message
        this.loading = false
      })
    }
  }

  async fetchHistoryByChatId(chatId, skip = 0, limit = 100) {
    this.setLoading(true)
    this.setError(null)
    this.setHasMore(true)
    this.setHasMoreNext(false)
    this.prevSkip = null
    this.nextSkip = null
    try {
      const data = await getChatHistory(chatId, skip, limit)
      runInAction(() => {
        this.items = this._processMessagesData(data)
        this.loading = false
        this.currentChatId = chatId
        if ((data?.messages || data || []).length < limit) {
          this.hasMore = false
        }
        this.prevSkip = data.prev_skip
        this.nextSkip = data.next_skip
      })
    } catch (error) {
      runInAction(() => {
        this.error = error.message
        this.loading = false
      })
    }
  }

  async fetchHistoryAtMessage(chatId, messageId) {
    this.setLoading(true)
    this.setError(null)
    try {
      const data = await getChatHistoryByMessageId(chatId, messageId)
      runInAction(() => {
        this.items = this._processMessagesData(data, true)
        this.loading = false
        this.currentChatId = chatId
        this.prevSkip = data.prev_skip
        this.nextSkip = data.next_skip
        this.hasMore = data.prev_skip !== null && data.prev_skip !== undefined
        this.hasMoreNext = data.next_skip !== null && data.next_skip !== undefined
      })
    } catch (error) {
      runInAction(() => {
        this.error = error.message
        this.loading = false
      })
    }
  }

  async loadMoreMessages() {
    if (this.loadingMore || !this.hasMore || !this.currentChatId) {
      return
    }

    this.setLoadingMore(true)
    this.setError(null)

    try {
      const skip = this.prevSkip ?? this.items.length
      const data = await getChatHistory(this.currentChatId, skip, 100)
      
      runInAction(() => {
        this.prependItems(data, 100)
        this.prevSkip = data.prev_skip
        this.hasMore = data.prev_skip !== null && data.prev_skip !== undefined
        this.loadingMore = false
      })
    } catch (error) {
      runInAction(() => {
        this.error = error.message
        this.loadingMore = false
      })
    }
  }

  async loadMoreNextMessages() {
    if (this.loadingMore || !this.hasMoreNext || !this.currentChatId || this.nextSkip === null) {
      return
    }

    this.setLoadingMore(true)
    this.setError(null)

    try {
      const data = await getChatHistory(this.currentChatId, this.nextSkip, 100)
      
      runInAction(() => {
        this.appendItems(data, 100)
        this.nextSkip = data.next_skip
        this.hasMoreNext = data.next_skip !== null && data.next_skip !== undefined
        this.loadingMore = false
      })
    } catch (error) {
      runInAction(() => {
        this.error = error.message
        this.loadingMore = false
      })
    }
  }
}

const MessageStore = new MessagesStore()

export default MessageStore
