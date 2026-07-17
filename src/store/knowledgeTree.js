import { reactive } from 'vue'
import { request } from '../utils/api'

const state = reactive({
  diagnosisTree: null,
  trainTree: null,
  currentNode: null,
  diagnosisHistory: {}
})

const KNOWLEDGE_TREE_DATA = {
  "id": "root_knowledge",
  "name": "小学数学知识图谱",
  "type": "root",
  "children": [
    {
      "id": "branch_algebra",
      "name": "代数基础",
      "status": "",
      "children": [
        { "id": "leaf_fraction", "name": "分数与百分数", "status": "green" },
        { "id": "leaf_ratio", "name": "比与比例", "status": "yellow" }
      ]
    },
    {
      "id": "branch_geometry",
      "name": "几何空间",
      "status": "",
      "children": [
        { "id": "leaf_shapes", "name": "平面图形", "status": "red" },
        { "id": "leaf_solids", "name": "立体图形", "status": "gray" }
      ]
    },
    {
      "id": "branch_applications",
      "name": "应用题",
      "status": "",
      "children": [
        { "id": "leaf_problems", "name": "行程问题", "status": "green" },
        { "id": "leaf_work", "name": "工程问题", "status": "yellow" }
      ]
    },
    {
      "id": "branch_logic",
      "name": "逻辑推理",
      "status": "",
      "children": [
        { "id": "leaf_reasoning", "name": "归纳推理", "status": "gray" },
        { "id": "leaf_deduction", "name": "演绎推理", "status": "red" }
      ]
    },
    {
      "id": "branch_statistics",
      "name": "统计概率",
      "status": "",
      "children": [
        { "id": "leaf_charts", "name": "统计图", "status": "green" },
        { "id": "leaf_probability", "name": "可能性", "status": "gray" }
      ]
    }
  ]
}

const TRAIN_TREE_DATA = {
  "id": "root_training_mind",
  "name": "数学实操训练图谱",
  "type": "root",
  "children": [
    {
      "id": "branch_num_sense",
      "name": "代数基础",
      "status": "",
      "children": [
        { "id": "TRAIN_NUM_FRACTION_VISUAL", "name": "分数的动态切割", "resource_id": "RES_NUM_FRACTION_VISUAL" },
        { "id": "TRAIN_NUM_RATIO_BALANCE", "name": "方程与比例平衡", "resource_id": "RES_NUM_RATIO_BALANCE" }
      ]
    },
    {
      "id": "branch_spatial_geometry",
      "name": "几何空间",
      "status": "",
      "children": [
        { "id": "TRAIN_GEO_BASE_PERCEIVE", "name": "基础图形感知", "resource_id": "RES_GEO_BASE_PERCEIVE" },
        { "id": "TRAIN_GEO_COMPREHENSIVE_QUIZ", "name": "复合图形练习", "resource_id": "RES_GEO_COMPREHENSIVE_QUIZ" }
      ]
    },
    {
      "id": "branch_modeling_app",
      "name": "应用题",
      "status": "",
      "children": [
        { "id": "TRAIN_APP_WATER_FLOW", "name": "流水与注水问题", "resource_id": "RES_APP_WATER_FLOW" },
        { "id": "TRAIN_APP_LINE_SCENE", "name": "行程与相遇问题", "resource_id": "RES_APP_LINE_SCENE" }
      ]
    },
    {
      "id": "branch_logical_reasoning",
      "name": "逻辑推理",
      "status": "",
      "children": [
        { "id": "TRAIN_LOG_BOX_DROP", "name": "抽屉原理可视化", "resource_id": "RES_LOG_BOX_DROP" },
        { "id": "TRAIN_LOG_MATRIX_ELIMINATE", "name": "排除法解谜题", "resource_id": "RES_LOG_MATRIX_ELIMINATE" }
      ]
    },
    {
      "id": "branch_data_probability",
      "name": "统计概率",
      "status": "",
      "children": [
        { "id": "TRAIN_STAT_DICE_SIM", "name": "抛硬币与掷骰子", "resource_id": "RES_STAT_DICE_SIM" },
        { "id": "TRAIN_STAT_CHART_DYNAMIC", "name": "折线与条形统计图", "resource_id": "RES_STAT_CHART_DYNAMIC" }
      ]
    }
  ]
}

