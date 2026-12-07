// Native Atlas · Android 模块级综合项目
// 三个项目分别对应 android-performance / android-jni / android-native，
// 均为纯 C++20、确定性 stdin/stdout 程序，不依赖真实 JNI/NDK。

export const PROJECTS_ANDROID = [
  {
    id: "project-android-performance",
    moduleId: "android-performance",
    trackId: "android",
    title: "缓存分块与 SIMD 图像流水线",
    subtitle: "从 RGB8 到模糊、归约和可复现基准，走完一条 Native 性能管线。",
    minutes: 65,
    difficulty: 4,
    tags: ["cache-blocking", "simd", "cpu-dispatch", "image-pipeline", "benchmark"],
    objectives: [
      "解释 CPU 特性掩码如何决定 SVE、NEON 与标量内核",
      "用分块遍历实现与 tile 大小无关的 3x3 均值模糊",
      "用 lane 累加模拟 SIMD 归约并验证标量/向量 checksum 一致",
      "建立确定性周期模型并读懂 best/median/worst 与加速比",
    ],
    overview: [
      "Android 的 CPU 特性要通过查询获得：NDK 的 android_getCpuFeatures() 返回位掩码，arm64 上 NEON 基本是基线，SVE 只在部分新核心可用。真实代码通常把掩码翻译成函数指针或模板实例，避免在热循环里反复分支；本项目用 bit0=NEON、bit1=SVE 的整数复刻同一套派发。",
      "交错 RGB8 的 stride 是 width*3，逐像素读三个通道会拉大访问跨度，也会浪费缓存行。先做灰度化把数据收拢成连续平面，后续 3x3 邻域就能顺序读取；灰度公式 (77R+150G+29B+128)>>8 是常见的定点 BT.601 近似。",
      "分块并不改变数学结果，它改变的是工作集。把输出切成 tile 后，每一行邻域所需的数据更容易留在 L1/L2；tile 过小会增加循环与边界开销，过大则失去局部性。练习要求同一图像在不同 tile 下 checksum 完全一致，这是优化前必须锁定的正确性契约。",
      "SIMD 的核心是 lane：一条指令并行处理 4 个（NEON）或 8 个（SVE）像素。练习用 std::array<int,8> 做 lane 累加，并保留标量尾循环，对应 NEON 的 vld1q_u8 / vaddq_u16 和 SVE 的可变向量长度。无论走哪条路径，9 邻域求和与 (sum+4)/9 的语义都不能变。",
      "基准部分刻意不读墙钟：基础操作数、tile 开销、lane 数和固定 setup 组成周期模型，再由 checksum 派生抖动，得到可复现的 best/median/worst 与加速比。真实工程应使用 simpleperf、Perfetto 或 ndk-profiler，并记录频率、温度和绑核策略；模型只用于训练拆解能力。小图或 tile 小于 lane 时，固定 setup 会让向量路径反而更慢，ratio 小于 1 是正常信号。",
    ],
    exercise: {
      title: "实现可派发的图像性能管线",
      brief: "程序从 stdin 读取宽高、CPU 特性掩码、分块大小、重复次数和交错 RGB8 像素，先转成灰度平面，再按块完成 3x3 均值模糊，最后输出归约、校验和、标量/向量一致性以及确定性的 benchmark 统计。特性掩码决定 SVE、NEON 或标量内核，分块大小只能影响遍历顺序，不能改变任何像素结果。所有输出必须可复现。",
      requirements: [
        "读取 w、h、feature mask、tile、reps，再读 w*h*3 个 0..255 的 RGB 分量；参数非法时输出 error 并返回 1",
        "灰度化使用 (77R + 150G + 29B + 128) >> 8，结果截断到 0..255",
        "3x3 均值模糊在边界使用 clamp 坐标，输出 (sum + 4) / 9；结果必须与分块大小无关",
        "按 tile x tile 的块遍历，输出 tile 和 tiles=ceil(w/tile)*ceil(h/tile)",
        "mask bit0=NEON、bit1=SVE，优先级 SVE(8 lane) > NEON(4 lane) > scalar(1 lane)；同时计算标量与选中内核并校验 checksum 一致",
        "归约输出 sum/min/max，checksum 使用 FNV-1a 32 位并输出 8 位小写十六进制",
        "benchmark 使用确定性周期模型：scalar=像素*13+tiles*16，vector=ceil(像素*13/lanes)+tiles*8+40，每个 rep 加上由 checksum 派生的抖动",
        "输出 best/median/worst（偶数样本取中间两个的平均）与 speedup，加速比保留两位小数",
      ],
      starter:
        "#include <cstdint>\n" +
        "#include <iostream>\n" +
        "#include <vector>\n" +
        "\n" +
        "// 读取 w、h、feature mask、tile、reps 以及 w*h*3 个 RGB 分量。\n" +
        "// TODO: 完成 RGB8 灰度化，并用 tile 分块实现 3x3 均值模糊。\n" +
        "// TODO: 根据 mask 的 bit0/bit1 选择 NEON、SVE 或 scalar，并比较两条路径。\n" +
        "// TODO: 输出 layout、kernel、reduce、checksum、verify 与 benchmark 统计。\n" +
        "\n" +
        "int main() {\n" +
        "    int w = 0;\n" +
        "    int h = 0;\n" +
        "    std::cin >> w >> h;\n" +
        "    // TODO: 读取剩余输入并实现完整流水线。\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "// 图像性能管线：RGB8 → 灰度平面 → 分块 3x3 模糊 → 归约/校验和 → 确定性基准。\n" +
        "#include <algorithm>\n" +
        "#include <array>\n" +
        "#include <cstddef>\n" +
        "#include <cstdint>\n" +
        "#include <iomanip>\n" +
        "#include <iostream>\n" +
        "#include <stdexcept>\n" +
        "#include <string>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "constexpr int kMaxLanes = 8;\n" +
        "\n" +
        "struct Dispatch {\n" +
        "    const char* name;\n" +
        "    int lanes;\n" +
        "};\n" +
        "\n" +
        "struct BenchStats {\n" +
        "    std::uint64_t best = 0;\n" +
        "    std::uint64_t median = 0;\n" +
        "    std::uint64_t worst = 0;\n" +
        "};\n" +
        "\n" +
        "std::uint64_t ceil_div(std::uint64_t a, std::uint64_t b) {\n" +
        "    return (a + b - 1) / b;\n" +
        "}\n" +
        "\n" +
        "std::uint32_t fnv1a(const std::vector<std::uint8_t>& data) {\n" +
        "    std::uint32_t hash = 2166136261u;\n" +
        "    for (std::uint8_t byte : data) {\n" +
        "        hash ^= byte;\n" +
        "        hash *= 16777619u;\n" +
        "    }\n" +
        "    return hash;\n" +
        "}\n" +
        "\n" +
        "std::uint64_t median_of(std::vector<std::uint64_t> samples) {\n" +
        "    std::sort(samples.begin(), samples.end());\n" +
        "    const std::size_t n = samples.size();\n" +
        "    if (n % 2 == 1) {\n" +
        "        return samples[n / 2];\n" +
        "    }\n" +
        "    return (samples[n / 2 - 1] + samples[n / 2]) / 2;\n" +
        "}\n" +
        "\n" +
        "Dispatch choose_kernel(std::uint32_t mask) {\n" +
        "    if ((mask & 0x2u) != 0) {\n" +
        "        return {\"sve\", 8};\n" +
        "    }\n" +
        "    if ((mask & 0x1u) != 0) {\n" +
        "        return {\"neon\", 4};\n" +
        "    }\n" +
        "    return {\"scalar\", 1};\n" +
        "}\n" +
        "\n" +
        "std::uint32_t parse_mask(const std::string& text) {\n" +
        "    std::size_t consumed = 0;\n" +
        "    std::uint32_t value = 0;\n" +
        "    if (text.size() > 2 && text[0] == '0' && (text[1] == 'x' || text[1] == 'X')) {\n" +
        "        value = static_cast<std::uint32_t>(std::stoul(text.substr(2), &consumed, 16));\n" +
        "        if (consumed + 2 != text.size()) {\n" +
        "            throw std::invalid_argument(\"mask\");\n" +
        "        }\n" +
        "    } else {\n" +
        "        value = static_cast<std::uint32_t>(std::stoul(text, &consumed, 10));\n" +
        "        if (consumed != text.size()) {\n" +
        "            throw std::invalid_argument(\"mask\");\n" +
        "        }\n" +
        "    }\n" +
        "    return value;\n" +
        "}\n" +
        "\n" +
        "// 把交错 RGB8 收拢成连续灰度平面，后续邻域访问更缓存友好。\n" +
        "std::vector<std::uint8_t> rgb_to_gray(const std::vector<std::uint8_t>& rgb, int w, int h) {\n" +
        "    const std::size_t count = static_cast<std::size_t>(w) * static_cast<std::size_t>(h);\n" +
        "    std::vector<std::uint8_t> gray(count, 0);\n" +
        "    for (std::size_t i = 0; i < count; ++i) {\n" +
        "        const int r = rgb[i * 3 + 0];\n" +
        "        const int g = rgb[i * 3 + 1];\n" +
        "        const int b = rgb[i * 3 + 2];\n" +
        "        gray[i] = static_cast<std::uint8_t>((77 * r + 150 * g + 29 * b + 128) >> 8);\n" +
        "    }\n" +
        "    return gray;\n" +
        "}\n" +
        "\n" +
        "// 分块遍历；lane 只改变一次处理多少像素，不改变 9 邻域语义。\n" +
        "std::vector<std::uint8_t> box_blur(const std::vector<std::uint8_t>& src, int w, int h, int tile, int lanes) {\n" +
        "    std::vector<std::uint8_t> dst(src.size(), 0);\n" +
        "    const int tiles_x = (w + tile - 1) / tile;\n" +
        "    const int tiles_y = (h + tile - 1) / tile;\n" +
        "\n" +
        "    const auto blur_one = [&](int x, int y) {\n" +
        "        int sum = 0;\n" +
        "        for (int dy = -1; dy <= 1; ++dy) {\n" +
        "            const int yy = std::clamp(y + dy, 0, h - 1);\n" +
        "            for (int dx = -1; dx <= 1; ++dx) {\n" +
        "                const int xx = std::clamp(x + dx, 0, w - 1);\n" +
        "                sum += src[static_cast<std::size_t>(yy) * static_cast<std::size_t>(w) +\n" +
        "                           static_cast<std::size_t>(xx)];\n" +
        "            }\n" +
        "        }\n" +
        "        return static_cast<std::uint8_t>((sum + 4) / 9);\n" +
        "    };\n" +
        "\n" +
        "    for (int by = 0; by < tiles_y; ++by) {\n" +
        "        for (int bx = 0; bx < tiles_x; ++bx) {\n" +
        "            const int y0 = by * tile;\n" +
        "            const int y1 = std::min(h, y0 + tile);\n" +
        "            const int x0 = bx * tile;\n" +
        "            const int x1 = std::min(w, x0 + tile);\n" +
        "            for (int y = y0; y < y1; ++y) {\n" +
        "                int x = x0;\n" +
        "                for (; x + lanes <= x1; x += lanes) {\n" +
        "                    std::array<int, kMaxLanes> acc{};\n" +
        "                    for (int dy = -1; dy <= 1; ++dy) {\n" +
        "                        const int yy = std::clamp(y + dy, 0, h - 1);\n" +
        "                        for (int dx = -1; dx <= 1; ++dx) {\n" +
        "                            for (int lane = 0; lane < lanes; ++lane) {\n" +
        "                                const int xx = std::clamp(x + lane + dx, 0, w - 1);\n" +
        "                                acc[static_cast<std::size_t>(lane)] +=\n" +
        "                                    src[static_cast<std::size_t>(yy) * static_cast<std::size_t>(w) +\n" +
        "                                        static_cast<std::size_t>(xx)];\n" +
        "                            }\n" +
        "                        }\n" +
        "                    }\n" +
        "                    for (int lane = 0; lane < lanes; ++lane) {\n" +
        "                        dst[static_cast<std::size_t>(y) * static_cast<std::size_t>(w) +\n" +
        "                            static_cast<std::size_t>(x + lane)] =\n" +
        "                            static_cast<std::uint8_t>((acc[static_cast<std::size_t>(lane)] + 4) / 9);\n" +
        "                    }\n" +
        "                }\n" +
        "                for (; x < x1; ++x) {\n" +
        "                    dst[static_cast<std::size_t>(y) * static_cast<std::size_t>(w) +\n" +
        "                        static_cast<std::size_t>(x)] = blur_one(x, y);\n" +
        "                }\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "    return dst;\n" +
        "}\n" +
        "\n" +
        "// 用确定性周期模型代替墙钟，checksum 派生抖动保证可复现。\n" +
        "std::vector<std::uint64_t> make_samples(std::uint64_t base_ops,\n" +
        "                                        std::uint64_t tiles,\n" +
        "                                        int lanes,\n" +
        "                                        bool vector_kernel,\n" +
        "                                        std::uint32_t checksum,\n" +
        "                                        int reps) {\n" +
        "    std::uint64_t work = 0;\n" +
        "    if (vector_kernel) {\n" +
        "        work = ceil_div(base_ops, static_cast<std::uint64_t>(lanes)) + tiles * 8 + 40;\n" +
        "    } else {\n" +
        "        work = base_ops + tiles * 16;\n" +
        "    }\n" +
        "    std::vector<std::uint64_t> samples;\n" +
        "    samples.reserve(static_cast<std::size_t>(reps));\n" +
        "    for (int rep = 0; rep < reps; ++rep) {\n" +
        "        const std::uint64_t jitter =\n" +
        "            (static_cast<std::uint64_t>(checksum) >> ((rep % 8) * 4)) & 0x3Fu;\n" +
        "        samples.push_back(work + jitter);\n" +
        "    }\n" +
        "    return samples;\n" +
        "}\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    int w = 0;\n" +
        "    int h = 0;\n" +
        "    std::string mask_text;\n" +
        "    int tile = 0;\n" +
        "    int reps = 0;\n" +
        "    if (!(std::cin >> w >> h >> mask_text >> tile >> reps)) {\n" +
        "        std::cout << \"error input\\n\";\n" +
        "        return 1;\n" +
        "    }\n" +
        "    if (w <= 0 || h <= 0 || w > 256 || h > 256 || tile <= 0 || tile > 128 ||\n" +
        "        reps <= 0 || reps > 16) {\n" +
        "        std::cout << \"error range\\n\";\n" +
        "        return 1;\n" +
        "    }\n" +
        "    std::uint32_t mask = 0;\n" +
        "    try {\n" +
        "        mask = parse_mask(mask_text);\n" +
        "    } catch (const std::exception&) {\n" +
        "        std::cout << \"error mask\\n\";\n" +
        "        return 1;\n" +
        "    }\n" +
        "\n" +
        "    const std::size_t pixels = static_cast<std::size_t>(w) * static_cast<std::size_t>(h);\n" +
        "    std::vector<std::uint8_t> rgb(pixels * 3, 0);\n" +
        "    for (std::size_t i = 0; i < rgb.size(); ++i) {\n" +
        "        int value = 0;\n" +
        "        if (!(std::cin >> value) || value < 0 || value > 255) {\n" +
        "            std::cout << \"error pixel\\n\";\n" +
        "            return 1;\n" +
        "        }\n" +
        "        rgb[i] = static_cast<std::uint8_t>(value);\n" +
        "    }\n" +
        "\n" +
        "    const Dispatch kernel = choose_kernel(mask);\n" +
        "    const std::vector<std::uint8_t> gray = rgb_to_gray(rgb, w, h);\n" +
        "    const std::vector<std::uint8_t> scalar_image = box_blur(gray, w, h, tile, 1);\n" +
        "    const std::vector<std::uint8_t> vector_image = box_blur(gray, w, h, tile, kernel.lanes);\n" +
        "\n" +
        "    const std::uint32_t scalar_checksum = fnv1a(scalar_image);\n" +
        "    const std::uint32_t vector_checksum = fnv1a(vector_image);\n" +
        "    const std::uint32_t checksum = (kernel.lanes == 1) ? scalar_checksum : vector_checksum;\n" +
        "\n" +
        "    const std::vector<std::uint8_t>& selected =\n" +
        "        (kernel.lanes == 1) ? scalar_image : vector_image;\n" +
        "    std::uint64_t sum = 0;\n" +
        "    int minimum = 255;\n" +
        "    int maximum = 0;\n" +
        "    for (std::uint8_t value : selected) {\n" +
        "        sum += value;\n" +
        "        minimum = std::min(minimum, static_cast<int>(value));\n" +
        "        maximum = std::max(maximum, static_cast<int>(value));\n" +
        "    }\n" +
        "\n" +
        "    const int tiles_x = (w + tile - 1) / tile;\n" +
        "    const int tiles_y = (h + tile - 1) / tile;\n" +
        "    const std::uint64_t tile_count =\n" +
        "        static_cast<std::uint64_t>(tiles_x) * static_cast<std::uint64_t>(tiles_y);\n" +
        "\n" +
        "    const std::uint64_t base_ops = static_cast<std::uint64_t>(pixels) * 13u;\n" +
        "    std::vector<std::uint64_t> scalar_samples =\n" +
        "        make_samples(base_ops, tile_count, 1, false, checksum, reps);\n" +
        "    std::vector<std::uint64_t> selected_samples =\n" +
        "        make_samples(base_ops, tile_count, kernel.lanes, kernel.lanes > 1, checksum, reps);\n" +
        "    const std::uint64_t scalar_median = median_of(scalar_samples);\n" +
        "    const std::uint64_t selected_median = median_of(selected_samples);\n" +
        "\n" +
        "    std::sort(selected_samples.begin(), selected_samples.end());\n" +
        "    BenchStats bench;\n" +
        "    bench.best = selected_samples.front();\n" +
        "    bench.worst = selected_samples.back();\n" +
        "    bench.median = median_of(selected_samples);\n" +
        "\n" +
        "    const double speedup = static_cast<double>(scalar_median) /\n" +
        "                           static_cast<double>(selected_median);\n" +
        "\n" +
        "    std::cout << \"layout rgb8=interleaved stride=\" << w * 3\n" +
        "              << \" gray_stride=\" << w << \" pixels=\" << pixels\n" +
        "              << \" tile=\" << tile << \" tiles=\" << tile_count << '\\n';\n" +
        "    std::cout << \"kernel \" << kernel.name << \" lanes=\" << kernel.lanes\n" +
        "              << \" mask=0x\" << std::hex << mask << std::dec << '\\n';\n" +
        "    std::cout << \"reduce sum=\" << sum << \" min=\" << minimum << \" max=\" << maximum << '\\n';\n" +
        "    std::cout << \"checksum \" << std::hex << std::setfill('0') << std::setw(8)\n" +
        "              << checksum << std::dec << std::setfill(' ') << '\\n';\n" +
        "    std::cout << \"verify \" << ((scalar_checksum == vector_checksum) ? \"ok\" : \"mismatch\")\n" +
        "              << \" scalar=\" << std::hex << std::setfill('0') << std::setw(8)\n" +
        "              << scalar_checksum << \" vector=\" << std::setw(8) << vector_checksum\n" +
        "              << std::dec << std::setfill(' ') << '\\n';\n" +
        "    std::cout << \"bench kernel=\" << kernel.name << \" reps=\" << reps\n" +
        "              << \" best=\" << bench.best << \" median=\" << bench.median\n" +
        "              << \" worst=\" << bench.worst << '\\n';\n" +
        "    std::cout << \"speedup scalar_med=\" << scalar_median\n" +
        "              << \" selected_med=\" << selected_median\n" +
        "              << \" ratio=\" << std::fixed << std::setprecision(2) << speedup << '\\n';\n" +
        "    return 0;\n" +
        "}\n",
      hint: "先把灰度图和标量模糊写对，再抽出 blur(src, tile, lanes)。lane 循环只改变一次处理多少个像素，不改变每个像素的 9 邻域公式；最后用同一个 FNV-1a 值比较两条路径。",
      success: "你已经把布局、分块、SIMD 等价性和基准统计串成一条可复现的管线。",
      tests: [
        {
          name: "NEON 分块四像素",
          stdin: "4 4\n0x1 4 3\n11 48 85 122 159 196 233 14 51 88 125 162 199 236 17 54 91 128 165 202 239 20 57 94 131 168 205 242 23 60 97 134 171 208 245 26 63 100 137 174 211 248 29 66 103 140 177 214\n",
          expected: "layout rgb8=interleaved stride=12 gray_stride=4 pixels=16 tile=4 tiles=1\nkernel neon lanes=4 mask=0x1\nreduce sum=2040 min=104 max=149\nchecksum d43cbd9b\nverify ok scalar=d43cbd9b vector=d43cbd9b\nbench kernel=neon reps=3 best=125 median=127 worst=161\nspeedup scalar_med=251 selected_med=127 ratio=1.98\n",
        },
        {
          name: "SVE 宽行与尾处理",
          stdin: "10 3\n0x3 10 4\n7 60 113 166 219 16 69 122 175 228 25 78 131 184 237 34 87 140 193 246 43 96 149 202 255 52 105 158 211 8 61 114 167 220 17 70 123 176 229 26 79 132 185 238 35 88 141 194 247 44 97 150 203 0 53 106 159 212 9 62 115 168 221 18 71 124 177 230 27 80 133 186 239 36 89 142 195 248 45 98 151 204 1 54 107 160 213 10 63 116\n",
          expected: "layout rgb8=interleaved stride=30 gray_stride=10 pixels=30 tile=10 tiles=1\nkernel sve lanes=8 mask=0x3\nreduce sum=3703 min=84 max=151\nchecksum fc938350\nverify ok scalar=fc938350 vector=fc938350\nbench kernel=sve reps=4 best=100 median=131 worst=153\nspeedup scalar_med=440 selected_med=131 ratio=3.36\n",
        },
        {
          name: "仅点积位回退标量",
          stdin: "6 4\n0x4 2 2\n93 110 127 144 161 178 195 212 229 246 7 24 41 58 75 92 109 126 143 160 177 194 211 228 245 6 23 40 57 74 91 108 125 142 159 176 193 210 227 244 5 22 39 56 73 90 107 124 141 158 175 192 209 226 243 4 21 38 55 72 89 106 123 140 157 174 191 208 225 242 3 20\n",
          expected: "layout rgb8=interleaved stride=18 gray_stride=6 pixels=24 tile=2 tiles=6\nkernel scalar lanes=1 mask=0x4\nreduce sum=2952 min=89 max=155\nchecksum e10ff48f\nverify ok scalar=e10ff48f vector=e10ff48f\nbench kernel=scalar reps=2 best=416 median=419 worst=423\nspeedup scalar_med=419 selected_med=419 ratio=1.00\n",
        },
        {
          name: "单像素边界",
          stdin: "1 1\n0x1 1 1\n200 200 200\n",
          expected: "layout rgb8=interleaved stride=3 gray_stride=1 pixels=1 tile=1 tiles=1\nkernel neon lanes=4 mask=0x1\nreduce sum=200 min=200 max=200\nchecksum 4d0b3b77\nverify ok scalar=4d0b3b77 vector=4d0b3b77\nbench kernel=neon reps=1 best=107 median=107 worst=107\nspeedup scalar_med=84 selected_med=107 ratio=0.79\n",
        },
        {
          name: "NEON 加额外特性位",
          stdin: "7 5\n0x5 4 5\n41 70 99 128 157 186 215 244 17 46 75 104 133 162 191 220 249 22 51 80 109 138 167 196 225 254 27 56 85 114 143 172 201 230 3 32 61 90 119 148 177 206 235 8 37 66 95 124 153 182 211 240 13 42 71 100 129 158 187 216 245 18 47 76 105 134 163 192 221 250 23 52 81 110 139 168 197 226 255 28 57 86 115 144 173 202 231 4 33 62 91 120 149 178 207 236 9 38 67 96 125 154 183 212 241\n",
          expected: "layout rgb8=interleaved stride=21 gray_stride=7 pixels=35 tile=4 tiles=4\nkernel neon lanes=4 mask=0x5\nreduce sum=4494 min=118 max=154\nchecksum 7e106c27\nverify ok scalar=7e106c27 vector=7e106c27\nbench kernel=neon reps=5 best=188 median=202 worst=230\nspeedup scalar_med=535 selected_med=202 ratio=2.65\n",
        },
      ],
    },
  },
  {
    id: "project-android-jni",
    moduleId: "android-jni",
    trackId: "android",
    title: "JNI 边界模拟器：引用、回调与异常",
    subtitle: "在纯 C++ 里重建 JNIEnv 的规则，看清每一次跨边界的所有权。",
    minutes: 70,
    difficulty: 4,
    tags: ["jni", "local-ref", "global-ref", "thread-attach", "native-buffer"],
    objectives: [
      "解析 JNI 方法描述符，计算参数个数、槽位与返回类型",
      "实现局部引用帧、全局引用和存活对象的生命周期统计",
      "模拟线程 attach、Java 回调与线程局部异常的检查/清除",
      "区分数组复制提交、JNI_ABORT 丢弃与 DirectByteBuffer 的原生所有权",
    ],
    overview: [
      "JNIEnv 是线程相关的：每个线程第一次进入 native 都要通过 JavaVM::AttachCurrentThread 拿到自己的 Env，退出前 DetachCurrentThread。把 Env 缓存到全局变量是最常见的崩溃来源之一，因为它只在创建它的线程有效。本项目用每个 worker 独立的 Env 对象模拟这条规则。",
      "方法描述符描述参数与返回值，例如 (IJLjava/lang/String;[B)J 表示 int、long、String、byte[]，返回 long；J 和 D 占两个槽位，对象与数组各占一个引用槽。真实工程可用 javap -s 查看签名，或用 RegisterNatives 在 JNI_OnLoad 中显式注册，避免依赖符号名。",
      "局部引用只在当前 native 调用和当前线程内有效，数量受 VM 限制；PushLocalFrame / PopLocalFrame 可以批量释放。全局引用必须显式 NewGlobalRef / DeleteGlobalRef，生命周期跨越调用和线程。练习同时统计 local/global 引用与存活对象，泄漏会在结尾暴露。",
      "Java 回调通过 CallVoidMethod 等函数完成，回调可能抛出异常；JNI 异常是线程局部的，native 代码必须用 ExceptionCheck 检查，再决定 ExceptionDescribe 打印和 ExceptionClear 清除。带着 pending exception 继续调用大多数 JNI 函数是未定义行为。",
      "数组通常通过 GetByteArrayElements 拿到一份拷贝，ReleaseByteArrayElements 的 mode=0 会把修改提交回 Java，JNI_ABORT 则丢弃修改；GetPrimitiveArrayCritical 可能暂停 GC，必须尽快释放。练习用 copy/commit/abort 模拟这两种所有权。",
      "DirectByteBuffer 的内存由 native 侧负责：NewDirectByteBuffer 只包装地址，不接管释放；malloc/free 与 Java 引用生命周期彼此独立。真实项目常用 Arena 或池化管理，并在 JNI_OnUnload 或显式 close 时释放；练习用 leak-native 标记漏掉的 free。",
    ],
    exercise: {
      title: "实现一个可复现的 JNI 调用现场",
      brief: "从 stdin 读取方法名、JNI 描述符、工作线程数、payload 和 flags，启动一个纯 C++ 的 JNI 运行时：解析签名、创建局部与全局引用、让多个线程 attach 后回调、触发并清除异常，最后验证数组释放模式、DirectByteBuffer 所有权以及引用和原生内存的泄漏账本。所有输出必须可复现。",
      requirements: [
        "解析 (args)ret 描述符，支持 B/C/D/F/I/J/S/Z、L...; 与 [ 数组；J/D 占两个槽位，其余一个；输出 args/slots/ret，非法描述符输出 error",
        "校验方法名并输出 Java_com_example_Native_<method> registered=1",
        "读取 1..4 个 worker；每个 worker attach、PushLocalFrame、创建局部引用、PopLocalFrame、detach，并输出 attach/detach 计数",
        "主线程创建回调对象的全局引用；每个 worker 通过 newLocalRef 回调，按 id 输出 callback，并报告 locals_peak",
        "worker 0 抛出 java/lang/IllegalStateException；用 ExceptionCheck、ExceptionDescribe、ExceptionClear 处理，keep 标志只改变 deferred 记录，detach 前必须清除",
        "byte[] 通过 GetByteArrayElements 拷贝并逐字节加一；commit 时写回，abort 时丢弃，输出 16 进制 data",
        "DirectByteBuffer 大小为 payload+8，字节按 (i*37+11)&0xFF 填充并计算 FNV-1a；默认 free，leak-native 时保留并记账",
        "汇总 locals/globals/objects 与原生泄漏，输出 result OK 或 result LEAK；leak-global 与 leak-native 都必须被检出",
      ],
      starter:
        "#include <cstdint>\n" +
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <vector>\n" +
        "\n" +
        "// TODO: 解析 (args)ret 形式的 JNI 方法描述符，统计参数与槽位。\n" +
        "// TODO: 实现局部引用帧、全局引用、回调、线程 attach 与异常清理。\n" +
        "// TODO: 模拟 byte[] 的 commit/abort 释放模式和 DirectByteBuffer 所有权。\n" +
        "// TODO: 输出引用账本与 result OK/LEAK。\n" +
        "\n" +
        "int main() {\n" +
        "    std::string method_name;\n" +
        "    std::string descriptor;\n" +
        "    int workers = 0;\n" +
        "    std::string payload;\n" +
        "    std::cin >> method_name >> descriptor >> workers >> payload;\n" +
        "    // TODO: 读取 flags 并实现完整的 JNI 调用现场。\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "// 纯 C++ 的 JNI 现场：签名 → 引用 → 回调/attach → 异常 → 数组与 DirectBuffer 所有权。\n" +
        "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <cstdint>\n" +
        "#include <iomanip>\n" +
        "#include <iostream>\n" +
        "#include <mutex>\n" +
        "#include <string>\n" +
        "#include <thread>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "using Handle = int;\n" +
        "\n" +
        "enum class Kind {\n" +
        "    String,\n" +
        "    ByteArray,\n" +
        "    Callback,\n" +
        "    DirectBuffer,\n" +
        "};\n" +
        "\n" +
        "struct Object {\n" +
        "    Kind kind = Kind::String;\n" +
        "    std::string text;\n" +
        "    std::vector<std::uint8_t> bytes;\n" +
        "    int refs = 0;\n" +
        "    bool alive = false;\n" +
        "};\n" +
        "\n" +
        "// 模拟 VM 的对象表、引用计数和线程局部异常状态。\n" +
        "class Vm {\n" +
        "public:\n" +
        "    Handle create(Kind kind, std::string text, std::vector<std::uint8_t> bytes) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        Object object;\n" +
        "        object.kind = kind;\n" +
        "        object.text = std::move(text);\n" +
        "        object.bytes = std::move(bytes);\n" +
        "        object.refs = 1;\n" +
        "        object.alive = true;\n" +
        "        objects_.push_back(std::move(object));\n" +
        "        ++objects_alive_;\n" +
        "        ++local_refs_;\n" +
        "        return static_cast<Handle>(objects_.size() - 1);\n" +
        "    }\n" +
        "\n" +
        "    Handle add_local_ref(Handle handle) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        if (!alive_locked(handle)) {\n" +
        "            return 0;\n" +
        "        }\n" +
        "        ++objects_[static_cast<std::size_t>(handle)].refs;\n" +
        "        ++local_refs_;\n" +
        "        return handle;\n" +
        "    }\n" +
        "\n" +
        "    Handle add_global_ref(Handle handle) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        if (!alive_locked(handle)) {\n" +
        "            return 0;\n" +
        "        }\n" +
        "        ++objects_[static_cast<std::size_t>(handle)].refs;\n" +
        "        ++global_refs_;\n" +
        "        peak_global_refs_ = std::max(peak_global_refs_, global_refs_);\n" +
        "        return handle;\n" +
        "    }\n" +
        "\n" +
        "    void release_local(Handle handle) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        if (!alive_locked(handle)) {\n" +
        "            return;\n" +
        "        }\n" +
        "        if (local_refs_ > 0) {\n" +
        "            --local_refs_;\n" +
        "        }\n" +
        "        release_locked(handle);\n" +
        "    }\n" +
        "\n" +
        "    void release_global(Handle handle) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        if (!alive_locked(handle)) {\n" +
        "            return;\n" +
        "        }\n" +
        "        if (global_refs_ > 0) {\n" +
        "            --global_refs_;\n" +
        "        }\n" +
        "        release_locked(handle);\n" +
        "    }\n" +
        "\n" +
        "    bool alive(Handle handle) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return alive_locked(handle);\n" +
        "    }\n" +
        "\n" +
        "    Kind kind_of(Handle handle) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        if (!alive_locked(handle)) {\n" +
        "            return Kind::String;\n" +
        "        }\n" +
        "        return objects_[static_cast<std::size_t>(handle)].kind;\n" +
        "    }\n" +
        "\n" +
        "    void set_bytes(Handle handle, const std::vector<std::uint8_t>& bytes) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        if (alive_locked(handle)) {\n" +
        "            objects_[static_cast<std::size_t>(handle)].bytes = bytes;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::vector<std::uint8_t> bytes_of(Handle handle) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        if (!alive_locked(handle)) {\n" +
        "            return {};\n" +
        "        }\n" +
        "        return objects_[static_cast<std::size_t>(handle)].bytes;\n" +
        "    }\n" +
        "\n" +
        "    std::string text_of(Handle handle) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        if (!alive_locked(handle)) {\n" +
        "            return {};\n" +
        "        }\n" +
        "        return objects_[static_cast<std::size_t>(handle)].text;\n" +
        "    }\n" +
        "\n" +
        "    void raise(const std::string& name) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        pending_ = true;\n" +
        "        pending_name_ = name;\n" +
        "        ++exceptions_raised_;\n" +
        "    }\n" +
        "\n" +
        "    bool check() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return pending_;\n" +
        "    }\n" +
        "\n" +
        "    std::string pending_name() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return pending_name_;\n" +
        "    }\n" +
        "\n" +
        "    void clear() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        if (pending_) {\n" +
        "            pending_ = false;\n" +
        "            pending_name_.clear();\n" +
        "            ++exceptions_cleared_;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    void attach() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        ++attach_count_;\n" +
        "    }\n" +
        "\n" +
        "    void detach() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        ++detach_count_;\n" +
        "    }\n" +
        "\n" +
        "    void record_native_leak(std::uint64_t bytes) {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        ++native_leaks_;\n" +
        "        leaked_bytes_ += bytes;\n" +
        "    }\n" +
        "\n" +
        "    int local_refs() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return local_refs_;\n" +
        "    }\n" +
        "\n" +
        "    int global_refs() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return global_refs_;\n" +
        "    }\n" +
        "\n" +
        "    int peak_global_refs() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return peak_global_refs_;\n" +
        "    }\n" +
        "\n" +
        "    int objects_alive() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return objects_alive_;\n" +
        "    }\n" +
        "\n" +
        "    int exceptions_raised() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return exceptions_raised_;\n" +
        "    }\n" +
        "\n" +
        "    int exceptions_cleared() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return exceptions_cleared_;\n" +
        "    }\n" +
        "\n" +
        "    bool pending() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return pending_;\n" +
        "    }\n" +
        "\n" +
        "    int attach_count() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return attach_count_;\n" +
        "    }\n" +
        "\n" +
        "    int detach_count() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return detach_count_;\n" +
        "    }\n" +
        "\n" +
        "    int native_leaks() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return native_leaks_;\n" +
        "    }\n" +
        "\n" +
        "    std::uint64_t leaked_bytes() {\n" +
        "        std::lock_guard<std::mutex> lock(mu_);\n" +
        "        return leaked_bytes_;\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    bool alive_locked(Handle handle) const {\n" +
        "        return handle > 0 && static_cast<std::size_t>(handle) < objects_.size() &&\n" +
        "               objects_[static_cast<std::size_t>(handle)].alive;\n" +
        "    }\n" +
        "\n" +
        "    void release_locked(Handle handle) {\n" +
        "        Object& object = objects_[static_cast<std::size_t>(handle)];\n" +
        "        if (object.refs > 0) {\n" +
        "            --object.refs;\n" +
        "        }\n" +
        "        if (object.refs == 0 && object.alive) {\n" +
        "            object.alive = false;\n" +
        "            object.text.clear();\n" +
        "            object.bytes.clear();\n" +
        "            --objects_alive_;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::mutex mu_;\n" +
        "    std::vector<Object> objects_{1};\n" +
        "    int objects_alive_ = 0;\n" +
        "    int local_refs_ = 0;\n" +
        "    int global_refs_ = 0;\n" +
        "    int peak_global_refs_ = 0;\n" +
        "    int exceptions_raised_ = 0;\n" +
        "    int exceptions_cleared_ = 0;\n" +
        "    bool pending_ = false;\n" +
        "    std::string pending_name_;\n" +
        "    int attach_count_ = 0;\n" +
        "    int detach_count_ = 0;\n" +
        "    int native_leaks_ = 0;\n" +
        "    std::uint64_t leaked_bytes_ = 0;\n" +
        "};\n" +
        "\n" +
        "// 每个线程独立的 JNIEnv：局部引用帧、全局引用和异常操作。\n" +
        "class Env {\n" +
        "public:\n" +
        "    Env(Vm& vm, int thread_id) : vm_(vm), thread_id_(thread_id) {}\n" +
        "\n" +
        "    void attach() {\n" +
        "        if (attached_) {\n" +
        "            return;\n" +
        "        }\n" +
        "        attached_ = true;\n" +
        "        vm_.attach();\n" +
        "    }\n" +
        "\n" +
        "    void detach() {\n" +
        "        if (!attached_) {\n" +
        "            return;\n" +
        "        }\n" +
        "        while (!frames_.empty()) {\n" +
        "            pop_local_frame();\n" +
        "        }\n" +
        "        while (!locals_.empty()) {\n" +
        "            delete_local_ref(locals_.back());\n" +
        "        }\n" +
        "        attached_ = false;\n" +
        "        vm_.detach();\n" +
        "    }\n" +
        "\n" +
        "    Handle new_string(const std::string& text) {\n" +
        "        return track(vm_.create(Kind::String, text, {}));\n" +
        "    }\n" +
        "\n" +
        "    Handle new_byte_array(const std::vector<std::uint8_t>& bytes) {\n" +
        "        return track(vm_.create(Kind::ByteArray, {}, bytes));\n" +
        "    }\n" +
        "\n" +
        "    Handle new_callback(const std::string& name) {\n" +
        "        return track(vm_.create(Kind::Callback, name, {}));\n" +
        "    }\n" +
        "\n" +
        "    Handle new_direct_buffer(const std::vector<std::uint8_t>& bytes) {\n" +
        "        return track(vm_.create(Kind::DirectBuffer, {}, bytes));\n" +
        "    }\n" +
        "\n" +
        "    Handle new_local_ref(Handle handle) {\n" +
        "        Handle local = vm_.add_local_ref(handle);\n" +
        "        if (local != 0) {\n" +
        "            locals_.push_back(local);\n" +
        "            if (locals_.size() > peak_locals_) {\n" +
        "                peak_locals_ = locals_.size();\n" +
        "            }\n" +
        "        }\n" +
        "        return local;\n" +
        "    }\n" +
        "\n" +
        "    Handle new_global_ref(Handle handle) {\n" +
        "        return vm_.add_global_ref(handle);\n" +
        "    }\n" +
        "\n" +
        "    void delete_local_ref(Handle handle) {\n" +
        "        for (std::size_t i = locals_.size(); i > 0; --i) {\n" +
        "            if (locals_[i - 1] == handle) {\n" +
        "                locals_.erase(locals_.begin() + static_cast<std::ptrdiff_t>(i - 1));\n" +
        "                vm_.release_local(handle);\n" +
        "                return;\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    void delete_global_ref(Handle handle) {\n" +
        "        vm_.release_global(handle);\n" +
        "    }\n" +
        "\n" +
        "    void push_local_frame(int capacity) {\n" +
        "        (void)capacity;\n" +
        "        frames_.push_back(locals_.size());\n" +
        "    }\n" +
        "\n" +
        "    void pop_local_frame() {\n" +
        "        if (frames_.empty()) {\n" +
        "            return;\n" +
        "        }\n" +
        "        const std::size_t mark = frames_.back();\n" +
        "        frames_.pop_back();\n" +
        "        while (locals_.size() > mark) {\n" +
        "            const Handle handle = locals_.back();\n" +
        "            locals_.pop_back();\n" +
        "            vm_.release_local(handle);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::vector<std::uint8_t> get_byte_array_elements(Handle handle) {\n" +
        "        return vm_.bytes_of(handle);\n" +
        "    }\n" +
        "\n" +
        "    void release_byte_array_elements(Handle handle,\n" +
        "                                     const std::vector<std::uint8_t>& data,\n" +
        "                                     bool commit) {\n" +
        "        if (commit) {\n" +
        "            vm_.set_bytes(handle, data);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    void raise(const std::string& name) {\n" +
        "        vm_.raise(name);\n" +
        "    }\n" +
        "\n" +
        "    bool exception_check() {\n" +
        "        return vm_.check();\n" +
        "    }\n" +
        "\n" +
        "    std::string exception_name() {\n" +
        "        return vm_.pending_name();\n" +
        "    }\n" +
        "\n" +
        "    void exception_describe() {\n" +
        "        (void)vm_.pending_name();\n" +
        "    }\n" +
        "\n" +
        "    void exception_clear() {\n" +
        "        vm_.clear();\n" +
        "    }\n" +
        "\n" +
        "    Kind kind_of(Handle handle) {\n" +
        "        return vm_.kind_of(handle);\n" +
        "    }\n" +
        "\n" +
        "    int thread_id() const {\n" +
        "        return thread_id_;\n" +
        "    }\n" +
        "\n" +
        "    std::size_t peak_locals() const {\n" +
        "        return peak_locals_;\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    Handle track(Handle handle) {\n" +
        "        locals_.push_back(handle);\n" +
        "        if (locals_.size() > peak_locals_) {\n" +
        "            peak_locals_ = locals_.size();\n" +
        "        }\n" +
        "        return handle;\n" +
        "    }\n" +
        "\n" +
        "    Vm& vm_;\n" +
        "    int thread_id_ = 0;\n" +
        "    bool attached_ = false;\n" +
        "    std::vector<Handle> locals_;\n" +
        "    std::vector<std::size_t> frames_;\n" +
        "    std::size_t peak_locals_ = 0;\n" +
        "};\n" +
        "\n" +
        "struct Signature {\n" +
        "    int args = 0;\n" +
        "    int slots = 0;\n" +
        "    std::string ret;\n" +
        "};\n" +
        "\n" +
        "bool is_primitive(char c) {\n" +
        "    switch (c) {\n" +
        "        case 'B':\n" +
        "        case 'C':\n" +
        "        case 'D':\n" +
        "        case 'F':\n" +
        "        case 'I':\n" +
        "        case 'J':\n" +
        "        case 'S':\n" +
        "        case 'Z':\n" +
        "            return true;\n" +
        "        default:\n" +
        "            return false;\n" +
        "    }\n" +
        "}\n" +
        "\n" +
        "bool parse_one_type(const std::string& text, std::size_t& pos, bool allow_void,\n" +
        "                    std::string& type, int& slots) {\n" +
        "    if (pos >= text.size()) {\n" +
        "        return false;\n" +
        "    }\n" +
        "    const std::size_t start = pos;\n" +
        "    int dimensions = 0;\n" +
        "    while (pos < text.size() && text[pos] == '[') {\n" +
        "        ++dimensions;\n" +
        "        ++pos;\n" +
        "    }\n" +
        "    if (pos >= text.size()) {\n" +
        "        return false;\n" +
        "    }\n" +
        "    const char code = text[pos];\n" +
        "    if (code == 'L') {\n" +
        "        const std::size_t semicolon = text.find(';', pos);\n" +
        "        if (semicolon == std::string::npos) {\n" +
        "            return false;\n" +
        "        }\n" +
        "        pos = semicolon + 1;\n" +
        "    } else if (code == 'V') {\n" +
        "        if (!allow_void || dimensions != 0) {\n" +
        "            return false;\n" +
        "        }\n" +
        "        ++pos;\n" +
        "    } else if (is_primitive(code)) {\n" +
        "        ++pos;\n" +
        "    } else {\n" +
        "        return false;\n" +
        "    }\n" +
        "    type = text.substr(start, pos - start);\n" +
        "    slots = (dimensions == 0 && (code == 'J' || code == 'D')) ? 2 : 1;\n" +
        "    return true;\n" +
        "}\n" +
        "\n" +
        "// 解析 (args)ret，J/D 占两个槽位，数组和对象各占一个引用槽。\n" +
        "bool parse_descriptor(const std::string& text, Signature& signature, std::string& error) {\n" +
        "    if (text.size() < 3 || text[0] != '(') {\n" +
        "        error = \"descriptor\";\n" +
        "        return false;\n" +
        "    }\n" +
        "    std::size_t pos = 1;\n" +
        "    while (pos < text.size() && text[pos] != ')') {\n" +
        "        std::string type;\n" +
        "        int slots = 0;\n" +
        "        if (!parse_one_type(text, pos, false, type, slots)) {\n" +
        "            error = \"descriptor\";\n" +
        "            return false;\n" +
        "        }\n" +
        "        ++signature.args;\n" +
        "        signature.slots += slots;\n" +
        "    }\n" +
        "    if (pos >= text.size() || text[pos] != ')') {\n" +
        "        error = \"descriptor\";\n" +
        "        return false;\n" +
        "    }\n" +
        "    ++pos;\n" +
        "    int return_slots = 0;\n" +
        "    if (!parse_one_type(text, pos, true, signature.ret, return_slots)) {\n" +
        "        error = \"descriptor\";\n" +
        "        return false;\n" +
        "    }\n" +
        "    if (pos != text.size()) {\n" +
        "        error = \"descriptor\";\n" +
        "        return false;\n" +
        "    }\n" +
        "    return true;\n" +
        "}\n" +
        "\n" +
        "bool valid_method_name(const std::string& name) {\n" +
        "    if (name.empty() || name.size() > 48) {\n" +
        "        return false;\n" +
        "    }\n" +
        "    for (char c : name) {\n" +
        "        const bool ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||\n" +
        "                        (c >= '0' && c <= '9') || c == '_';\n" +
        "        if (!ok) {\n" +
        "            return false;\n" +
        "        }\n" +
        "    }\n" +
        "    return true;\n" +
        "}\n" +
        "\n" +
        "std::vector<std::string> split_flags(const std::string& text) {\n" +
        "    std::vector<std::string> flags;\n" +
        "    std::string current;\n" +
        "    for (char c : text) {\n" +
        "        if (c == ',') {\n" +
        "            if (!current.empty()) {\n" +
        "                flags.push_back(current);\n" +
        "                current.clear();\n" +
        "            }\n" +
        "        } else if (c != ' ' && c != '\\t') {\n" +
        "            current.push_back(c);\n" +
        "        }\n" +
        "    }\n" +
        "    if (!current.empty()) {\n" +
        "        flags.push_back(current);\n" +
        "    }\n" +
        "    return flags;\n" +
        "}\n" +
        "\n" +
        "std::string hex_bytes(const std::vector<std::uint8_t>& data) {\n" +
        "    std::string out;\n" +
        "    out.reserve(data.size() * 2);\n" +
        "    const char* digits = \"0123456789abcdef\";\n" +
        "    for (std::uint8_t byte : data) {\n" +
        "        out.push_back(digits[(byte >> 4) & 0x0Fu]);\n" +
        "        out.push_back(digits[byte & 0x0Fu]);\n" +
        "    }\n" +
        "    return out;\n" +
        "}\n" +
        "\n" +
        "std::uint32_t fnv1a(const std::vector<std::uint8_t>& data) {\n" +
        "    std::uint32_t hash = 2166136261u;\n" +
        "    for (std::uint8_t byte : data) {\n" +
        "        hash ^= byte;\n" +
        "        hash *= 16777619u;\n" +
        "    }\n" +
        "    return hash;\n" +
        "}\n" +
        "\n" +
        "struct WorkerReport {\n" +
        "    int id = 0;\n" +
        "    bool attached = false;\n" +
        "    bool detached = false;\n" +
        "    std::size_t locals_peak = 0;\n" +
        "    std::string callback;\n" +
        "    bool exception = false;\n" +
        "    bool cleared = false;\n" +
        "    bool deferred = false;\n" +
        "    std::string exception_name;\n" +
        "};\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "// 主线程建立调用现场，worker 真正 attach 后并发回调。\n" +
        "int main() {\n" +
        "    std::string method_name;\n" +
        "    std::string descriptor;\n" +
        "    int workers = 0;\n" +
        "    std::string payload;\n" +
        "    if (!(std::cin >> method_name >> descriptor >> workers >> payload)) {\n" +
        "        std::cout << \"error input\\n\";\n" +
        "        return 1;\n" +
        "    }\n" +
        "    std::string flag_line;\n" +
        "    std::getline(std::cin >> std::ws, flag_line);\n" +
        "\n" +
        "    if (!valid_method_name(method_name)) {\n" +
        "        std::cout << \"error method\\n\";\n" +
        "        return 1;\n" +
        "    }\n" +
        "    if (descriptor.size() > 256) {\n" +
        "        std::cout << \"error descriptor\\n\";\n" +
        "        return 1;\n" +
        "    }\n" +
        "    Signature signature;\n" +
        "    std::string parse_error;\n" +
        "    if (!parse_descriptor(descriptor, signature, parse_error)) {\n" +
        "        std::cout << \"error \" << parse_error << '\\n';\n" +
        "        return 1;\n" +
        "    }\n" +
        "    if (workers < 1 || workers > 4) {\n" +
        "        std::cout << \"error workers\\n\";\n" +
        "        return 1;\n" +
        "    }\n" +
        "    if (payload.empty() || payload.size() > 64) {\n" +
        "        std::cout << \"error payload\\n\";\n" +
        "        return 1;\n" +
        "    }\n" +
        "\n" +
        "    bool abort_release = false;\n" +
        "    bool leak_global = false;\n" +
        "    bool leak_native = false;\n" +
        "    bool keep_exception = false;\n" +
        "    for (const std::string& flag : split_flags(flag_line)) {\n" +
        "        if (flag.empty() || flag == \"none\") {\n" +
        "            continue;\n" +
        "        }\n" +
        "        if (flag == \"abort\") {\n" +
        "            abort_release = true;\n" +
        "        } else if (flag == \"leak-global\") {\n" +
        "            leak_global = true;\n" +
        "        } else if (flag == \"leak-native\") {\n" +
        "            leak_native = true;\n" +
        "        } else if (flag == \"keep\") {\n" +
        "            keep_exception = true;\n" +
        "        } else {\n" +
        "            std::cout << \"error flag\\n\";\n" +
        "            return 1;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    Vm vm;\n" +
        "    Env main_env(vm, -1);\n" +
        "    main_env.attach();\n" +
        "    main_env.push_local_frame(8);\n" +
        "\n" +
        "    const std::vector<std::uint8_t> payload_bytes(payload.begin(), payload.end());\n" +
        "    const Handle string_ref = main_env.new_string(payload);\n" +
        "    const Handle array_ref = main_env.new_byte_array(payload_bytes);\n" +
        "    const Handle callback_ref = main_env.new_callback(\"nativeCallback\");\n" +
        "    const Handle global_callback = main_env.new_global_ref(callback_ref);\n" +
        "\n" +
        "    std::vector<std::uint8_t> elements = main_env.get_byte_array_elements(array_ref);\n" +
        "    for (std::uint8_t& byte : elements) {\n" +
        "        byte = static_cast<std::uint8_t>(byte + 1);\n" +
        "    }\n" +
        "    main_env.release_byte_array_elements(array_ref, elements, !abort_release);\n" +
        "    const std::vector<std::uint8_t> array_after = main_env.get_byte_array_elements(array_ref);\n" +
        "\n" +
        "    std::vector<std::uint8_t> native_buffer(payload.size() + 8);\n" +
        "    for (std::size_t i = 0; i < native_buffer.size(); ++i) {\n" +
        "        native_buffer[i] = static_cast<std::uint8_t>((i * 37 + 11) & 0xFF);\n" +
        "    }\n" +
        "    const std::uint32_t buffer_checksum = fnv1a(native_buffer);\n" +
        "    const Handle direct_ref = main_env.new_direct_buffer(native_buffer);\n" +
        "    const std::size_t main_peak = main_env.peak_locals();\n" +
        "    const std::size_t buffer_size = native_buffer.size();\n" +
        "    bool native_freed = false;\n" +
        "    if (!leak_native) {\n" +
        "        native_buffer.clear();\n" +
        "        native_buffer.shrink_to_fit();\n" +
        "        native_freed = true;\n" +
        "    } else {\n" +
        "        vm.record_native_leak(static_cast<std::uint64_t>(buffer_size));\n" +
        "    }\n" +
        "\n" +
        "    std::vector<WorkerReport> reports(static_cast<std::size_t>(workers));\n" +
        "    std::vector<std::thread> threads;\n" +
        "    threads.reserve(static_cast<std::size_t>(workers));\n" +
        "    for (int id = 0; id < workers; ++id) {\n" +
        "        threads.emplace_back([&, id]() {\n" +
        "            WorkerReport report;\n" +
        "            report.id = id;\n" +
        "            Env env(vm, id);\n" +
        "            env.attach();\n" +
        "            report.attached = true;\n" +
        "            env.push_local_frame(4);\n" +
        "            const Handle local_callback = env.new_local_ref(global_callback);\n" +
        "            if (env.kind_of(local_callback) != Kind::Callback) {\n" +
        "                env.raise(\"java/lang/ClassCastException\");\n" +
        "            }\n" +
        "            report.callback = payload + \":\" + std::to_string(id);\n" +
        "            if (id == 0) {\n" +
        "                env.raise(\"java/lang/IllegalStateException\");\n" +
        "            }\n" +
        "            if (id == 0 && env.exception_check()) {\n" +
        "                report.exception = true;\n" +
        "                report.exception_name = env.exception_name();\n" +
        "                env.exception_describe();\n" +
        "                if (keep_exception) {\n" +
        "                    report.deferred = true;\n" +
        "                }\n" +
        "                env.exception_clear();\n" +
        "                report.cleared = true;\n" +
        "            }\n" +
        "            const Handle temporary = env.new_string(report.callback);\n" +
        "            (void)temporary;\n" +
        "            env.delete_local_ref(temporary);\n" +
        "            report.locals_peak = env.peak_locals();\n" +
        "            env.pop_local_frame();\n" +
        "            env.detach();\n" +
        "            report.detached = true;\n" +
        "            reports[static_cast<std::size_t>(id)] = report;\n" +
        "        });\n" +
        "    }\n" +
        "    for (std::thread& thread : threads) {\n" +
        "        thread.join();\n" +
        "    }\n" +
        "\n" +
        "    main_env.delete_local_ref(direct_ref);\n" +
        "    main_env.delete_local_ref(callback_ref);\n" +
        "    main_env.delete_local_ref(array_ref);\n" +
        "    main_env.delete_local_ref(string_ref);\n" +
        "    main_env.pop_local_frame();\n" +
        "    if (!leak_global) {\n" +
        "        main_env.delete_global_ref(global_callback);\n" +
        "    }\n" +
        "    main_env.detach();\n" +
        "\n" +
        "    const int global_live = vm.global_refs();\n" +
        "    const int object_live = vm.objects_alive();\n" +
        "    const int native_leaks = vm.native_leaks();\n" +
        "    const bool leak = global_live != 0 || native_leaks != 0;\n" +
        "\n" +
        "    std::cout << \"descriptor \" << descriptor << \" args=\" << signature.args\n" +
        "              << \" slots=\" << signature.slots << \" ret=\" << signature.ret << '\\n';\n" +
        "    std::cout << \"native Java_com_example_Native_\" << method_name << \" registered=1\\n\";\n" +
        "    std::cout << \"threads workers=\" << workers << \" main=1 attach=\" << vm.attach_count()\n" +
        "              << \" detach=\" << vm.detach_count() << '\\n';\n" +
        "    for (const WorkerReport& report : reports) {\n" +
        "        std::cout << \"worker id=\" << report.id\n" +
        "                  << \" attach=\" << (report.attached ? 1 : 0)\n" +
        "                  << \" detach=\" << (report.detached ? 1 : 0)\n" +
        "                  << \" locals_peak=\" << report.locals_peak\n" +
        "                  << \" callback=\" << report.callback\n" +
        "                  << \" exception=\" << (report.exception ? report.exception_name : \"none\")\n" +
        "                  << \" cleared=\" << (report.cleared ? 1 : 0)\n" +
        "                  << \" deferred=\" << (report.deferred ? 1 : 0) << '\\n';\n" +
        "    }\n" +
        "    std::cout << \"exception raised=\" << vm.exceptions_raised()\n" +
        "              << \" cleared=\" << vm.exceptions_cleared()\n" +
        "              << \" pending=\" << (vm.pending() ? 1 : 0)\n" +
        "              << \" deferred=\" << (keep_exception ? 1 : 0) << '\\n';\n" +
        "    std::cout << \"array size=\" << payload.size()\n" +
        "              << \" elements=copy release=\" << (abort_release ? \"abort\" : \"commit\")\n" +
        "              << \" data=\" << hex_bytes(array_after) << '\\n';\n" +
        "    std::cout << \"direct size=\" << buffer_size\n" +
        "              << \" checksum=\" << std::hex << std::setfill('0') << std::setw(8)\n" +
        "              << buffer_checksum << std::dec << std::setfill(' ')\n" +
        "              << \" freed=\" << (native_freed ? 1 : 0) << '\\n';\n" +
        "    std::cout << \"refs main_peak=\" << main_peak\n" +
        "              << \" locals_live=\" << vm.local_refs()\n" +
        "              << \" globals_live=\" << global_live\n" +
        "              << \" objects_live=\" << object_live\n" +
        "              << \" peak_global=\" << vm.peak_global_refs() << '\\n';\n" +
        "    std::cout << \"ownership direct_freed=\" << (native_freed ? 1 : 0)\n" +
        "              << \" native_leaks=\" << native_leaks\n" +
        "              << \" leaked_bytes=\" << vm.leaked_bytes() << '\\n';\n" +
        "    std::cout << \"result \" << (leak ? \"LEAK\" : \"OK\") << '\\n';\n" +
        "    return 0;\n" +
        "}\n",
      hint: "先写描述符解析器和引用计数器，再让 worker 真正并行。异常是线程局部的，所以只让一个线程 raise/check/clear；数组提交与 DirectBuffer 释放是两套独立的所有权，别混在一起算。",
      success: "你已经能让引用、回调、异常与原生内存在同一条调用链上各归其位。",
      tests: [
        {
          name: "默认提交与清理",
          stdin: "process (IJLjava/lang/String;[B)J\n2\nhello\nnone\n",
          expected: "descriptor (IJLjava/lang/String;[B)J args=4 slots=5 ret=J\nnative Java_com_example_Native_process registered=1\nthreads workers=2 main=1 attach=3 detach=3\nworker id=0 attach=1 detach=1 locals_peak=2 callback=hello:0 exception=java/lang/IllegalStateException cleared=1 deferred=0\nworker id=1 attach=1 detach=1 locals_peak=2 callback=hello:1 exception=none cleared=0 deferred=0\nexception raised=1 cleared=1 pending=0 deferred=0\narray size=5 elements=copy release=commit data=69666d6d70\ndirect size=13 checksum=aee9fb82 freed=1\nrefs main_peak=4 locals_live=0 globals_live=0 objects_live=0 peak_global=1\nownership direct_freed=1 native_leaks=0 leaked_bytes=0\nresult OK\n",
        },
        {
          name: "JNI_ABORT 丢弃修改",
          stdin: "process (J[D[Ljava/lang/String;)V\n3\nndk\nabort\n",
          expected: "descriptor (J[D[Ljava/lang/String;)V args=3 slots=4 ret=V\nnative Java_com_example_Native_process registered=1\nthreads workers=3 main=1 attach=4 detach=4\nworker id=0 attach=1 detach=1 locals_peak=2 callback=ndk:0 exception=java/lang/IllegalStateException cleared=1 deferred=0\nworker id=1 attach=1 detach=1 locals_peak=2 callback=ndk:1 exception=none cleared=0 deferred=0\nworker id=2 attach=1 detach=1 locals_peak=2 callback=ndk:2 exception=none cleared=0 deferred=0\nexception raised=1 cleared=1 pending=0 deferred=0\narray size=3 elements=copy release=abort data=6e646b\ndirect size=11 checksum=2d9e9dc9 freed=1\nrefs main_peak=4 locals_live=0 globals_live=0 objects_live=0 peak_global=1\nownership direct_freed=1 native_leaks=0 leaked_bytes=0\nresult OK\n",
        },
        {
          name: "全局引用泄漏",
          stdin: "process ()V\n1\nvm\nleak-global\n",
          expected: "descriptor ()V args=0 slots=0 ret=V\nnative Java_com_example_Native_process registered=1\nthreads workers=1 main=1 attach=2 detach=2\nworker id=0 attach=1 detach=1 locals_peak=2 callback=vm:0 exception=java/lang/IllegalStateException cleared=1 deferred=0\nexception raised=1 cleared=1 pending=0 deferred=0\narray size=2 elements=copy release=commit data=776e\ndirect size=10 checksum=846eecce freed=1\nrefs main_peak=4 locals_live=0 globals_live=1 objects_live=1 peak_global=1\nownership direct_freed=1 native_leaks=0 leaked_bytes=0\nresult LEAK\n",
        },
        {
          name: "原生缓冲泄漏与延迟清理",
          stdin: "process (ZLjava/lang/String;)I\n2\nnative\nleak-native,keep\n",
          expected: "descriptor (ZLjava/lang/String;)I args=2 slots=2 ret=I\nnative Java_com_example_Native_process registered=1\nthreads workers=2 main=1 attach=3 detach=3\nworker id=0 attach=1 detach=1 locals_peak=2 callback=native:0 exception=java/lang/IllegalStateException cleared=1 deferred=1\nworker id=1 attach=1 detach=1 locals_peak=2 callback=native:1 exception=none cleared=0 deferred=0\nexception raised=1 cleared=1 pending=0 deferred=1\narray size=6 elements=copy release=commit data=6f62756a7766\ndirect size=14 checksum=c856ce2a freed=0\nrefs main_peak=4 locals_live=0 globals_live=0 objects_live=0 peak_global=1\nownership direct_freed=0 native_leaks=1 leaked_bytes=14\nresult LEAK\n",
        },
        {
          name: "四线程与二维数组签名",
          stdin: "process (Ljava/lang/String;[I[[B)D\n4\nbridge\nnone\n",
          expected: "descriptor (Ljava/lang/String;[I[[B)D args=3 slots=3 ret=D\nnative Java_com_example_Native_process registered=1\nthreads workers=4 main=1 attach=5 detach=5\nworker id=0 attach=1 detach=1 locals_peak=2 callback=bridge:0 exception=java/lang/IllegalStateException cleared=1 deferred=0\nworker id=1 attach=1 detach=1 locals_peak=2 callback=bridge:1 exception=none cleared=0 deferred=0\nworker id=2 attach=1 detach=1 locals_peak=2 callback=bridge:2 exception=none cleared=0 deferred=0\nworker id=3 attach=1 detach=1 locals_peak=2 callback=bridge:3 exception=none cleared=0 deferred=0\nexception raised=1 cleared=1 pending=0 deferred=0\narray size=6 elements=copy release=commit data=63736a656866\ndirect size=14 checksum=c856ce2a freed=1\nrefs main_peak=4 locals_live=0 globals_live=0 objects_live=0 peak_global=1\nownership direct_freed=1 native_leaks=0 leaked_bytes=0\nresult OK\n",
        },
      ],
    },
  },
  {
    id: "project-android-native",
    moduleId: "android-native",
    trackId: "android",
    title: "Native 任务运行时：线程池、Arena 与追踪",
    subtitle: "把调度、分配、trace 和 sanitizer 账本装进一个确定性运行时。",
    minutes: 75,
    difficulty: 4,
    tags: ["thread-pool", "arena", "tracing", "benchmark", "sanitizer"],
    objectives: [
      "用真实线程池执行固定分区任务并保证输出可复现",
      "实现带对齐、红区和 chunk 扩容的 arena 分配器",
      "生成虚拟 tracing span 并统计 makespan、利用率与分位数",
      "用 sanitizer 风格账本识别泄漏、双重释放、越界写和分配失败",
    ],
    overview: [
      "线程池把任务提交与执行解耦：固定数量的 worker 从队列取任务，主线程只负责提交和等待。真实实现需要 mutex + condition_variable 或无锁队列，并处理唤醒丢失、关闭和异常；练习为了让输出可复现，采用 id % workers 的固定分区，但每个任务仍由真实 std::thread 执行。",
      "Arena 是 native 运行时最常见的分配器：向系统一次要一大块 chunk，之后用 bump pointer 顺序切分，分配只是对齐与指针加法，释放则统一 reset。练习按 16 字节对齐，并为每次分配保留 16 字节右红区；chunk 用尽时按 maxChunks 扩容，超出就报告分配失败。",
      "Tracing span 记录一段工作的开始与结束。真实 Android 可用 Perfetto 的 Trace SDK 或 ATrace，把任务、锁和 IO 放进同一条时间线；练习用每个 worker 的累计 cost 生成虚拟 span，保证没有墙钟噪声时也能观察串行段和负载不均。",
      "Benchmark 不只看平均值：makespan 决定端到端延迟，utilization 反映并行效率，p50/p95 暴露长尾。练习用整数运算计算分位数和吞吐，避免浮点格式化差异；真实压测还应记录 CPU 频率、热状态和任务到达分布。",
      "Sanitizer 风格账本把内存错误显式化：写超过 alloc 记 redzone，frees=0 记泄漏，frees>=2 记双重释放，alloc=0 却 free 记非法释放，arena 扩容失败记 alloc-fail。真实工程对应 ASan/HWASan 的红区与影子内存，以及 LeakSanitizer 的退出报告。",
      "整个运行时故意保持确定性：固定分区、固定分配顺序、固定虚拟时钟，因此同一输入在任何机器上都产生同一份输出。真实调度并不确定，测试应锁定语义而不是线程交错；把不确定性隔离在可注入的时钟和调度器后面，是 Native 工程化的重要习惯。",
    ],
    exercise: {
      title: "实现带账本的任务运行时",
      brief: "读取 worker 数、arena 块大小、最大块数以及每个任务的 cost、alloc、write、frees，用真实线程池并发执行固定分区任务；每个 worker 拥有自己的 chunk arena，生成虚拟 span，统计 makespan、利用率和分位数，并用 sanitizer 风格账本报告泄漏、双重释放、越界写与分配失败。",
      requirements: [
        "读取 workers、chunkBytes、maxChunks、taskCount，再读 taskCount 行 id/cost/alloc/write/frees；校验 id 覆盖 0..N-1 与取值范围",
        "按 id % workers 固定分区，每个 worker 用真实 std::thread 执行自己的任务，结果写入独立下标以保证可复现",
        "每个 worker 持有独立 arena：16 字节对齐、16 字节右红区、chunk 用尽时扩容，超过 maxChunks 或单次分配大于 chunk 时记 alloc-fail",
        "对 min(write, alloc) 个字节计算 FNV-1a 32 位 checksum 并输出 8 位小写十六进制；alloc=0 时 checksum 为 0",
        "sanitizer 账本：write>alloc 记 redzone，frees=0 记 leak，frees>=2 记 double-free，alloc=0 且 frees>0 记 invalid-free",
        "每个 worker 的 span 从 0 开始按任务 cost 累加，按 id 输出 span=start-end；makespan 取所有 worker 的最大结束时间",
        "benchmark 输出 p50、p95、max、utilization（整数百分比）和 throughput（每 1000 周期的任务数）",
        "输出 arena 汇总与 result CLEAN/ISSUES；任何泄漏、双重释放、越界、非法释放或分配失败都判为 ISSUES",
      ],
      starter:
        "#include <cstdint>\n" +
        "#include <iostream>\n" +
        "#include <vector>\n" +
        "\n" +
        "// TODO: 读取 workers、chunkBytes、maxChunks 与任务列表。\n" +
        "// TODO: 用固定分区的真实线程池执行任务，每个 worker 持有独立 arena。\n" +
        "// TODO: 生成 span，统计 makespan、利用率与 p50/p95。\n" +
        "// TODO: 用 sanitizer 风格账本报告 leak、double-free、redzone 与 alloc-fail。\n" +
        "\n" +
        "int main() {\n" +
        "    int workers = 0;\n" +
        "    std::uint64_t chunk_bytes = 0;\n" +
        "    int max_chunks = 0;\n" +
        "    int task_count = 0;\n" +
        "    std::cin >> workers >> chunk_bytes >> max_chunks >> task_count;\n" +
        "    // TODO: 实现 arena、线程池、追踪与汇总输出。\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "// 任务运行时：固定分区线程池 → per-worker arena → trace → sanitizer 账本。\n" +
        "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <cstdint>\n" +
        "#include <iomanip>\n" +
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <thread>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "std::uint64_t align_up(std::uint64_t value, std::uint64_t alignment) {\n" +
        "    return (value + alignment - 1) / alignment * alignment;\n" +
        "}\n" +
        "\n" +
        "struct Task {\n" +
        "    int id = 0;\n" +
        "    std::uint64_t cost = 0;\n" +
        "    std::uint64_t alloc = 0;\n" +
        "    std::uint64_t write = 0;\n" +
        "    int frees = 0;\n" +
        "};\n" +
        "\n" +
        "struct ArenaStats {\n" +
        "    std::uint64_t chunks = 0;\n" +
        "    std::uint64_t capacity = 0;\n" +
        "    std::uint64_t used = 0;\n" +
        "    std::uint64_t payload = 0;\n" +
        "    std::uint64_t redzone = 0;\n" +
        "    std::uint64_t padding = 0;\n" +
        "    std::uint64_t allocs = 0;\n" +
        "    std::uint64_t fails = 0;\n" +
        "};\n" +
        "\n" +
        "// 16 字节对齐的 bump arena，每次分配带 16 字节右红区。\n" +
        "class Arena {\n" +
        "public:\n" +
        "    Arena(std::uint64_t chunk_bytes, int max_chunks)\n" +
        "        : chunk_bytes_(chunk_bytes), max_chunks_(max_chunks) {}\n" +
        "\n" +
        "    bool allocate(std::uint64_t bytes, std::uint64_t& offset) {\n" +
        "        const std::uint64_t raw = bytes + kRedzone;\n" +
        "        const std::uint64_t need = align_up(raw, kAlignment);\n" +
        "        if (need > chunk_bytes_) {\n" +
        "            ++stats_.fails;\n" +
        "            return false;\n" +
        "        }\n" +
        "        if (chunks_.empty() || cursor_ + need > chunk_bytes_) {\n" +
        "            if (static_cast<int>(chunks_.size()) >= max_chunks_) {\n" +
        "                ++stats_.fails;\n" +
        "                return false;\n" +
        "            }\n" +
        "            chunks_.emplace_back(static_cast<std::size_t>(chunk_bytes_), 0);\n" +
        "            cursor_ = 0;\n" +
        "        }\n" +
        "        offset = cursor_;\n" +
        "        cursor_ += need;\n" +
        "        stats_.used += need;\n" +
        "        stats_.payload += bytes;\n" +
        "        stats_.redzone += kRedzone;\n" +
        "        stats_.padding += need - raw;\n" +
        "        ++stats_.allocs;\n" +
        "        return true;\n" +
        "    }\n" +
        "\n" +
        "    const ArenaStats& stats() const {\n" +
        "        return stats_;\n" +
        "    }\n" +
        "\n" +
        "    std::uint64_t capacity() const {\n" +
        "        return static_cast<std::uint64_t>(chunks_.size()) * chunk_bytes_;\n" +
        "    }\n" +
        "\n" +
        "    std::uint64_t chunks() const {\n" +
        "        return static_cast<std::uint64_t>(chunks_.size());\n" +
        "    }\n" +
        "\n" +
        "    static constexpr std::uint64_t kAlignment = 16;\n" +
        "    static constexpr std::uint64_t kRedzone = 16;\n" +
        "\n" +
        "private:\n" +
        "    std::uint64_t chunk_bytes_ = 0;\n" +
        "    int max_chunks_ = 0;\n" +
        "    std::vector<std::vector<std::uint8_t>> chunks_;\n" +
        "    std::uint64_t cursor_ = 0;\n" +
        "    ArenaStats stats_;\n" +
        "};\n" +
        "\n" +
        "struct TaskResult {\n" +
        "    int id = 0;\n" +
        "    int worker = 0;\n" +
        "    std::uint64_t cost = 0;\n" +
        "    std::uint64_t alloc = 0;\n" +
        "    std::uint64_t write = 0;\n" +
        "    int frees = 0;\n" +
        "    std::uint64_t start = 0;\n" +
        "    std::uint64_t end = 0;\n" +
        "    std::uint32_t checksum = 0;\n" +
        "    std::string status = \"ok\";\n" +
        "};\n" +
        "\n" +
        "std::uint32_t task_checksum(const Task& task, std::uint64_t written) {\n" +
        "    std::uint32_t hash = 2166136261u;\n" +
        "    for (std::uint64_t i = 0; i < written; ++i) {\n" +
        "        const std::uint8_t byte =\n" +
        "            static_cast<std::uint8_t>((task.id * 31 + static_cast<int>(i) * 7) & 0xFF);\n" +
        "        hash ^= byte;\n" +
        "        hash *= 16777619u;\n" +
        "    }\n" +
        "    return hash;\n" +
        "}\n" +
        "\n" +
        "// 单个任务的分配、写入、释放与 sanitizer 状态判定。\n" +
        "TaskResult run_task(const Task& task, int worker, Arena& arena, std::uint64_t cursor) {\n" +
        "    TaskResult result;\n" +
        "    result.id = task.id;\n" +
        "    result.worker = worker;\n" +
        "    result.cost = task.cost;\n" +
        "    result.alloc = task.alloc;\n" +
        "    result.write = task.write;\n" +
        "    result.frees = task.frees;\n" +
        "    result.start = cursor;\n" +
        "    result.end = cursor + task.cost;\n" +
        "\n" +
        "    if (task.alloc == 0) {\n" +
        "        if (task.frees > 0) {\n" +
        "            result.status = \"invalid-free\";\n" +
        "        }\n" +
        "        return result;\n" +
        "    }\n" +
        "\n" +
        "    std::uint64_t offset = 0;\n" +
        "    if (!arena.allocate(task.alloc, offset)) {\n" +
        "        result.status = \"alloc-fail\";\n" +
        "        return result;\n" +
        "    }\n" +
        "    (void)offset;\n" +
        "\n" +
        "    const std::uint64_t written = std::min(task.write, task.alloc);\n" +
        "    result.checksum = task_checksum(task, written);\n" +
        "\n" +
        "    const bool redzone = task.write > task.alloc;\n" +
        "    const bool leaked = task.frees == 0;\n" +
        "    const bool double_free = task.frees >= 2;\n" +
        "\n" +
        "    if (redzone) {\n" +
        "        result.status = \"redzone\";\n" +
        "    } else if (double_free) {\n" +
        "        result.status = \"double-free\";\n" +
        "    } else if (leaked) {\n" +
        "        result.status = \"leak\";\n" +
        "    } else {\n" +
        "        result.status = \"ok\";\n" +
        "    }\n" +
        "    return result;\n" +
        "}\n" +
        "\n" +
        "std::uint64_t percentile(const std::vector<std::uint64_t>& sorted, int percent) {\n" +
        "    if (sorted.empty()) {\n" +
        "        return 0;\n" +
        "    }\n" +
        "    const std::uint64_t n = static_cast<std::uint64_t>(sorted.size());\n" +
        "    std::uint64_t index = (n * static_cast<std::uint64_t>(percent) + 99) / 100;\n" +
        "    if (index == 0) {\n" +
        "        index = 1;\n" +
        "    }\n" +
        "    if (index > n) {\n" +
        "        index = n;\n" +
        "    }\n" +
        "    return sorted[static_cast<std::size_t>(index - 1)];\n" +
        "}\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    int workers = 0;\n" +
        "    std::uint64_t chunk_bytes = 0;\n" +
        "    int max_chunks = 0;\n" +
        "    int task_count = 0;\n" +
        "    if (!(std::cin >> workers >> chunk_bytes >> max_chunks >> task_count)) {\n" +
        "        std::cout << \"error input\\n\";\n" +
        "        return 1;\n" +
        "    }\n" +
        "    if (workers < 1 || workers > 4 || chunk_bytes < 32 || chunk_bytes > 65536 ||\n" +
        "        max_chunks < 1 || max_chunks > 8 || task_count < 1 || task_count > 32) {\n" +
        "        std::cout << \"error range\\n\";\n" +
        "        return 1;\n" +
        "    }\n" +
        "\n" +
        "    std::vector<Task> tasks(static_cast<std::size_t>(task_count));\n" +
        "    std::vector<bool> seen(static_cast<std::size_t>(task_count), false);\n" +
        "    for (int i = 0; i < task_count; ++i) {\n" +
        "        Task task;\n" +
        "        if (!(std::cin >> task.id >> task.cost >> task.alloc >> task.write >> task.frees)) {\n" +
        "            std::cout << \"error task\\n\";\n" +
        "            return 1;\n" +
        "        }\n" +
        "        if (task.id < 0 || task.id >= task_count || seen[static_cast<std::size_t>(task.id)] ||\n" +
        "            task.cost == 0 || task.cost > 10000 || task.alloc > 8192 ||\n" +
        "            task.write > 16384 || task.frees < 0 || task.frees > 2) {\n" +
        "            std::cout << \"error task\\n\";\n" +
        "            return 1;\n" +
        "        }\n" +
        "        seen[static_cast<std::size_t>(task.id)] = true;\n" +
        "        tasks[static_cast<std::size_t>(task.id)] = task;\n" +
        "    }\n" +
        "    for (bool value : seen) {\n" +
        "        if (!value) {\n" +
        "            std::cout << \"error task\\n\";\n" +
        "            return 1;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::vector<TaskResult> results(static_cast<std::size_t>(task_count));\n" +
        "    std::vector<ArenaStats> arena_stats(static_cast<std::size_t>(workers));\n" +
        "    std::vector<std::uint64_t> worker_busy(static_cast<std::size_t>(workers), 0);\n" +
        "\n" +
        "    // 真实线程池：每个 worker 只处理 id % workers 属于自己的一段。\n" +
        "    std::vector<std::thread> pool;\n" +
        "    pool.reserve(static_cast<std::size_t>(workers));\n" +
        "    for (int worker = 0; worker < workers; ++worker) {\n" +
        "        pool.emplace_back([&, worker]() {\n" +
        "            Arena arena(chunk_bytes, max_chunks);\n" +
        "            std::uint64_t cursor = 0;\n" +
        "            for (int i = worker; i < task_count; i += workers) {\n" +
        "                TaskResult result = run_task(tasks[static_cast<std::size_t>(i)], worker,\n" +
        "                                             arena, cursor);\n" +
        "                results[static_cast<std::size_t>(i)] = result;\n" +
        "                cursor += tasks[static_cast<std::size_t>(i)].cost;\n" +
        "            }\n" +
        "            ArenaStats stats = arena.stats();\n" +
        "            stats.chunks = arena.chunks();\n" +
        "            stats.capacity = arena.capacity();\n" +
        "            arena_stats[static_cast<std::size_t>(worker)] = stats;\n" +
        "            worker_busy[static_cast<std::size_t>(worker)] = cursor;\n" +
        "        });\n" +
        "    }\n" +
        "    for (std::thread& thread : pool) {\n" +
        "        thread.join();\n" +
        "    }\n" +
        "\n" +
        "    ArenaStats total;\n" +
        "    for (const ArenaStats& stats : arena_stats) {\n" +
        "        total.chunks += stats.chunks;\n" +
        "        total.capacity += stats.capacity;\n" +
        "        total.used += stats.used;\n" +
        "        total.payload += stats.payload;\n" +
        "        total.redzone += stats.redzone;\n" +
        "        total.padding += stats.padding;\n" +
        "        total.allocs += stats.allocs;\n" +
        "        total.fails += stats.fails;\n" +
        "    }\n" +
        "\n" +
        "    std::uint64_t leaked_blocks = 0;\n" +
        "    std::uint64_t leaked_bytes = 0;\n" +
        "    std::uint64_t double_free = 0;\n" +
        "    std::uint64_t redzone = 0;\n" +
        "    std::uint64_t invalid_free = 0;\n" +
        "    std::uint64_t alloc_fail = 0;\n" +
        "    std::uint64_t total_cost = 0;\n" +
        "    std::uint64_t makespan = 0;\n" +
        "    std::vector<std::uint64_t> costs;\n" +
        "\n" +
        "    for (const TaskResult& result : results) {\n" +
        "        total_cost += result.cost;\n" +
        "        costs.push_back(result.cost);\n" +
        "        if (result.alloc == 0) {\n" +
        "            if (result.frees > 0) {\n" +
        "                ++invalid_free;\n" +
        "            }\n" +
        "        } else if (result.status == \"alloc-fail\") {\n" +
        "            ++alloc_fail;\n" +
        "        } else {\n" +
        "            if (result.write > result.alloc) {\n" +
        "                ++redzone;\n" +
        "            }\n" +
        "            if (result.frees == 0) {\n" +
        "                ++leaked_blocks;\n" +
        "                leaked_bytes += result.alloc;\n" +
        "            }\n" +
        "            if (result.frees >= 2) {\n" +
        "                double_free += static_cast<std::uint64_t>(result.frees - 1);\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "    for (std::uint64_t busy : worker_busy) {\n" +
        "        makespan = std::max(makespan, busy);\n" +
        "    }\n" +
        "    std::sort(costs.begin(), costs.end());\n" +
        "\n" +
        "    const std::uint64_t p50 = percentile(costs, 50);\n" +
        "    const std::uint64_t p95 = percentile(costs, 95);\n" +
        "    const std::uint64_t maximum = costs.empty() ? 0 : costs.back();\n" +
        "    const std::uint64_t utilization =\n" +
        "        (makespan == 0) ? 0 : total_cost * 100 / (makespan * static_cast<std::uint64_t>(workers));\n" +
        "    const std::uint64_t throughput =\n" +
        "        (makespan == 0) ? 0 : static_cast<std::uint64_t>(task_count) * 1000 / makespan;\n" +
        "    const bool issues = leaked_blocks != 0 || double_free != 0 || redzone != 0 ||\n" +
        "                        invalid_free != 0 || alloc_fail != 0;\n" +
        "\n" +
        "    std::cout << \"runtime workers=\" << workers << \" tasks=\" << task_count << '\\n';\n" +
        "    for (const TaskResult& result : results) {\n" +
        "        std::cout << \"task id=\" << result.id\n" +
        "                  << \" worker=\" << result.worker\n" +
        "                  << \" span=\" << result.start << \"-\" << result.end\n" +
        "                  << \" sum=\" << std::hex << std::setfill('0') << std::setw(8)\n" +
        "                  << result.checksum << std::dec << std::setfill(' ')\n" +
        "                  << \" alloc=\" << result.alloc\n" +
        "                  << \" write=\" << result.write\n" +
        "                  << \" frees=\" << result.frees\n" +
        "                  << \" status=\" << result.status << '\\n';\n" +
        "    }\n" +
        "    std::cout << \"arena chunks=\" << total.chunks\n" +
        "              << \" capacity=\" << total.capacity\n" +
        "              << \" used=\" << total.used\n" +
        "              << \" payload=\" << total.payload\n" +
        "              << \" redzone=\" << total.redzone\n" +
        "              << \" padding=\" << total.padding\n" +
        "              << \" allocs=\" << total.allocs\n" +
        "              << \" fails=\" << total.fails << '\\n';\n" +
        "    std::cout << \"sanitizer leaks=\" << leaked_blocks\n" +
        "              << \" leaked_bytes=\" << leaked_bytes\n" +
        "              << \" double_free=\" << double_free\n" +
        "              << \" redzone=\" << redzone\n" +
        "              << \" invalid_free=\" << invalid_free\n" +
        "              << \" alloc_fail=\" << alloc_fail << '\\n';\n" +
        "    std::cout << \"trace spans=\" << task_count << '\\n';\n" +
        "    std::cout << \"bench tasks=\" << task_count\n" +
        "              << \" makespan=\" << makespan\n" +
        "              << \" util=\" << utilization << \"%\"\n" +
        "              << \" p50=\" << p50\n" +
        "              << \" p95=\" << p95\n" +
        "              << \" max=\" << maximum\n" +
        "              << \" throughput=\" << throughput << '\\n';\n" +
        "    std::cout << \"result \" << (issues ? \"ISSUES\" : \"CLEAN\") << '\\n';\n" +
        "    return 0;\n" +
        "}\n",
      hint: "先串行跑通一个 worker 的 arena 与 span，再复制到多线程。分配顺序由固定分区保证；sanitizer 计数放在任务结果里，最后统一汇总，避免并发打印打乱顺序。",
      success: "你已经拥有一个能解释自身调度、内存与性能数字的 Native 任务运行时。",
      tests: [
        {
          name: "干净的两 worker 调度",
          stdin: "2 256 4 6\n0 10 16 16 1\n1 20 32 24 1\n2 5 8 8 1\n3 15 40 16 1\n4 30 8 8 1\n5 10 24 16 1\n",
          expected: "runtime workers=2 tasks=6\ntask id=0 worker=0 span=0-10 sum=850a3145 alloc=16 write=16 frees=1 status=ok\ntask id=1 worker=1 span=0-20 sum=dc0eb6c5 alloc=32 write=24 frees=1 status=ok\ntask id=2 worker=0 span=10-15 sum=ecf0592d alloc=8 write=8 frees=1 status=ok\ntask id=3 worker=1 span=20-35 sum=1b0c99a5 alloc=40 write=16 frees=1 status=ok\ntask id=4 worker=0 span=15-45 sum=aa2c1ad5 alloc=8 write=8 frees=1 status=ok\ntask id=5 worker=1 span=35-45 sum=6a4907e5 alloc=24 write=16 frees=1 status=ok\narena chunks=2 capacity=512 used=256 payload=128 redzone=96 padding=32 allocs=6 fails=0\nsanitizer leaks=0 leaked_bytes=0 double_free=0 redzone=0 invalid_free=0 alloc_fail=0\ntrace spans=6\nbench tasks=6 makespan=45 util=100% p50=10 p95=30 max=30 throughput=133\nresult CLEAN\n",
        },
        {
          name: "泄漏双释放与越界",
          stdin: "1 128 2 5\n0 10 16 16 1\n1 20 8 8 0\n2 15 24 24 2\n3 5 16 32 1\n4 10 0 0 1\n",
          expected: "runtime workers=1 tasks=5\ntask id=0 worker=0 span=0-10 sum=850a3145 alloc=16 write=16 frees=1 status=ok\ntask id=1 worker=0 span=10-30 sum=ad4c9845 alloc=8 write=8 frees=0 status=leak\ntask id=2 worker=0 span=30-45 sum=b148fabd alloc=24 write=24 frees=2 status=double-free\ntask id=3 worker=0 span=45-50 sum=1b0c99a5 alloc=16 write=32 frees=1 status=redzone\ntask id=4 worker=0 span=50-60 sum=00000000 alloc=0 write=0 frees=1 status=invalid-free\narena chunks=2 capacity=256 used=144 payload=64 redzone=64 padding=16 allocs=4 fails=0\nsanitizer leaks=1 leaked_bytes=8 double_free=1 redzone=1 invalid_free=1 alloc_fail=0\ntrace spans=5\nbench tasks=5 makespan=60 util=100% p50=10 p95=20 max=20 throughput=83\nresult ISSUES\n",
        },
        {
          name: "Arena 容量不足",
          stdin: "4 64 1 4\n0 10 48 48 1\n1 20 80 80 1\n2 15 16 16 1\n3 5 64 64 1\n",
          expected: "runtime workers=4 tasks=4\ntask id=0 worker=0 span=0-10 sum=de27cf85 alloc=48 write=48 frees=1 status=ok\ntask id=1 worker=1 span=0-20 sum=00000000 alloc=80 write=80 frees=1 status=alloc-fail\ntask id=2 worker=2 span=0-15 sum=dd96d615 alloc=16 write=16 frees=1 status=ok\ntask id=3 worker=3 span=0-5 sum=00000000 alloc=64 write=64 frees=1 status=alloc-fail\narena chunks=2 capacity=128 used=96 payload=64 redzone=32 padding=0 allocs=2 fails=2\nsanitizer leaks=0 leaked_bytes=0 double_free=0 redzone=0 invalid_free=0 alloc_fail=2\ntrace spans=4\nbench tasks=4 makespan=20 util=62% p50=10 p95=20 max=20 throughput=200\nresult ISSUES\n",
        },
        {
          name: "三 worker 分位数",
          stdin: "3 512 2 7\n0 12 16 16 1\n1 18 32 32 1\n2 7 24 24 1\n3 25 48 40 1\n4 9 8 8 1\n5 14 16 16 1\n6 21 32 24 1\n",
          expected: "runtime workers=3 tasks=7\ntask id=0 worker=0 span=0-12 sum=850a3145 alloc=16 write=16 frees=1 status=ok\ntask id=1 worker=1 span=0-18 sum=f1b66d05 alloc=32 write=32 frees=1 status=ok\ntask id=2 worker=2 span=0-7 sum=b148fabd alloc=24 write=24 frees=1 status=ok\ntask id=3 worker=0 span=12-37 sum=36731615 alloc=48 write=40 frees=1 status=ok\ntask id=4 worker=1 span=18-27 sum=aa2c1ad5 alloc=8 write=8 frees=1 status=ok\ntask id=5 worker=2 span=7-21 sum=6a4907e5 alloc=16 write=16 frees=1 status=ok\ntask id=6 worker=0 span=37-58 sum=30363ded alloc=32 write=24 frees=1 status=ok\narena chunks=3 capacity=1536 used=304 payload=176 redzone=112 padding=16 allocs=7 fails=0\nsanitizer leaks=0 leaked_bytes=0 double_free=0 redzone=0 invalid_free=0 alloc_fail=0\ntrace spans=7\nbench tasks=7 makespan=58 util=60% p50=14 p95=25 max=25 throughput=120\nresult CLEAN\n",
        },
        {
          name: "混合问题账本",
          stdin: "2 96 3 6\n0 10 32 32 1\n1 12 16 16 0\n2 8 16 24 1\n3 6 0 0 1\n4 9 24 24 2\n5 11 8 8 1\n",
          expected: "runtime workers=2 tasks=6\ntask id=0 worker=0 span=0-10 sum=e6e78d05 alloc=32 write=32 frees=1 status=ok\ntask id=1 worker=1 span=0-12 sum=913c2505 alloc=16 write=16 frees=0 status=leak\ntask id=2 worker=0 span=10-18 sum=dd96d615 alloc=16 write=24 frees=1 status=redzone\ntask id=3 worker=1 span=12-18 sum=00000000 alloc=0 write=0 frees=1 status=invalid-free\ntask id=4 worker=0 span=18-27 sum=375cc995 alloc=24 write=24 frees=2 status=double-free\ntask id=5 worker=1 span=18-29 sum=01cf2df5 alloc=8 write=8 frees=1 status=ok\narena chunks=3 capacity=288 used=192 payload=96 redzone=80 padding=16 allocs=5 fails=0\nsanitizer leaks=1 leaked_bytes=16 double_free=1 redzone=1 invalid_free=1 alloc_fail=0\ntrace spans=6\nbench tasks=6 makespan=29 util=96% p50=9 p95=12 max=12 throughput=206\nresult ISSUES\n",
        },
      ],
    },
  },
];
