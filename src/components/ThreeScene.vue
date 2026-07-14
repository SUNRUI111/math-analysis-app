<template>
  <view class="three-container">
    <!-- AI 引导语区域 -->
    <view class="ai-guide" v-if="trainData?.ai_guide_text">
      <text class="guide-icon">💡</text>
      <text class="guide-text">{{ trainData.ai_guide_text }}</text>
    </view>
    
    <!-- 3D 渲染画布 -->
    <canvas 
      canvas-id="threeCanvas"
      id="threeCanvas"
      class="three-canvas"
      @touchstart="handleTouchStart"
      @touchmove="handleTouchMove"
      @touchend="handleTouchEnd"
      @touchcancel="handleTouchEnd"
    ></canvas>
    
    <!-- 动态交互控制区（根据后端 mode 自动切换） -->
    <view class="interactive-container" v-if="trainData?.interactive_data">
      
      <!-- 模式 1: 滑块交互模式 (拉伸、折叠、切割) -->
      <view v-if="['slider_scale_y', 'slider_fold', 'slider_cut'].includes(trainData.interactive_data.mode)">
        <view class="slider-label">
          当前数值: {{ currentSliderValue }} 
          <text class="target-tip"> (目标: {{ trainData.interactive_data.target_value }})</text>
        </view>
        <slider 
          :min="trainData.interactive_data.slider_min"
          :max="trainData.interactive_data.slider_max"
          :value="currentSliderValue"
          @change="onSliderChange"
          activeColor="#4a90e2"
          backgroundColor="#e2e8f0"
          block-size="20"
        />
      </view>

      <!-- 模式 2: 按钮触发动画模式 (如抽屉原理投掷) -->
      <view v-if="trainData.interactive_data.mode === 'button_trigger'" class="button-trigger-zone">
        <button class="action-btn" @tap="triggerActionAnimation">开始随机投掷模拟</button>
      </view>

      <!-- 核心选择题答题卡区域 -->
      <view class="quiz-zone" v-if="trainData.interactive_data.question_text">
        <view class="question-text">{{ trainData.interactive_data.question_text }}</view>
        <view class="options-list">
          <view 
            v-for="item in trainData.interactive_data.options" 
            :key="item.key"
            :class="['option-item', selectedAnswer === item.key ? (item.key === trainData.interactive_data.correct_answer ? 'correct' : 'wrong') : '']"
            @tap="selectOption(item.key)"
          >
            <text class="option-key">{{ item.key }}.</text>
            <text class="option-val">{{ item.text }}</text>
          </view>
        </view>
      </view>

    </view>
    
    <view class="loading-overlay" v-if="isLoading">
      <text class="loading-text">加载3D场景...</text>
    </view>
  </view>
</template>

<script setup>
import { ref, onMounted, onUnmounted, watch, getCurrentInstance, nextTick } from 'vue'

const props = defineProps({
  currentNode: {
    type: Object,
    default: null
  },
  parentNode: {
    type: Object,
    default: null
  }
})

const isLoading = ref(true)
const trainData = ref(null)

// 动态交互绑定值
const currentSliderValue = ref(0)
const selectedAnswer = ref('')
const isTriggered = ref(false)

// 画布尺寸属性
const canvasWidth = ref(320)
const canvasHeight = ref(280)

let ctx = null
let animationId = null
let rotation = 0
let touchStartX = 0
let touchStartY = 0
let currentRotationX = 15 // 初始化微调视角
let currentRotationY = -15
const isAutoRotate = ref(true)
// fetch sequence and debounce timer to avoid overlapping heavy work
let fetchSeq = 0
let fetchTimer = null

