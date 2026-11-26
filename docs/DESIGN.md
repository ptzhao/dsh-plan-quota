# dsh-plan-quota

在 DeepSeek Harness (DSH) 的对话框底部，显示大模型**订阅套餐额度**。

当前实现：**MiniMax（M Plan / TokenPlanMax）**。

后期可扩展：Claude Code 订阅、Kimi Coding、GLM Coding Plan、OpenCode Go 等。

---

## 一、这是什么

在 DSH 对话框底部那一排统计项（`tok/s` · `缓存命中` · 上下文圆环）**后面**，
追加一个额度指示器：

```
⏱ 178 tok/s   🗄 缓存命中 99%   ◔ 63% 1小时10分钟后重置   ◔ 27%
                                    ^^^^^^^^^^^^^^^^^^^^^^^
                                    本插件新增
```

- **14px 圆环** = 剩余额度百分比
- 圆环右侧是**百分比 + 重置倒计时**（`63% 1小时10分钟后重置`）
- **鼠标悬停**弹出深色气泡：**「TokenPlanMax可用额度」**

与现有三项**同源同风格**：共用 `conversation.composer.dock` 插槽，
沿用 DSH 主题 token，明暗模式自动跟随。

> 文案里的「TokenPlanMax」是 MiniMax 控制台上的套餐产品名，
> 由 Host 侧的适配器给出（`planLabel`），中文措辞由 locale 决定，
> 这样以后换厂商只改适配器、不改 UI。

---

## 二、目录结构

```
dsh-plan-quota/
├── package.json              # dsh.bundle.patch + dsh.client
├── cordis.patch.yml          # 插件行声明
├── index.js                  # 宿主半：取凭据 → 查额度 → 开只读路由
├── client.js                 # 浏览器半：注册 composer.dock 条目 + 悬停气泡
├── src/providers/
│   └── minimax.js            # 厂商适配器（新增厂商照这个写）
├── locale/
│   ├── en.json               # 插件元信息（标题/描述），非运行时文案
│   └── zh.json
├── icon.svg                  # 自绘图标
├── test/                     # 不随包发布
│   ├── test-provider.mjs     # 语法/清单检查 + 适配器
│   ├── test-host.mjs         # 宿主半（mock ctx 驱动真实代码）
│   ├── test-toggle.mjs       # 启用 → 停用 → 再启用（曾经的重复路由 bug）
│   ├── test-render.mjs       # 连渲两帧，比较 hook 顺序（曾经的 #310 崩溃）
│   ├── test-locale.mjs       # 复现 Harness 的 locale 查表
│   ├── test-regression.mjs   # 把 index.js 改回旧写法，确认测试会失败
│   └── test-render-regression.mjs  # 同上，针对 client.js 的 hook 顺序
└── docs/
    ├── DETAIL.md             # 插件详情页（Plugin Manager 显示）
    └── DESIGN.md             # ← 本文：设计与实现记录
```

> **运行时文案不在 `locale/*.json` 里** —— 那些 JSON 是给 Plugin Manager
> 读的插件元信息（`meta.title` / `meta.description`）。
> 界面上的文案走 `ctx.locale.register()`，注册在 `client.js` 里。

> 不引入构建工具。`client.js` 直接手写成
> `window.__ModuleLoader__.load({ factory(require) })` 格式，
> CSS 通过 React 元素内联 `<style>`（卸载自动清理）。
> 参考 DSH 自带模板 `templates/decoration/`，那个 client.js 只有 686 字节。

---

## 三、位置：为什么是 `conversation.composer.dock`

DSH 的 Web/桌面界面是 React + Slot 架构，插件不写 DOM，只注册插槽。

源码定位（`app.asar` 内 `@deepseek-ai/dsh` 0.2.2-rc.5）：

| 界面元素 | 源码 | slot entry |
|---|---|---|
| `⏱ 177 tok/s` | `dsh-client-ui-chat/src/client/chat/StatsPills.tsx` → `ActivityPill` | id=`activity` order=0 |
| `🗄 缓存命中 98%` | 同上 → `UsagePill` | id=`usage` order=1 |
| `◔ 16%` 上下文圆环 | `dsh-client-ui-conversation/src/client/skeleton/ContextMeter.tsx` | 非 entry，直接写在 dock 容器 |

`StatsPills.tsx` 文件头注释明确写着：

