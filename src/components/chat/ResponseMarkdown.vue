<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import MarkdownIt from 'markdown-it'

type ResponseMarkdownProps = {
  markdown: string
}

const props = defineProps<ResponseMarkdownProps>()

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false,
})

md.validateLink = (link: string) => {
  try {
    const url = new URL(link, 'https://example.com')
    return ['http:', 'https:', 'mailto:'].includes(url.protocol)
  } catch {
    return false
  }
}

const defaultLinkRender =
  md.renderer.rules.link_open ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  const relIndex = token.attrIndex('rel')
  const targetIndex = token.attrIndex('target')

  if (relIndex < 0) {
    token.attrPush(['rel', 'noreferrer noopener'])
  } else {
    token.attrs[relIndex]![1] = 'noreferrer noopener'
  }

  if (targetIndex < 0) {
    token.attrPush(['target', '_blank'])
  } else {
    token.attrs[targetIndex]![1] = '_blank'
  }

  return defaultLinkRender(tokens, idx, options, env, self)
}

const renderedHtml = ref('')
let lastRenderAt = 0
let pendingValue = ''
let timer: number | null = null
const throttleMs = 80

const render = (value: string) => {
  renderedHtml.value = md.render(value ?? '')
  lastRenderAt = Date.now()
}

const scheduleRender = (value: string) => {
  const now = Date.now()
  if (now - lastRenderAt >= throttleMs) {
    if (timer) {
      window.clearTimeout(timer)
      timer = null
    }
    render(value)
    return
  }
  pendingValue = value
  if (timer) return
  timer = window.setTimeout(() => {
    timer = null
    render(pendingValue)
    pendingValue = ''
  }, throttleMs)
}

watch(
  () => props.markdown,
  (value) => {
    scheduleRender(value ?? '')
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (timer) {
    window.clearTimeout(timer)
    timer = null
  }
})
</script>

<template>
  <div class="response-markdown" v-html="renderedHtml"></div>
</template>

<style scoped>
.response-markdown {
  color: #e2e2e2;
  font-size: 0.95rem;
  line-height: 1.7;
  letter-spacing: 0.01em;
}

.response-markdown :deep(p) {
  margin: 0.6em 0;
}

.response-markdown :deep(h1) {
  margin: 0.9em 0 0.4em;
  font-size: 1.1em;
  font-weight: 600;
  color: #f0f0f0;
}

.response-markdown :deep(h2) {
  margin: 0.85em 0 0.4em;
  font-size: 1.05em;
  font-weight: 600;
  color: #ededed;
}

.response-markdown :deep(h3) {
  margin: 0.8em 0 0.35em;
  font-size: 1em;
  font-weight: 600;
  color: #e6e6e6;
}

.response-markdown :deep(h4) {
  margin: 0.75em 0 0.3em;
  font-size: 0.98em;
  font-weight: 600;
  color: #dddddd;
}

.response-markdown :deep(strong) {
  color: #f2f2f2;
  font-weight: 600;
}

.response-markdown :deep(em) {
  color: #d6d6d6;
}

.response-markdown :deep(ul),
.response-markdown :deep(ol) {
  margin: 0.5em 0 0.7em;
  padding-left: 1.2em;
}

.response-markdown :deep(li) {
  margin: 0.2em 0;
}

.response-markdown :deep(blockquote) {
  margin: 0.7em 0;
  padding: 0.6em 0.9em;
  border-left: 2px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.03);
  color: #b9b9b9;
  border-radius: 8px;
}

.response-markdown :deep(hr) {
  border: none;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  margin: 1em 0;
}

.response-markdown :deep(a) {
  color: #7db2ff;
  text-decoration: none;
  border-bottom: 1px solid rgba(125, 178, 255, 0.3);
}

.response-markdown :deep(a:hover) {
  color: #9bc4ff;
  border-bottom-color: rgba(155, 196, 255, 0.5);
}

.response-markdown :deep(:not(pre) > code) {
  font-family: 'JetBrains Mono', 'Fira Code', 'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 0.88em;
  padding: 0.15em 0.35em;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: #e4e4e4;
}

.response-markdown :deep(pre) {
  margin: 0.8em 0;
  padding: 0.9em 1em;
  background: #151515;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  overflow: auto;
}

.response-markdown :deep(pre code) {
  font-family: 'JetBrains Mono', 'Fira Code', 'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 0.85rem;
  line-height: 1.6;
  color: #d6d6d6;
}

.response-markdown :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 0.8em 0;
  font-size: 0.92em;
}

.response-markdown :deep(th),
.response-markdown :deep(td) {
  border: 1px solid rgba(255, 255, 255, 0.08);
  padding: 0.45em 0.7em;
}

.response-markdown :deep(th) {
  background: rgba(255, 255, 255, 0.04);
  color: #e2e2e2;
  text-align: left;
}

.response-markdown :deep(tr:hover) {
  background: rgba(255, 255, 255, 0.03);
}
</style>
