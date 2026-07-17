<template>
  <view class="page-view">
    <view class="fixed-top">
      <view class="header">
        <view class="header-left">
          <text class="header-title">知识思维</text>
        </view>
        <view class="header-right">
          <view class="legend">
            <view class="legend-item">
              <view class="dot green"></view>
              <text>已掌握</text>
            </view>
            <view class="legend-item">
              <view class="dot yellow"></view>
              <text>模糊</text>
            </view>
            <view class="legend-item">
              <view class="dot red"></view>
              <text>漏洞</text>
            </view>
          </view>
        </view>
      </view>

      <view class="tree-section">
        <KnowledgeTree
          :treeData="treeData"
          :selectedLeafId="currentNode?.id"
          :selectedMiddleNodeId="selectedMiddleNodeId"
          @node-click="handleNodeClick"
          @dropdown-toggle="handleDropdownToggle"
          @dropdown-close="handleDropdownClose"
        />
      </view>
    </view>

    <view class="scroll-content">
      <view class="content-section" v-if="showContent">
        <view class="chat-container">
          <scroll-view
            class="chat-scroll"
            scroll-y
            :scroll-into-view="scrollToId"
            scroll-with-animation
          >
            <view
              v-for="(msg, index) in messages"
              :key="index"
              :id="'msg-' + index"
              class="message-row"
              :class="msg.role"
            >
              <view class="avatar">{{ msg.role === 'assistant' ? '🤖' : '👧' }}</view>
              <view class="bubble">
                <MathMarkdown :content="msg.text" />
              </view>
            </view>

            <view v-if="isAiTyping" class="message-row assistant">
              <view class="avatar">🤖</view>
              <view class="bubble loading-dots">
                <text>.</text><text>.</text><text>.</text>
              </view>
            </view>
          </scroll-view>

          <view class="input-area">
            <view class="input-wrapper">
              <textarea
                v-model="userInput"
                @confirm="sendMessage"
                :placeholder="isDiagnoseEnded ? '本节思维摸底已完成！' : '发消息'"
                :disabled="isAiTyping || isDiagnoseEnded"
                class="input-textarea"
                auto-height
                maxlength="500"
              ></textarea>
            </view>
            <view class="input-right">
              <view 
                @click="sendMessage"
                :class="['send-btn', { disabled: isAiTyping || !userInput.trim() || isDiagnoseEnded }]"
              >
                <text class="send-icon">➤</text>
              </view>
            </view>
          </view>
        </view>
      </view>

      <view class="empty-section" v-else>
        <view class="empty-content">
          <text class="icon">🌳</text>
          <text class="title">选择一个知识点开始思维</text>
          <text class="desc">点击智慧树上的叶子节点进行思维</text>
        </view>
      </view>
    </view>

    <CustomTabBar />

    <view v-if="showDropdown" class="global-dropdown-overlay" @click="closeGlobalDropdown">
      <view class="global-dropdown-menu" @click.stop>
        <scroll-view scroll-y class="global-dropdown-scroll">
          <view
            v-for="node in middleNodesList"
            :key="node.id"
            class="global-dropdown-item"
            :class="{ active: selectedMiddleNodeId === node.id }"
            @click="selectMiddleNode(node)"
          >
            <view class="item-indicator" :class="getNodeStatus(node)"></view>
            <text class="item-name">{{ node.name }}</text>
          </view>
        </scroll-view>
      </view>
    </view>
  </view>
</template>


<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useKnowledgeTreeStore } from '../../store/knowledgeTree'
import KnowledgeTree from '../../components/KnowledgeTree.vue'
import MathMarkdown from '../../components/MathMarkdown.vue'
import CustomTabBar from '../../components/CustomTabBar.vue'
import { streamRequest, request } from '../../utils/api'

const store = useKnowledgeTreeStore()

const treeData = ref(null)
const currentNode = ref(null)
const currentParentNode = ref(null)
const showContent = ref(false)
const userInput = ref('')
const messages = ref([])
const isAiTyping = ref(false)
const isDiagnoseEnded = ref(false)

