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
    
    <!-- 动态交互控制区 -->
    <view class="interactive-container" v-if="trainData">
      
      <!-- 1. 沙盒感知模式控制区 (3d_sandbox) -->
      <view v-if="trainData.resource_type === '3d_sandbox'" class="sandbox-control-zone">
        <!-- 图形切换 Tab -->
        <view class="shape-tabs">
          <view 
            v-for="shape in splitShapes" 
            :key="shape.id"
            :class="['tab-item', selectedSandboxShape === shape.id ? 'active' : '']"
            @tap="switchSandboxShape(shape.id)"
          >
            {{ shape.name }}
          </view>
        </view>
        
        <!-- 动态多滑块 -->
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

        <!-- 实时公式显示与计算结果 -->
        <view class="formula-card" v-if="calculatedFormulas && calculatedFormulas.length > 0">
          <view class="formula-title">📐 实时几何公式与计算：</view>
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

      <!-- 2. 标准例题交互模式控制区 -->
      <view v-else-if="trainData.interactive_data">
        <!-- 模式 1: 单一滑块交互 -->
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

        <!-- 模式 2: 按钮触发动画 -->
        <view v-if="trainData.interactive_data.mode === 'button_trigger'" class="button-trigger-zone">
          <button class="action-btn" @tap="triggerActionAnimation">开始随机投掷模拟</button>
        </view>

        <!-- 选择题答题卡区域 -->
        <view class="quiz-zone" v-if="trainData.quiz_data || trainData.interactive_data.question_text">
          <view class="question-text">
            {{ trainData.quiz_data?.question_text || trainData.interactive_data.question_text }}
          </view>
          <view class="options-list">
            <view 
              v-for="item in (trainData.quiz_data?.options || trainData.interactive_data.options)" 
              :key="item.key"
              :class="['option-item', selectedAnswer === item.key ? (item.key === (trainData.quiz_data?.correct_answer || trainData.interactive_data.correct_answer) ? 'correct' : 'wrong') : '']"
              @tap="selectOption(item.key)"
            >
              <text class="option-key">{{ item.key }}.</text>
              <text class="option-val">{{ item.text }}</text>
            </view>
          </view>
          <view class="analysis-box" v-if="selectedAnswer === (trainData.quiz_data?.correct_answer || trainData.interactive_data.correct_answer)">
            <text class="analysis-title">💡 解析：</text>
            <text class="analysis-text">{{ trainData.quiz_data?.analysis || '空间感太棒了！' }}</text>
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
import { ref, onMounted, onUnmounted, watch, getCurrentInstance, nextTick, computed } from 'vue'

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

const currentSliderValue = ref(0)
const selectedAnswer = ref('')
const isTriggered = ref(false)

const selectedSandboxShape = ref('')
const currentParamValues = ref({})

const canvasWidth = ref(320)
const canvasHeight = ref(280)

let ctx = null
let animationId = null
let rotation = 0
let touchStartX = 0
let touchStartY = 0
let currentRotationX = 20 
let currentRotationY = -25
const isAutoRotate = ref(true)
let fetchSeq = 0
let fetchTimer = null
  
// 从根本上解决：扁平化映射，后端给什么，前端就精准对应渲染什么，绝不多生漏掉
const splitShapes = computed(() => {
  // 定义标准图形映射表 (ID、中文名、对应底层的渲染基类)
  const shapeMap = {
    'rectangle': { id: 'rectangle_2d', name: '长方形/正方形', base: 'rectangle' },
    'cube':      { id: 'cube_3d',      name: '长方体/正方体', base: 'cube' },
    'circle':    { id: 'circle_2d',    name: '圆形和扇形',   base: 'circle' },
    'sphere':    { id: 'sphere_3d',    name: '球体',         base: 'circle' },
    'cylinder':  { id: 'cylinder_3d',  name: '圆柱',         base: 'cylinder' },
    'cone':      { id: 'cone_3d',      name: '圆锥',         base: 'cylinder' }
  }

  // 默认兜底显示全部 6 种
  const defaultList = Object.values(shapeMap)

  if (!trainData.value?.sandbox_config?.available_shapes) {
    return defaultList
  }

  const originalShapes = trainData.value.sandbox_config.available_shapes
  const list = []

  originalShapes.forEach(shape => {
    if (shapeMap[shape]) {
      // 命中标准图形，直接按配置输出
      list.push(shapeMap[shape])
    } else {
      // 容错：防止后端以后返回了自定义的奇怪图形
      list.push({ id: shape, name: shape, base: shape })
    }
  })

  return list
})

