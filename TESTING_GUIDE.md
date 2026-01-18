# 🧪 Turn 聚合重构 - 快速测试指南

## 关键修复：解决同一轮多个 Agent 气泡问题

**修复内容**：
- `result` 消息不再清空 `currentPair`
- 后续消息（subagent 相关）继续归属到同一轮
- 只有下一个 `user` 消息到达时才真正关闭上一轮

---

## 快速测试步骤

### 1. 启动服务

```bash
# Terminal 1: 启动后端
npm run dev:server

# Terminal 2: 启动前端
npm run dev
```

### 2. 测试用例

#### ✅ 测试 1：普通对话（预期：2 个气泡）
```
输入："Hello"
预期：
  [UserBubble("Hello")]
  [AgentBubble(answer="...", steps=[system_init, streaming, result])]

❌ 失败标准：出现第三个气泡
```

#### ✅ 测试 2：工具调用（预期：2 个气泡）
```
输入："积累当前工程"
预期：
  [UserBubble("积累当前工程")]
  [AgentBubble(
    answer="...",
    steps=[
      system_init,
      tool_call(bash/read_file),
      tool_result,
      streaming,
      result
    ]
  )]

❌ 失败标准：tool_call 成为独立气泡
```

#### ✅ 测试 3：Subagent 执行（预期：2 个气泡）
```
输入："请查看 package.json 的基本和依赖关系"
预期：
  [UserBubble("...")]
  [AgentBubble(
    answer="...",
    steps=[
      system_init,
      tool_call (多个),
      tool_result (多个),
      streaming,
      result
    ]
  )]

❌ 失败标准：出现多个 AgentBubble
✅ 关键验证：即使有多个 assistant 消息，也只显示 1 个 AgentBubble
```

#### ✅ 测试 4：中断请求（预期：4 个气泡）
```
输入："Task 1"
（等待开始执行）
输入："Task 2" （中断）

预期：
  [UserBubble("Task 1")]
  [AgentBubble(status=aborted, answer="...")]
  [UserBubble("Task 2")]
  [AgentBubble(status=running/complete, answer="...")]

❌ 失败标准：aborted 状态未显示
```

#### ✅ 测试 5：刷新页面（预期：正确加载历史）
```
操作：
  1. 发送消息并等待完成
  2. 刷新浏览器页面
  3. 检查历史会话是否正确显示

预期：
  - 历史会话正确加载
  - 每轮仍然只显示 2 个气泡
  - Steps 内容完整

❌ 失败标准：出现 orphan pair 或额外气泡
```

---

## 验收标准

### ✅ 通过标准
- [ ] 每轮只显示 2 个气泡（UserBubble + AgentBubble）
- [ ] tool_call/tool_result 只出现在 AgentBubble 的 steps 内
- [ ] streaming 只出现在 steps 内
- [ ] system/compact_boundary/result 只出现在 steps 内
- [ ] subagent 执行不产生额外气泡
- [ ] 中断请求正确显示 aborted 状态

### ❌ 失败标准（任何一条出现即判定失败）
- [ ] 主列表中出现第三个气泡
- [ ] 同一轮出现两个 UserBubble
- [ ] 同一轮出现两个 AgentBubble
- [ ] tool_call/result 出现在主列表（而非 steps 内）
- [ ] 出现空的 USER 气泡且 text 为空
- [ ] steps 成为主列表项（而非 AgentBubble 的子元素）

---

## 调试技巧

### 1. 启用 Debug 模式
- 点击右上角 "Debug" 开关
- 查看每个 pair 的 rawMessages
- 验证消息归属是否正确

### 2. 查看浏览器控制台
```javascript
// 警告信息（应该很少出现）
[pairAggregator] creating orphan pair - should not happen in normal flow

// 如果频繁出现，说明仍有消息归属问题
```

### 3. 检查 pair 状态
- 每个 AgentBubble 应该显示状态：RUNNING / COMPLETE / ERROR / ABORTED
- 颜色：
  - 绿色（COMPLETE）：正常完成
  - 红色（ERROR）：发生错误
  - 黄色（RUNNING/ABORTED）：执行中或被中断

### 4. 验证 steps 顺序
展开 "Show steps"，检查：
- system_init（最早）
- tool_call / tool_result（中间，可能多个）
- streaming（流式输出）
- result（最后）

---

## 常见问题排查

### 问题 1：仍然出现多个 AgentBubble
**可能原因**：
- Server 未重启（仍在使用旧代码）
- 客户端缓存未清除

**解决方案**：
```bash
# 1. 停止所有进程（Ctrl+C）
# 2. 清除缓存
rm -rf node_modules/.vite
# 3. 重启
npm run dev:server  # Terminal 1
npm run dev         # Terminal 2
```

### 问题 2：tool_call 成为独立气泡
**可能原因**：
- 消息类型判断错误
- 未正确归属到 agent.steps

**排查步骤**：
1. 启用 Debug 模式
2. 检查 rawMessages 中的消息类型
3. 确认是否是 `stream_event` 或 `assistant` 中的 `tool_use` block

### 问题 3：刷新后出现 orphan pair
**可能原因**：
- 历史数据加载时，消息顺序错误
- 第一个消息不是 `user` 类型

**排查步骤**：
1. 检查 `sessions.json` 中的 events 顺序
2. 确认第一个 event 必须是 `type: 'user'`

---

## 回滚指令（如果测试失败）

```bash
# 恢复旧版本
mv server/pairAggregator.ts server/pairAggregator.ts.new
mv server/pairAggregator.ts.backup server/pairAggregator.ts

# 重启
npm run dev:server
npm run dev
```

---

**测试完成后，请在验收清单中勾选对应项目**