const scrollToId = ref('')
const showDropdown = ref(false)
const selectedMiddleNodeId = ref(null)

// 流式数据缓冲区
const streamBuffer = ref('')

const middleNodesList = computed(() => {
  const t = treeData.value
  if (Array.isArray(t)) return t
  if (t && Array.isArray(t.children)) return t.children
  if (t && Array.isArray(t.data)) return t.data
  if (t && Array.isArray(t.nodes)) return t.nodes
  return []
})

const getNodeStatus = (node) => {
  if (node.status) return node.status
  if (node.diagnosis_status) return node.diagnosis_status

  if (node.children && node.children.length > 0) {
    let hasRed = false
    let hasYellow = false
    let hasGreen = false

    for (const child of node.children) {
      const childStatus = getNodeStatus(child)
      if (childStatus === 'red') hasRed = true
      else if (childStatus === 'yellow') hasYellow = true
      else if (childStatus === 'green') hasGreen = true
    }

    if (hasRed) return 'red'
    if (hasYellow) return 'yellow'
    if (hasGreen) return 'green'
    return 'gray'
  }

  return 'gray'
}

const handleDropdownToggle = (isOpen) => {
  showDropdown.value = isOpen
}

const handleDropdownClose = () => {
  showDropdown.value = false
}

const closeGlobalDropdown = () => {
  showDropdown.value = false
}

const selectMiddleNode = (node) => {
  selectedMiddleNodeId.value = node.id
  showDropdown.value = false
}

/**
 * 处理完整数据 - 在请求完成后调用
 */
