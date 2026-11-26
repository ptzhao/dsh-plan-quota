# 发布到 GitHub

把这个插件做成公开仓库、让别人能直接安装。

---

## 一、准备工作

### 1. 确认仓库已经初始化

```sh
cd dsh-plan-quota
git log --oneline -1
```

### 2. 想清楚仓库地址

下文用 `https://github.com/ptzhao/dsh-plan-quota` 举例。
**换成你自己的**。

仓库名建议就用 `dsh-plan-quota` —— 和 npm 包名一致，好记也好搜。

---

## 二、创建 GitHub 仓库

在 <https://github.com/new> 新建仓库：

| 项 | 填什么 |
|---|---|
| Repository name | `dsh-plan-quota` |
| Visibility | **Public**（要别人能装就得公开） |
| Initialize this repository with | **都不要勾**（本地已经有 README 和 LICENSE 了） |

> 不要勾 "Add a README file" —— 本地已经有，冲突了要处理。

---

## 三、推上去

```sh
cd dsh-plan-quota
git remote add origin https://github.com/ptzhao/dsh-plan-quota.git
git push -u origin main
```

### GitHub 需要登录

GitHub 不接受账号密码推送，有三种办法：

**A. Personal Access Token（HTTPS，最常用）**

1. <https://github.com/settings/tokens> → **Generate new token (classic)**
2. 勾选 `repo`（或 `public_repo` 就够）
3. 生成后复制那串 token
4. 推送时用户名填你的 GitHub 用户名，密码填 **token**

```sh
git push -u origin main
# Username: <你的用户名>
# Password: <粘贴 token>
```

**B. SSH**

```sh
git remote set-url origin git@github.com:ptzhao/dsh-plan-quota.git
git push -u origin main
```

需要先在 GitHub 上添加 SSH key（<https://github.com/settings/keys>）。

**C. GitHub CLI**

```sh
gh auth login
gh repo create dsh-plan-quota --public --source=. --push
```

---

## 四、仓库里的链接已经填好了

`package.json` 的 `homepage` / `repository` / `bugs` 已经指向
`https://github.com/ptzhao/dsh-plan-quota`。

换仓库地址的话改这三处，然后重新生成索引：

```json
{
  "homepage": "https://github.com/<你的账号>/dsh-plan-quota",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/<你的账号>/dsh-plan-quota.git"
  },
  "bugs": {
    "url": "https://github.com/<你的账号>/dsh-plan-quota/issues"
  }
}
```

然后重新生成插件市场索引（见下一节），它也会带上真实地址。

---

## 五、别人怎么安装

### 方式 1：直接从 GitHub 装（最直接）

```sh
dsh plugin --profile desktop add git+https://github.com/ptzhao/dsh-plan-quota.git
```

pnpm 会 clone 仓库、按 `package.json` 里的 `dsh.bundle.patch` 挂载插件行。

**装完必须重启 DSH**（宿主半边是启动时加载的 ES 模块）。

### 方式 2：走插件市场（最有"商店"的感觉）

别人在 DSH 里：

1. **Plugins → 发现**
2. **添加索引源**
3. 填这个 URL：

```
https://raw.githubusercontent.com/ptzhao/dsh-plan-quota/main/market-index.json
```

4. 搜索 "quota" 或 "plan quota"，点安装

### 方式 3：npm（可选，但最省事）

```sh
npm publish
```

之后 `dsh plugin --profile desktop add dsh-plan-quota` 就行，不用 clone。

> `dsh-plan-quota` 这个名字在 npm 上还空着。

---

## 六、生成插件市场索引

索引文件 `market-index.json` 要用 **Harness 自己的校验器**验证过才靠谱。

### 首次：把校验器取出来

```sh
node scripts/setup-validator.mjs
```

> 桌面版把包放在 `.asar` 里，普通 Node 读不了。
> 这种情况下要用 Harness 自带的运行时：
> ```sh
> ELECTRON_RUN_AS_NODE=1 "%DSH_NODE_EXECUTABLE%" scripts/setup-validator.mjs
> ```

### 生成

```sh
node scripts/make-market-index.mjs https://github.com/ptzhao/dsh-plan-quota
```

它会：

1. 读当前 `HEAD` 的 commit SHA
2. 按格式 1 生成 `market-index.json`
3. **用 Harness 的校验器验证**，不通过就报错退出
4. 打印最终的安装 spec

```
index is valid ✓
  plugins: dsh-plan-quota@0.1.0
  install spec: git+https://github.com/ptzhao/dsh-plan-quota.git#adb4ceb...
```

### 提交

```sh
git add market-index.json
git commit -m "chore: update the plugin market index"
git push
```

### ⚠️ 索引必须跟着 commit 走

索引里的 `commit` 字段钉死了具体版本。每次发新版：

```sh
# 1. 改版本号、提交、推送
#    （package.json 的 version、CHANGELOG 之类都在这一步）
git add -A && git commit -m "feat: v0.2.0"
git push

# 2. 重新生成索引
node scripts/make-market-index.mjs https://github.com/ptzhao/dsh-plan-quota

# 3. 提交索引、再推一次
git add market-index.json
git commit -m "chore: index v0.2.0"
git push
```

**索引钉的是哪个 commit？**

