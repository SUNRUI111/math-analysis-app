import { reactive } from 'vue'

const state = reactive({
  treeData: null,
  currentNode: null,
  diagnosisHistory: {}
})

// Removed hardcoded test data: tree should come from backend via fetchTree().

async function fetchTree() {
  try {
    const response = await uni.request({
      url: 'http://localhost:8000/api/knowledge-tree',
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
      state.treeData = payload
    } else {
      throw new Error('获取知识树失败')
    }
  } catch (error) {
    console.error('获取后端知识树失败:', error)
    state.treeData = null
  }
}

async function fetchTrainTree() {
  try {
    const response = await uni.request({
      url: 'http://localhost:8000/api/train/tree',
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
      state.treeData = payload
    } else {
      throw new Error('获取训练树失败')
    }
  } catch (error) {
    console.error('获取后端训练树失败:', error)
    state.treeData = null
  }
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
  
  if (state.treeData) {
    updateNode(state.treeData)
  }
}

export function useKnowledgeTreeStore() {
  return {
    state,
    fetchTree,
    fetchTrainTree,
    saveDiagnosisHistory,
    getDiagnosisHistory,
    getChildrenDiagnosisHistory,
    setNodeStatus
  }
}
