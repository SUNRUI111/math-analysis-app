<template>
  <view class="dashboard-view">
    <view class="header">
      <view class="header-left">
        <view class="mode-switch">
          <view 
            class="switch-btn" 
            :class="{ active: currentMode === 'diagnose' }"
            @click="switchMode('diagnose')"
          >
            诊断
          </view>
          <view 
            class="switch-btn" 
            :class="{ active: currentMode === 'training' }"
            @click="switchMode('training')"
          >
            训练
          </view>
        </view>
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

    <view class="main-content">
      <view class="tree-section">
        <KnowledgeTree :treeData="treeData" :selectedLeafId="currentNode?.id" @node-click="handleNodeClick" />
      </view>

      <view class="content-section" v-if="showDiagnose">
        <view class="chat-container" v-if="currentMode === 'diagnose'">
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
                <text v-if="isImprovementPlan" class="loading-spinner">⏳</text>
                <template v-else>
                  <text>.</text><text>.</text><text>.</text>
                </template>
              </view>
            </view>
          </scroll-view>

          <view class="input-area" v-if="!isImprovementPlan">
            <textarea 
              v-model="userInput" 
              @confirm="sendMessage"
              :placeholder="isDiagnoseEnded ? '本节思维摸底已完成！' : '输入你的想法...'"
              :disabled="isAiTyping || isDiagnoseEnded"
              class="input-textarea"
              auto-height
              maxlength="500"
            ></textarea>
            <button 
              @click="sendMessage" 
              :disabled="isAiTyping || !userInput.trim() || isDiagnoseEnded"
              class="send-btn"
            >
              发送
            </button>
          </view>
        </view>

        <view class="training-container" v-else>
  <ThreeScene :currentNode="currentNode" :parentNode="currentParentNode" />
</view>
      </view>

      <view class="empty-section" v-else>
        <view class="empty-content">
          <text class="icon">🌳</text>
          <text class="title">选择一个知识点开始{{ currentMode === 'diagnose' ? '诊断' : '训练' }}</text>
          <text class="desc">点击智慧树上的叶子节点{{ currentMode === 'diagnose' ? '进行诊断' : '进行3D训练' }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted } from 'vue'
import { useKnowledgeTreeStore } from '../../store/knowledgeTree'
import KnowledgeTree from '../../components/KnowledgeTree.vue'
import MathMarkdown from '../../components/MathMarkdown.vue'
import ThreeScene from '../../components/ThreeScene.vue'
import { streamRequest, request } from '../../utils/api'

const store = useKnowledgeTreeStore()

const treeData = ref(null)
const currentNode = ref(null)
const currentParentNode = ref(null)
const showDiagnose = ref(false)
const userInput = ref('')
const messages = ref([])
const isAiTyping = ref(false)
const isDiagnoseEnded = ref(false)
const isImprovementPlan = ref(false)
const scrollToId = ref('')
const currentMode = ref('diagnose')

const statusText = computed(() => {
  const status = currentNode.value?.status || currentNode.value?.diagnosis_status
  if (!status) return '未检测'
  if (status === 'red') return '明确漏洞'
  if (status === 'yellow') return '概念模糊'
  if (status === 'green') return '已掌握'
  return status
})