> Composer statistics pills, each its own `conversation.composer.dock` list entry
> (activity, usage) **so a plugin can replace or add one pill by id**.

插槽基数是 `list`（`dsh-client-ui-conversation/src/client/apply.ts:477`），
按 `order` 升序排列 → 我们注册 `order: 2` 即紧跟「缓存命中」之后。

```ts
ctx.slots.inject('conversation.composer.dock', function* () {
  yield ctx.slots.register({
    name: 'conversation.composer.dock',
    id: 'plan-quota',
    order: 2,
    locale: 'plan-quota',
  }, PlanQuotaPill)
})
```

### 排除的其他位置

- ❌ `shell.bottom`（三栏下方整行）—— 会另起一行，不符合「放在那一排后面」
- ❌ `shell.overlay`（浮层）—— 位置不对
- ❌ `conversation.input.activity`（模型选择器旁）—— 位置不对

---

## 四、数据源：MiniMax

### 4.1 端点

```
https://api.minimaxi.com/v1/token_plan/remains      ← 用这个
https://api.minimax.cn/v1/token_plan/remains        ← 等价备选
https://api.minimax.io/v1/token_plan/remains        ← 国际站，国内账号不通
```

请求头：`Authorization: Bearer <key>`、`Accept: application/json`

### 4.2 认证：API key 就够

**实测确认**（2026-11-25，用 DSH 现有的 MiniMax key）：

| 端点 | `base_resp.status_code` | 结果 |
|---|---|---|
| `api.minimaxi.com/v1/token_plan/remains` | 0 | ✅ 990 bytes |
| `api.minimax.io/v1/token_plan/remains` | 2049 | ❌ `invalid api key` |

**不需要**浏览器 Cookie。参考项目 `D:\Daozai\daozai.exe` 用的是 CDP 抓
`sessionid_ss` Cookie（因为它要支持 12 家厂商、每家凭据方式不同），
我们只需要 MiniMax，直接用 API key。

凭据来源：`ctx.credentials.resolve('MINIMAX_CN_API_KEY')`
—— 这是 `~/.dsh/profiles/desktop/cordis.patch.yml` 里 `minimax-cn` provider
已经配好的引用名，**同一个 key，不用重复配置**。

> ⚠️ 凭据只在内存中使用，不写任何磁盘文件。
> `~/.dsh/.credentials.yaml` 是凭据目录，工具层直接拒绝读写。

### 4.3 响应结构（实测）

```json
{
  "model_remains": [
    {
      "model_name": "general",
      "start_time": 1795608000000,
      "end_time": 1795622400000,
      "remains_time": 5612052,
      "current_interval_remaining_percent": 78,
      "current_interval_status": 1,
      "current_interval_total_count": 0,
      "current_interval_usage_count": 0,
      "weekly_start_time": 1795363200000,
      "weekly_end_time": 1795968000000,
      "weekly_remains_time": 351212052,
      "current_weekly_remaining_percent": 100,
      "current_weekly_status": 3,
      "current_weekly_total_count": 0,
      "current_weekly_usage_count": 0
    },
    { "model_name": "video", "...": "..." }
  ],
  "base_resp": { "status_code": 0, "status_msg": "success" }
}
```

### 4.4 两个必须注意的坑

**① 必须按 `model_name === 'general'` 选条目，不能取 `[0]`**

数组里有 `general` 和 `video` 两条。实测 `video` 的
`current_interval_remaining_percent` 是 `100` —— 取错了会永远显示 100%。

**② 必须判 `base_resp.status_code`**

MiniMax 的业务错误也包在 HTTP 200 里。不判就会把
`invalid api key` 读成「额度 0%」。

### 4.5 字段语义（实测推导）

实测时刻 `2026-11-25 22:26:39 +08:00`：

```
interval start_time = 2026-11-25 20:00:00   ← 对齐本地整点
interval end_time   = 2026-11-26 00:00:00   → 窗口 240 分钟
remains_time        = 5612052 ms = 1.556 h
end_time - now      = 1.556 h                ← 与 remains_time 一致 ✓
weekly: 2026-11-23 00:00 → 2026-11-30 00:00  = 7.00 天 ✓
```

| 字段 | 用途 |
|---|---|
| `current_interval_remaining_percent` | 5 小时窗口剩余%（圆环填充） |
| `remains_time` | 距重置的毫秒数（倒计时，**服务端给的，比本地时钟准**） |
| `end_time` | 窗口结束绝对时刻（tooltip 显示精确重置时间） |
| `current_weekly_remaining_percent` | 周窗口剩余%（tooltip） |
| `weekly_remains_time` | 周窗口剩余时长（tooltip） |

