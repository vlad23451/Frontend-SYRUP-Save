import React, { useState, useRef } from 'react'
import { PrivateMediaService } from '../../services/privateMediaService'

const MessageInput = ({ onSend, replyTo, onCancelReply, disabled = false }) => {
  const [input, setInput] = useState('')
  const [selectedFiles, setSelectedFiles] = useState([])
  const [uploading, setUploading] = useState(false)
  const [uploadingFiles, setUploadingFiles] = useState(new Set()) // ID файлов, которые загружаются
  const [recordMode, setRecordMode] = useState('text') // 'text', 'voice', 'video'
  const [isRecording, setIsRecording] = useState(false)
  const [recordingDuration, setRecordingDuration] = useState(0)
  const [recordedAudioBlob, setRecordedAudioBlob] = useState(null)
  const [recordedVideoBlob, setRecordedVideoBlob] = useState(null)
  const mediaRecorderRef = useRef(null)
  const audioChunksRef = useRef([])
  const videoChunksRef = useRef([]) // Для хранения чанков видео
  const recordingIntervalRef = useRef(null)
  const fileInputRef = useRef(null)
  const videoPreviewRef = useRef(null) // Для отображения видео во время записи

  const startRecording = async (mediaType = 'audio') => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ [mediaType]: true, video: mediaType === 'video' })
      mediaRecorderRef.current = new MediaRecorder(stream, { mimeType: mediaType === 'video' ? 'video/webm' : 'audio/webm' })

      if (mediaType === 'audio') {
        audioChunksRef.current = []
        mediaRecorderRef.current.ondataavailable = (event) => {
          if (event.data.size > 0) {
            audioChunksRef.current.push(event.data)
          }
        }

        mediaRecorderRef.current.onstop = () => {
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' })
          setRecordedAudioBlob(audioBlob)
          setIsRecording(false)
          clearInterval(recordingIntervalRef.current)
          stream.getTracks().forEach(track => track.stop())
        }
      } else if (mediaType === 'video') {
        videoChunksRef.current = []
        mediaRecorderRef.current.ondataavailable = (event) => {
          if (event.data.size > 0) {
            videoChunksRef.current.push(event.data)
          }
        }

        mediaRecorderRef.current.onstop = () => {
          const videoBlob = new Blob(videoChunksRef.current, { type: 'video/webm' })
          setRecordedVideoBlob(videoBlob)
          setIsRecording(false)
          clearInterval(recordingIntervalRef.current)
          stream.getTracks().forEach(track => track.stop())
        }
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = stream
          videoPreviewRef.current.play()
        }
      }

      mediaRecorderRef.current.start()
      setIsRecording(true)
      setRecordingDuration(0)
      recordingIntervalRef.current = setInterval(() => {
        setRecordingDuration(prev => prev + 1)
      }, 1000)

    } catch (error) {
      console.error('Ошибка при доступе к медиаустройствам или записи:', error)
      setIsRecording(false)
      setRecordedAudioBlob(null)
      setRecordedVideoBlob(null)
      setRecordingDuration(0)
      clearInterval(recordingIntervalRef.current)
    }
  }

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop()
    }
  }

  const cancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop()
    }
    setIsRecording(false)
    setRecordedAudioBlob(null)
    setRecordedVideoBlob(null)
    setRecordingDuration(0)
    clearInterval(recordingIntervalRef.current)
    if (mediaRecorderRef.current?.stream) {
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop())
    }
  }

  const handleSendVoiceMessage = async () => {
    if (recordedAudioBlob) {
      console.log('Отправка голосового сообщения:', recordedAudioBlob)
      onSend(null, [{ file: recordedAudioBlob, typeInfo: { icon: '🎵', type: 'audio' }, uploaded: false, id: `voice_${Date.now()}` }])
      setRecordedAudioBlob(null)
      setRecordingDuration(0)
      setRecordMode('text')
    }
  }

  const handleSendVideoCircleMessage = async () => {
    if (recordedVideoBlob) {
      console.log('Отправка кружка:', recordedVideoBlob)
      onSend(null, [{ file: recordedVideoBlob, typeInfo: { icon: '📹', type: 'video' }, uploaded: false, id: `video_circle_${Date.now()}` }])
      setRecordedVideoBlob(null)
      setRecordingDuration(0)
      setRecordMode('text')
    }
  }

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSubmit = async (e) => {
    e.preventDefault()
    
    if (recordedAudioBlob) {
      handleSendVoiceMessage()
      return
    }

    if (recordedVideoBlob) {
      handleSendVideoCircleMessage()
      return
    }

    // Проверяем, есть ли файлы, которые еще загружаются
    const hasUploadingFiles = uploadingFiles.size > 0
    const hasUnuploadedFiles = selectedFiles.some(f => !f.uploaded)
    const hasValidFiles = selectedFiles.some(f => f.uploaded && f.fileId && !f.uploadError)
    
    if ((input.trim() || hasValidFiles) && !disabled && !uploading && !hasUploadingFiles && !hasUnuploadedFiles) {
      setUploading(true)
      try {
        // Отправляем сообщение с прикрепленными файлами (только успешно загруженные)
        const validFiles = selectedFiles.filter(f => f.uploaded && f.fileId && !f.uploadError)
        await onSend(input, validFiles)
        setInput('')
        setSelectedFiles([])
        setUploadingFiles(new Set())
        // Очищаем input файла
        if (fileInputRef.current) {
          fileInputRef.current.value = ''
        }
      } catch (error) {
        console.error('Ошибка отправки сообщения:', error)
      } finally {
        setUploading(false)
      }
    }
  }

  const handleFileSelect = async (e) => {
    if (disabled || uploading) return
    
    const files = Array.from(e.target.files)
    if (files.length > 0) {
      // Добавляем информацию о типе файла для каждого файла
      const filesWithInfo = files.map(file => ({
        file,
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        typeInfo: PrivateMediaService.getFileTypeInfo(file.name),
        uploaded: false, // Флаг загрузки
        fileId: null, // ID файла с сервера
        uploadError: null // Ошибка загрузки
      }))
      
      setSelectedFiles(prev => [...prev, ...filesWithInfo])
      
      // Загружаем файлы сразу после выбора
      for (const fileInfo of filesWithInfo) {
        setUploadingFiles(prev => new Set([...prev, fileInfo.id]))
        
        try {
          const fileId = await PrivateMediaService.uploadFile(fileInfo.file)
          
          // Обновляем файл с полученным ID
          setSelectedFiles(prev => prev.map(f => 
            f.id === fileInfo.id 
              ? { ...f, uploaded: true, fileId }
              : f
          ))
          
          console.log('Файл загружен:', fileInfo.file.name, 'ID:', fileId)
        } catch (error) {
          console.error('Ошибка загрузки файла:', fileInfo.file.name, error)
          
          // Помечаем файл как загруженный с ошибкой
          setSelectedFiles(prev => prev.map(f => 
            f.id === fileInfo.id 
              ? { ...f, uploaded: true, uploadError: error.message }
              : f
          ))
        } finally {
          setUploadingFiles(prev => {
            const newSet = new Set(prev)
            newSet.delete(fileInfo.id)
            return newSet
          })
        }
      }
    }
  }

  const removeFile = (fileId) => {
    setSelectedFiles(prev => prev.filter(f => f.id !== fileId))
  }

  return (
    <form onSubmit={handleSubmit} className="message-form">
      {replyTo && (
        <div className="reply-preview">
          <div className="reply-title">Ответ на сообщение</div>
          <div className="reply-body">
            <div className="reply-user">{replyTo.user}</div>
            <div className="reply-text">{replyTo.text?.slice(0, 160) || ''}</div>
          </div>
          <button type="button" className="reply-cancel" onClick={onCancelReply} title="Отменить">
            ×
          </button>
        </div>
      )}
      {selectedFiles.length > 0 && (
        <div className="selected-files">
          {selectedFiles.map((fileInfo) => {
            const isUploading = uploadingFiles.has(fileInfo.id)
            const hasError = fileInfo.uploadError
            const isUploaded = fileInfo.uploaded && fileInfo.fileId && !hasError
            
            return (
              <div key={fileInfo.id} className={`selected-file ${hasError ? 'error' : ''} ${isUploaded ? 'uploaded' : ''}`}>
                <span className="file-icon">
                  {isUploading ? '⏳' : hasError ? '❌' : isUploaded ? '✅' : fileInfo.typeInfo.icon}
                </span>
                <span className="file-name" title={fileInfo.file.name}>
                  {fileInfo.file.name}
                </span>
                <span className="file-size">
                  {formatFileSize(fileInfo.file.size)}
                </span>
                {hasError && (
                  <span className="error-message" title={fileInfo.uploadError}>
                    Ошибка загрузки
                  </span>
                )}
                <button 
                  type="button" 
                  className="remove-file-btn"
                  onClick={() => removeFile(fileInfo.id)}
                  disabled={disabled || uploading || isUploading}
                  title="Удалить файл"
                >
                  ×
                </button>
              </div>
            )
          })}
        </div>
      )}
      <div className="message-input-container">
        <label className={`attach-file-btn ${disabled || uploading || uploadingFiles.size > 0 ? 'disabled' : ''}`} title="Прикрепить файл">
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileSelect}
            style={{ display: 'none' }}
            disabled={disabled || uploading || uploadingFiles.size > 0}
            multiple
            accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.zip,.rar"
          />
          📎
        </label>
        {recordMode === 'text' && (
          <button
            type="button"
            className={`record-mode-btn ${disabled || uploading || uploadingFiles.size > 0 ? 'disabled' : ''}`}
            onClick={() => setRecordMode('voice')}
            disabled={disabled || uploading || uploadingFiles.size > 0}
            title="Записать голосовое сообщение"
          >
            🎤
          </button>
        )}
        {recordMode === 'voice' && (
          <>
            <button
              type="button"
              className={`record-mode-btn ${isRecording ? 'recording' : ''} ${disabled || uploading || uploadingFiles.size > 0 ? 'disabled' : ''}`}
              onClick={isRecording ? stopRecording : () => startRecording('audio')}
              disabled={disabled || uploading || uploadingFiles.size > 0}
              title={isRecording ? "Остановить запись" : "Начать запись голосового сообщения"}
            >
              {isRecording ? '■' : '●'}
            </button>
            {isRecording && (
              <span className="recording-duration">
                {formatTime(recordingDuration)}
              </span>
            )}
            {recordedAudioBlob && !isRecording && (
              <button
                type="button"
                className="record-mode-btn cancel-record-btn"
                onClick={cancelRecording}
                title="Отменить запись"
                disabled={disabled || uploading || uploadingFiles.size > 0}
              >
                ✖
              </button>
            )}
            {recordedAudioBlob && !isRecording && (
              <audio src={URL.createObjectURL(recordedAudioBlob)} controls style={{ marginLeft: '8px' }} />
            )}
            <button
              type="button"
              className={`record-mode-btn ${disabled || uploading || uploadingFiles.size > 0 ? 'disabled' : ''}`}
              onClick={() => { cancelRecording(); setRecordMode('video') }}
              disabled={disabled || uploading || uploadingFiles.size > 0}
              title="Переключить на видео кружок"
            >
              📹
            </button>
          </>
        )}
        {recordMode === 'video' && (
          <>
            <button
              type="button"
              className={`record-mode-btn ${isRecording ? 'recording' : ''} ${disabled || uploading || uploadingFiles.size > 0 ? 'disabled' : ''}`}
              onClick={isRecording ? stopRecording : () => startRecording('video')}
              disabled={disabled || uploading || uploadingFiles.size > 0}
              title={isRecording ? "Остановить запись" : "Начать запись видео кружка"}
            >
              {isRecording ? '■' : '●'}
            </button>
            {isRecording && (
              <span className="recording-duration">
                {formatTime(recordingDuration)}
              </span>
            )}
            {recordedVideoBlob && !isRecording && (
              <button
                type="button"
                className="record-mode-btn cancel-record-btn"
                onClick={cancelRecording}
                title="Отменить запись"
                disabled={disabled || uploading || uploadingFiles.size > 0}
              >
                ✖
              </button>
            )}
            {recordedVideoBlob && !isRecording && (
              <video src={URL.createObjectURL(recordedVideoBlob)} controls style={{ marginLeft: '8px', maxWidth: '150px', height: 'auto' }} />
            )}
            <button
              type="button"
              className={`record-mode-btn ${disabled || uploading || uploadingFiles.size > 0 ? 'disabled' : ''}`}
              onClick={() => { cancelRecording(); setRecordMode('text') }}
              disabled={disabled || uploading || uploadingFiles.size > 0}
              title="Переключить на текстовый ввод"
            >
              📝
            </button>
          </>
        )}
        <input
          type="text"
          className={`message-input ${disabled || uploading || uploadingFiles.size > 0 || recordMode !== 'text' ? 'disabled' : ''}`}
          placeholder={
            recordMode === 'voice' && isRecording ? "Идет запись голосового сообщения..." :
            recordMode === 'voice' && recordedAudioBlob ? "Голосовое сообщение готово к отправке" :
            recordMode === 'voice' ? "Нажмите, чтобы начать запись" :
            recordMode === 'video' && isRecording ? "Идет запись кружка..." :
            recordMode === 'video' && recordedVideoBlob ? "Видео кружок готово к отправке" :
            recordMode === 'video' ? "Нажмите, чтобы начать запись видео" :
            uploadingFiles.size > 0 ? "Загрузка файлов..." :
            uploading ? "Отправка сообщения..." : 
            disabled ? "Подключение к чату..." : 
            "Введите сообщение..."
          }
          value={input}
          onChange={e => setInput(e.target.value)}
          disabled={disabled || uploading || uploadingFiles.size > 0 || recordMode !== 'text' || isRecording || recordedAudioBlob || recordedVideoBlob}
        />
        <button 
          type="submit" 
          className={`send-btn ${disabled || uploading || uploadingFiles.size > 0 || (recordMode === 'voice' && !recordedAudioBlob) || (recordMode === 'video' && !recordedVideoBlob) ? 'disabled' : ''}`} 
          disabled={disabled || uploading || uploadingFiles.size > 0 || (recordMode === 'voice' && !recordedAudioBlob) || (recordMode === 'video' && !recordedVideoBlob)}
          title={
            recordMode === 'voice' && recordedAudioBlob ? "Отправить голосовое сообщение" :
            recordMode === 'video' && recordedVideoBlob ? "Отправить видео кружок" :
            uploadingFiles.size > 0 ? "Загрузка файлов..." :
            uploading ? "Отправка сообщения..." : 
            "Отправить сообщение"
          }
        >
          {uploadingFiles.size > 0 ? '⏳' : uploading ? '⏳' : (recordMode === 'voice' && recordedAudioBlob) ? '▶️' : (recordMode === 'video' && recordedVideoBlob) ? '▶️' : '➤'}
        </button>
      </div>
    </form>
  )
}

// Функция для форматирования размера файла
const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 Bytes'
  
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

export default MessageInput
