# 小a的牛马工具站 · 网页版（GitHub Pages）

站点品牌名：**小a的牛马工具站**（Xiao A's Toolbox）。目前包含的工具：图片排版生成 PDF · 发票排版 · PDF 合并 · PDF 拆分 · OCR 识别 —— 可以在线使用，也可以下载到电脑本地使用。

这个文件夹就是完整的网站：纯静态（HTML + CSS + 原生 JS），无需构建、无后端，可以直接上传到 GitHub 并通过 **GitHub Pages** 发布。页面里同时提供 **Windows 桌面版 exe** 的下载入口（通过 GitHub Releases 分发）。

---

## 一、页面包含什么

| 区块 | 说明 |
| --- | --- |
| 顶部导航 | 在线使用 / 下载客户端 / 支持作者 / GitHub（「支持作者」在「下载客户端」右边，横向单行不换行；点击后平滑滚动到二维码模块并高亮闪烁） |
| 在线使用（首屏） | 打开网站**第一屏就是在线工具**：图片排版 / PDF 合并 / PDF 拆分 / OCR 识别 四个页签，支持拖拽文件、应用内 PDF 预览（已去掉 Hero 和「功能特性」展示区块） |
| 下载客户端 | 四个卡片：Windows 桌面版（含「推荐你的设备」标签）、网页在线版、GitHub 源码、**支持作者二维码模块**（放在最右边，内含微信收款码；窄屏自动变 2 列 / 单列） |
| 支持作者二维码 | 只存在于下载区最右边的「支持作者」卡片里（不再有右下角悬浮二维码）；从导航栏 / 页脚的「支持作者」点击可跳转到它 |
| 页脚 | 版权与 GitHub Pages 说明 |

> 按需求没有做「使用教程」和「客服中心」入口。

### 在线工具（浏览器本地处理，文件不上传）

- **图片排版**：添加/拖入图片（PNG / JPG / WebP / BMP / GIF）或 PDF（每页当作一张图片），每页 2 / 3 / 4 张，A4 横向自动分页，图片按比例居中、白底无水印。生成 PDF 后自动下载并弹出预览。
- **发票排版**（图片排版页签里的「排版模式 → 发票排版」）：固定每页 2 张，每张先裁掉四周空白，横版发票自动**逆时针旋转 90°**（原图左上角二维码→左下角、发票号码→左上角），两张并排铺满 A4 横向，和常见的「一张 A4 打两张电子发票」排版一致；输出文件名为 `发票排版.pdf`。
- **PDF 合并**：添加/拖入多个 PDF，按列表顺序**原样合并**（保留矢量文字与清晰度），可上移/下移调整顺序，支持「预览合并」和双击预览单个文件。
- **PDF 拆分**：每页拆成一个 PDF，或按页码分组（如 `1-3, 4-6, 8`，支持中文逗号/顿号/空格、`~ — 至` 等写法，填错会明确提示原因）。拆分结果自动打包成 ZIP 下载，并可逐个预览。
- **OCR 识别**（第 4 个页签）：添加/拖入图片（JPG / JPEG / PNG / BMP / WebP，TIF 视浏览器支持）或 PDF（含多页），点「开始识别」在本机离线识别（中英文，Tesseract.js；**文件不上传**）：
  - **文字**：识别结果放进可编辑文本框，可「复制文字」（文本框中选中了一段文字时只复制选中部分）、「导出 Word」（`.docx`，宋体，可直接用 Word / WPS 打开）、「导出 TXT」；
  - **表格**：自动把识别结果按行列重建为表格（同行按 y 坐标归并，列按字宽聚类），单元格可双击编辑、可增删行列，支持「复制表格」（TSV，可直接粘进 Excel / WPS）、「导出 Excel」（`.xlsx`，工作表名 `OCR识别`）；
  - 所有复制 / 导出都基于**当前页你编辑后的内容**；多页文件可上一页 / 下一页翻页，每页分别保留编辑；
  - 导出文件名统一为 `OCR识别_YYYYMMDD_HHmmss`（多页分别导出时追加 `_第N页`）；识别结果仅供参考，金额、编号请人工核对。
