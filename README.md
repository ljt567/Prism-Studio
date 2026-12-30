# Prism Studio · 本地绘卷工坊

> [!WARNING]
> **NSFW / 成人内容声明（请先阅读）**
> - 本项目是本地 AI 绘画工具，支持 `safe / nsfw / explicit` 内容尺度，**可能生成成人、裸露或性相关内容**；**仅限 18 周岁及以上成年人**使用和观看。
> - 请勿在未成年人可接触的设备、公共场所或不允许成人内容的平台使用或传播；不要将生成内容用于违法用途。
> - 生成内容、使用与传播由使用者自行负责；本项目不保证外部模型或 API 会过滤或允许任何特定内容，请遵守当地法律以及所用模型、LoRA、API 的许可与条款。

一个跑在你自己电脑上的中文 AI 绘画工作台。
<img width="1900" height="910" alt="主界面2" src="https://github.com/user-attachments/assets/5c9ad636-b87b-44bb-ad29-06017fda777d" />


它把 ComfyUI 的模型加载、LoRA 搭配、提示词整理、批量出图、历史记录和风格收藏，收进一个开箱即用的本地网页界面。**模型推理在本地完成，生成的图片不上传到云端**；只有你主动使用 AI 提示词助手时，描述文字才会发送给你自己配置的大模型接口。

适合这些人：

- 已经装好（或准备装）`ComfyUI_windows_portable` 的 Windows 用户；
- 想用中文描述画图、不想天天查英文 tag 的人；
- 想同时管理 Anima 与 SDXL / Illustrious 两套模型、多个 LoRA 与可复用风格的人；
- 只想在自己电脑上安安静静出图，不希望作品被传到网上的创作者。

注意事项
- 不会装的话可以请教ai
- lora和checkpoint需要自行下载，api key需要自行配置
- 欢迎通过仓库的 Issues 反馈问题、提交建议

> 当前是个人项目，界面和功能仍在持续打磨。本 README 面向第一次使用的朋友；内部开发记录不随公开版发布。

---

## 一、它能做什么

- **两套绘画引擎**：支持 Anima 系列底模，也支持 SDXL / Illustrious 单文件底模；切换底模后会自动筛选架构匹配的 LoRA。
- **模型管理**：自动扫描 ComfyUI 的 checkpoint / LoRA 目录；支持从界面添加、删除、切换 Anima / SDXL 标记，以及重启 ComfyUI 释放显存。
- **组件位置与一键下载**：顶栏「🧩 组件与下载」可查看、选择并保存 ComfyUI 便携版和 AnimaTool 的文件夹位置；内置官方下载安装按钮：
  - ComfyUI：从官方 GitHub 最新 Release 下载 Windows 便携版（可选 NVIDIA / NVIDIA CU126 / AMD / Intel / ARM64 版本），自动解压到所选路径；
  - AnimaTool：从 `Moeblack/ComfyUI-AnimaTool` 官方仓库下载并解压到 `custom_nodes` 下的目标文件夹。
  - 下载/安装和修改路径只允许本机操作；修改路径后需要重启 Prism Studio，安装 AnimaTool 后还需要重启 ComfyUI。
- **LoRA 管理**：角色 LoRA 单选防串色，风格 / 辅助 LoRA 可叠加；每张 LoRA 卡片的「⋯」管理浮窗里可以：
  - 修改 **界面显示名称**（不会重命名模型文件）；
  - 填写 **自定义触发词**（适合原网页触发词和底模不一致的情况）；
  - 切换 **角色 / 风格·辅助** 归类；
  - 切换本地 LoRA 的 **Anima / SDXL** 架构标记；
  - 删除不再需要的 LoRA 文件（独立危险区，需要二次确认）。
