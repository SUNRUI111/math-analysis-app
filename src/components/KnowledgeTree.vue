<template>
  <view class="tree-container">
    <scroll-view class="breadcrumb-scroll" scroll-x :show-scrollbar="false">
      <view class="breadcrumb-container">
        <view class="branch-dropdown" :class="{ active: isDropdownOpen }" @click.stop="toggleDropdown">
          <view class="dropdown-trigger">
            <text class="dropdown-icon">📚</text>
            <text class="dropdown-label">{{ selectedMiddleNode?.name || '选择知识点' }}</text>
            <text class="dropdown-arrow">▼</text>
          </view>
        </view>

        <view v-if="currentLeafNodes.length > 0" class="connector-wrapper">
          <view class="connector-dashed"></view>
          <view class="connector-dot"></view>
        </view>

        <template v-for="(leaf, index) in currentLeafNodes" :key="leaf.id">
          <view 
            class="leaf-card"
            :class="[getNodeStatus(leaf), { selected: String(selectedLeafId) === String(leaf.id) }]"
            @click.stop="handleLeafClick(leaf)"
          >
            <view class="leaf-icon-wrapper">
              <text class="leaf-icon">{{ getLeafIcon(leaf) }}</text>
            </view>
            <text class="leaf-name">{{ leaf.name }}</text>
          </view>
          <view v-if="index < currentLeafNodes.length - 1" class="connector-wrapper">
            <view class="connector-dashed"></view>
            <view class="connector-dot"></view>
          </view>
        </template>
      </view>
    </scroll-view>

    <view v-if="isDropdownOpen" class="dropdown-overlay" @click="closeDropdown">
      <view class="dropdown-menu" @click.stop>
        <view 
          v-for="node in middleNodes" 
          :key="node.id"
          class="dropdown-item"
          :class="{ active: selectedMiddleNode?.id === node.id }"
          @click="selectMiddleNode(node)"
        >
          <view class="item-indicator" :class="getNodeStatus(node)"></view>
          <text class="item-name">{{ node.name }}</text>
        </view>
      </view>
    </view>

    <view v-if="!currentLeafNodes || currentLeafNodes.length === 0" class="empty-leaf">
      <text>暂无知识点</text>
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
const isDropdownOpen = ref(false)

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

const getLeafIcon = (leaf) => {
  const status = getNodeStatus(leaf)
  if (status === 'green') return '★'
  if (status === 'yellow') return '◐'
  if (status === 'red') return '◉'
  return '☆'
}

const selectMiddleNode = (node) => {
  selectedMiddleNode.value = node
  isDropdownOpen.value = false
}

const toggleDropdown = () => {
  isDropdownOpen.value = !isDropdownOpen.value
}

const closeDropdown = () => {
  isDropdownOpen.value = false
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
  background: #f8fafc;
  position: relative;
}

.breadcrumb-scroll {
  flex: 1;
  white-space: nowrap;
}

.breadcrumb-container {
  display: inline-flex;
  align-items: center;
  padding: 12px 15px;
  gap: 0;
}

.branch-dropdown {
  position: relative;
  flex-shrink: 0;
}

.dropdown-trigger {
  display: flex;
  align-items: center;
  padding: 10px 16px;
  background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);
  border-radius: 12px;
  color: #fff;
  box-shadow: 0 4px 12px rgba(59, 130, 246, 0.35);
}

.dropdown-icon {
  font-size: 16px;
  margin-right: 8px;
}

.dropdown-label {
  flex: 1;
  font-size: 15px;
  font-weight: 600;
}

.dropdown-arrow {
  font-size: 12px;
  opacity: 0.8;
  transition: transform 0.2s ease;
}

.branch-dropdown.active .dropdown-arrow {
  transform: rotate(180deg);
}

.dropdown-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
}

.dropdown-menu {
  position: absolute;
  top: 120px;
  left: 15px;
  right: 15px;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
  z-index: 1001;
  overflow: hidden;
  max-height: 240px;
  overflow-y: auto;
}

.dropdown-item {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  transition: background 0.2s ease;
}

.dropdown-item:active {
  background: #f1f5f9;
}

.dropdown-item.active {
  background: #eff6ff;
}

.item-indicator {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-right: 10px;
}

.item-indicator.green { background: #2ecc71; }
.item-indicator.yellow { background: #f1c40f; }
.item-indicator.red { background: #e74c3c; }
.item-indicator.gray { background: #94a3b8; }

.item-name {
  font-size: 14px;
  color: #334155;
  font-weight: 500;
}

.dropdown-item.active .item-name {
  color: #3b82f6;
  font-weight: 600;
}

.leaf-card {
  display: flex;
  align-items: center;
  padding: 10px 14px;
  background: #fff;
  border-radius: 12px;
  position: relative;
  z-index: 1;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
  transition: all 0.25s ease;
  flex-shrink: 0;
  border: 2px solid transparent;
}

.leaf-card:active {
  transform: scale(0.96);
}

.leaf-card.selected {
  border-color: #3b82f6;
  box-shadow: 0 4px 16px rgba(59, 130, 246, 0.25);
}

.leaf-icon-wrapper {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 10px;
  transition: all 0.25s ease;
}

.leaf-card.green .leaf-icon-wrapper {
  background: rgba(46, 204, 113, 0.15);
}

.leaf-card.yellow .leaf-icon-wrapper {
  background: rgba(241, 196, 15, 0.15);
}

.leaf-card.red .leaf-icon-wrapper {
  background: rgba(231, 76, 60, 0.15);
}

.leaf-card.gray .leaf-icon-wrapper {
  background: rgba(148, 163, 184, 0.15);
}

.leaf-card.selected .leaf-icon-wrapper {
  background: rgba(59, 130, 246, 0.15);
}

.leaf-icon {
  font-size: 18px;
}

.leaf-card.green .leaf-icon {
  color: #2ecc71;
}

.leaf-card.yellow .leaf-icon {
  color: #f1c40f;
}

.leaf-card.red .leaf-icon {
  color: #e74c3c;
}

.leaf-card.gray .leaf-icon {
  color: #94a3b8;
}

.leaf-card.selected .leaf-icon {
  color: #3b82f6;
}

.leaf-name {
  font-size: 14px;
  font-weight: 500;
  color: #334155;
  max-width: 120px;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
}

.leaf-card.selected .leaf-name {
  color: #3b82f6;
  font-weight: 600;
}

.connector-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
  flex-shrink: 0;
}

.connector-dashed {
  width: 24px;
  height: 2px;
  background: repeating-linear-gradient(90deg, #cbd5e1 0, #cbd5e1 4px, transparent 4px, transparent 8px);
}

.connector-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #94a3b8;
  margin: 0 4px;
}

.empty-leaf {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #94a3b8;
  font-size: 14px;
}
</style>