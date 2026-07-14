<template>
  <view class="math-markdown" v-html="renderedContent"></view>
</template>

<script setup>
import { computed } from 'vue'
import { marked } from 'marked'

const props = defineProps({
  content: {
    type: String,
    default: ''
  }
})

marked.setOptions({
  breaks: true,
  gfm: true,
  sanitize: false,
  silent: true
})

const renderedContent = computed(() => {
  if (!props.content) return ''
  
  let html = props.content
  
  if (!html.includes('<span') && !html.includes('<p>')) {
    html = marked.parse(props.content)
  }
  
  html = html.replace(/<table>/g, '<table style="width:100%;border-collapse:collapse;">')
  html = html.replace(/<th>/g, '<th style="background:linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);color:#fff;padding:8px 12px;text-align:left;border:1px solid #e2e8f0;font-weight:bold;white-space:nowrap;width:80px;">')
  html = html.replace(/<\/th>/g, '</th>')
  html = html.replace(/<td>/g, '<td style="padding:8px 12px;border:1px solid #e2e8f0;">')
  html = html.replace(/<\/td>/g, '</td>')
  html = html.replace(/<tr>/g, '<tr style="border-bottom:1px solid #e2e8f0;">')
  html = html.replace(/<\/tr>/g, '</tr>')
  html = html.replace(/<strong>/g, '<strong style="font-weight:bold;">')
  html = html.replace(/<em>/g, '<em style="font-style:italic;">')
  
  html = processSpanStyles(html)
  
  return html
})

const processSpanStyles = (html) => {
  // Convert inline-styled <span style="..."> into <span class="..."> so
  // HTML injected via v-html can render correctly in all platforms.
  html = html.replace(/<span\s+style=['"]([^'"]*)['"]>/gi, (match, styleStr) => {
    let className = ''

    const colorMatch = styleStr.match(/color:\s*([^;]+)/i)
    const fontWeightMatch = styleStr.match(/font-weight:\s*(bold|700)/i)

    if (colorMatch) {
      const color = colorMatch[1].trim()
      className += getColorClass(color)
    }

    if (fontWeightMatch) {
      className += ' span-bold '
    }

    if (className.trim()) {
      return `<span class="${className.trim()}">`
    }

    return '<span>'
  })

  // restore closing span tags
  html = html.replace(/<\/span>/gi, '</span>')
  
  return html
}

const getColorClass = (color) => {
  color = color.toLowerCase().trim()
  
  const colorMap = {
    '#e67e22': 'text-orange',
    '#27ae60': 'text-green',
    '#2ecc71': 'text-green',
    '#3498db': 'text-blue',
    '#e74c3c': 'text-red',
    '#f1c40f': 'text-yellow',
    '#9b59b6': 'text-purple',
    '#1abc9c': 'text-teal',
    '#34495e': 'text-dark',
    'orange': 'text-orange',
    'green': 'text-green',
    'blue': 'text-blue',
    'red': 'text-red',
    'yellow': 'text-yellow',
    'purple': 'text-purple',
    'teal': 'text-teal',
    'dark': 'text-dark',
    '#ff9800': 'text-orange',
    '#4caf50': 'text-green',
    '#2196f3': 'text-blue',
    '#f44336': 'text-red',
    '#ffeb3b': 'text-yellow'
  }
  
  return colorMap[color] || ''
}
</script>

<style>
.math-markdown {
  line-height: 1.8;
  font-size: 15px;
  color: #333;
}

.math-markdown :deep(strong) {
  color: #3b82f6;
}

.math-markdown :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 10px 0;
}

.math-markdown :deep(th) {
  background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);
  color: #fff;
  padding: 8px 12px;
  text-align: left;
  border: 1px solid #e2e8f0;
  font-weight: bold;
  white-space: nowrap;
  width: 80px;
}

.math-markdown :deep(td) {
  padding: 8px 12px;
  border: 1px solid #e2e8f0;
}

.math-markdown :deep(tr:nth-child(even)) {
  background-color: #f8fafc;
}

.math-markdown :deep(tr:hover) {
  background-color: #f1f5f9;
}

.math-markdown :deep(p) {
  margin: 8px 0;
}

.math-markdown :deep(ul), .math-markdown :deep(ol) {
  padding-left: 20px;
  margin: 8px 0;
}

.math-markdown :deep(li) {
  margin: 4px 0;
}

.math-markdown :deep(.text-orange) {
  color: #e67e22;
}

.math-markdown :deep(.text-green) {
  color: #27ae60;
}

.math-markdown :deep(.text-blue) {
  color: #3498db;
}

.math-markdown :deep(.text-red) {
  color: #e74c3c;
}

.math-markdown :deep(.text-yellow) {
  color: #f1c40f;
}

.math-markdown :deep(.text-purple) {
  color: #9b59b6;
}

.math-markdown :deep(.text-teal) {
  color: #1abc9c;
}

.math-markdown :deep(.text-dark) {
  color: #34495e;
}

.math-markdown :deep(.span-bold) {
  font-weight: bold;
}
</style>