// 动态提取滑块配置并进行深度容错校验
const currentSliders = computed(() => {
  const active = splitShapes.value.find(s => s.id === selectedSandboxShape.value)
  if (!active) return []
  
  const baseShape = active.base
  let sliders = []
  
  if (trainData.value?.shape_parameters?.[baseShape]?.sliders) {
    sliders = JSON.parse(JSON.stringify(trainData.value.shape_parameters[baseShape].sliders))
  } else {
    // 本地多端兜底数据集，防止后端未返回滑块
    if (baseShape === 'circle') {
      sliders = [{ param: 'r', label: '半径 (r)', min: 1, max: 4, default: 2 }]
    } else if (baseShape === 'rectangle') {
      sliders = [
        { param: 'w', label: '长度 (l)', min: 1, max: 5, default: 3 },
        { param: 'h', label: '宽度 (w)', min: 1, max: 5, default: 2 }
      ]
    } else if (baseShape === 'cube') {
      sliders = [
        { param: 'w', label: '长度 (l)', min: 1, max: 5, default: 3 },
        { param: 'h', label: '宽度 (w)', min: 1, max: 5, default: 2 },
        { param: 'd', label: '高度 (h)', min: 1, max: 5, default: 2 }
      ]
    } else if (baseShape === 'cylinder') {
      sliders = [
        { param: 'r', label: '半径 (r)', min: 1, max: 4, default: 2 },
        { param: 'h', label: '高度 (h)', min: 1, max: 6, default: 4 }
      ]
    }
  }
  
  if (active.id === 'circle_2d') {
    const hasAngle = sliders.some(s => s.param === 'a')
    if (!hasAngle) {
      sliders.push({ param: 'a', label: '角度 (a)', min: 0, max: 360, default: 360 })
    }
  }
  
  return sliders
})

