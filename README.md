# C++ Ascend

> 从现代 C++ 到 Android NDK，再到端侧模型推理优化。  
> 每个知识点都能在线写、在线编译、逐条测试，并把预期输出和实际输出并排对比。

[**在线学习 →**](https://liangqiwen123.github.io/cpp-ascend/) · [GitHub](https://github.com/Liangqiwen123/cpp-ascend)

![C++ Ascend 首页](docs/preview.png)

## 这是什么

C++ Ascend 是一个纯前端、无需注册的 C++ 进阶学习平台。它不是把语法条目罗列一遍，而是把内容组织成一条可执行的能力路径：

```text
现代 C++ 地基 → 现代 C++ 与工程能力 → 性能工程与 Android NDK → 端侧模型推理优化
```

- **24 个知识点**，分成 4 个阶段、24 个递进关卡。
- **71 个自动测试**，覆盖边界输入、浮点格式、多线程和 int8 推理。
- **每个知识点都有在线练习**，由真实的 GCC / Clang 编译运行。
- **结果逐行对比**，预期输出与你的输出并排展开，差异行高亮。
- **进度自动保存在浏览器**，刷新、关闭页面都不会丢失草稿。
- **自由编译训练场**，可以脱离课程写任意 C++20 代码。

## 课程地图

| 阶段 | 核心内容 | 关卡 |
| --- | --- | --- |
| 01 · 现代 C++ 地基 | 编译链路、类型系统、控制流、函数、指针与引用、STL | 01–06 |
| 02 · 现代 C++ 与工程能力 | RAII、智能指针、移动语义、模板、lambda、并行归约 | 07–12 |
| 03 · 性能工程与 Android NDK | 缓存布局、SIMD、CMake/ABI、JNI 签名、JNI 生命周期、NEON 量化 | 13–18 |
| 04 · 端侧模型推理优化 | 张量布局、GEMM 分块、对称量化、稳定 Softmax、算子融合、量化全连接层 | 19–24 |

NDK 阶段的知识点会在浏览器沙箱中用**可运行的 host C++ 模拟**来验证核心逻辑，例如 ABI 导出函数、JNI 描述符转换、native handle 生命周期和带零点的量化点积。页面同时给出 CMake / Gradle / JNI 的真实工程写法；真正打包 `.so` 仍需要本地 Android NDK 工具链。

## 学习闭环

1. **读**：概念、示例代码、常见坑点与工程实践。
2. **写**：内置编辑器支持 C++ 语法高亮、行号、Tab 缩进和 `Ctrl/⌘ + Enter` 运行。
3. **对**：提交全部测试后，逐条运行并展示预期 / 实际输出 diff。
4. **记**：完成的关卡、提交次数、通过测试数与草稿都会保存到 localStorage。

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
cd cpp-ascend
python3 -m http.server 4173
# 打开 http://127.0.0.1:4173/
```

也可以使用：

```bash
npx serve .
```

## 验证所有参考答案

验证脚本会用本地 C++20 编译器编译 24 份参考实现，并把 71 个测试的 stdin / expected output 全部跑一遍：

```bash
node scripts/validate.mjs
# 或指定编译器
CXX=g++ node scripts/validate.mjs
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
│   └── data/                   # 24 节课程内容与 71 个测试
├── scripts/validate.mjs        # 本地答案验证
└── manifest.webmanifest
```

## 安全与隐私

- 没有账号系统，不收集个人信息。
- 学习进度和代码草稿只存在浏览器 localStorage。
- 点击运行时，代码会发送给第三方 Wandbox 公共服务执行。
- 页面不会把任何凭据、密钥或本地文件发送到编译器。

## License

[MIT](LICENSE) © 2026 Liangqiwen123

编译服务由 [Wandbox](https://wandbox.org/) 提供；本项目与 Wandbox、Google、Android 无隶属关系。