const fetchTrainData = async () => {
  // debounce rapid switches
  if (fetchTimer) clearTimeout(fetchTimer)
  fetchTimer = setTimeout(async () => {
    if (!props.currentNode) {
      trainData.value = null
      return
    }

    // increment fetch sequence and capture local id
    const mySeq = ++fetchSeq

    // stop animation and clear canvas to avoid long-running draw work
    if (animationId) {
      clearTimeout(animationId)
      animationId = null
    }
    isAutoRotate.value = false
    if (ctx) {
      try {
        ctx.clearRect(0, 0, canvasWidth.value, canvasHeight.value)
        ctx.draw(true)
      } catch (e) {
        // ignore canvas clear errors
      }
    }

    isLoading.value = true
    trainData.value = null
    selectedAnswer.value = '' // 重置答案
    isTriggered.value = false

    try {
      const response = await uni.request({
        url: 'http://localhost:8000/api/train/start',
        method: 'POST',
        timeout: 5000,
        data: {
          parent_node_id: props.parentNode?.id,
          leaf_node_id: props.currentNode.id
        },
        header: { 'Content-Type': 'application/json' }
      })

      // ignore stale responses
      if (mySeq !== fetchSeq) {
        console.log('[ThreeScene] stale train/start response ignored')
        return
      }

      if (response && response.statusCode === 200) {
        // keep logs minimal to avoid heavy serialization
        console.log('[ThreeScene] train/start ok')
        // normalize backend envelope: { status, resource_id, ...resource_data }
        let payload = response.data || {}
        if (payload.status) {
          const { status, resource_id, ...rest } = payload
          payload = rest
          if (resource_id) payload.resource_id = resource_id
        }
        trainData.value = payload
        console.log('[ThreeScene] trainData updated:', trainData.value)

        const mode = trainData.value?.interactive_data?.mode
        if (mode === 'slider_scale_y' && trainData.value.three_config?.height) {
          currentSliderValue.value = trainData.value.three_config.height
        } else if (['slider_fold', 'slider_cut'].includes(mode)) {
          currentSliderValue.value = trainData.value.interactive_data.slider_min || 0
        }

        // short delay then draw
        setTimeout(() => {
          drawScene()
          // restart auto-rotate
          isAutoRotate.value = true
          runAnimate()
        }, 120)
      } else {
        throw new Error('训练启动请求失败')
      }
    } catch (error) {
      console.error('请求3D训练启动接口失败:', error)
    } finally {
      isLoading.value = false
    }
  }, 120)
}

// 3D 矩阵投影核心计算
const project = (x, y, z, angleX, angleY) => {
  const radX = angleX * Math.PI / 180
  const radY = angleY * Math.PI / 180
  
  const cosX = Math.cos(radX)
  const sinX = Math.sin(radX)
  const cosY = Math.cos(radY)
  const sinY = Math.sin(radY)
  
  const y1 = y * cosX - z * sinX
  const z1 = y * sinX + z * cosX
  const x1 = x * cosY + z1 * sinY
  
  const scale = 35 // 适应性缩放因子
  return {
    x: canvasWidth.value / 2 + x1 * scale,
    y: canvasHeight.value / 2 - y1 * scale
  }
}

const drawGrid = (ctx) => {
  ctx.setStrokeStyle('#e2e8f0')
  ctx.setLineWidth(1)
  const gridSize = 25
  const offsetX = canvasWidth.value / 2
  const offsetY = canvasHeight.value / 2
  
  for (let i = -6; i <= 6; i++) {
    ctx.beginPath()
    ctx.moveTo(offsetX - 150, offsetY + i * gridSize)
    ctx.lineTo(offsetX + 150, offsetY + i * gridSize)
    ctx.stroke()
    
    ctx.beginPath()
    ctx.moveTo(offsetX + i * gridSize, offsetY - 150)
    ctx.lineTo(offsetX + i * gridSize, offsetY + 150)
    ctx.stroke()
  }
}

// 1. 绘制标准圆柱/拉伸圆柱
const drawCylinder = (ctx, config, angleX, angleY) => {
  const radiusTop = config.radiusTop || 3
  const radiusBottom = config.radiusBottom || 3
  const cylHeight = trainData.value?.interactive_data?.mode === 'slider_scale_y' ? currentSliderValue.value : (config.height || 6)
  const segments = config.radialSegments || 16
  const color = config.color || '#4CAF50'
  
  const points = []
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    points.push({ x: Math.cos(angle) * radiusTop, y: -cylHeight / 2, z: Math.sin(angle) * radiusTop })
    points.push({ x: Math.cos(angle) * radiusBottom, y: cylHeight / 2, z: Math.sin(angle) * radiusBottom })
  }
  
  const projected = points.map(p => project(p.x, p.y, p.z, angleX, angleY))
  
  for (let i = 0; i < segments; i++) {
    const idx = i * 2
    const nextIdx = ((i + 1) % segments) * 2
    
    ctx.beginPath()
    ctx.moveTo(projected[idx].x, projected[idx].y)
    ctx.lineTo(projected[idx + 1].x, projected[idx + 1].y)
    ctx.lineTo(projected[nextIdx + 1].x, projected[nextIdx + 1].y)
    ctx.lineTo(projected[nextIdx].x, projected[nextIdx].y)
    ctx.closePath()
    
    const avgZ = (points[idx].z + points[idx + 1].z + points[nextIdx].z + points[nextIdx + 1].z) / 4
    if (avgZ < -0.8) continue
    
    const alpha = 0.5 + (avgZ + 1) * 0.3
    ctx.setFillStyle(hexToRgba(color, alpha))
    ctx.fill()
    ctx.setStrokeStyle(color)
    ctx.stroke()
  }
  
  const topCenter = project(0, cylHeight / 2, 0, angleX, angleY)
  ctx.beginPath()
  ctx.arc(topCenter.x, topCenter.y, radiusTop * Math.abs(Math.cos(angleX * Math.PI / 180)), 0, Math.PI * 2)
  ctx.setFillStyle(hexToRgba(color, 0.7))
  ctx.fill()
  ctx.setStrokeStyle(color)
  ctx.stroke()
}