const processFinalContent = () => {
  const rawContent = streamBuffer.value
  let statusChange = null
  
  console.log('📦 processFinalContent 开始处理，原始内容长度:', rawContent.length)
  console.log('📦 原始内容前300字符:', rawContent.substring(0, 300))
  
  if (!rawContent || !rawContent.trim()) {
    console.log('⚠️ 内容为空')
    streamBuffer.value = ''
    return { content: '', statusChange: null, hasContent: false }
  }
  
  // 1. 先移除所有 data: 前缀（不管大小写）
  let cleanContent = rawContent.replace(/data:/gi, '')
  // 移除换行符
  cleanContent = cleanContent.replace(/\n/g, '')
  // 移除 [DONE] 标记
  cleanContent = cleanContent.replace(/\[DONE\]/gi, '')
  // 移除多余空格
  cleanContent = cleanContent.trim()
  
  console.log('📦 清理后的内容:', cleanContent.substring(0, 300))
  
  if (!cleanContent) {
    console.log('⚠️ 清理后内容为空')
    streamBuffer.value = ''
    return { content: '', statusChange: null, hasContent: false }
  }
  
  let extractedContent = ''
  
  // 2. 尝试解析 JSON
  try {
    const parsed = JSON.parse(cleanContent)
    console.log('✅ JSON 解析成功:', parsed)
    
    extractedContent = parsed.content || parsed.text || parsed.message || parsed.data || ''
    if (typeof extractedContent === 'object') {
      extractedContent = JSON.stringify(extractedContent)
    }
    
    if (parsed.status) {
      const status = parsed.status.toLowerCase()
      if (status === 'green' || status === 'yellow' || status === 'red') {
        statusChange = status
        console.log('🎯 从 JSON 提取状态:', statusChange)
      }
    }
  } catch (e) {
    console.log('⚠️ JSON 解析失败，尝试修复:', e.message)
    
    // 3. 尝试提取 JSON 对象
    const firstBrace = cleanContent.indexOf('{')
    const lastBrace = cleanContent.lastIndexOf('}')
    
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      const jsonStr = cleanContent.substring(firstBrace, lastBrace + 1)
      try {
        const parsed = JSON.parse(jsonStr)
        console.log('✅ 提取 JSON 对象成功:', parsed)
        
        extractedContent = parsed.content || parsed.text || parsed.message || parsed.data || ''
        if (typeof extractedContent === 'object') {
          extractedContent = JSON.stringify(extractedContent)
        }
        
        if (parsed.status) {
          const status = parsed.status.toLowerCase()
          if (status === 'green' || status === 'yellow' || status === 'red') {
            statusChange = status
            console.log('🎯 从提取的 JSON 提取状态:', statusChange)
          }
        }
      } catch (e2) {
        console.log('⚠️ 提取 JSON 对象失败:', e2.message)
      }
    }
    
    // 4. 如果 JSON 解析都失败，尝试用正则提取内容
    if (!extractedContent) {
      console.log('📝 尝试正则提取内容')
      
      // 尝试提取 content 字段
      let match = cleanContent.match(/"content"\s*:\s*"([^"]*?)"/)
      if (match) {
        extractedContent = match[1]
        console.log('✅ 正则提取 content 成功')
      } else {
        // 尝试提取 text 字段
        match = cleanContent.match(/"text"\s*:\s*"([^"]*?)"/)
        if (match) {
          extractedContent = match[1]
          console.log('✅ 正则提取 text 成功')
        } else {
          // 尝试提取 message 字段
          match = cleanContent.match(/"message"\s*:\s*"([^"]*?)"/)
          if (match) {
            extractedContent = match[1]
            console.log('✅ 正则提取 message 成功')
          } else {
            // 如果都提取不到，使用清理后的内容作为纯文本
            extractedContent = cleanContent
            console.log('📝 使用清理后的内容作为纯文本')
          }
        }
      }
    }
  }
  
  // 5. 如果还是没有内容，返回空
  if (!extractedContent) {
    console.log('⚠️ 没有提取到任何内容')
    streamBuffer.value = ''
    return { content: '', statusChange: null, hasContent: false }
  }
  
  // 6. 清理和修复内容
  // 先移除所有空格（包括字符之间的）
  cleanContent = extractedContent.replace(/\s/g, '')
  
  // 匹配 STATUS_CHANGE（可能中间有空格）
  const statusPattern = /\[STATUS[_ ]*CHANGE\]:(GREEN|YELLOW|RED)/gi
  let match
  while ((match = statusPattern.exec(cleanContent)) !== null) {
    const color = match[1].toLowerCase()
    if (color === 'green' || color === 'yellow' || color === 'red') {
      statusChange = color
      console.log('🎯 提取状态:', statusChange)
    }
  }
  
  // 移除状态标记
  cleanContent = cleanContent.replace(/\[STATUS[_ ]*CHANGE\]:(GREEN|YELLOW|RED)/gi, '')
  
  // 移除所有 HTML 标签
  cleanContent = cleanContent.replace(/<[^>]+>/g, '')
  
  // 恢复中文标点后的空格（让句子更易读）
  cleanContent = cleanContent.replace(/([。！？，、；：])/g, '$1 ')
  
  // 清理首尾空格
  cleanContent = cleanContent.trim()
  
  console.log('📝 最终内容长度:', cleanContent.length)
  console.log('📝 最终内容:', cleanContent.substring(0, 300))
  
  streamBuffer.value = ''
  
  return {
    content: cleanContent,
    statusChange: statusChange,
    hasContent: cleanContent.length > 0 || statusChange !== null
  }
}

const scrollToBottom = () => {
  nextTick(() => {
    scrollToId.value = 'msg-' + (messages.value.length - 1)
  })
}

const findParentNode = (node) => {
  const walk = (parent, current) => {
    if (!current || !current.children) return null
    for (const child of current.children) {
      if (child.id === node.id) {
        return current
      }
      const found = walk(current, child)
      if (found) return found
    }
    return null
  }

  if (!treeData.value) return null
  if (Array.isArray(treeData.value)) {
    for (const top of treeData.value) {
      if (top.id === node.id) return null
      const found = walk(top, top)
      if (found) return found
    }
    return null
  }
  if (treeData.value.id === node.id) return null
  return walk(treeData.value, treeData.value)
}

const abortController = ref(null)

const stopStream = () => {
  if (abortController.value) {
    abortController.value.abort()
    abortController.value = null
  }
  isAiTyping.value = false
  streamBuffer.value = ''
}

