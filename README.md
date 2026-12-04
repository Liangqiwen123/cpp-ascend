# C++ Ascend

> 从现代 C++、编译链接加载，到 Android NDK 与端侧模型推理优化。<br>
> 每个知识点都能在线写、在线编译、逐条测试，并把预期输出和实际输出并排对比。

[**在线学习 →**](https://liangqiwen123.github.io/cpp-ascend/) · [GitHub](https://github.com/Liangqiwen123/cpp-ascend)

![C++ Ascend 首页](docs/preview.png)

## 这是什么

C++ Ascend 是一个纯前端、无需注册的 C++ 进阶学习平台。它不是把语法条目罗列一遍，而是把内容组织成一条可执行的能力路径：

```text
现代 C++ 地基 → 现代 C++ 与工程能力 → 性能工程与 Android NDK
→ 端侧模型推理优化 → 编译、链接与程序运行 → 综合挑战
```

- **72 个知识点**，分成 6 个部分，每部分 12 章、3 个模块、18 个模块总计，约 39 小时学习量。
- **214 个自动测试**，覆盖边界输入、浮点格式、对象生命周期、JNI、ELF/链接模拟与 int8 推理。
- **144 道章节自测题 + 144 道面试追问**，每章都包含自测、面试口述与编程训练。
- **面试题库页面**：按路径筛选、关键词搜索，合上答案口述后再对照。
- **每个知识点都有在线练习**，由真实的 GCC / Clang 编译运行。
- **结果逐行对比**，预期输出与你的输出并排展开，差异行高亮。
- **进度自动保存在浏览器**，刷新、关闭页面都不会丢失草稿。
- **自由编译训练场**，可以脱离课程写任意 C++20 代码。

## 课程地图

| 阶段 | 核心内容 | 关卡 |
| --- | --- | --- |
| 01 · 现代 C++ 地基 | 表达式、数组/迭代器、字符串/流、结构体/枚举、调试、预处理 | 01–12 |
| 02 · 现代 C++ 与工程能力 | 类、继承、运算符、异常、动态内存、I/O、RAII、模板、并发 | 13–24 |
| 03 · 性能工程与 Android NDK | NEON intrinsics、Gradle/CMake、JNI 数组/DirectBuffer、native 线程、内存与 profiling | 25–36 |
| 04 · 端侧模型推理优化 | 卷积、计算图、Attention、内存规划、推理线程、数值测试 | 37–48 |
| 05 · 编译、链接与程序运行 | IR/优化、TLS/CRT、交叉编译、沙箱安全、ELF、动态链接、ABI | 49–60 |
| 06 · 综合挑战 | JSON、分配器、线程池、JNI、符号化、Softmax、图执行、端到端推理 | 61–72 |

NDK 阶段的知识点会在浏览器沙箱中用**可运行的 host C++ 模拟**来验证核心逻辑，例如 ABI 导出函数、JNI 描述符转换、native handle 生命周期和带零点的量化点积。页面同时给出 CMake / Gradle / JNI 的真实工程写法；真正打包 `.so` 仍需要本地 Android NDK 工具链。

## 内容深度

这套课程不是“语法点速查”，每个知识点都包含三层：

1. **主课程**：概念、代码、工程实践与常见错误。
2. **Deep Dive**：按 C++ Primer 的语义深度补充翻译单元、值类别、特殊成员函数、模板推导、迭代器分类、动态内存、标准库复杂度等细节；按《程序员的自我修养》补充 ELF、符号、重定位、PIC/GOT/PLT、虚拟内存、ABI 与工具链。
3. **章节自测 + 面试口述 + 编程 Lab**：144 道即时反馈自测题、144 道面试追问、72 个可编译练习、214 个自动测试。

新增章节通常包含 **12 个概念块 + 6 个 Deep Dive 块 + 2 道自测 + 2 道面试追问 + 3 个自动测试**。讲解覆盖标准语义、边界条件、复杂度、ABI/性能取舍和常见面试追问，而不是只给结论。

## 学习闭环

1. **读**：概念、示例代码、常见坑点与工程实践。
2. **测**：章节自测立即反馈，把误区提前暴露。
3. **述**：合上答案口述面试追问，练习把原理讲清楚。
4. **写**：内置编辑器支持 C++ 语法高亮、行号、Tab 缩进和 `Ctrl/⌘ + Enter` 运行。
5. **对**：提交全部测试后，逐条运行并展示预期 / 实际输出 diff。
6. **记**：完成的关卡、提交次数、通过测试数与草稿都会保存到 localStorage。

## 技术实现

- **无后端、无数据库**：可直接部署在任何静态托管上。
- **在线编译**：浏览器把代码、标准输入和编译器选项发送到 [Wandbox](https://wandbox.org/) 公共 API，使用 `gcc-13.2.0` 或 `clang-17.0.1`，语言标准为 C++20。
- **前端**：原生 ES Modules + 自研轻量代码编辑器 / 语法高亮 / 行级 diff，没有运行时框架依赖。
- **路由**：hash 路由，适配 GitHub Pages 子路径，无需服务端 rewrite。
- **主题**：深色 / 浅色主题，跟随本地偏好。

> 编译依赖 Wandbox 公共沙箱，可能受排队或速率限制影响。服务不可用时页面仍可阅读，已写代码和进度不会丢失。请勿提交敏感代码。

## 本地运行

项目没有构建步骤，直接启动任意静态文件服务器即可：

```bash
# 在仓库根目录执行
python3 -m http.server 4173
# 打开 http://127.0.0.1:4173/
```

也可以使用：

```bash
npx serve .
```

## 验证所有参考答案

验证脚本会用本地 C++20 编译器编译 72 份参考实现，并把 214 个测试的 stdin / expected output 跑一遍：

```bash
node scripts/validate.mjs
# 或指定编译器
CXX=g++ node scripts/validate.mjs

# 检查 72 章 / 18 模块 / 自测与面试验完整性
node scripts/audit.mjs
```

依赖：Node.js 18+、`clang++` 或 `g++`。

## 部署到 GitHub Pages

仓库已经按 GitHub Pages 项目站点设计，使用相对资源路径和 hash 路由。发布 `main` 分支根目录即可：

1. 进入 **Settings → Pages**。
2. Source 选择 **Deploy from a branch**。
3. Branch 选择 `main`，目录选择 `/ (root)`。
4. 保存后访问 `https://<username>.github.io/cpp-ascend/`。

也可以通过 GitHub CLI 开启：

```bash
gh api -X POST repos/<owner>/<repo>/pages \
  -f 'source[branch]=main' -f 'source[path]=/'
```

## 项目结构

```text
cpp-ascend/
├── index.html                  # 入口与首屏
├── src/
│   ├── app.js                  # 路由、页面渲染、交互编排
│   ├── compiler.js             # Wandbox 编译与测试执行
│   ├── editor.js               # 轻量 C++ 编辑器
│   ├── highlight.js            # C++ 语法高亮
│   ├── store.js                # 学习进度 / 草稿 / 偏好
│   ├── utils.js                # 输出归一化与行级 diff
│   ├── styles.css              # 完整视觉系统与响应式布局
│   └── data/
│       ├── core.js             # C++ 地基
│       ├── modern.js           # 现代 C++ 工程能力
│       ├── performance.js      # 性能、NDK、JNI
│       ├── inference.js        # 端侧推理优化
│       ├── systems.js          # 编译、链接、加载与 ABI
│       ├── capstones.js        # 综合挑战
│       ├── core-extended.js    # 核心语言扩展 6 章
│       ├── modern-extended.js  # 现代 C++ 扩展 6 章
│       ├── android-extended.js # Android/NDK 扩展 6 章
│       ├── inference-extended.js # 推理优化扩展 6 章
│       ├── systems-extended.js # 系统扩展 4 章
│       ├── capstones-extended.js # 综合挑战扩展 8 章
│       ├── curriculum.js       # 72 章 / 18 模块的课程编排
│       ├── deep-dives.js       # C++ Primer / 系统深潜内容
│       └── quizzes.js          # 章节自测题库
├── scripts/validate.mjs        # 本地答案验证
└── manifest.webmanifest
```

## 延伸阅读

- *C++ Primer*（第 5 版）：语言基础、标准库、类、模板与动态内存。
- 《程序员的自我修养：链接、装载与库》：编译链接、ELF、动态链接、内存与运行库。
- [cppreference](https://en.cppreference.com/)：标准库与语言特性的权威速查。
- [Android NDK 文档](https://developer.android.com/ndk)：工具链、JNI 与 ABI。
- [Arm NEON Intrinsics](https://developer.arm.com/architectures/instruction-sets/intrinsics)：SIMD 指令参考。

本项目是独立的教学实现，不是上述书籍或平台的官方配套。

## 安全与隐私

- 没有账号系统，不收集个人信息。
- 学习进度和代码草稿只存在浏览器 localStorage。
- 点击运行时，代码会发送给第三方 Wandbox 公共服务执行。
- 页面不会把任何凭据、密钥或本地文件发送到编译器。

## License

[MIT](LICENSE) © 2026 Liangqiwen123

编译服务由 [Wandbox](https://wandbox.org/) 提供；本项目与 Wandbox、Google、Android 无隶属关系。
