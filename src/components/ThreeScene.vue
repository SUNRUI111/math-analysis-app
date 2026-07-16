<template>
  <view class="three-container">
    <!-- AI 引导语区域 -->
    <view class="ai-guide" v-if="currentQuestionData?.ai_guide_text || trainData?.ai_guide_text">
      <text class="guide-icon">💡</text>
      <text class="guide-text">{{ currentQuestionData?.ai_guide_text || trainData.ai_guide_text }}</text>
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
    
    <!-- 动态交互控制区 -->
    <view class="interactive-container" v-if="trainData">
      
      <!-- 1. 沙盒感知模式控制区 (3d_sandbox) -->
      <view v-if="trainData.resource_type === '3d_sandbox'" class="sandbox-control-zone">
        <view class="shape-tabs" v-if="!isSpecial2DResource && splitShapes.length > 1">
          <view 
            v-for="shape in splitShapes" 
            :key="shape.id"
            :class="['tab-item', selectedSandboxShape === shape.id ? 'active' : '']"
            @tap="switchSandboxShape(shape.id)"
          >
            {{ shape.name }}
          </view>
        </view>
        
        <view class="sliders-list">
          <view 
            v-for="slider in currentSliders" 
            :key="slider.param"
            class="slider-item"
          >
            <view class="slider-label">
              {{ slider.label }}: <text class="param-value">{{ currentParamValues[slider.param] }}{{ slider.param === 'a' ? '°' : '' }}</text>
            </view>
            <slider 
              :min="slider.min"
              :max="slider.max"
              :value="currentParamValues[slider.param]"
              @change="onSandboxSliderChange($event, slider.param)"
              activeColor="#3b82f6"
              backgroundColor="#e2e8f0"
              block-size="18"
            />
          </view>
        </view>

        <view class="formula-card" v-if="!isSpecial2DResource && calculatedFormulas && calculatedFormulas.length > 0">
          <view class="formula-title">实时数学关系与计算：</view>
          <view 
            v-for="(item, index) in calculatedFormulas" 
            :key="index"
            class="formula-line"
          >
            <view class="formula-raw">{{ item.label }}: {{ item.formula }}</view>
            <view class="formula-calc">
              <text class="calc-process">= {{ item.process }}</text>
              <text class="calc-result"> {{ item.hasPi ? '≈' : '=' }} {{ item.result }}</text>
            </view>
          </view>
        </view>
      </view>

      <!-- 2. 复合图形问答模式控制区 (3d_interactive_quiz) -->
      <view v-else-if="trainData.resource_type === '3d_interactive_quiz' || trainData.quiz_data" class="quiz-zone">
        <view class="question-text">{{ currentQuestionData?.quiz_data?.question_text || '题目加载中...' }}</view>
        <view class="options-list" v-if="currentQuestionData?.quiz_data?.options && currentQuestionData.quiz_data.options.length > 0">
          <view 
            v-for="item in currentQuestionData.quiz_data.options"
            :key="item.key"
            :class="['option-item', selectedAnswer === item.key ? (item.key === currentQuestionData.quiz_data.correct_answer ? 'correct' : 'wrong') : '']"
            @tap="selectOption(item.key)"
          >
            <text class="option-key">{{ item.key }}.</text>
            <text class="option-val">{{ item.text }}</text>
          </view>
        </view>
        <view class="analysis-box" v-if="selectedAnswer === currentQuestionData?.quiz_data?.correct_answer && currentQuestionData?.quiz_data?.analysis">
          <text class="analysis-title">💡 解析：</text>
          <text class="analysis-text">{{ currentQuestionData.quiz_data.analysis }}</text>
        </view>

        <!-- 换一题按钮 - 只在 RES_GEO_COMPREHENSIVE_QUIZ 显示 -->
        <view class="quiz-actions" v-if="showNextButton">
          <button class="action-btn next-btn" @tap="nextQuestion">
            🔄 换一题挑战
          </button>
        </view>
      </view>

    </view>
    
    <view class="loading-overlay" v-if="isLoading">
      <text class="loading-text">加载3D场景...</text>
    </view>
  </view>
</template>

<script setup>
import { ref, onMounted, onUnmounted, watch, getCurrentInstance, nextTick, computed } from 'vue'
import { request } from '../utils/api'

const raf = (typeof requestAnimationFrame !== 'undefined') 
  ? requestAnimationFrame 
  : ((typeof wx !== 'undefined' && wx.requestAnimationFrame) 
      ? wx.requestAnimationFrame 
      : (callback) => setTimeout(callback, 16))

const caf = (typeof cancelAnimationFrame !== 'undefined') 
  ? cancelAnimationFrame 
  : ((typeof wx !== 'undefined' && wx.cancelAnimationFrame) 
      ? wx.cancelAnimationFrame 
      : (timerId) => clearTimeout(timerId))

const props = defineProps({
  currentNode: { type: Object, default: null },
  parentNode: { type: Object, default: null }
})

// ============ 状态变量 ============
const isLoading = ref(true)
const trainData = ref(null)
const selectedAnswer = ref('')
const selectedSandboxShape = ref('')
const currentParamValues = ref({})
const canvasWidth = ref(320)
const canvasHeight = ref(280)
const currentQuestionIndex = ref(0)

// 动画状态
let animTime = 0
let waterParticles = []
let drawerBalls = []
let chestLidAngles = {}
let diceValues = [1, 2]
let barHeights = {}
let lastFrameTime = 0

let ctx = null
let animationId = null
let rotation = 0
let fetchSeq = 0
let fetchTimer = null

// 3D 交互状态
let touchStartX = 0
let touchStartY = 0
let currentRotationX = 20 
let currentRotationY = -25
const isAutoRotate = ref(false)

// 缩放与平移
const viewScale = ref(1.0)       
let startTouchDistance = 0       
let startScale = 1.0             
const viewOffsetX = ref(0)       
const viewOffsetY = ref(0)       
let lastTouchCenterX = 0         
let lastTouchCenterY = 0         
let isMultiTouch = false         

// ============ 计算属性 ============

const isSpecial2DResource = computed(() => {
  const id = props.currentNode?.resource_id
  return id === 'RES_NUM_FRACTION_VISUAL' || id === 'RES_NUM_RATIO_BALANCE'
})

const showNextButton = computed(() => {
  return props.currentNode?.resource_id === 'RES_GEO_COMPREHENSIVE_QUIZ' &&
         trainData.value?.questions &&
         trainData.value.questions.length > 1
})

const currentQuestionData = computed(() => {
  if (!trainData.value) return null
  
  if (trainData.value.quiz_data) {
    return {
      quiz_data: trainData.value.quiz_data,
      three_config: trainData.value.three_config || null,
      ai_guide_text: trainData.value.ai_guide_text || null
    }
  }
  
  if (trainData.value.questions && trainData.value.questions.length > 0) {
    const q = trainData.value.questions[currentQuestionIndex.value]
    if (!q) return null
    
    if (q.quiz_data) {
      return {
        quiz_data: q.quiz_data,
        three_config: q.three_config || null,
        ai_guide_text: q.ai_guide_text || null
      }
    }
    
    return {
      quiz_data: q,
      three_config: q.three_config || null,
      ai_guide_text: q.ai_guide_text || null
    }
  }
  
  return null
})

const currentThreeConfig = computed(() => {
  if (currentQuestionData.value?.three_config) {
    return currentQuestionData.value.three_config
  }
  return trainData.value?.three_config || null
})

const currentComponents = computed(() => {
  const config = currentThreeConfig.value
  if (config?.components && config.components.length > 0) {
    return config.components
  }
  return trainData.value?.three_config?.components || []
})

