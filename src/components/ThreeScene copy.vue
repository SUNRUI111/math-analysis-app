<template>
  <view class="three-container">
    <view class="ai-guide" v-if="trainData?.ai_guide_text">
      <text class="guide-icon">💡</text>
      <text class="guide-text">{{ trainData.ai_guide_text }}</text>
    </view>
    
    <canvas 
      canvas-id="threeCanvas"
      id="threeCanvas"
      class="three-canvas"
      @touchstart="handleTouchStart"
      @touchmove="handleTouchMove"
      @touchend="handleTouchEnd"
      @touchcancel="handleTouchEnd"
    ></canvas>
    
    <view class="slider-container" v-if="trainData?.interactive_data">
      <view class="slider-label">高度: {{ currentHeight }} → {{ trainData.interactive_data.target_height }}</view>
      <slider 
        :min="trainData.interactive_data.slider_min"
        :max="trainData.interactive_data.slider_max"
        :value="currentHeight"
        @change="onSliderChange"
        activeColor="#4a90e2"
        backgroundColor="#e2e8f0"
        block-size="20"
      />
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
const currentHeight = ref(8)

let ctx = null
let animationId = null
let rotation = 0
let touchStartX = 0
let touchStartY = 0
let currentRotationX = 0
let currentRotationY = 0
let isAnimating = false
const isAutoRotate = ref(false)

const fetchTrainData = async () => {
  if (!props.currentNode) return
  
  isLoading.value = true
  
  try {
    const response = await uni.request({
      url: 'http://localhost:8000/api/train/tree',
      method: 'POST',
      data: {
        parent_node_id: props.parentNode?.id || 'branch_spatial_geometry',
        leaf_node_id: props.currentNode.id,
        leaf_node_name: props.currentNode.name
      },
      header: { 'Content-Type': 'application/json' }
    })
    
    if (response.statusCode === 200) {
      trainData.value = response.data
      console.log('3D训练数据获取成功:', trainData.value)
      
      if (trainData.value.three_config?.height) {
        currentHeight.value = trainData.value.three_config.height
      }
      
      setTimeout(() => {
        drawScene()
      }, 100)
    }
  } catch (error) {
    console.error('请求3D训练接口失败:', error)
  } finally {
    isLoading.value = false
  }
}

const project = (x, y, z, angleX, angleY, width, height) => {
  const radX = angleX * Math.PI / 180
  const radY = angleY * Math.PI / 180
  
  const cosX = Math.cos(radX)
  const sinX = Math.sin(radX)
  const cosY = Math.cos(radY)
  const sinY = Math.sin(radY)
  
  const y1 = y * cosX - z * sinX
  const z1 = y * sinX + z * cosX
  const x1 = x * cosY + z1 * sinY
  
  const scale = 40
  return {
    x: width / 2 + x1 * scale,
    y: height / 2 - y1 * scale
  }
}

const drawGrid = (ctx, width, height) => {
  ctx.setStrokeStyle('#e2e8f0')
  ctx.setLineWidth(1)
  
  const gridSize = 25
  const offsetX = width / 2
  const offsetY = height / 2
  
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

const drawCylinder = (ctx, config, angleX, angleY, width, height) => {
  const { radiusTop, radiusBottom, height: cylHeight, radialSegments, color, wireframe } = config
  const segments = radialSegments || 16
  
  const points = []
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    points.push({
      x: Math.cos(angle) * radiusTop,
      y: -cylHeight / 2,
      z: Math.sin(angle) * radiusTop
    })
    points.push({
      x: Math.cos(angle) * radiusBottom,
      y: cylHeight / 2,
      z: Math.sin(angle) * radiusBottom
    })
  }
  
  const projected = points.map(p => project(p.x, p.y, p.z, angleX, angleY, width, height))
  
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
    const rgbaColor = hexToRgba(color || '#4CAF50', alpha)
    
    if (!wireframe) {
      ctx.setFillStyle(rgbaColor)
      ctx.fill()
    }
    
    ctx.setStrokeStyle(color || '#4CAF50')
    ctx.setLineWidth(1)
    ctx.stroke()
  }
  
  const topCenter = project(0, cylHeight / 2, 0, angleX, angleY, width, height)
  ctx.beginPath()
  ctx.arc(topCenter.x, topCenter.y, radiusTop * Math.abs(Math.cos(angleX * Math.PI / 180)), 0, Math.PI * 2)
  
  if (!wireframe) {
    ctx.setFillStyle(hexToRgba(color || '#4CAF50', 0.7))
    ctx.fill()
  }
  ctx.setStrokeStyle(color || '#4CAF50')
  ctx.stroke()
}

