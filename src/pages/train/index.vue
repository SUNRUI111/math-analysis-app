<template>
  <view class="page-view">
    <view class="fixed-top">
      <view class="tree-section">
        <KnowledgeTree
          :treeData="treeData"
          :selectedLeafId="currentNode?.id"
          :selectedMiddleNodeId="selectedMiddleNodeId"
          displayMode="train"
          @node-click="handleNodeClick"
        />
      </view>
    </view>

    <view class="scroll-content">
      <view class="content-section" v-if="showContent">
        <ThreeScene :currentNode="currentNode" :parentNode="currentParentNode" />
      </view>

      <view class="empty-section" v-else>
        <view class="empty-content">
          <text class="icon">🎓</text>
          <text class="title">选择一个知识点开始训练</text>
          <text class="desc">点击智慧树上的叶子节点进行3D训练</text>
        </view>
      </view>
    </view>

    <CustomTabBar />

  </view>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useKnowledgeTreeStore } from '../../store/knowledgeTree'
import KnowledgeTree from '../../components/KnowledgeTree.vue'
import ThreeScene from '../../components/ThreeScene.vue'
import CustomTabBar from '../../components/CustomTabBar.vue'

const store = useKnowledgeTreeStore()

const treeData = ref(null)
const currentNode = ref(null)
const currentParentNode = ref(null)
const showContent = ref(false)
const selectedMiddleNodeId = ref(null)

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

const handleNodeClick = (node) => {
  currentNode.value = node
  currentParentNode.value = findParentNode(node)
  showContent.value = true
}

watch(() => store.state.trainTree, (newData) => {
  treeData.value = newData
}, { deep: true })

onMounted(() => {
  store.fetchTrainTree()
})

onShow(() => {
  if (store.state.trainTree) {
    treeData.value = store.state.trainTree
  } else {
    store.fetchTrainTree()
  }
})

onUnmounted(() => {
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
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);
}

.scroll-content {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  padding-top: 100px;
  padding-bottom: 56px;
}

.tree-section {
  height: 100px;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
}

.content-section {
  flex: 1;
  display: flex;
  flex-direction: column;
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
</style>