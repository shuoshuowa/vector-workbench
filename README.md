# 矢量快改 AI · Vector Workbench

这是独立的 `ai` 分支，保留说明书、包装稿、多画板和图层蒙版编辑功能。打开网页就能编辑，无需配置 AI 服务。

**[打开 AI 版](https://vector-ai.zhangshuo.work/)**　·　[接口与部署说明](docs/ai.md)　·　[原版工作台](https://vector.zhangshuo.work/)　·　[下载两页示例 PDF](https://raw.githubusercontent.com/shuoshuowa/vector-workbench/ai/examples/fold-guide.pdf)　·　[本地运行](#本地运行)　·　[English](README.en.md)

点左上角 **AI 创作** 打开可拖动的生成窗口，选择个人接口，或输入访问码使用站点后台。选择图片或视频，输入提示词，查看预计积分并确认提交。生成期间可收起窗口继续编辑，图片预览可用时可直接插入画板。

**测试连接与读取模型**　在个人接口填写地址和密钥即可测试。图片和视频支持 `/v1` 兼容网关和 `/openapi` 原生服务。读取后可直接选择模型，查看服务返回的能力信息。测试只查询目录，不提交创作任务。

**涂抹移除** 支持在当前画板或选中图层上标记杂物、文字与需要修改的区域。留空修改要求即可尝试移除。工作台在本机按笔迹合成，确认后增加一层带蒙版的修补图层。原图保留。

**图生图** 支持把当前画板、选中图层、框选区域或本地图片加入参考图。确认前仅在本机准备快照。提交时只发送提示词、生成参数和已选参考图，不发送源文件。原生服务的素材费与生成费分开计算，兼容网关按自己的规则计费。仓库没有预设服务商或访问凭据，GitHub 上的 Windows 稳定版仍为原版。

[![矢量快改工作台，左侧图层列表、中间的阅读架说明书封面、右侧画板属性](docs/images/workbench.png)](https://vector-ai.zhangshuo.work/)

## 用一份说明书试试

1. 下载上面的《折序 F/01》示例，把 PDF 拖进工作台。
2. 切到第 2 页，双击 **「三步展开」**，把它改成 **「快速上手」**。按 `Enter` 手动换行，点击框外完成编辑。
3. 选中正文，在右侧切换到 **「文本框」**，拖绿边调整框宽；切换到 **「文字图层」**，拖蓝色角点缩放文字。
4. 右上角点 **导出 → 可编辑源文件 → PDF → 全部画板**，两页会一起导出。重新打开副本，还可以接着改。

![在说明书第二页直接修改标题，右侧可调字重、行高、字间距和文本框尺寸](docs/images/type-on-canvas.png)

| 封面 · 矢量产品插画 | 内页 · 分步图解 |
| --- | --- |
| [![阅读架说明书封面](docs/images/manual-cover.png)](examples/fold-cover.svg) | [![三步展开操作图](docs/images/manual-steps.png)](examples/fold-instructions.svg) |

示例的插画、色块和文字都可以选中。点上面的图片可查看对应的 SVG 源稿。

## 排版时能做什么

| 想改的地方 | 操作 |
| --- | --- |
| 只改一段字 | 双击正文直接输入，支持中文输入法和按框宽换行。可调字体、字重、字号、行高、字间距，或把一段文字的样式应用到多段。 |
| 只保留照片的一部分 | 把矩形盖在想取的区域，选择 **从画板复制图片并原位裁切**。框内副本保留原图的位置、缩放和旋转。 |
| 摆齐或复制多个元素 | 框选或按住 Shift 点选，拖角点整体缩放。Alt 拖动复制，Shift + Alt 沿水平或垂直方向复制。支持对齐、等距分布和智能参考线。 |
| 调整前后遮挡 | 在左侧拖动对象排序，或用上移、下移、置顶和置底。 |
| 一份文件排多页 | 按 Shift+O 在同一工作区绘制、拖动、改名或排列画板。Alt 拖动复制画板；左侧顺序控制导出顺序。在「画板单位」切换 mm、cm、in、pt 或 px。PSD 像素使用原稿分辨率，其余按 96 px/in 换算。Ctrl+R 切换标尺。 |

![两块画板并排展示封面和内页](docs/images/artboards.png)

选中文字、矩形或路径后，属性栏的「混合选项」支持双色线性或径向渐变、投影、不透明度和混合模式。描边可调色、调粗细或关闭。

左侧图层列表可锁定对象或切换显隐。点「保存工程」或按 `Ctrl+Shift+S`，即可下载含全部画板及隐藏对象的 `.vqproj` 文件。交付时选「导出 → 指定画板」，勾选需要的页面。PNG 或 JPG 按原页码与画板名分别打包，也能导出单个元素。

双击 PSD 智能对象即可进入内部改字、改图形或替换图片。点「应用并返回」，共用同一源文件的实例会一起更新。保存为工作台工程或 PSD 可保留受支持的智能对象结构。[智能对象操作与限制](docs/usage.md#photoshop-智能对象)

选中图片后点击「一键抠图」，再按 `W` 用魔棒点选残留底色，按 Delete 隐藏。在蒙版编辑器里还可以用矩形或椭圆选框限定范围，按 `B` 用画笔修边。浏览器在本机完成识别，无需按次付费，Windows 便携版支持离线运行。导出 PSD 时保留独立图层蒙版。[蒙版使用说明](docs/usage.md#一键抠图与蒙版画笔)

## 格式与编辑保真度

| 格式 | 浏览器打开 | 浏览器导出 |
| --- | --- | --- |
| PDF | 多页 | 全部画板；文字与矢量路径可继续编辑 |
| AI | 含 PDF 兼容内容的文件；部分旧式 PostScript 文件也可读取 | 继续在 Illustrator 工作可导出 PDF 或 SVG。也可导出 Illustrator 画板包，在 AI 里还原位置和名称后另存为原生文件 |
| SVG | 是 | 当前画板 |
| EPS | 通过本地运行的 WebAssembly 转换器 | 当前画板，文字转为轮廓 |
| PSD | 支持的 PSD 文字、像素图层及组 | 当前画板，或包含全部原生画板组的 RGB PSD；部分矢量对象转为像素 |

PDF 的效果取决于原稿。可读取的文字支持改写；已经转曲的文字按路径编辑，照片里的文字按像素处理。复杂透明蒙版、混合模式以及 PSD 特效可能出现差异。浏览器会使用可用的内嵌字形，新增字符缺字时可选择 **匹配本机原字体**。在 Illustrator 打开导出 PDF 时，部分正文会按行或字体段显示。工作台导出的 PDF 带有可供本项目恢复编辑的画板数据。

## Windows 桌面版

下载便携 ZIP 并完整解压，双击 **VectorWorkbench.exe**。支持 Windows 10/11 x64，使用 Microsoft Edge WebView2 Runtime。编辑器、中文回退字体和双页示例随包提供，可离线使用。运行桌面版无需 Node.js 或 Illustrator。点击「导出」可选择保存位置。

如需重新打包，在 Windows x64 上安装 Node.js 22+ 和 PowerShell 7 后，在仓库根目录运行 `pwsh -File windows/package.ps1`。ZIP 和 SHA-256 校验文件会生成在 `windows/dist/`。

## 本地运行

安装 **Node.js 22 或更高版本** 后，在终端运行以下命令。

```sh
git clone --branch ai https://github.com/shuoshuowa/vector-workbench.git
cd vector-workbench/online
npm ci --omit=optional --ignore-scripts
npm run build
npm start
```

打开 **http://127.0.0.1:4173/**。构建需要先下载 npm 依赖；构建完成后，网页、中文字体和格式组件都在 `online/dist/` 内，可在断网时通过本机服务使用。修改源码后再运行一次 `npm run build`。

**自行托管**　把 `online/dist/` 部署到支持静态文件的 HTTPS 服务。使用 Cloudflare Workers Static Assets 时在 `online/` 运行 `npx wrangler login` 和 `npx wrangler deploy`。仓库中的配置使用通用 Worker 名称，可替换成自己的名称。使用其他服务器时请配置 `.js`、`.wasm` 的 MIME 类型，并应用 `dist/_headers` 中的响应头。

**Windows + Illustrator 本机版**　电脑已安装 Node.js 和已激活的 Adobe Illustrator 时，可在仓库根目录运行 `node server.cjs`，或双击 `启动矢量快改.vbs`。此版本通过本机 Illustrator 处理设计稿，并支持原生 AI 导出。[运行方式与常见问题](docs/usage.md)

## 隐私与保存

在线工作台从静态站点加载程序，在访问者的浏览器里解析和导出文件。访问本机字体时由浏览器询问权限。当前标签页可通过本地浏览器存储恢复部分工作状态；跨设备使用、长期归档或交付请下载导出文件。清除站点数据会删除本地缓存。

## 版权与商用

© 2026 **shuoshuowa**。项目采用**源码公开、非商业许可**。原创代码、说明和示例按 **PolyForm Noncommercial 1.0.0** 提供。个人非商业学习、试用及符合许可的修改和分享可直接进行，分发时请保留许可与版权声明。[许可全文](LICENSE) · [版权声明](NOTICE)

**商用请先取得书面授权**。企业生产使用、收费服务、为客户交付的商业项目或集成进商业产品，可邮件说明用途、使用范围和是否需要再分发。**[联系 shuoshuowa@gmail.com](mailto:shuoshuowa@gmail.com?subject=Vector%20Workbench%20Commercial%20License)**

你导入的设计稿及其内容仍由各自权利人享有权利。第三方字体、库和转换器有独立许可；商用联系仅涉及作者有权授权的部分。[第三方许可与来源](THIRD_PARTY_NOTICES.md)