const splitShapes = computed(() => {
  if (trainData.value?.resource_type !== '3d_sandbox') return []
  
  const shapeMap = {
    'rectangle': { id: 'rectangle_2d', name: '长方形/正方形', base: 'rectangle' },
    'cube':      { id: 'cube_3d',      name: '长方体/正方体', base: 'cube' },
    'circle':    { id: 'circle_2d',    name: '圆形和扇形',   base: 'circle' },
    'sphere':    { id: 'sphere_3d',    name: '球体',         base: 'sphere' },
    'cylinder':  { id: 'cylinder_3d',  name: '圆柱',         base: 'cylinder' },
    'cone':      { id: 'cone_3d',      name: '圆锥',         base: 'cone' }
  }

  const originalShapes = trainData.value?.sandbox_config?.available_shapes || []
  const list = []
  originalShapes.forEach(shape => {
    if (shapeMap[shape]) {
      list.push(shapeMap[shape])
    }
  })
  return list
})

const currentSliders = computed(() => {
  if (trainData.value?.resource_type !== '3d_sandbox') return []
  
  if (isSpecial2DResource.value) {
    const params = trainData.value?.shape_parameters
    if (!params) return []
    const keys = Object.keys(params)
    if (keys.length === 0) return []
    return params[keys[0]]?.sliders || []
  }
  
  const active = splitShapes.value.find(s => s.id === selectedSandboxShape.value)
  if (!active) return []
  
  const baseShape = active.base
  let sliders = []
  
  if (trainData.value?.shape_parameters?.[baseShape]?.sliders) {
    sliders = JSON.parse(JSON.stringify(trainData.value.shape_parameters[baseShape].sliders))
  }
  
  if (active.id === 'circle_2d' && !sliders.some(s => s.param === 'a')) {
    sliders.push({ param: 'a', label: '角度 (a)', min: 0, max: 360, default: 360 })
  }
  return sliders
})

const calculatedFormulas = computed(() => {
  if (trainData.value?.resource_type !== '3d_sandbox') return []
  if (isSpecial2DResource.value) return []
  
  const getSafeNum = (key, def) => {
    const val = currentParamValues.value[key]
    return (val !== undefined && val !== null && !isNaN(Number(val))) ? Number(val) : def
  }

  const r = getSafeNum('r', 2)
  const h = getSafeNum('h', 3)
  const w = getSafeNum('w', 3)
  const d = getSafeNum('d', 2)
  const a = getSafeNum('a', 360)
  
  const active = splitShapes.value.find(s => s.id === selectedSandboxShape.value)
  if (!active) return []

  const PI = Math.PI
  const formulasList = []

  if (active.id === 'circle_2d') {
    if (a >= 360) {
      formulasList.push({ label: '圆的周长', formula: 'C = 2 × π × r', process: `2 × 3.14 × ${r}`, result: (2 * PI * r).toFixed(2), hasPi: true })
      formulasList.push({ label: '圆的面积', formula: 'S = π × r²', process: `3.14 × ${r} × ${r}`, result: (PI * r * r).toFixed(2), hasPi: true })
    } else {
      formulasList.push({ label: '扇形周长', formula: 'C = (a/360) × 2πr + 2r', process: `(${a}/360) × 2 × 3.14 × ${r} + 2 × ${r}`, result: (((a / 360) * 2 * PI * r) + 2 * r).toFixed(2), hasPi: true })
      formulasList.push({ label: '扇形面积', formula: 'S = (a/360) × π × r²', process: `(${a}/360) × 3.14 × ${r} × ${r}`, result: ((a / 360) * PI * r * r).toFixed(2), hasPi: true })
    }
  } else if (active.id === 'sphere_3d') {
    formulasList.push({ label: '球体表面积', formula: 'S = 4 × π × r²', process: `4 × 3.14 × ${r} × ${r}`, result: (4 * PI * r * r).toFixed(2), hasPi: true })
    formulasList.push({ label: '球体体积', formula: 'V = 4/3 × π × r³', process: `4/3 × 3.14 × ${r}³`, result: ((4 / 3) * PI * Math.pow(r, 3)).toFixed(2), hasPi: true })
  } else if (active.id === 'rectangle_2d') {
    formulasList.push({ label: '周长', formula: 'C = 2 × (l + w)', process: `2 × (${w} + ${h})`, result: (2 * (w + h)).toString(), hasPi: false })
    formulasList.push({ label: '面积', formula: 'S = l × w', process: `${w} × ${h}`, result: (w * h).toString(), hasPi: false })
  } else if (active.id === 'cube_3d') {
    formulasList.push({ label: '表面积', formula: 'S = 2 × (l×w + w×h + l×h)', process: `2 × (${w}×${h} + ${h}×${d} + ${w}×${d})`, result: (2 * (w * h + h * d + w * d)).toString(), hasPi: false })
    formulasList.push({ label: '体积', formula: 'V = l × w × h', process: `${w} × ${h} × ${d}`, result: (w * h * d).toString(), hasPi: false })
  } else if (active.id === 'cylinder_3d') {
    formulasList.push({ label: '圆柱表面积', formula: 'S = 2πr² + 2πrh', process: `2×3.14×${r}² + 2×3.14×${r}×${h}`, result: (2 * PI * r * r + 2 * PI * r * h).toFixed(2), hasPi: true })
    formulasList.push({ label: '圆柱体积', formula: 'V = π × r² × h', process: `3.14 × ${r}² × ${h}`, result: (PI * r * r * h).toFixed(2), hasPi: true })
  } else if (active.id === 'cone_3d') {
    const l = Math.sqrt(r * r + h * h)
    formulasList.push({ label: '圆锥表面积', formula: 'S = πr² + πrl (l为母线)', process: `3.14×${r}² + 3.14×${r}×√(${r}²+${h}²)`, result: (PI * r * r + PI * r * l).toFixed(2), hasPi: true })
    formulasList.push({ label: '圆锥体积', formula: 'V = 1/3 × π × r² × h', process: `1/3 × 3.14 × ${r}² × ${h}`, result: ((1 / 3) * PI * r * r * h).toFixed(2), hasPi: true })
  }
  return formulasList
})

// ============ 辅助函数 ============

const hexToRgba = (hex, alpha) => {
  if (!hex || hex.length !== 7) return `rgba(59, 130, 246, ${alpha})`
  return `rgba(${parseInt(hex.slice(1,3),16)}, ${parseInt(hex.slice(3,5),16)}, ${parseInt(hex.slice(5,7),16)}, ${alpha})`
}

const getDistance = (t1, t2) => {
  const dx = t1.clientX - t2.clientX
  const dy = t1.clientY - t2.clientY
  return Math.sqrt(dx * dx + dy * dy)
}

/** 3D 投影函数 */
const project = (x, y, z, angleX, angleY) => {
  const radX = angleX * Math.PI / 180
  const radY = angleY * Math.PI / 180
  const cosX = Math.cos(radX), sinX = Math.sin(radX)
  const cosY = Math.cos(radY), sinY = Math.sin(radY)
  
  const y1 = y * cosX - z * sinX
  const z1 = y * sinX + z * cosX
  const x1 = x * cosY + z1 * sinY
  const z2 = -x * sinY + z1 * cosY
  
  const fov = 260
  const distance = 8
  const scale = (fov / (distance + z2)) * 0.95 * viewScale.value
  
  return {
    x: (canvasWidth.value / 2) + viewOffsetX.value + x1 * scale,
    y: (canvasHeight.value / 2) + viewOffsetY.value - y1 * scale
  }
}

/** 线性插值 */
const lerp = (a, b, t) => a + (b - a) * t

// ============ 3D 图形绘制函数 ============

const drawGroundGrid = () => {
  const gridSize = 10
  const halfGrid = gridSize / 2
  
  ctx.setStrokeStyle('#cbd5e1')
  ctx.setLineWidth(0.5)
  
  for (let i = -halfGrid; i <= halfGrid; i++) {
    let p1 = project(i, -2, -halfGrid, currentRotationX, currentRotationY + rotation)
    let p2 = project(i, -2, halfGrid, currentRotationX, currentRotationY + rotation)
    ctx.beginPath()
    ctx.moveTo(p1.x, p1.y)
    ctx.lineTo(p2.x, p2.y)
    ctx.stroke()
    
    let p3 = project(-halfGrid, -2, i, currentRotationX, currentRotationY + rotation)
    let p4 = project(halfGrid, -2, i, currentRotationX, currentRotationY + rotation)
    ctx.beginPath()
    ctx.moveTo(p3.x, p3.y)
    ctx.lineTo(p4.x, p4.y)
    ctx.stroke()
  }
  
  ctx.setStrokeStyle('#64748b')
  ctx.setLineWidth(1.5)
  
  let ax1 = project(-halfGrid, -2, 0, currentRotationX, currentRotationY + rotation)
  let ax2 = project(halfGrid, -2, 0, currentRotationX, currentRotationY + rotation)
  ctx.beginPath()
  ctx.moveTo(ax1.x, ax1.y)
  ctx.lineTo(ax2.x, ax2.y)
  ctx.stroke()
  
  let az1 = project(0, -2, -halfGrid, currentRotationX, currentRotationY + rotation)
  let az2 = project(0, -2, halfGrid, currentRotationX, currentRotationY + rotation)
  ctx.beginPath()
  ctx.moveTo(az1.x, az1.y)
  ctx.lineTo(az2.x, az2.y)
  ctx.stroke()
}