const parseSSEData = (sseText) => {
  const lines = sseText.split('\n')
  let result = ''
  
  for (const line of lines) {
    if (line.startsWith('data:')) {
      const content = line.substring(5).trim()
      if (content && content !== '[DONE]' && content !== '[done]') {
        try {
          const parsed = JSON.parse(content)
          if (typeof parsed === 'string') {
            result += parsed
          } else if (parsed.content) {
            result += parsed.content
          } else if (parsed.text) {
            result += parsed.text
          } else {
            result += JSON.stringify(parsed)
          }
        } catch (e) {
          result += content
        }
      }
    }
  }
  
  result = result.replace(/\\n/g, '\n')
  result = result.replace(/\\\"/g, '"')
  result = result.replace(/\\'/g, "'")
  
  return result.trim()
}

const scrollToBottom = () => {
  nextTick(() => {
    scrollToId.value = 'msg-' + (messages.value.length - 1)
  })
}

const switchMode = async (mode) => {
  stopStream()
  currentMode.value = mode
  currentNode.value = null
  currentParentNode.value = null
  showDiagnose.value = false
  messages.value = []

  if (mode === 'diagnose') {
    await store.fetchTree()
  } else if (mode === 'training') {
    await store.fetchTrainTree()
  }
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

const handleNodeClick = async (node) => {
  stopStream()
  currentNode.value = node
  currentParentNode.value = findParentNode(node)
  showDiagnose.value = true
  isDiagnoseEnded.value = false
  isImprovementPlan.value = false
  
  if (currentMode.value === 'diagnose') {
    messages.value = []
    isAiTyping.value = true
    
    const nodeStatus = node.status || node.diagnosis_status
    
    if (node.children) {
      isImprovementPlan.value = true
      
      if (nodeStatus === 'gray' || nodeStatus === 'yellow' || nodeStatus === 'red') {
        const testData = {
          "node_id": node.id,
          "node_name": node.name,
          "node_status": nodeStatus,
          "children_histories": []
        }
        
        try {
          const response = await request({
            url: '/api/improvement-plan',
            method: 'POST',
            data: testData
          })
          
          const result = response.data || response
            
          if (result.code === 200 && result.data) {
            const planData = result.data
            let scheduleText = `根据你的诊断情况，我为你制定了一份 ${planData.duration_days} 天的提高计划：\n\n`
            scheduleText += `📋 **诊断总结**\n${planData.diagnostic_summary}\n\n`
            scheduleText += `📅 **学习日程**\n\n${planData.schedule_table}\n\n`
            scheduleText += '按照以上计划进行学习，祝你进步！'
            
            messages.value = [{
              role: 'assistant',
              text: scheduleText
            }]
          } else {
            throw new Error(result.message || '获取提高计划失败')
          }
        } catch (error) {
          console.error('获取提高计划失败:', error)
          messages.value = [{
            role: 'assistant',
            text: `根据【${node.name}】的诊断情况，我来为你制定一份提高计划。建议重点关注以下几个方面：\n\n1. 基础概念回顾\n2. 典型例题练习\n3. 综合应用拓展\n\n你想先从哪个方面开始？`
          }]
        }
      } else {
        messages.value = [{
          role: 'assistant',
          text: `【${node.name}】当前状态良好${nodeStatus === 'green' ? '（已掌握）' : ''}，无需特别制定提高计划。`
        }]
      }
    } else {
      try {
        const response = await request({
          url: '/api/diagnose/start',
          method: 'POST',
          data: { node_id: node.id }
        })

        // 提取数据，兼容 {data: { ... }} 或直接返回 { ... } 的结构
        let payload = response.data || response
        if (payload.data) payload = payload.data
        
        // 提取核心信息
        const firstMsg = payload.first_message || payload.message || payload.text || ""
        const resourceId = payload.resource_id || payload.resourceId

        // 初始化显示
        messages.value = [{ role: 'assistant', text: firstMsg }]
        scrollToBottom()

        if (resourceId) {
          isAiTyping.value = true
          abortController.value = new AbortController()
          
          // 关键点：创建一个空的 Assistant 消息以供后续累加
          messages.value.push({ role: 'assistant', text: '' })
          const assistantMsgIndex = messages.value.length - 1

          await streamRequest({
            url: '/api/diagnose/stream',
            method: 'POST',
            data: { resource_id: resourceId, node_id: node.id },
            signal: abortController.value?.signal
          }, (chunkData) => {
            // 优化流解析
            let textChunk = ""
            try {
              // 处理可能的 sse 格式前缀
              const clean = chunkData.replace(/^data:\s*/, '')
              const parsed = JSON.parse(clean)
              textChunk = parsed.content || parsed.text || clean
            } catch (e) {
              textChunk = chunkData
            }

            // 响应式更新：使用 Vue 3 对象更新方式确保页面触发渲染
            const currentText = messages.value[assistantMsgIndex].text
            messages.value[assistantMsgIndex] = {
              ...messages.value[assistantMsgIndex],
              text: currentText + textChunk
            }
            scrollToBottom()
          })
        }
      } catch (error) {
        console.error('诊断加载失败:', error)
        messages.value = [{ role: 'assistant', text: '加载诊断内容时出错了，请检查网络或稍后再试。' }]
      } finally {
        isAiTyping.value = false
        abortController.value = null
      }
    }
    
    isAiTyping.value = false
    scrollToBottom()
  }
}

const abortController = ref(null)

const stopStream = () => {
  if (abortController.value) {
    abortController.value.abort()
    abortController.value = null
  }
  isAiTyping.value = false
}

const sendMessage = async () => {
  if (!userInput.value.trim() || isAiTyping.value || isDiagnoseEnded.value) return
  
  const userText = userInput.value
  messages.value.push({ role: 'user', text: userText })
  userInput.value = ''
  isAiTyping.value = true
  scrollToBottom()
  
  try {
    const path = isImprovementPlan.value 
      ? '/api/improvement-plan/stream'
      : '/api/diagnose/stream'
    
    const body = {
      node_id: currentNode.value?.id,
      user_input: userText,
      history: messages.value.slice(0, -1)
    }
    
    abortController.value = new AbortController()
    
    let content = ''
    let statusChange = null
    
    messages.value.push({ role: 'assistant', text: '' })
    const assistantMsgIndex = messages.value.length - 1
    
    const processChunk = (chunkData) => {
      console.debug('[stream] received chunk:', chunkData)
      
      let parsedText = ''
      try {
        const parsed = JSON.parse(chunkData)
        console.debug('[stream] parsed chunk:', parsed)
        if (typeof parsed === 'string') {
          parsedText = parsed
        } else if (parsed.content) {
          parsedText = parsed.content
        } else if (parsed.text) {
          parsedText = parsed.text
        } else {
          parsedText = JSON.stringify(parsed)
        }
      } catch (e) {
        console.debug('[stream] parse error, using raw:', e.message)
        parsedText = chunkData
      }
      
      parsedText = parsedText.replace(/\\n/g, '\n')
      parsedText = parsedText.replace(/\\\"/g, '"')
      parsedText = parsedText.replace(/\\'/g, "'")
      
      if (parsedText.toUpperCase().includes('[STATUS_CHANGE]:GREEN')) {
        statusChange = 'green'
        parsedText = parsedText.replace(/\[STATUS_CHANGE\]:green/i, '')
      } else if (parsedText.toUpperCase().includes('[STATUS_CHANGE]:YELLOW')) {
        statusChange = 'yellow'
        parsedText = parsedText.replace(/\[STATUS_CHANGE\]:yellow/i, '')
      } else if (parsedText.toUpperCase().includes('[STATUS_CHANGE]:RED')) {
        statusChange = 'red'
        parsedText = parsedText.replace(/\[STATUS_CHANGE\]:red/i, '')
      }
      
      content += parsedText
      messages.value[assistantMsgIndex].text = content
      scrollToBottom()
    }
    
    await streamRequest({
      url: path,
      method: 'POST',
      data: body,
      signal: abortController.value?.signal
    }, processChunk)
    
    if (statusChange) {
      store.setNodeStatus(currentNode.value?.id, statusChange)
      isDiagnoseEnded.value = true
    }
    
    isAiTyping.value = false
  } catch (error) {
    if (error.name !== 'AbortError') {
      console.error('请求失败:', error)
      isAiTyping.value = false
      messages.value.push({ 
        role: 'assistant', 
        text: '收到你的回答啦！后台现在出了些问题，稍后再试下吧！' 
      })
    }
  }
  
  abortController.value = null
  scrollToBottom()
  
  if (!isImprovementPlan.value && !isDiagnoseEnded.value) {
    store.saveDiagnosisHistory(currentNode.value?.id, messages.value)
  }
}

watch(() => store.state.treeData, (newData) => {
  treeData.value = newData
}, { deep: true })

onMounted(() => {
  store.fetchTree()
})
</script>

<style>
.dashboard-view {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background-color: #f5f7fa;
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
  /* keep space but avoid child stretching */
  flex: 1 1 auto;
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

.mode-switch {
  display: inline-flex;
  align-items: center;
  background: #f1f5f9;
  border-radius: 20px;
  padding: 3px;
  gap: 6px;
}

.switch-btn {
  padding: 6px 12px;
  font-size: 13px;
  font-weight: 500;
  color: #64748b;
  border-radius: 17px;
  transition: all 0.18s ease;
  display: inline-flex;
  align-items: center;
}

.switch-btn.active {
  background: #4a90e2;
  color: #fff;
  box-shadow: 0 2px 8px rgba(74, 144, 226, 0.3);
}

.main-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: visible;
}

.tree-section {
  flex-shrink: 0;
  height: 80px;
  border-bottom: 1px solid #e2e8f0;
  overflow: visible;
}

.content-section {
  flex: 1;
  display: flex;
  flex-direction: column;
  background: #f7f9fc;
  overflow-y: auto;
}

.section-header {
  background: #fff;
  padding: 8px 12px;
  border-bottom: 1px solid #e2e8f0;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.highlight-node-name {
  padding: 4px 12px;
  background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);
  color: #fff;
  font-weight: bold;
  font-size: 14px;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(59, 130, 246, 0.4);
}

.status-badge {
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 12px;
  color: #fff;
}

.status-badge.red { background: #e74c3c; }
.status-badge.green { background: #2ecc71; }
.status-badge.yellow { background: #f1c40f; }

.chat-container {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.chat-scroll {
  flex: 1;
  padding: 15px 15px 110px 15px;
}

.message-row {
  display: flex;
  margin-bottom: 15px;
  align-items: flex-start;
}

.message-row.user {
  flex-direction: row-reverse;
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
  margin: 0 8px;
  flex-shrink: 0;
}

.bubble {
  max-width: 75%;
  padding: 10px 14px;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.02);
  line-height: 1.6;
  font-size: 10px;
}

.user .bubble {
  background: #95ec69;
  color: #000;
  font-size: 10px;
}

.input-area {
  background: #fff;
  padding: 8px 12px;
  border-top: 1px solid #e2e8f0;
  display: flex;
  gap: 10px;
  flex-shrink: 0;
  position: sticky;
  bottom: 8px;
  z-index: 10;
}

.input-textarea {
  flex: 1;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 10px;
  font-size: 14px;
  max-height: 100px;
}

.send-btn {
  width: 70px;
  background: #4a90e2;
  color: #fff;
  border: none;
  border-radius: 8px;
  font-weight: bold;
  font-size: 14px;
}

.send-btn:disabled {
  background: #cbd5e1;
}

.loading-dots text {
  animation: blink 1.4s infinite both;
  font-weight: bold;
  font-size: 18px;
}

.loading-dots text:nth-child(2) { animation-delay: .2s; }
.loading-dots text:nth-child(3) { animation-delay: .4s; }

@keyframes blink {
  0% { opacity: .2; }
  20% { opacity: 1; }
  100% { opacity: .2; }
}

.loading-spinner {
  display: inline-block;
  font-size: 24px;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.training-container {
  flex: 1;
  width: 100%;
}

.empty-section {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f7f9fc;
}

.empty-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.empty-content .icon {
  font-size: 64px;
  margin-bottom: 15px;
}

.empty-content .title {
  font-size: 16px;
  font-weight: bold;
  color: #64748b;
  margin-bottom: 8px;
}

.empty-content .desc {
  font-size: 13px;
  color: #94a3b8;
}
</style>