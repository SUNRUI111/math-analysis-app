const isH5 = process.env.UNI_PLATFORM === 'h5'
const isMpWeixin = process.env.UNI_PLATFORM === 'mp-weixin'
const isDevtools = typeof wx !== 'undefined' && wx.getSystemInfoSync && wx.getSystemInfoSync().platform === 'devtools'

const config = {
  dev: {
    baseURL: isDevtools ? 'http://localhost:8000' : 'http://192.168.1.100:8000',
    timeout: 120000
  },
  prod: {
    baseURL: '',
    useCloud: true,
    serviceName: 'django-x4nw',
    envId: 'prod-d4g5dgxime6e394c8',
    timeout: 60000
  }
}

const isProduction = process.env.NODE_ENV === 'production' || 
                     (isMpWeixin && !isDevtools)
const currentEnv = isProduction ? 'prod' : 'dev'

// 辅助函数：标准化 API 路径，确保以 / 开头且无域名
const normalizePath = (url) => {
  let path = url.replace(/^https?:\/\/[^/]+/, '')
  return path.startsWith('/') ? path : `/${path}`
}

const initCloud = async () => {
  if (typeof wx !== 'undefined' && wx.cloud) {
    try {
      wx.cloud.init({ env: config.prod.envId, traceUser: true })
      return true
    } catch (e) {
      console.error('[initCloud] 初始化失败:', e)
      return false
    }
  }
  return false
}

const parseSSEContent = (content) => {
  if (!content) return []
  
  const contentStr = String(content)
  
  if (contentStr.includes('data:')) {
    const lines = contentStr.split('\n')
    const chunks = []
    let currentChunk = ''
    
    for (const line of lines) {
      const trimmedLine = line.trim()
      
      if (trimmedLine.startsWith('data:')) {
        if (currentChunk) {
          const extracted = extractText(currentChunk)
          if (extracted) chunks.push(extracted)
          currentChunk = ''
        }
        const dataContent = trimmedLine.substring(5).trim()
        if (dataContent && dataContent !== '[DONE]' && dataContent !== '[done]') {
          currentChunk = dataContent
        }
      } else if (trimmedLine && !trimmedLine.startsWith(':') && !trimmedLine.startsWith('event:') && !trimmedLine.startsWith('id:') && !trimmedLine.startsWith('retry:')) {
        if (currentChunk) {
          currentChunk += '\n' + trimmedLine
        } else {
          currentChunk = trimmedLine
        }
      } else if (trimmedLine === '' && currentChunk) {
        const extracted = extractText(currentChunk)
        if (extracted) chunks.push(extracted)
        currentChunk = ''
      }
    }
    
    if (currentChunk && currentChunk !== '[DONE]' && currentChunk !== '[done]') {
      const extracted = extractText(currentChunk)
      if (extracted) chunks.push(extracted)
    }
    
    return chunks
  }
  
  const extracted = extractText(contentStr)
  return extracted ? [extracted] : []
}

const extractText = (chunk) => {
  if (!chunk || chunk === '[DONE]' || chunk === '[done]') return null
  
  if (typeof chunk === 'object') {
    if (chunk.content) return String(chunk.content)
    if (chunk.text) return String(chunk.text)
    if (chunk.message) return String(chunk.message)
    if (chunk.data && typeof chunk.data === 'string') return chunk.data
    if (chunk.response && typeof chunk.response === 'string') return chunk.response
    return JSON.stringify(chunk)
  }
  
  try {
    const parsed = JSON.parse(chunk)
    if (typeof parsed === 'string') {
      return parsed
    }
    if (parsed.content) return String(parsed.content)
    if (parsed.text) return String(parsed.text)
    if (parsed.message) return String(parsed.message)
    if (parsed.data && typeof parsed.data === 'string') return parsed.data
    if (parsed.response && typeof parsed.response === 'string') return parsed.response
    if (parsed.result && typeof parsed.result === 'string') return parsed.result
    return JSON.stringify(parsed)
  } catch (e) {
    return chunk
  }
}

export const request = async (options) => {
  const { url, method = 'GET', data = {}, headers = {}, timeout = config[currentEnv].timeout } = options
  const env = config[currentEnv]

  if (!env.baseURL && !env.useCloud) {
    console.error('[request] 错误：当前环境未配置 baseURL，且未启用云托管')
    return { data: null, statusCode: 500, errMsg: 'API配置错误：未配置服务地址' }
  }

  if (isMpWeixin && currentEnv === 'prod' && env.useCloud && env.envId) {
    try {
      await initCloud()
      const response = await wx.cloud.callContainer({
        path: normalizePath(url),
        method: method,
        data: data,
        header: { 
          'Content-Type': 'application/json', 
          'X-WX-SERVICE': env.serviceName, 
          ...headers 
        },
        timeout: timeout
      })
      return response
    } catch (e) {
      console.error('[request] 云托管调用失败:', JSON.stringify(e))
      
      if (env.baseURL) {
        console.warn('[request] 云托管失败，回退到 baseURL:', env.baseURL)
      } else {
        console.error('[request] 云托管失败且未配置 baseURL，无法回退')
        throw e
      }
    }
  }

  return new Promise((resolve) => {
    const fullUrl = env.baseURL + url
    console.log('[request] 请求:', fullUrl)
    
    uni.request({
      url: fullUrl,
      method,
      data,
      header: { 'Content-Type': 'application/json', ...headers },
      timeout,
      success: (res) => {
        console.log('[request] 成功:', res.statusCode)
        resolve(res)
      },
      fail: (err) => {
        console.error('[request] 失败:', err.errMsg)
        resolve({ data: null, statusCode: 500, errMsg: err.errMsg })
      }
    })
  })
}

