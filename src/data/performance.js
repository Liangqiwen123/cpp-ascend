export const ANDROID_LESSONS = [
  {
    id: "cache-layout",
    trackId: "android",
    order: 13,
    chapter: "13 / 性能工程",
    title: "缓存友好与数据布局",
    subtitle: "CPU 不缺算力，常常只是在等内存。",
    difficulty: 2,
    minutes: 22,
    tags: ["cache", "row-major", "matrix"],
    objectives: [
      "理解缓存行与顺序访问的收益",
      "区分行优先与列优先的地址计算",
      "通过循环顺序改善矩阵访问局部性",
    ],
    concepts: [
      {
        type: "p",
        text: "现代 CPU 访问一次主存可能要几百个周期，而从 L1 缓存读取只需几个周期。硬件以缓存行为单位搬运数据，通常 64 字节。顺序访问会让后续元素已经在缓存里；跳跃访问则可能每次都付出一次主存延迟。",
      },
      {
        type: "code",
        title: "行优先的地址计算",
        code: `// matrix 有 rows 行、cols 列，按行连续存储
inline std::size_t index(int row, int col, int cols) {
    return static_cast<std::size_t>(row) * cols + col;
}

// 顺序扫描：对缓存友好
for (int r = 0; r < rows; ++r)
    for (int c = 0; c < cols; ++c)
        sum += data[index(r, c, cols)];`,
      },
      {
        type: "h",
        text: "矩阵乘法为什么要在意循环顺序",
      },
      {
        type: "p",
        text: "最朴素的三重循环 i-j-k 会让 B 矩阵按列跳跃访问。改成 i-k-j，把 A 的标量先取出，再顺序扫描 B 的一行和 C 的一行，缓存命中率会显著提升。这就是「循环交换」最简单的收益。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先测量，再优化",
        text: "性能优化最大的风险是「以为瓶颈在这里」。先用 perf、simpleperf 或基准测试定位热点，再改动数据布局。优化后必须复测，并记录输入规模与硬件环境。",
      },
      {
        type: "p",
        text: "端侧模型推理尤其依赖布局。NCHW 适合某些卷积实现，NHWC 往往更适合移动 GPU / NPU 的通道连续访问。布局转换本身也有成本，必须和算子收益一起计算。",
      },
    ],
    exercise: {
      title: "行优先矩阵向量乘",
      brief:
        "实现 matvec，把 n×n 矩阵按行优先存储，与长度为 n 的向量相乘。重点体会连续内存访问。",
      requirements: [
        "矩阵与向量均使用 std::vector<float> 连续存储",
        "实现 matvec(const vector<float>& matrix, const vector<float>& x, int n)",
        "输出每个结果，保留两位小数，用空格分隔",
        "不使用二维 vector 嵌套",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>

std::vector<float> matvec(const std::vector<float>& matrix,
                          const std::vector<float>& x, int n) {
    std::vector<float> result(n, 0.0f);
    // TODO: 按行优先顺序计算
    return result;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<float> matrix(n * n), x(n);
    for (float& value : matrix) std::cin >> value;
    for (float& value : x) std::cin >> value;

    const auto result = matvec(matrix, x, n);
    std::cout << std::fixed << std::setprecision(2);
    for (int i = 0; i < n; ++i) {
        if (i != 0) std::cout << ' ';
        std::cout << result[i];
    }
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>

std::vector<float> matvec(const std::vector<float>& matrix,
                          const std::vector<float>& x, int n) {
    std::vector<float> result(n, 0.0f);
    for (int row = 0; row < n; ++row) {
        float sum = 0.0f;
        for (int col = 0; col < n; ++col) {
            sum += matrix[static_cast<std::size_t>(row) * n + col] * x[col];
        }
        result[row] = sum;
    }
    return result;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<float> matrix(n * n), x(n);
    for (float& value : matrix) std::cin >> value;
    for (float& value : x) std::cin >> value;

    const auto result = matvec(matrix, x, n);
    std::cout << std::fixed << std::setprecision(2);
    for (int i = 0; i < n; ++i) {
        if (i != 0) std::cout << ' ';
        std::cout << result[i];
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "外层循环 row，内层 col，访问 matrix[row * n + col] 与 x[col]，两条内存流都是顺序前进。",
      success: "你已经能用内存布局解释性能差异。接下来把多个标量运算合并成 SIMD 指令。",
      tests: [
        {
          name: "2×2 矩阵",
          stdin: "2\n1 2 3 4\n5 6\n",
          expected: "17.00 39.00\n",
        },
        {
          name: "单位矩阵",
          stdin: "3\n1 0 0 0 1 0 0 0 1\n2 3 4\n",
          expected: "2.00 3.00 4.00\n",
        },
        {
          name: "含负数",
          stdin: "2\n1 -1 2 0\n3 2\n",
          expected: "1.00 6.00\n",
        },
      ],
    },
  },
  {
    id: "simd",
    trackId: "android",
    order: 14,
    chapter: "14 / SIMD",
    title: "SIMD 思维与 int8 点积",
    subtitle: "一条指令处理多条数据，是端侧算子的基本加速手段。",
    difficulty: 3,
    minutes: 24,
    tags: ["SIMD", "NEON", "int8"],
    objectives: [
      "理解 lane、向量宽度与数据并行",
      "用块累加模拟 SIMD 点积",
      "知道 NEON 在 arm64 上的基本用法",
    ],
    concepts: [
      {
        type: "p",
        text: "SIMD（Single Instruction, Multiple Data）让一条指令同时处理多个数据元素。ARM 的 NEON 在 arm64 上提供 128 位向量寄存器：可以装 16 个 int8、8 个 int16 或 4 个 int32。对逐元素乘加这类规则计算，收益非常直接。",
      },
      {
        type: "code",
        title: "NEON int8 点积（节选）",
        code: `#if defined(__ARM_NEON)
#include <arm_neon.h>

int32_t dot_i8(const int8_t* a, const int8_t* b, int n) {
    int32x4_t acc = vdupq_n_s32(0);
    for (int i = 0; i + 16 <= n; i += 16) {
        int8x16_t va = vld1q_s8(a + i);
        int8x16_t vb = vld1q_s8(b + i);
        int16x8_t lo = vmull_s8(vget_low_s8(va), vget_low_s8(vb));
        int16x8_t hi = vmull_s8(vget_high_s8(va), vget_high_s8(vb));
        acc = vpadalq_s16(acc, lo);
        acc = vpadalq_s16(acc, hi);
    }
    return vaddvq_s32(acc);
}
#endif`,
      },
      {
        type: "h",
        text: "SIMD 的四个前提",
      },
      {
        type: "list",
        items: [
          "数据在内存中连续，且布局与 lane 顺序一致",
          "没有跨 lane 的复杂依赖，例如前缀和",
          "尾部不足一个向量的元素有标量兜底",
          "对齐和越界访问都被严格处理",
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "先让编译器自动向量化",
        text: "开启 -O3、避免循环内分支和指针别名，编译器往往能自动生成 NEON 指令。只有在自动向量化失败、或需要利用 dotprod / i8mm 等专用指令时，才手写 intrinsics。",
      },
      {
        type: "p",
        text: "int8 乘加容易溢出。两个 int8 相乘最大 16384，累加时必须提升到 int16 或 int32。真实量化卷积通常使用 int32 累加器，最后再做 requantization。",
      },
    ],
    exercise: {
      title: "手写 int8 点积",
      brief:
        "在标量代码中模拟 SIMD 的分块累加：以 16 个元素为一块，块内计算 int8 乘积，最终累加到 int32。",
      requirements: [
        "读取 n、两组 int8 数值（用 int 输入后转换）",
        "使用 int32_t 作为累加器，避免溢出",
        "按 16 个元素分块，不足 16 个的尾部用标量处理",
        "输出 dot: <结果>",
      ],
      starter: `#include <iostream>
#include <vector>
#include <cstdint>

int32_t dot_i8(const std::vector<int8_t>& a,
               const std::vector<int8_t>& b) {
    int32_t total = 0;
    const int n = static_cast<int>(a.size());

    // TODO: 每 16 个元素为一块，块内累加后再并入 total

    return total;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int8_t> a(n), b(n);
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        a[i] = static_cast<int8_t>(value);
    }
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        b[i] = static_cast<int8_t>(value);
    }

    std::cout << "dot: " << dot_i8(a, b) << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <cstdint>

int32_t dot_i8(const std::vector<int8_t>& a,
               const std::vector<int8_t>& b) {
    int32_t total = 0;
    const int n = static_cast<int>(a.size());
    int i = 0;

    for (; i + 16 <= n; i += 16) {
        int32_t block = 0;
        for (int lane = 0; lane < 16; ++lane) {
            block += static_cast<int32_t>(a[i + lane]) * b[i + lane];
        }
        total += block;
    }
    for (; i < n; ++i) {
        total += static_cast<int32_t>(a[i]) * b[i];
    }
    return total;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int8_t> a(n), b(n);
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        a[i] = static_cast<int8_t>(value);
    }
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        b[i] = static_cast<int8_t>(value);
    }

    std::cout << "dot: " << dot_i8(a, b) << '\\n';
    return 0;
}`,
      hint: "外层 i 每次前进 16，内层 lane 累加到 block，再把 block 加到 total。尾部用第二个循环处理。",
      success: "你完成了 SIMD 的标量思维模型。下一节把代码放进真实 Android 工程：NDK、CMake 与 ABI。",
      tests: [
        {
          name: "基础四元素",
          stdin: "4\n1 2 3 4\n5 6 7 8\n",
          expected: "dot: 70\n",
        },
        {
          name: "负值",
          stdin: "5\n-1 2 -3 4 5\n2 2 2 2 2\n",
          expected: "dot: 14\n",
        },
        {
          name: "完整 16 lane",
          stdin: "16\n2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2\n3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3\n",
          expected: "dot: 96\n",
        },
      ],
    },
  },
  {
    id: "ndk-cmake",
    trackId: "android",
    order: 15,
    chapter: "15 / Android NDK",
    title: "NDK 工具链与 CMake 工程",
    subtitle: "把 C++ 编译成 arm64-v8a 能加载的 .so，而不只是桌面程序。",
    difficulty: 3,
    minutes: 26,
    tags: ["NDK", "CMake", "ABI"],
    objectives: [
      "理解 NDK、Clang、sysroot 与目标 ABI 的关系",
      "用 CMake 构建共享库并接入 Gradle",
      "写出稳定的 extern \"C\" 导出接口",
    ],
    concepts: [
      {
        type: "p",
        text: "Android NDK 是一套交叉编译工具链：它让桌面上的 Clang 生成能在 Android 设备上运行的 arm64-v8a、armeabi-v7a、x86_64 等目标代码。你写的 C++ 仍然调用标准库，但链接的是 NDK 提供的 sysroot 和 libc++。",
      },
      {
        type: "code",
        title: "CMakeLists.txt",
        code: `cmake_minimum_required(VERSION 3.22.1)
project(nativebridge LANGUAGES CXX)

add_library(nativebridge SHARED native-lib.cpp)
target_compile_features(nativebridge PRIVATE cxx_std_20)
target_compile_options(nativebridge PRIVATE -Wall -Wextra -O3)

find_library(log-lib log)
target_link_libraries(nativebridge \${log-lib})`,
      },
      {
        type: "code",
        title: "build.gradle.kts 的关键配置",
        code: `android {
    ndkVersion = "27.2.12479018"
    defaultConfig {
        externalNativeBuild {
            cmake { cppFlags += "-std=c++20" }
        }
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
    }
    externalNativeBuild {
        cmake { path = file("src/main/cpp/CMakeLists.txt") }
    }
}`,
      },
      {
        type: "h",
        text: "为什么导出接口要用 extern \"C\"",
      },
      {
        type: "p",
        text: "C++ 支持函数重载，符号名会被 name mangling 改写，例如一个函数可能变成 _Z12normalizeScoreiii。JNI 的 dlsym 查找依赖稳定符号名，因此导出函数必须放在 extern \"C\" 中。结构体布局、枚举大小和调用约定共同构成 ABI，跨语言边界时要格外保守。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "16 KB page size 与打包",
        text: "Android 15 起，设备可能使用 16 KB 内存页。面向新系统版本的 64 位应用应使用较新的 NDK / AGP，并验证 .so 的段对齐与第三方库兼容性，避免安装或启动失败。",
      },
      {
        type: "p",
        text: "调试 Native 崩溃时，需要保存未剥离的符号文件，并用 ndk-stack 或 addr2line 还原调用栈。发布包保留符号表会增大体积，通常单独归档。",
      },
    ],
    exercise: {
      title: "导出 ABI 稳定的归一化函数",
      brief:
        "实现 extern \"C\" 的 normalize_score，把任意整数分数映射到 0..100。这个函数稍后可以原样放进 JNI 库。",
      requirements: [
        "函数签名为 extern \"C\" int32_t normalize_score(int32_t raw, int32_t low, int32_t high)",
        "使用 std::int32_t 固定宽度类型",
        "先把 raw 截断到 [low, high]，再线性映射到 [0, 100]",
        "使用整数运算，结果截断为整数",
        "输出归一化结果",
      ],
      starter: `#include <iostream>
#include <cstdint>
#include <algorithm>

extern "C" std::int32_t normalize_score(std::int32_t raw,
                                        std::int32_t low,
                                        std::int32_t high) {
    // TODO: 防止除零、截断输入、映射到 0..100
    return 0;
}

int main() {
    std::int32_t raw = 0, low = 0, high = 0;
    std::cin >> raw >> low >> high;
    std::cout << normalize_score(raw, low, high) << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <cstdint>
#include <algorithm>

extern "C" std::int32_t normalize_score(std::int32_t raw,
                                        std::int32_t low,
                                        std::int32_t high) {
    if (high <= low) return 0;
    const std::int64_t clamped = std::clamp<std::int64_t>(raw, low, high);
    const std::int64_t scaled = (clamped - low) * 100 / (high - low);
    return static_cast<std::int32_t>(std::clamp<std::int64_t>(scaled, 0, 100));
}

int main() {
    std::int32_t raw = 0, low = 0, high = 0;
    std::cin >> raw >> low >> high;
    std::cout << normalize_score(raw, low, high) << '\\n';
    return 0;
}`,
      hint: "先处理 high <= low。用 int64_t 做 (clamped - low) * 100，避免 32 位溢出，最后 clamp 到 0..100。",
      success: "这段函数已经具备跨语言边界所需的稳定性。下一步，把它真正暴露给 Kotlin/Java：JNI 签名。",
      tests: [
        { name: "区间中点", stdin: "75 50 100\n", expected: "50\n" },
        { name: "低于下界", stdin: "-10 0 100\n", expected: "0\n" },
        { name: "高于上界", stdin: "150 0 100\n", expected: "100\n" },
        { name: "非整除映射", stdin: "1 0 3\n", expected: "33\n" },
      ],
    },
  },
  {
    id: "jni-signature",
    trackId: "android",
    order: 16,
    chapter: "16 / JNI",
    title: "JNI 类型与函数签名",
    subtitle: "跨语言调用的第一步，是把 Java 类型准确翻译成描述符。",
    difficulty: 3,
    minutes: 22,
    tags: ["JNI", "signature", "descriptor"],
    objectives: [
      "掌握 JNI 基本类型描述符",
      "理解对象、数组与方法签名",
      "能根据 Java 类型写出正确的 native 声明",
    ],
    concepts: [
      {
        type: "p",
        text: "JNI 使用一套紧凑的描述符表示 Java 类型。基本类型用单个字母，对象用 L 开头、分号结尾的完整类名，数组则在类型前加 [。方法签名把参数描述符放在括号内，返回类型放在括号后。",
      },
      {
        type: "table",
        headers: ["Java 类型", "JNI 描述符", "C++ 侧类型"],
        rows: [
          ["boolean", "Z", "jboolean"],
          ["int", "I", "jint"],
          ["long", "J", "jlong"],
          ["String", "Ljava/lang/String;", "jstring"],
          ["int[]", "[I", "jintArray"],
          ["double[][]", "[[D", "jobjectArray"],
        ],
      },
      {
        type: "code",
        title: "方法签名与 native 声明",
        code: `// Java: native int blend(int[] pixels, String tag, float alpha);
// JNI 签名: ([ILjava/lang/String;F)I

extern "C" JNIEXPORT jint JNICALL
Java_com_example_NativeBridge_blend(
    JNIEnv* env, jobject thiz,
    jintArray pixels, jstring tag, jfloat alpha);`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "用 javap 验证签名",
        text: "不要手猜。运行 javap -s -p YourClass.class，可以直接看到每个方法的 JNI 描述符。签名不匹配时，运行期会抛 NoSuchMethodError 或直接崩溃。",
      },
      {
        type: "p",
        text: "C++ 与 Java 的字符串不是同一种内存。jstring 是 JVM 管理的引用，读取内容需要 GetStringUTFChars，用完必须 ReleaseStringUTFChars；创建返回字符串则用 NewStringUTF。",
      },
    ],
    exercise: {
      title: "Java 类型到 JNI 描述符",
      brief:
        "读取若干 Java 类型名，输出对应的 JNI 描述符。支持基本类型、String、Object、void 以及任意维数组。",
      requirements: [
        "从标准输入读取到 EOF，每个 token 是一个类型",
        "支持 boolean/byte/char/short/int/long/float/double/void",
        "支持 String、Object 与以 [] 结尾的任意维数组",
        "输出一行，描述符之间用一个空格分隔",
      ],
      starter: `#include <iostream>
#include <string>
#include <unordered_map>

std::string toDescriptor(const std::string& type) {
    // TODO: 处理数组维度与基础类型映射
    return "?";
}

int main() {
    std::string type;
    bool first = true;
    while (std::cin >> type) {
        if (!first) std::cout << ' ';
        std::cout << toDescriptor(type);
        first = false;
    }
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <unordered_map>

std::string toDescriptor(const std::string& type) {
    std::size_t dimensions = 0;
    std::string base = type;
    while (base.size() >= 2 && base.substr(base.size() - 2) == "[]") {
        base.erase(base.size() - 2);
        ++dimensions;
    }

    static const std::unordered_map<std::string, std::string> primitives = {
        {"boolean", "Z"}, {"byte", "B"}, {"char", "C"}, {"short", "S"},
        {"int", "I"},     {"long", "J"}, {"float", "F"}, {"double", "D"},
        {"void", "V"},    {"String", "Ljava/lang/String;"},
        {"Object", "Ljava/lang/Object;"},
    };

    std::string result;
    const auto it = primitives.find(base);
    if (it != primitives.end()) {
        result = it->second;
    } else {
        result = "L" + base + ";";
    }
    return std::string(dimensions, '[') + result;
}

int main() {
    std::string type;
    bool first = true;
    while (std::cin >> type) {
        if (!first) std::cout << ' ';
        std::cout << toDescriptor(type);
        first = false;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "先数出末尾 [] 的层数并删除，再映射基础类型。数组描述符就是 N 个 '[' 加上元素描述符，String 的写法是 Ljava/lang/String;。",
      success: "你已经能读懂 JNI 的「身份证」。下一节处理更容易出错的部分：引用、线程与生命周期。",
      tests: [
        {
          name: "混合类型",
          stdin: "int String int[] boolean double[][]\n",
          expected: "I Ljava/lang/String; [I Z [[D\n",
        },
        {
          name: "void 与数组",
          stdin: "void long String[]\n",
          expected: "V J [Ljava/lang/String;\n",
        },
        {
          name: "对象与字符数组",
          stdin: "Object char[]\n",
          expected: "Ljava/lang/Object; [C\n",
        },
      ],
    },
  },
  {
    id: "jni-lifecycle",
    trackId: "android",
    order: 17,
    chapter: "17 / JNI 生命周期",
    title: "Native 句柄、引用与线程",
    subtitle: "JNI 崩溃往往不是语法问题，而是引用和线程边界没处理好。",
    difficulty: 3,
    minutes: 26,
    tags: ["JNIEnv", "reference", "handle"],
    objectives: [
      "区分局部引用、全局引用与弱全局引用",
      "用不透明 handle 管理 native 对象",
      "理解 JNIEnv 的线程绑定规则",
    ],
    concepts: [
      {
        type: "p",
        text: "JNIEnv* 只在当前线程有效，不能跨线程缓存。后台线程要调用 JNI，必须先 AttachCurrentThread 获取自己的 JNIEnv，结束时 DetachCurrentThread。全局引用则可以跨线程、跨调用存活，但必须手动 DeleteGlobalRef。",
      },
      {
        type: "table",
        headers: ["引用类型", "生命周期", "跨线程", "释放"],
        rows: [
          ["LocalRef", "当前 native 调用 / 局部帧", "否", "自动或 DeleteLocalRef"],
          ["GlobalRef", "直到显式删除", "是", "DeleteGlobalRef"],
          ["WeakGlobalRef", "不阻止 GC", "是", "DeleteWeakGlobalRef"],
        ],
      },
      {
        type: "code",
        title: "不透明句柄模式",
        code: `struct NativeSession {
    std::vector<float> workspace;
    std::mutex mutex;
};

extern "C" JNIEXPORT jlong JNICALL
Java_com_example_Engine_create(JNIEnv*, jobject) {
    return reinterpret_cast<jlong>(new NativeSession());
}

extern "C" JNIEXPORT void JNICALL
Java_com_example_Engine_destroy(JNIEnv*, jobject, jlong handle) {
    delete reinterpret_cast<NativeSession*>(handle);
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要返回栈上对象的指针",
        text: "把 native 对象地址转成 jlong 时，对象必须由 new 分配。把局部变量地址返回给 Java，调用结束后就是悬垂指针，下一次使用会随机崩溃。",
      },
      {
        type: "p",
        text: "异常也不能随意穿过 JNI 边界。C++ 异常必须捕获后转换为 Java 异常（ThrowNew），否则会触发未定义行为。JNI 函数返回后，局部引用默认自动释放，但大循环里要主动 DeleteLocalRef，避免局部引用表溢出。",
      },
    ],
    exercise: {
      title: "Native Buffer 注册表",
      brief:
        "用整数 handle 模拟 JNI 对象生命周期：创建 buffer、按索引写入、查询和释放。无效 handle 必须被安全忽略。",
      requirements: [
        "C n：创建容量为 n 的 buffer，handle 从 1 开始递增",
        "W id index value：向 buffer 写入，越界或无效时忽略",
        "S id：把该 buffer 的元素和累加到 checksum，无效时忽略",
        "R id：释放 buffer，重复释放忽略",
        "最后输出 live: <存活数量> 与 checksum: <查询总和>",
      ],
      starter: `#include <iostream>
#include <memory>
#include <unordered_map>
#include <vector>

struct NativeBuffer {
    explicit NativeBuffer(int size) : data(size, 0) {}
    std::vector<int> data;
};

class BufferRegistry {
public:
    int create(int size) {
        // TODO: 分配 buffer，返回递增 handle
        return 0;
    }

    void write(int id, int index, int value) {
        // TODO: 校验 handle 与 index
    }

    long long sum(int id) const {
        // TODO: 无效 handle 返回 0
        return 0;
    }

    bool release(int id) {
        // TODO: 释放并返回是否成功
        return false;
    }

    int live() const { return static_cast<int>(buffers_.size()); }

private:
    std::unordered_map<int, std::unique_ptr<NativeBuffer>> buffers_;
    int next_id_ = 1;
};

int main() {
    int operations = 0;
    std::cin >> operations;
    BufferRegistry registry;
    long long checksum = 0;

    for (int i = 0; i < operations; ++i) {
        char op = 0;
        std::cin >> op;
        if (op == 'C') {
            int size = 0;
            std::cin >> size;
            registry.create(size);
        } else if (op == 'W') {
            int id = 0, index = 0, value = 0;
            std::cin >> id >> index >> value;
            registry.write(id, index, value);
        } else if (op == 'S') {
            int id = 0;
            std::cin >> id;
            checksum += registry.sum(id);
        } else if (op == 'R') {
            int id = 0;
            std::cin >> id;
            registry.release(id);
        }
    }

    std::cout << "live: " << registry.live() << '\\n';
    std::cout << "checksum: " << checksum << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <memory>
#include <unordered_map>
#include <vector>

struct NativeBuffer {
    explicit NativeBuffer(int size) : data(size, 0) {}
    std::vector<int> data;
};

class BufferRegistry {
public:
    int create(int size) {
        if (size <= 0) return 0;
        const int id = next_id_++;
        buffers_[id] = std::make_unique<NativeBuffer>(size);
        return id;
    }

    void write(int id, int index, int value) {
        const auto it = buffers_.find(id);
        if (it == buffers_.end()) return;
        if (index < 0 || index >= static_cast<int>(it->second->data.size())) return;
        it->second->data[index] = value;
    }

    long long sum(int id) const {
        const auto it = buffers_.find(id);
        if (it == buffers_.end()) return 0;
        long long total = 0;
        for (int value : it->second->data) total += value;
        return total;
    }

    bool release(int id) {
        return buffers_.erase(id) > 0;
    }

    int live() const { return static_cast<int>(buffers_.size()); }

private:
    std::unordered_map<int, std::unique_ptr<NativeBuffer>> buffers_;
    int next_id_ = 1;
};

int main() {
    int operations = 0;
    std::cin >> operations;
    BufferRegistry registry;
    long long checksum = 0;

    for (int i = 0; i < operations; ++i) {
        char op = 0;
        std::cin >> op;
        if (op == 'C') {
            int size = 0;
            std::cin >> size;
            registry.create(size);
        } else if (op == 'W') {
            int id = 0, index = 0, value = 0;
            std::cin >> id >> index >> value;
            registry.write(id, index, value);
        } else if (op == 'S') {
            int id = 0;
            std::cin >> id;
            checksum += registry.sum(id);
        } else if (op == 'R') {
            int id = 0;
            std::cin >> id;
            registry.release(id);
        }
    }

    std::cout << "live: " << registry.live() << '\\n';
    std::cout << "checksum: " << checksum << '\\n';
    return 0;
}`,
      hint: "create 用 next_id_++ 分配 handle，并存入 unique_ptr。write/sum 先 find，再检查索引。release 用 erase 的返回值判断是否成功。",
      success: "你已掌握 native 句柄的生命周期边界。最后一站：用 NEON 和量化把模型算子推到设备极限。",
      tests: [
        {
          name: "创建、写入、释放",
          stdin: "6\nC 3\nW 1 0 10\nW 1 1 20\nS 1\nC 2\nR 1\n",
          expected: "live: 1\nchecksum: 30\n",
        },
        {
          name: "重复释放与无效写入",
          stdin: "8\nC 1\nC 1\nW 1 0 5\nR 1\nW 2 0 7\nS 2\nR 2\nR 2\n",
          expected: "live: 0\nchecksum: 7\n",
        },
        {
          name: "释放后查询",
          stdin: "5\nC 2\nW 1 1 9\nS 1\nR 1\nS 1\n",
          expected: "live: 0\nchecksum: 9\n",
        },
      ],
    },
  },
  {
    id: "neon-quant",
    trackId: "android",
    order: 18,
    chapter: "18 / NEON 实战",
    title: "NEON 与量化点积内核",
    subtitle: "把零点、缩放与 int8 乘加组合成真正的端侧算子。",
    difficulty: 3,
    minutes: 26,
    tags: ["NEON", "quantization", "zero-point"],
    objectives: [
      "理解非对称量化中的 zero point",
      "实现带零点偏移的 int8 点积",
      "知道如何把标量内核映射到 NEON 指令",
    ],
    concepts: [
      {
        type: "p",
        text: "量化把浮点张量映射到低位整数。非对称 int8 量化使用 scale 和 zero_point：q = round(x / scale) + zero_point。反量化时 x ≈ (q - zero_point) * scale。零点让整数 0 能精确表示浮点 0，对 ReLU 后的稀疏张量很重要。",
      },
      {
        type: "code",
        title: "量化与反量化",
        code: `int8_t quantize(float x, float scale, int zero_point) {
    const int q = static_cast<int>(std::lround(x / scale)) + zero_point;
    return static_cast<int8_t>(std::clamp(q, -128, 127));
}

float dequantize(int8_t q, float scale, int zero_point) {
    return (static_cast<int>(q) - zero_point) * scale;
}`,
      },
      {
        type: "h",
        text: "量化点积为什么要减零点",
      },
      {
        type: "p",
        text: "两个量化张量的点积需要还原为真实值：Σ(a_q - za) * (b_q - zb) * sa * sb。工程上通常把减零点、乘加、累加都放在 int32 域完成，最后再乘组合 scale 做 requantization。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "NEON dotprod 指令",
        text: "ARMv8.2 的 SDOT / UDOT 可以在一条指令里完成 4 组 int8 乘加并累加到 int32。使用前要检查设备支持，并在编译器中开启相应 target feature；否则使用 vmull + vpadal 的通用实现。",
      },
      {
        type: "p",
        text: "优化量化内核时，先保证数值语义完全一致，再替换指令。一个 lane 的符号扩展或零点处理错误，可能让模型精度整体崩掉，而单元测试只覆盖了小输入时很难发现。",
      },
    ],
    exercise: {
      title: "带零点的量化点积",
      brief:
        "给定两组 int8 向量、零点 z 与缩放 scale，计算 Σ a[i] * (b[i] - z)，再输出反量化结果。",
      requirements: [
        "读取 n、a 的 n 个整数、b 的 n 个整数、z、scale",
        "累加使用 int32_t：acc += a[i] * (b[i] - z)",
        "第一行输出 acc: <整数>",
        "第二行输出 result: <acc * scale>，保留两位小数",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cstdint>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> a(n), b(n);
    for (int& value : a) std::cin >> value;
    for (int& value : b) std::cin >> value;

    int zero_point = 0;
    double scale = 0.0;
    std::cin >> zero_point >> scale;

    std::int32_t acc = 0;
    // TODO: 计算带零点的点积

    std::cout << "acc: " << acc << '\\n';
    std::cout << std::fixed << std::setprecision(2);
    std::cout << "result: " << acc * scale << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cstdint>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> a(n), b(n);
    for (int& value : a) std::cin >> value;
    for (int& value : b) std::cin >> value;

    int zero_point = 0;
    double scale = 0.0;
    std::cin >> zero_point >> scale;

    std::int32_t acc = 0;
    for (int i = 0; i < n; ++i) {
        acc += a[i] * (b[i] - zero_point);
    }

    std::cout << "acc: " << acc << '\\n';
    std::cout << std::fixed << std::setprecision(2);
    std::cout << "result: " << acc * scale << '\\n';
    return 0;
}`,
      hint: "累加项是 a[i] * (b[i] - zero_point)，不要给 a[i] 也减零点。最后再统一乘 scale。",
      success: "你已经把量化语义写进了内核。接下来进入模型推理的世界：布局、GEMM、Softmax 与融合。",
      tests: [
        {
          name: "常规缩放",
          stdin: "4\n1 2 3 4\n10 20 30 40\n10 0.5\n",
          expected: "acc: 200\nresult: 100.00\n",
        },
        {
          name: "零点饱和",
          stdin: "3\n-1 0 2\n8 8 8\n8 0.25\n",
          expected: "acc: 0\nresult: 0.00\n",
        },
        {
          name: "混合符号",
          stdin: "5\n2 -2 3 -3 4\n12 10 14 16 20\n10 0.1\n",
          expected: "acc: 38\nresult: 3.80\n",
        },
      ],
    },
  },
];