生成器默认钉**最后一个不含索引文件本身的 commit**。原因是：索引必须指向一个
「已经包含全部插件文件、而且已经推上去了」的 commit。如果钉 HEAD，
而 HEAD 恰好是「提交索引」那个 commit，就会出现自指 —— 别人按索引去装的时候，
那个 commit 在远端还不存在（你还没推）。

所以正确的顺序永远是：**先推代码 → 再生成索引 → 再提交推送索引**。

> 想手动指定别的 commit：`node scripts/make-market-index.mjs <url> <40位SHA>`
> 想强行钉 HEAD：加 `--head`（一般不需要）。

---

## 七、发布前检查清单

- [ ] `package.json` 里的 `repository` / `homepage` / `bugs` 是真实地址
- [ ] `LICENSE` 存在（MIT）
- [ ] `README.md` 第一屏说清楚「这是什么、怎么装」
- [ ] `docs/DETAIL.md` 存在（Plugin Manager 的详情页会读它）
- [ ] `icon.svg` 能正常渲染 —— **在 Plugin Manager 里看一眼**，这个还没实际确认过
- [ ] `engines.dsh` 与你支持的 DSH 版本一致
- [ ] `market-index.json` 用校验器跑过
- [ ] **仓库里没有任何 API key**
      ```sh
      git grep -iE "sk-[a-z0-9]{20,}" -- . ':!docs' && echo "有泄露！"
      ```
- [ ] 版本号和 `market-index.json` 里的一致

---

## 八、常见问题

### 装完没反应

1. **重启 DSH** —— 宿主半边是启动时加载的
2. 检查 key 配了没（`MINIMAX_CN_API_KEY`）
3. 看插件是否激活：
   ```sh
   dsh --profile desktop --dump-config | grep -A3 plan-quota
   ```

### 报 `duplicate exact route`

0.1.0 之前的版本有这个 bug（路由注册没放在 effect 里）。
先卸载再装：

```sh
dsh plugin --profile desktop remove dsh-plan-quota
dsh plugin --profile desktop add git+https://github.com/ptzhao/dsh-plan-quota.git
```

### 报版本不兼容

`engines.dsh` 声明的区间和对方的 DSH 版本不匹配。
当前是 `>=0.2.0 <0.3.0`；放宽就在 `package.json` 里改。

### 插件市场里搜不到

1. 确认索引 URL 能直接打开（浏览器访问那个 raw URL）
2. 确认 `market-index.json` 已经推上去了
3. Plugin Manager 里刷新索引源

---

## 十、已发布

仓库：**https://github.com/ptzhao/dsh-plan-quota**

```
ea3141a fix: pin the market index to the last non-index commit
1230f48 chore: pin the market index to the release commit
1a2e926 chore: point the package and docs at the ptzhao/dsh-plan-quota repository
7a1ba11 docs: point the README at the publishing and distribution guides
8187fa1 chore: add plugin-market index and the GitHub publishing guide
adb4ceb feat: MiniMax subscription plan quota in the composer dock
```

### 别人怎么装

**从 GitHub**（无需 npm）：

```sh
dsh plugin --profile desktop add git+https://github.com/ptzhao/dsh-plan-quota.git
```

**走插件市场**：Plugins → 发现 → 添加索引源 →

```
https://raw.githubusercontent.com/ptzhao/dsh-plan-quota/main/market-index.json
```

### 本机的注意事项

这台机器上 git 有两个：

| 路径 | 说明 |
|---|---|
| `C:\Program Files\Git\cmd\git.exe` | 标准的 Git for Windows，**带 GCM**，用这个 |
| `~/.dsh/dsh-ops/.../git.exe` | dsh-ops 自带的，没有 credential helper |

仓库里已经配好了：

```
credential.helper = C:/Program Files/Git/ucrt64/bin/git-credential-manager.exe
```

（仓库本地的配置，不影响全局。）

### 推送时的两个坑

1. **仓库是建在 GitHub 上之后才推的** —— GitHub 自动生成了一个
   "Initial commit"（只有一个 README），和本地的历史没有共同祖先。
   推送需要 `--force-with-lease`：

   ```sh
   git push --force-with-lease=refs/heads/main:<远端当前的SHA> -u origin main
   ```

   `--force-with-lease` 只在远端还是你 fetch 到的那个 commit 时才覆盖，
   不会误删别人的提交。

2. **这台机器到 github.com 的连接会随机被重置** —— 表现是
   `Recv failure: Connection was reset` 或
   `Failed to connect to github.com:443`。
   curl 同时却是好的，所以是 git 自己的连接路径问题。
   重试几次通常能过。

---

## 十一、目录里有什么

```
dsh-plan-quota/
├── index.js                 宿主半
├── client.js                浏览器半
├── src/providers/minimax.js 厂商适配器
├── cordis.patch.yml         插件行声明
├── package.json             bundle manifest
├── market-index.json        插件市场索引（生成的）
├── locale/{en,zh}.json      插件元信息
├── icon.svg                 图标
├── LICENSE  README.md
├── docs/
│   ├── DESIGN.md            设计与实现记录
│   ├── DETAIL.md            插件详情页
│   ├── DISTRIBUTION.md      分发指南
│   └── GITHUB.md            本文件
├── scripts/
│   ├── setup-validator.mjs  把校验器取出来
│   └── make-market-index.mjs 生成并验证索引
└── test/                    7 个测试文件
```

`.market-validator/` 是取出来的校验器，**不提交**（在 `.gitignore` 里）。
