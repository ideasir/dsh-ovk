# dsh-ovk

**DSH × OpenViking 长期记忆桥接插件**

为 [DeepSeek Harness](https://github.com/deepseek-ai/dsh)（DSH）提供长期记忆能力：语义检索历史记忆、写入值得保留的信息、多智能体记忆完全隔离。

> 本版本（`0.1.0-rc.7`）适配 DSH **rc.7**，兼容**最新版 DSH**。

---

## ✨ 功能特性

| 能力 | 说明 |
|------|------|
| 🧠 **语义检索** | `ovk_find` —— 通过 OpenViking 向量引擎检索历史记忆（偏好、实体、事件、案例等） |
| ✍️ **记忆写入** | `ovk_remember` —— 把重要事实沉淀为可跨会话检索的长期记忆 |
| 📊 **状态查询** | `ovk_status` —— 查看连接状态、记忆总量与分类分布 |
| 🔒 **多智能体隔离** | 每个智能体（agent preset）使用独立 OVK user 凭据，记忆完全隔离，互不可见 |
| 🛡️ **Root Key 不落盘** | 管理员密钥按需输入、用完即弃，绝不持久化到磁盘 |
| 🎛️ **设置面板** | 服务状态指示灯、一键检测、Root Key 展示、User Key 保存/断开 |
| 📖 **内置 Skill** | `ovk-memory` —— 智能体自动了解工具用法与工作流 |

---

## 🏗️ 架构

```
┌────────────────────────────────────────────┐
│              DSH（DeepSeek Harness）        │
│                                            │
│  ┌────────── dsh-ovk 插件 ──────────────┐  │
│  │  tools: ovk_find/ovk_remember/status │  │
│  │  systemPrompt: ovk:memory            │  │
│  │  settings: ovk 命名空间               │  │
│  │  remote: ovkRemote 服务               │  │
│  │  skill: ovk-memory                    │  │
│  └───────────────────────────────────────┘  │
│                                            │
│  ┌─────── 智能体 A ───────┐ ┌────── 智能体 B  ───────┐
│  │  user: agent-a 的 Key  │ │  user: agent-b 的 Key  │
│  └──────────┬─────────────┘ └──────────┬─────────────┘
└─────────────┼──────────────────────────┼─────────────┘
              ▼                          ▼
      ┌──────────────┐          ┌──────────────┐
      │ OVK 账号: A  │          │ OVK 账号: B  │
      │ 记忆完全隔离   │          │ 记忆完全隔离   │
      └──────────────┘          └──────────────┘
```

### 智能体隔离机制

- OVK 采用 **账号（Account）→ 用户（User）→ API Key** 层级
- 每个智能体 preset 配置独立的 OVK user 凭据（`agentUsers` 映射）
- 工具执行时自动解析当前智能体 → 使用对应 User Key → 数据天然隔离
- `global: true` 参数可跳过隔离，查询共享记忆空间

---

## 🚀 安装

```bash
# 方式一：从 npm / 你的 registry 安装
npm install dsh-ovk

# 方式二：本地开发
git clone https://github.com/<你的用户名>/dsh-ovk.git
cd dsh-ovk
pnpm install
```

安装后，插件通过 `cordis.patch.yml` 自动挂载到 DSH composition。

---

## 🔧 配置

配置项在 `cordis.patch.yml` 中（全部可选，带默认值）：

```yaml
- insert:
    - id: ovk
      name: dsh-ovk
      config:
        baseUrl: http://127.0.0.1:1933      # OVK 服务地址
        ovkRemoteUrl: ''                     # 远程地址（留空=本机）
        autoContext: false                   # 自动注入近期记忆到上下文
        maxMemories: 3                       # 自动注入条数上限
        findTimeoutMs: 15000                 # 检索超时（毫秒）
        # 智能体隔离配置（可选）
        # agentUsers:
        #   standard:
        #     account: <账号>
        #     user: <用户>
        #     apiKey: <User Key>
```

### 前置条件

需要一个运行中的 [OpenViking](https://openviking.com)（OVK）服务。插件支持一键安装（设置面板内），或手动安装：

```bash
curl -fsSL https://openviking.com/install.sh | bash
```

安装后 Root Key 位于 `/root/.openviking/ov.conf` 的 `server.root_api_key`。

---

## 📖 使用指南

### 首次连接

1. 打开 DSH 设置 → **OVK 记忆系统**
2. 点击 **"检测 OVK 服务"** → 确认服务正常运行，复制 Root Key（仅展示，不持久化）
3. 打开 OVK Studio（侧边栏按钮）→ 用 Root Key 创建**独立记忆库**（每个智能体一个账号）
4. 获取该记忆库的 **User Key**
5. 回设置面板 → 粘贴 User Key → **保存** → 变灰只读，即完成连接

### 工具用法

```
ovk_find(query="用户的项目偏好")
ovk_find(query="之前怎么部署的", global=true)   # 跳过隔离查共享空间
ovk_remember(content="用户喜欢用 React", tags="技术栈")
ovk_status
```

更多细节见内置 Skill `ovk-memory`（智能体可自动加载）。

---

## 🔐 安全设计

| 项目 | 设计 |
|------|------|
| **Root Key** | 不落盘。仅检测服务时展示，或管理操作时临时输入，用完即弃 |
| **User Key** | 持久化到 `/root/.dsh/ovk-user.conf`（仅当前连接用户） |
| **智能体隔离** | 每个智能体独立 user + API Key，数据天然隔离 |
| **无隐式降级** | 未配置凭据时工具明确报错，绝不静默回退到其它用户 |
| **重装恢复** | 重装插件不丢连接（`ovk-user.conf` 独立于插件目录）；全删后可用 Root Key 重连旧库 |

---

## 🛠️ 技术栈

- [DeepSeek Harness](https://github.com/deepseek-ai/dsh) —— Cordis 插件架构
- OpenViking —— 长期记忆后端
- DSH SDK：`dsh-tools` / `dsh-settings` / `dsh-system-prompt` / `dsh-typert-protocol`

---

## 📄 License

[MIT](./LICENSE)