### 4.6 ⚠️ 关于「5 小时」的坑

MiniMax 官方文档写的是 **5-hour window**，但**实测是 4 小时**（240 分钟），
且窗口对齐本地整点（20:00 → 次日 00:00），不是"首次使用起算"。

> 官方：<https://platform.minimax.io/docs/m-plan/usage-rules>
> 官方还说两个窗口（5 小时 / 周）**独立重置**、未用完不结转、
> 文本模型要求两个窗口都有余额才能用。

**决定：UI 文案不写时长。** 用「可用额度」而不是「5小时可用额度」，
避开官方口径与实测的冲突。剩余时长（`1小时33分钟后重置`）是实打实的信息。

### 4.7 其他参考项目

`D:\Daozai\daozai.exe`（Rust）的额度模块 `src\plan_quota.rs`，
支持 12 家厂商归一到一个通用模型：

```
Codex | Claude | Kimi | Grok Bot | Gemini | ZCode | WorkBuddy
DeepSeek | OpenCode Go | MiniMax | GLM | One API
```

它的通用模型：

```rust
struct PlanQuota {
    plan_type: String,            // rate_limit | ...
    rate_limit: RateLimit,        // primary_window / secondary_window / additional_rate_limits
    usages: Vec<Usage>,           // limit_5h(5) | limit_7d(7) | limit_month_total | limit_month_code
}
struct Usage {
    used_ratio: f64,
    reset_time: i64,
    time_unit: String,
    detail: ...,
}
```

**这个 `PlanQuota` / `Usage` 结构就是我们扩展其他厂商时要对齐的目标模型。**
新增一家厂商 = 实现一个 adapter，把厂商响应映射到这两个结构。

---

## 五、样式：完全对齐现有三项

### 5.1 pill 容器

抄 `dsh-client-ui-chat/src/client/chat/StatsPills.module.css`：

```css
.anchor {
  display: inline-flex;
  min-width: 0;
  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));
}

.pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  max-width: 100%;
  padding: 1px 8px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-variant-numeric: tabular-nums;   /* 数字等宽，百分比不跳动 */
  line-height: inherit;
  white-space: nowrap;
}

.pill svg { width: 14px; height: 14px; flex: none; }
```

### 5.2 圆环

抄 `dsh-client-ui-conversation/src/client/skeleton/ContextMeter.module.css` 的几何，
颜色自定义（它默认是中性灰）：

```css
.track { fill: none; stroke: var(--dsw-alias-border-l3); stroke-width: 2; }
.fill  { fill: none; stroke-width: 2; stroke-linecap: round; }
```

```jsx
const RADIUS = 5.5, CIRC = 2 * Math.PI * RADIUS
<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden>
  <circle className={css.track} cx="7" cy="7" r={RADIUS} />
  <circle className={css.fill} cx="7" cy="7" r={RADIUS}
    strokeDasharray={`${CIRC * pct / 100} ${CIRC}`}
    transform="rotate(-90 7 7)" />
</svg>
```

### 5.3 额度档位配色

```
≥ 30%  → var(--dsw-alias-state-success-primary)   绿
≥ 10%  → var(--dsw-alias-state-warn-primary)      琥珀
< 10%  → var(--dsw-alias-state-error-primary)     红
```

主题明暗两套都有
（`dsh-client-ui-theme/src/styles/design-platform.css:277-297` 亮 / `429-449` 暗）。

### 5.4 ⚠️ 图标必须自绘

官方 `practices.md` 明令：

> Do not `require('@deepseek-ai/dsh-client-ui-primitives')` or load any other
> Harness Client package as a module... Write your own controls instead.

圆环本身就是 SVG，正好不需要额外图标。

### 5.5 悬停气泡（Tooltip）

气泡是**自写的**，没有 import 宿主的 `Tooltip` 组件。
按上面的规则，抄它的 CSS 和行为。

**样式**（抄 `dsh-web-frontend` 里的 `._bubble_gm1ra_1`）：

```css
.pq-bubble {
  display: inline-flex;
  align-items: safe center;
  gap: 8px;
  position: fixed;
  z-index: 1100;
  width: max-content;
  padding: 3px 7px;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-tooltip-bg);
  color: var(--dsw-alias-tooltip-label);
  font-size: 13px;
  line-height: 20px;
  white-space: pre-line;
  pointer-events: none;
  animation: pq-tooltip-in 0.15s var(--ds-ease-in-out);
}
```