const drawCube = (ctx, config, angleX, angleY, width, height) => {
  const size = config.size || 1
  const color = config.color || '#3b82f6'
  const wireframe = config.wireframe || false
  
  const vertices = [
    [-size,-size,-size], [size,-size,-size], [size,size,-size], [-size,size,-size],
    [-size,-size,size], [size,-size,size], [size,size,size], [-size,size,size]
  ]
  const faces = [[0,1,2,3],[1,5,6,2],[5,4,7,6],[4,0,3,7],[3,2,6,7],[0,4,5,1]]
  
  const projected = vertices.map(v => project(v[0], v[1], v[2], angleX, angleY, width, height))
  
  faces.forEach((face) => {
    const points = face.map(i => projected[i])
    
    let avgZ = 0
    face.forEach(i => {
      avgZ += vertices[i][2]
    })
    avgZ /= face.length
    
    if (avgZ < 0) return
    
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y)
    }
    ctx.closePath()
    
    const alpha = 0.6 + (avgZ + 1) * 0.2
    if (!wireframe) {
      ctx.setFillStyle(hexToRgba(color, alpha))
      ctx.fill()
    }
    
    ctx.setStrokeStyle(color)
    ctx.setLineWidth(2)
    ctx.stroke()
  })
}

const drawSphere = (ctx, config, angleX, angleY, width, height) => {
  const radius = config.radius || 1
  const color = config.color || '#8b5cf6'
  const wireframe = config.wireframe || false
  
  const centerX = width / 2
  const centerY = height / 2
  const pixelRadius = radius * 40
  
  const gradient = ctx.createCircularGradient(centerX, centerY, pixelRadius)
  gradient.addColorStop(0, hexToRgba(color, 0.9))
  gradient.addColorStop(0.5, hexToRgba(color, 0.6))
  gradient.addColorStop(1, hexToRgba(color, 0.3))
  
  ctx.beginPath()
  ctx.arc(centerX, centerY, pixelRadius, 0, Math.PI * 2)
  
  if (!wireframe) {
    ctx.setFillStyle(gradient)
    ctx.fill()
  }
  ctx.setStrokeStyle(color)
  ctx.setLineWidth(2)
  ctx.stroke()
}

const drawPyramid = (ctx, config, angleX, angleY, width, height) => {
  const size = config.size || 1
  const color = config.color || '#f59e0b'
  const wireframe = config.wireframe || false
  
  const vertices = [[0,size,0],[-size,-size,-size],[size,-size,-size],[size,-size,size],[-size,-size,size]]
  const faces = [[0,1,2],[0,2,3],[0,3,4],[0,4,1],[1,4,3,2]]
  
  const projected = vertices.map(v => project(v[0], v[1], v[2], angleX, angleY, width, height))
  
  faces.forEach((face) => {
    const points = face.map(i => projected[i])
    
    let avgZ = 0
    face.forEach(i => {
      avgZ += vertices[i][2]
    })
    avgZ /= face.length
    
    if (avgZ < -0.5) return
    
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y)
    }
    ctx.closePath()
    
    const alpha = 0.6 + (avgZ + 1) * 0.2
    if (!wireframe) {
      ctx.setFillStyle(hexToRgba(color, alpha))
      ctx.fill()
    }
    
    ctx.setStrokeStyle(color)
    ctx.setLineWidth(2)
    ctx.stroke()
  })
}

