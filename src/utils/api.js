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
  
  const chunks = []
  const contentStr = String(content)
  
  if (contentStr.includes('data:')) {
    const lines = contentStr.split('\n')
    let currentChunk = ''
    
    for (const line of lines) {
      if (line.startsWith('data:')) {
        if (currentChunk) {
          chunks.push(currentChunk.trim())
          currentChunk = ''
        }
        const dataContent = line.substring(5).trim()
        if (dataContent && dataContent !== '[DONE]' && dataContent !== '[done]') {
          currentChunk = dataContent
        }
      } else if (line.trim() && !line.startsWith(':') && !line.startsWith('event:') && !line.startsWith('id:') && !line.startsWith('retry:')) {
        if (currentChunk) {
          currentChunk += '\n' + line.trim()
        } else {
          currentChunk = line.trim()
        }
      }
    }
    
    if (currentChunk && currentChunk !== '[DONE]' && currentChunk !== '[done]') {
      chunks.push(currentChunk)
    }
  } else if (contentStr.trim() && contentStr.trim() !== '[DONE]' && contentStr.trim() !== '[done]') {
    chunks.push(contentStr.trim())
  }
  
  return chunks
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

  if (isMpWeixin && currentEnv === 'prod' && env.useCloud && env.envId) {
    try {
      await initCloud()
      const response = await wx.cloud.callContainer({
        path: normalizePath(url),
        method,
        data,
        header: { 'Content-Type': 'application/json', 'X-WX-SERVICE': env.serviceName, ...headers },
        responseType: 'text',
        timeout
      })
      if (response.data) parseSSEContent(response.data).forEach(onChunk)
      return response
    } catch (e) {
      console.error('[streamRequest] 云托管调用失败:', JSON.stringify(e))
      
      if (!env.baseURL) {
        console.error('[streamRequest] 云托管失败且未配置 baseURL，无法回退')
        throw e
      }
    }
  }

  return new Promise((resolve) => {
    const fullUrl = env.baseURL + url
    console.log('[streamRequest] 请求:', fullUrl)
    
    uni.request({
      url: fullUrl,
      method,
      data,
      header: { 'Content-Type': 'application/json', ...headers },
      enableChunked: true,
      timeout,
      success: (res) => {
        try {
          console.log('[streamRequest] 成功:', res.statusCode)
          const content = res.data || res.result || ''
          const chunks = parseSSEContent(content)
          chunks.forEach(onChunk)
          resolve(res)
        } catch (e) {
          console.error('[streamRequest] parse error:', e)
          resolve(res)
        }
      },
      fail: (err) => {
        console.error('[streamRequest] fail:', err)
        if (err.data) {
          try {
            parseSSEContent(err.data).forEach(onChunk)
          } catch (e) {
            console.error('[streamRequest] fail parse:', e)
          }
        }
        resolve({ data: null, statusCode: 500, errMsg: err.errMsg })
      }
    })
  })
}

export { config, initCloud }