**定位用 CSS anchor positioning，不用 JS 测量。**

锚点元素上写 `anchor-name`，气泡上写 `position-anchor`（同一个名字），
气泡再用 `anchor(top)` / `anchor(left)` 这些函数定位：

```css
.pq-anchor { anchor-name: --dsh-plan-quota-pill; }
.pq-bubble {
  position-anchor: --dsh-plan-quota-pill;
  position-area: none;
  top: calc(anchor(top) - 8px);
  left: anchor(left);
  translate: -50% -100%;
  position-try-fallbacks: --dsh-plan-quota-below, --dsh-plan-quota-right;
}
@position-try --dsh-plan-quota-below {
  top: calc(anchor(bottom) + 8px);
  align-self: start;
  translate: -50% 0;
}
```

> ⚠️ `anchor-name` 必须写成**字面量**（dashed-ident），不能写
> `anchor-name: var(--x)` —— 宿主自己也是内联写字符串：
> `style={{ anchorName: Oe }}`。

**为什么不用 JS 测量**：第一版用 JS 算 `left`/`top`，结果气泡**永远不出现**。

原因：气泡和 `hovered` 状态在**同一次渲染**里挂载，定位 effect 跑的时候
气泡的 ref 还是空的；effect 又只在 `hovered`/`payload` 变化时才重跑，
于是气泡一直停在 `visibility: hidden` 且 `left: 0; top: 0`。

CSS anchor positioning 没有这个问题 —— 浏览器自己算，元素一挂载就到位。

**兜底**：`position-try-fallbacks` 让气泡在放不下时自动改到下方或右侧。

> 宿主自己的 Tooltip 用的是 JS 测量（`dsh-web-frontend` 里的 `yH()` 函数），
> 但菜单用的是 CSS anchor positioning（`._portal_70kcw_43`）——
> 两条路都可行，CSS 这条代码更少、也不会有 ref 时序问题。

**前提**：CSS anchor positioning 需要 Chromium 125+。
本机 Electron 44.7 / Chromium 152，满足。

**另外注意**：`position: fixed` 的定位参照物是视口，所以**祖先链上不能有
`transform` / `filter` / `contain`** —— 否则那个祖先会成为包含块，气泡被裁。
宿主在 `ConversationRoot.module.css` 里特意注明了这一点：

> Flex, NOT absolute+transform: a transform would make this box the containing
> block for position:fixed descendants (pickers/modals), shrinking them.

---

## 六、轮询策略

### 6.1 Token 开销：零

- `dsh-token-meter` 只统计 **LLM 请求/响应**（`surface-fold.ts` / `turn-usage.ts`）
- 插件注册的 HTTP 路由走 `dsh-host-webserver`，**不进任何 usage 投影**
- `token_plan/remains` 是查额度接口，**不调模型**，也不消耗 5 小时窗口额度

实测响应体 990 bytes。

### 6.2 三层保护

| 层 | 行为 |
|---|---|
| 宿主 | 60s TTL 缓存 + in-flight 去重（多标签页只打一次 MiniMax） |
| Client | 60s fetch 宿主路由；**倒计时本地 30s tick**（不跟网络走） |
| 页面 | `visibilitychange` 隐藏时暂停，回前台立即刷新 |

### 6.3 定时器必须归 effect 管

```js
ctx.effect(() => {
  const id = setInterval(tick, 30_000)
  return () => clearInterval(id)   // ← 必须有
})
```

官方 `practices.md`：

> Register every resource inside `apply` with `ctx.effect` or `ctx.on`
> and return its cleanup.

---

## 七、宿主信任栅栏

只读路由也要接宿主的信任判定：

```js
export const inject = ['webServer', 'credentials', 'connection']

// handler 开头
const conn = ctx.connection
if (conn?.requestRejection) {
  const code = conn.requestRejection(req)
  if (code !== undefined && code !== null && code !== false) {
    res.statusCode = 403
    res.end()
    return
  }
}
```

参考 `dsh-whale-widget` 的 `selfRejection` / `writeRejection` 逻辑
（它的写接口还要额外限制回环地址；我们只有只读接口，风险更低）。

---

## 八、扩展其他厂商的路线

### 8.1 统一模型