// 2. 绘制立方体与折叠变体、截面切面
const drawCube = (ctx, config, angleX, angleY) => {
  const size = config.size || 2
  const color = config.color || '#3b82f6'
  
  let vertices = [
    [-size,-size,-size], [size,-size,-size], [size,size,-size], [-size,size,-size],
    [-size,-size,size], [size,-size,size], [size,size,size], [-size,size,size]
  ]
  const faces = [[0,1,2,3],[1,5,6,2],[5,4,7,6],[4,0,3,7],[3,2,6,7],[0,4,5,1]]
  const projected = vertices.map(v => project(v[0], v[1], v[2], angleX, angleY))
  
  faces.forEach((face) => {
    const points = face.map(i => projected[i])
    let avgZ = 0
    face.forEach(i => { avgZ += vertices[i][2] })
    avgZ /= face.length
    if (avgZ < 0) return
    
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i++) { ctx.lineTo(points[i].x, points[i].y) }
    ctx.closePath()
    
    const alpha = 0.6 + (avgZ + 1) * 0.2
    ctx.setFillStyle(hexToRgba(color, alpha))
    ctx.fill()
    ctx.setStrokeStyle(color)
    ctx.setLineWidth(2)
    ctx.stroke()
  })

  // 如果处于“立体截面切割”模式，动态渲染红色的切割面
  if (trainData.value?.interactive_data?.mode === 'slider_cut') {
    ctx.setStrokeStyle('rgba(231, 76, 60, 0.9)')
    ctx.setFillStyle(trainData.value.three_config?.plane_color || 'rgba(231, 76, 60, 0.4)')
    ctx.setLineWidth(2)
    
    // 根据滑块弧度计算倾斜切面的投影点
    const angleRad = (currentSliderValue.value * Math.PI) / 180
    const offset = Math.tan(angleRad) * size
    
    const cutVertices = [
      [-size, offset, -size], [size, -offset, -size],
      [size, -offset, size], [-size, offset, size]
    ]
    const pCut = cutVertices.map(v => project(v[0], v[1], v[2], angleX, angleY))
    
    ctx.beginPath()
    ctx.moveTo(pCut[0].x, pCut[0].y)
    for(let i=1; i<4; i++) ctx.lineTo(pCut[i].x, pCut[i].y)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
}

// 3. 绘制抽屉原理（多盒子投掷空间分布）
const drawPigeonholeBoxes = (ctx, config, angleX, angleY) => {
  const boxCount = config.box_count || 3
  const boxColor = config.box_color || '#e2e8f0'
  
  for (let b = 0; b < boxCount; b++) {
    const xOffset = (b - (boxCount - 1) / 2) * 3.5 // 盒子横向错开排列
    
    // 渲染无盖 3D 开口盒子的拓扑顶点
    const size = 1.2
    const vertices = [
      [-size + xOffset, -size, -size], [size + xOffset, -size, -size], [size + xOffset, size, -size], [-size + xOffset, size, -size],
      [-size + xOffset, -size, size], [size + xOffset, -size, size], [size + xOffset, size, size], [-size + xOffset, size, size]
    ]
    const faces = [[0,1,5,4], [1,2,6,5], [3,0,4,7], [4,5,6,7]] // 隐去顶面
    const projected = vertices.map(v => project(v[0], v[1], v[2], angleX, angleY))
    
    faces.forEach((face) => {
      const points = face.map(i => projected[i])
      ctx.beginPath()
      ctx.moveTo(points[0].x, points[0].y)
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
      ctx.closePath()
      ctx.setFillStyle(hexToRgba(boxColor, 0.6))
      ctx.fill()
      ctx.setStrokeStyle('#64748b')
      ctx.stroke()
    })

    // 如果触发了动画投掷，模拟在盒子内部绘制落入的小球
    if (isTriggered.value) {
      const ballCountInThisBox = b === 1 ? 2 : 1 // 模拟分布：1号盒1个，2号盒2个，3号盒1个
      const ballColors = config.ball_colors || ['#e74c3c', '#f1c40f']
      
      for(let k = 0; k < ballCountInThisBox; k++) {
        const ballPos = project(xOffset, -size + 0.5 + (k * 0.6), 0)
        ctx.beginPath()
        ctx.arc(ballPos.x, ballPos.y, 8, 0, Math.PI * 2)
        ctx.setFillStyle(ballColors[(b + k) % ballColors.length])
        ctx.fill()
      }
    }
  }
}

