const isH5 = process.env.UNI_PLATFORM === 'h5'
const isMpWeixin = process.env.UNI_PLATFORM === 'mp-weixin'

const getLocalIp = () => {
  if (typeof window !== 'undefined') {
    return 'http://localhost:8000'
  }
  if (typeof wx !== 'undefined') {
    try {
      const info = wx.getSystemInfoSync()
      if (info.platform === 'devtools') {
        return 'http://localhost:8000'
      }
    } catch (e) {}
    return 'http://192.168.1.100:8000'
  }
  return 'http://localhost:8000'
}

const config = {
  dev: {
    baseURL: getLocalIp(),
    timeout: 120000
  },
  prod: {
    serviceName: 'your-service-name',
    envId: 'your-env-id',
    timeout: 60000
  }
}

const currentEnv = process.env.NODE_ENV === 'production' ? 'prod' : 'dev'

const getFullUrl = (url) => {
  return config[currentEnv].baseURL + url
}

let cloudInstance = null

const initCloud = async () => {
  if (cloudInstance) return cloudInstance
  try {
    if (typeof wx !== 'undefined' && wx.cloud && config[currentEnv].envId) {
      if (typeof wx.cloud.init === 'function') {
        try {
          wx.cloud.init({ env: config[currentEnv].envId })
          cloudInstance = wx.cloud
        } catch (e) {
          console.warn('[initCloud] wx.cloud.init failed:', e)
        }
      } else if (typeof wx.cloud.Cloud === 'function') {
        try {
          cloudInstance = new wx.cloud.Cloud({ resourceEnv: config[currentEnv].envId })
          if (cloudInstance && typeof cloudInstance.init === 'function') {
            await cloudInstance.init()
          }
        } catch (e) {
          console.warn('[initCloud] new wx.cloud.Cloud() failed:', e)
          cloudInstance = null
        }
      }
    }
  } catch (e) {
    console.warn('[initCloud] unexpected error:', e)
    cloudInstance = null
  }
  return cloudInstance
}

const parseSSEContent = (content) => {
  const chunks = []
  if (content.includes('data:')) {
    const lines = content.split('\n')
    for (const line of lines) {
      if (line.startsWith('data:')) {
        const dataContent = line.substring(5).trim()
        if (dataContent && dataContent !== '[DONE]' && dataContent !== '[done]') {
          chunks.push(dataContent)
        }
      }
    }
  } else {
    chunks.push(content)
  }
  return chunks
}

