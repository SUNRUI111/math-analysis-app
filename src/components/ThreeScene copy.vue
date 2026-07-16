<template>
  <view class="three-container">
    <!-- AI 引导语区域 -->
    <view class="ai-guide" v-if="currentQuestion?.ai_guide_text || trainData?.ai_guide_text">
      <text class="guide-icon">💡</text>
      <text class="guide-text">{{ currentQuestion?.ai_guide_text || trainData.ai_guide_text }}</text>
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
        <view class="shape-tabs" v-if="splitShapes.length > 1">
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
        <view class="question-text">{{ currentQuestion.question_text }}</view>
        <view class="options-list">
          <view 
            v-for="item in currentQuestion?.options"
            :key="item.key"
            :class="['option-item', selectedAnswer === item.key ? (item.key === currentQuestion?.quiz_data?.correct_answer ? 'correct' : 'wrong') : '']"
            @tap="selectOption(item.key)"
          >
            <text class="option-key">{{ item.key }}.</text>
            <text class="option-val">{{ item.text }}</text>
          </view>
        </view>
        <view class="analysis-box" v-if="selectedAnswer === currentQuestion?.quiz_data?.correct_answer">
          <text class="analysis-title">💡 解析：</text>
          <text class="analysis-text">{{ currentQuestion?.quiz_data?.analysis || '恭喜你答对了！' }}</text>
        </view>

        <!-- 切换题目的操作按钮区域 -->
        <view class="quiz-actions">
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

const is2DMode = computed(() => trainData.value?.view_mode === '2d')

const props = defineProps({
  currentNode: { type: Object, default: null },
  parentNode: { type: Object, default: null }
})

const isLoading = ref(true)
const trainData = ref(null)

const selectedAnswer = ref('')
const selectedSandboxShape = ref('')
const currentParamValues = ref({})

const canvasWidth = ref(320)
const canvasHeight = ref(280)

let ctx = null
let animationId = null
let rotation = 0

// 单指旋转交互状态
let touchStartX = 0
let touchStartY = 0
let currentRotationX = 20 
let currentRotationY = -25
const isAutoRotate = ref(true)

// 双指缩放与拖动平移状态
const viewScale = ref(1.0)       
let startTouchDistance = 0       
let startScale = 1.0             

const viewOffsetX = ref(0)       
const viewOffsetY = ref(0)       
let lastTouchCenterX = 0         
let lastTouchCenterY = 0         
let isMultiTouch = false         

let fetchSeq = 0
let fetchTimer = null

const currentQuestionIndex = ref(0)
const currentQuestion = computed(() => {
  // 增加对 quiz_data 的显式检查
  if (trainData.value?.quiz_data) return trainData.value.quiz_data;
  if (trainData.value?.questions && trainData.value.questions.length > 0) {
    return trainData.value.questions[currentQuestionIndex.value];
  }
  return null;
});
  
