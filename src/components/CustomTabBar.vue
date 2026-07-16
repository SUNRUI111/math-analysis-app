<template>
  <view class="custom-tabbar">
    <view 
      class="tab-item" 
      :class="{ active: currentTab === 'diagnose' }"
      @click="switchTab('diagnose')"
    >
      <view class="tab-icon">{{ currentTab === 'diagnose' ? '🔍' : '🔍' }}</view>
      <text class="tab-text">思维</text>
    </view>
    <view 
      class="tab-item" 
      :class="{ active: currentTab === 'train' }"
      @click="switchTab('train')"
    >
      <view class="tab-icon">{{ currentTab === 'train' ? '🎓' : '🎓' }}</view>
      <text class="tab-text">训练</text>
    </view>
  </view>
</template>

<script setup>
import { defineProps, defineEmits } from 'vue'

const props = defineProps({
  currentTab: {
    type: String,
    default: 'diagnose'
  }
})

const emit = defineEmits(['change'])

const switchTab = (tab) => {
  if (tab === 'diagnose') {
    uni.switchTab({
      url: '/pages/diagnose/index'
    })
  } else if (tab === 'train') {
    uni.switchTab({
      url: '/pages/train/index'
    })
  }
}
</script>

<style scoped>
.custom-tabbar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  height: 50px;
  background: #ffffff;
  display: flex;
  flex-direction: row;
  justify-content: space-around;
  align-items: center;
  border-top: 1px solid #e2e8f0;
  box-shadow: 0 -2px 8px rgba(0, 0, 0, 0.05);
  z-index: 9999;
}

.tab-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 4px 0;
  transition: all 0.2s;
}

.tab-item.active {
  background: #eff6ff;
}

.tab-icon {
  font-size: 22px;
  margin-bottom: 2px;
  transition: transform 0.2s;
}

.tab-item.active .tab-icon {
  transform: scale(1.1);
}

.tab-text {
  font-size: 12px;
  color: #666666;
  transition: color 0.2s;
}

.tab-item.active .tab-text {
  color: #3b82f6;
  font-weight: bold;
}
</style>