// 实时几何公式计算器（支持等号判定、平方根完美显示、实时代入计算）
const calculatedFormulas = computed(() => {
  const active = splitShapes.value.find(s => s.id === selectedSandboxShape.value)
  if (!active) return []

  // 严格非空与数值解析，确保公式计算绝不输出 NaN
  const getSafeNum = (key, def) => {
    const val = currentParamValues.value[key]
    return (val !== undefined && val !== null && !isNaN(Number(val))) ? Number(val) : def
  }

  const r = getSafeNum('r', 2)
  const h = getSafeNum('h', 3)
  const w = getSafeNum('w', 3)
  const d = getSafeNum('d', 2)
  const a = getSafeNum('a', 360)
  
  const PI = Math.PI
  const formulasList = []

  // A. 圆形和扇形 (涉及圆周率 -> 约等于)
  if (active.id === 'circle_2d') {
    if (a >= 360) {
      const perimeterVal = 2 * PI * r
      const areaVal = PI * r * r
      formulasList.push({
        label: '圆的周长',
        formula: 'C = 2 * π * r',
        process: `2 × 3.14 × ${r}`,
        result: perimeterVal.toFixed(2),
        hasPi: true
      })
      formulasList.push({
        label: '圆的面积',
        formula: 'S = π * r²',
        process: `3.14 × ${r} × ${r}`,
        result: areaVal.toFixed(2),
        hasPi: true
      })
    } else {
      const arcLength = (a / 360) * 2 * PI * r
      const perimeterVal = arcLength + 2 * r
      const areaVal = (a / 360) * PI * r * r
      formulasList.push({
        label: '扇形周长',
        formula: 'C = (a/360) * 2πr + 2r',
        process: `(${a}/360) × 2 × 3.14 × ${r} + 2 × ${r}`,
        result: perimeterVal.toFixed(2),
        hasPi: true
      })
      formulasList.push({
        label: '扇形面积',
        formula: 'S = (a/360) * π * r²',
        process: `(${a}/360) × 3.14 × ${r} × ${r}`,
        result: areaVal.toFixed(2),
        hasPi: true
      })
    }
  }
  // B. 球体 (涉及圆周率 -> 约等于)
  else if (active.id === 'sphere_3d') {
    const areaVal = 4 * PI * r * r
    const volumeVal = (4 / 3) * PI * Math.pow(r, 3)
    formulasList.push({
      label: '球体表面积',
      formula: 'S = 4 * π * r²',
      process: `4 × 3.14 × ${r} × ${r}`,
      result: areaVal.toFixed(2),
      hasPi: true
    })
    formulasList.push({
      label: '球体体积',
      formula: 'V = 4/3 * π * r³',
      process: `4/3 × 3.14 × ${r}³`,
      result: volumeVal.toFixed(2),
      hasPi: true
    })
  }
  // C. 长方形/正方形 (不含圆周率 -> 精确等号)
  else if (active.id === 'rectangle_2d') {
    const perimeterVal = 2 * (w + h)
    const areaVal = w * h
    formulasList.push({
      label: '周长',
      formula: 'C = 2 * (l + w)',
      process: `2 × (${w} + ${h})`,
      result: perimeterVal.toString(),
      hasPi: false
    })
    formulasList.push({
      label: '面积',
      formula: 'S = l * w',
      process: `${w} × ${h}`,
      result: areaVal.toString(),
      hasPi: false
    })
  }
  // D. 长方体/正方体 (不含圆周率 -> 精确等号)
  else if (active.id === 'cube_3d') {
    const surfaceVal = 2 * (w * h + h * d + w * d)
    const volumeVal = w * h * d
    formulasList.push({
      label: '表面积',
      formula: 'S = 2 * (l*w + w*h + l*h)',
      process: `2 × (${w}×${h} + ${h}×${d} + ${w}×${d})`,
      result: surfaceVal.toString(),
      hasPi: false
    })
    formulasList.push({
      label: '体积',
      formula: 'V = l * w * h',
      process: `${w} × ${h} × ${d}`,
      result: volumeVal.toString(),
      hasPi: false
    })
  }
  // E. 圆柱 (涉及圆周率 -> 约等于)
  else if (active.id === 'cylinder_3d') {
    const sBase = PI * r * r
    const sSide = 2 * PI * r * h
    const areaVal = 2 * sBase + sSide
    const volumeVal = sBase * h
    formulasList.push({
      label: '圆柱表面积',
      formula: 'S = 2πr² + 2πrh',
      process: `2×3.14×${r}² + 2×3.14×${r}×${h}`,
      result: areaVal.toFixed(2),
      hasPi: true
    })
    formulasList.push({
      label: '圆柱体积',
      formula: 'V = π * r² * h',
      process: `3.14 × ${r}² × ${h}`,
      result: volumeVal.toFixed(2),
      hasPi: true
    })
  }
  // F. 圆锥 (涉及圆周率 -> 约等于，使用兼容性极好的 sqrt 字符展示)
  else if (active.id === 'cone_3d') {
    const l = Math.sqrt(r * r + h * h) 
    const sBase = PI * r * r
    const sSide = PI * r * l
    const areaVal = sBase + sSide
    const volumeVal = (1 / 3) * PI * r * r * h
    formulasList.push({
      label: '圆锥表面积',
      formula: 'S = πr² + πrl (l为母线)',
      process: `3.14×${r}² + 3.14×${r}×√(${r}²+${h}²)`,
      result: areaVal.toFixed(2),
      hasPi: true
    })
    formulasList.push({
      label: '圆锥体积',
      formula: 'V = 1/3 * π * r² * h',
      process: `1/3 × 3.14 × ${r}² × ${h}`,
      result: volumeVal.toFixed(2),
      hasPi: true
    })
  }

  return formulasList
})