const handleNodeClick = async (node) => {
  stopStream()
  currentNode.value = node
  currentParentNode.value = findParentNode(node)
  showContent.value = true
  isDiagnoseEnded.value = false
  messages.value = []
  streamBuffer.value = ''

  try {
    const response = await request({
      url: '/api/diagnose/start',
      method: 'POST',
      data: { node_id: node.id }
    })

    console.log('📨 启动诊断响应:', response)

    let payload = response.data || response
    const firstMsg = payload.first_message || payload.message || payload.text || payload.content || ''
    const resourceId = payload.resource_id || payload.resourceId

    console.log('📝 首条消息:', firstMsg)
    console.log('🔑 resourceId:', resourceId)

    if (!firstMsg) {
      messages.value = [{ role: 'assistant', text: '宝贝，我们来消灭这片叶子吧！准备好开始挑战【' + node.name + '】了吗？' }]
    } else {
      messages.value = [{ role: 'assistant', text: firstMsg }]
    }
    scrollToBottom()

    if (resourceId) {
      isAiTyping.value = true
      abortController.value = typeof AbortController !== 'undefined' ? new AbortController() : null

      let hasReceivedData = false

      await streamRequest({
        url: '/api/diagnose/stream',
        method: 'POST',
        data: { resource_id: resourceId, node_id: node.id },
        signal: abortController.value?.signal
      }, (chunkData) => {
        hasReceivedData = true
        console.log('📨 收到流式数据块，长度:', chunkData ? chunkData.length : 0)
        
        if (chunkData) {
          streamBuffer.value += String(chunkData)
          console.log('📦 累积数据，当前总长度:', streamBuffer.value.length)
        }
      })

      isAiTyping.value = false

      // 请求完成后，处理所有累积的数据
      if (streamBuffer.value.trim()) {
        console.log('📦 开始处理所有累积数据，总长度:', streamBuffer.value.length)
        const result = processFinalContent()
        console.log('📊 处理结果:', result)
        
        if (result.statusChange) {
          console.log('🎯 设置节点状态:', currentNode.value?.id, result.statusChange)
          store.setNodeStatus(currentNode.value?.id, result.statusChange)
          isDiagnoseEnded.value = true
        }
        
        if (result.hasContent && result.content) {
          const lastMsgIndex = messages.value.length - 1
          const lastMsg = messages.value[lastMsgIndex]
          if (lastMsg && lastMsg.role === 'assistant') {
            messages.value[lastMsgIndex] = { ...lastMsg, text: lastMsg.text + result.content }
          } else {
            messages.value.push({ role: 'assistant', text: result.content })
          }
          scrollToBottom()
        }
      }

      // 如果没有收到任何数据，添加一条提示消息
      if (!hasReceivedData) {
        console.warn('⚠️ 没有收到任何流式数据')
        const lastMsg = messages.value[messages.value.length - 1]
        if (lastMsg && lastMsg.role === 'assistant') {
          lastMsg.text += '\n\n（暂时没有更多内容，请继续提问）'
        } else {
          messages.value.push({ 
            role: 'assistant', 
            text: '让我们开始思维探索吧！请提出你的问题。' 
          })
        }
        scrollToBottom()
      }

    } else {
      console.warn('⚠️ 没有 resourceId')
      const lastMsg = messages.value[messages.value.length - 1]
      if (lastMsg && lastMsg.role === 'assistant') {
        lastMsg.text += '\n\n（请开始提问吧）'
      }
    }
  } catch (error) {
    console.error('❌ 思维加载失败:', error)
    const errMsg = error && (error.errMsg || error.message || String(error))
    if (errMsg && errMsg.includes('webapi_getwxaasyncsecinfo')) {
      messages.value = [{ role: 'assistant', text: '安全检测接口异常，不影响使用。宝贝，我们来消灭这片叶子吧！准备好开始挑战【' + node.name + '】了吗？' }]
    } else if (errMsg && errMsg.includes('timeout')) {
      messages.value = [{ role: 'assistant', text: '网络连接超时，正在使用离线模式。宝贝，我们来消灭这片叶子吧！准备好开始挑战【' + node.name + '】了吗？' }]
    } else {
      messages.value = [{ role: 'assistant', text: '加载思维内容时出错了，请检查网络或稍后再试。错误信息：' + errMsg }]
    }
  } finally {
    abortController.value = null
    isAiTyping.value = false
  }

  scrollToBottom()
}