// 4. 绘制标准球体
const drawSphere = (ctx, config, angleX, angleY) => {
  const radius = config.radius || 2
  const color = config.color || '#8b5cf6'
  const centerX = canvasWidth.value / 2
  const centerY = canvasHeight.value / 2
  const pixelRadius = radius * 35
  
  const gradient = ctx.createCircularGradient(centerX, centerY, pixelRadius)
  gradient.addColorStop(0, hexToRgba(color, 0.9))
  gradient.addColorStop(0.6, hexToRgba(color, 0.5))
  gradient.addColorStop(1, hexToRgba(color, 0.2))
  
  ctx.beginPath()
  ctx.arc(centerX, centerY, pixelRadius, 0, Math.PI * 2)
  ctx.setFillStyle(gradient)
  ctx.fill()
  ctx.setStrokeStyle(color)
  ctx.stroke()
}

// 5. 绘制标准锥体
const drawPyramid = (ctx, config, angleX, angleY) => {
  const size = config.size || 2
  const color = config.color || '#f59e0b'
  const vertices = [[0,size,0],[-size,-size,-size],[size,-size,-size],[size,-size,size],[-size,-size,size]]
  const faces = [[0,1,2],[0,2,3],[0,3,4],[0,4,1],[1,4,3,2]]
  
  const projected = vertices.map(v => project(v[0], v[1], v[2], angleX, angleY))
  faces.forEach((face) => {
    const points = face.map(i => projected[i])
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
    ctx.closePath()
    ctx.setFillStyle(hexToRgba(color, 0.6))
    ctx.fill()
    ctx.setStrokeStyle(color)
    ctx.stroke()
  })
}