const fetchTrainData = async () => {
  if (fetchTimer) clearTimeout(fetchTimer)
  fetchTimer = setTimeout(async () => {
    if (!props.currentNode) {
      trainData.value = null
      return
    }

    const mySeq = ++fetchSeq

    if (animationId) {
      clearTimeout(animationId)
      animationId = null
    }
    isAutoRotate.value = false
    if (ctx) {
      try {
        ctx.clearRect(0, 0, canvasWidth.value, canvasHeight.value)
        ctx.draw(true)
      } catch (e) {}
    }

    isLoading.value = true
    trainData.value = null
    selectedAnswer.value = ''
    isTriggered.value = false

    try {
      const parentNodeId = props.parentNode?.id || props.currentNode?.parent_id || props.currentNode?.parentId
      const response = await uni.request({
        url: 'http://localhost:8000/api/train/start',
        method: 'POST',
        timeout: 5000,
        data: {
          parent_node_id: parentNodeId,
          leaf_node_id: props.currentNode.id,
          leaf_node_name: props.currentNode.name
        },
        header: { 'Content-Type': 'application/json' }
      })

      if (mySeq !== fetchSeq) return

      if (response && response.statusCode === 200) {
        let payload = response.data || {}
        if (payload.status === "success") {
          const { status, resource_id, ...rest } = payload
          payload = rest
          if (resource_id) payload.resource_id = resource_id
        }
        trainData.value = payload

        if (splitShapes.value.length > 0) {
          selectedSandboxShape.value = splitShapes.value[0].id
        }
        
        initializeSliders()

        const mode = trainData.value?.interactive_data?.mode
        if (mode === 'slider_scale_y' && trainData.value.three_config?.height) {
          currentSliderValue.value = trainData.value.three_config.height
        } else if (['slider_fold', 'slider_cut'].includes(mode)) {
          currentSliderValue.value = trainData.value.interactive_data.slider_min || 0
        }

        setTimeout(() => {
          drawScene()
          isAutoRotate.value = true
          runAnimate()
        }, 120)
      } else {
        throw new Error('训练启动请求失败')
      }
    } catch (error) {
      console.error('无法连通API服务，启动离线教学沙盒方案:', error)
      trainData.value = { resource_type: '3d_sandbox' }
      if (splitShapes.value.length > 0) {
        selectedSandboxShape.value = splitShapes.value[0].id
      }
      initializeSliders()
      setTimeout(() => {
        drawScene()
        isAutoRotate.value = true
        runAnimate()
      }, 120)
    } finally {
      isLoading.value = false
    }
  }, 120)
}

const initializeSliders = () => {
  currentParamValues.value = {}
  currentSliders.value.forEach(item => {
    currentParamValues.value[item.param] = item.default ?? item.min ?? 1
  })
}

const switchSandboxShape = (shapeId) => {
  selectedSandboxShape.value = shapeId
  initializeSliders()
  drawScene()
}

// 3D 投影计算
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
  const z2 = -x * sinY + z1 * cosY
  
  const fov = 300
  const distance = 8
  const scale = (fov / (distance + z2)) * 0.95
  
  return {
    x: canvasWidth.value / 2 + x1 * scale,
    y: canvasHeight.value / 2 - y1 * scale
  }
}