/** 绘制基础立方体 */
const drawCubeInstance = (ctx, size, position, color, angleX, angleY, opacity = 0.6, strokeColor = '#1e293b') => {
  const [w, h, d] = size
  const [px, py, pz] = position
  const hx = w / 2, hy = h / 2, hz = d / 2

  const vertices = [
    [-hx,-hy,-hz], [hx,-hy,-hz], [hx,hy,-hz], [-hx,hy,-hz],
    [-hx,-hy,hz], [hx,-hy,hz], [hx,hy,hz], [-hx,hy,hz]
  ].map(v => ({ x: v[0] + px, y: v[1] + py, z: v[2] + pz }))

  const faces = [[0,1,2,3], [1,5,6,2], [5,4,7,6], [4,0,3,7], [3,2,6,7], [0,4,5,1]]
  const projected = vertices.map(v => project(v.x, v.y, v.z, angleX, angleY))

  faces.forEach(face => {
    ctx.beginPath()
    ctx.moveTo(projected[face[0]].x, projected[face[0]].y)
    for(let i=1; i<face.length; i++) ctx.lineTo(projected[face[i]].x, projected[face[i]].y)
    ctx.closePath()
    ctx.setFillStyle(hexToRgba(color, opacity))
    ctx.fill()
    ctx.setStrokeStyle(strokeColor)
    ctx.setLineWidth(1.5)
    ctx.stroke()
  })
}

/** 绘制骰子 */
const drawDiceInstance = (ctx, size, position, color, angleX, angleY, comp) => {
  const [w, h, d] = size
  const [px, py, pz] = position
  const faceColor = comp.faceColor || '#1e293b'
  const dotColor = comp.dotColor || '#1e293b'
  const value = comp.value || 1
  
  // 绘制骰子主体（圆角效果用白色方块模拟）
  drawCubeInstance(ctx, [w * 0.95, h * 0.95, d * 0.95], position, color, angleX, angleY, 0.95, '#94a3b8')
  
  // 骰子点数配置：每个面的点数位置
  const dotPositions = {
    1: [[0, 0]],
    2: [[-0.3, -0.3], [0.3, 0.3]],
    3: [[-0.3, -0.3], [0, 0], [0.3, 0.3]],
    4: [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]],
    5: [[-0.3, -0.3], [0.3, -0.3], [0, 0], [-0.3, 0.3], [0.3, 0.3]],
    6: [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0], [0.3, 0], [-0.3, 0.3], [0.3, 0.3]]
  }
  
  const dots = dotPositions[value] || dotPositions[1]
  const dotRadius = 0.08
  const faceZ = d * 0.48
  
  // 在正面（Z正方向）绘制点数
  dots.forEach(([dx, dy]) => {
    const dotPos = [px + dx * w * 0.35, py + dy * h * 0.35, pz + faceZ]
    drawSphere(ctx, dotRadius, dotPos, dotColor, angleX, angleY, 0.9)
  })
  
  // 在顶面（Y正方向）绘制点数（侧面显示）
  const topDots = dotPositions[value % 6 + 1] || dotPositions[1]
  const faceY = h * 0.48
  topDots.forEach(([dx, dy]) => {
    const dotPos = [px + dx * w * 0.3, py + faceY, pz + dy * d * 0.3]
    drawSphere(ctx, dotRadius * 0.8, dotPos, dotColor, angleX, angleY, 0.7)
  })
  
  // 在右侧面（X正方向）绘制点数
  const rightDots = dotPositions[value % 6 + 2] || dotPositions[1]
  const faceX = w * 0.48
  rightDots.forEach(([dx, dy]) => {
    const dotPos = [px + faceX, py + dx * h * 0.3, pz + dy * d * 0.3]
    drawSphere(ctx, dotRadius * 0.7, dotPos, dotColor, angleX, angleY, 0.6)
  })
}

/** 绘制柱状图柱子 */
const drawBarInstance = (ctx, size, position, color, angleX, angleY, comp) => {
  const [w, h, d] = size
  const [px, py, pz] = position
  const label = comp.label || ''
  const value = comp.value || 0
  const maxValue = comp.maxValue || 100
  
  // 计算当前柱子的实际高度（带动画）
  const barKey = comp.label || `bar_${position[0]}`
  const targetHeight = h
  let currentHeight = barHeights[barKey] || 0.1
  // 动画增长
  if (currentHeight < targetHeight) {
    currentHeight += (targetHeight - currentHeight) * 0.05
    if (currentHeight > targetHeight * 0.99) currentHeight = targetHeight
    barHeights[barKey] = currentHeight
  }
  
  // 绘制柱子
  const actualH = currentHeight
  const actualPos = [px, py - (h - actualH) / 2, pz]
  drawCubeInstance(ctx, [w, actualH, d], actualPos, color, angleX, angleY, 0.8, '#1e293b')
  
  // 在柱子上方显示数值
  const labelPos = project(px, py + actualH / 2 + 0.2, pz, angleX, angleY)
  ctx.setFillStyle('#1e293b')
  ctx.setFontSize(10)
  ctx.setTextAlign('center')
  ctx.fillText(`${Math.round(value)}`, labelPos.x, labelPos.y)
  
  // 在柱子下方显示季度标签
  const bottomPos = project(px, py - actualH / 2 - 0.2, pz, angleX, angleY)
  ctx.setFillStyle('#475569')
  ctx.setFontSize(10)
  ctx.fillText(label, bottomPos.x, bottomPos.y)
  ctx.setTextAlign('left')
}

/** 绘制3D标签 */
const drawLabel3D = (ctx, position, text, color, angleX, angleY, rotationAngle = 0) => {
  const [px, py, pz] = position
  const pos = project(px, py, pz, angleX, angleY)
  ctx.setFillStyle(color || '#1e293b')
  ctx.setFontSize(12)
  ctx.setTextAlign('center')
  
  // 如果有旋转，旋转文字
  if (rotationAngle !== 0) {
    ctx.translate(pos.x, pos.y)
    ctx.rotate(rotationAngle * Math.PI / 180)
    ctx.fillText(text, 0, 0)
    ctx.rotate(-rotationAngle * Math.PI / 180)
    ctx.translate(-pos.x, -pos.y)
  } else {
    ctx.fillText(text, pos.x, pos.y)
  }
  ctx.setTextAlign('left')
}

