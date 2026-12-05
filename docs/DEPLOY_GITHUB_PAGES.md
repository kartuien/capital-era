# 部署到 GitHub Pages

《资本时代》是原生 HTML/CSS/ES Modules 静态应用，**不需要构建、不需要 Node 服务器、不需要数据库**。把项目文件推到 GitHub 仓库，开启 Pages 就可以直接玩。

最终地址通常是：

```text
https://<你的用户名>.github.io/<仓库名>/
```

如果仓库名是 `<你的用户名>.github.io`，地址就是：

```text
https://<你的用户名>.github.io/
```

---

## 一、准备

1. 注册/登录 GitHub：<https://github.com>
2. 安装 Git：<https://git-scm.com/download/win>
3. 确认项目根目录有 `index.html`、`src/`、`.nojekyll`。
4. 不需要上传 `node_modules`；本项目没有运行时依赖。
5. `shots/` 已被 `.gitignore` 排除，不会上传测试截图临时目录。

> GitHub Pages 对免费账号通常要求仓库为 Public。Private 仓库是否能用 Pages 取决于你的 GitHub 套餐。

---

## 二、最简单：网页上传 + Pages

### 1. 创建仓库

1. 打开 <https://github.com/new>
2. Repository name 填 `capital-era`
3. 选择 **Public**
4. 不要勾选 “Add a README file”（本项目已有 README）
5. 点击 **Create repository**

### 2. 上传项目

在仓库页面选择：

```text
Add file → Upload files
```

把整个 `capital-era` 项目文件夹中的内容拖进去。注意是 **文件夹里面的内容**，不要多套一层 `capital-era/`，仓库根目录应该直接能看到：

```text
index.html
src/
screenshots/
README.md
.nojekyll
```

提交：

```text
Commit changes
```

### 3. 开启 GitHub Pages

进入仓库：

```text
Settings → Pages
```

在 **Build and deployment** 中设置：

```text
Source: Deploy from a branch
Branch: main
Folder: / (root)
```

点击 **Save**。

等待 1–3 分钟，Pages 页面顶部会出现：

```text
Your site is live at https://<用户名>.github.io/capital-era/
```

打开这个地址即可。

---

## 三、推荐：Git 命令行

在项目根目录执行：

```powershell
cd "C:\Users\Lenovo\Documents\deepseek-harness\default-workspace\capital-era"

git init
git add .
git commit -m "Capital Era v0.4.0"
git branch -M main
```

然后在 GitHub 创建空仓库 `capital-era`，把下面的地址替换成你的仓库地址：

```powershell
git remote add origin https://github.com/<用户名>/capital-era.git
git push -u origin main
```

推送后在仓库：

```text
Settings → Pages → Deploy from a branch → main → / (root) → Save
```

### 如果 GitHub 要求登录

- 推荐安装 GitHub CLI 后执行 `gh auth login`，按提示用浏览器授权；
- 或使用 Personal Access Token 作为密码；
- **不要把 token 写进代码、README 或聊天记录**。

### 使用 GitHub CLI 一条龙

```powershell
gh auth login

cd "C:\Users\Lenovo\Documents\deepseek-harness\default-workspace\capital-era"
git init
git add .
git commit -m "Capital Era v0.4.0"
git branch -M main

gh repo create capital-era --public --source=. --remote=origin --push
```

然后在网页上开启 Pages；也可以用 API：

```powershell
gh api -X POST repos/<用户名>/capital-era/pages `
  -f "source[branch]=main" `
  -f "source[path]=/"
```

---

## 四、GitHub Desktop 方式

1. 安装 GitHub Desktop，登录账号。
2. `File → Add local repository`，选择 `capital-era` 文件夹。
3. 如果提示不是 Git 仓库，选择 `create a repository`。
4. 填写仓库名 `capital-era`，创建。
5. 点击 `Publish repository`，选择 Public。
6. 到 GitHub 网页的 `Settings → Pages` 开启 main / root。

---

## 五、为什么这个项目可以直接部署

- `index.html` 使用相对路径 `./src/main.js` 和 `./src/styles/main.css`；
- 所有模块、地图、徽标、样式都在仓库内；
- 没有后端 API、数据库、环境变量；
- localStorage 存档保存在玩家自己的浏览器；
- `.nojekyll` 阻止 GitHub Pages 的 Jekyll 处理，避免静态文件被忽略。

不需要把 `tools/` 下的测试脚本部署到服务器；它们可以留在仓库里，但不会参与网页运行。

---

## 六、更新网站

以后修改代码后：

```powershell
git add .
git commit -m "更新说明"
git push
```

GitHub Pages 会自动重新发布，通常几十秒到几分钟。若浏览器仍显示旧版本，按 `Ctrl + F5` 强制刷新。

---

## 七、常见问题

### 打开是 404

检查：

- 仓库根目录是否有 `index.html`；
- Pages 的 Branch 是否是 `main`，Folder 是否是 `/ (root)`；
- 是否刚开启 Pages，等待 1–3 分钟；
- 项目页地址是否带仓库名：`https://用户名.github.io/capital-era/`。

### 页面空白或模块加载失败

按 `F12` 打开开发者工具看 Console / Network：

- 确认不是用 `file://` 直接打开；
- 确认 `src/main.js`、`src/styles/main.css` 已上传；
- 确认仓库根目录结构正确，没有多套一层文件夹。

### 本地存档没有带过去

浏览器 localStorage 按域名隔离。`localhost:4173` 的存档不会自动出现在 `github.io`。请在本地游戏里：

```text
游戏设置 → 导出 JSON
```

然后在 GitHub Pages 版本：

```text
游戏设置 → 导入 JSON
```

### 自定义域名

在仓库 `Settings → Pages → Custom domain` 填写域名，并按 GitHub 提示配置 DNS。静态站不需要额外服务器。

### 想部署到自己的用户名根地址

把仓库命名为：

```text
<你的用户名>.github.io
```

例如用户名是 `alice`，仓库名就是 `alice.github.io`，Pages 地址为 `https://alice.github.io/`。

---

## 八、部署前自检

```powershell
npm test
npm run check
node tools/dev-server.mjs
```

本地打开 <http://127.0.0.1:4173> 确认能进入游戏，再推送。测试脚本本身不需要上传到 Pages 运行。
