<template>
  <view class="tree-container">
    <scroll-view class="middle-nodes-scroll" scroll-x :show-scrollbar="false">
      <view class="middle-nodes">
        <view 
          v-for="node in middleNodes" 
          :key="node.id"
          class="middle-node"
          :class="{ active: selectedMiddleNode?.id === node.id }"
          @click="selectMiddleNode(node)"
        >
          <view class="node-indicator" :class="getNodeStatus(node)"></view>
          <text class="node-name">{{ node.name }}</text>
        </view>
      </view>
    </scroll-view>

    <view class="leaf-section">
      <scroll-view class="puzzle-container" scroll-x :show-scrollbar="false">
        <view class="puzzle-wrapper">
          <view 
            v-for="(leaf, index) in currentLeafNodes" 
            :key="leaf.id"
            class="puzzle-piece"
            :class="[getNodeStatus(leaf), { selected: String(selectedLeafId) === String(leaf.id) }]"
            @click="handleLeafClick(leaf)"
          >
            <view class="leaf-content">
              <text class="star-icon">★</text>
              <text class="piece-name" number-of-lines="1">{{ leaf.name }}</text>
            </view>
          </view>
        </view>
      </scroll-view>
      
      <view v-if="!currentLeafNodes || currentLeafNodes.length === 0" class="empty-leaf">
        <text>暂无知识点</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, watch } from 'vue'

const props = defineProps({
  treeData: {
    type: Object,
    default: null
  },
  selectedLeafId: {
    type: String,
    default: null
  }
})

const emit = defineEmits(['node-click'])

const selectedMiddleNode = ref(null)

const middleNodes = computed(() => {
  const t = props.treeData
  if (Array.isArray(t)) return t
  if (t && Array.isArray(t.children)) return t.children
  if (t && Array.isArray(t.data)) return t.data
  if (t && Array.isArray(t.nodes)) return t.nodes
  return []
})

const currentLeafNodes = computed(() => {
  const node = selectedMiddleNode.value || (middleNodes.value.length > 0 ? middleNodes.value[0] : null)
  if (!node) return []
  if (Array.isArray(node.children)) return node.children
  if (Array.isArray(node)) return node
  return []
})

const statusMap = {
  green: '已掌握',
  yellow: '概念模糊',
  red: '明确漏洞',
  gray: '未检测'
}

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

const getStatusText = (node) => {
  const status = getNodeStatus(node)
  return statusMap[status] || '未检测'
}

const getPuzzleShape = (index) => {
  const total = currentLeafNodes.value.length
  if (total === 1) return 'single'
  if (total === 2) {
    return index === 0 ? 'left' : 'right'
  }
  if (total === 3) {
    return index === 0 ? 'left' : (index === 1 ? 'middle' : 'right')
  }
  return 'single'
}

const selectMiddleNode = (node) => {
  selectedMiddleNode.value = node
}

const handleLeafClick = (leaf) => {
  emit('node-click', leaf)
}

watch(() => props.treeData, (newData) => {
  if (middleNodes.value && middleNodes.value.length > 0) {
    selectedMiddleNode.value = middleNodes.value[0]
  } else {
    selectedMiddleNode.value = null
  }
}, { immediate: true })

watch(() => props.treeData, (val) => {
  console.debug('[KnowledgeTree] props.treeData ->', val)
}, { immediate: true })

watch(currentLeafNodes, (val) => {
  console.debug('[KnowledgeTree] currentLeafNodes ->', val)
}, { immediate: true })
</script>

<style>
.tree-container {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #fdfbf7 0%, #f5f7fa 100%);
}