/** 绘制宝箱 */
const drawChestInstance = (ctx, size, position, color, angleX, angleY, comp) => {
  const [w, h, d] = size
  const [px, py, pz] = position
  const lidColor = comp.lidColor || color
  const treasure = comp.treasure || ''
  const treasureColor = comp.treasureColor || '#fbbf24'
  const label = comp.label || '宝箱'
  
  const bodyH = h * 0.7
  const bodyY = py - h * 0.15
  
  drawCubeInstance(ctx, [w * 0.9, bodyH, d * 0.9], [px, bodyY, pz], color, angleX, angleY, 0.7, '#1e293b')
  
  const borderColor = '#d4a843'
  ctx.setStrokeStyle(borderColor)
  ctx.setLineWidth(2)
  
  const lockPos = project(px, bodyY + bodyH * 0.3, pz + d * 0.45, angleX, angleY)
  ctx.setFillStyle('#d4a843')
  ctx.fillRect(lockPos.x - 6, lockPos.y - 8, 12, 16)
  ctx.setFillStyle('#92400e')
  ctx.fillRect(lockPos.x - 3, lockPos.y - 4, 6, 8)
  
  const lidAngle = chestLidAngles[label] || 0
  const lidRad = lidAngle * Math.PI / 180
  const lidPivot = [px, bodyY + bodyH * 0.5, pz]
  
  const lidW = w * 0.92
  const lidH = h * 0.35
  const lidD = d * 0.92
  
  if (lidAngle < 10) {
    drawCubeInstance(ctx, [lidW, lidH, lidD], [px, bodyY + bodyH * 0.5 + lidH * 0.5, pz], lidColor, angleX, angleY, 0.8, '#1e293b')
  } else {
    const openAngle = lidAngle
    const segments = 6
    for (let i = 0; i < segments; i++) {
      const t = i / segments
      const segH = lidH / segments
      const segY = bodyY + bodyH * 0.5 + t * lidH
      const offsetX = Math.sin(lidRad) * t * lidW * 0.5
      const segPos = [px + offsetX, segY + segH * 0.5, pz]
      drawCubeInstance(ctx, [lidW * 0.8 / segments, segH * 0.9, lidD * 0.8], segPos, lidColor, angleX, angleY, 0.6 + t * 0.3, '#1e293b')
    }
  }
  
  if (treasure) {
    const treasureY = bodyY - bodyH * 0.3
    
    if (treasure === '金币') {
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2 + 0.3
        const radius = 0.2
        const tx = px + Math.cos(angle) * 0.25
        const tz = pz + Math.sin(angle) * 0.25
        const ty = treasureY + Math.sin(angle * 2) * 0.05 + 0.05
        const coinPos = project(tx, ty, tz, angleX, angleY)
        ctx.setFillStyle(hexToRgba(treasureColor, 0.9))
        ctx.beginPath()
        ctx.arc(coinPos.x, coinPos.y, 8 * viewScale.value, 0, Math.PI * 2)
        ctx.fill()
        ctx.setStrokeStyle('#b45309')
        ctx.setLineWidth(1)
        ctx.stroke()
        ctx.setFillStyle('#fef3c7')
        ctx.setFontSize(6)
        ctx.fillText('★', coinPos.x - 3, coinPos.y + 2)
      }
    } else if (treasure === '银币') {
      for (let i = 0; i < 4; i++) {
        const angle = (i / 4) * Math.PI * 2 + 0.5
        const tx = px + Math.cos(angle) * 0.2
        const tz = pz + Math.sin(angle) * 0.2
        const ty = treasureY + Math.sin(angle * 3) * 0.05 + 0.05
        const coinPos = project(tx, ty, tz, angleX, angleY)
        ctx.setFillStyle(hexToRgba(treasureColor, 0.9))
        ctx.beginPath()
        ctx.arc(coinPos.x, coinPos.y, 7 * viewScale.value, 0, Math.PI * 2)
        ctx.fill()
        ctx.setStrokeStyle('#64748b')
        ctx.setLineWidth(1)
        ctx.stroke()
        ctx.setFillStyle('#e2e8f0')
        ctx.setFontSize(5)
        ctx.fillText('$', coinPos.x - 2, coinPos.y + 2)
      }
    } else if (treasure === '铜币') {
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2
        const tx = px + Math.cos(angle) * 0.22
        const tz = pz + Math.sin(angle) * 0.22
        const ty = treasureY + Math.sin(angle * 2) * 0.05 + 0.05
        const coinPos = project(tx, ty, tz, angleX, angleY)
        ctx.setFillStyle(hexToRgba(treasureColor, 0.9))
        ctx.beginPath()
        ctx.arc(coinPos.x, coinPos.y, 6 * viewScale.value, 0, Math.PI * 2)
        ctx.fill()
        ctx.setStrokeStyle('#78350f')
        ctx.setLineWidth(1)
        ctx.stroke()
        ctx.setFillStyle('#d97706')
        ctx.setFontSize(4)
        ctx.fillText('¢', coinPos.x - 2, coinPos.y + 2)
      }
    }
  }
  
  const labelPos = project(px, py + h * 0.8 + 0.2, pz, angleX, angleY)
  ctx.setFillStyle('#1e293b')
  ctx.setFontSize(11)
  ctx.setTextAlign('center')
  ctx.fillText(label, labelPos.x, labelPos.y)
  ctx.setTextAlign('left')
  
  const treasureLabelPos = project(px, py - h * 0.5 - 0.2, pz, angleX, angleY)
  ctx.setFillStyle(hexToRgba(treasureColor, 0.8))
  ctx.setFontSize(10)
  ctx.setTextAlign('center')
  ctx.fillText(treasure, treasureLabelPos.x, treasureLabelPos.y)
  ctx.setTextAlign('left')
}

/** 绘制小球 */
const drawSphere = (ctx, radius, position, color, angleX, angleY, opacity = 0.9) => {
  const [px, py, pz] = position
  const rings = 6, sectors = 8
  
  for (let i = 0; i < rings; i++) {
    const phi1 = (i / rings) * Math.PI, phi2 = ((i + 1) / rings) * Math.PI
    for (let j = 0; j < sectors; j++) {
      const theta1 = (j / sectors) * Math.PI * 2, theta2 = ((j + 1) / sectors) * Math.PI * 2
      const p1 = { x: Math.sin(phi1)*Math.cos(theta1)*radius + px, y: Math.cos(phi1)*radius + py, z: Math.sin(phi1)*Math.sin(theta1)*radius + pz }
      const p2 = { x: Math.sin(phi1)*Math.cos(theta2)*radius + px, y: Math.cos(phi1)*radius + py, z: Math.sin(phi1)*Math.sin(theta2)*radius + pz }
      const p3 = { x: Math.sin(phi2)*Math.cos(theta2)*radius + px, y: Math.cos(phi2)*radius + py, z: Math.sin(phi2)*Math.sin(theta2)*radius + pz }
      const p4 = { x: Math.sin(phi2)*Math.cos(theta1)*radius + px, y: Math.cos(phi2)*radius + py, z: Math.sin(phi2)*Math.sin(theta1)*radius + pz }
      const pts = [project(p1.x,p1.y,p1.z, angleX, angleY), project(p2.x,p2.y,p2.z, angleX, angleY), project(p3.x,p3.y,p3.z, angleX, angleY), project(p4.x,p4.y,p4.z, angleX, angleY)]
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[1].x, pts[1].y); ctx.lineTo(pts[2].x, pts[2].y); ctx.lineTo(pts[3].x, pts[3].y); ctx.closePath()
      ctx.setFillStyle(hexToRgba(color, opacity))
      ctx.fill()
    }
  }
}

const drawCylinderInstance = (ctx, size, position, color, angleX, angleY, opacity = 0.55) => {
  let radius, height
  if (size.length === 3) {
    radius = size[0]
    height = size[2]
  } else {
    radius = size[0] || 1
    height = size[1] || 2
  }
  
  const [px, py, pz] = position
  const segments = 16
  const topPts = [], botPts = []

  for(let i=0; i<segments; i++) {
    const a = (i / segments) * Math.PI * 2
    topPts.push({ x: Math.cos(a)*radius + px, y: height/2 + py, z: Math.sin(a)*radius + pz })
    botPts.push({ x: Math.cos(a)*radius + px, y: -height/2 + py, z: Math.sin(a)*radius + pz })
  }

  const pTop = topPts.map(p => project(p.x, p.y, p.z, angleX, angleY))
  const pBot = botPts.map(p => project(p.x, p.y, p.z, angleX, angleY))

  for(let i=0; i<segments; i++) {
    const n = (i + 1) % segments
    ctx.beginPath()
    ctx.moveTo(pTop[i].x, pTop[i].y)
    ctx.lineTo(pTop[n].x, pTop[n].y)
    ctx.lineTo(pBot[n].x, pBot[n].y)
    ctx.lineTo(pBot[i].x, pBot[i].y)
    ctx.closePath()
    ctx.setFillStyle(hexToRgba(color, opacity))
    ctx.fill()
  }

  ctx.beginPath(); ctx.moveTo(pTop[0].x, pTop[0].y)
  for(let i=1; i<segments; i++) ctx.lineTo(pTop[i].x, pTop[i].y)
  ctx.closePath(); ctx.setFillStyle(hexToRgba(color, 0.7)); ctx.fill(); ctx.stroke()

  ctx.beginPath(); ctx.moveTo(pBot[0].x, pBot[0].y)
  for(let i=1; i<segments; i++) ctx.lineTo(pBot[i].x, pBot[i].y)
  ctx.closePath(); ctx.stroke()
}