// 沙盒图形切分计算
const splitShapes = computed(() => {
  if (trainData.value?.resource_type !== '3d_sandbox') return []
  
  const shapeMap = {
    'rectangle': { id: 'rectangle_2d', name: '长方形/正方形', base: 'rectangle' },
    'cube':      { id: 'cube_3d',      name: '长方体/正方体', base: 'cube' },
    'circle':    { id: 'circle_2d',    name: '圆形和扇形',   base: 'circle' },
    'sphere':    { id: 'sphere_3d',    name: '球体',         base: 'circle' },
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

// 沙盒滑块计算
const currentSliders = computed(() => {
  if (trainData.value !== '3d_sandbox') {
    // 兼容数代数非标准几何形态的普通滑块导出
    const active = splitShapes.value.find(s => s.id === selectedSandboxShape.value)
    if (!active) {
      const keys = Object.keys(trainData.value?.shape_parameters || {})
      if (keys.length > 0) {
        return trainData.value.shape_parameters[keys[0]].sliders || []
      }
    }
  }
  
  if (trainData.value?.resource_type !== '3d_sandbox') return []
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

// 沙盒实时数学关系公式
const calculatedFormulas = computed(() => {
  if (trainData.value?.resource_type !== '3d_sandbox') return []
  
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
      formulasList.push({ label: '圆的周长', formula: 'C = 2 * π * r', process: `2 × 3.14 × ${r}`, result: (2 * PI * r).toFixed(2), hasPi: true })
      formulasList.push({ label: '圆的面积', formula: 'S = π * r²', process: `3.14 × ${r} × ${r}`, result: (PI * r * r).toFixed(2), hasPi: true })
    } else {
      formulasList.push({ label: '扇形周长', formula: 'C = (a/360) * 2πr + 2r', process: `(${a}/360) × 2 × 3.14 × ${r} + 2 × ${r}`, result: (((a / 360) * 2 * PI * r) + 2 * r).toFixed(2), hasPi: true })
      formulasList.push({ label: '扇形面积', formula: 'S = (a/360) * π * r²', process: `(${a}/360) × 3.14 × ${r} × ${r}`, result: ((a / 360) * PI * r * r).toFixed(2), hasPi: true })
    }
  } else if (active.id === 'sphere_3d') {
    formulasList.push({ label: '球体表面积', formula: 'S = 4 * π * r²', process: `4 × 3.14 × ${r} × ${r}`, result: (4 * PI * r * r).toFixed(2), hasPi: true })
    formulasList.push({ label: '球体体积', formula: 'V = 4/3 * π * r³', process: `4/3 × 3.14 × ${r}³`, result: ((4 / 3) * PI * Math.pow(r, 3)).toFixed(2), hasPi: true })
  } else if (active.id === 'rectangle_2d') {
    formulasList.push({ label: '周长', formula: 'C = 2 * (l + w)', process: `2 × (${w} + ${h})`, result: (2 * (w + h)).toString(), hasPi: false })
    formulasList.push({ label: '面积', formula: 'S = l * w', process: `${w} × ${h}`, result: (w * h).toString(), hasPi: false })
  } else if (active.id === 'cube_3d') {
    formulasList.push({ label: '表面积', formula: 'S = 2 * (l*w + w*h + l*h)', process: `2 × (${w}×${h} + ${h}×${d} + ${w}×${d})`, result: (2 * (w * h + h * d + w * d)).toString(), hasPi: false })
    formulasList.push({ label: '体积', formula: 'V = l * w * h', process: `${w} × ${h} × ${d}`, result: (w * h * d).toString(), hasPi: false })
  } else if (active.id === 'cylinder_3d') {
    formulasList.push({ label: '圆柱表面积', formula: 'S = 2πr² + 2πrh', process: `2×3.14×${r}² + 2×3.14×${r}×${h}`, result: (2 * PI * r * r + 2 * PI * r * h).toFixed(2), hasPi: true })
    formulasList.push({ label: '圆柱体积', formula: 'V = π * r² * h', process: `3.14 × ${r}² × ${h}`, result: (PI * r * r * h).toFixed(2), hasPi: true })
  } else if (active.id === 'cone_3d') {
    const l = Math.sqrt(r * r + h * h)
    formulasList.push({ label: '圆锥表面积', formula: 'S = πr² + πrl (l为母线)', process: `3.14×${r}² + 3.14×${r}×√(${r}²+${h}²)`, result: (PI * r * r + PI * r * l).toFixed(2), hasPi: true })
    formulasList.push({ label: '圆锥体积', formula: 'V = 1/3 * π * r² * h', process: `1/3 × 3.14 × ${r}² × ${h}`, result: ((1 / 3) * PI * r * r * h).toFixed(2), hasPi: true })
  }
  return formulasList
})

const resetViewTransform = () => {
  viewScale.value = 1.0
  viewOffsetX.value = 0
  viewOffsetY.value = 0
}

const fetchTrainData = async () => {
  if (fetchTimer) clearTimeout(fetchTimer)
  fetchTimer = setTimeout(async () => {
    if (!props.currentNode) {
      trainData.value = null
      return
    }
    const mySeq = ++fetchSeq
    if (animationId) { clearTimeout(animationId); animationId = null }
    isAutoRotate.value = false
    if (ctx) { try { ctx.clearRect(0, 0, canvasWidth.value, canvasHeight.value); ctx.draw(true) } catch (e) {} }

    isLoading.value = true
    trainData.value = null
    selectedAnswer.value = ''

    try {
      const parentNodeId = props.parentNode?.id || props.currentNode?.parent_id || props.currentNode?.parentId
      // 👈 核心修改：追加传输顶层 resource_id 以对齐后端
      const response = await uni.request({
        url: 'http://localhost:8000/api/train/start',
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
        // reset to first question when new train data arrives
        currentQuestionIndex.value = 0
        resetViewTransform()
        if (trainData.value.resource_type === '3d_sandbox') {
          if (splitShapes.value.length > 0) {
            selectedSandboxShape.value = splitShapes.value[0].id
          }
          initializeSliders()
        }
        setTimeout(() => { drawScene(); isAutoRotate.value = true; runAnimate() }, 120)
      } else {
        throw new Error('请求错误')
      }
    } catch (error) {
      console.error('API失败，使用Mock数据:', error)
      trainData.value = {
        "resource_type": "3d_interactive_quiz",
        "ai_guide_text": "挑战开始！这里有一个由长方体基座和圆柱形塔楼组成的复合建筑模型。请发挥你的空间想象力，解决下面的实际问题：",
        "three_config": {
            "scene_type": "composite_building",
            "components": [
                {"type": "box", "size": [4, 3, 2], "position": [0, -1, 0], "color": "#a0aec0"},
                {"type": "cylinder", "size": [1, 1, 3], "position": [0, 1.5, 0], "color": "#ed8936"}
            ]
        },
        "quiz_data": {
            "question_text": "我们要给这个建筑的外表面刷上蓝色油漆（与地面接触的底面不刷）。已知长方体基座长6米、宽4米、高3米；圆柱塔楼底面半径1.5米、高5米。求需要粉刷的总面积是多少平方米？（π取3.14，结果保留整数）",
            "options": [
                {"key": "A", "text": "123 平方米"},
                {"key": "B", "text": "144 平方米"},
                {"key": "C", "text": "131 平方米"}
            ],
            "correct_answer": "C",
            "analysis": "解题思路：总面积 = 长方体表面积(扣除底面及与圆柱重合面) + 圆柱侧面积 + 圆柱顶面积。通过 3D 旋转观察可以更清楚地看到被隐藏和重叠的部分。"
        }
      }
      resetViewTransform()
      setTimeout(() => { drawScene(); isAutoRotate.value = true; runAnimate() }, 120)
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
  resetViewTransform()
  drawScene()
}

const getDistance = (t1, t2) => {
  const dx = t1.clientX - t2.clientX
  const dy = t1.clientY - t2.clientY
  return Math.sqrt(dx * dx + dy * dy)
}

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

const drawCubeInstance = (ctx, size, position, color, angleX, angleY) => {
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
    ctx.setFillStyle(hexToRgba(color, 0.6))
    ctx.fill()
    ctx.setStrokeStyle('#1e293b')
    ctx.setLineWidth(1.5)
    ctx.stroke()
  })
}

const drawCylinderInstance = (ctx, radius, height, position, color, angleX, angleY) => {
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
    ctx.setFillStyle(hexToRgba(color, 0.55))
    ctx.fill()
  }

  ctx.beginPath(); ctx.moveTo(pTop[0].x, pTop[0].y)
  for(let i=1; i<segments; i++) ctx.lineTo(pTop[i].x, pTop[i].y)
  ctx.closePath(); ctx.setFillStyle(hexToRgba(color, 0.7)); ctx.fill(); ctx.stroke()

  ctx.beginPath(); ctx.moveTo(pBot[0].x, pBot[0].y)
  for(let i=1; i<segments; i++) ctx.lineTo(pBot[i].x, pBot[i].y)
  ctx.closePath(); ctx.stroke()
}

const drawCircleInstance = (ctx, radius, angleSpan, position, color, angleX, angleY) => {
  const [px, py, pz] = position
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
  ctx.setFillStyle(hexToRgba(color, 0.6)); ctx.fill(); ctx.setStrokeStyle('#1e293b'); ctx.stroke()
}

const drawSphereInstance = (ctx, radius, position, color, angleX, angleY) => {
  const [px, py, pz] = position
  const rings = 8, sectors = 12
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
      ctx.setFillStyle(hexToRgba(color, 0.45)); ctx.fill()
    }
  }
}

const drawConeInstance = (ctx, radius, height, position, color, angleX, angleY) => {
  const [px, py, pz] = position
  const segments = 16, basePts = [], topPt = { x: px, y: height/2 + py, z: pz }
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2
    basePts.push({ x: Math.cos(a)*radius + px, y: -height/2 + py, z: Math.sin(a)*radius + pz })
  }
  const pTop = project(topPt.x, topPt.y, topPt.z, angleX, angleY)
  const pBase = basePts.map(p => project(p.x, p.y, p.z, angleX, angleY))
  for (let i = 0; i < segments; i++) {
    const n = (i + 1) % segments
    ctx.beginPath(); ctx.moveTo(pTop.x, pTop.y); ctx.lineTo(pBase[i].x, pBase[i].y); ctx.lineTo(pBase[n].x, pBase[n].y); ctx.closePath()
    ctx.setFillStyle(hexToRgba(color, 0.55)); ctx.fill()
  }
  ctx.beginPath(); ctx.moveTo(pBase[0].x, pBase[0].y)
  for(let i=1; i<segments; i++) ctx.lineTo(pBase[i].x, pBase[i].y)
  ctx.closePath(); ctx.setStrokeStyle('#1e293b'); ctx.stroke()
}

const drawScene = () => {
  if (!ctx) return
  ctx.clearRect(0, 0, canvasWidth.value, canvasHeight.value)
  ctx.setFillStyle('#f8fafc'); ctx.fillRect(0, 0, canvasWidth.value, canvasHeight.value)

  // 1. 拦截：仅针对“代数基础”中的两个特殊例题强制执行 2D 渲染并直接返回
  if (['RES_NUM_FRACTION_VISUAL', 'RES_NUM_RATIO_BALANCE'].includes(props.currentNode?.resource_id)) {
    if (props.currentNode?.resource_id === 'RES_NUM_FRACTION_VISUAL') {
      const n = Number(currentParamValues.value['n'] || 4)
      const k = Number(currentParamValues.value['k'] || 1)
      const lineLen = 200
      ctx.setStrokeStyle('#334155'); ctx.beginPath(); ctx.moveTo(60, 140); ctx.lineTo(260, 140); ctx.stroke()
      for(let i=0; i<=n; i++) {
        const x = 60 + (i / n) * lineLen
        ctx.beginPath(); ctx.moveTo(x, 135); ctx.lineTo(x, 145); ctx.stroke()
      }
      ctx.setFillStyle('#3b82f6'); ctx.fillRect(60 + (k/n)*lineLen - 5, 130, 10, 20)
    } else if (props.currentNode?.resource_id === 'RES_NUM_RATIO_BALANCE') {
      // 1. 绘制笛卡尔坐标系背景
      ctx.setStrokeStyle('#e2e8f0'); ctx.setLineWidth(1);
      ctx.beginPath();
      ctx.moveTo(canvasWidth.value/2, 0); ctx.lineTo(canvasWidth.value/2, canvasHeight.value); // Y轴
      ctx.moveTo(0, canvasHeight.value/2); ctx.lineTo(canvasWidth.value, canvasHeight.value/2); // X轴
      ctx.stroke();

      // 2. 绘制线性方程 y = kx + b
      const k = Number(currentParamValues.value['k'] || 1)
      const b = Number(currentParamValues.value['b'] || 0)
      ctx.setStrokeStyle('#ef4444'); ctx.setLineWidth(3)
      ctx.beginPath()
      const startX = -100, endX = 100
      // 注意：Canvas 坐标系 Y 轴向下，所以方程运算需反转
      ctx.moveTo(canvasWidth.value/2 + startX, canvasHeight.value/2 - (k * startX + b * 20))
      ctx.lineTo(canvasWidth.value/2 + endX, canvasHeight.value/2 - (k * endX + b * 20))
      ctx.stroke()
    }
    ctx.draw(); return // 命中特殊例题，渲染完毕后直接退出
  }

  // 2. 正常流程：先绘制背景网格
  ctx.setStrokeStyle('#e2e8f0'); ctx.setLineWidth(1)
  for (let i = -5; i <= 5; i++) {
    let p1 = project(-5, -2, i, currentRotationX, currentRotationY + rotation)
    let p2 = project(5, -2, i, currentRotationX, currentRotationY + rotation)
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke()
    let p3 = project(i, -2, -5, currentRotationX, currentRotationY + rotation)
    let p4 = project(i, -2, 5, currentRotationX, currentRotationY + rotation)
    ctx.beginPath(); ctx.moveTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y); ctx.stroke()
  }

  // 3. 正常流程：渲染 3D 练习组件或沙盒模型
  if (!trainData.value) return

  if (trainData.value.resource_type === '3d_interactive_quiz' || trainData.value.quiz_data) {
    const comps = (currentQuestion.value && currentQuestion.value.three_config?.components) || trainData.value.three_config?.components || []
    if (comps.length > 0) {
      comps.forEach(comp => {
        const pos = comp.position || [0, 0, 0]
        const col = comp.color || '#ef4444'

        // 如果是流水问题 (自定义逻辑)
        if (props.currentNode?.resource_id === 'RES_APP_WATER_FLOW') {
          if (comp.type === 'cylinder') {
            // 这里根据 label 或 index 强行修正旋转
            // 进水管 (假设是第一个圆柱) 旋转90度
            const rotationOffset = (comp.label === '进水管' || comp.label === '出水管') ? 90 : 0;
            drawCylinderInstance(ctx, comp.size[0], comp.size[2], pos, col, 
                                currentRotationX, currentRotationY + rotation + rotationOffset);
            return
          }
        }
        if (comp.type === 'box') drawCubeInstance(ctx, comp.size || [2,2,2], pos, col, currentRotationX, currentRotationY + rotation)
        //else if (comp.type === 'cylinder') drawCylinderInstance(ctx, comp.size?.[0] || 1, comp.size?.[2] || 3, pos, col, currentRotationX, currentRotationY + rotation)
        else if (comp.type === 'sphere') drawSphereInstance(ctx, comp.size?.[0] || 1, pos, col, currentRotationX, currentRotationY + rotation)
        else if (comp.type === 'cone') drawConeInstance(ctx, comp.size?.[0] || 1, comp.size?.[1] || 3, pos, col, currentRotationX, currentRotationY + rotation)
      })
    }
  } 
  else if (trainData.value.resource_type === '3d_sandbox') {
    // 👈 针对非几何体沙盒场景（如天平），渲染双盘与基础砝码形态
    if (props.currentNode?.resource_id === 'RES_NUM_RATIO_BALANCE') {
      const w = Number(currentParamValues.value['w'] || 2)
      const h = Number(currentParamValues.value['h'] || 3)
      const d = Number(currentParamValues.value['d'] || 13)
      
      // 绘制天平横梁
      drawCubeInstance(ctx, [4.5, 0.15, 0.2], [0, 0.5, 0], '#64748b', currentRotationX, currentRotationY + rotation)
      // 左托盘支柱与方块组合 (未知数x数由高低排列表示)
      drawCubeInstance(ctx, [1.2, 0.1, 1.2], [-1.8, 0.3, 0], '#ef4444', currentRotationX, currentRotationY + rotation)
      drawCubeInstance(ctx, [0.4, 0.4 * w, 0.4], [-1.8, 0.3 + (0.2 * w), 0], '#3b82f6', currentRotationX, currentRotationY + rotation) 
      // 右托盘与常数块
      drawCubeInstance(ctx, [1.2, 0.1, 1.2], [1.8, 0.3, 0], '#10b981', currentRotationX, currentRotationY + rotation)
      drawCubeInstance(ctx, [0.5, 0.1 * d, 0.5], [1.8, 0.3 + (0.05 * d), 0], '#f59e0b', currentRotationX, currentRotationY + rotation)
    } else {
      const active = splitShapes.value.find(s => s.id === selectedSandboxShape.value)
      if (active) {
        const getVal = (k, d) => (currentParamValues.value[k] !== undefined) ? Number(currentParamValues.value[k]) : d
        if (active.id === 'rectangle_2d') {
          drawCubeInstance(ctx, [getVal('w',3), getVal('h',2), 0.02], [0,0,0], '#3b82f6', currentRotationX, currentRotationY + rotation)
        } else if (active.id === 'cube_3d') {
          drawCubeInstance(ctx, [getVal('w',3), getVal('h',2), getVal('d',2)], [0,0,0], '#2563eb', currentRotationX, currentRotationY + rotation)
        } else if (active.id === 'circle_2d') {
          drawCircleInstance(ctx, getVal('r',2), getVal('a',360), [0,0,0], '#ec4899', currentRotationX, currentRotationY + rotation)
        } else if (active.id === 'sphere_3d') {
          drawSphereInstance(ctx, getVal('r',2), [0,0,0], '#f59e0b', currentRotationX, currentRotationY + rotation)
        } else if (active.id === 'cylinder_3d') {
          drawCylinderInstance(ctx, getVal('r',2), getVal('h',4), [0,0,0], '#10b981', currentRotationX, currentRotationY + rotation)
        } else if (active.id === 'cone_3d') {
          drawConeInstance(ctx, getVal('r',2), getVal('h',4), [0,0,0], '#6366f1', currentRotationX, currentRotationY + rotation)
        }
      }
    }
  }
  ctx.draw()
}