const drawGrid = (ctx) => {
  ctx.setStrokeStyle('#e8ecf3')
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

const applyEdgeStyle = (ctx, defaultColor = '#1a202c') => {
  const edgeConfig = trainData.value?.render_config?.edge_style
  if (edgeConfig) {
    ctx.setStrokeStyle(edgeConfig.color || defaultColor)
    ctx.setLineWidth(edgeConfig.linewidth || 3)
  } else {
    ctx.setStrokeStyle(defaultColor)
    ctx.setLineWidth(2)
  }
}

// 绘制平面圆（支持扇形裁剪）
const drawFlatCircle = (ctx, radius, angleLimit, color, angleX, angleY) => {
  const segments = 60
  const points = []
  const centerPt = project(0, 0, 0, angleX, angleY)
  
  for (let i = 0; i <= segments; i++) {
    const currentAngleRad = ((i / segments) * angleLimit * Math.PI) / 180
    points.push({
      x: Math.cos(currentAngleRad) * radius,
      y: 0,
      z: Math.sin(currentAngleRad) * radius
    })
  }
  
  const projected = points.map(p => project(p.x, p.y, p.z, angleX, angleY))
  
  ctx.beginPath()
  if (angleLimit < 360) {
    ctx.moveTo(centerPt.x, centerPt.y)
  } else {
    ctx.moveTo(projected[0].x, projected[0].y)
  }
  
  for (let i = 0; i <= segments; i++) {
    ctx.lineTo(projected[i].x, projected[i].y)
  }
  
  if (angleLimit < 360) {
    ctx.lineTo(centerPt.x, centerPt.y)
  }
  ctx.closePath()
  
  ctx.setFillStyle(hexToRgba(color, 0.45))
  ctx.fill()
  applyEdgeStyle(ctx, '#5b21b6')
  ctx.stroke()
}

// 绘制立体球体
const drawSphere = (ctx, config, angleX, angleY) => {
  const radius = Number(config.radius || 2)
  const color = config.color || '#8b5cf6'
  const posX = (config.position && config.position[0]) || 0
  const posY = (config.position && config.position[1]) || 0
  const posZ = (config.position && config.position[2]) || 0

  const rings = 8
  const sectors = 12

  for (let i = 0; i <= rings; i++) {
    const theta = (i * Math.PI) / rings
    const sinTheta = Math.sin(theta)
    const cosTheta = Math.cos(theta)

    ctx.beginPath()
    for (let j = 0; j <= sectors; j++) {
      const phi = (j * Math.PI * 2) / sectors
      const x = Math.cos(phi) * sinTheta * radius + posX
      const y = cosTheta * radius + posY
      const z = Math.sin(phi) * sinTheta * radius + posZ
      
      const pt = project(x, y, z, angleX, angleY)
      if (j === 0) ctx.moveTo(pt.x, pt.y)
      else ctx.lineTo(pt.x, pt.y)
    }
    ctx.setStrokeStyle(hexToRgba(color, 0.45))
    ctx.setLineWidth(1)
    ctx.stroke()
  }

  const center = project(posX, posY, posZ, angleX, angleY)
  const fov = 300
  const distance = 8
  const projScale = (fov / (distance + posZ)) * 0.95
  const pixelRadius = radius * projScale

  ctx.beginPath()
  ctx.arc(center.x, center.y, pixelRadius, 0, Math.PI * 2)
  ctx.setFillStyle(hexToRgba(color, 0.2))
  ctx.fill()
  applyEdgeStyle(ctx, '#5b21b6')
  ctx.stroke()
}

// 绘制圆柱
const drawCylinder = (ctx, config, angleX, angleY) => {
  const radiusTop = Number(config.radiusTop || config.radius || 3)
  const radiusBottom = Number(config.radiusBottom || config.radius || 3)
  const cylHeight = Number(config.height || 6)
  const segments = config.radialSegments || 24
  const color = config.color || '#4CAF50'
  const posX = (config.position && config.position[0]) || 0
  const posY = (config.position && config.position[1]) || 0
  const posZ = (config.position && config.position[2]) || 0

  const topPoints = []
  const bottomPoints = []

  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    topPoints.push({
      x: Math.cos(angle) * radiusTop + posX,
      y: cylHeight / 2 + posY,
      z: Math.sin(angle) * radiusTop + posZ
    })
    bottomPoints.push({
      x: Math.cos(angle) * radiusBottom + posX,
      y: -cylHeight / 2 + posY,
      z: Math.sin(angle) * radiusBottom + posZ
    })
  }

  const projectedTop = topPoints.map(p => project(p.x, p.y, p.z, angleX, angleY))
  const projectedBottom = bottomPoints.map(p => project(p.x, p.y, p.z, angleX, angleY))

  for (let i = 0; i < segments; i++) {
    const nextIdx = (i + 1) % segments
    const avgZ = (topPoints[i].z + topPoints[nextIdx].z) / 2
    const shade = 0.5 + (avgZ / (radiusTop || 1)) * 0.35

    ctx.beginPath()
    ctx.moveTo(projectedTop[i].x, projectedTop[i].y)
    ctx.lineTo(projectedTop[nextIdx].x, projectedTop[nextIdx].y)
    ctx.lineTo(projectedBottom[nextIdx].x, projectedBottom[nextIdx].y)
    ctx.lineTo(projectedBottom[i].x, projectedBottom[i].y)
    ctx.closePath()

    ctx.setFillStyle(hexToRgba(color, shade))
    ctx.fill()
    ctx.setStrokeStyle(hexToRgba(color, 0.3))
    ctx.setLineWidth(1)
    ctx.stroke()
  }

  // 顶面
  ctx.beginPath()
  ctx.moveTo(projectedTop[0].x, projectedTop[0].y)
  for (let i = 1; i < segments; i++) ctx.lineTo(projectedTop[i].x, projectedTop[i].y)
  ctx.closePath()
  ctx.setFillStyle(hexToRgba(color, 0.8))
  ctx.fill()
  applyEdgeStyle(ctx, '#0f5132')
  ctx.stroke()

  // 底面
  ctx.beginPath()
  ctx.moveTo(projectedBottom[0].x, projectedBottom[0].y)
  for (let i = 1; i < segments; i++) ctx.lineTo(projectedBottom[i].x, projectedBottom[i].y)
  ctx.closePath()
  applyEdgeStyle(ctx, '#0f5132')
  ctx.stroke()
}

