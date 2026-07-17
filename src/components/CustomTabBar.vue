<template>
  <view class="custom-tabbar">
    <view 
      v-for="(item, index) in tabList" 
      :key="index"
      @click="switchTab(item.pagePath)"
      :class="['tab-item', { active: currentPath === item.pagePath }]"
    >
      <text class="tab-icon">{{ item.icon }}</text>
      <text class="tab-text">{{ item.text }}</text>
    </view>
  </view>
</template>

<script setup>
import { ref, onMounted } from 'vue'

const tabList = [
  { pagePath: '/pages/diagnose/index', text: '诊断', icon: '🔍' },
  { pagePath: '/pages/train/index', text: '训练', icon: '🧠' }
]

const currentPath = ref('/pages/diagnose/index')

const switchTab = (path) => {
  if (currentPath.value === path) return
  
  uni.redirectTo({ url: path })
}

const updateCurrentPath = () => {
  try {
    const pages = getCurrentPages()
    if (pages.length > 0) {
      const route = pages[pages.length - 1].route
      currentPath.value = '/' + route
      console.log('[CustomTabBar] 当前路径:', currentPath.value)
    }
  } catch (e) {
    console.error('[CustomTabBar] 获取页面路径失败:', e)
  }
}

onMounted(() => {
  updateCurrentPath()
  setTimeout(updateCurrentPath, 300)
})
</script>

<style scoped>
.custom-tabbar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  height: 56px;
  background: rgba(255, 255, 255, 0.95);
  display: flex;
  justify-content: space-around;
  align-items: center;
  padding-bottom: 5px;
  box-shadow: 0 -2px 15px rgba(0, 0, 0, 0.06);
  z-index: 9999;
  backdrop-filter: blur(10px);
}

.tab-item {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex: 1;
  height: 100%;
  transition: all 0.2s ease;
  gap:8px
}

.tab-item.active {
  transform: translateY(-2px);
}

.tab-icon {
  font-size: 24px;
  margin-bottom: 2px;
  transition: all 0.2s ease;
}

.tab-item.active .tab-icon {
  font-size: 26px;
}

.tab-text {
  font-size: 11px;
  color: #94a3b8;
  transition: all 0.2s ease;
}

.tab-item.active .tab-text {
  color: #3b82f6;
  font-weight: 600;
}
</style>