// 补充这个 2D 绘制函数
// 2D 绘图具体实现逻辑
const draw2DContent = () => {
  const activeShape = splitShapes.value.find(s => s.id === selectedSandboxShape.value) || splitShapes.value[0]
  if (!activeShape) return

  const getVal = (k, d) => (currentParamValues.value[k] !== undefined) ? Number(currentParamValues.value[k]) : d
  
  // 居中偏移量
  const centerX = canvasWidth.value / 2
  const centerY = canvasHeight.value / 2

  ctx.beginPath()
  ctx.setStrokeStyle('#1e293b')
  ctx.setLineWidth(2)

  if (activeShape.id === 'rectangle_2d') {
    const w = getVal('w', 3) * 20 // 缩放比例，便于在 2D 视口显示
    const h = getVal('h', 2) * 20
    ctx.strokeRect(centerX - w / 2, centerY - h / 2, w, h)
    ctx.setFillStyle(hexToRgba('#3b82f6', 0.4))
    ctx.fillRect(centerX - w / 2, centerY - h / 2, w, h)
  } 
  else if (activeShape.id === 'circle_2d') {
    const r = getVal('r', 2) * 20
    const a = getVal('a', 360)
    ctx.moveTo(centerX, centerY)
    ctx.arc(centerX, centerY, r, 0, (a * Math.PI) / 180)
    ctx.lineTo(centerX, centerY)
    ctx.setFillStyle(hexToRgba('#ec4899', 0.4))
    ctx.fill()
    ctx.stroke()
  }

  // 绘制尺寸标注文本
  ctx.setFillStyle('#64748b')
  ctx.setFontSize(14)
  ctx.fillText(`${activeShape.name} - 平面预览`, 20, 30)
}