const hexToRgba = (hex, alpha) => {
  if (!hex || hex.length !== 7) return `rgba(76, 175, 80, ${alpha})`
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const drawShape = (ctx, shapeType, config, angleX, angleY, width, height) => {
  switch (shapeType) {
    case 'CylinderGeometry':
      drawCylinder(ctx, config, angleX, angleY, width, height)
      break
    case 'BoxGeometry':
      drawCube(ctx, config, angleX, angleY, width, height)
      break
    case 'SphereGeometry':
      drawSphere(ctx, config, angleX, angleY, width, height)
      break
    case 'ConeGeometry':
    case 'PyramidGeometry':
      drawPyramid(ctx, config, angleX, angleY, width, height)
      break
    default:
      drawCube(ctx, config, angleX, angleY, width, height)
  }
}

const drawScene = () => {
  if (!ctx) return
  
  ctx.clearRect(0, 0, 320, 280)
  
  ctx.setFillStyle('#f7f9fc')
  ctx.fillRect(0, 0, 320, 280)
  
  drawGrid(ctx, 320, 280)
  
  if (trainData.value) {
    const shapeType = trainData.value.shape_type || 'BoxGeometry'
    const config = { ...trainData.value.three_config, height: currentHeight.value }
    
    drawShape(ctx, shapeType, config, currentRotationX, currentRotationY + rotation, 320, 280)
  } else {
    drawShape(ctx, 'BoxGeometry', { color: '#3b82f6' }, currentRotationX, currentRotationY + rotation, 320, 280)
  }
  
  ctx.draw()
}

const runAnimate = () => {
  if (!ctx || isLoading.value) return
  
  if (isAutoRotate.value) {
    rotation += 0.3
    drawScene()
    animationId = setTimeout(runAnimate, 50)
  } else {
    // not auto-rotating; clear any existing timer
    if (animationId) {
      clearTimeout(animationId)
      animationId = null
    }
  }
}

const handleTouchStart = (e) => {
  const touch = e.touches[0]
  touchStartX = touch.clientX
  touchStartY = touch.clientY
  // pause auto rotation while user interacts
  pauseAutoRotate()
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
  // resume auto rotation after short delay
  setTimeout(() => {
    resumeAutoRotate()
  }, 300)
}

const pauseAutoRotate = () => {
  if (!isAutoRotate.value) return
  isAutoRotate.value = false
  if (animationId) {
    clearTimeout(animationId)
    animationId = null
  }
}

const resumeAutoRotate = () => {
  if (isAutoRotate.value) return
  isAutoRotate.value = true
  // restart animation loop
  runAnimate()
}

const onSliderChange = (e) => {
  currentHeight.value = e.detail.value
  drawScene()
}

onMounted(async () => {
  const instance = getCurrentInstance()
  const scope = instance?.proxy
  
  await nextTick()
  
  setTimeout(() => {
    ctx = uni.createCanvasContext('threeCanvas', scope)
    drawScene()
    runAnimate()
  }, 300)
  
  if (props.currentNode) {
    fetchTrainData()
  }
})

onUnmounted(() => {
  if (animationId) {
    clearTimeout(animationId)
  }
})

watch(() => props.currentNode, (newNode) => {
  if (newNode) {
    fetchTrainData()
  }
})

watch(currentHeight, () => {
  drawScene()
})
</script>

<style scoped>
.three-container {
  width: 100%;
  height: 100%;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  background: #f7f9fc;
  padding: 15px;
  box-sizing: border-box;
}

.ai-guide {
  width: 100%;
  background: #fff;
  padding: 12px 15px;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
  margin-bottom: 15px;
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.guide-icon {
  font-size: 20px;
  flex-shrink: 0;
}

.guide-text {
  font-size: 13px;
  color: #334155;
  line-height: 1.5;
  flex: 1;
}

.three-canvas {
  width: 100%;
  max-width: 320px;
  height: 280px;
  border-radius: 12px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
}

.slider-container {
  width: 100%;
  max-width: 320px;
  background: #fff;
  padding: 15px;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
  margin-top: 15px;
}

.slider-label {
  font-size: 13px;
  color: #64748b;
  margin-bottom: 10px;
  text-align: center;
}

.loading-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(247, 249, 252, 0.9);
  z-index: 10;
}

.loading-text {
  font-size: 14px;
  color: #64748b;
}
</style>