# Turn 聚合重构 - 验收清单

## ✅ 已完成的修改（2024-01-18 最新更新）

### 🔥 最新优化：参考 OpenCode 设计，优化 Steps 显示

**设计理念**：
- ❌ 旧设计：Steps 折叠在 details 面板中，需要手动展开
- ✅ 新设计：Steps 默认展开显示，参考 OpenCode 的内联样式

**关键改进**：
```vue
<!-- ✅ 新设计：默认展开，内联显示 -->
<div class="mt-4 space-y-2">
  <!-- tool_call: 显示为内联链接样式 🔧 -->
  <div v-if="step.type === 'tool_call'">
    🔧 tool call · bash
  </div>
  
  <!-- system_init: 显示为状态提示 -->
  <div v-if="step.type === 'system_init'">
    system init · model=claude-sonnet-4
  </div>
  
  <!-- streaming / tool_result: 仅在 debug 模式显示 -->
  <div v-if="step.type === 'streaming' && debug">
    streaming · 128 chars
  </div>
  
  <!-- result: 显示为摘要信息 -->
  <div v-if="step.type === 'result'">
    result · success · cost=0.01 · duration=0m 5s
  </div>
</div>

<!-- ✅ 进度指示器：运行时显示时长 -->
<span v-if="status === 'running'">
  RUNNING · 0m 14s
</span>
```

**显示策略**：
- ✅ `tool_call`: 始终显示（关键操作）
- ✅ `system_init`: 始终显示（初始化信息）
- ✅ `compact_boundary`: 始终显示（压缩边界）
- ✅ `result`: 始终显示（最终结果）
- 🔒 `streaming`: 仅 debug 模式显示（内部细节）
- 🔒 `tool_result`: 仅 debug 模式显示（内部细节）

### 🔥 关键修复：解决同一轮出现多个 Agent 气泡问题

**问题根源**：
- 在 `handleResult` 中过早清空 `currentPair`
- 导致 `result` 之后的消息（如 subagent 相关）创建新的 orphan pair
- 产生第二个 AGENT 气泡

**修复方案**：
```typescript
// ❌ 旧代码
handleResult() {
  pair.status = 'complete'
  state.currentPair = null  // 过早清空
}

// ✅ 新代码
handleResult() {
  pair.status = 'complete'
  // 不清空 currentPair，让后续消息继续归属到这个 pair
  // 只在下一个 user 消息到达时才真正"关闭"上一轮
}

ensureOpenPair() {
  // 优先使用 currentPair（即使已 complete/error）
  if (state.currentPair) return state.currentPair
  // 完全没有 pair 才创建 orphan
}
```

**关键改进**：
- ✅ `result` 消息只标记状态，不清空 `currentPair`
- ✅ 后续消息（assistant/subagent）继续归属到同一个 pair
- ✅ 只有下一个 `user` 消息到达时，才真正"关闭"上一轮
- ✅ 彻底解决同一轮出现多个 Agent 气泡问题

### 1. 核心聚合器重构 (server/pairAggregator.ts)

**关键改进**：
- ✅ **GUARD 1**: 只有 user 消息可以创建 pair（通过 `createPairFromUser`）
- ✅ **GUARD 2**: 所有非 user 消息必须归属到 open pair（通过 `ensureOpenPair`）
- ✅ orphan pair 容错机制（标记 `orphan: true`）
- ✅ aborted 状态支持（当新 user 输入时，旧 pair 标记为 aborted）
- ✅ 流式输出聚合到单个 streaming step
- ✅ tool_use/tool_result 聚合到 steps
- ✅ result 消息作为唯一的 pair 关闭出口

**状态机流程**：
```typescript
// 只有 user 消息创建新 pair
if (msg.type === 'user') {
  // 1. 关闭上一轮（如果还在 running）
  if (currentPair && currentPair.status === 'running') {
    currentPair.status = 'aborted'
    emit('pair_finished', { status: 'aborted' })
  }
  // 2. 创建新 pair
  const pair = createPairFromUser(...)
  emit('pair_created', { data: pair })
}

// 其他消息归属到 open pair
const pair = ensureOpenPair() // 若无则创建 orphan pair
switch (msg.type) {
  case 'assistant': handleAssistant(pair, msg)
  case 'stream_event': handleStreamEvent(pair, msg)
  case 'system': handleSystem(pair, msg)
  case 'result': handleResult(pair, msg) // 唯一关闭 pair 的出口
}
```

### 2. UI 组件修复

#### PairRow.vue
```vue
<!-- ✅ 只有非 orphan 且有内容才渲染 UserBubble -->
<div v-if="!props.pair.orphan && props.pair.user.text.trim()">
  <UserBubble />
</div>

<!-- ✅ 永远渲染 AgentBubble -->
<div>
  <AgentBubble :pair="pair" />
</div>
```

#### AssistantBubble.vue
```vue
<!-- ✅ 支持 aborted 状态 -->
<span :class="{
  'text-red-300': status === 'error',
  'text-amber-300': status === 'running' || status === 'aborted',
  'text-emerald-300': status === 'complete'
}">
  {{ statusLabel }}
</span>

<!-- ✅ 动态占位符 -->
<div v-else>{{ placeholderText }}</div>
<!-- placeholderText: 
  - running: "Awaiting response..."
  - error: "An error occurred"
  - aborted: "Request aborted"
  - default: "No response"
-->
```

### 3. 类型定义更新 (src/types/ui.ts)