- **AI 提示词助手（可选）**：连接任意 OpenAI 兼容接口，把中文描述翻译成英文 Danbooru 标签；也可以把简短想法扩写成可继续编辑的场景描述、反推已有图片的提示词。
- **提示词库**：按分类浏览和搜索 19 类、约 1.58 万条中英提示词（不含角色分类与角色词条）；支持多选后自动应用到正向 / 负向提示词。
- **我的风格**：把当前作品的底模、LoRA 与权重、正负提示词、尺寸和采样参数保存成风格预设并一键套用；带参考图的风格还可以选择「使用参考图重绘」。
- **单任务批量多图**：一次生成 1–8 张；开启 AI 时可以生成不同姿势 / 构图变体，关闭 AI 时用同一提示词配不同 seed。
- **历史记录**：作品自动保存在本地「最近作品」中，可回看实际配方、下载 PNG、保存为风格、删除单条记录及其输出图。
- **服务管理**：顶栏一键启动 / 检查 AnimaTool，一键在后台重启 ComfyUI；在另一台设备上打开局域网页面也能生图。
- **迁移包**：导出应用代码、启动脚本、文档、提示词库、第三方声明和风格数据；**不包含模型文件和 API Key**，方便换电脑或分享给朋友。

---

## 二、你需要先准备什么

Prism Studio 是 ComfyUI 前面的中文工作台，所以运行需要以下组件：