const drawConeInstance = (ctx, size, position, color, angleX, angleY, opacity = 0.55) => {
  const radius = size[0] || 1
  const height = size[1] || 3
  const [px, py, pz] = position
  const segments = 16
  const basePts = []
  const topPt = { x: px, y: height/2 + py, z: pz }
  
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2
    basePts.push({ x: Math.cos(a)*radius + px, y: -height/2 + py, z: Math.sin(a)*radius + pz })
  }
  
  const pTop = project(topPt.x, topPt.y, topPt.z, angleX, angleY)
  const pBase = basePts.map(p => project(p.x, p.y, p.z, angleX, angleY))
  
  for (let i = 0; i < segments; i++) {
    const n = (i + 1) % segments
    ctx.beginPath(); ctx.moveTo(pTop.x, pTop.y); ctx.lineTo(pBase[i].x, pBase[i].y); ctx.lineTo(pBase[n].x, pBase[n].y); ctx.closePath()
    ctx.setFillStyle(hexToRgba(color, opacity)); ctx.fill()
  }
  
  ctx.beginPath(); ctx.moveTo(pBase[0].x, pBase[0].y)
  for(let i=1; i<segments; i++) ctx.lineTo(pBase[i].x, pBase[i].y)
  ctx.closePath(); ctx.setStrokeStyle('#1e293b'); ctx.stroke()
}

const drawCircle3D = (ctx, radius, angleSpan, position, color, angleX, angleY, opacity = 0.6) => {
  const [px, py, pz] = position || [0, 0, 0]
  const segments = 24
  const pts = [{ x: px, y: py, z: pz }]
  const radSpan = (angleSpan * Math.PI) / 180
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * radSpan
    pts.push({ x: Math.cos(a) * radius + px, y: py, z: Math.sin(a) * radius + pz })
  }
  const projected = pts.map(p => project(p.x, p.y, p.z, angleX, angleY))
  ctx.beginPath(); ctx.moveTo(projected[0].x, projected[0].y)
  for (let i = 1; i < projected.length; i++) ctx.lineTo(projected[i].x, projected[i].y)
  if (angleSpan < 360) ctx.closePath()
  ctx.setFillStyle(hexToRgba(color, opacity)); ctx.fill(); ctx.setStrokeStyle('#1e293b'); ctx.stroke()
}

/** 绘制水滴粒子 */
const drawWaterDrop = (ctx, x, y, color, size = 3) => {
  ctx.setFillStyle(color)
  ctx.beginPath()
  ctx.arc(x, y, size, 0, Math.PI * 2)
  ctx.fill()
}

/** 初始化骰子值 */
const initDiceValues = () => {
  diceValues = [Math.floor(Math.random() * 6) + 1, Math.floor(Math.random() * 6) + 1]
}

/** 初始化抽屉小球分布 */
const initDrawerBalls = () => {
  const animConfig = currentThreeConfig.value?.animation_config
  if (!animConfig) return
  
  const totalBalls = animConfig.totalBalls || 13
  const drawerCount = animConfig.drawerCount || 4
  const colors = animConfig.ballColors || ['#ef4444', '#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#22d3ee', '#f472b6', '#84cc16', '#a855f7']
  
  const baseCount = Math.floor(totalBalls / drawerCount)
  const remainder = totalBalls % drawerCount
  
  drawerBalls = []
  let ballIndex = 0
  
  for (let d = 0; d < drawerCount; d++) {
    const count = baseCount + (d < remainder ? 1 : 0)
    const balls = []
    for (let i = 0; i < count; i++) {
      const colorIndex = ballIndex % colors.length
      balls.push({
        color: colors[colorIndex],
        offsetX: (Math.random() - 0.5) * 0.8,
        offsetZ: (Math.random() - 0.5) * 0.8,
        yOffset: (Math.random() - 0.5) * 0.2 + 0.3
      })
      ballIndex++
    }
    drawerBalls.push(balls)
  }
}