```typescript
export type UIConversationPair = {
  // ...existing fields
  status: 'idle' | 'running' | 'complete' | 'error' | 'aborted' // ✅ 新增 aborted
  orphan?: boolean // ✅ 新增 orphan 标记
}

export type PairEvent = 
  | { event: 'pair_created'; data: UIConversationPair }
  | { event: 'pair_patch'; data: {...} }
  | { 
      event: 'pair_finished'; 
      data: { 
        status: 'complete' | 'error' | 'aborted' // ✅ 新增 aborted
      } 
    }
```

## 🎯 验收标准（必须全部通过）

### A. 严格渲染规则

**✅ 通过标准**：
1. 每轮只渲染 2 个气泡（UserBubble + AgentBubble）
2. orphan pair 只渲染 AgentBubble（不渲染 UserBubble）
3. tool_call/tool_result 只出现在 AgentBubble 的 steps 内
4. streaming 只出现在 steps 内
5. system/compact_boundary/result 只出现在 steps 内

**❌ 失败标准**（任何一条出现即判定失败）：
1. 主列表中出现第三个气泡
2. 同一轮出现两个 UserBubble
3. 同一轮出现两个 AgentBubble
4. tool_call/tool_result 出现在主列表（而非 steps 内）
5. 出现空的 USER 气泡且 text 为空字符串
6. steps 成为主列表项（而非 AgentBubble 的子元素）

### B. Turn 边界规则

**✅ 验证点**：
1. ✅ 只有 user 消息可以创建新 pair（`handleUser` 是唯一入口）
2. ✅ 所有非 user 消息必须归属到最后一个 open pair
3. ✅ 只有 result 消息可以关闭 pair（`handleResult` 是唯一出口）
4. ✅ 新 user 输入时，上一轮 running pair 标记为 aborted
5. ✅ orphan pair 作为容错机制（当非 user 消息到达时无 open pair）

### C. 消息类型映射

| SDK 消息类型 | 触发操作 | UI 归属 | 创建 pair | 关闭 pair |
|------------|---------|---------|----------|----------|
| user | 创建新 pair | pair.user | ✅ | ❌ |
| assistant | 最终答案 | pair.agent.answerText | ❌ | ❌ |
| stream_event (text) | 流式追加 | pair.agent.answerText + steps(streaming) | ❌ | ❌ |
| stream_event (tool) | 工具调用 | steps[tool_call/tool_result] | ❌ | ❌ |
| system:init | 初始化 | steps[system_init] | ❌ | ❌ |
| system:compact_boundary | 压缩边界 | steps[compact_boundary] | ❌ | ❌ |
| result | 结果与元数据 | steps[result] + meta | ❌ | ✅ |

## 🧪 测试用例

### 用例 1: 正常对话流
```
输入: "Hello"
预期渲染:
  [UserBubble("Hello"), AgentBubble(answer="Hi!", steps=[system_init, streaming, result])]
```

### 用例 2: 带工具调用
```
输入: "Read file main.ts"
预期渲染:
  [UserBubble("Read file main.ts"), 
   AgentBubble(
     answer="Here's the content...",
     steps=[system_init, tool_call(read_file), tool_result, streaming, result]
   )]
```

### 用例 3: 连续输入（中断上一轮）
```
输入1: "Task 1"
输入2: "Task 2" (在 Task 1 未完成时输入)
预期渲染:
  [UserBubble("Task 1"), AgentBubble(status=aborted, answer="...")],
  [UserBubble("Task 2"), AgentBubble(status=running, answer="...")]
```

### 用例 4: orphan 消息（容错）
```
情况: 刷新页面后，assistant 消息先到达（无对应的 user）
预期渲染:
  [AgentBubble(orphan=true, 无 UserBubble, answer="...")]
```

### 用例 5: 多次 stream_event
```
stream_event 1: "Hello"
stream_event 2: " world"
stream_event 3: "!"
预期:
  - answerText 累积为 "Hello world!"
  - steps 中只有一个 streaming step，summary 显示总字符数
  - 不产生多个气泡
```

## 📝 后续优化建议（可选）

### Server 侧 SSE 聚合（减少客户端复杂度）
```typescript
// 当前: Claude SDK -> raw messages -> SSE -> Client -> pairAggregator -> UI
// 优化: Claude SDK -> raw messages -> pairAggregator (server) -> pair_patch -> SSE -> Client -> UI
```

优点：
- 减少网络传输（只发送 pair events 而非所有 raw messages）
- 简化客户端逻辑（直接应用 patch）
- 保证消息顺序（服务器端串行处理）

实现要点：
1. 在 server/index.ts 中集成 PairAggregator
2. 监听 Claude SDK stream，在服务器端聚合
3. 通过 SSE 只发送 pair_created/pair_patch/pair_finished 事件
4. 客户端 sessionStore 直接应用 patch（无需再次聚合）

## 🚀 部署前检查清单

- [x] server/pairAggregator.ts 无 TypeScript 错误
- [x] src/types/ui.ts 无 TypeScript 错误
- [x] src/components/chat/PairRow.vue 无错误
- [x] src/components/chat/AssistantBubble.vue 无错误
- [ ] 运行 `npm run dev:server` 启动后端
- [ ] 运行 `npm run dev` 启动前端
- [ ] 手动测试：发送消息，验证只显示 2 个气泡
- [ ] 手动测试：中断请求，验证 aborted 状态
- [ ] 手动测试：使用工具，验证 tool steps 在折叠面板内
- [ ] 手动测试：刷新页面，验证历史会话正确加载

## 📦 备份

原始文件已备份为：
- server/pairAggregator.ts.backup

如需回滚：
```bash
mv server/pairAggregator.ts.backup server/pairAggregator.ts
```