.middle-nodes-scroll {
  flex-shrink: 0;
  white-space: nowrap;
  background: #ffffff;
  padding: 12px 0;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.middle-nodes {
  display: inline-flex;
  padding: 0 15px;
  gap: 10px;
}

.middle-node {
  display: flex;
  align-items: center;
  padding: 8px 16px;
  background: #f8fafc;
  border-radius: 20px;
  border: 2px solid transparent;
  transition: all 0.3s ease;
  flex-shrink: 0;
}

.middle-node.active {
  background: #ffffff;
  border-color: #4a90e2;
  box-shadow: 0 4px 12px rgba(74, 144, 226, 0.2);
}

.node-indicator {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 6px;
}

.node-indicator.green { background: #2ecc71; }
.node-indicator.yellow { background: #f1c40f; }
.node-indicator.red { background: #e74c3c; }
.node-indicator.gray { background: #999999; }

.node-name {
  font-size: 13px;
  font-weight: 500;
  color: #334155;
}

.middle-node.active .node-name {
  color: #4a90e2;
  font-weight: 600;
}

.leaf-section {
  flex-shrink: 0;
  height: 64px;
  padding: 6px 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.puzzle-container {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.puzzle-wrapper {
  display: flex;
  height: 100%;
  align-items: center;
  justify-content: center;
  gap: 18px;
}

.puzzle-piece {
  flex-shrink: 0;
  height: 48px;
  width: 100px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.15s ease;
  cursor: pointer;
  position: relative;
  background: transparent;
  box-shadow: none;
  margin: 0;
  border-radius: 50%;
}

.puzzle-piece:active {
  transform: scale(0.95);
}

/* no parent scaling on select; star itself handles selection */

.star-icon {
  font-size: 24px;
  line-height: 1;
  transition: transform 0.18s ease, text-shadow 0.18s ease;
  /* subtle ambient halo */
  text-shadow: 0 0 6px rgba(0,0,0,0.06);
}

/* status colors applied to star directly */
.puzzle-piece.green .star-icon { color: #2ecc71; }
.puzzle-piece.yellow .star-icon { color: #f1c40f; }
.puzzle-piece.red .star-icon { color: #e74c3c; }
.puzzle-piece.gray .star-icon { color: #999999; }

.puzzle-piece.selected { transform: none; }
.puzzle-piece.selected .star-icon {
  transform: scale(1.18);
}

/* default selected (not-yet-done) uses blue halo and blue text */
.puzzle-piece.selected .star-icon {
  text-shadow:
    0 0 6px rgba(74,144,226,0.9),
    0 0 12px rgba(74,144,226,0.6),
    0 0 20px rgba(74,144,226,0.35);
  color: #4a90e2;
}
.puzzle-piece.selected .piece-name {
  color: #4a90e2;
  font-weight: 600;
}

/* when a completed leaf (status color) is selected, use same-color halo + text */
.puzzle-piece.green.selected .star-icon {
  /* green halo */
  text-shadow:
    0 0 6px rgba(46,204,113,0.95),
    0 0 12px rgba(46,204,113,0.6),
    0 0 20px rgba(46,204,113,0.35);
  color: #2ecc71;
}
.puzzle-piece.green.selected .piece-name { color: #2ecc71; font-weight: 600; }

.puzzle-piece.yellow.selected .star-icon {
  /* yellow halo */
  text-shadow:
    0 0 6px rgba(241,196,15,0.95),
    0 0 12px rgba(241,196,15,0.6),
    0 0 20px rgba(241,196,15,0.35);
  color: #f1c40f;
}
.puzzle-piece.yellow.selected .piece-name { color: #f1c40f; font-weight: 600; }

.puzzle-piece.red.selected .star-icon {
  /* red halo */
  text-shadow:
    0 0 6px rgba(231,76,60,0.95),
    0 0 12px rgba(231,76,60,0.6),
    0 0 20px rgba(231,76,60,0.35);
  color: #e74c3c;
}
.puzzle-piece.red.selected .piece-name { color: #e74c3c; font-weight: 600; }

.leaf-content {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.piece-name {
  font-size: 11px;
  color: #334155;
  margin-top: 4px;
  max-width: 90px;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
}

/* removed old puzzle-piece shape styles; leaves are star-only now */
</style>