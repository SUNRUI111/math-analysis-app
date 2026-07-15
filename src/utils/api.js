const isH5 = process.env.UNI_PLATFORM === 'h5'

const config = {
  dev: {
    baseURL: 'http://localhost:8000',
    timeout: 30000
  },
  prod: {
    serviceName: 'your-service-name',
    envId: 'your-env-id',
    timeout: 60000
  }
}

const currentEnv = process.env.NODE_ENV === 'production' ? 'prod' : 'dev'

let cloudInstance = null

const initCloud = async () => {
  if (cloudInstance) return cloudInstance
  
  if (typeof wx !== 'undefined' && wx.cloud && config[currentEnv].envId) {
    cloudInstance = new wx.cloud.Cloud({
      resourceEnv: config[currentEnv].envId
    })
    await cloudInstance.init()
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

const simulateTypingEffect = async (chunks, onChunk, speed = 30) => {
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]
    
    if (chunk) {
      onChunk(chunk)
      
      if (speed > 0) {
        await new Promise(resolve => setTimeout(resolve, speed))
      }
    }
  }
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
        headers: {
          'Content-Type': 'application/json',
          ...headers
        },
        body: method !== 'GET' ? JSON.stringify(data) : undefined,
        signal: controller.signal
      })
      
      clearTimeout(timeoutId)
      
      if (!response.ok) {
        throw new Error('请求失败: ' + response.status)
      }
      
      if (responseType === 'json') {
        return { data: await response.json() }
      } else if (responseType === 'text') {
        return { data: await response.text() }
      }
      
      return { data: response }
    } catch (error) {
      clearTimeout(timeoutId)
      if (error.name === 'AbortError') {
        throw new Error('请求超时')
      }
      throw error
    }
  }
  
  if (typeof wx !== 'undefined' && wx.cloud && wx.cloud.callContainer && config[currentEnv].envId) {
    await initCloud()
    
    const response = await wx.cloud.callContainer({
      path: url,
      method,
      data,
      header: {
        'Content-Type': 'application/json',
        'X-WX-SERVICE': config[currentEnv].serviceName,
        ...headers
      },
      responseType: responseType === 'json' ? 'json' : 'text',
      timeout
    })
    
    return response
  }
  
  const fullUrl = config[currentEnv].baseURL + url
  const response = await uni.request({
    url: fullUrl,
    method,
    data,
    header: {
      'Content-Type': 'application/json',
      ...headers
    },
    responseType: responseType === 'json' ? 'json' : 'text',
    timeout
  })
  
  if (response.errMsg && response.errMsg.includes('timeout')) {
    throw new Error('请求超时')
  }
  
  return response
}

export const streamRequest = async (options, onChunk) => {
  const { url, method = 'POST', data = {}, headers = {}, signal, timeout = config[currentEnv].timeout * 2 } = options
  
  if (isH5 && typeof fetch === 'function') {
    const fullUrl = config[currentEnv].baseURL + url
    
    console.debug('[streamRequest] H5 mode, fullUrl:', fullUrl)
    
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), timeout)
    
    const abortSignal = signal || controller.signal
    
    try {
      const response = await fetch(fullUrl, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...headers
        },
        body: JSON.stringify(data),
        signal: abortSignal
      })
      
      clearTimeout(timeoutId)
      
      if (!response.ok) {
        throw new Error('请求失败: ' + response.status)
      }
      
      console.debug('[streamRequest] H5 mode, response status:', response.status)
      console.debug('[streamRequest] H5 mode, response body type:', response.body ? 'ReadableStream' : 'none')
      
      if (!response.body) {
        console.warn('[streamRequest] H5 mode, no response body, reading as text')
        const text = await response.text()
        console.debug('[streamRequest] H5 mode, text response:', text)
        const chunks = parseSSEContent(text)
        chunks.forEach(chunk => onChunk(chunk))
        return
      }
      
      const reader = response.body.getReader()
      const decoder = new TextDecoder('utf-8')
      let buffer = ''
      
      while (true) {
        const { done, value } = await reader.read()
        
        if (done) {
          console.debug('[streamRequest] H5 mode, stream done')
          break
        }
        
        const chunkStr = decoder.decode(value, { stream: true })
        console.debug('[streamRequest] H5 mode, raw chunk:', chunkStr)
        
        buffer += chunkStr
        
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''
        
        for (const line of lines) {
          if (line.startsWith('data:')) {
            const dataContent = line.substring(5).trim()
            
            console.debug('[streamRequest] H5 mode, SSE data:', dataContent)
            
            if (dataContent === '[DONE]' || dataContent === '[done]') {
              reader.releaseLock()
              return
            }
            
            onChunk(dataContent)
          }
        }
      }
      
      return
    } catch (error) {
      clearTimeout(timeoutId)
      if (error.name === 'AbortError') {
        throw new Error('请求超时')
      }
      throw error
    }
  }
  
  if (typeof wx !== 'undefined' && wx.cloud && wx.cloud.callContainer && config[currentEnv].envId) {
    await initCloud()
    
    const response = await wx.cloud.callContainer({
      path: url,
      method,
      data,
      header: {
        'Content-Type': 'application/json',
        'X-WX-SERVICE': config[currentEnv].serviceName,
        ...headers
      },
      responseType: 'text',
      timeout
    })
    
    if (response.data) {
      const content = response.data
      const chunks = parseSSEContent(content)
      
      if (chunks.length > 0) {
        await simulateTypingEffect(chunks, onChunk, 30)
      }
    }
    
    return response
  }
  
  const fullUrl = config[currentEnv].baseURL + url
  const response = await uni.request({
    url: fullUrl,
    method,
    data,
    header: {
      'Content-Type': 'application/json',
      ...headers
    },
    responseType: 'text',
    timeout
  })
  
  if (response.errMsg && response.errMsg.includes('timeout')) {
    throw new Error('请求超时')
  }
  
  if (response.data) {
    const content = response.data
    const chunks = parseSSEContent(content)
    
    if (chunks.length > 0) {
      await simulateTypingEffect(chunks, onChunk, 30)
    }
  }
  
  return response
}

export { config, initCloud }