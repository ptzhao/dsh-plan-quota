# 在其它电脑上安装 dsh-plan-quota

> 归档：`dsh-plan-quota-2026-11-26-v0.1.0`
> 前提：目标机器装了 **DeepSeek Harness 0.2.2-rc.5** 或同代版本

---

## 先说前提：这个插件依赖什么

**零外部依赖。** `package.json` 里 `dependencies` / `peerDependencies` /
`devDependencies` 全是空的，代码只 import：

- `index.js` → `./src/providers/minimax.js`（自己的文件）
- `client.js` → `require('react')`（宿主自带的 React，从模块表取）

所以**不需要 npm install，不需要构建，不需要联网拉依赖**。
只要 DSH 版本对，装上就能用。

`engines.dsh` 声明为 `>=0.2.0 <0.3.0`。

---

## 方式一：拷目录 + 本地目录安装（最简单，适合自己用）

### 1. 把目录拷过去

把整个 `dsh-plan-quota` 目录复制到目标机器的任意位置，例如：

```
D:\Tools\dsh-plan-quota\
```

（目录里的 `test/` 可以删，不影响运行）

### 2. 装进 profile

**方式 A —— 命令行**（`dsh` 在 PATH 里时）：

```sh
dsh plugin --profile desktop add link:D:/Tools/dsh-plan-quota
```

**方式 B —— 桌面版 GUI**：

打开 **Plugins** 页面 → **Add plugin** → 选择本地目录。

> 桌面版不一定把 `dsh` 加进了 PATH，GUI 方式更稳。

### 3. 重启 DSH

宿主半边（查额度 + 开路由）是启动时加载的 ES 模块，**装完必须重启**。

> 客户端半边会热重载，但宿主半边不会。

### 4. 配 MiniMax 的 key

插件读的是 `ctx.credentials.resolve('MINIMAX_CN_API_KEY')`。
在目标机器上把 key 存进 DSH 凭据服务：

- 界面上：**Settings → Models** → MiniMax / minimax-cn 那一栏填 API Key
- 或者在 profile 的 `cordis.patch.yml` 里声明 provider：

```yaml
- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      minimax-cn:
        apiKeyEnv: MINIMAX_CN_API_KEY
```

插件的 `dsh.client.inject` 依赖 `@deepseek-ai/dsh-client-ui-conversation` 和
`@deepseek-ai/dsh-client-ui-chat` —— 这两个是 DSH 自带的，不用管。

---

## 方式二：打成 tarball 传过去（适合给别人）

### 1. 打包

```sh
cd dsh-plan-quota
npm pack
```

产出 `dsh-plan-quota-0.1.0.tgz`（约 21 KB，`test/` 不会打进去）。

> 用 Windows 自带的 Node 也行：`npm pack`。
> 想用 DSH 自带的 pnpm：
> `node "<DSH安装目录>\resources\runtime\primary-runtime\dependencies\pnpm\bin\pnpm.cjs" pack`

### 2. 传到目标机器

邮件 / 网盘 / U 盘都行，就是个 21 KB 的文件。

### 3. 安装

```sh
dsh plugin --profile desktop add ./dsh-plan-quota-0.1.0.tgz
```

**这一步会自动完成三件事**（实测过）：

1. 往 profile 的 `dependencies` 加 `"dsh-plan-quota": "file:...tgz"`
2. 往 profile 的 `dsh.profile.bundles` 列表追加 `"dsh-plan-quota"`
3. 把插件行插入配置树

然后重启 DSH、配 key（同方式一的第 3、4 步）。

### 卸载

```sh
dsh plugin --profile desktop remove dsh-plan-quota
```

---

## 方式三：发到 npm（适合公开发布）

`dsh-plan-quota` 这个名字**在 npm 上还空着**（已查证）。

```sh
cd dsh-plan-quota
npm publish
```

发布后别人就能：

```sh
dsh plugin --profile desktop add dsh-plan-quota
```

### 发布前要注意的

1. **补上 `repository` / `homepage` / `bugs`** —— Plugin Manager 的条目页会显示
   来源信息，缺了不好看
2. **写一份 `README`** —— 条目页在没有 `meta.detail` 时会回退到包 README
   （本包已有 `docs/DETAIL.md`，`locale/*.json` 里的 `meta.detail` 指向它）
3. **`engines.dsh` 保持 `>=0.2.0 <0.3.0`** —— 不匹配当前 DSH 版本的组合包会被拒绝安装
4. **`icon.svg` 要能正常渲染** —— 本项目自绘的图标还没实际截屏确认过，
   发布前最好在 Plugin Manager 里看一眼

---

## 方式四：走插件市场（面向最终用户）

DSH 的 **Plugins → 发现** 标签页可以浏览第三方插件索引，索引是一份 JSON。
想让别人在 GUI 里搜索到，就得：

1. 把插件发到 npm 或 Git 仓库
2. 写一份索引 JSON（格式见
   `@deepseek-ai/dsh-plugin-market-index` 的 README）
3. 把索引 JSON 放到一个 URL 上
4. 对方在 **Plugins → 发现 → 添加索引源** 里填那个 URL

索引格式的校验规则在 `dsh-plugin-market-index` 包里，本项目没做索引生成器。

---

## 目标机器上的检查清单

```sh
# 1. DSH 版本对不对
dsh --version                      # 需要 0.2.x

# 2. 插件装上没有
dsh --profile desktop --dump-config | grep -A3 plan-quota
# 应该看到：
#   # == dsh-plan-quota
#   - id: dsh-plan-quota
#     name: dsh-plan-quota

# 3. 重启后看界面
#    对话框底部应该多出：◔ 78% 1小时33分钟后重置
```

如果看不到：

- 界面没显示 → 检查 key 配了没（`MINIMAX_CN_API_KEY`）
- 整行消失 → 宿主侧没加载成功，重启 DSH
- 报 `duplicate exact route` → 旧版本残留（0.1.0 之前的版本有这个 bug），
  先 `remove` 再重装

---

## 两台机器的差异

| | 这台 | 其它电脑 |
|---|---|---|
| 插件代码 | `link:D:/AI/dsh-plan-quota`（指向本地目录） | 视安装方式而定 |
| MiniMax key | 已在凭据服务里 | **需要重新配** |
| DSH 版本 | 0.2.2-rc.5 | 需要 0.2.x |
| 其它依赖 | 无 | 无 |

**唯一必须在新机器上重做的是配 MiniMax 的 key** —— 凭据不跟着插件走，
也不该跟着插件走。