const sendMessage = async () => {
  if (!userInput.value.trim() || isAiTyping.value || isDiagnoseEnded.value) return

  const userText = userInput.value
  messages.value.push({ role: 'user', text: userText })
  userInput.value = ''
  scrollToBottom()

  try {
    const path = '/api/diagnose/stream'

    const body = {
      node_id: currentNode.value?.id,
      user_input: userText,
      history: messages.value.slice(0, -1)
    }

    console.log('📨 发送消息:', body)

    abortController.value = typeof AbortController !== 'undefined' ? new AbortController() : null
    isAiTyping.value = true
    streamBuffer.value = ''

    let hasReceivedData = false

    await streamRequest({
      url: path,
      method: 'POST',
      data: body,
      signal: abortController.value?.signal
    }, (chunkData) => {
      hasReceivedData = true
      console.log('📨 收到回复数据块，长度:', chunkData ? chunkData.length : 0)
      
      if (chunkData) {
        streamBuffer.value += String(chunkData)
        console.log('📦 累积回复数据，当前总长度:', streamBuffer.value.length)
      }
    })

    isAiTyping.value = false

    // 请求完成后，处理所有累积的数据
    if (streamBuffer.value.trim()) {
      console.log('📦 处理回复缓冲区所有数据，总长度:', streamBuffer.value.length)
      const result = processFinalContent()
      console.log('📊 回复处理结果:', result)
      
      if (result.statusChange) {
        console.log('🎯 设置节点状态:', currentNode.value?.id, result.statusChange)
        store.setNodeStatus(currentNode.value?.id, result.statusChange)
        isDiagnoseEnded.value = true
      }
      
      if (result.hasContent && result.content) {
        const lastMsgIndex = messages.value.length - 1
        const lastMsg = messages.value[lastMsgIndex]
        if (lastMsg && lastMsg.role === 'assistant') {
          messages.value[lastMsgIndex] = { ...lastMsg, text: lastMsg.text + result.content }
        } else {
          messages.value.push({ role: 'assistant', text: result.content })
        }
        scrollToBottom()
      }
    }

    // 如果没有收到任何数据，检查是否已经有消息了
    if (!hasReceivedData) {
      console.warn('⚠️ 没有收到任何回复数据')
      const hasAssistantMsg = messages.value.some(msg => msg.role === 'assistant')
      if (!hasAssistantMsg) {
        messages.value.push({
          role: 'assistant',
          text: '收到你的消息了！请稍等，正在处理中...'
        })
        scrollToBottom()
      }
    }

  } catch (error) {
    if (error.name !== 'AbortError') {
      console.error('❌ 请求失败:', error)
      isAiTyping.value = false
      messages.value.push({
        role: 'assistant',
        text: '收到你的回答啦！后台现在出了些问题，稍后再试下吧！错误：' + (error.message || '未知错误')
      })
      scrollToBottom()
    }
  }

  abortController.value = null
  
  if (!isDiagnoseEnded.value) {
    store.saveDiagnosisHistory(currentNode.value?.id, messages.value)
  }
}

watch(() => store.state.diagnosisTree, (newData) => {
  treeData.value = newData
}, { deep: true })

onMounted(() => {
  store.fetchTree()
})

onShow(() => {
  if (store.state.diagnosisTree) {
    treeData.value = store.state.diagnosisTree
  } else {
    store.fetchTree()
  }
})

onUnmounted(() => {
  streamBuffer.value = ''
  stopStream()
})
</script>


<style scoped>
.page-view {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background-color: #f5f7fa;
}

.fixed-top {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 9000;
  background: #f5f7fa;
}

.scroll-content {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  padding-top: 120px;
  padding-bottom: 56px;
}