const runAnimate = () => {
  if (!ctx || isLoading.value) return
  if (isAutoRotate.value) {
    rotation += 0.4
    drawScene()
    animationId = setTimeout(runAnimate, 40)
  }
}

const handleTouchStart = (e) => {
  isAutoRotate.value = false
  if (animationId) clearTimeout(animationId)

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
  // --- 核心：2D 模式拦截 (位置：函数最顶端) ---
  if (trainData.value?.view_mode === '2d') {
    // 若 2D 模式下不需要任何交互，直接返回即可
    // 如果需要实现 2D 物体的拖拽，可以在此处理坐标逻辑
    return 
  }

  // --- 原有 3D 手势逻辑 (完整保留) ---
  if (e.touches.length === 1 && !isMultiTouch) {
    const touch = e.touches[0]
    currentRotationY += (touch.clientX - touchStartX) * 0.6
    currentRotationX += (touch.clientY - touchStartY) * 0.6
    touchStartX = touch.clientX
    touchStartY = touch.clientY
    drawScene()
  } 
  else if (e.touches.length >= 2) {
    const t1 = e.touches[0], t2 = e.touches[1]
    const currentDistance = getDistance(t1, t2)
    
    // 缩放逻辑
    if (startTouchDistance > 0) {
      const factor = currentDistance / startTouchDistance
      viewScale.value = Math.max(0.4, Math.min(2.5, startScale * factor))
    }
    
    // 平移逻辑
    const currentCenterX = (t1.clientX + t2.clientX) / 2
    const currentCenterY = (t1.clientY + t2.clientY) / 2
    viewOffsetX.value += (currentCenterX - lastTouchCenterX)
    viewOffsetY.value += (currentCenterY - lastTouchCenterY)
    lastTouchCenterX = currentCenterX
    lastTouchCenterY = currentCenterY
    
    drawScene()
  }
}