export const request = async (options) => {
  const { url, method = 'GET', data = {}, headers = {}, responseType = 'json', timeout = config[currentEnv].timeout } = options

  if (isH5 && typeof fetch === 'function') {
    const fullUrl = config[currentEnv].baseURL + url
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), timeout)
    try {
      const response = await fetch(fullUrl, {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: method !== 'GET' ? JSON.stringify(data) : undefined,
        signal: controller.signal
      })
      clearTimeout(timeoutId)
      if (!response.ok) throw new Error('请求失败: ' + response.status)
      if (responseType === 'json') return { data: await response.json() }
      if (responseType === 'text') return { data: await response.text() }
      return { data: response }
    } catch (error) {
      clearTimeout(timeoutId)
      if (error.name === 'AbortError') throw new Error('请求超时')
      throw error
    }
  }

  if (typeof wx !== 'undefined' && wx.cloud && wx.cloud.callContainer && config[currentEnv].envId) {
    try {
      await initCloud()
      const response = await wx.cloud.callContainer({
        path: url,
        method,
        data,
        header: { 'Content-Type': 'application/json', 'X-WX-SERVICE': config[currentEnv].serviceName, ...headers },
        responseType: responseType === 'json' ? 'json' : 'text',
        timeout
      })
      return response
    } catch (e) {
      console.warn('[request] wx.cloud.callContainer failed:', e)
    }
  }

  const fullUrl = getFullUrl(url)
  
  if (isMpWeixin && (fullUrl.includes('127.0.0.1') || fullUrl.includes('localhost'))) {
    console.warn('[request] 小程序模拟器无法访问本地服务:', fullUrl)
    console.warn('[request] 请在真机上测试，或配置局域网IP地址')
  }

  const requestPromise = new Promise((resolve) => {
    uni.request({
      url: fullUrl,
      method,
      data,
      header: { 'Content-Type': 'application/json', ...headers },
      responseType: responseType === 'json' ? 'json' : 'text',
      timeout,
      success: (res) => {
        console.log('[request] uni.request success:', res.data)
        resolve(res)
      },
      fail: (err) => {
        console.warn('[request] uni.request fail:', err)
        resolve({ data: null, statusCode: 0, errMsg: err.errMsg || 'request failed' })
      }
    })
  })

  const timeoutPromise = new Promise((resolve) => {
    setTimeout(() => {
      console.warn('[request] timeout occurred, but will continue waiting for response')
    }, timeout)
  })

  try {
    const response = await Promise.race([requestPromise, timeoutPromise])
    if (response && response.data !== undefined && response.data !== null) {
      return response
    }
    throw new Error('请求超时')
  } catch (error) {
    const errMsg = error && (error.errMsg || error.message || String(error))
    if (errMsg && errMsg.includes('webapi_getwxaasyncsecinfo')) {
      console.warn('微信安全检测接口调用失败，不影响业务:', errMsg)
      return { data: null, statusCode: 500, errMsg }
    }
    throw error
  }
}

export const streamRequest = async (options, onChunk) => {
  const { url, method = 'POST', data = {}, headers = {}, signal } = options

  if (isH5 && typeof fetch === 'function') {
    const fullUrl = getFullUrl(url)
    const response = await fetch(fullUrl, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(data),
      signal
    })
    if (!response.ok) throw new Error('请求失败: ' + response.status)
    if (!response.body) {
      const text = await response.text()
      parseSSEContent(text).forEach(chunk => onChunk(chunk))
      return
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const line of lines) {
        if (line.startsWith('data:')) {
          const dataContent = line.substring(5).trim()
          if (dataContent === '[DONE]' || dataContent === '[done]') {
            reader.releaseLock()
            return
          }
          onChunk(dataContent)
        }
      }
    }
    return
  }

  const fullUrl = getFullUrl(url)
  
  if (isMpWeixin && (fullUrl.includes('127.0.0.1') || fullUrl.includes('localhost'))) {
    console.warn('[streamRequest] 小程序模拟器无法访问本地服务:', fullUrl)
  }

  const requestPromise = new Promise((resolve) => {
    uni.request({
      url: fullUrl,
      method,
      data,
      header: { 'Content-Type': 'application/json', ...headers },
      responseType: 'text',
      timeout: config[currentEnv].timeout * 2,
      success: (res) => {
        console.log('[streamRequest] uni.request success:', res.data ? res.data.substring(0, 50) + '...' : 'no data')
        resolve(res)
      },
      fail: (err) => {
        console.warn('[streamRequest] uni.request fail:', err)
        resolve({ data: null, statusCode: 0, errMsg: err.errMsg || 'request failed' })
      }
    })
  })

  try {
    const response = await requestPromise
    if (response && response.data !== undefined && response.data !== null) {
      if (response.errMsg && response.errMsg.includes('timeout')) {
        console.warn('[streamRequest] uni.request reported timeout but data was received')
      }
      const chunks = parseSSEContent(response.data)
      for (const chunk of chunks) {
        onChunk(chunk)
      }
      return response
    }
    throw new Error('请求超时')
  } catch (error) {
    const errMsg = error && (error.errMsg || error.message || String(error))
    if (errMsg && errMsg.includes('webapi_getwxaasyncsecinfo')) {
      console.warn('微信安全检测接口调用失败:', errMsg)
    }
    throw error
  }
}

export { config, initCloud }