/** 渲染带动画的组件 */
const renderAnimatedComponents = (components, angleX, angleY, time) => {
  if (!components || !Array.isArray(components)) return
  
  const isDrawerScene = props.currentNode?.resource_id === 'RES_LOG_BOX_DROP'
  const isChestScene = props.currentNode?.resource_id === 'RES_LOG_MATRIX_ELIMINATE'
  const isDiceScene = props.currentNode?.resource_id === 'RES_STAT_DICE_SIM'
  const isChartScene = props.currentNode?.resource_id === 'RES_STAT_CHART_DYNAMIC'
  const animConfig = currentThreeConfig.value?.animation_config
  
  components.forEach((comp, index) => {
    const pos = [...(comp.position || [0, 0, 0])]
    const col = comp.color || '#ef4444'
    const size = comp.size || [1, 1, 1]
    const opacity = comp.opacity || 0.6
    
    let rotY = angleY
    if (comp.rotation) {
      const [, ry] = comp.rotation
      rotY += ry || 0
    }
    
    // 特殊处理：骰子场景
    if (isDiceScene && comp.type === 'dice') {
      // 骰子值随时间变化（模拟滚动）
      const rollSpeed = comp.animation?.speed || 0.5
      const values = comp.animation?.values || [1, 2, 3, 4, 5, 6]
      const idx = comp.label === '骰子1' ? 0 : 1
      const valueIndex = Math.floor((time * rollSpeed + idx * 1.3) % values.length)
      const currentValue = values[valueIndex % values.length]
      
      // 更新骰子值用于显示
      const diceComp = { ...comp, value: currentValue }
      drawDiceInstance(ctx, size, pos, col, angleX, rotY, diceComp)
      
      // 在骰子下方显示点数
      const labelPos = project(pos[0], pos[1] - size[1] * 0.6, pos[2], angleX, rotY)
      ctx.setFillStyle('#1e293b')
      ctx.setFontSize(12)
      ctx.setTextAlign('center')
      ctx.fillText(`点数: ${currentValue}`, labelPos.x, labelPos.y)
      ctx.setTextAlign('left')
      return
    }
    
    // 特殊处理：柱状图场景
    if (isChartScene && comp.type === 'bar') {
      // 柱子动画增长
      drawBarInstance(ctx, size, pos, col, angleX, rotY, comp)
      return
    }
    
    // 特殊处理：标签
    if (comp.type === 'label_3d' || comp.type === 'axis_label') {
      const rotation = comp.rotation ? comp.rotation[2] || 0 : 0
      drawLabel3D(ctx, pos, comp.text || '', comp.color || '#1e293b', angleX, rotY, rotation)
      return
    }
    
    // 特殊处理：宝箱场景
    if (isChestScene && comp.type === 'chest') {
      const label = comp.label || '宝箱'
      if (!chestLidAngles[label]) {
        chestLidAngles[label] = 0
      }
      const lidSpeed = comp.animation?.speed || 0.3
      const openAngle = comp.animation?.openAngle || 60
      chestLidAngles[label] = 30 + 30 * Math.sin(time * lidSpeed + index * 0.5)
      
      drawChestInstance(ctx, size, pos, col, angleX, rotY, comp)
      return
    }
    
    // 特殊处理：抽屉原理场景
    if (isDrawerScene && animConfig && comp.label && comp.label.startsWith('抽屉')) {
      const drawerIndex = parseInt(comp.label.replace('抽屉', '')) - 1
      
      drawCubeInstance(ctx, size, pos, col, angleX, rotY, opacity, '#94a3b8')
      
      if (drawerBalls && drawerBalls[drawerIndex]) {
        const balls = drawerBalls[drawerIndex]
        const ballRadius = 0.1
        const drawerPos = pos
        
        const cols = Math.ceil(Math.sqrt(balls.length))
        const spacing = 0.25
        
        balls.forEach((ball, i) => {
          const row = Math.floor(i / cols)
          const colIdx = i % cols
          const offsetX = (colIdx - (cols - 1) / 2) * spacing + ball.offsetX * 0.1
          const offsetZ = (row - (Math.ceil(balls.length / cols) - 1) / 2) * spacing + ball.offsetZ * 0.1
          const yPos = drawerPos[1] + size[1] / 2 - 0.05 + ball.yOffset * 0.1
          
          const ballPos = [
            drawerPos[0] + offsetX,
            yPos,
            drawerPos[2] + offsetZ
          ]
          
          drawSphere(ctx, ballRadius, ballPos, ball.color, angleX, rotY, 0.9)
        })
        
        const labelPos = project(drawerPos[0], drawerPos[1] + size[1] / 2 + 0.3, drawerPos[2], angleX, rotY)
        ctx.setFillStyle('#1e293b')
        ctx.setFontSize(10)
        ctx.setTextAlign('center')
        ctx.fillText(`${balls.length}个`, labelPos.x, labelPos.y)
        ctx.setTextAlign('left')
      }
      
      return
    }
    
    // 处理其他动画
    if (comp.animation) {
      const anim = comp.animation
      
      if (anim.type === 'linear') {
        const startPos = anim.startPos || pos
        const endPos = anim.endPos || pos
        const duration = anim.duration || 4
        let t = (time % duration) / duration
        
        if (anim.pingPong) {
          t = t < 0.5 ? t * 2 : 2 * (1 - t)
        }
        
        pos[0] = lerp(startPos[0], endPos[0], t)
        pos[1] = lerp(startPos[1], endPos[1], t)
        pos[2] = lerp(startPos[2], endPos[2], t)
      }
      
      if (anim.type === 'water_level') {
        const minY = anim.minY || -1.2
        const maxY = anim.maxY || 1.0
        const speed = anim.speed || 0.005
        const t = (Math.sin(time * speed * 100) + 1) / 2
        pos[1] = lerp(minY, maxY, t)
      }
      
      if (anim.type === 'water_flow') {
        const direction = anim.direction || 'in'
        const speed = anim.speed || 0.02
        const count = anim.particleCount || 6
        
        const key = comp.label || `particle_${index}`
        if (!waterParticles[key]) {
          waterParticles[key] = []
          for (let i = 0; i < count; i++) {
            waterParticles[key].push({
              offset: i / count,
              phase: Math.random() * Math.PI * 2
            })
          }
        }
        
        const particles = waterParticles[key]
        const dir = direction === 'in' ? 1 : -1
        const baseX = pos[0]
        const baseY = pos[1]
        
        particles.forEach((p, i) => {
          const t = (time * speed + p.offset) % 1
          const dx = dir * t * 1.5
          const dy = (Math.sin(t * Math.PI * 4 + p.phase) * 0.1)
          const px = baseX + dx
          const py = baseY + dy
          const alpha = 0.3 + 0.7 * (1 - t)
          const dropColor = direction === 'in' ? '#60a5fa' : '#f87171'
          drawWaterDrop(ctx, 
            project(px, py, 0, angleX, rotY).x,
            project(px, py, 0, angleX, rotY).y,
            hexToRgba(dropColor, alpha * 0.6),
            2 + (1 - t) * 3
          )
        })
      }
    }
    
    // 根据类型绘制
    switch (comp.type) {
      case 'box':
        drawCubeInstance(ctx, size, pos, col, angleX, rotY, opacity)
        break
      case 'cylinder':
        drawCylinderInstance(ctx, size, pos, col, angleX, rotY, opacity)
        break
      case 'sphere':
        drawSphere(ctx, size[0] || 0.3, pos, col, angleX, rotY, opacity)
        break
      case 'cone':
        drawConeInstance(ctx, size, pos, col, angleX, rotY, opacity)
        break
      case 'chest':
        drawChestInstance(ctx, size, pos, col, angleX, rotY, comp)
        break
      default:
        if (size.length >= 3) {
          drawCubeInstance(ctx, size, pos, col, angleX, rotY, opacity)
        }
    }
  })
}

// ============ 主绘制函数 ============

const drawScene = (time = 0) => {
  if (!ctx) return
  ctx.clearRect(0, 0, canvasWidth.value, canvasHeight.value)
  ctx.setFillStyle('#f8fafc')
  ctx.fillRect(0, 0, canvasWidth.value, canvasHeight.value)

  // 1. 特殊处理：分数可视化
  if (props.currentNode?.resource_id === 'RES_NUM_FRACTION_VISUAL') {
    const n = Number(currentParamValues.value['n'] || 4)
    const k = Number(currentParamValues.value['k'] || 1)
    const lineLen = 200
    const startX = 60
    const y = 140
    
    ctx.setStrokeStyle('#334155')
    ctx.setLineWidth(2)
    ctx.beginPath()
    ctx.moveTo(startX, y)
    ctx.lineTo(startX + lineLen, y)
    ctx.stroke()
    
    ctx.setStrokeStyle('#64748b')
    ctx.setLineWidth(1)
    for(let i = 0; i <= n; i++) {
      const x = startX + (i / n) * lineLen
      ctx.beginPath()
      ctx.moveTo(x, y - 6)
      ctx.lineTo(x, y + 6)
      ctx.stroke()
      ctx.setFillStyle('#475569')
      ctx.setFontSize(11)
      ctx.fillText(`${i}`, x - 4, y + 20)
    }
    
    const posX = startX + (k / n) * lineLen
    ctx.setFillStyle('#e67e22')
    ctx.beginPath()
    ctx.arc(posX, y, 8, 0, Math.PI * 2)
    ctx.fill()
    ctx.setFillStyle('#ffffff')
    ctx.setFontSize(10)
    ctx.fillText(`${k}/${n}`, posX - 10, y + 4)
    
    if (k > 0) {
      ctx.setFillStyle(hexToRgba('#e67e22', 0.2))
      ctx.fillRect(startX, y - 4, posX - startX, 8)
    }
    
    ctx.setFillStyle('#334155')
    ctx.setFontSize(12)
    ctx.fillText('0', startX - 12, y + 20)
    ctx.fillText('1', startX + lineLen - 4, y + 20)
    ctx.setFillStyle('#e67e22')
    ctx.setFontSize(13)
    ctx.fillText(`当前: ${k}/${n}`, startX + lineLen + 20, y + 6)
    
    ctx.draw()
    return
  }

  // 2. 特殊处理：比例天平
  if (props.currentNode?.resource_id === 'RES_NUM_RATIO_BALANCE') {
    const k = Number(currentParamValues.value['k'] || 1)
    const b = Number(currentParamValues.value['b'] || 0)
    ctx.setStrokeStyle('#e2e8f0')
    ctx.setLineWidth(1)
    ctx.beginPath()
    ctx.moveTo(canvasWidth.value/2, 0)
    ctx.lineTo(canvasWidth.value/2, canvasHeight.value)
    ctx.moveTo(0, canvasHeight.value/2)
    ctx.lineTo(canvasWidth.value, canvasHeight.value/2)
    ctx.stroke()
    ctx.setStrokeStyle('#ef4444')
    ctx.setLineWidth(3)
    ctx.beginPath()
    const startX = -100, endX = 100
    ctx.moveTo(canvasWidth.value/2 + startX, canvasHeight.value/2 - (k * startX + b * 20))
    ctx.lineTo(canvasWidth.value/2 + endX, canvasHeight.value/2 - (k * endX + b * 20))
    ctx.stroke()
    ctx.draw()
    return
  }

  // 3. 通用 3D 场景：绘制地平面
  drawGroundGrid()

  if (!trainData.value) {
    ctx.draw()
    return
  }

  // 4. 渲染 3D 组件（带动画支持）
  if (trainData.value.resource_type === '3d_interactive_quiz' || trainData.value.quiz_data) {
    const comps = currentComponents.value
    const hasAnimation = comps.some(c => c.animation) || 
                         currentThreeConfig.value?.animation_config?.enabled
    
    if (hasAnimation) {
      renderAnimatedComponents(comps, currentRotationX, currentRotationY + rotation, time)
    } else {
      renderComponents(comps, currentRotationX, currentRotationY + rotation)
    }
  } 
  else if (trainData.value.resource_type === '3d_sandbox') {
    const active = splitShapes.value.find(s => s.id === selectedSandboxShape.value)
    if (active) {
      const getVal = (k, d) => (currentParamValues.value[k] !== undefined) ? Number(currentParamValues.value[k]) : d
      
      if (active.id === 'rectangle_2d') {
        drawCubeInstance(ctx, [getVal('w',3), getVal('h',2), 0.02], [0,0,0], '#3b82f6', currentRotationX, currentRotationY + rotation)
      } else if (active.id === 'cube_3d') {
        drawCubeInstance(ctx, [getVal('w',3), getVal('h',2), getVal('d',2)], [0,0,0], '#2563eb', currentRotationX, currentRotationY + rotation)
      } else if (active.id === 'circle_2d') {
        drawCircle3D(ctx, getVal('r',2), getVal('a',360), [0,0,0], '#ec4899', currentRotationX, currentRotationY + rotation)
      } else if (active.id === 'sphere_3d') {
        drawSphere(ctx, getVal('r',2), [0,0,0], '#f59e0b', currentRotationX, currentRotationY + rotation)
      } else if (active.id === 'cylinder_3d') {
        drawCylinderInstance(ctx, [getVal('r',2), getVal('h',4)], [0,0,0], '#10b981', currentRotationX, currentRotationY + rotation)
      } else if (active.id === 'cone_3d') {
        drawConeInstance(ctx, [getVal('r',2), getVal('h',4)], [0,0,0], '#6366f1', currentRotationX, currentRotationY + rotation)
      }
    }
  }

  ctx.draw()
}