export const streamRequest = async (options, onChunk) => {
  const { url, method = 'POST', data = {}, headers = {}, timeout = config[currentEnv].timeout * 2 } = options
  const env = config[currentEnv]

  if (!env.baseURL && !env.useCloud) {
    console.error('[streamRequest] 错误：当前环境未配置 baseURL，且未启用云托管')
    return { data: null, statusCode: 500, errMsg: 'API配置错误：未配置服务地址' }
  }

  // ========== 生产环境：使用云托管 ==========
  if (isMpWeixin && currentEnv === 'prod' && env.useCloud && env.envId) {
    try {
      console.log('[streamRequest] 使用云托管调用:', url)
      await initCloud()
      
      const response = await wx.cloud.callContainer({
        path: normalizePath(url),
        method: method,
        data: data,
        header: { 
          'Content-Type': 'application/json', 
          'X-WX-SERVICE': env.serviceName, 
          ...headers 
        },
        responseType: 'text',
        timeout: timeout
      })
      
      console.log('[streamRequest] 云托管响应状态:', response.statusCode)
      console.log('[streamRequest] 响应数据类型:', typeof response.data)
      
      if (response.data && onChunk) {
        const content = response.data
        console.log('[streamRequest] 响应数据长度:', content.length)
        console.log('[streamRequest] 响应数据前200字符:', content.substring(0, 200))
        
        if (typeof content === 'string') {
          // 按行分割处理 SSE 数据
          const lines = content.split('\n')
          for (const line of lines) {
            const trimmed = line.trim()
            if (trimmed) {
              onChunk(trimmed)
            }
          }
        } else if (typeof content === 'object') {
          onChunk(JSON.stringify(content))
        } else {
          onChunk(String(content))
        }
      }
      
      return response
    } catch (e) {
      console.error('[streamRequest] 云托管调用失败:', JSON.stringify(e))
      
      if (env.baseURL) {
        console.warn('[streamRequest] 云托管失败，回退到 baseURL:', env.baseURL)
      } else {
        console.error('[streamRequest] 云托管失败且未配置 baseURL，无法回退')
        throw e
      }
    }
  }

  // ========== 开发环境：使用 uni.request ==========
  return new Promise((resolve, reject) => {
    let base = env.baseURL.replace(/\/$/, '')
    let path = url.startsWith('/') ? url : '/' + url
    const fullUrl = base + path
    
    console.log('[streamRequest] 开发环境请求:', fullUrl)
    console.log('[streamRequest] 请求数据:', data)

    let buffer = ''
    
    const requestTask = uni.request({
      url: fullUrl,
      method: method,
      data: data,
      header: { 
        'Content-Type': 'application/json', 
        ...headers 
      },
      enableChunked: true,
      timeout: timeout,
      success: (res) => {
        console.log('[streamRequest] 请求完成:', res.statusCode)
        
        // 处理缓冲区剩余数据
        if (buffer && buffer.trim() && onChunk) {
          console.log('[streamRequest] 处理剩余缓冲区数据，长度:', buffer.length)
          onChunk(buffer)
          buffer = ''
        }
        
        // 如果没有分块数据，但有响应数据（兼容非流式）
        if (res.data && !buffer && onChunk) {
          let text = ''
          if (typeof res.data === 'string') {
            text = res.data
          } else if (typeof res.data === 'object') {
            text = JSON.stringify(res.data)
          } else {
            text = String(res.data)
          }
          if (text) {
            console.log('[streamRequest] 使用响应数据（非流式），长度:', text.length)
            onChunk(text)
          }
        }
        
        resolve(res)
      },
      fail: (err) => {
        console.error('[streamRequest] 请求失败:', JSON.stringify(err))
        reject(err)
      },
      onChunkReceived: (res) => {
        console.log('[streamRequest] 收到分块数据，长度:', res.data ? res.data.length : 0)
        
        if (!res.data) return
        
        try {
          let text = ''
          if (res.data instanceof ArrayBuffer) {
            const decoder = new TextDecoder('utf-8')
            text = decoder.decode(res.data)
          } else if (typeof res.data === 'string') {
            text = res.data
          } else {
            text = String(res.data)
          }
          
          if (!text) return
          
          buffer += text
          
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''
          
          console.log('[streamRequest] 完整行数:', lines.length, '缓冲区剩余:', buffer.length)
          
          for (const line of lines) {
            if (line.trim() && onChunk) {
              onChunk(line)
            }
          }
        } catch (e) {
          console.error('[streamRequest] 处理分块数据错误:', e)
          if (res.data && onChunk) {
            const rawText = typeof res.data === 'string' ? res.data : String(res.data)
            onChunk(rawText)
          }
        }
      }
    })
    
    if (options.signal) {
      options.signal.addEventListener('abort', () => {
        console.log('[streamRequest] 请求被取消')
        if (requestTask && requestTask.abort) {
          requestTask.abort()
        }
        resolve({ data: null, statusCode: 499, errMsg: '请求被取消' })
      })
    }
  })
}

export { config, initCloud }