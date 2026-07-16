<template>
  <view class="tree-container">
    <template v-if="displayMode === 'train'">
      <scroll-view class="branch-scroll" scroll-x :show-scrollbar="false">
        <view class="branch-container">
          <view 
            v-for="(branch, index) in middleNodes" 
            :key="branch.id"
            class="branch-tag"
            :class="{ active: String(selectedMiddleNode?.id) === String(branch.id) }"
            @click.stop="handleBranchClick(branch)"
          >
            <view class="branch-indicator" :class="getNodeStatus(branch)"></view>
            <text class="branch-name">{{ branch.name }}</text>
          </view>
        </view>
      </scroll-view>

      <scroll-view class="leaf-scroll" scroll-x :show-scrollbar="false">
        <view class="leaf-container">
          <view 
            v-for="(leaf, index) in currentLeafNodes" 
            :key="leaf.id"
            class="leaf-card"
            :class="[getNodeStatus(leaf), { selected: String(selectedLeafId) === String(leaf.id) }]"
            @click.stop="handleLeafClick(leaf)"
          >
            <view class="leaf-icon-wrapper">
              <text class="leaf-icon">{{ getLeafIcon(leaf) }}</text>
            </view>
            <text class="leaf-name">{{ leaf.name }}</text>
          </view>
          <view v-if="!currentLeafNodes || currentLeafNodes.length === 0" class="empty-leaf">
            <text>暂无知识点</text>
          </view>
        </view>
      </scroll-view>
    </template>

    <template v-else>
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

      <view v-if="!currentLeafNodes || currentLeafNodes.length === 0" class="empty-leaf">
        <text>暂无知识点</text>
      </view>
    </template>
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
  },
  selectedMiddleNodeId: {
    type: [String, Number],
    default: null
  },
  displayMode: {
    type: String,
    default: 'diagnose',
    validator: (value) => ['diagnose', 'train'].includes(value)
  }
})

const emit = defineEmits(['node-click', 'dropdown-toggle', 'dropdown-close'])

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

watch(() => props.selectedMiddleNodeId, (val) => {
  if (!val) return
  const found = middleNodes.value.find(item => String(item.id) === String(val))
  if (found) {
    selectedMiddleNode.value = found
  }
}, { immediate: true })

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

const handleBranchClick = (branch) => {
  selectedMiddleNode.value = branch
}

const selectMiddleNode = (node) => {
  selectedMiddleNode.value = node
  isDropdownOpen.value = false
}

const toggleDropdown = () => {
  isDropdownOpen.value = !isDropdownOpen.value
  emit('dropdown-toggle', isDropdownOpen.value)
}

const closeDropdown = () => {
  isDropdownOpen.value = false
  emit('dropdown-close')
}

const handleLeafClick = (leaf) => {
  emit('node-click', leaf)
}

watch(() => props.treeData, (newData) => {
  if (props.selectedMiddleNodeId) {
    const found = middleNodes.value.find(item => String(item.id) === String(props.selectedMiddleNodeId))
    if (found) {
      selectedMiddleNode.value = found
      return
    }
  }

  if (middleNodes.value && middleNodes.value.length > 0) {
    selectedMiddleNode.value = middleNodes.value[0]
  } else {
    selectedMiddleNode.value = null
  }
}, { immediate: true })

watch(() => props.selectedMiddleNodeId, (val) => {
  if (!val) return
  const found = middleNodes.value.find(item => String(item.id) === String(val))
  if (found) {
    selectedMiddleNode.value = found
  }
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

.branch-scroll {
  flex-shrink: 0;
  white-space: nowrap;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
}

.branch-container {
  display: inline-flex;
  align-items: center;
  padding: 6px 12px;
  gap: 10px;
}

.branch-tag {
  display: flex;
  align-items: center;
  padding: 6px 12px;
  background: #f1f5f9;
  border-radius: 20px;
  border: 2px solid transparent;
  transition: all 0.25s ease;
  flex-shrink: 0;
}

.branch-tag:active {
  transform: scale(0.96);
}

.branch-tag.active {
  background: #eff6ff;
  border-color: #3b82f6;
}

.branch-indicator {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 6px;
}

.branch-indicator.green { background: #2ecc71; }
.branch-indicator.yellow { background: #f1c40f; }
.branch-indicator.red { background: #e74c3c; }
.branch-indicator.gray { background: #94a3b8; }

.branch-name {
  font-size: 13px;
  font-weight: 500;
  color: #64748b;
}

.branch-tag.active .branch-name {
  color: #3b82f6;
  font-weight: 600;
}

.leaf-scroll {
  flex: 1;
  white-space: nowrap;
}

.leaf-container {
  display: inline-flex;
  align-items: center;
  padding: 8px 12px;
  gap: 12px;
}

.breadcrumb-scroll {
  flex: 1;
  white-space: nowrap;
}

.breadcrumb-container {
  display: inline-flex;
  align-items: center;
  padding: 8px 12px;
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
  font-size: 13px;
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

.leaf-card {
  display: flex;
  align-items: center;
  padding: 6px 10px;
  background: #fff;
  border-radius: 10px;
  position: relative;
  z-index: 1;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05);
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
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 8px;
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
  font-size: 14px;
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
  font-size: 13px;
  font-weight: 500;
  color: #334155;
  max-width: 100px;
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