对齐 Daozai 的 `PlanQuota` / `Usage`：

```js
{
  provider: 'minimax-cn',
  planName: 'MiniMax M Plan',      // 完整名，给 tooltip 详情用
  planLabel: 'TokenPlanMax',        // 产品标签，嵌进 locale 模板
  windows: [
    { key: 'interval', label: '5h', remainingPct: 78, remainsMs: 5612052, resetAt: 1795622400000 },
    { key: 'weekly',  label: '周', remainingPct: 100, remainsMs: 351212052, resetAt: 1795968000000 },
  ],
}
```

### 8.2 已知可用的其他厂商端点

（来自 `D:\Daozai\daozai.exe` 与 `dsh-whale-widget` 的实测模板）

| 厂商 | 端点 | 认证 | 备注 |
|---|---|---|---|
| MiniMax CN | `api.minimaxi.com/v1/token_plan/remains` | API key | ✅ 已实现 |
| MiniMax Intl | `api.minimax.io/v1/token_plan/remains` | API key | 国内账号不通 |
| OpenCode Go | `opencode.ai/zen/go/v1/usage` | API key | 多窗口 rolling/weekly/monthly |
| Kimi Coding | `api.kimi.com/coding/v1/usages` | API key | `usage.remaining` / `usage.limit` |
| GLM Coding | `open.bigmodel.cn/api/monitor/usage/quota/limit` | API key（**不带 Bearer**） | 按 `type`+`unit` 选条目 |
| Z.ai | `z.ai/api/monitor/usage/quota/limit` | API key | GLM 国际版 |

> 各家字段结构差异大，adapter 逐个写。
> Daozai 用「后缀解析器」（`_remaining_percent` / `_total_count` / `_usage_count`）
> 复用同一套提取逻辑，值得借鉴。

### 8.3 扩展时的注意事项

- **窗口要能合并显示**：不同厂商窗口数不同（MiniMax 2 个、OpenCode Go 3 个），
  UI 要能只显示主窗口 + 把其余放 tooltip
- **百分比语义**：MiniMax 给「剩余%」，GLM 给「已用%」，
  归一化时统一成「剩余%」
- **`reset_time` 单位**：Daozai 的通用模型用 `time_unit` 字段区分，
  MiniMax 是毫秒、OpenCode Go 是 ISO 字符串 —— adapter 里统一成毫秒
- **非订阅账号**：买了资源包（而非订阅）的账号查不到额度，
  厂商返回类似「当前用户不存在 coding plan」—— 这时应隐藏该条目而不是显示 0%

---

## 九、踩过的坑

### 9.1 locale id 是 `zh`，不是 `zh-CN` ⚠️

**症状**：插件显示出来了，但文案是英文，界面上其它部分都是中文。

**原因**：DSH 的 locale 服务只内置两个 locale id：

```ts
// dsh-client-locale/src/locale-settings.ts
export const LOCALE_IDS = ['zh', 'en'] as const
// dsh-client-locale/src/client/index.ts
const BUILT_IN_LOCALE_METADATA = {
  zh: { label: '中文', fallback: 'en' },
  en: { label: 'English' },
}
```

我在字典里用了 `'zh-CN'` 这个键。它**注册成功了**（`localeKey()` 只做小写化，
`LOCALE_ID_PATTERN` 也允许 `zh-CN`），但没有任何 locale 会切到它，
所以查表时走了 `zh → en` 的回退链，永远读到英文。

**修法**：字典键必须是 `zh` 和 `en`：

```js
ctx.locale.register('plan-quota', {
  zh: { 'quota.title': '可用额度', ... },
  en: { 'quota.title': 'Quota', ... },
})
```

> `test/test-locale.mjs` 复现了 Harness 的查表逻辑，能同时验证修好的行为
> 和原来那个 bug 的表现。

### 9.2 `t` 由渲染器合成，不要自己注入

注册项声明 `locale: 'plan-quota'` 之后，渲染器会自己合成 `t` 并作为 prop 传进来：

```ts
// dsh-client-ui-renderer/src/client/scoped-slots.tsx
if (entry.locale !== undefined) {
  const face = host.locale
  if (face === undefined) throw new SlotAssemblyError(...)
  kit['t'] = localeSeat(face, entry.locale)
}
```