- **预览**：上一页/下一页、缩放、适应宽度、多文件切换（Ctrl+←/→）、←/→ 翻页、Esc 关闭。
- **打印（网页版）**：在预览窗口点「打印」或按 Ctrl+P，弹出 WPS 风格打印设置：
  - 左侧：打印份数、灰度打印、页面范围（所有页面 / 当前页面 / 页码范围，如 `1-3,5`，支持中文逗号顿号）、奇偶页面（全部 / 仅奇数页 / 仅偶数页）、逆序打印、打印方式（适合打印边距 / 实际大小 / 缩小过大页面）、纸张大小（A4 / A3 / A5 / B5 / Letter）、方向（自动 / 纵向 / 横向）；
  - 右侧：按真实纸张比例实时预览（含灰度、缩放、横竖方向效果），可翻页查看每一张；
  - 点击「打印」后，页面会按 200DPI 栅格化成打印文档，再调起**浏览器打印窗口**，在窗口里选择实际打印机、双面打印、每张多页等即可输出；预览弹窗保持开着，可再次打印；
  - 网页版受浏览器安全限制无法直接读取系统打印机列表、也不能绕过打印窗口，所以打印机选择在浏览器打印窗口里完成；排版、范围、灰度等设置都在网页里先做好。

---

## 二、目录结构

```
.
├── index.html                 页面结构（首页 + 在线工具 + 下载区 + 预览弹窗 + 打印设置弹窗 + 二维码卡片）
├── assets/
│   ├── style.css              全部样式（含响应式与移动端适配）
│   ├── app.js                 站点交互 + 在线工具逻辑（排版 / 合并 / 拆分 / 预览 / 打印 / 拖拽 / OCR 识别）
│   ├── config.js              可选配置（仓库地址、下载链接、exe 文件名）
│   ├── wechat-pay.jpg         右下角「支持作者」二维码图片
│   └── favicon.ico            站点图标
├── vendor/                    第三方库（本地文件，离线/国内访问也稳定）
│   ├── pdf-lib.min.js         PDF 生成 / 合并 / 拆分（pdf-lib 1.17.1）
│   ├── jszip.min.js           拆分结果打包 ZIP、OCR 导出 Word（JSZip 3.10.1）
│   ├── xlsx.full.min.js       OCR 导出 Excel（SheetJS 0.18.5）
│   ├── pdfjs/                 PDF 预览渲染（pdf.js 3.11.174）
│   │   ├── pdf.min.js
│   │   ├── pdf.worker.min.js
│   │   ├── cmaps/             中文等 CID 字体映射（PDF 中文预览需要）
│   │   └── standard_fonts/    标准字体数据
│   └── tesseract/             OCR 引擎（Tesseract.js 5.1.1，约 13MB，点「开始识别」时才加载）
│       ├── tesseract.min.js
│       ├── worker.min.js
│       ├── tesseract-core-simd-lstm.wasm.js   支持 SIMD 的浏览器用这个
│       ├── tesseract-core-lstm.wasm.js        老浏览器回退
│       └── lang/
│           ├── chi_sim.traineddata.gz         简体中文语言包（best_int）
│           └── eng.traineddata.gz             英文语言包
├── .nojekyll                  告诉 GitHub Pages 不要用 Jekyll 处理（可保留）
└── README.md                  本文件
```

---

## 三、上传到 GitHub 并发布（网页在线使用）

### 方式 A：网页上传（不需要命令行）

1. 登录 GitHub，点右上角 **+ → New repository**。
   - Repository name 填 `image-layout-tool`（其他名字也可以）；
   - 选择 **Public**；
   - 直接点 **Create repository**。