/** 不带动画的组件渲染 */
const renderComponents = (components, angleX, angleY) => {
  if (!components || !Array.isArray(components)) return
  
  components.forEach(comp => {
    const pos = comp.position || [0, 0, 0]
    const col = comp.color || '#ef4444'
    const size = comp.size || [1, 1, 1]
    const opacity = comp.opacity || 0.6
    
    let rotY = angleY
    if (comp.rotation) {
      const [, ry] = comp.rotation
      rotY += ry || 0
    }
    
    // 检查是否为标签类型
    if (comp.type === 'label_3d' || comp.type === 'axis_label') {
      const rotation = comp.rotation ? comp.rotation[2] || 0 : 0
      drawLabel3D(ctx, pos, comp.text || '', comp.color || '#1e293b', angleX, rotY, rotation)
      return
    }
    
    switch (comp.type) {
      case 'box':
        drawCubeInstance(ctx, size, pos, col, angleX, rotY, opacity)
        break
      case 'cylinder':
        drawCylinderInstance(ctx, size, pos, col, angleX, rotY, opacity)
        break
      case 'sphere':
        drawSphere(ctx, size[0] || 0.3, pos, col, angleX, rotY, opacity)
        break
      case 'cone':
        drawConeInstance(ctx, size, pos, col, angleX, rotY, opacity)
        break
      case 'chest':
        drawChestInstance(ctx, size, pos, col, angleX, rotY, comp)
        break
      case 'dice':
        drawDiceInstance(ctx, size, pos, col, angleX, rotY, comp)
        break
      case 'bar':
        drawBarInstance(ctx, size, pos, col, angleX, rotY, comp)
        break
      default:
        if (size.length >= 3) {
          drawCubeInstance(ctx, size, pos, col, angleX, rotY, opacity)
        }
    }
  })
}

// ============ 动画循环 ============

const runAnimate = (timestamp = 0) => {
  if (!ctx || isLoading.value) return
  
  if (lastFrameTime === 0) lastFrameTime = timestamp
  const delta = timestamp - lastFrameTime
  lastFrameTime = timestamp
  
  animTime += delta / 1000
  
  if (isAutoRotate.value) {
    rotation += 0.2
  }
  
  drawScene(animTime)
  animationId = raf(runAnimate)
}

// ============ 手势交互 ============

const handleTouchStart = (e) => {
  isAutoRotate.value = false
  if (animationId) caf(animationId)

  if (e.touches.length === 1) {
    isMultiTouch = false
    const touch = e.touches[0]
    touchStartX = touch.clientX
    touchStartY = touch.clientY
  } else if (e.touches.length >= 2) {
    isMultiTouch = true
    const t1 = e.touches[0], t2 = e.touches[1]
    startTouchDistance = getDistance(t1, t2)
    startScale = viewScale.value
    lastTouchCenterX = (t1.clientX + t2.clientX) / 2
    lastTouchCenterY = (t1.clientY + t2.clientY) / 2
  }
}

const handleTouchMove = (e) => {
  if (e.touches.length === 1 && !isMultiTouch) {
    const touch = e.touches[0]
    currentRotationY += (touch.clientX - touchStartX) * 0.6
    currentRotationX += (touch.clientY - touchStartY) * 0.6
    touchStartX = touch.clientX
    touchStartY = touch.clientY
    drawScene(animTime)
  } 
  else if (e.touches.length >= 2) {
    const t1 = e.touches[0], t2 = e.touches[1]
    const currentDistance = getDistance(t1, t2)
    
    if (startTouchDistance > 0) {
      const factor = currentDistance / startTouchDistance
      viewScale.value = Math.max(0.4, Math.min(2.5, startScale * factor))
    }
    
    const currentCenterX = (t1.clientX + t2.clientX) / 2
    const currentCenterY = (t1.clientY + t2.clientY) / 2
    viewOffsetX.value += (currentCenterX - lastTouchCenterX)
    viewOffsetY.value += (currentCenterY - lastTouchCenterY)
    lastTouchCenterX = currentCenterX
    lastTouchCenterY = currentCenterY
    
    drawScene(animTime)
  }
}

const handleTouchEnd = (e) => {
  if (e.touches.length === 0) {
    isMultiTouch = false
    startTouchDistance = 0
    setTimeout(() => { 
      if (!isAutoRotate.value && !isMultiTouch) { 
        isAutoRotate.value = true
        if (animationId) caf(animationId)
        runAnimate()
      } 
    }, 1200)
  } else if (e.touches.length === 1) {
    const touch = e.touches[0]
    touchStartX = touch.clientX
    touchStartY = touch.clientY
    isMultiTouch = false
  }
}

// ============ 控制函数 ============

const resetViewTransform = () => {
  viewScale.value = 1.0
  viewOffsetX.value = 0
  viewOffsetY.value = 0
}

const initializeSliders = () => {
  currentParamValues.value = {}
  const sliders = currentSliders.value
  sliders.forEach(item => {
    currentParamValues.value[item.param] = item.default ?? item.min ?? 1
  })
}

const switchSandboxShape = (shapeId) => {
  selectedSandboxShape.value = shapeId
  initializeSliders()
  resetViewTransform()
  drawScene(animTime)
}

const onSandboxSliderChange = (e, paramName) => {
  currentParamValues.value[paramName] = e.detail.value
  drawScene(animTime)
}

const selectOption = (key) => { 
  selectedAnswer.value = key 
}

const nextQuestion = async () => {
  if (trainData.value?.questions && trainData.value.questions.length > 0) {
    currentQuestionIndex.value = (currentQuestionIndex.value + 1) % trainData.value.questions.length
    selectedAnswer.value = ''
    waterParticles = {}
    barHeights = {}
    if (props.currentNode?.resource_id === 'RES_LOG_BOX_DROP') {
      initDrawerBalls()
    }
    if (props.currentNode?.resource_id === 'RES_LOG_MATRIX_ELIMINATE') {
      chestLidAngles = {}
    }
    if (props.currentNode?.resource_id === 'RES_STAT_DICE_SIM') {
      initDiceValues()
    }
    await nextTick()
    drawScene(animTime)
  } else {
    fetchTrainData()
  }
}

// ============ 数据加载 ============