我一开始写成了 `inject: () => ({ props: { t } })` —— inject face 里
**没有 `props` 字段**（`props` 是 slot 级 inject 的字段），
等于同时传了一个不存在的 `t` 和一个真的 `t`。去掉 inject，只留 `locale: NS` 即可，
和 `ui-chat` 的两个 pill 完全一致。

### 9.3 改客户端代码不需要重启

`dsh-client-hmr` 会热重载浏览器 bundle。改完 `client.js` 等几秒，
Electron 的 Code Cache 里会出现新的 revision 记录。

**但 Host 半边需要重启**：`index.js` 是 ES 模块，在进程启动时就加载了。
新装的 bundle 如果安装时机晚于 Host 启动，必须重启 DSH 才能让路由生效。

### 9.4 ⚠️ 路由必须注册在 `ctx.effect` 里

**症状**：插件第一次装好能用，但在 Plugins 页面**关掉再打开**（或任何一次
重新激活）就报：

```
dsh: warning: 1 entry did not activate dsh-plan-quota (dsh-plan-quota):
Error: webserver: duplicate exact route "/dsh-plan-quota/quota.json"
```

**原因**：我原来直接调 `ctx.webServer.register(...)`，没有放进 effect：

```js
// ❌ 错误：disposer 没人调用，路由永远留在表里
ctx.webServer.register({ kind: 'exact', path: ROUTE_PATH, handler: ... })
```

`webserver` 的路由表对 `(kind, path)` 是唯一的
（`dsh-host-webserver/src/index.ts:448`）：

```ts
register(route) {
  const table = route.kind === 'exact' ? this.exact : this.prefixes
  if (table.has(route.path)) {
    throw new Error(`webserver: duplicate ${route.kind} route "${route.path}"`)
  }
  ...
}
```

插件被停用时，Host 会 dispose 这个行注册过的 effect。
路由注册**不在 effect 里** ⇒ disposer 永远不会跑 ⇒ 旧路由留在表里；
重新激活时新实例再注册一次 ⇒ 撞车。

**修法**（官方 `practices.md` 的原话：
*"Register every resource inside `apply` with `ctx.effect` or `ctx.on`
and return its cleanup."*）：

```js
// ✅ 正确
ctx.effect(() => ctx.webServer.register({
  kind: 'exact',
  path: ROUTE_PATH,
  handler: async (req, res) => { ... },
}), 'plan-quota: quota route')
```

`ctx.effect` 返回的正是 `register()` 的 disposer，停用时路由被移除。

**回归测试**：`test/test-toggle.mjs` 复现「启用 → 停用 → 再启用」，
`test/test-regression.mjs` 把 `index.js` 改回旧写法，确认测试**会失败**并给出
同样的报错信息 —— 这样以后谁再把注册挪出 effect，测试会拦下来。

### 9.5 验证路由是否注册：401 vs 404

Web 服务器整体在鉴权网关后面，非浏览器客户端请求任何路由都拿 401。
判断路由有没有注册要看状态码：

```
/dsh-plan-quota/quota.json          → 401   ← 已注册（被鉴权挡住）
/dsh-plan-quota-nonexistent/x.json  → 404   ← 没注册
```

### 9.6 ⚠️ hook 必须全部在 early return 之前

**症状**：插件行激活失败，控制台报：

```
slot entry crashed in 'conversation.composer.dock': Error: Minified React error #310
```

**原因**：`useMemo` 写在了 `if (!usable) return null` **之后**。

第一帧还没有数据（`payload === null`）⇒ 提前 return ⇒ **`useMemo` 没跑**；
第二帧数据到了 ⇒ 不提前 return ⇒ `useMemo` 跑了。
React 看到两次渲染的 hook 数量/顺序不一致就抛错。

React 的生产构建把这个错误折叠成 #310
（"Objects are not valid as a React child"），
真实原因却是 hook 顺序变了 —— 报错信息很有误导性。

**修法**：所有 hook 放在任何 early return **之前**：

```js
// ✅ 先跑完所有 hook
const bubbleText = useMemo(() => { ... }, [planLabel, t])
if (!usable || percent === null) return null
// 再返回 UI
```

> `practices.md` 也提到过这一类：「A plugin that subscribes, rescans, or writes
> DOM itself bypasses that incremental machinery.」—— hook 顺序是 React 的
> 硬约束，和 DSH 的增量渲染是一回事。

**回归测试**：`test/test-render.mjs` 连渲两帧（数据到达前/后），比较两帧的
hook 序列；`test/test-render-regression.mjs` 把 `client.js` 改回旧写法，
确认测试**会失败**并报出「hook order changed between renders」。