2. 在新建的仓库页面点 **uploading an existing file**（或 **Add file → Upload files**）。
3. 打开本文件夹，把里面的**所有文件和文件夹**（`index.html`、`assets`、`vendor`、`README.md`）一起拖进上传区域，等上传完成后点 **Commit changes**。
   - **拖的是文件夹本身**：在资源管理器里进入本文件夹，选中 `index.html`、`assets`、`vendor`、`README.md` 这四项一起拖进上传区；**不要**点进 `assets` 或 `vendor` 里面去拖散文件，否则上传后会丢失目录结构（`assets/app.js` 变成根目录的 `app.js`，页面就找不到样式和脚本了）；
   - 上传完成后，仓库根目录应该正好是 `index.html`、`assets/`、`vendor/`、`README.md` 这四项，`assets/` 里有 `app.js / style.css / config.js / wechat-pay.jpg / favicon.ico`，`vendor/` 里有 `pdf-lib.min.js / jszip.min.js / xlsx.full.min.js / pdfjs/ / tesseract/`（`tesseract/` 下的单个文件都小于 5MB，网页上传不会超限）；
   - 如果已经不小心把 `vendor` 里的文件平铺传到了根目录（根目录出现 `pdf-lib.min.js`、大量 `*.bcmap`、`standard_fonts/`），**现在也能正常使用**：`assets/app.js` 会自动探测并补齐加载，不需要重新上传；想整理干净的话再把散落的文件删掉、按标准目录重新上传 `vendor` 文件夹即可；
   - **`.nojekyll` 不要拖进去**：以点开头的文件属于隐藏文件，GitHub 网页上传会提示「这个文件被隐藏了」并跳过它，这是正常现象，不是你操作错了；
   - 这个项目**没有以下划线开头的文件/文件夹**，不传 `.nojekyll` 网址也能正常访问。如果确实想加，上传完成后在仓库页点 **Add file → Create new file**，文件名填 `.nojekyll`（前面一个点，全小写），内容留空，直接 **Commit changes** 即可。
4. 进入仓库 **Settings → Pages**：
   - **Source** 选 `Deploy from a branch`；
   - **Branch** 选 `main`，目录选 `/ (root)`，点 **Save**。
5. 等 1~2 分钟，访问 `https://<你的 GitHub 用户名>.github.io/image-layout-tool/` 即可使用。

### 方式 B：git 命令行

```bash
# 在本文件夹内执行
git init
git add .
git commit -m "init: 图片排版工具网页版"
git branch -M main
git remote add origin https://github.com/<你的用户名>/image-layout-tool.git
git push -u origin main
```

推上去之后，同样到仓库 **Settings → Pages** 里把 Branch 设为 `main`、目录 `/ (root)` 并保存。

---

## 四、让「下载 Windows 版」按钮生效（上传 exe 到 Releases）

部署到 GitHub Pages 后，页面会自动识别当前仓库，把下载按钮指向：

```
https://github.com/<你的用户名>/<仓库名>/releases/latest/download/ImageLayoutTool-win64.exe
```

> 当前仓库已发布 **v1.9** Release，附件为 `ImageLayoutTool-win64.exe`（约 94MB）；**v1.10（含 OCR 识别）尚未发布**，发布后把附件换成新 exe（约 120MB，见下方步骤，tag 用 `v1.10`）即可。

把桌面版 exe 上传成一个 Release 附件：

1. 把桌面版 exe（工作区里的 `图片排版工具/dist/图片排版工具.exe`，约 120MB）**重命名为 `ImageLayoutTool-win64.exe`**。
2. 打开 GitHub 仓库页面 → 右侧 **Releases → Create a new release**（或 Draft a new release）。
3. **Choose a tag** 填 `v1.10`（点 “+ Create new tag: v1.10 on publish”）。
4. **Attach binaries**：把 `ImageLayoutTool-win64.exe` 拖进附件框，等待上传完成。
5. 点 **Publish release**。
6. 刷新你的网页，点「立即下载」，浏览器就会开始下载最新版 exe。

> 说明：GitHub 网页直接上传到仓库的文件上限是 25MB，exe 约 120MB，**不能**用「Add file → Upload files」上传到仓库文件里，必须放在 Releases 附件中（单个附件上限 2GB）。

### 不用 Releases 的替代方式（可选）

如果你想把 exe 放在仓库里或别的下载地址，编辑 `assets/config.js`：

```js
window.SITE_CONFIG = {
  // 方式一：直接指定下载链接（优先级最高）
  downloadUrl: "./downloads/ImageLayoutTool-win64.exe",
  ...
};
```

然后把 exe 放到 `downloads/` 目录（建议用 git 推送，而不是网页上传）。

---