const handleTouchEnd = (e) => {
  if (e.touches.length === 0) {
    isMultiTouch = false
    startTouchDistance = 0
    setTimeout(() => { 
      if (!isAutoRotate.value && !isMultiTouch) { 
        isAutoRotate.value = true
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

const onSandboxSliderChange = (e, paramName) => {
  currentParamValues.value[paramName] = e.detail.value
  drawScene()
}

const selectOption = (key) => { selectedAnswer.value = key }

// 切换到下一题（仅在本地 question 列表可用时切换，否则触发重新拉取）
const nextQuestion = async () => {
  if (trainData.value?.questions && trainData.value.questions.length > 0) {
    currentQuestionIndex.value = (currentQuestionIndex.value + 1) % trainData.value.questions.length
    selectedAnswer.value = ''
    await nextTick()
    drawScene()
  } else {
    // 没有本地题目列表则重新拉取服务端数据
    fetchTrainData()
  }
}

const hexToRgba = (hex, alpha) => {
  if (!hex || hex.length !== 7) return `rgba(59, 130, 246, ${alpha})`
  return `rgba(${parseInt(hex.slice(1,3),16)}, ${parseInt(hex.slice(3,5),16)}, ${parseInt(hex.slice(5,7),16)}, ${alpha})`
}

onMounted(async () => {
  const scope = getCurrentInstance()?.proxy
  await nextTick()
  setTimeout(() => {
    uni.createSelectorQuery().in(scope).select('#threeCanvas').boundingClientRect(res => {
      if (res) { canvasWidth.value = res.width; canvasHeight.value = res.height }
      ctx = uni.createCanvasContext('threeCanvas', scope)
      drawScene(); runAnimate()
    }).exec()
  }, 150)
  if (props.currentNode) fetchTrainData()
})

onUnmounted(() => { if (animationId) clearTimeout(animationId) })

watch(() => [props.currentNode?.id, props.parentNode?.id], () => { fetchTrainData() }, { immediate: true })
</script>

<style scoped>
.three-container {
  width: 100%; min-height: 500px;
  display: flex; flex-direction: column; align-items: center;
  background: #f8fafc; padding: 12px; box-sizing: border-box; position: relative;
}
.ai-guide {
  width: 100%; background: #fff; padding: 12px; border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.04); margin-bottom: 12px;
  display: flex; gap: 8px;
}
.guide-icon { font-size: 18px; }
.guide-text { font-size: 13px; color: #334155; line-height: 1.5; flex: 1; }

.three-canvas { width: 100%; height: 270px; background: #f8fafc; border-radius: 12px; }
.interactive-container { width: 100%; margin-top: 12px; }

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