顺带把根 `<React.Fragment>` 换成了普通 `<span className="pq-root">`：
宿主自己的组件都是单根返回，少一层 Fragment 也少一个出错点。

---

## 十、当前状态（2026-11-26 归档）

### 能用的部分

- 对话框底部那一排末尾显示 `◔ 78% 1小时33分钟后重置`
- 圆环颜色随额度变化（绿 → 琥珀 → 红）
- 悬停弹出气泡「TokenPlanMax可用额度」
- 60 秒刷新一次，倒计时本地走，不消耗套餐额度

### 已知不完美

1. **气泡的精确位置**由浏览器的 CSS anchor positioning 决定，
   位置随字体和系统缩放略有差异，可以接受但不是像素级对齐宿主的 Tooltip。
2. **只显示 5 小时窗口**。周窗口（`current_weekly_remaining_percent`）
   数据层已经解析出来了，但 UI 没有展示。
3. **只支持 `minimax-cn`**。国际站的端点也是通的（需要国际站 key）。
4. **插件图标在 Plugin Manager 里的渲染效果没有实际截屏确认过**。
5. **气泡用自己写的 `onPointerEnter`**，没有用宿主的 `Tooltip` 组件
   （官方 `practices.md` 禁止 import 宿主组件）。
   触摸设备上不触发气泡（`pointerType === 'touch'` 时忽略）。

### 归档时的环境状态

- DSH：`app.asar` 内 `@deepseek-ai/dsh` 0.2.2-rc.5
- Electron 44.7.0 / Chromium 152（CSS anchor positioning 需要 125+）
- 安装方式：`dsh plugin --profile desktop add link:D:\AI\dsh-plan-quota`
- 7 个测试文件全部通过（见第十一节）

---

## 十一、待办

- [x] 确认端点与认证（实测通过）
- [x] 确认字段语义（实测推导）
- [x] 确认 UI 位置（`composer.dock` order 2）
- [x] 确认文案（圆环 + 百分比 + 重置倒计时；tooltip 只显示套餐名）
- [x] 写 `package.json` / `cordis.patch.yml` / `index.js` / `client.js`
- [x] 画 `icon.svg`
- [x] 写 `locale/en.json` / `locale/zh.json`
- [x] 写 `docs/DETAIL.md`
- [x] `plugin_manager install_bundle` 安装
- [x] 重启 DSH，宿主半边生效
- [x] 修 locale id（`zh-CN` → `zh`）
- [x] 修重复路由（注册放进 `ctx.effect`）
- [x] 修 React #310（hook 全部放在 early return 之前）
- [x] 气泡改成 CSS anchor positioning
- [x] 确认周窗口数据也拿到了（`current_weekly_remaining_percent` 已解析）

### 后续可做

- [ ] 加 `/quota` 斜杠命令（用 `ctx.commands`，参考 `dsh-pet` 的 `/balance`）
- [ ] 扩展其他厂商（见第八节的端点表）
- [ ] 周窗口单独一个进度条
- [ ] 图标在 Plugin Manager 里的实际渲染效果确认
- [ ] 气泡位置与宿主 Tooltip 精确对齐

---

## 十二、参考资料

- DSH 插件模板：`app.asar/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/templates/decoration/`
- Slot 契约：`app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-conversation/src/client/contract/slots.ts`
- Dock 注册范例：`app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-chat/src/client/apply.ts:343`
- 样式范例：`.../dsh-client-ui-chat/src/client/chat/StatsPills.module.css`
- 圆环范例：`.../dsh-client-ui-conversation/src/client/skeleton/ContextMeter.tsx` + `.module.css`
- 主题 token：`.../dsh-client-ui-theme/src/styles/design-platform.css`
- Web 客户端架构：`app.asar/dsh/node_modules/@deepseek-ai/dsh/docs/subsystems/web-client.zh.md`
- Slot 体系：`app.asar/dsh/node_modules/@deepseek-ai/dsh/docs/subsystems/slots.zh.md`
- MiniMax 用量规则：<https://platform.minimax.io/docs/m-plan/usage-rules>
- 同类实现：`D:\Daozai\daozai.exe`（Rust，`src\plan_quota.rs`）
- 同类实现：`~/.dsh/profiles/desktop/node_modules/dsh-whale-widget`（JS，老派 DOM 注入做法）