## 五、配置说明（`assets/config.js`）

通常**不需要改任何配置**：页面会从 GitHub Pages 地址自动推导仓库，例如
`https://alice.github.io/image-layout-tool/` → `owner = alice`，`repo = image-layout-tool`。

只有以下情况需要手动填写：

- 使用了**自定义域名**（如 `https://tool.example.com/`），地址里没有 `*.github.io` 和仓库路径；
- 仓库是 User Site（`<用户名>.github.io` 仓库本身），页面位于根路径。

此时编辑 `assets/config.js`：

```js
window.SITE_CONFIG = {
  // 手动填写仓库信息（自动识别失败时）
  repo: { owner: "你的GitHub用户名", repo: "仓库名" },

  // 自定义下载链接（填了就优先用它，不再走 Releases）
  downloadUrl: "",

  // Releases 附件里的 exe 文件名（区分大小写）
  assetName: "ImageLayoutTool-win64.exe",
};
```

未配置且无法自动识别时，点击「立即下载」会弹出提示「请编辑 assets/config.js 填写仓库信息或下载链接」，不会跳到错误地址。

---

## 六、本地预览

在线工具依赖浏览器的 PDF 渲染 worker，**建议通过本地 HTTP 服务打开**（直接双击 `index.html` 在部分浏览器里预览会受限）：

```bash
# 在本文件夹内执行
python -m http.server 8000
# 然后浏览器打开 http://localhost:8000/
```

（`npx serve`、VS Code 的 Live Server 也可以。本地打开时下载按钮没有可用的仓库地址，会给出配置提示，属正常现象。）

---

## 七、技术说明与限制

