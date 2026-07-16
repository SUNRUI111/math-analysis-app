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
      </view>

      <view class="empty-section" v-else>
        <view class="empty-content">
          <text class="icon">🌳</text>
          <text class="title">选择一个知识点开始思维</text>
          <text class="desc">点击智慧树上的叶子节点进行思维</text>
        </view>
      </view>
    </view>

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
import { ref, computed, watch, nextTick, onMounted } from 'vue'
import { useKnowledgeTreeStore } from '../../store/knowledgeTree'
import KnowledgeTree from '../../components/KnowledgeTree.vue'
import MathMarkdown from '../../components/MathMarkdown.vue'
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
const isImprovementPlan = ref(false)
const scrollToId = ref('')
const showDropdown = ref(false)
const selectedMiddleNodeId = ref(null)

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

const parseChunkData = (chunk) => {
  if (!chunk) return ''

  let text = ''

  try {
    const parsed = JSON.parse(chunk)
    if (typeof parsed === 'string') {
      text = parsed
    } else if (parsed.content) {
      text = String(parsed.content)
    } else if (parsed.text) {
      text = String(parsed.text)
    } else if (parsed.message) {
      text = String(parsed.message)
    } else {
      text = JSON.stringify(parsed)
    }
  } catch (e) {
    text = String(chunk)
  }

  text = text.replace(/\\n/g, '\n')
  text = text.replace(/\\\"/g, '"')
  text = text.replace(/\\'/g, "'")

  return text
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
}

const handleNodeClick = async (node) => {
  stopStream()
  currentNode.value = node
  currentParentNode.value = findParentNode(node)
  showContent.value = true
  isDiagnoseEnded.value = false
  isImprovementPlan.value = false

  messages.value = []
  isAiTyping.value = true

  try {
    const response = await request({
      url: '/api/diagnose/start',
      method: 'POST',
      data: { node_id: node.id }
    })

    let payload = response.data || response
    const firstMsg = payload.first_message || payload.message || payload.text || payload.content || ''
    const resourceId = payload.resource_id || payload.resourceId

    if (!firstMsg) {
      messages.value = [{ role: 'assistant', text: '宝贝，我们来消灭这片叶子吧！准备好开始挑战【' + node.name + '】了吗？' }]
    } else {
      messages.value = [{ role: 'assistant', text: firstMsg }]
    }
    scrollToBottom()

    if (resourceId) {
      isAiTyping.value = true
      abortController.value = typeof AbortController !== 'undefined' ? new AbortController() : null

      messages.value.push({ role: 'assistant', text: '' })
      const assistantMsgIndex = messages.value.length - 1

      await streamRequest({
        url: '/api/diagnose/stream',
        method: 'POST',
        data: { resource_id: resourceId, node_id: node.id },
        signal: abortController.value?.signal
      }, (chunkData) => {
        const textChunk = parseChunkData(chunkData)
        if (!textChunk) return

        const currentText = messages.value[assistantMsgIndex].text
        messages.value[assistantMsgIndex] = {
          ...messages.value[assistantMsgIndex],
          text: currentText + textChunk
        }
        scrollToBottom()
      })
    }
  } catch (error) {
    console.error('思维加载失败:', error)
    const errMsg = error && (error.errMsg || error.message || String(error))
    if (errMsg && errMsg.includes('webapi_getwxaasyncsecinfo')) {
      messages.value = [{ role: 'assistant', text: '安全检测接口异常，不影响使用。宝贝，我们来消灭这片叶子吧！准备好开始挑战【' + node.name + '】了吗？' }]
    } else if (errMsg && errMsg.includes('timeout')) {
      messages.value = [{ role: 'assistant', text: '网络连接超时，正在使用离线模式。宝贝，我们来消灭这片叶子吧！准备好开始挑战【' + node.name + '】了吗？' }]
    } else {
      messages.value = [{ role: 'assistant', text: '加载思维内容时出错了，请检查网络或稍后再试。' }]
    }
  } finally {
    isAiTyping.value = false
    abortController.value = null
  }

  scrollToBottom()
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

    abortController.value = typeof AbortController !== 'undefined' ? new AbortController() : null

    let content = ''
    let statusChange = null

    messages.value.push({ role: 'assistant', text: '' })
    const assistantMsgIndex = messages.value.length - 1

    const processChunk = (chunkData) => {
      if (!chunkData) return

      let parsedText = parseChunkData(chunkData)
      if (!parsedText) return

      const statusMatch = parsedText.match(/\[STATUS_CHANGE\]:(green|yellow|red)/gi)
      if (statusMatch) {
        statusMatch.forEach(match => {
          const color = match.split(':')[1].toLowerCase()
          if (color === 'green' || color === 'yellow' || color === 'red') {
            statusChange = color
          }
        })
        parsedText = parsedText.replace(/\[STATUS_CHANGE\]:(green|yellow|red)/gi, '')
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

<style scoped>
.page-view {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background-color: #f5f7fa;
  overflow: hidden;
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
  padding: 15px 15px 90px 15px;
}

.message-row {
  display: flex;
  align-items: flex-start;
  margin-bottom: 12px;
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
  flex-shrink: 0;
}

.bubble {
  max-width: 75%;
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
  background: #fff;
  padding: 8px 12px;
  border-top: 1px solid #e2e8f0;
  display: flex;
  gap: 10px;
  flex-shrink: 0;
  position: fixed;
  bottom: 50px;
  left: 0;
  right: 0;
  z-index: 100;
}

.input-textarea {
  flex: 1;
  min-height: 36px;
  max-height: 120px;
  padding: 8px 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 18px;
  font-size: 14px;
}

.send-btn {
  padding: 8px 20px;
  background: linear-gradient(135deg, #3b82f6, #2563eb);
  color: #fff;
  border: none;
  border-radius: 18px;
  font-size: 14px;
  font-weight: bold;
}

.send-btn[disabled] {
  background: #cbd5e1;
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