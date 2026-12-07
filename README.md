# Native Atlas · 原生技术图谱

> 面向客户端与原生开发者的面试级知识图谱：C++、Android App、Jetpack Compose、Android Framework、网络、IO/数据库、KMP/跨端与端侧 AI。

**仓库状态：Public** · 在线学习 · C++20 / 原生 ES Modules / 无后端

[**在线学习 →**](https://liangqiwen123.github.io/cpp-ascend/) · [**综合练习 →**](https://liangqiwen123.github.io/cpp-ascend/#/projects) · [GitHub](https://github.com/Liangqiwen123/cpp-ascend)

![Native Atlas 首页](docs/preview.png)

![Native Atlas 知识图谱](docs/atlas-preview.png)

![章节化阅读与知识点检查](docs/chapter-preview.png)

![Native Lab 360 关与图解](docs/lab-preview.png)

> 仓库名 `cpp-ascend` 是项目早期名称，项目现名为 **Native Atlas**。仓库当前为 public，在线站点由 GitHub Pages 从 `main` 根目录发布。

## 这是什么

Native Atlas 有两套互补的学习体系：

1. **Native Atlas 知识图谱**：7 个领域、420 个面试级章节，覆盖 Android App、Jetpack、Framework、网络、IO/数据库、Kotlin/KMP/跨端、端侧 AI。每个章节都有机制讲解、真实故障、取舍、6 道面试追问、3 道自测和 3 道场景综合题。
2. **Native Lab 可编译实验室**：360 个可编译关卡、1510 个自动测试，另加 18 个模块综合项目与 90 个项目级综合测试，覆盖 C++ Primer 深度的语言与标准库、ELF/链接/加载、Android NDK/JNI 和端侧推理内核。

面试题库把两套体系里的 **3240 道面试追问**聚合在一起，支持按领域筛选和关键词搜索。

## 内容规模

- **7 个 Atlas 领域**
- **420 个 Atlas 章节**
- **18 个 Native Lab 模块**
- **18 个模块综合项目**
- **90 个项目级综合测试**
- **360 个 Native Lab 关卡**
- **3240 道面试追问**
- **720 道 Native Lab 自测 + 1260 道 Atlas 综合自测**
- **2940 个知识点检查**
- **420 个章节综合场景测试**
- **1510 个关卡自动测试 + 90 个模块项目综合测试**
- **约 489 小时学习量**
- **每个模块结束都有 1 道代码综合大练习**

## Native Atlas 领域

| 领域 | 覆盖内容 | 章节 |
| --- | --- | --- |
| Android App | 80 个章节：组件/View/RecyclerView/Compose、架构、协程、Jetpack 数据层、性能/ANR、权限隐私、后台、离线、媒体、大屏、无障碍、测试、安全 | 01–80 |
| Jetpack & Compose | 60 个章节：Composition、Snapshot、Modifier、副作用、Navigation/Hilt、性能、互操作、动画、测试、无障碍、自适应、CMP | 81–140 |
| Android Framework | 120 个章节：启动/Zygote/SystemServer、Binder、AMS/ATMS/进程/task、WMS/Surface/Insets、PMS/安装/权限/多用户、输入、渲染、ART/GC、HAL/SELinux、安全 | 141–260 |
| Kotlin / KMP / 跨端 | Kotlin 语言、协程内核、KMP expect/actual、Native 内存与 Swift 互操作、Ktor/SQLDelight、CMP、Flutter/RN | 261–300 |
| 网络 | TCP/IP、HTTP/2/3、QUIC、TLS、DNS/CDN、OkHttp/Retrofit、弱网、WebView、抓包定位 | 301–340 |
| IO / 存储 / 数据库 | Page Cache、mmap、Scoped Storage、原子写、SQLite/WAL、Room、事务索引、DataStore、媒体/Bitmap | 341–380 |
| 端侧 AI | TFLite/ONNX/ExecuTorch、模型转换、量化、卷积/GEMM、Transformer/KV Cache、内存规划、NNAPI/QNN/CoreML、部署评测 | 381–420 |

### Android Framework 子系统拆分

Framework 领域扩到 120 个章节，按 6 个模块组织：

- **启动与进程**：init → Zygote → SystemServer、fork/socket、AMS 进程启动、oom_adj/LMK/PSI
- **IPC 与组件**：Binder 线程池、AIDL、AMS/ATMS、Activity 启动全链路、Task/ActivityRecord、launchMode/taskAffinity
- **WMS 与显示**：WindowManagerGlobal/WindowState/WindowToken、SurfaceControl/Layer/Transaction、Insets/多窗口/分屏/foldable
- **PMS 与安装**：APK 扫描/PackageParser、签名的安装校验、权限模型/AppOps、installd/CE/DE 多用户数据
- **渲染与输入**：Choreographer、RenderThread/HWUI、SurfaceFlinger/BufferQueue/HWC、InputReader/Dispatcher、jank 归因
- **运行时与安全**：ART/JIT/AOT/GC/ClassLoader、native crash/tombstone、HAL/Treble/SELinux、Binder 身份与组件暴露面

## Native Lab 路径

| 路径 | 核心内容 | 关卡 |
| --- | --- | --- |
| Native 语言地基 | 表达式、数组/迭代器、字符串/流、结构体/枚举、调试、预处理 | 01–24 |
| 现代 C++ 工程 | 类、继承、运算符、异常、动态内存、I/O、RAII、模板、并发 | 25–48 |
| 性能与 Android NDK | NEON、Gradle/CMake、JNI 数组/DirectBuffer、native 线程、内存与 profiling | 49–72 |
| 端侧推理 | 张量、GEMM、卷积、量化、Softmax、融合、计算图、Attention、内存规划 | 73–96 |
| 编译、链接与运行 | IR/优化、TLS/CRT、交叉编译、沙箱安全、ELF、动态链接、ABI | 97–120 |
| 综合挑战 | JSON、分配器、线程池、JNI、符号化、Softmax、图执行、端到端推理 | 121–360 |

## Native Lab：18 个模块 × 20 关

Native Lab 也按同一结构扩到 360 关：

- 18 个模块，每个模块 20 关
- 每关 5 个自动测试（其中 2 个代码综合测试）+ 2 道自测
- 每个模块 20 × 5 = **100 个可交互小单元**
- 全部关卡使用真实 C++20 编译与自动测试
- 每个模块结束另设 **1 道模块综合大练习**，使用更大的综合程序覆盖整个模块


### 模块综合大练习

每个 Native Lab 模块学完后，还有一个独立的综合项目页面：

- 18 个模块 × 1 个项目 = **18 个模块项目**
- 每个项目 **5 个综合测试** = **90 个项目测试**
- 项目覆盖该模块的多章知识，而不是只练单一语法点
- 使用同一套在线 C++20 编译器和测试运行器
- 从模块末尾的「模块综合大练习」或课程地图进入

例如「语言基础」的综合项目是「表达式解释器：从词法到求值」，要求把 token、优先级、括号、变量表和错误恢复组合成一个完整程序。其他模块同理：对象模型做场景对象系统，推理算子做算子体检台，systems 做 ELF/链接/ABI 工具，capstone 做端到端引擎。

## 每个模块 20 章

Native Atlas 的 21 个模块全部扩到 20 章；例如「组件与状态」现在是：

- Activity 生命周期
- Fragment 生命周期
- 进程死亡与状态恢复
- View 测量/布局/绘制
- 触摸事件分发
- 边缘到边缘与 Insets
- RecyclerView 缓存与预取
- Compose 状态与重组

已扩模块每个 20 章 × 每章 7 个章节检查 = **140 个可交互小单元**；其余模块按批次继续扩到 20 章。

## 章节化学习

全部 420 个章节采用“先章节、后检查”的结构，每个领域至少 40 个可交互知识点：

1. 顶部 **本章目录** 显示 1–4 节、每节检查进度
2. 每节折叠为独立章节卡，先读机制，再进入 **本章知识点检查**
3. 每个 Key Point 对应一道选择题，选择后立即反馈，答对才计入进度
4. 章节检查、综合自测、面试口述、整章掌握四层状态分开记录

章节练习总计 **1764 道**，另有 **252 个场景综合测试**（每个 3 道综合题，共 756 题）。

| 领域 | 章节 | 交互检查 |
| --- | ---: | ---: |
| Android App | 80 | 560 |
| Jetpack | 60 | 420 |
| Framework | 120 | 840 |
| Kotlin / KMP | 40 | 280 |
| 网络 | 40 | 280 |
| IO / 数据库 | 40 | 280 |
| 端侧 AI | 40 | 280 |

## 图解与学习阶梯

每个章节页顶部都有：

- **结构图**：把启动链路、Binder、AMS、WMS/Surface、PMS、渲染、Compose、协程、网络、SQLite、端侧推理等关键路径画成节点流
- **由浅入深阶梯**：建立模型 → 看运行机制 → 找故障点 → 做工程取舍
- **章节层级**：基础 / 机制 / 故障 / 取舍，配合正文中的 5 个知识点检查

图示是 HTML/CSS 结构图，移动端可横向滚动，不依赖外部图片。

## Android 课程覆盖

Android App 领域按 Google Android 官方课程的能力地图扩展为 16 个章节，覆盖：

- Android 基础与 Compose 基础：组件、状态、布局、导航、生命周期
- 架构与数据：ViewModel、Flow、Room、DataStore、WorkManager、Hilt
- 性能与质量：启动、掉帧、ANR、Baseline Profiles、测试、无障碍
- 平台能力：权限与隐私、后台任务、网络与离线、CameraX/Media3
- 大屏与自适应：WindowSizeClass、多窗口、折叠屏
- 安全：Keystore、加密、Network Security Config、WebView、组件暴露面

## 内容标准

每个 Atlas 章节通常包含：

- **10–20 个知识块**：机制、代码、表格、边界条件、工程取舍、故障案例
- **章节目录**：按原文的 `h` 标题拆成可折叠章节，不再是一整篇长文
- **Android 相关章节的 5 个知识点检查**：每个 Key Point 一道题，即时反馈并保存进度
- **6 道面试追问**：`高频` / `进阶` / `系统` 分级，答案可展开
- **3 道综合自测**
- **5 条 Key Takeaways**
- **可标记掌握**，计入 Atlas 进度

每个 Native Lab 关卡包含：

- **概念块 + Deep Dive**
- **自测 + 面试口述**
- **在线 C++ 编辑器**
- **3 个自动测试**
- **预期输出 / 实际输出逐行 diff**

## 面经与资料参考

章节选题参考了公开面经中的高频主题，并对机制做了原创整理；不复制原文。主要公开来源包括：

- [Android 官方课程](https://developer.android.com/courses?hl=zh-cn)
- [Android Basics with Compose](https://developer.android.com/courses/android-basics-compose/course?hl=zh-cn)
- [最近 Android 面试的一些总结](https://juejin.cn/post/7517945367796138047)
- [月薪 50K 的 Android 面试官：7 个 Framework 问题](https://cloud.tencent.com.cn/developer/article/2498543)
- [2025 Android 资深岗必问的 8 个原理级问题](https://developer.cloud.tencent.com/article/2495792)
- [Android SQLite 性能最佳实践](https://developer.android.com/topic/performance/sqlite-performance-best-practices)
- [Kotlin Multiplatform 文档](https://kotlinlang.org/docs/multiplatform.html)
- [LiteRT / 端侧 AI 文档](https://ai.google.dev/edge/litert)

## 技术实现

- **纯静态、无后端**：可直接部署 GitHub Pages。
- **Native Lab 编译**：Wandbox 公共 API，GCC 13.2 / Clang 17，通过 `c++2a` 选项启用 C++20。
- **前端**：原生 ES Modules，自研代码编辑器、C++ 高亮、行级 diff。
- **路由**：hash 路由，适配 GitHub Pages 子路径。
- **进度**：localStorage，保存 Lab 草稿、完成状态、Atlas 掌握状态。
- **面试题库**：页面内搜索与领域筛选，3240 道 Q&A。
- **章节检查**：420 个 Atlas 章节 × 7 个 Key Point，共 2940 道即时反馈题。
- **综合场景**：420 个章节各 3 道场景题，共 1260 道，考定位、取舍与验证。

> 编译依赖 Wandbox 公共沙箱，可能受排队或速率限制影响。请勿提交敏感代码。

## 快速开始

```bash
# 在仓库根目录执行
python3 -m http.server 4173
# 打开 http://127.0.0.1:4173/
```

## 校验

```bash
# 校验 360 个 Lab 参考实现与 1510 个关卡测试
node scripts/validate.mjs

# 校验 420 个 Atlas 章节、360 个 Lab 关卡、18 个模块项目
node scripts/audit.mjs

# 校验 18 个模块项目与 90 个项目测试
node scripts/validate-projects.mjs
```

依赖：Node.js 18+、`clang++` 或 `g++`。

当前校验结果：**1510 / 1510 关卡测试通过，90 / 90 模块项目测试通过**。

## 项目结构

```text
native-atlas/
├── index.html
├── src/
│   ├── app.js                  # 路由、Native Atlas、Native Lab、面试题库
│   ├── compiler.js             # Wandbox 编译与测试
│   ├── editor.js               # C++ 编辑器
│   ├── data/
│   │   ├── atlas/              # 7 个领域、21 个模块 × 20 章
│   │   ├── curriculum.js       # 360 个 Lab 的模块编排
│   │   ├── *-extended.js       # 扩写的 Lab 课程
│   │   └── ...
│   └── styles.css
├── scripts/
│   ├── validate.mjs
│   ├── validate-projects.mjs
│   └── audit.mjs
└── docs/preview.png
```

## 部署

本仓库当前为 **public**，GitHub Pages 从 `main` 分支根目录发布：

**https://liangqiwen123.github.io/cpp-ascend/**

综合练习入口：

**https://liangqiwen123.github.io/cpp-ascend/#/projects**

本地运行：

```bash
python3 -m http.server 4173
# http://127.0.0.1:4173/
```

## License

[MIT](LICENSE) © 2026 Liangqiwen123

Native Atlas 是独立教学项目，与 Google、Android、JetBrains、Wandbox 无隶属关系。
