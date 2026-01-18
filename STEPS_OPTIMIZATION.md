# Steps 显示优化 - OpenCode 设计对比

## 设计对比

### ❌ 旧设计（折叠面板）
```vue
<details class="mt-4 rounded-xl border border-white/10 bg-black/20">
  <summary>Show steps · 0m 10s · 5</summary>
  <div class="mt-3 space-y-2">
    <div class="rounded-lg border bg-black/30 px-3 py-2">
      tool call · bash
    </div>
    <div class="rounded-lg border bg-black/30 px-3 py-2">
      streaming · 128 chars
    </div>
    <div class="rounded-lg border bg-black/30 px-3 py-2">
      result · success
    </div>
  </div>
</details>
```

**问题**：
- ❌ 默认折叠，用户需要手动展开
- ❌ 所有 steps 都被隐藏
- ❌ 无法直观看到工具调用过程

---

### ✅ 新设计（参考 OpenCode，默认展开）
```vue
<!-- Header 显示进度 -->
<div class="flex items-center gap-2">
  <span>RUNNING</span>
  <span>· 0m 14s</span>  <!-- ✅ 进度指示器 -->
</div>

<!-- Answer 区域 -->
<div>
  我来查看 agent core 和 client 之间的连接细节...
</div>

<!-- Steps 默认展开显示 -->
<div class="mt-4 space-y-2">
  <!-- system_init -->
  <div class="text-xs text-muted/60">
    system init · model=claude-sonnet-4 · tools=15
  </div>
  
  <!-- tool_call: 内联显示 -->
  <div class="flex items-center gap-2">
    <span>🔧</span>
    <span class="text-accentBlue">tool call · bash</span>
  </div>
  
  <!-- tool_call: 另一个 -->
  <div class="flex items-center gap-2">
    <span>🔧</span>
    <span class="text-accentBlue">tool call · read_file</span>
  </div>
  
  <!-- result -->
  <div class="text-xs text-muted/60">
    result · success · cost=0.01 · duration=0m 5s
  </div>
</div>
```

**优点**：
- ✅ 默认展开，所有关键步骤可见
- ✅ tool_call 以内联链接样式显示（像 OpenCode 的 "Read server.ts"）
- ✅ streaming 和 tool_result 自动隐藏（非 debug 模式）
- ✅ 添加进度指示器（运行时显示时长）

---

## OpenCode 设计参考

从用户提供的截图可以看到：

1. **状态指示器**：
   ```
   Gathering context · 1m, 14s
   ```

2. **思考过程直接展示**：
   ```
   我来查看项目中 agent core 和 client 之间的连接细节。这需要查看人们系统的关键组件...
   
   做准备先列出概要，并如寻：
   
   1. 有一个 server 组件在 packages/opencode/src/server/server.ts
   2. 有一个 SDK 在 packages/sdk/ts/
   3. 有多个客户端：TUI、Web、Desktop、Console
   ```

3. **工具调用内联显示**：
   ```
   🔧 Read server.ts
   🔧 Read index.ts
   🔧 Read client.ts
   ```

4. **最终答案**：
   ```
   我来深入探查 agent core 和 client 之间的连接机制。
   ```

---

## 实现要点

### 1. 默认展开 Steps
```typescript
// ✅ 过滤可见的 steps
const visibleSteps = computed(() => {
  return orderedSteps.value.filter(step => {
    if (step.type === 'tool_call') return true        // 始终显示
    if (step.type === 'streaming') return props.debug  // 仅 debug 显示
    if (step.type === 'tool_result') return props.debug // 仅 debug 显示
    return true                                         // 其他始终显示
  })
})
```

### 2. 内联样式显示 tool_call
```vue
<div v-if="step.type === 'tool_call'" class="flex items-center gap-2">
  <span class="text-[10px] text-muted/60">🔧</span>
  <span class="text-accentBlue">{{ step.summary }}</span>
</div>
```

### 3. 进度指示器
```vue
<span v-if="props.pair.status === 'running'" class="text-[10px] text-muted/60">
  · {{ durationLabel }}
</span>
```

### 4. Debug 详情折叠
```vue
<details v-if="props.debug && (step.detail || step.raw)">
  <summary>Details</summary>
  <div>{{ step.detail }}</div>
  <pre>{{ JSON.stringify(step.raw, null, 2) }}</pre>
</details>
```

---

## 验收标准

### ✅ 视觉效果
- [ ] tool_call 以内联样式显示（类似 OpenCode 的 "Read server.ts"）
- [ ] 运行时显示进度指示器（"RUNNING · 0m 14s"）
- [ ] system_init 显示为小字提示
- [ ] result 显示为摘要信息
- [ ] streaming 和 tool_result 默认隐藏（非 debug 模式）

### ✅ 用户体验
- [ ] 无需手动展开，关键步骤自动可见
- [ ] 界面简洁，非必要信息自动过滤
- [ ] debug 模式可查看完整细节
- [ ] 对齐 OpenCode 的视觉风格

---

## 测试用例

### 用例 1：工具调用显示
```
输入："查看 package.json"
预期：
  [UserBubble("查看 package.json")]
  [AgentBubble(
    RUNNING · 0m 5s
    "我来查看 package.json 的内容..."
    
    🔧 tool call · read_file
    
    result · success · cost=0.01
  )]
```

### 用例 2：多个工具调用
```
输入："分析项目架构"
预期：
  [UserBubble("分析项目架构")]
  [AgentBubble(
    COMPLETE
    "项目架构如下..."
    
    system init · model=claude-sonnet-4
    🔧 tool call · list_files
    🔧 tool call · read_file
    🔧 tool call · grep_search
    result · success · duration=0m 15s
  )]
```

### 用例 3：Debug 模式
```
启用 Debug 开关后：
  [AgentBubble(
    ...
    
    🔧 tool call · bash
    ↳ tool result · tool-123
    streaming · 128 chars
    
    <details>
      <summary>Details</summary>
      <pre>{ "input": {...}, "output": {...} }</pre>
    </details>
  )]
```

---

**完成时间**: 2026-01-18  
**参考设计**: OpenCode UI  
**关键改进**: 默认展开 + 内联样式 + 进度指示器