const fetchTrainData = async () => {
  if (fetchTimer) clearTimeout(fetchTimer)
  fetchTimer = setTimeout(async () => {
    if (!props.currentNode) {
      trainData.value = null
      return
    }
    const mySeq = ++fetchSeq
    if (animationId) { caf(animationId); animationId = null }
    isAutoRotate.value = false
    
    animTime = 0
    lastFrameTime = 0
    waterParticles = []
    drawerBalls = []
    chestLidAngles = {}
    barHeights = {}

    isLoading.value = true
    trainData.value = null
    selectedAnswer.value = ''
    currentQuestionIndex.value = 0

    try {
      const parentNodeId = props.parentNode?.id || props.currentNode?.parent_id || props.currentNode?.parentId
      const response = await request({
        url: '/api/train/start',
        method: 'POST',
        timeout: 30000,
        data: {
          parent_node_id: parentNodeId,
          leaf_node_id: props.currentNode.id,
          leaf_node_name: props.currentNode.name,
          resource_id: props.currentNode.resource_id
        },
        header: { 'Content-Type': 'application/json' }
      })

      if (mySeq !== fetchSeq) return

      if (response && response.statusCode === 200) {
        trainData.value = response.data || {}
        resetViewTransform()
        
        console.log('trainData loaded:', trainData.value)
        
        if (props.currentNode?.resource_id === 'RES_LOG_BOX_DROP') {
          initDrawerBalls()
        }
        if (props.currentNode?.resource_id === 'RES_STAT_DICE_SIM') {
          initDiceValues()
        }
        
        if (trainData.value.resource_type === '3d_sandbox') {
          initializeSliders()
          if (!isSpecial2DResource.value && splitShapes.value.length > 0) {
            selectedSandboxShape.value = splitShapes.value[0].id
          }
        }
        
        setTimeout(() => { 
          if (!isSpecial2DResource.value) {
            isAutoRotate.value = true
            if (animationId) caf(animationId)
            runAnimate()
          } else {
            drawScene(0)
          }
        }, 120)
      } else {
        throw new Error('请求错误')
      }
    } catch (error) {
      console.error('API失败，使用Mock数据:', error)
      trainData.value = {
        "resource_type": "3d_interactive_quiz",
        "ai_guide_text": "挑战开始！这是一个 3D 互动问答场景。",
        "three_config": {
          "scene_type": "default",
          "components": [
            {"type": "box", "size": [2, 1.5, 1], "position": [0, 0, 0], "color": "#3b82f6"}
          ]
        },
        "quiz_data": {
          "question_text": "这是一个示例题目，请查看控制台获取更多信息。",
          "options": [
            {"key": "A", "text": "选项 A"},
            {"key": "B", "text": "选项 B"},
            {"key": "C", "text": "选项 C"}
          ],
          "correct_answer": "A",
          "analysis": "这是一个示例解析。"
        }
      }
      resetViewTransform()
      setTimeout(() => { 
        if (!isSpecial2DResource.value) {
          isAutoRotate.value = true
          if (animationId) caf(animationId)
          runAnimate()
        } else {
          drawScene(0)
        }
      }, 120)
    } finally {
      isLoading.value = false
    }
  }, 120)
}

// ============ 生命周期 ============

onMounted(async () => {
  const scope = getCurrentInstance()?.proxy
  await nextTick()
  setTimeout(() => {
    uni.createSelectorQuery().in(scope).select('#threeCanvas').boundingClientRect(res => {
      if (res) { 
        canvasWidth.value = res.width
        canvasHeight.value = res.height 
      }
      ctx = uni.createCanvasContext('threeCanvas', scope)
      if (!isSpecial2DResource.value) {
        isAutoRotate.value = true
        if (animationId) caf(animationId)
        runAnimate()
      } else {
        drawScene(0)
      }
    }).exec()
  }, 150)
  if (props.currentNode) fetchTrainData()
})

onUnmounted(() => { 
  if (animationId) caf(animationId) 
})

watch(() => [props.currentNode?.id, props.currentNode?.resource_id, props.parentNode?.id], 
  () => { fetchTrainData() }, 
  { immediate: true }
)
</script>

<style scoped>
.three-container {
  width: 100%; min-height: 500px;
  display: flex; flex-direction: column; align-items: center;
  background: #f8fafc; padding: 0 12px; box-sizing: border-box; position: relative;
}
.ai-guide {
  width: 100%; background: #fff; padding: 12px; border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.04); margin-bottom: 12px;
  display: flex; gap: 8px;
}
.guide-icon { font-size: 18px; }
.guide-text { font-size: 13px; color: #334155; line-height: 1.5; flex: 1; }

.three-canvas {
  width: 100%;
  height: 270px;
  background: #f8fafc;
  border-radius: 12px;
  position: relative;
  z-index: 0;
  overflow: hidden;
}
.interactive-container {
  width: 100%;
  margin-top: 12px;
  position: relative;
  z-index: 1;
}

.quiz-zone {
  background: #fff; padding: 16px; border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0,0,0,0.04); display: flex; flex-direction: column; gap: 12px;
}
.question-text { font-size: 14px; color: #1e293b; font-weight: bold; line-height: 1.6; }
.options-list { display: flex; flex-direction: column; gap: 8px; }
.option-item {
  display: flex; align-items: center; padding: 12px; background: #f8fafc;
  border: 1px solid #e2e8f0; border-radius: 8px; transition: all 0.2s;
}
.option-key { font-weight: bold; color: #475569; margin-right: 8px; }
.option-val { color: #334155; font-size: 13px; }

.option-item.correct { background: #ecfdf5; border-color: #10b981; }
.option-item.correct .option-key, .option-item.correct .option-val { color: #065f46; font-weight: bold; }
.option-item.wrong { background: #fef2f2; border-color: #ef4444; }
.option-item.wrong .option-key, .option-item.wrong .option-val { color: #991b1b; }

.analysis-box { background: #f0fdf4; border: 1px dashed #10b981; padding: 12px; border-radius: 8px; margin-top: 4px; }
.analysis-title { font-size: 13px; color: #16a34a; font-weight: bold; }
.analysis-text { font-size: 12px; color: #374151; line-height: 1.5; }

.quiz-actions { display: flex; justify-content: center; margin-top: 8px; width: 100%; }
.action-btn {
  width: 100%; height: 40px; line-height: 40px;
  background: linear-gradient(135deg, #3b82f6, #2563eb);
  color: #ffffff; font-size: 13px; font-weight: bold; border-radius: 20px;
  border: none; text-align: center; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.2);
}
.action-btn:active { transform: scale(0.98); opacity: 0.9; }

.sandbox-control-zone { display: flex; flex-direction: column; gap: 12px; }
.shape-tabs { display: flex; flex-wrap: wrap; gap: 6px; background: #f1f5f9; padding: 6px; border-radius: 8px; }
.tab-item { flex: 1 0 30%; text-align: center; font-size: 11px; padding: 8px 0; border-radius: 6px; color: #64748b; }
.tab-item.active { background: #fff; color: #3b82f6; font-weight: bold; }
.sliders-list { background: #fff; padding: 12px; border-radius: 12px; }
.slider-item { margin-bottom: 10px; }
.slider-label { font-size: 12px; color: #475569; }
.param-value { color: #3b82f6; font-weight: bold; }

.formula-card { background: #eff6ff; border: 1px solid #bfdbfe; padding: 12px; border-radius: 10px; }
.formula-title { font-size: 14px; color: #1d4ed8; font-weight: bold; margin-bottom: 4px; }
.formula-line { border-bottom: 1px dashed #bfdbfe; padding: 8px 0; }
.formula-line:last-child { border-bottom: none; }
.formula-raw { font-size: 13px; color: #334155; margin-bottom: 2px; }
.formula-calc { font-size: 14px; font-family: monospace; }
.calc-process { color: #1e40af; }
.calc-result { color: #10b981; font-weight: bold; }

.loading-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; display: flex; align-items: center; justify-content: center; background: rgba(248, 250, 252, 0.95); z-index: 10; }
.loading-text { font-size: 13px; color: #64748b; }
</style>