- **纯静态**：无构建步骤、无后端、无统计脚本；第三方库全部放在 `vendor/`，页面加载后断网也可继续处理文件。
- **桌面版下载**：体积较大的 exe 不放进仓库，通过 Releases 分发；网页版与桌面版功能一致（桌面版另有 Python 打包的单文件 exe，可离线使用、支持系统窗口拖拽）。
- **文件格式**：排版 / 合并 / 拆分的图片支持 PNG / JPG / JPEG / WebP / BMP / GIF；PDF 直接支持；**OCR 识别**支持 JPG / JPEG / PNG / BMP / WebP（TIF 看浏览器能否解码，一般建议先转成 PNG / JPG）与 PDF；Word / Excel 不支持作为输入（请先另存为 PDF 或图片）。
- **OCR 识别**（网页版，离线）：
  - 引擎是 [Tesseract.js](https://github.com/naptha/tesseract.js) 5.1.1（`vendor/tesseract/`，共约 13MB，含中文 `chi_sim` + 英文 `eng` 语言包，OEM 1 = LSTM 神经网络模式），**首次点「开始识别」时才加载**（所以打开页面不会变慢，断网也能识别）；
  - 识别在浏览器 WebAssembly + Web Worker 里跑，图片不会上传到任何服务器；PDF 先用 pdf.js 渲染成图片（最长边约 2200px）再识别，**PDF 里的文字层不会被直接提取**（网页版按图片识别，桌面版对带文字层的 PDF 会直接取文字，更准更快）；
  - 表格重建算法（与桌面版一致）：同一行的词按中心 y 差 ≤ 0.6 倍行高归并；行内相邻词间距 < 0.9 倍行高合并成同一单元格；列区间按「锚点行」（单元格数 = 众数列数的那一行）聚类、合并阈值 = 平均字高 × 1.2；缺位补空单元格；最后裁掉全空的首尾行 / 列；金额、编号按识别原文保留，不做任何数值改写；
  - 导出：Word 用 JSZip 手写 OOXML（宋体、`\t` 转为 Word 制表符）；Excel 用 SheetJS 写入（全部按文本写入，避免 `1,234.56` 被当成数字或日期改写，工作表名 `OCR识别`）；复制走系统剪贴板（不支持时自动降级）；
  - 识别准确率取决于图片清晰度：**金额、发票号码、税额等关键字段请务必人工核对**；纯图片扫描件、倾斜 / 反光的照片误差会明显变大。
- **桌面版 OCR**（v1.10）：用 [RapidOCR](https://github.com/RapidAI/RapidOCR)（`rapidocr_onnxruntime`，PP-OCRv3 中英文模型，ONNX Runtime 本地推理，完全离线）；PDF 优先取文字层（该页文字 ≥ 8 个有效字符就直接用，几乎无误差），无文字层的扫描件按 200DPI 渲染后识别；导出 Word 用 python-docx、导出 Excel 用 openpyxl；其余交互（页签、分页、表格编辑、复制 TSV、`OCR识别_YYYYMMDD_HHmmss` 命名）与网页版一致。
- **排版参数**（与桌面版一致）：A4 横向 297×210mm，左右边距 9mm、上下 7mm，每个栏位内留白左右 2mm / 上下 3mm；每页 2 张时第二栏留白（左图右空）。
- **合并 / 拆分**：基于 pdf-lib 复制原始页面对象，保留矢量文字与图片清晰度，不栅格化；输出文件名规则与桌面版一致（如 `xxx_第01页.pdf`、`xxx_第1-3页.pdf`、重复范围追加 `(2)`）。
- **已知限制**：
  - 需要密码的加密 PDF 无法处理（会提示「PDF 已加密，需要密码才能处理」）；
  - 超大 PDF / 超多图片受浏览器内存限制，处理时请稍候；
  - PDF 预览使用 pdf.js，少数特殊字体/扫描件的显示效果可能与桌面阅读器略有差异，但**保存出的 PDF 内容不受影响**；
  - 拆分结果或合并结果由浏览器下载到「下载」文件夹，同名文件由浏览器自动重命名。
  - 网页版打印无法直接调用系统打印驱动：浏览器在安全沙箱里拿不到打印机列表、驱动属性和系统打印队列，所以采用「页面内排版 + 实时预览 + 隐藏 iframe 调 `window.print()`」的方式，由浏览器打印窗口完成最终打印机选择与输出；打印纸张/方向通过 CSS `@page size` 指定（Chrome / Edge 支持），若打印机默认纸张与设置不同，请在浏览器打印窗口把「纸张大小」选成一致；
  - 网页版打印分辨率 200DPI（桌面版上限 300DPI），多份打印会在打印文档里按份数重复页面；双面打印请在浏览器打印窗口的「更多设置」里选择（取决于打印机是否支持）。
- **浏览器**：推荐最新版 Chrome / Edge；Firefox、Safari 新版本亦可。

---

## 八、更新记录

- **v1.6**
  - 网页在线版新增第 4 个页签「OCR 识别」：导入图片（JPG / JPEG / PNG / BMP / WebP / TIF）或 PDF → 本地离线识别（Tesseract.js，chi_sim + eng，首次点「开始识别」时才加载）→ 结果分「文字」和「表格」两种视图；
  - 文字：可编辑文本框、复制文字（有选区时只复制选中）、导出 Word（`.docx`，JSZip 手写 OOXML，宋体）、导出 TXT；
  - 表格：自动按行列重建（同行按 y 中心归并、列按字宽 ×1.2 聚类、缺位留空、裁掉全空首尾行列），单元格可编辑、增删行列、复制表格（TSV）、导出 Excel（`.xlsx`，SheetJS，表名 `OCR识别`，全部按文本写入不改写数字）；
  - 多页文件分页查看，每页编辑独立保留；所有复制 / 导出都基于**当前页编辑后的内容**；文件名统一 `OCR识别_YYYYMMDD_HHmmss.*`；
  - 新增 `vendor/tesseract/`（约 13MB）与 `vendor/xlsx.full.min.js`（881KB），全部本地相对路径，GitHub Pages 子路径与 127.0.0.1 均可离线使用；
  - 桌面版同步升级到 **v1.10**：新增「OCR 识别」页签（rapidocr_onnxruntime，PP-OCRv3 中英文模型，完全离线；PDF 优先取文字层，无文字层再按 200DPI 渲染后识别），功能与网页版对齐并多一个「导出 TXT」；新增 `--selftest-ocr` / `--selftest-ocr-ui` 命令行自检；
  - 打包体积：exe 约 120MB（v1.9 约 94MB，新增 OCR 引擎与 onnxruntime 依赖，已剔除 opencv 视频编解码与 PyMuPDF 版面模型等无用大文件）；
  - 健壮性修复（发布前 QA 回归）：损坏的图片 / PDF、不支持的文件在**添加时**就被识别并提示跳过，不会拖累同批其它文件；桌面版识别时单个文件 / 单页失败只跳过该项并明确告知，全部失败时保留上一次结果；桌面自检 `--selftest-ocr` 遇到坏输入不再崩溃，改为写清 `errors` 并以非 0 退出码结束；网页版坏文件后状态栏复位为明确提示（不再停在「正在读取…」）；
  - 移动端（390px 宽）四页签一行排布、OCR 区上下堆叠，无横向溢出。

- **v1.5**
  - 网页在线版预览新增「打印」按钮（Ctrl+P）：WPS 风格打印设置面板（份数、灰度、所有页面/当前页面/页码范围、奇偶页面、逆序打印、适合打印边距/实际大小/缩小过大页面、纸张 A4/A3/A5/B5/Letter、自动/纵向/横向）+ 右侧实时预览，可翻页预览每一张；
  - 打印时把选中页按 200DPI 栅格化（灰度在此时烘焙进图像），生成带 `@page` 纸张尺寸的打印文档，通过隐藏 iframe 调起浏览器打印窗口；支持拆分结果等多文件跨文件连续打印；
  - 桌面版 exe 仍为 **v1.9**（未改动），网页版改动不影响原有生成 / 合并 / 拆分逻辑。

- **v1.4**
  - 桌面版升级到 **v1.9**：图片排版、PDF 合并、PDF 拆分三个预览窗口都新增「打印」按钮（或 Ctrl+P）；
  - 新增 WPS 风格打印窗口：打印机选择/属性、打印份数、灰度打印、所有页面/当前页面/页码范围、奇偶页面、逆序打印、适合打印边距/实际大小/缩小过大页面、纸张大小（A4/A3/A5/B5/Letter）、自动/纵向/横向、双面打印，右侧实时预览；
  - 点「打印」直接调用 Windows 打印驱动输出，不改动原有生成/合并/拆分逻辑；
  - 已发布 v1.9 GitHub Release 并上传 `ImageLayoutTool-win64.exe`（约 94MB）。

- **v1.3**
  - 图片排版新增「发票排版」模式：每页 2 张、横版发票自动逆时针旋转 90°、先裁四周空白；文本「发票排版.pdf」；
  - 桌面版同步更新到 **v1.8**（Release 附件 `ImageLayoutTool-win64.exe`）。

- **v1.2**
  - 去掉「首页 Hero」和「功能特性」区块，进入网站首屏直接显示在线工具；
  - 去掉右下角悬浮二维码卡片；二维码只放在下载区最右边的「支持作者」卡片里（模块内含微信收款码）；
  - 顶部导航（下载客户端右边）和页脚的「支持作者」改为平滑滚动跳到该二维码模块并高亮闪烁；导航链接加 `white-space: nowrap`，任何宽度都不再竖排换行；
  - 发布 v1.7 GitHub Release 并上传 `ImageLayoutTool-win64.exe`，下载按钮不再 404。

- **v1.1**
  - 站点品牌名改为「小a的牛马工具站」（标题、导航、页脚、页脚版权）；
  - 新增「支持作者」入口：顶部导航「下载客户端」右边、下载区第 4 张卡片（桌面 4 列并排在最右）、页脚各一个，点击后展开并高亮闪烁右下角二维码；
  - 修复小屏下导航因品牌名变长导致的横向溢出。

- **v1.0（网页版首发）**
  - 页面：Hero、功能特性、在线使用、下载客户端、页脚；不含教程与客服中心；
  - 在线工具：图片排版（2/3/4 张每页，A4 横向）/ PDF 合并 / PDF 拆分（每页、按范围、ZIP 打包）/ 应用内预览 / 拖拽上传；
  - 右下角「支持作者，可扫描这里」二维码卡片：可收起为小胶囊、小屏默认收起、与内容重叠时自动避让；
  - 下载区自动识别 GitHub 仓库并指向 Releases 最新版 exe；Windows 设备显示「推荐你的设备」标签。