const hexToRgba = (hex, alpha) => {
  if (!hex || hex.length !== 7) return `rgba(59, 130, 246, ${alpha})`
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const drawScene = () => {
  if (!ctx) return
  ctx.clearRect(0, 0, canvasWidth.value, canvasHeight.value)
  ctx.setFillStyle('#f7f9fc')
  ctx.fillRect(0, 0, canvasWidth.value, canvasHeight.value)
  
  drawGrid(ctx)
  
  if (trainData.value) {
    // shape_type may be at root or under three_config depending on backend envelope
    const config = trainData.value.three_config || {}
    let shapeType = (config.shape_type || trainData.value.shape_type || config.base_shape || '')
    shapeType = (shapeType || '').toString().toLowerCase()

    // 分流定制模型渲染器（使用包含判断以兼容多种后端命名）
    if (shapeType.includes('fold') || shapeType.includes('cross') || shapeType.includes('cube')) {
      drawCube(ctx, config, currentRotationX, currentRotationY + rotation)
    } else if (shapeType.includes('box') || shapeType.includes('pigeon') || shapeType.includes('spatial')) {
      drawPigeonholeBoxes(ctx, config, currentRotationX, currentRotationY + rotation)
    } else if (shapeType.includes('cylinder')) {
      drawCylinder(ctx, config, currentRotationX, currentRotationY + rotation)
    } else if (shapeType.includes('sphere')) {
      drawSphere(ctx, config, currentRotationX, currentRotationY + rotation)
    } else {
      drawPyramid(ctx, config, currentRotationX, currentRotationY + rotation)
    }
  } else {
    drawCube(ctx, { size: 2, color: '#3b82f6' }, currentRotationX, currentRotationY + rotation)
  }
  ctx.draw()
}

const runAnimate = () => {
  if (!ctx || isLoading.value) return
  if (isAutoRotate.value) {
    rotation += 0.4
    drawScene()
    animationId = setTimeout(runAnimate, 40)
  }
}

// 触摸事件分发
const handleTouchStart = (e) => {
  const touch = e.touches[0]
  touchStartX = touch.clientX
  touchStartY = touch.clientY
  isAutoRotate.value = false
  if (animationId) clearTimeout(animationId)
}

const handleTouchMove = (e) => {
  const touch = e.touches[0]
  const deltaX = touch.clientX - touchStartX
  const deltaY = touch.clientY - touchStartY
  
  currentRotationY += deltaX * 0.6
  currentRotationX += deltaY * 0.6
  
  touchStartX = touch.clientX
  touchStartY = touch.clientY
  drawScene()
}

const handleTouchEnd = () => {
  setTimeout(() => {
    if (!isAutoRotate.value) {
      isAutoRotate.value = true
      runAnimate()
    }
  }, 1000)
}

// 交互组件事件响应
const onSliderChange = (e) => {
  currentSliderValue.value = e.detail.value
  drawScene()
}

const triggerActionAnimation = () => {
  isTriggered.value = true
  uni.showToast({ title: '小球已投入盒子！', icon: 'success' })
  drawScene()
}

const selectOption = (key) => {
  selectedAnswer.value = key
  if (key === trainData.value.interactive_data.correct_answer) {
    uni.showToast({ title: '回答正确！空间感太棒了', icon: 'success' })
  } else {
    uni.showToast({ title: '再想想哦，翻转模型观察一下', icon: 'none' })
  }
}

onMounted(async () => {
  const instance = getCurrentInstance()
  const scope = instance?.proxy
  await nextTick()
  
  // 动态测量画布的实际宽高，避免硬编码
  uni.createSelectorQuery()
    .in(scope)
    .select('#threeCanvas')
    .boundingClientRect(res => {
      if (res) {
        canvasWidth.value = res.width
        canvasHeight.value = res.height
      }
      ctx = uni.createCanvasContext('threeCanvas', scope)
      drawScene()
      runAnimate()
    }).exec()
  
  if (props.currentNode) fetchTrainData()
})

onUnmounted(() => {
  if (animationId) clearTimeout(animationId)
})

watch(
  () => [props.currentNode?.id, props.parentNode?.id],
  ([newLeafId, newParentId], [oldLeafId, oldParentId]) => {
    if (newLeafId !== oldLeafId || newParentId !== oldParentId) {
      fetchTrainData()
    }
  },
  { immediate: true }
)
</script>

<style scoped>
.three-container {
  width: 100%;
  min-height: 450px;
  display: flex;
  flex-direction: column;
  align-items: center;
  background: #f7f9fc;
  padding: 12px;
  box-sizing: border-box;
}

.ai-guide {
  width: 100%;
  background: #fff;
  padding: 12px 14px;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
  margin-bottom: 12px;
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.guide-icon { font-size: 18px; flex-shrink: 0; }
.guide-text { font-size: 13px; color: #334155; line-height: 1.5; flex: 1; }

.three-canvas {
  width: 100%;
  height: 260px;
  background: #f7f9fc;
  border-radius: 12px;
  box-shadow: inset 0 0 10px rgba(0, 0, 0, 0.02);
}

.interactive-container {
  width: 100%;
  margin-top: 12px;
}

.slider-label {
  font-size: 13px;
  color: #475569;
  margin-bottom: 6px;
  text-align: center;
}
.target-tip { color: #3b82f6; font-weight: bold; }

.button-trigger-zone {
  display: flex;
  justify-content: center;
  margin-bottom: 15px;
}
.action-btn {
  background: #3b82f6;
  color: white;
  font-size: 14px;
  border-radius: 8px;
  padding: 0 20px;
}

.quiz-zone {
  background: #fff;
  padding: 14px;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
  margin-top: 10px;
}

.question-text {
  font-size: 14px;
  font-weight: bold;
  color: #1e293b;
  margin-bottom: 12px;
}

.options-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.option-item {
  display: flex;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  align-items: center;
  transition: all 0.2s ease;
}

.option-key { font-weight: bold; margin-right: 8px; color: #64748b; }
.option-val { font-size: 13px; color: #334155; }

/* 答案对错状态反馈样式 */
.option-item.correct {
  background: #ecfdf5;
  border-color: #10b981;
  color: #065f46;
}
.option-item.correct .option-key, .option-item.correct .option-val { color: #065f46; }

.option-item.wrong {
  background: #fef2f2;
  border-color: #ef4444;
  color: #991b1b;
}
.option-item.wrong .option-key, .option-item.wrong .option-val { color: #991b1b; }

.loading-overlay {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  display: flex; align-items: center; justify-content: center;
  background: rgba(247, 249, 252, 0.95);
  z-index: 10;
}
.loading-text { font-size: 13px; color: #64748b; }
</style>