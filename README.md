# dsh-plan-quota

在 DeepSeek Harness (DSH) 的对话框底部，显示大模型**订阅套餐额度**。

```
⏱ 178 tok/s   🗄 缓存命中 99%   ◔ 63% 1小时10分钟后重置   ◔ 27%
                                    ^^^^^^^^^^^^^^^^^^^^^^^
                                    本插件（悬停显示详情）
```

圆环 = 剩余额度百分比，颜色随额度变化（绿 → 琥珀 → 红）。
**鼠标悬停**弹出气泡：**「TokenPlanMax可用额度」**。

当前支持 **MiniMax M Plan（TokenPlanMax）· 国内站**。

---

## 安装

**从源码仓库**（推荐，无需 npm）：

```sh
dsh plugin --profile desktop add git+https://github.com/<你的账号>/dsh-plan-quota.git
```

**从 npm**：

```sh
dsh plugin --profile desktop add dsh-plan-quota
```

**本地目录**（开发用）：

```sh
dsh plugin --profile desktop add link:/绝对路径/dsh-plan-quota
```

装完**需要重启 DSH**：宿主半边（查额度 + 开路由）是启动时加载的 ES 模块。

然后在 **Models** 页面填上 MiniMax 的 API Key（见下方「配置」）。

**在其它电脑上安装**（拷目录 / tarball / npm / 插件市场）见
[`docs/DISTRIBUTION.md`](docs/DISTRIBUTION.md)。

**发布到 GitHub**（建仓库 / 推送 / 生成插件市场索引）见
[`docs/GITHUB.md`](docs/GITHUB.md)。

---

## 配置

插件从 DSH 凭据服务读 `MINIMAX_CN_API_KEY` —— 就是 `minimax-cn` provider
已经在用的那把 key，**不需要额外配置**。

在 **Models** 页面存好这把 key 即可：

```yaml
# ~/.dsh/profiles/desktop/cordis.patch.yml
- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      minimax-cn:
        apiKeyEnv: MINIMAX_CN_API_KEY
```

凭据只在内存中使用，插件不往磁盘写任何明文。

---

## 数据来源

```
GET https://api.minimaxi.com/v1/token_plan/remains
Authorization: Bearer <MINIMAX_CN_API_KEY>
```

响应里的 `model_remains` 数组按 `model_name` 区分模型组，
聊天模型在 `general` 条目下（**不能取 `[0]`**）。

厂商适配器在 `src/providers/`，每个厂商把自己的响应映射到统一结构：

```js
{
  ok: true,
  planName: 'MiniMax M Plan',
  planLabel: 'TokenPlanMax',
  windows: [
    { key: 'interval', label: '5h', remainingPct: 63, remainsMs: 5_800_000, resetAt: 1795622400000 },
    { key: 'weekly',  label: 'weekly', remainingPct: 100, remainsMs: 349_856_085, resetAt: 1795968000000 },
  ],
}
```

新增一家厂商 = 在 `src/providers/` 加一个适配器，照着 `MINIMAX_CN` 写。

---

## 刷新与开销

- 厂商每 **60 秒**问一次；宿主侧同样 TTL 缓存，多个标签页只打一次
- 倒计时在浏览器本地每 30 秒重算，不跟着网络走
- 页面隐藏时暂停轮询，回到前台立即刷新

查额度**不调模型**，不消耗套餐额度，也不计入 DSH 的 token 统计
（DSH 只统计 LLM 请求/响应）。

---

## 开发

```sh
# 跑测试
node test/test-provider.mjs          # 语法/清单 + 适配器离线用例
MINIMAX_API_KEY=<key> node test/test-provider.mjs   # 追加真实接口检查
node test/test-host.mjs              # 宿主半：mock ctx 驱动真实代码
node test/test-toggle.mjs            # 启用 → 停用 → 再启用
node test/test-render.mjs            # 连渲两帧，比较 hook 顺序
node test/test-locale.mjs            # 复现 Harness 的 locale 查表逻辑
node test/test-regression.mjs        # 确认上面的测试能抓住已修的 bug
node test/test-render-regression.mjs # 同上，针对客户端的 hook 顺序

# 生成插件市场索引
node scripts/setup-validator.mjs     # 把 Harness 的校验器取出来
node scripts/make-market-index.mjs https://github.com/<你的账号>/dsh-plan-quota
```

密钥只从环境变量读，仓库里没有明文凭据。

---

## 文档

| 文档 | 内容 |
|---|---|
| [`docs/DESIGN.md`](docs/DESIGN.md) | 设计与实现记录：选型依据、字段语义实测、样式规范、踩过的坑 |
| [`docs/DISTRIBUTION.md`](docs/DISTRIBUTION.md) | 在其它电脑上安装 |
| [`docs/GITHUB.md`](docs/GITHUB.md) | 发布到 GitHub |
| [`docs/DETAIL.md`](docs/DETAIL.md) | 插件详情页（Plugin Manager 显示） |

---

## 许可

MIT