.header {
  background: #fff;
  padding: 15px 20px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
  flex-shrink: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.header-left {
  display: flex;
  align-items: center;
  flex: 1 1 auto;
}

.header-title {
  font-size: 18px;
  font-weight: bold;
  color: #1e293b;
}

.header-right {
  flex-shrink: 0;
}

.legend {
  display: flex;
  gap: 15px;
}

.legend-item {
  display: flex;
  align-items: center;
  font-size: 12px;
  color: #64748b;
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-right: 6px;
}

.dot.green { background: #2ecc71; }
.dot.yellow { background: #f1c40f; }
.dot.red { background: #e74c3c; }

.tree-section {
  height: 56px;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
}

.content-section {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.chat-container {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 400px;
}

.chat-scroll {
  flex: 1;
  padding: 15px 15px 170px 15px;
}

.message-row {
  display: flex;
  align-items: flex-start;
  margin-bottom: 12px;
}

.message-row.user {
  flex-direction: row-reverse;
  padding-right: 10px;
}

.avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  flex-shrink: 0;
}

.bubble {
  max-width: 70%;
  padding: 12px 16px;
  border-radius: 18px;
  margin: 0 10px;
  line-height: 1.6;
  word-break: break-word;
}

.message-row.assistant .bubble {
  background: #fff;
  color: #334155;
  border: 1px solid #e2e8f0;
}

.message-row.user .bubble {
  background: linear-gradient(135deg, #3b82f6, #2563eb);
  color: #ffffff;
}

.loading-dots {
  display: flex;
  gap: 4px;
  font-size: 16px;
}

.loading-spinner {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.input-area {
  background: rgba(255, 255, 255, 0.95);
  padding: 10px 15px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  position: fixed;
  bottom: 56px;
  left: 0;
  right: 0;
  z-index: 9998;
  box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.08);
  backdrop-filter: blur(10px);
}

.input-wrapper {
  flex: 1;
  background: #f8fafc;
  border-radius: 24px;
  padding: 6px 10px;
  border: 1px solid #e2e8f0;
  transition: all 0.2s ease;
}

.input-wrapper:focus-within {
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
}

.input-textarea {
  width: 100%;
  min-height: 32px;
  max-height: 120px;
  padding: 8px 12px;
  background: transparent;
  border: none;
  border-radius: 20px;
  font-size: 15px;
  color: #1e293b;
  box-sizing: border-box;
}

.input-textarea::placeholder {
  color: #94a3b8;
}

.input-right {
  display: flex;
  align-items: center;
}

.send-btn {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: linear-gradient(135deg, #3b82f6, #2563eb);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s ease;
  flex-shrink: 0;
  box-shadow: 0 2px 8px rgba(59, 130, 246, 0.4);
}

.send-btn:active {
  transform: scale(0.95);
  box-shadow: 0 1px 4px rgba(59, 130, 246, 0.3);
}

.send-btn.disabled {
  background: #cbd5e1;
  box-shadow: none;
  cursor: not-allowed;
}

.send-icon {
  font-size: 20px;
  color: #fff;
  font-weight: bold;
}

.empty-section {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
}

.empty-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.empty-section .icon {
  font-size: 48px;
  margin-bottom: 16px;
}

.empty-section .title {
  font-size: 16px;
  color: #334155;
  font-weight: bold;
  margin-bottom: 8px;
}

.empty-section .desc {
  font-size: 14px;
  color: #64748b;
}

.global-dropdown-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.3);
  z-index: 9999;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 100px;
}

.global-dropdown-menu {
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
  max-height: 300px;
  width: 80%;
  max-width: 400px;
}

.global-dropdown-scroll {
  max-height: 280px;
}

.global-dropdown-item {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid #f1f5f9;
}

.global-dropdown-item:last-child {
  border-bottom: none;
}

.global-dropdown-item.active {
  background: #eff6ff;
}

.item-indicator {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-right: 12px;
}

.item-indicator.green { background: #2ecc71; }
.item-indicator.yellow { background: #f1c40f; }
.item-indicator.red { background: #e74c3c; }
.item-indicator.gray { background: #94a3b8; }

.item-name {
  font-size: 14px;
  color: #334155;
}
</style>