// 绘制圆锥
const drawCone = (ctx, config, angleX, angleY) => {
  const radius = Number(config.radius || 2)
  const coneHeight = Number(config.height || 4.5)
  const segments = 24
  const color = config.color || '#10b981'
  
  const bottomPoints = []
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    bottomPoints.push({
      x: Math.cos(angle) * radius,
      y: -coneHeight / 2,
      z: Math.sin(angle) * radius
    })
  }
  
  const apex = project(0, coneHeight / 2, 0, angleX, angleY)
  const projectedBottom = bottomPoints.map(p => project(p.x, p.y, p.z, angleX, angleY))
  
  for (let i = 0; i < segments; i++) {
    const nextIdx = (i + 1) % segments
    const avgZ = (bottomPoints[i].z + bottomPoints[nextIdx].z) / 2
    const shade = 0.5 + (avgZ / radius) * 0.35
    
    ctx.beginPath()
    ctx.moveTo(apex.x, apex.y)
    ctx.lineTo(projectedBottom[i].x, projectedBottom[i].y)
    ctx.lineTo(projectedBottom[nextIdx].x, projectedBottom[nextIdx].y)
    ctx.closePath()
    
    ctx.setFillStyle(hexToRgba(color, shade))
    ctx.fill()
    ctx.setStrokeStyle(hexToRgba(color, 0.2))
    ctx.setLineWidth(1)
    ctx.stroke()
  }
  
  // 底面
  ctx.beginPath()
  ctx.moveTo(projectedBottom[0].x, projectedBottom[0].y)
  for (let i = 1; i < segments; i++) ctx.lineTo(projectedBottom[i].x, projectedBottom[i].y)
  ctx.closePath()
  ctx.setFillStyle(hexToRgba(color, 0.8))
  ctx.fill()
  applyEdgeStyle(ctx, '#0f5132')
  ctx.stroke()
}