async function fetchTree(force = false) {
  if (state.diagnosisTree && !force) return
  
  try {
    const response = await request({
      url: '/api/knowledge-tree',
      method: 'GET'
    })
    console.debug('[knowledgeTree] fetchTree response:', response)
    if (response && response.statusCode === 200) {
      console.debug('[knowledgeTree] response.data (raw):', response.data)
      let payload = response.data
      if (payload && typeof payload === 'object' && payload.data) {
        payload = payload.data
      }
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload)
        } catch (e) {
          console.warn('[knowledgeTree] response.data is string but not JSON:', payload)
        }
      }
      console.debug('[knowledgeTree] normalized treeData ->', payload)
      state.diagnosisTree = payload
    } else {
      throw new Error('获取知识树失败')
    }
  } catch (error) {
    console.error('获取后端知识树失败:', error)
    console.debug('[knowledgeTree] 使用后备知识树数据')
    state.diagnosisTree = KNOWLEDGE_TREE_DATA
  }
}

async function fetchTrainTree(force = false) {
  if (state.trainTree && !force) return
  
  try {
    const response = await request({
      url: '/api/train/tree',
      method: 'GET'
    })
    console.debug('[knowledgeTree] fetchTrainTree response:', response)
    if (response && response.statusCode === 200) {
      console.debug('[knowledgeTree] fetchTrainTree data (raw):', response.data)
      let payload = response.data
      if (payload && typeof payload === 'object' && payload.data) {
        payload = payload.data
      }
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload)
        } catch (e) {
          console.warn('[knowledgeTree] fetchTrainTree data is string but not JSON:', payload)
        }
      }
      console.debug('[knowledgeTree] normalized trainTreeData ->', payload)
      state.trainTree = payload
    } else {
      throw new Error('获取训练树失败')
    }
  } catch (error) {
    console.error('获取后端训练树失败:', error)
    console.debug('[knowledgeTree] 使用后备训练树数据')
    state.trainTree = TRAIN_TREE_DATA
  }
}

function getDiagnosisTree() {
  return state.diagnosisTree
}

function getTrainTree() {
  return state.trainTree
}

function saveDiagnosisHistory(nodeId, history) {
  state.diagnosisHistory[nodeId] = history
}

function getDiagnosisHistory(nodeId) {
  return state.diagnosisHistory[nodeId] || []
}

function getChildrenDiagnosisHistory(parentId) {
  const histories = []
  
  const collectHistory = (node) => {
    if (node.id === parentId) {
      if (node.children) {
        for (const child of node.children) {
          collectHistory(child)
        }
      }
      return
    }
    
    if (!node.children) {
      const history = state.diagnosisHistory[node.id]
      if (history && history.length > 0) {
        histories.push({ node_id: node.id, node_name: node.name, history })
      }
    } else {
      for (const child of node.children) {
        collectHistory(child)
      }
    }
  }
  
  if (state.treeData) {
    collectHistory(state.treeData)
  }
  
  return histories
}

function setNodeStatus(nodeId, newStatus) {
  const updateNode = (node) => {
    if (node.id === nodeId) {
      node.status = newStatus
      return true
    }
    
    if (node.children) {
      for (let child of node.children) {
        if (updateNode(child)) return true
      }
    }
    
    return false
  }
  
  if (state.diagnosisTree) {
    updateNode(state.diagnosisTree)
  }
}

export function useKnowledgeTreeStore() {
  return {
    state,
    fetchTree,
    fetchTrainTree,
    getDiagnosisTree,
    getTrainTree,
    saveDiagnosisHistory,
    getDiagnosisHistory,
    getChildrenDiagnosisHistory,
    setNodeStatus
  }
}