1. **Windows 10 / 11 电脑**，建议有 NVIDIA 显卡（SDXL / Anima 8GB 以上显存更稳，16GB 以上更从容）。
2. **ComfyUI Windows 便携版**（`ComfyUI_windows_portable`），里面自带 `python_embeded` 和 PyTorch。
   - 官方获取方式：在 [ComfyUI GitHub Releases](https://github.com/comfyanonymous/ComfyUI/releases) 下载适合 NVIDIA 显卡的 `ComfyUI_windows_portable_nvidia.7z`（或适合你显卡的便携包），用 7-Zip 解压到任意目录，例如 `D:\AI\`。
   - 官方 Windows 便携版安装说明：[docs.comfy.org · Windows Portable](https://docs.comfy.org/installation/windows_portable)。
   - 确认解压后目录里有 `ComfyUI\main.py` 和 `python_embeded\python.exe`；本项目直接使用它自带的 Python，不需要另外安装 Python。
3. **ComfyUI-AnimaTool 自定义节点（可选，推荐安装）**：放在 `ComfyUI\custom_nodes\ComfyUI-AnimaTool`。它的主要作用是给 ComfyUI 增加一组供 AI Agent 调用的 `/anima/*` Tool Use API 与 Anima 提示词知识；Prism Studio 自己的生图工作流不调用 `/anima/generate`，只用 `/anima/health` 作为“AnimaTool 已加载”的状态检测。**只用 Illustrious / SDXL 时，不安装 AnimaTool 也可以由 ComfyUI 核心节点生图**，只是顶栏可能显示“AnimaTool 加载中…”警告；安装后状态变绿，也与作者的测试环境一致。使用 Anima 底模时仍建议安装以获得完整兼容性与官方提示词参考。
   - 官方仓库：[Moeblack/ComfyUI-AnimaTool](https://github.com/Moeblack/ComfyUI-AnimaTool)。
   - 方式一：在 ComfyUI Manager 中搜索 `Anima Tool`，点击 Install，然后重启 ComfyUI。
   - 方式二：手动安装——把仓库 `git clone https://github.com/Moeblack/ComfyUI-AnimaTool.git` 到 `ComfyUI\custom_nodes\`（或下载仓库 ZIP 解压到 `ComfyUI\custom_nodes\ComfyUI-AnimaTool\`），然后在 `ComfyUI\custom_nodes` 目录运行：
     ```powershell
     ..\..\python_embeded\python.exe -m pip install -r ComfyUI-AnimaTool\requirements.txt
     ```
   - 安装完成后重启 ComfyUI，浏览器或命令行访问 `http://127.0.0.1:8188/anima/health`，返回 `{"status":"ok",...}` 即安装成功。
4. **模型文件**（不随本项目分发，需要自己下载并放到下面位置）：
   - 底模：`ComfyUI\models\checkpoints\`（SDXL / Illustrious）或 `ComfyUI\models\diffusion_models\`（Anima UNet 底模）；
   - LoRA：`ComfyUI\models\loras\`（SDXL 的 LoRA 建议放在 `loras\_SDXL\`，也可以在界面里手动切换架构标记）；
   - Anima 系列还需要其配套的文本编码器、VAE 等文件（例如上游说明里的 `anima-preview.safetensors`、`qwen_3_06b_base.safetensors`、`qwen_image_vae.safetensors`，分别放到 `models\diffusion_models`、`models\text_encoders`、`models\vae`；上游模型页：[circlestone-labs/Anima](https://huggingface.co/circlestone-labs/Anima)）。
   - SDXL / Illustrious 底模、角色 LoRA、风格 LoRA 等请从作者发布页（Civitai、Hugging Face、官方发布渠道等）获取，并遵守各自的许可；本项目不附带模型文件。
5. **一个可选的 AI 接口 Key**：用于中文翻译 / 扩写 / 反推提示词。不填也可以生图，直接写英文标签并关闭「AI 提示词导演」即可。

> 本项目代码只依赖 Python 标准库，不需要额外 `pip install`；直接使用 ComfyUI 便携版自带的 Python 即可。

---

## 三、安装与第一次启动

### 1. 放置文件夹

推荐把 `AnimaGUI` 文件夹和 `ComfyUI_windows_portable` 放在同一个目录下，例如：

```text
你的AI目录\
├─ AnimaGUI\                  ← 本项目
└─ ComfyUI_windows_portable\  ← ComfyUI 便携版
```

不要求一定在 E 盘。如果它俩不在同一级目录，可以复制 `prism.config.example.json` 为 `prism.config.json`，把里面的 `comfyPortable` 改成你的 ComfyUI 路径（绝对路径或相对 AnimaGUI 的路径都可以）。

**也可以直接用界面设置**：点顶栏「🧩 组件与下载」，在弹窗里查看/选择 ComfyUI 与 AnimaTool 的文件夹位置，点「保存位置」；若电脑上还没有这两个组件，可直接点「一键下载并安装 ComfyUI」和「一键下载并安装 AnimaTool」。其中：

- ComfyUI 下载会读取官方最新 Release，把便携包解压到你填写的 ComfyUI 路径（目标目录必须不存在或为空；NVIDIA 默认包约 1.8 GB，也可切换 CU126 / AMD / Intel / ARM64）；下载/解压期间会显示进度，完成后点「保存位置」，重启 Prism Studio 生效；
- AnimaTool 会从官方仓库下载并解压到填写的文件夹（默认是 `<ComfyUI>\custom_nodes\ComfyUI-AnimaTool`）；安装后点「保存位置」，重启 Prism Studio 并重启 ComfyUI，顶栏状态胶囊会变为「AnimaTool 已连接」；
- 模型文件（底模、LoRA、VAE、文本编码器等）不包含在下载的 ComfyUI/AnimaTool 中，仍需按上一节自行准备；
- 该弹窗的路径读写与本机下载仅在本机回环访问时可用，局域网远程浏览器不能修改或下载。

### 2. 检查模型文件

第一次启动时，如果对应模型文件不存在，内置目录条目会显示「可用：否」或被自动隐藏。你可以把已有的 checkpoint / LoRA 文件放进 ComfyUI 的模型文件夹，然后点界面左上角「添加 Checkpoint / 添加 LoRA」把它加入 Studio，或直接放好后点顶栏「刷新模型」。

### 3. 启动

双击 `启动PrismStudio.bat`。

- 它会启动本地服务并打开浏览器，地址是 `http://127.0.0.1:8765/`。
- 如果 ComfyUI + AnimaTool 还没运行，它会尝试在后台自动启动，首次加载大约需要 20–60 秒。
- 顶栏右侧的 **AnimaTool 状态胶囊** 显示「已连接 · GPU 就绪」后，就可以开始生图了。
- 也可以双击 `启动PrismStudio局域网.bat`，让同一局域网内的手机 / 另一台设备访问；敏感操作（模型删除、接口修改等）仍然只允许本机执行。

### 4. 确认 AI 接口（可选但推荐）

看右上角：

- **🤖 AI 接口与模型**：金色高亮按钮，旁边有状态胶囊。
- 显示「待配置 Key / 待选模型 / 待填地址」时，点击按钮填写：
  - **接口地址**：OpenAI 兼容的 API Base，例如 `https://api.openai.com/v1` 或你使用的兼容服务地址；
  - **API Key**：只保存在你本机，不会写入公开文档，也不会随迁移包导出；
  - **提示词模型**：用于翻译、扩写和反推的聊天模型；
  - **视觉模型**：仅图片反推需要，可留空；
  - 保存后回顶栏，状态应变为绿色「已配置」。
- 不想用 AI 也可以直接生图：在中间面板关闭「AI 提示词导演」，直接用英文标签。此时不依赖任何外部聊天模型。

---

## 四、第一次生成一张图（5 步）

1. **选底模**：左侧「Checkpoint 底模」里点一张卡（例如 SDXL / Illustrious 底模，或 Anima 底模）。卡片上的尺寸 / 步数 / CFG 是推荐参数，点左侧预设通常会自动套用。
2. **选 LoRA（可选）**：
   - 角色 LoRA 在「角色 LoRA」里单选；风格 / 辅助 LoRA 在下面可叠加多选；
   - 注意 LoRA 架构要和底模一致：Anima 底模只能配 Anima LoRA，SDXL / Illustrious 底模只能配 SDXL LoRA；
   - 点卡片右上角「⋯」可以改显示名称、触发词、归类、架构或删除。
3. **写描述**：在中间输入框写中文描述（AI 导演开启时）或英文标签（关闭 AI 后直出）。右侧有示例提示可以参考格式。
4. **选尺度与参数**：内容尺度选 `safe / nsfw / explicit`；其他参数如尺寸、步数、CFG、采样器、调度器，新手先用底模推荐值即可。批量张数可设 1–8。
5. **点「开始生成」**：等待 30–120 秒（取决于底模 / 显卡 / 步数）。完成后右侧预览会显示新作品，自动存入「最近作品」。

**第一次就成功的小建议：**

- 先用 `safe` + 简单描述 + 一张熟悉的底模跑通，再慢慢加 LoRA 和复杂描述；
- 切换 Anima ↔ SDXL 底模后如果报显存不足，点顶栏「⟳ 重启 ComfyUI」清缓存再生成；
- 想要更可控，关闭 AI 导演，直接写英文标签，标签写法可参考提示词库里的英文词条或你自己的成功历史。

---

## 五、界面速览

- **顶栏（右上角）**：AnimaTool 状态 · 🤖 AI 接口与模型（显示配置状态）· 刷新模型 · 输出文件夹 · 重启 ComfyUI · 导出迁移包。
- **左栏 MODEL DOCK**：
  - 我的风格：保存的配方预设，可套用 / 编辑 / 删除；列表过长时可在列表内滚动；
  - Checkpoint 底模：点 ⚙ 可在一个浮窗里管理 / 删除已安装底模；
  - 角色 LoRA / 风格·辅助 LoRA：卡片右上角「⋯」打开管理浮窗；
  - 底部可切换「管理其他架构 LoRA」，给本地 LoRA 修改归类或架构。
- **中间 CREATIVE DESK**：描述输入框、内容尺度、批量张数、AI 提示词导演开关、预览提示词、AI 扩写、联网查证、图片反推、提示词库、高级参数与生成按钮。
- **右栏 GALLERY**：当前作品预览、下载 PNG、查看配方、存为风格、最近作品缩略图与删除。

---

## 六、给新手的提示词写法

### 方式 A：中文自然语言 + AI 导演（默认）
直接写“谁、在做什么、什么表情、穿什么、在哪里、光线和构图怎么样”，例如：

> 成年女性角色站在薄雪覆盖的山坡上，侧身回望镜头，长发随风飘起，黄昏暖光从侧面照来，半身构图，细节柔和。

AI 导演会参考当前底模、LoRA 类型、内容尺度、批量数等，把它翻译成英文标签。

### 方式 B：关闭 AI 导演，英文标签直出
适合你已经知道想要的 Danbooru 标签，或 AI 接口不可用时：

```text
1girl, solo, upper body, looking at viewer, gentle smile, white dress, snow, mountain, warm sunset lighting, detailed background
```

- 用英文逗号分隔；
- `masterpiece, best quality...` 等质量前缀会由底模目录自动加，不需要自己重复；
- 负向提示词写在「附加负面词」里，例如 `blurry, bad hands, extra fingers, watermark, text`；
- 如果 LoRA 有触发词，自定义触发词会按 LoRA 管理里的设置自动补入。

### 具体角色怎么画（重要）

**提示词库已经移除「角色」分类和全部角色词条。** 只写角色名字（中文或英文 tag 都一样），普通底模通常不认识这个角色，只会按名字附近的通用特征画出一个大概的人物。

- 想画某个具体角色，最好先找到对应的 **Checkpoint 底模** 或 **角色 LoRA**，安装后在左侧选中它，再描述动作、表情、服装和场景；
- 角色 LoRA 的触发词可以在卡片右上角「⋯」里填写；没有对应模型时，就把它当原创人物，用发色、瞳色、服装、体型等通用标签描述；
- 提示词库现在只保留通用外观、服饰、动作、表情、镜头、光影、场景等词条，用来补充细节，不负责让底模“认识角色”。

### 内容尺度
- `safe`：普通向；
- `nsfw`：成人向；
- `explicit`：露骨成人向；选择后会给底模传入相应的 rating 标签。
- 请只生成成年人角色，并遵守你所在地区的法律法规。具体效果取决于底模、LoRA 和标签；本地 WAI / Illustrious 等底模通常支持成人内容，而外部 AI 接口的文字模型可能更保守——受限时关闭 AI 导演、用英文标签即可绕开文字层的限制。
- 若使用其他模型或风格，请自行确认模型许可和内容边界。

---

## 七、LoRA 管理浮窗里有什么

点任意 LoRA 卡片右上角「⋯」：

1. **✏️ 显示名称**：给 LoRA 起个好认的名字（最多 40 字），只改界面 / 历史记录显示，不改 `.safetensors` 文件名；可随时「恢复默认」。
2. **🏷 触发词**：填写原网页 / 作者给的触发词，每行一个或用逗号 / 分号分隔；括号和反斜杠原样保留。保存的自定义触发词会全部自动补进提示词，避免模型认不出角色。
3. **🎭 归类**：角色 LoRA（同时只选一个）或风格 / 辅助 LoRA（可叠加）。
4. **🧩 架构**：本地添加的 LoRA 可以切换 Anima / SDXL 标记；内置目录的架构不可改。
5. **🗑 删除**：危险区，单独按钮 + 二次确认。

删除 LoRA 会移除模型文件（无法恢复）；若文件在其他位置还有硬链接，界面会提示磁盘空间可能没有立即释放。

---

## 八、我的风格与参考图重绘

- 在右侧作品预览下方点「☆ 存为风格」，可保存当前作品的底模、LoRA 与权重、正负提示词、尺寸 / 步数 / CFG / 尺度，并可选择保存参考图副本。
- 左侧点风格卡片即可套用配方；点击风格卡片右上的小图标可编辑或删除。
- 若该风格保存了参考图，套用后会出现「使用保存的参考图重绘」选项和重绘幅度滑块：
  - 这是**整张图的参考图生图**（img2img）：构图 / 画风会保留得更多，但整张图都会重新采样；
  - 它不是只改某个局部的蒙版重绘。如果你只想换背景 / 换服装，用它可以；如果只想修一小块，当前版本没有局部重绘界面。

---

## 九、常见问题

**Q：顶栏显示 AnimaTool 离线 / 加载中？**  
点击状态胶囊重试，或等待 30–60 秒。仍不行时看 `data\comfyui.log` 和 `data\server.log`；也可以在顶栏点「重启 ComfyUI」。确认 `ComfyUI\custom_nodes\ComfyUI-AnimaTool` 存在，且 ComfyUI 端口 8188 没被其他程序占用。只用 Illustrious / SDXL 时，即使没有 AnimaTool，只要 ComfyUI 核心正常通常仍可生图，但建议安装后状态胶囊才会显示“AnimaTool 已连接 · GPU 就绪”。

**Q：点了生成没反应，或等待很久？**  
一张 SDXL 图通常 60–90 秒，Anima 可能更久。看中间任务卡的进度；完成后图片会出现在右侧「最近作品」第一张。若页面停在旧状态，按 `Ctrl+F5` 刷新。若任务报错，看红字或 `data/server.log`。

**Q：AI 导演报错 / 401 / 429 / 超时？**  
先检查右上角「🤖 AI 接口与模型」里的接口地址、Key、模型是否有效、余额是否足够。也可以直接关闭「AI 提示词导演」，用英文标签生图——图像生成不依赖 AI 接口。

**Q：AI 扩写请求很露骨，但结果变得很含蓄？**  
如果尺度不是 `safe` 且输入明确包含性行为词，系统会要求模型直接描写；但不同聊天模型的尺度不同。若仍被弱化，可以在扩写弹窗里手动编辑，或关闭 AI 用英文标签直出。

**Q：图片反推用的是什么模型？**  
分两步：① 先读取图片里内嵌的生成参数元数据（ComfyUI / A1111 / NovelAI 等）；有可用元数据时直接还原，不调用任何模型。② 没有元数据时，才调用右上角「🤖 AI 接口与模型」里填写的「反推模型」（`visionModel`）；如果反推模型留空，会回退到普通「提示词模型」（`model`）。所以用于反推的模型必须支持图片输入（多模态）；当前配的 `deepseek-v4.1-flash-abliterated` 若接口不支持图像，反推会报错，请换一个支持视觉的模型。反推结果中的提示词、底模和 LoRA 都只是模型根据画面做的推测，不是原始生成参数。

**Q：为什么写了角色名，画出来却不像 / 是个路人脸？**  
底模不会凭空认识所有角色。请先安装并选中对应的 Checkpoint 或角色 LoRA，并确认触发词已生效；仅在提示词里写名字，模型通常只会画成通用人物。提示词库也已不再提供角色词条。

**Q：切换底模后生成失败 / 显存不足？**  
点顶栏「⟳ 重启 ComfyUI」清掉已加载的底模缓存，等待恢复后再生成。Anima 与 SDXL 的 LoRA 架构必须匹配当前底模。

**Q：为什么界面有些 LoRA 看不到？**  
默认只显示与当前底模架构匹配的 LoRA；点左栏底部「管理其他架构 LoRA」可显示全部，或检查 LoRA 的架构标记 / 模型文件是否还在。

**Q：我的提示词库是哪来的？**  
内置一部分常用词条，并从 `Overstar66/prompt-workbench` 的 `tags_cn.json`（源文件 18,250 条，MIT License）导入了非角色词条；当前保留 19 类、15,819 条（其中导入词条 15,327 条），角色分类及 2,923 条角色词条已移除。详见 `THIRD_PARTY_NOTICES.md`。

**Q：怎样在另一台电脑用？**  
看下一节；把 `导出迁移包` 生成的 zip 和模型文件一起带过去。

---

## 十、迁移到另一台电脑 / 离线安装

1. 在本机点顶栏「📦 导出迁移包」，或运行：
   ```powershell
   python app.py --export-portable
   ```
   会生成 `exports\PrismStudio_Portable_YYYYMMDD_HHMMSS.zip`。它包含应用代码、前端静态文件、启动脚本、README、提示词库、第三方声明和风格数据；**不包含** API Key、历史作品、模型文件。
2. 在新电脑上安装 `ComfyUI_windows_portable` + `ComfyUI-AnimaTool`，按本 README 放好底模 / LoRA 等模型文件。
3. 解压迁移包，把 `AnimaGUI` 放在 `ComfyUI_windows_portable` 同级目录；若路径不同，编辑 `prism.config.json` 的 `comfyPortable`。
4. 双击 `启动PrismStudio.bat`；在右上角 🤖 AI 接口与模型里重新填写新电脑的 API 设置（Key 不会随包迁移）。
5. 新电脑的 `最近作品` 是空的，这是正常的；需要旧作品时手动把旧电脑的输出图片和 `data\history.jsonl` 一并复制过去（这些属于个人数据，不建议公开分享）。

**没第二台电脑时如何先验证？**（也是给发布前自测的清单）

- 把迁移包解压到**全新的空目录**（路径最好包含中文与空格各试一次），从干净目录启动，确认不是偶然依赖原目录；
- 用 Windows 新建一个本地用户登录，或用 Windows Sandbox / 虚拟机，在新用户环境里运行同一份包，检查权限、相对路径、缺失 AI Key 时的回退；
- 用 Edge InPrivate / Chrome 无痕 / 手机同一 Wi-Fi 打开页面，验证不依赖旧浏览器缓存；手机要访问可用局域网启动脚本，确认能生图，而删除模型等敏感按钮只允许本机操作；
- 测试前先备份 `AnimaGUI\data`；只生成一张 `safe` 小图并验证「生成 → 最近作品 → 下载 → 删除测试记录」；测试完清理新实例自己的历史与输出，不要动原实例的数据；
- 这些方法能验证目录、权限、浏览器和配置迁移；真实验证另一张显卡 / 全新驱动 / 没装过 ComfyUI 的环境，仍建议以后找朋友电脑或租云主机再跑一次。

---

## 十一、隐私与发布注意

这个目录里有些文件只属于你自己，**不要上传到 GitHub / 发给别人**：

- `relay.json`（私密 API Key）、`data/llm_config.json`（自定义 AI 配置）；
- `data/history.jsonl`、`history.jsonl`、ComfyUI `output` 中的个人作品；
- `data/styles.json`、`data/styles/images/`（个人风格和参考图）；
- `data/lora_triggers.json`、`data/lora_names.json`、`data/lora_kinds.json`、`data/lora_arch.json` 等本地个人设置；
- `data/server.log`、`data/comfyui.log`、`data/picker_state.json`；
- `exports/` 迁移包、`__pycache__/`；
- 所有模型文件（`.safetensors` 等，体积大且各有许可）。

公开仓库只应包含：`app.py`、`static/`、`catalog.json`、`prompt_library.json`、`prism.config.example.json`、启动脚本、`README.md`、`LICENSE`、`THIRD_PARTY_NOTICES.md` 和 `.gitignore`。`.gitignore` 已帮你忽略上面这些私有 / 大文件。`DEVELOPMENT_HANDOFF.md`、`使用说明.md` 等内部过程文档包含个人使用记录，不建议随公开仓库发布。

---

## 十二、目录结构（公开版）

```text
AnimaGUI/
├─ app.py                       # 本地 Web 服务和生成任务
├─ static/                      # 原生 HTML / CSS / JS 前端
├─ catalog.json                 # 内置底模 / LoRA 目录元数据
├─ prompt_library.json          # 内置 + 导入的提示词库（MIT 来源见声明）
├─ prism.config.example.json    # 配置示例：ComfyUI 路径 / 监听地址和端口
├─ 启动PrismStudio.bat          # 本机启动
├─ 启动PrismStudio局域网.bat    # 局域网访问
├─ 停止PrismStudio.bat          # 停止本机服务
├─ 打包迁移包.bat               # 导出迁移 zip
├─ README.md                    # 本文件
├─ LICENSE                      # 本项目代码的 MIT 许可证
├─ THIRD_PARTY_NOTICES.md       # 第三方数据来源与许可
└─ .gitignore                   # 防止 API Key、历史、模型等被提交
```

---

## 十三、第三方组件与许可

- **ComfyUI**、**ComfyUI-AnimaTool**、各底模与 LoRA 模型：分别归各自作者所有，使用前请阅读对应项目的安装说明与许可；本项目不包含这些文件。
- **提示词库来源**：`Overstar66/prompt-workbench`（MIT License，Copyright (c) 2026 studio2 contributors）；源文件 `tags_cn.json` 共 18,250 条，本项目本地保留了其中 15,327 条非角色词条（当前词库 19 类、共 15,819 条，含内置词条与自定义分类）；原有的 2,923 条「角色」分类及其中文外观说明已从本项目的词库中移除。完整许可文本见 `THIRD_PARTY_NOTICES.md`。
- **本项目自身代码**：采用 **MIT License**（Copyright (c) 2026 Prism Studio contributors），完整许可文本见 `LICENSE`。你可以自由使用、修改、合并、发布、再分发或销售本软件，但须在所有副本或重要部分中保留版权声明与许可声明。第三方组件、模型及提示词数据仍遵循各自许可，见 `THIRD_PARTY_NOTICES.md` 与各项目说明。

---

祝画得开心。遇到问题时，先看右上角服务状态和 AI 配置状态；大部分“生图没反应”都可以从这两处找到线索。