// 绘制长方体与长方形（深度加强：强力容错，彻底解决 NaN 导致的不渲染问题）
const drawCube = (ctx, config, angleX, angleY) => {
  const sizeParam = config.size || [2, 2, 2]
  const size = Array.isArray(sizeParam) ? sizeParam : [sizeParam, sizeParam, sizeParam]
  const color = config.color || '#3b82f6'
  const posX = (config.position && config.position[0]) || 0
  const posY = (config.position && config.position[1]) || 0
  const posZ = (config.position && config.position[2]) || 0
  
  // 强力排查 NaN：如果转换出来是非数，立刻强制重置为默认值
  const parseVal = (v, fallback) => {
    const n = Number(v)
    return (isNaN(n) || n === 0) ? fallback : n
  }

  const halfX = parseVal(size[0], 3) / 2
  const halfY = parseVal(size[1], 2) / 2
  const halfZ = parseVal(size[2], 2) / 2
  
  const vertices = [
    [-halfX,-halfY,-halfZ], [halfX,-halfY,-halfZ], [halfX,halfY,-halfZ], [-halfX,halfY,-halfZ],
    [-halfX,-halfY,halfZ], [halfX,-halfY,halfZ], [halfX,halfY,halfZ], [-halfX,halfY,halfZ]
  ].map(v => ({ x: v[0] + posX, y: v[1] + posY, z: v[2] + posZ }))
  
  const faces = [
    [0,1,2,3], // 后
    [1,5,6,2], // 右
    [5,4,7,6], // 前
    [4,0,3,7], // 左
    [3,2,6,7], // 上
    [0,4,5,1]  // 下
  ]
  
  const projected = vertices.map(v => project(v.x, v.y, v.z, angleX, angleY))
  
  faces.forEach((face) => {
    const points = face.map(i => projected[i])
    let avgZ = 0
    face.forEach(i => { avgZ += vertices[i].z })
    avgZ /= face.length
    
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i++) { 
      ctx.lineTo(points[i].x, points[i].y) 
    }
    ctx.closePath()
    
    const alpha = 0.55 + (avgZ / (Math.max(halfZ, 1) * 4)) * 0.25
    ctx.setFillStyle(hexToRgba(color, alpha))
    ctx.fill()
    applyEdgeStyle(ctx, '#1e3a8a')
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
  // 严格防空防御：如果没有拿到 ctx，立刻拦截不执行，防止底层抛错挂起导致整个 Vue 被阻塞
  if (!ctx) return
  
  ctx.clearRect(0, 0, canvasWidth.value, canvasHeight.value)
  ctx.setFillStyle('#f8fafc')
  ctx.fillRect(0, 0, canvasWidth.value, canvasHeight.value)
  
  drawGrid(ctx)
  
  if (trainData.value) {
    const resourceType = trainData.value.resource_type || ''
    
    if (resourceType === '3d_sandbox') {
      const active = splitShapes.value.find(s => s.id === selectedSandboxShape.value)
      
      // 双级别参数查找和硬兜底，完全保证长方形与长方体由于命名不统一导致图像黑屏/空白的问题
      const getParam = (names, dflt) => {
        for (let name of names) {
          const val = currentParamValues.value[name]
          if (val !== undefined && val !== null && !isNaN(Number(val))) {
            return Number(val)
          }
        }
        return dflt
      }

      if (active) {
        // A. 长方形/正方形 (2D)
        if (active.id === 'rectangle_2d') {
          const w = getParam(['w', 'l'], 3)
          const h = getParam(['h', 'w'], 2)
          drawCube(ctx, { size: [w, h, 0.01], color: '#3b82f6' }, currentRotationX, currentRotationY + rotation)
        }
        // B. 长方体/正方体 (3D)
        else if (active.id === 'cube_3d') {
          const w = getParam(['w', 'l'], 3)
          const h = getParam(['h', 'w'], 2)
          const d = getParam(['d', 'h'], 2)
          drawCube(ctx, { size: [w, h, d], color: '#2563eb' }, currentRotationX, currentRotationY + rotation)
        }
        // C. 圆形和扇形
        else if (active.id === 'circle_2d') {
          const r = getParam(['r'], 2)
          const a = getParam(['a'], 360)
          drawFlatCircle(ctx, r, a, '#8b5cf6', currentRotationX, currentRotationY + rotation)
        }
        // D. 立体球体
        else if (active.id === 'sphere_3d') {
          const r = getParam(['r'], 2)
          drawSphere(ctx, { radius: r, color: '#6d28d9' }, currentRotationX, currentRotationY + rotation)
        }
        // E. 圆柱
        else if (active.id === 'cylinder_3d') {
          const r = getParam(['r'], 2)
          const h = getParam(['h'], 4)
          drawCylinder(ctx, { radiusTop: r, radiusBottom: r, height: h, color: '#10b981' }, currentRotationX, currentRotationY + rotation)
        }
        // F. 圆锥
        else if (active.id === 'cone_3d') {
          const r = getParam(['r'], 2)
          const h = getParam(['h'], 4)
          drawCone(ctx, { radius: r, height: h, color: '#059669' }, currentRotationX, currentRotationY + rotation)
        }
      }
    } else {
      drawCube(ctx, { size: [2.5, 2.5, 2.5], color: '#3b82f6' }, currentRotationX, currentRotationY + rotation)
    }
  } else {
    drawCube(ctx, { size: [2.5, 2.5, 2.5], color: '#3b82f6' }, currentRotationX, currentRotationY + rotation)
  }
  ctx.draw()
}

const runAnimate = () => {
  if (!ctx || isLoading.value) return
  if (isAutoRotate.value) {
    rotation += 0.35
    drawScene()
    animationId = setTimeout(runAnimate, 40)
  }
}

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
  
  currentRotationY += deltaX * 0.5
  currentRotationX += deltaY * 0.5
  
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
  }, 800)
}

