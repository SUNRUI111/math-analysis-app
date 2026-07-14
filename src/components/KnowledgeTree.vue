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
            :class="[getPuzzleShape(index), getNodeStatus(leaf), { selected: String(selectedLeafId) === String(leaf.id) }]"
            @click="handleLeafClick(leaf)"
          >
            <view class="piece-content">
              <text class="piece-name">{{ leaf.name }}</text>
              <view class="piece-status">{{ getStatusText(leaf) }}</view>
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
  height: 80px;
  padding: 8px 0;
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
}

.puzzle-piece {
  flex-shrink: 0;
  height: 75px;
  min-width: 90px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.2s ease;
  cursor: pointer;
  position: relative;
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.15);
}

.puzzle-piece:active {
  transform: scale(0.95);
}

.puzzle-piece.selected {
  transform: scale(1.03);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
}

.piece-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 8px 12px;
}

.piece-name {
  font-size: 11px;
  font-weight: 600;
  color: #ffffff;
  line-height: 1.4;
  text-align: center;
}

.piece-status {
  font-size: 9px;
  padding: 2px 6px;
  border-radius: 8px;
  margin-top: 4px;
  color: #ffffff;
  font-weight: 500;
  background: rgba(255, 255, 255, 0.3);
}

.puzzle-piece.single {
  background: #5a9cf8;
  border-radius: 10px;
  width: 110px;
}

.puzzle-piece.left {
  background: #5a9cf8;
  border-radius: 10px 0 0 10px;
  width: 95px;
}

.puzzle-piece.left::after {
  content: '';
  position: absolute;
  right: -12px;
  top: 50%;
  transform: translateY(-50%);
  width: 24px;
  height: 36px;
  background: inherit;
  border-radius: 0 12px 12px 0;
}

.puzzle-piece.middle {
  background: #5a9cf8;
  width: 95px;
  margin: 0 -12px;
  z-index: 1;
}

.puzzle-piece.middle::before {
  content: '';
  position: absolute;
  left: -12px;
  top: 50%;
  transform: translateY(-50%);
  width: 24px;
  height: 36px;
  background: inherit;
  border-radius: 12px 0 0 12px;
}

.puzzle-piece.middle::after {
  content: '';
  position: absolute;
  right: -12px;
  top: 50%;
  transform: translateY(-50%);
  width: 24px;
  height: 36px;
  background: inherit;
  border-radius: 0 12px 12px 0;
}

.puzzle-piece.right {
  background: #5a9cf8;
  border-radius: 0 10px 10px 0;
  width: 95px;
  margin-left: -12px;
}

.puzzle-piece.right::before {
  content: '';
  position: absolute;
  left: -12px;
  top: 50%;
  transform: translateY(-50%);
  width: 24px;
  height: 36px;
  background: inherit;
  border-radius: 12px 0 0 12px;
}

.puzzle-piece.green { background: linear-gradient(135deg, #2ecc71 0%, #27ae60 100%); }
.puzzle-piece.yellow { background: linear-gradient(135deg, #f1c40f 0%, #f39c12 100%); }
.puzzle-piece.red { background: linear-gradient(135deg, #e74c3c 0%, #c0392b 100%); }
.puzzle-piece.gray { background: linear-gradient(135deg, #999999 0%, #7f8c8d 100%); }

.puzzle-piece.green .piece-status { background: rgba(255, 255, 255, 0.3); }
.puzzle-piece.yellow .piece-status { background: rgba(255, 255, 255, 0.3); }
.puzzle-piece.red .piece-status { background: rgba(255, 255, 255, 0.3); }
.puzzle-piece.gray .piece-status { background: rgba(255, 255, 255, 0.3); }

.empty-leaf {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 60px;
  color: #94a3b8;
  font-size: 12px;
}
</style>