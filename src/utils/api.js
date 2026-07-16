const isH5 = process.env.UNI_PLATFORM === 'h5'
const isMpWeixin = process.env.UNI_PLATFORM === 'mp-weixin'
const isDevtools = typeof wx !== 'undefined' && wx.getSystemInfoSync && wx.getSystemInfoSync().platform === 'devtools'

const config = {
  dev: {
    //baseURL: isDevtools ? 'http://localhost:8000' : 'http://192.168.1.100:8000',
    baseURL: 'http://localhost:8000',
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

  return new Promise((resolve, reject) => {
    const fullUrl = env.baseURL + url
    console.log('[streamRequest] 微信小程序请求:', fullUrl)

    uni.request({
      url: fullUrl,
      method: method,
      data: data,
      header: { 
        'Content-Type': 'application/json', 
        ...headers 
      },
      timeout: timeout,
      success: (res) => {
        console.log('[streamRequest] 请求完成:', res.statusCode)
        console.log('[streamRequest] 响应数据类型:', typeof res.data)
        
        if (res.data) {
          let text = ''
          if (res.data instanceof ArrayBuffer) {
            const decoder = new TextDecoder('utf-8')
            text = decoder.decode(res.data)
          } else if (typeof res.data === 'string') {
            text = res.data
          } else if (typeof res.data === 'object') {
            text = JSON.stringify(res.data)
          } else {
            text = String(res.data)
          }
          
          console.log('[streamRequest] 响应数据长度:', text.length)
          console.log('[streamRequest] 响应数据前200字符:', text.substring(0, 200))
          
          if (text && onChunk) {
            onChunk(text)
          }
        }
        
        resolve(res)
      },
      fail: (err) => {
        console.error('[streamRequest] 请求失败:', err)
        reject(err)
      }
    })
  })
}

export { config, initCloud }