const onSliderChange = (e) => {
  currentSliderValue.value = e.detail.value
  drawScene()
}

const onSandboxSliderChange = (e, paramName) => {
  currentParamValues.value[paramName] = e.detail.value
  drawScene()
}

const selectOption = (key) => {
  selectedAnswer.value = key
}

// 核心时序修复
onMounted(async () => {
  const instance = getCurrentInstance()
  const scope = instance?.proxy
  
  // 1. 确保 Vue 响应式 DOM 树和虚拟 DOM 更新完毕
  await nextTick()
  
  // 2. 增加延时。针对微信小程序/Uni-App底层视图渲染，
  // 延时 150ms 后再去执行 Selector 查询，确保 canvas 节点已经在原生渲染层就绪
  setTimeout(() => {
    uni.createSelectorQuery()
      .in(scope)
      .select('#threeCanvas')
      .boundingClientRect(res => {
        if (res) {
          canvasWidth.value = res.width
          canvasHeight.value = res.height
        }
        // 3. 获取 Canvas 上下文
        ctx = uni.createCanvasContext('threeCanvas', scope)
        
        // 4. 正式初始化图像
        drawScene()
        runAnimate()
      }).exec()
  }, 150)
  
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
  min-height: 480px;
  display: flex;
  flex-direction: column;
  align-items: center;
  background: #f8fafc;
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
  background: #f8fafc;
  border-radius: 12px;
}

.interactive-container {
  width: 100%;
  margin-top: 12px;
}

.sandbox-control-zone {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.shape-tabs {
  display: flex;
  flex-wrap: wrap; 
  gap: 6px;
  justify-content: space-around;
  background: #f1f5f9;
  padding: 6px;
  border-radius: 8px;
}

.tab-item {
  flex: 1 0 30%; 
  text-align: center;
  font-size: 11px;
  padding: 8px 0;
  border-radius: 6px;
  color: #64748b;
  transition: all 0.2s;
  white-space: nowrap;
}

.tab-item.active {
  background: #fff;
  color: #3b82f6;
  font-weight: bold;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.sliders-list {
  background: #fff;
  padding: 12px;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.slider-item {
  margin-bottom: 10px;
}
.slider-item:last-child {
  margin-bottom: 0;
}

.slider-label {
  font-size: 12px;
  color: #475569;
  margin-bottom: 4px;
}
.param-value {
  color: #3b82f6;
  font-weight: bold;
  font-size: 13px;
}

.formula-card {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  padding: 12px;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.formula-title {
  font-size: 12px;
  color: #1d4ed8;
  font-weight: bold;
}
.formula-line {
  border-bottom: 1px dashed #bfdbfe;
  padding-bottom: 6px;
}
.formula-line:last-child {
  border-bottom: none;
  padding-bottom: 0;
}
.formula-raw {
  font-size: 12px;
  color: #475569;
}
.formula-calc {
  font-size: 13px;
  font-family: monospace;
  margin-top: 2px;
}
.calc-process {
  color: #1e40af;
}
.calc-result {
  color: #10b981;
  font-weight: bold;
}

.target-tip { color: #3b82f6; font-weight: bold; }

.loading-overlay {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  display: flex; align-items: center; justify-content: center;
  background: rgba(248, 250, 252, 0.95);
  z-index: 10;
}
.loading-text { font-size: 13px; color: #64748b; }
</style>