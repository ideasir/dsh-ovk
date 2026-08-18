/**
 * dsh-ovk settings 命名空间 schema
 *
 * 用户可写字段：
 *   - ovkRemoteUrl     远程 OVK 地址（留空 = 本机）
 *   - showSidebarBtn   是否显示侧边栏记忆体按钮
 *   - autoContext      是否自动注入最近记忆到上下文（默认 false）
 *   - maxMemories      autoContext 注入的记忆条数上限
 *
 * 服务端运行时只读字段（插件启动时异步更新，客户端仅展示）：
 *   - ovkInstalled / ovkVersion / ovkStatusText
 *   - embeddingModel / vlmModel
 *
 * 智能体隔离字段：
 *   - agentUsers       智能体 preset ID → OVK user 凭据映射
 *                      每个智能体用独立 OVK user 实现记忆隔离
 */
import Schema from '@deepseek-ai/schemastery'

export const OvkConfig = Schema.object({
  ovkRemoteUrl: Schema.string().default('')
    .description('远程 OVK 地址，留空使用本机 http://127.0.0.1:1933'),
  showSidebarBtn: Schema.boolean().default(true)
    .description('侧边栏 OVK 记忆体按钮'),
  autoContext: Schema.boolean().default(false)
    .description('自动检索近期会话记忆注入上下文（实验性）'),
  maxMemories: Schema.number().default(3)
    .description('自动上下文注入的记忆条数上限'),
  findTimeoutMs: Schema.number().default(15000)
    .description('OVK 检索超时（毫秒）'),

  // ── 智能体隔离配置（host 侧写入，客户端只读展示）──
  agentUsers: Schema.dict(Schema.object({
    account: Schema.string().default('dsh')
      .description('OVK 账号（记忆库）'),
    user: Schema.string().default('dsh-robot')
      .description('OVK 用户名'),
    apiKey: Schema.string().required()
      .description('该用户的 API Key'),
  })).default({})
    .description('智能体 → OVK user 凭据映射，每个智能体用独立 user 实现记忆隔离'),

  // ── 服务端写入的运行时状态（客户端只读）──
  ovkInstalled: Schema.boolean().default(false),
  ovkVersion: Schema.string().default('?'),
  ovkStatusText: Schema.string().default('检测中...'),
  embeddingModel: Schema.string().default('bge-m3'),
  vlmModel: Schema.string().default('aplan'),
  // ── DSH 连接信息（服务端写入，客户端只读）──
  dshBaseUrl: Schema.string().default('http://127.0.0.1:1933'),
})