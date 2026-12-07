// Native Lab · 系统篇扩展包 A2：编译与目标文件的六个可运行实验。
// 对应 curriculum.js 的 systems-compile（编译与目标文件）模块。
// 全部练习是纯 C++20 的 stdin/stdout 模拟，不依赖真实编译器、
// ELF 解析库或链接器，可在任意桌面环境用 clang++ -std=c++20 编译运行。
// concepts 与 deepDive 只使用 p / h / code / callout / table / list / pipeline 七种块。

export const SYSTEMS_LAB_PLUS2_A_LESSONS = [
  {
    "id": "compile-frontend",
    "trackId": "systems",
    "chapter": "S01 / 编译前端",
    "title": "预处理与词法分析：把源码切成 token 流",
    "subtitle": "从宏展开到 token 分类，前端只做一件事：把文本变成结构。",
    "difficulty": 2,
    "minutes": 24,
    "tags": [
      "preprocessor",
      "tokenizer",
      "macro",
      "lexer",
      "frontend"
    ],
    "objectives": [
      "说清预处理、词法分析、语法分析各自负责什么，边界在哪里",
      "解释对象式宏的展开顺序，以及循环引用为什么会让展开停不下来",
      "写出一个把源码行切成标识符、数字、标点三类 token 的分类器"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "把 main.cpp 交给编译器，最先跑起来的是预处理器：它展开头文件、替换宏、按条件编译裁掉不需要的分支，产出一个不再包含预处理指令的翻译单元。前端拿到这个翻译单元之后才做词法、语法和语义分析。很多看起来像语法错误的问题，根因其实在预处理阶段，例如宏把逗号吞掉、头文件顺序改变了类型定义。"
      },
      {
        "type": "pipeline",
        "items": [
          {
            "key": "01",
            "title": "预处理",
            "text": "展开 #include 与宏，输出翻译单元"
          },
          {
            "key": "02",
            "title": "词法分析",
            "text": "字符流切成带位置的 token"
          },
          {
            "key": "03",
            "title": "语法分析",
            "text": "token 组织成抽象语法树"
          },
          {
            "key": "04",
            "title": "语义分析",
            "text": "类型检查、名字查找、重载决议"
          },
          {
            "key": "05",
            "title": "IR 生成",
            "text": "交出与机器无关的中间表示"
          }
        ]
      },
      {
        "type": "p",
        "text": "词法分析把字符流切成 token：标识符、数字、字符串、标点。切分采用最长匹配，例如 a+++++b 会被切成 a、++、++、+、b 五个 token，而不是别的组合；这也解释了为什么两个加号之间必须留空格，才能写出自增两次再相加的表达式。每个 token 还带着源码位置，后续所有诊断都靠它定位到行列。"
      },
      {
        "type": "p",
        "text": "语法分析把 token 流组织成抽象语法树，语义分析再补上类型、名字查找和重载决议。C++ 的重载决议、模板实例化和 constexpr 求值都发生在这里，所以前端并不轻：一个模板错误可能展开出上百行候选列表。前端结束时，程序已经与具体机器无关，只剩下表达式、控制流和作用域结构。"
      },
      {
        "type": "code",
        "title": "把前端的每一步留下来",
        "language": "bash",
        "code": "clang++ -E main.cpp -o main.i                       # 只看预处理结果\nclang++ -fsyntax-only main.cpp                      # 只做到语法与语义检查\nclang++ -Xclang -ast-dump -fsyntax-only main.cpp    # 打印抽象语法树"
      },
      {
        "type": "table",
        "headers": [
          "token 类别",
          "例子",
          "说明"
        ],
        "rows": [
          [
            "标识符",
            "max_value",
            "字母或下划线开头，可含数字"
          ],
          [
            "数字",
            "42",
            "整数与浮点字面量"
          ],
          [
            "标点",
            "+ ( ;",
            "单个字符也能构成 token"
          ],
          [
            "字符串",
            "hello",
            "词法阶段整体保留，不拆成字符"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "宏没有类型，也没有优先级",
        "text": "把平方写成 #define SQUARE(x) x * x，在 SQUARE(a + b) 处会展开成 a + b * a + b。参数必须整体加括号，或者干脆改用 constexpr 函数。宏不参与重载决议，调试器里也看不到它的名字，出错时只能回到预处理输出里找。"
      },
      {
        "type": "p",
        "text": "对象式宏看起来只是文本替换，展开时却要防止自引用：A 定义为 B，B 又定义为 A，如果实现不加限制就会无限递归。真实预处理器的做法是给正在展开的宏打标记，遇到同名宏就不再展开，最终把名字原样留在结果里。本课的练习用一条 active 栈模拟这个标记。"
      },
      {
        "type": "p",
        "text": "宏展开发生在 token 层面而不是字符层面，所以展开结果仍然可以被正确分词。判断一个名字是不是宏要在展开时查表；表里没有的名字保持原样，这就是未定义标识符在预处理阶段的形态，它不会报错，只会留到编译或链接阶段才暴露。"
      },
      {
        "type": "p",
        "text": "C++ 前端还要处理名字改编之前的一切：命名空间、类成员、运算符重载、模板参数推导。这些信息必须在生成 IR 之前全部确定，因为 IR 里只有函数符号和类型化的值，没有重载这个概念。前端做完，后端才可能把同一份 IR 编译到不同目标平台。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "排查宏问题先看预处理输出",
        "text": "在 -E 的结果里搜索展开后的调用，确认三件事：参数有没有被括号保护、逗号有没有被当成参数分隔符、条件编译有没有把整段代码裁掉。看到展开后的形态，大多数宏问题一分钟内就能定位。"
      },
      {
        "type": "p",
        "text": "前端的输出是 IR，不是汇编。这条分界很重要：前端不需要知道寄存器数量、调用约定和指令集；后端也不需要知道源码里写的是模板还是宏。把边界画清楚，才能理解为什么同一份 C++ 代码在 x86 与 ARM 上生成的指令完全不同，却共享同一套语义检查。"
      },
      {
        "type": "p",
        "text": "性能上，前端往往是编译时间的主要部分。头文件被反复展开、模板深度实例化、constexpr 计算都会线性放大成本。预编译头、C++20 模块和编译缓存本质上都是在减少前端的重复工作，而不是加速后端的代码生成。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：宏展开为什么必须检测循环"
      },
      {
        "type": "p",
        "text": "预处理器没有递归调用栈的概念，它按 token 顺序替换。若 A 展开成 B、B 又展开成 A，且实现不做标记，替换就会无限进行，最终耗尽内存。标准给出的做法是：正在展开的宏名暂时失效，于是 A 在 B 的展开体里保持原样，展开在一个来回后停止。本课用 active 栈实现同样的效果，遇到栈里已有的名字就直接原样输出。"
      },
      {
        "type": "list",
        "items": [
          "看到展开结果里残留的宏名，先怀疑循环引用，而不是怀疑编译器",
          "循环引用通常意味着宏设计有问题，应改成函数或模板",
          "把 -E 的输出和源码对照，确认注释、空行、条件编译的实际效果"
        ]
      }
    ],
    "exercise": {
      "title": "迷你预处理器与 token 分类器",
      "brief": "读入一张对象式宏表和若干行源码，去掉行注释、展开宏、切分 token，并统计三类 token 的数量。",
      "requirements": [
        "第一行是宏数量 m，随后 m 行形如 #define NAME BODY，BODY 可以为空",
        "读取行数 L 与 L 行源码；从 // 开始到行尾是注释，需要丢弃",
        "token 分为标识符、数字和其他单字符标点；输出时用一个空格连接",
        "宏按对象式展开：宏名整体替换为 BODY 的 token 序列；循环引用时保留原名",
        "展开后为空的行输出 empty",
        "最后输出 tokens、ids、nums、puncts 四项统计"
      ],
      "starter": "#include <cctype>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nnamespace {\n\n[[maybe_unused]] bool isIdentStart(char c) {\n    const unsigned char uc = static_cast<unsigned char>(c);\n    return std::isalpha(uc) != 0 || c == '_';\n}\n\n[[maybe_unused]] bool isIdentChar(char c) {\n    const unsigned char uc = static_cast<unsigned char>(c);\n    return std::isalnum(uc) != 0 || c == '_';\n}\n\n// 去掉行注释：从第一个 // 开始全部丢弃。\nstd::string stripComment(const std::string& line) {\n    (void)line;\n    return line;\n}\n\n// 把一行源码切成标识符、数字、单字符标点三类 token。\nstd::vector<std::string> tokenize(const std::string& line) {\n    std::vector<std::string> tokens;\n    (void)line;\n    return tokens;\n}\n\n// 递归展开对象式宏；遇到循环引用时保留原名。\nstd::vector<std::string> expand(const std::vector<std::string>& tokens,\n                                const std::map<std::string, std::vector<std::string>>& macros,\n                                std::vector<std::string>& active) {\n    (void)macros;\n    (void)active;\n    return tokens;\n}\n\n}  // namespace\n\nint main() {\n    int defineCount = 0;\n    if (!(std::cin >> defineCount)) return 0;\n\n    std::string line;\n    std::getline(std::cin, line);\n\n    std::map<std::string, std::vector<std::string>> macros;\n    for (int i = 0; i < defineCount; ++i) {\n        std::getline(std::cin, line);\n        const std::vector<std::string> tokens = tokenize(stripComment(line));\n        if (tokens.size() < 3 || tokens[0] != \"#\" || tokens[1] != \"define\") continue;\n        macros[tokens[2]] = std::vector<std::string>(tokens.begin() + 3, tokens.end());\n    }\n\n    int lineCount = 0;\n    if (!(std::cin >> lineCount)) return 0;\n    std::getline(std::cin, line);\n\n    for (int i = 0; i < lineCount; ++i) {\n        std::getline(std::cin, line);\n        std::vector<std::string> active;\n        // TODO: 先切词，再展开宏\n        const std::vector<std::string> tokens = expand(tokenize(stripComment(line)), macros, active);\n        if (tokens.empty()) {\n            std::cout << \"empty\\n\";\n            continue;\n        }\n        for (std::size_t j = 0; j < tokens.size(); ++j) {\n            if (j != 0) std::cout << ' ';\n            std::cout << tokens[j];\n        }\n        std::cout << '\\n';\n    }\n\n    // TODO: 统计展开后 token 总数与三类 token 的数量\n    std::cout << \"tokens: 0 ids: 0 nums: 0 puncts: 0\\n\";\n    return 0;\n}\n",
      "solution": "#include <cctype>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nnamespace {\n\nbool isIdentStart(char c) {\n    const unsigned char uc = static_cast<unsigned char>(c);\n    return std::isalpha(uc) != 0 || c == '_';\n}\n\nbool isIdentChar(char c) {\n    const unsigned char uc = static_cast<unsigned char>(c);\n    return std::isalnum(uc) != 0 || c == '_';\n}\n\nstd::string stripComment(const std::string& line) {\n    const std::size_t pos = line.find(\"//\");\n    return pos == std::string::npos ? line : line.substr(0, pos);\n}\n\nstd::vector<std::string> tokenize(const std::string& line) {\n    std::vector<std::string> tokens;\n    std::size_t i = 0;\n    while (i < line.size()) {\n        const char c = line[i];\n        const unsigned char uc = static_cast<unsigned char>(c);\n        if (std::isspace(uc) != 0) {\n            ++i;\n            continue;\n        }\n        if (isIdentStart(c)) {\n            const std::size_t start = i;\n            while (i < line.size() && isIdentChar(line[i])) ++i;\n            tokens.push_back(line.substr(start, i - start));\n            continue;\n        }\n        if (std::isdigit(uc) != 0) {\n            const std::size_t start = i;\n            while (i < line.size() && std::isdigit(static_cast<unsigned char>(line[i])) != 0) ++i;\n            tokens.push_back(line.substr(start, i - start));\n            continue;\n        }\n        tokens.push_back(std::string(1, c));\n        ++i;\n    }\n    return tokens;\n}\n\nstd::vector<std::string> expand(const std::vector<std::string>& tokens,\n                                const std::map<std::string, std::vector<std::string>>& macros,\n                                std::vector<std::string>& active) {\n    std::vector<std::string> result;\n    for (const std::string& token : tokens) {\n        const auto it = macros.find(token);\n        if (it == macros.end()) {\n            result.push_back(token);\n            continue;\n        }\n        bool cyclic = false;\n        for (const std::string& name : active) {\n            if (name == token) {\n                cyclic = true;\n                break;\n            }\n        }\n        if (cyclic) {\n            result.push_back(token);\n            continue;\n        }\n        active.push_back(token);\n        const std::vector<std::string> body = expand(it->second, macros, active);\n        active.pop_back();\n        result.insert(result.end(), body.begin(), body.end());\n    }\n    return result;\n}\n\n}  // namespace\n\nint main() {\n    int defineCount = 0;\n    if (!(std::cin >> defineCount)) return 0;\n\n    std::string line;\n    std::getline(std::cin, line);\n\n    std::map<std::string, std::vector<std::string>> macros;\n    for (int i = 0; i < defineCount; ++i) {\n        std::getline(std::cin, line);\n        const std::vector<std::string> tokens = tokenize(stripComment(line));\n        if (tokens.size() < 3 || tokens[0] != \"#\" || tokens[1] != \"define\") continue;\n        macros[tokens[2]] = std::vector<std::string>(tokens.begin() + 3, tokens.end());\n    }\n\n    int lineCount = 0;\n    if (!(std::cin >> lineCount)) return 0;\n    std::getline(std::cin, line);\n\n    long long total = 0;\n    long long idents = 0;\n    long long numbers = 0;\n    long long puncts = 0;\n\n    for (int i = 0; i < lineCount; ++i) {\n        std::getline(std::cin, line);\n        std::vector<std::string> active;\n        const std::vector<std::string> tokens = expand(tokenize(stripComment(line)), macros, active);\n        if (tokens.empty()) {\n            std::cout << \"empty\\n\";\n            continue;\n        }\n        for (std::size_t j = 0; j < tokens.size(); ++j) {\n            if (j != 0) std::cout << ' ';\n            std::cout << tokens[j];\n        }\n        std::cout << '\\n';\n        for (const std::string& token : tokens) {\n            ++total;\n            if (!token.empty() && isIdentStart(token[0])) {\n                ++idents;\n            } else if (!token.empty() && std::isdigit(static_cast<unsigned char>(token[0])) != 0) {\n                ++numbers;\n            } else {\n                ++puncts;\n            }\n        }\n    }\n\n    std::cout << \"tokens: \" << total << \" ids: \" << idents << \" nums: \" << numbers\n              << \" puncts: \" << puncts << '\\n';\n    return 0;\n}\n",
      "hint": "先 stripComment 再 tokenize，顺序反了会把注释里的引号或括号也切进来。expand 用一条 active 栈记录正在展开的名字，命中栈内名字时原样返回。统计放在展开之后，否则 #define 那一行也会被算进去。",
      "success": "你已经把一段文本变成了带类别的 token 流。下一课把这些 token 组织成三地址码，看编译器如何把表达式树压平成线性指令。",
      "tests": [
        {
          "name": "基本宏展开与行注释",
          "stdin": "2\n#define MAX 100\n#define N 10\n2\nint total = MAX + N;   // 两个宏\n// 只有注释\n",
          "expected": "int total = 100 + 10 ;\nempty\ntokens: 7 ids: 2 nums: 2 puncts: 3\n"
        },
        {
          "name": "链式宏展开",
          "stdin": "2\n#define A B\n#define B 42\n3\nA\nA + B\nx = A;\n",
          "expected": "42\n42 + 42\nx = 42 ;\ntokens: 8 ids: 1 nums: 4 puncts: 3\n"
        },
        {
          "name": "空行与纯注释行",
          "stdin": "1\n#define X 1\n3\n// nothing\n\nX// trailing\n",
          "expected": "empty\nempty\n1\ntokens: 1 ids: 0 nums: 1 puncts: 0\n"
        },
        {
          "name": "综合：循环引用与未定义标识符",
          "stdin": "2\n#define P Q\n#define Q P\n4\nP + R\nR * R\nNUM\na=b\n",
          "expected": "P + R\nR * R\nNUM\na = b\ntokens: 10 ids: 7 nums: 0 puncts: 3\n"
        },
        {
          "name": "综合：嵌套宏与标点计数",
          "stdin": "3\n#define ONE 1\n#define TWO ONE + ONE\n#define CALL f(TWO)\n2\nint v = CALL;\nprint(TWO, v);\n",
          "expected": "int v = f ( 1 + 1 ) ;\nprint ( 1 + 1 , v ) ;\ntokens: 19 ids: 5 nums: 4 puncts: 10\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "关于对象式宏的展开，下面哪项描述正确？",
        "options": [
          "宏在语法分析阶段展开",
          "宏在预处理阶段按 token 替换，遇到循环引用时停止展开",
          "宏参数一定会做类型检查",
          "宏展开后的结果不能再被分词"
        ],
        "answer": 1,
        "explanation": "宏在预处理阶段完成，按 token 替换；实现必须检测正在展开的宏名，否则 A 与 B 互相引用会无限递归。"
      },
      {
        "q": "词法分析遇到 a+++++b 这样的字符序列时，通常按什么规则切分？",
        "options": [
          "最长匹配，尽可能组成更长的合法 token",
          "每个字符单独成一个 token",
          "按空格切分，没有空格就不切",
          "从右往左扫描"
        ],
        "answer": 0,
        "explanation": "词法分析采用最长匹配，所以会先吃下 ++、++、+，得到 a ++ ++ + b 的 token 序列；具体能否通过语法检查是后一阶段的事。"
      }
    ],
    "interview": [
      {
        "q": "为什么模板报错信息动辄几百行？",
        "a": "错误发生在实例化之后，编译器要把候选模板、推导失败的参数和每条约束违反的原因全部打印出来。模板在头文件里展开，调用栈里没有用户熟悉的函数名，只有实例化链。降低噪声的办法是 static_assert 加 concepts 约束，把错误提前到接口处。"
      },
      {
        "q": "宏、constexpr 函数和模板各自适合什么场景？",
        "a": "宏适合条件编译和需要文本拼接的场景，例如日志宏里拿不到行号；constexpr 函数适合编译期求值的普通计算，有类型检查、能调试；模板适合按类型生成代码。能用 constexpr 或模板解决就不要用宏，因为宏没有作用域，也无法被工具链理解。"
      }
    ]
  },
  {
    "id": "compile-ir",
    "trackId": "systems",
    "chapter": "S02 / 中间表示",
    "title": "三地址码与常量折叠：编译器的第一层抽象",
    "subtitle": "把表达式树压平成线性指令，并在生成代码前就把常量算掉。",
    "difficulty": 3,
    "minutes": 26,
    "tags": [
      "IR",
      "three-address-code",
      "constant-folding",
      "optimizer",
      "tac"
    ],
    "objectives": [
      "解释编译器为什么要在源码与机器码之间插入 IR",
      "把后缀表达式翻译成三地址码，并正确编号临时变量",
      "判断哪些运算可以安全折叠，哪些必须保留到运行期"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "源码里的表达式是一棵树，机器指令是一条条线性操作。IR 的职责就是把树压平成三地址码：每条指令最多一个运算符、最多三个操作数，结果写回一个新的临时变量。压平之后，优化器才能做局部替换、删除和重排，而不必理解语法树的结构。"
      },
      {
        "type": "table",
        "headers": [
          "IR 形态",
          "特点",
          "典型用途"
        ],
        "rows": [
          [
            "三地址码",
            "每条指令一个运算，显式临时变量",
            "教学、快速 JIT"
          ],
          [
            "SSA",
            "每个值只定义一次，汇合处用 phi",
            "现代优化器的内层表示"
          ],
          [
            "字节码",
            "面向虚拟机，指令紧凑",
            "Java、Python、WASM"
          ],
          [
            "LLVM IR",
            "带类型、可跨平台",
            "Clang 与大量语言后端"
          ]
        ]
      },
      {
        "type": "pipeline",
        "items": [
          {
            "key": "01",
            "title": "AST",
            "text": "表达式树，保留语法结构"
          },
          {
            "key": "02",
            "title": "IR 生成",
            "text": "压平成三地址码"
          },
          {
            "key": "03",
            "title": "局部优化",
            "text": "常量折叠、公共子表达式消除"
          },
          {
            "key": "04",
            "title": "数据流优化",
            "text": "死代码消除、常量传播"
          },
          {
            "key": "05",
            "title": "目标代码",
            "text": "指令选择与寄存器分配"
          }
        ]
      },
      {
        "type": "p",
        "text": "三地址码的典型形式是 t1 = a + b，操作数可以是变量、常量或临时变量。临时变量从 t1 开始递增编号，编号顺序就是求值顺序，这一点对后续的活跃分析和寄存器分配很关键。真实编译器还会给每个值附带类型；本课为了聚焦结构，只处理整数。"
      },
      {
        "type": "code",
        "title": "把后缀表达式翻译成三地址码",
        "language": "bash",
        "code": "后缀表达式：a b + 4 *\n\nt1 = a + b\nt2 = t1 * 4\n\n每行一个运算，临时变量给中间结果命名；\n没有变量参与时，整个表达式可以折成一个常量。"
      },
      {
        "type": "p",
        "text": "常量折叠是最早也最划算的优化：如果两个操作数都是编译期常量，就直接算出结果，连指令都不用生成。它不需要数据流分析，构造 IR 时顺手就能做，而且折出来的常量会让后续的死代码消除、分支简化更容易命中。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "除法不能随便折叠",
        "text": "x / 0 是未定义行为，编译器不能把 7 / 0 折成一个具体值，否则等于替程序员选择了某个结果。本课的规则是：除数为常量 0 时不折叠，仍然生成除法指令，把问题留到运行期暴露。"
      },
      {
        "type": "p",
        "text": "折叠时要区分编译期可确定和运行期才确定。变量参与运算就不能折叠，哪怕它在上文被赋过常量，除非你额外做了常量传播。本课不做传播，只折叠操作数本身都是常量的情况，规则清晰、结果可预测。"
      },
      {
        "type": "p",
        "text": "临时变量的生命周期通常很短：t1 被 t2 使用之后就可以回收。正因为如此，后端才敢用少量物理寄存器服务大量临时变量。理解临时变量的定义点与使用点，是从 IR 走向寄存器分配的第一步。"
      },
      {
        "type": "p",
        "text": "SSA 形式把每个变量限制为只赋值一次，控制流汇合处用 phi 节点选择来源。SSA 让定义与使用的关系变成显式的边，常量传播、死代码消除和寄存器分配都更容易实现。LLVM 与 GCC 的内层表示都建立在 SSA 之上。"
      },
      {
        "type": "table",
        "headers": [
          "运算",
          "可折叠条件",
          "注意"
        ],
        "rows": [
          [
            "加、减、乘",
            "两个操作数都是常量",
            "有符号溢出属于未定义行为"
          ],
          [
            "除法",
            "两个常量且除数非 0",
            "除零必须保留指令"
          ],
          [
            "取模",
            "两个常量且除数非 0",
            "除零同样是未定义行为"
          ],
          [
            "含变量的运算",
            "需要先做常量传播",
            "本课不做传播"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "亲眼看一次 IR",
        "text": "clang++ -S -emit-llvm -O0 main.cpp 得到 LLVM IR，g++ -fdump-tree-gimple 得到 GIMPLE。先看 -O0 再看 -O2，对比常量折叠与死代码消除到底删掉了哪些指令。"
      },
      {
        "type": "p",
        "text": "折叠之后常常出现新的机会：2 + 3 折成 5 之后，5 * 0 又折成 0，于是用它的分支可能被判定为恒假。优化是迭代的，这也是为什么 pass 管理器要反复跑同一组优化，直到结果不再变化。"
      },
      {
        "type": "p",
        "text": "优化必须保持可观察行为。C++ 标准把有符号溢出、除零、越界访问都定义为未定义行为，编译器因此可以假设它们不会发生，从而做更激进的变换。这种利用未定义行为的优化经常让开发者惊讶，但它有明确的标准依据。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：常量折叠会不会改变程序语义"
      },
      {
        "type": "p",
        "text": "对于定义良好的表达式，折叠不改变结果，因为编译期算出的值与运行期用同样规则算出的值一致。风险出在未定义行为上：如果折叠把 1 / 0 变成某个具体值，程序就从崩溃变成了别的行为。负责任的实现只在结果有定义时折叠，否则保留指令，让运行期按硬件语义执行。"
      },
      {
        "type": "table",
        "headers": [
          "情况",
          "能否折叠",
          "原因"
        ],
        "rows": [
          [
            "2 + 3",
            "能",
            "整数加法在范围内有确定结果"
          ],
          [
            "7 / 0",
            "不能",
            "未定义行为，不能替程序员选结果"
          ],
          [
            "x * 0",
            "不能直接",
            "x 未赋值时读取它是未定义行为"
          ],
          [
            "INT_MAX + 1",
            "不能按有符号处理",
            "有符号溢出是未定义行为"
          ]
        ]
      }
    ],
    "exercise": {
      "title": "后缀表达式到三地址码",
      "brief": "读入一条后缀表达式的 token 序列，生成三地址码；两个操作数都是常量时直接折叠，不生成指令。",
      "requirements": [
        "token 以空白分隔，读到文件结束；允许整数、标识符和运算符 + - * /",
        "每遇到运算符弹出两个操作数，先出栈的是右操作数",
        "两个操作数都是常量且不是除以 0 时，直接算出常量，不生成指令",
        "否则生成 tN = 左 op 右，临时变量从 t1 开始递增",
        "依次输出生成的指令，再输出 instructions 行与 result 行",
        "整数除法按 C++ 规则向零截断"
      ],
      "starter": "#include <cctype>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Operand {\n    bool isConstant = false;\n    long long value = 0;\n    std::string name;\n};\n\nstd::string text(const Operand& operand) {\n    return operand.isConstant ? std::to_string(operand.value) : operand.name;\n}\n\nbool isBinaryOp(const std::string& token) {\n    return token.size() == 1 &&\n           (token[0] == '+' || token[0] == '-' || token[0] == '*' || token[0] == '/');\n}\n\n}  // namespace\n\nint main() {\n    std::vector<std::string> tokens;\n    std::string token;\n    while (std::cin >> token) tokens.push_back(token);\n\n    std::vector<std::string> code;\n    std::vector<Operand> stack;\n    int tempCount = 0;\n\n    for (const std::string& current : tokens) {\n        if (isBinaryOp(current)) {\n            if (stack.size() < 2) return 0;\n            const Operand right = stack.back();\n            stack.pop_back();\n            const Operand left = stack.back();\n            stack.pop_back();\n\n            // TODO: 两个操作数都是常量且除法安全时，直接算出结果压栈，不生成指令\n            const std::string destination = \"t\" + std::to_string(++tempCount);\n            code.push_back(destination + \" = \" + text(left) + \" \" + current + \" \" + text(right));\n            stack.push_back(Operand{false, 0, destination});\n            continue;\n        }\n\n        if (!current.empty() && std::isdigit(static_cast<unsigned char>(current[0])) != 0) {\n            stack.push_back(Operand{true, std::stoll(current), {}});\n        } else {\n            stack.push_back(Operand{false, 0, current});\n        }\n    }\n\n    for (const std::string& instruction : code) std::cout << instruction << '\\n';\n    std::cout << \"instructions: \" << code.size() << '\\n';\n    // TODO: 还需要输出 result 行\n    return 0;\n}\n",
      "solution": "#include <cctype>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Operand {\n    bool isConstant = false;\n    long long value = 0;\n    std::string name;\n};\n\nstd::string text(const Operand& operand) {\n    return operand.isConstant ? std::to_string(operand.value) : operand.name;\n}\n\nbool isBinaryOp(const std::string& token) {\n    return token.size() == 1 &&\n           (token[0] == '+' || token[0] == '-' || token[0] == '*' || token[0] == '/');\n}\n\nlong long apply(char op, long long left, long long right) {\n    switch (op) {\n        case '+': return left + right;\n        case '-': return left - right;\n        case '*': return left * right;\n        default: return left / right;\n    }\n}\n\n}  // namespace\n\nint main() {\n    std::vector<std::string> tokens;\n    std::string token;\n    while (std::cin >> token) tokens.push_back(token);\n\n    std::vector<std::string> code;\n    std::vector<Operand> stack;\n    int tempCount = 0;\n\n    for (const std::string& current : tokens) {\n        if (isBinaryOp(current)) {\n            if (stack.size() < 2) return 0;\n            const Operand right = stack.back();\n            stack.pop_back();\n            const Operand left = stack.back();\n            stack.pop_back();\n\n            const bool foldable = left.isConstant && right.isConstant &&\n                                  !(current[0] == '/' && right.value == 0);\n            if (foldable) {\n                stack.push_back(Operand{true, apply(current[0], left.value, right.value), {}});\n                continue;\n            }\n\n            const std::string destination = \"t\" + std::to_string(++tempCount);\n            code.push_back(destination + \" = \" + text(left) + \" \" + current + \" \" + text(right));\n            stack.push_back(Operand{false, 0, destination});\n            continue;\n        }\n\n        if (!current.empty() && std::isdigit(static_cast<unsigned char>(current[0])) != 0) {\n            stack.push_back(Operand{true, std::stoll(current), {}});\n        } else {\n            stack.push_back(Operand{false, 0, current});\n        }\n    }\n\n    for (const std::string& instruction : code) std::cout << instruction << '\\n';\n    std::cout << \"instructions: \" << code.size() << '\\n';\n    if (!stack.empty()) std::cout << \"result: \" << text(stack.back()) << '\\n';\n    return 0;\n}\n",
      "hint": "栈里存三样东西：是否为常量、常量值、名字。折叠时把结果压成常量操作数，后面的运算符会继续折叠。除零判断只看右操作数是否常量 0，不要真的去除。",
      "success": "你已经能生成带临时变量的线性 IR 了。下一课把这些虚拟寄存器映射到有限的物理寄存器，直接面对溢出。",
      "tests": [
        {
          "name": "全部折叠为常量",
          "stdin": "1 2 + 3 *\n",
          "expected": "instructions: 0\nresult: 9\n"
        },
        {
          "name": "含变量的两条指令",
          "stdin": "a b + 4 *\n",
          "expected": "t1 = a + b\nt2 = t1 * 4\ninstructions: 2\nresult: t2\n"
        },
        {
          "name": "除零不折叠",
          "stdin": "7 0 /\n",
          "expected": "t1 = 7 / 0\ninstructions: 1\nresult: t1\n"
        },
        {
          "name": "综合：折叠与临时变量混合",
          "stdin": "1 2 + a 3 * - b +\n",
          "expected": "t1 = a * 3\nt2 = 3 - t1\nt3 = t2 + b\ninstructions: 3\nresult: t3\n"
        },
        {
          "name": "综合：多运算符表达式",
          "stdin": "x 1 + y 2 - * 10 2 / +\n",
          "expected": "t1 = x + 1\nt2 = y - 2\nt3 = t1 * t2\nt4 = t3 + 5\ninstructions: 4\nresult: t4\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "下面哪种情况不能在构造 IR 时直接折叠？",
        "options": [
          "两个常量相加",
          "两个常量相乘",
          "除数是常量 0 的除法",
          "两个常量相减"
        ],
        "answer": 2,
        "explanation": "除零是未定义行为，折叠等于替程序员决定结果，必须保留指令让运行期暴露问题。"
      },
      {
        "q": "后缀表达式 a b + c * 生成的第一条指令是什么？",
        "options": [
          "t1 = a + b",
          "t1 = b + c",
          "t1 = a * b",
          "t1 = a + b * c"
        ],
        "answer": 0,
        "explanation": "后缀表达式先处理 a b +，得到 t1 = a + b；再处理 c *，得到 t2 = t1 * c。三地址码每条指令只允许一个运算符。"
      }
    ],
    "interview": [
      {
        "q": "为什么编译器不在 AST 上直接做优化？",
        "a": "AST 保留了大量语法细节，节点种类多、结构不规则，做数据流分析很别扭。IR 把程序规约成少量指令与显式控制流，分析可以写成通用算法，也能被多个前端复用。另一个原因是 AST 生命周期短，而优化需要反复迭代，IR 更适合作为稳定的中间产物。"
      },
      {
        "q": "SSA 的 phi 节点解决什么问题？",
        "a": "解决控制流汇合处的取值歧义。if 的两个分支可能给同一变量赋不同的值，phi 根据来自哪个前驱选择对应的值，从而保持每个变量只定义一次。这样定义与使用关系变成图上的边，常量传播和死代码消除都可以用简单的图遍历完成。"
      }
    ]
  },
  {
    "id": "compile-assembly",
    "trackId": "systems",
    "chapter": "S03 / 指令选择",
    "title": "寄存器分配：活跃区间与线性扫描",
    "subtitle": "虚拟寄存器无限多，物理寄存器只有几个；分配就是给冲突排座。",
    "difficulty": 3,
    "minutes": 28,
    "tags": [
      "register-allocation",
      "liveness",
      "linear-scan",
      "spill",
      "codegen"
    ],
    "objectives": [
      "从指令序列计算每个虚拟寄存器的活跃区间",
      "用线性扫描在 K 个物理寄存器上完成分配",
      "判断哪些区间必须溢出，并说明溢出的代价"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "指令选择结束后，IR 里每个值都想住进寄存器，但 x86-64 只有十几个通用寄存器，还要分一部分给栈帧、参数和临时搬运。寄存器分配的任务是：把无限多的虚拟寄存器映射到有限的物理寄存器，冲突的值必须错开时间，或者溢出到栈上。"
      },
      {
        "type": "pipeline",
        "items": [
          {
            "key": "01",
            "title": "指令选择",
            "text": "IR 变成目标指令，值仍是虚拟寄存器"
          },
          {
            "key": "02",
            "title": "活跃分析",
            "text": "算出每个值的定义点与使用点"
          },
          {
            "key": "03",
            "title": "构建区间",
            "text": "首次出现到最后一次出现"
          },
          {
            "key": "04",
            "title": "线性扫描",
            "text": "按起点排序，复用已释放的寄存器"
          },
          {
            "key": "05",
            "title": "溢出重写",
            "text": "插入 load/store，继续分配"
          }
        ]
      },
      {
        "type": "p",
        "text": "活跃区间是一个值从第一次出现到最后一次出现的指令下标范围。闭区间的含义是：如果两个区间在某个下标上重叠，它们就不能共用同一个寄存器，因为那一条指令同时需要两个值。区间的起点通常是定义点，终点是最后一次使用点。"
      },
      {
        "type": "p",
        "text": "线性扫描按区间起点排序，维护一个当前活跃集合和一份空闲寄存器表。处理新区间之前，先把终点小于当前起点的区间释放掉，它们的寄存器可以回收；然后从空闲表里取编号最小的寄存器，取不到就标记溢出。它只需要一次排序和一次扫描，复杂度 O(n log n)，常用于 JIT 和快速编译模式。"
      },
      {
        "type": "code",
        "title": "线性扫描的核心循环",
        "language": "bash",
        "code": "按 start 升序排序区间\nfree = {r0, r1, ..., r(K-1)}\nfor iv in intervals:\n    for a in active where a.end < iv.start:\n        回收 a.reg，移出 active\n    if free 为空:\n        标记 iv 溢出\n    else:\n        iv.reg = free 中编号最小的\n        把 iv 加入 active"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "端点重叠也是冲突",
        "text": "若一个区间在指令 2 结束，另一个在指令 2 开始，两者在指令 2 上同时活跃，不能共用寄存器。把释放条件写成 end <= start 会分配出相互覆盖的寄存器，运行期表现为难以复现的数据错误。"
      },
      {
        "type": "p",
        "text": "溢出不是失败，而是正确性优先的退路。被溢出的值在定义后立刻写回栈槽，在每次使用前重新读入；代价是额外的访存和可能的缓存压力。真实分配器会选择代价最小的区间溢出，例如使用次数少的，或者位于循环外的。"
      },
      {
        "type": "table",
        "headers": [
          "算法",
          "做法",
          "取舍"
        ],
        "rows": [
          [
            "线性扫描",
            "按起点排序，一次扫描",
            "实现简单，适合 JIT，质量一般"
          ],
          [
            "图着色",
            "构造冲突图后着色",
            "质量高，建图代价大"
          ],
          [
            "贪心加拆分",
            "按优先级排序，可拆区间",
            "质量与成本折中，实现复杂"
          ]
        ]
      },
      {
        "type": "p",
        "text": "为什么起点相同时要按编号排序？因为分配顺序会影响谁能拿到编号更小的寄存器，也影响后续溢出的对象。规则必须固定，结果才可复现；本课要求同起点按虚拟寄存器编号升序处理。"
      },
      {
        "type": "p",
        "text": "线性扫描的弱点是不回退：一旦决定溢出，后面即使有寄存器空出来也不会重新分配。真实编译器会做第二遍扫描，把溢出的值在空隙里重新装回寄存器，或者用区间拆分把长区间切成几段。"
      },
      {
        "type": "p",
        "text": "物理寄存器还有角色约束：rax 常用于返回值，rdi、rsi、rdx 用于传参，rbp 与 rsp 有固定用途。分配器要在这些约束下工作，必要时插入搬运指令。调用约定因此会显著影响可用寄存器的数量。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "从汇编反推是否溢出",
        "text": "用 clang++ -S -O2 生成汇编，数一数同一个变量在循环体内被 load/store 了几次，就能判断它是否被溢出。加上 -fverbose-asm 还能看到编译器留下的变量名注释。"
      },
      {
        "type": "p",
        "text": "活跃分析同时是死代码消除的基础：如果一个值的区间只有定义点、没有使用点，它就可以被删掉。编译器通常在分配之前先跑一遍死代码消除，减轻寄存器压力。"
      },
      {
        "type": "p",
        "text": "在 SSA 形式下，每个虚拟寄存器只定义一次，活跃区间天然不重叠，线性扫描的效果接近图着色，实现也简单得多。这就是为什么现代编译器的分配器大多建立在 SSA 之上。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：为什么线性扫描在真实编译器里常配合 SSA"
      },
      {
        "type": "p",
        "text": "SSA 下每个值只有一个定义点，区间不会因为重复赋值而被拉长，活跃区间之间天然不重叠，扫描时发生冲突的概率大幅下降。GCC 与 LLVM 都在 SSA 上做分配，最后再用一个拆环步骤把 phi 变成实在的搬运，才退回普通寄存器。代价是要处理 phi 带来的并行复制，收益是分配质量接近图着色，而实现仍是一次扫描。"
      },
      {
        "type": "list",
        "items": [
          "区间越长，越容易和别人冲突，越可能被溢出",
          "先做死代码消除再分配，能减少大量无意义的区间",
          "溢出决策一旦做出就不回退，所以排序规则必须固定"
        ]
      }
    ],
    "exercise": {
      "title": "线性扫描寄存器分配器",
      "brief": "读入物理寄存器数量 K 与指令序列，输出每个虚拟寄存器的活跃区间和分配结果。",
      "requirements": [
        "第一行是 K，第二行是指令数 n，随后 n 行形如 d = a 或 d = a + b",
        "操作数都是 vN 形式的虚拟寄存器，等号两侧用空格分隔",
        "活跃区间取该寄存器第一次出现到最后一次出现的指令下标，闭区间",
        "按 start 升序分配，start 相同按编号升序；已分配区间 end 小于当前 start 时可复用",
        "有空闲寄存器时取编号最小的；取不到时标记 spill 并计数",
        "输出按虚拟寄存器编号升序，格式 vN [start,end] rX 或 vN [start,end] spill，最后输出 spills 行"
      ],
      "starter": "#include <algorithm>\n#include <iostream>\n#include <map>\n#include <set>\n#include <sstream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Interval {\n    std::string name;\n    int number = 0;\n    int start = 0;\n    int end = 0;\n    int reg = -1;\n};\n\n}  // namespace\n\nint main() {\n    int registerCount = 0;\n    if (!(std::cin >> registerCount)) return 0;\n    int instructionCount = 0;\n    if (!(std::cin >> instructionCount)) return 0;\n\n    std::string line;\n    std::getline(std::cin, line);\n\n    std::map<int, Interval> byNumber;\n\n    const auto touch = [&byNumber](const std::string& name, int index) {\n        if (name.empty()) return;\n        // TODO: 从 v<数字> 里取出编号，扩展该虚拟寄存器的活跃区间\n        (void)index;\n        Interval& interval = byNumber[std::stoi(name.substr(1))];\n        interval.name = name;\n    };\n\n    for (int i = 0; i < instructionCount; ++i) {\n        std::getline(std::cin, line);\n        std::istringstream stream(line);\n        std::string destination;\n        std::string equals;\n        std::string first;\n        stream >> destination >> equals >> first;\n        touch(destination, i);\n        touch(first, i);\n        std::string op;\n        std::string second;\n        if (stream >> op >> second) touch(second, i);\n    }\n\n    // TODO: 按 start 升序做线性扫描，分配物理寄存器或决定溢出\n    for (const auto& entry : byNumber) {\n        const Interval& interval = entry.second;\n        std::cout << interval.name << \" [\" << interval.start << ',' << interval.end << \"] spill\\n\";\n    }\n    std::cout << \"spills: 0\\n\";\n    return 0;\n}\n",
      "solution": "#include <algorithm>\n#include <iostream>\n#include <map>\n#include <set>\n#include <sstream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Interval {\n    std::string name;\n    int number = 0;\n    int start = 0;\n    int end = 0;\n    int reg = -1;\n};\n\nint registerNumber(const std::string& name) {\n    return std::stoi(name.substr(1));\n}\n\n}  // namespace\n\nint main() {\n    int registerCount = 0;\n    if (!(std::cin >> registerCount)) return 0;\n    int instructionCount = 0;\n    if (!(std::cin >> instructionCount)) return 0;\n\n    std::string line;\n    std::getline(std::cin, line);\n\n    std::map<int, Interval> byNumber;\n\n    const auto touch = [&byNumber](const std::string& name, int index) {\n        if (name.empty()) return;\n        const int number = registerNumber(name);\n        auto it = byNumber.find(number);\n        if (it == byNumber.end()) {\n            Interval interval;\n            interval.name = name;\n            interval.number = number;\n            interval.start = index;\n            interval.end = index;\n            byNumber.emplace(number, interval);\n            return;\n        }\n        it->second.start = std::min(it->second.start, index);\n        it->second.end = std::max(it->second.end, index);\n    };\n\n    for (int i = 0; i < instructionCount; ++i) {\n        std::getline(std::cin, line);\n        std::istringstream stream(line);\n        std::string destination;\n        std::string equals;\n        std::string first;\n        stream >> destination >> equals >> first;\n        touch(destination, i);\n        touch(first, i);\n        std::string op;\n        std::string second;\n        if (stream >> op >> second) touch(second, i);\n    }\n\n    std::vector<Interval*> order;\n    for (auto& entry : byNumber) order.push_back(&entry.second);\n    std::sort(order.begin(), order.end(), [](const Interval* left, const Interval* right) {\n        if (left->start != right->start) return left->start < right->start;\n        return left->number < right->number;\n    });\n\n    std::set<int> freeRegisters;\n    for (int i = 0; i < registerCount; ++i) freeRegisters.insert(i);\n    std::vector<Interval*> active;\n    long long spills = 0;\n\n    for (Interval* current : order) {\n        for (auto it = active.begin(); it != active.end();) {\n            if ((*it)->end < current->start) {\n                freeRegisters.insert((*it)->reg);\n                it = active.erase(it);\n            } else {\n                ++it;\n            }\n        }\n        if (freeRegisters.empty()) {\n            ++spills;\n            continue;\n        }\n        current->reg = *freeRegisters.begin();\n        freeRegisters.erase(freeRegisters.begin());\n        active.push_back(current);\n    }\n\n    for (const auto& entry : byNumber) {\n        const Interval& interval = entry.second;\n        std::cout << interval.name << \" [\" << interval.start << ',' << interval.end << \"] \";\n        if (interval.reg < 0) std::cout << \"spill\";\n        else std::cout << 'r' << interval.reg;\n        std::cout << '\\n';\n    }\n    std::cout << \"spills: \" << spills << '\\n';\n    return 0;\n}\n",
      "hint": "先扫一遍指令记录每个 vN 的首次与末次下标，再按 start 排序做第二遍。释放条件是 end < start，等号不能取到。空闲寄存器用有序集合，begin 就是编号最小的那个。",
      "success": "你已经完成了从虚拟寄存器到物理寄存器的映射。下一课换一个方向：把地址映射回源码行，看看调试器依赖的那张表。",
      "tests": [
        {
          "name": "两个寄存器三个区间",
          "stdin": "2\n3\nv0 = v1 + v2\nv1 = v0 + v2\nv2 = v1 + v0\n",
          "expected": "v0 [0,2] r0\nv1 [0,2] r1\nv2 [0,2] spill\nspills: 1\n"
        },
        {
          "name": "寄存器充足不溢出",
          "stdin": "4\n3\nv0 = v1 + v2\nv3 = v0 + v1\nv4 = v3 + v2\n",
          "expected": "v0 [0,1] r0\nv1 [0,1] r1\nv2 [0,2] r2\nv3 [1,2] r3\nv4 [2,2] r0\nspills: 0\n"
        },
        {
          "name": "单条复制指令",
          "stdin": "1\n1\nv0 = v1\n",
          "expected": "v0 [0,0] r0\nv1 [0,0] spill\nspills: 1\n"
        },
        {
          "name": "综合：长区间占用与复用",
          "stdin": "3\n6\nv0 = v1 + v2\nv3 = v0 + v2\nv4 = v3 + v3\nv5 = v4 + v1\nv6 = v5 + v5\nv7 = v6 + v2\n",
          "expected": "v0 [0,1] r0\nv1 [0,3] r1\nv2 [0,5] r2\nv3 [1,2] spill\nv4 [2,3] r0\nv5 [3,4] spill\nv6 [4,5] r0\nv7 [5,5] r1\nspills: 2\n"
        },
        {
          "name": "综合：单寄存器下的连续溢出",
          "stdin": "1\n5\nv0 = v1 + v2\nv3 = v0 + v0\nv4 = v3 + v3\nv5 = v1 + v1\nv6 = v5 + v5\n",
          "expected": "v0 [0,1] r0\nv1 [0,3] spill\nv2 [0,0] spill\nv3 [1,2] spill\nv4 [2,2] r0\nv5 [3,4] r0\nv6 [4,4] spill\nspills: 4\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "区间 [0,2] 与 [2,4] 在 K=1 时能否共用同一个寄存器？",
        "options": [
          "能，端点可以重叠",
          "不能，指令 2 上两个值同时活跃",
          "取决于是否溢出",
          "取决于寄存器编号"
        ],
        "answer": 1,
        "explanation": "区间按闭区间理解，指令 2 同时属于两段，两个值都在这一刻活跃，必须使用不同寄存器。"
      },
      {
        "q": "线性扫描分配器的主要优势是什么？",
        "options": [
          "分配质量一定最优",
          "一次排序加一次扫描，适合快速编译与 JIT",
          "不需要活跃分析",
          "永远不会产生溢出"
        ],
        "answer": 1,
        "explanation": "线性扫描的卖点是速度与实现简单，质量不如图着色，也不保证最优；它仍然依赖活跃分析的结果。"
      }
    ],
    "interview": [
      {
        "q": "线性扫描与图着色该如何取舍？",
        "a": "图着色质量更好，但需要构建冲突图，时间和内存开销大，适合 AOT 编译。线性扫描只需一次扫描，编译速度快，适合 JIT 和动态语言的运行时。很多生产编译器折中：在 SSA 上做线性扫描，再用局部重写改善溢出。"
      },
      {
        "q": "调用约定如何影响寄存器分配？",
        "a": "调用约定规定了哪些寄存器由调用者保存、哪些由被调用者保存，以及参数放在哪里。被调用者保存寄存器在函数入口要压栈、出口要恢复，分配器会降低它们的优先级。传参寄存器在调用点附近被占用，也会压缩可用集合。"
      }
    ]
  },
  {
    "id": "compile-debug-info",
    "trackId": "systems",
    "chapter": "S04 / 调试信息",
    "title": "行号表：调试器如何把地址还原成源码行",
    "subtitle": "DWARF 用一台状态机描述地址到源码的映射，断点与单步都建在它上面。",
    "difficulty": 3,
    "minutes": 25,
    "tags": [
      "DWARF",
      "line-table",
      "debug-info",
      "debugger",
      "addr2line"
    ],
    "objectives": [
      "说清调试信息为什么单独存放、不参与进程加载",
      "用状态机解释地址、行号、列号与文件的推进方式",
      "给定地址能查回源码位置，并说明 end_sequence 的作用"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "调试器要回答两个问题：这个地址对应哪一行源码，这一行源码对应哪些地址。DWARF 用一张行号表记录映射，它由编译器在生成代码时写出，放在不加载进内存的调试节里。没有它，崩溃栈只剩一串十六进制地址。"
      },
      {
        "type": "table",
        "headers": [
          "调试节",
          "内容",
          "是否加载"
        ],
        "rows": [
          [
            ".debug_info",
            "类型、变量、函数等 DIE 树",
            "否"
          ],
          [
            ".debug_line",
            "地址到源码行的映射程序",
            "否"
          ],
          [
            ".debug_str",
            "调试信息共用的字符串表",
            "否"
          ],
          [
            ".debug_abbrev",
            "DIE 的编码模板",
            "否"
          ]
        ]
      },
      {
        "type": "pipeline",
        "items": [
          {
            "key": "01",
            "title": "编译",
            "text": "生成代码的同时记录位置"
          },
          {
            "key": "02",
            "title": "行号程序",
            "text": "字节码形式的状态机指令"
          },
          {
            "key": "03",
            "title": "行号表",
            "text": "地址、文件、行、列的有序行"
          },
          {
            "key": "04",
            "title": "调试器",
            "text": "按地址反查或按行设断点"
          }
        ]
      },
      {
        "type": "p",
        "text": "行号表不是简单的数组，而是一台状态机执行字节码后的产物。状态机有 address、file、line、column、is_stmt 几个寄存器，每条指令推进其中一个或几个，遇到 copy 就把当前状态追加成一行。这样可以用很少的字节描述大段连续的映射。"
      },
      {
        "type": "code",
        "title": "查看解码后的行号表",
        "language": "bash",
        "code": "readelf --debug-dump=decodedline a.out\n\n输出形如：\nCU: main.cpp\nFilename   Line  Address   View  Stmt\nmain.cpp     10   0x1149      1     x\nmain.cpp     11   0x114d      1     x"
      },
      {
        "type": "p",
        "text": "end_sequence 是一个特殊行，标记一段连续代码的结束，它的地址是这段代码之后的第一个地址。调试器看到它就停止在这一段里查找，并把地址状态回退到段首重新开始。函数内联、热冷分区都会产生多个序列。"
      },
      {
        "type": "p",
        "text": "断点的实现依赖这张表：调试器把源码行翻译成地址集合，在对应地址写入断点指令。反过来，崩溃时用 addr2line 或 llvm-symbolizer 把返回地址查回文件与行号。两条路径用的是同一份数据。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "开优化后行号会失真",
        "text": "指令重排、公共子表达式合并、内联都会让一条源码行对应多段不连续的地址。单步时看起来跳来跳去，不是调试器坏了，而是行号表如实记录了优化后的布局。需要逐行调试时，请用 -O0 -g。"
      },
      {
        "type": "p",
        "text": "is_stmt 标记这一行是否适合作为单步的停靠点。编译器会把一些纯记账的行标成非语句，调试器单步时跳过它们，避免在同一个表达式里停好几次。列号则用于更精细的定位，例如模板实例化错误指向具体参数。"
      },
      {
        "type": "p",
        "text": "变量位置不在行号表里，而在 .debug_info 的 DIE 树中，用位置表达式描述这个变量现在在栈上还是在某个寄存器里。优化越激进，位置表达式越复杂，这也是 -O2 下打印变量经常显示 optimized out 的原因。"
      },
      {
        "type": "table",
        "headers": [
          "工具",
          "用途",
          "说明"
        ],
        "rows": [
          [
            "addr2line -e a.out -f -C",
            "地址查文件与行",
            "最快，但不展开内联帧"
          ],
          [
            "llvm-symbolizer",
            "地址查符号与行",
            "能处理内联，推荐"
          ],
          [
            "readelf --debug-dump=decodedline",
            "查看解码后的行号表",
            "核对地址与行号"
          ],
          [
            "objdump -dl",
            "反汇编并混排行号",
            "适合逐条对照"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "排查崩溃栈优先用 llvm-symbolizer",
        "text": "它会把内联帧逐层展开，给出每一层的文件与行号；addr2line 只给最外层位置，遇到内联函数容易误判。两者都依赖同一份调试信息。"
      },
      {
        "type": "p",
        "text": "strip 会删掉 .debug_* 与符号表，二进制显著变小，但崩溃栈只剩模块基址加偏移。发布版通常保留一份独立的调试符号文件，用 build id 关联，既不增大安装包，又能在事后还原现场。"
      },
      {
        "type": "p",
        "text": "调试信息不影响生成代码，却会显著增大目标文件；-g1 只保留最少信息，-g3 会包含宏定义。链接时用 --strip-debug 可以在最终产物上去掉它，但记得把符号文件存档。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：为什么调试信息不放进 PT_LOAD 段"
      },
      {
        "type": "p",
        "text": "调试信息只在开发与事后分析时使用，运行时没有任何代码会读它。把它放在非加载节里，进程映像不会因此变大，页表也不需要为它建立映射；strip 时直接删掉这些节，也不会影响任何地址。调试器读的是磁盘上的文件，不是进程内存。"
      },
      {
        "type": "table",
        "headers": [
          "现象",
          "原因",
          "处理"
        ],
        "rows": [
          [
            "单步跳行",
            "优化重排或合并指令",
            "改用 -O0 -g 复现"
          ],
          [
            "变量显示 optimized out",
            "变量已被优化掉或只在寄存器里",
            "看反汇编或降低优化级别"
          ],
          [
            "栈里只有地址",
            "调试符号被 strip",
            "保留符号文件并用 build id 关联"
          ]
        ]
      }
    ],
    "exercise": {
      "title": "行号程序状态机",
      "brief": "模拟一个简化的 DWARF 行号程序：执行状态机指令，输出生成的行，并按地址反查源码位置。",
      "requirements": [
        "指令流逐行读入，直到文件结束：COPY、ADV n、LINE d、COL d、FILE n、STMT b、END、LOOKUP 0xADDR",
        "初始状态为 address=0、file=1、line=1、column=0、stmt=1",
        "COPY 输出当前状态一行，格式为 0x0000: file=1 line=1 col=0 stmt=1",
        "END 输出带 end 后缀的一行，然后把状态重置为初始值",
        "LOOKUP 在已输出的非 end 行中找地址不超过查询值的最大一行；没有则输出 none",
        "地址统一用四位小写十六进制打印，LOOKUP 的地址可以带 0x 前缀"
      ],
      "starter": "#include <iomanip>\n#include <iostream>\n#include <sstream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Row {\n    long long address = 0;\n    int file = 1;\n    int line = 1;\n    int column = 0;\n    int stmt = 1;\n    bool end = false;\n};\n\nstd::string hexAddress(long long value) {\n    std::ostringstream out;\n    out << \"0x\" << std::hex << std::setw(4) << std::setfill('0') << value;\n    return out.str();\n}\n\n[[maybe_unused]] void printRow(const Row& row) {\n    std::cout << hexAddress(row.address) << \": file=\" << row.file << \" line=\" << row.line\n              << \" col=\" << row.column << \" stmt=\" << row.stmt;\n    if (row.end) std::cout << \" end\";\n    std::cout << '\\n';\n}\n\n}  // namespace\n\nint main() {\n    long long address = 0;\n    int file = 1;\n    int line = 1;\n    int column = 0;\n    int stmt = 1;\n\n    std::vector<Row> rows;\n    std::string op;\n    while (std::cin >> op) {\n        if (op == \"COPY\") {\n            // TODO: 把当前状态追加为一行并打印\n            (void)address;\n        } else if (op == \"ADV\") {\n            long long delta = 0;\n            std::cin >> delta;\n            address += delta;\n        } else if (op == \"LINE\") {\n            int delta = 0;\n            std::cin >> delta;\n            line += delta;\n        } else if (op == \"COL\") {\n            int delta = 0;\n            std::cin >> delta;\n            column += delta;\n        } else if (op == \"FILE\") {\n            std::cin >> file;\n        } else if (op == \"STMT\") {\n            std::cin >> stmt;\n        } else if (op == \"END\") {\n            // TODO: 输出 end 行，然后把状态重置为初始值\n            (void)address;\n            (void)line;\n            (void)column;\n        } else if (op == \"LOOKUP\") {\n            std::string target;\n            std::cin >> target;\n            const long long wanted = std::stoll(target, nullptr, 16);\n            (void)wanted;\n            // TODO: 在已输出的行里找地址不超过目标的最大一行\n            std::cout << \"lookup \" << hexAddress(wanted) << \" -> none\\n\";\n        }\n    }\n    return 0;\n}\n",
      "solution": "#include <iomanip>\n#include <iostream>\n#include <sstream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Row {\n    long long address = 0;\n    int file = 1;\n    int line = 1;\n    int column = 0;\n    int stmt = 1;\n    bool end = false;\n};\n\nstd::string hexAddress(long long value) {\n    std::ostringstream out;\n    out << \"0x\" << std::hex << std::setw(4) << std::setfill('0') << value;\n    return out.str();\n}\n\nvoid printRow(const Row& row) {\n    std::cout << hexAddress(row.address) << \": file=\" << row.file << \" line=\" << row.line\n              << \" col=\" << row.column << \" stmt=\" << row.stmt;\n    if (row.end) std::cout << \" end\";\n    std::cout << '\\n';\n}\n\n}  // namespace\n\nint main() {\n    long long address = 0;\n    int file = 1;\n    int line = 1;\n    int column = 0;\n    int stmt = 1;\n\n    std::vector<Row> rows;\n    std::string op;\n    while (std::cin >> op) {\n        if (op == \"COPY\") {\n            rows.push_back(Row{address, file, line, column, stmt, false});\n            printRow(rows.back());\n        } else if (op == \"ADV\") {\n            long long delta = 0;\n            std::cin >> delta;\n            address += delta;\n        } else if (op == \"LINE\") {\n            int delta = 0;\n            std::cin >> delta;\n            line += delta;\n        } else if (op == \"COL\") {\n            int delta = 0;\n            std::cin >> delta;\n            column += delta;\n        } else if (op == \"FILE\") {\n            std::cin >> file;\n        } else if (op == \"STMT\") {\n            std::cin >> stmt;\n        } else if (op == \"END\") {\n            rows.push_back(Row{address, file, line, column, stmt, true});\n            printRow(rows.back());\n            address = 0;\n            file = 1;\n            line = 1;\n            column = 0;\n            stmt = 1;\n        } else if (op == \"LOOKUP\") {\n            std::string target;\n            std::cin >> target;\n            const long long wanted = std::stoll(target, nullptr, 16);\n            const Row* match = nullptr;\n            for (const Row& row : rows) {\n                if (row.end) continue;\n                if (row.address <= wanted) {\n                    if (match == nullptr || row.address >= match->address) match = &row;\n                }\n            }\n            std::cout << \"lookup \" << hexAddress(wanted) << \" -> \";\n            if (match == nullptr) {\n                std::cout << \"none\\n\";\n            } else {\n                std::cout << \"file=\" << match->file << \" line=\" << match->line << '\\n';\n            }\n        }\n    }\n    return 0;\n}\n",
      "hint": "用 vector 保存已输出的行，LOOKUP 时线性扫描即可。END 之后地址要回到 0，文件回到 1，行回到 1。比较时跳过 end 行，否则查询到段尾会错误命中。",
      "success": "你已经能让地址和源码行互相查证了。下一课转向链接器的账本：符号表与名字改编。",
      "tests": [
        {
          "name": "两行与序列结束",
          "stdin": "COPY\nADV 4\nLINE 9\nCOPY\nADV 6\nLINE 1\nSTMT 0\nEND\n",
          "expected": "0x0000: file=1 line=1 col=0 stmt=1\n0x0004: file=1 line=10 col=0 stmt=1\n0x000a: file=1 line=11 col=0 stmt=0 end\n"
        },
        {
          "name": "同一地址段内的多次查询",
          "stdin": "COPY\nADV 16\nLINE 9\nCOPY\nADV 16\nEND\nLOOKUP 0x0000\nLOOKUP 0x000f\nLOOKUP 0x0010\nLOOKUP 0x0020\nLOOKUP 0x0100\n",
          "expected": "0x0000: file=1 line=1 col=0 stmt=1\n0x0010: file=1 line=10 col=0 stmt=1\n0x0020: file=1 line=10 col=0 stmt=1 end\nlookup 0x0000 -> file=1 line=1\nlookup 0x000f -> file=1 line=1\nlookup 0x0010 -> file=1 line=10\nlookup 0x0020 -> file=1 line=10\nlookup 0x0100 -> file=1 line=10\n"
        },
        {
          "name": "文件、列与 stmt 变化及重置",
          "stdin": "ADV 8\nFILE 2\nCOL 7\nSTMT 0\nCOPY\nADV 8\nLINE 3\nEND\nADV 4\nCOPY\n",
          "expected": "0x0008: file=2 line=1 col=7 stmt=0\n0x0010: file=2 line=4 col=7 stmt=0 end\n0x0004: file=1 line=1 col=0 stmt=1\n"
        },
        {
          "name": "综合：多段序列与穿插查询",
          "stdin": "ADV 0\nCOPY\nADV 10\nLINE 2\nCOPY\nADV 6\nEND\nLOOKUP 0x0010\nLOOKUP 0x0005\nADV 100\nCOPY\n",
          "expected": "0x0000: file=1 line=1 col=0 stmt=1\n0x000a: file=1 line=3 col=0 stmt=1\n0x0010: file=1 line=3 col=0 stmt=1 end\nlookup 0x0010 -> file=1 line=3\nlookup 0x0005 -> file=1 line=1\n0x0064: file=1 line=1 col=0 stmt=1\n"
        },
        {
          "name": "综合：负的行号增量与边界查询",
          "stdin": "COPY\nADV 1\nLINE 1\nCOL 2\nCOPY\nADV 1\nSTMT 1\nFILE 3\nLINE -1\nCOPY\nADV 1\nEND\nLOOKUP 0x0002\nLOOKUP 0x0003\n",
          "expected": "0x0000: file=1 line=1 col=0 stmt=1\n0x0001: file=1 line=2 col=2 stmt=1\n0x0002: file=3 line=1 col=2 stmt=1\n0x0003: file=3 line=1 col=2 stmt=1 end\nlookup 0x0002 -> file=3 line=1\nlookup 0x0003 -> file=3 line=1\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "end_sequence 行的作用是什么？",
        "options": [
          "标记变量作用域结束",
          "标记一段连续代码结束，地址为这段代码之后的第一个地址",
          "表示函数返回值",
          "记录编译单元的名字"
        ],
        "answer": 1,
        "explanation": "end_sequence 是行号程序里的特殊行，用来界定一个序列的范围；它的地址是序列结束后的第一个地址，之后状态机重置。"
      },
      {
        "q": "为什么 -O2 下单步调试会跳行？",
        "options": [
          "调试器有 bug",
          "调试信息被自动删除",
          "优化重排与合并指令，一行源码对应多段不连续地址",
          "编译器不再生成调试信息"
        ],
        "answer": 2,
        "explanation": "优化改变了指令顺序与数量，行号表如实记录优化后的布局，所以单步会在不同地址之间跳动；逐行调试应使用 -O0 -g。"
      }
    ],
    "interview": [
      {
        "q": "为什么调试信息不放进加载段？",
        "a": "运行时没有任何代码读取调试信息，放进 PT_LOAD 只会增大进程映像、浪费页表与内存。调试器直接解析磁盘上的 ELF 文件，按需读取非加载节，所以调试信息可以完全独立于运行时布局。这也让 strip 变得安全：删掉调试节不影响任何地址与重定位。"
      },
      {
        "q": "内联函数的行号表是如何组织的？",
        "a": "每个内联展开都会在 .debug_info 里记录内联链，行号表则为展开后的指令生成对应行。调试器查地址时先找到最内层的内联函数，再沿调用链往上展开，于是同一个地址可能对应多组文件与行号。llvm-symbolizer 会把这些层级全部打印出来。"
      }
    ]
  },
  {
    "id": "elf-symbols",
    "trackId": "systems",
    "chapter": "S05 / 符号表",
    "title": "ELF 符号表与名字改编",
    "subtitle": "C++ 把命名空间和参数类型编进符号名，链接器只认识这串字符。",
    "difficulty": 2,
    "minutes": 22,
    "tags": [
      "ELF",
      "symbol-table",
      "name-mangling",
      "demangle",
      "linker"
    ],
    "objectives": [
      "说清符号表条目里绑定、类型、所属节三段信息的作用",
      "解释 Itanium ABI 名字改编的编码规则：长度前缀加参数类型串",
      "把常见 _Z 名字还原成可读签名，并识别非法编码"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "链接器不读 C++ 源码，它只读符号表。符号表里每条记录包含名字、绑定强度、类型、所属节和值。两个目标文件能否链接成功，取决于同名符号的绑定与定义状态，而不是源码里写了什么。"
      },
      {
        "type": "table",
        "headers": [
          "字段",
          "含义",
          "常见取值"
        ],
        "rows": [
          [
            "st_name",
            "名字在字符串表里的偏移",
            "指向 .strtab"
          ],
          [
            "st_info",
            "绑定与类型",
            "LOCAL、GLOBAL、WEAK 与 FUNC、OBJECT"
          ],
          [
            "st_shndx",
            "所属节下标",
            "数字或 SHN_UNDEF"
          ],
          [
            "st_value",
            "节内偏移或地址",
            "可重定位文件里是偏移"
          ]
        ]
      },
      {
        "type": "p",
        "text": "绑定分 LOCAL、GLOBAL、WEAK。static 函数和匿名命名空间里的实体是 LOCAL，只在本文件可见；普通函数和全局变量是 GLOBAL；模板实例与 inline 函数通常是 WEAK，多个目标文件里的同名副本允许合并成一份。"
      },
      {
        "type": "p",
        "text": "C++ 支持重载和命名空间，同一个名字 add 可能有多个签名，链接器却只认字符串。于是编译器把签名编码进符号名，这套规则叫名字改编。GCC 与 Clang 在 Linux 上使用 Itanium ABI，MSVC 使用另一套规则，所以两边编译的对象文件不能直接混链。"
      },
      {
        "type": "code",
        "title": "还原前后对比",
        "language": "bash",
        "code": "nm main.o\n0000000000000000 T _Z3addii\n                 U puts\n\nnm -C main.o\n0000000000000000 T add(int, int)\n                 U puts"
      },
      {
        "type": "p",
        "text": "Itanium 编码的基本形状是 _Z 加长度前缀的名字再加参数类型串：_Z3addii 里的 3 表示名字占 3 个字符，也就是 add，后面两个 i 表示两个 int 参数。长度前缀让解析器不必猜名字在哪里结束，这也是它能处理任意字符名字的原因。"
      },
      {
        "type": "table",
        "headers": [
          "字母",
          "类型",
          "备注"
        ],
        "rows": [
          [
            "i",
            "int",
            "最常见"
          ],
          [
            "d",
            "double",
            "浮点默认"
          ],
          [
            "c",
            "char",
            "字符"
          ],
          [
            "b",
            "bool",
            "布尔"
          ],
          [
            "f",
            "float",
            "单精度"
          ],
          [
            "l",
            "long",
            "长整型"
          ],
          [
            "s",
            "short",
            "短整型"
          ],
          [
            "v",
            "无参数",
            "只在参数串里单独出现"
          ]
        ]
      },
      {
        "type": "p",
        "text": "嵌套名字用 N 开头、E 结尾，中间是若干个长度前缀组件：_ZN2ns3fooEv 表示 ns::foo()。解析时先循环读长度前缀，直到遇到非数字，再要求一个 E，最后解析参数串。组件少于两个的嵌套形式在真实 ABI 里有别的含义，本课按非法处理。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "extern C 会关闭名字改编",
        "text": "加上 extern C，函数名原样进入符号表，C 代码才能链接。代价是不能重载，也不能把 C++ 的类型安全带到边界之外。给 C 暴露接口时，头文件里必须同时处理 extern C 与调用约定。"
      },
      {
        "type": "p",
        "text": "未定义符号的 st_shndx 是 SHN_UNDEF，值为 0，表示我需要一个定义但现在还没有。链接器最后会把所有未定义符号收集起来，仍找不到就报 undefined reference。注意这和只声明不调用不同：没被引用的声明不会产生未定义符号。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "先还原名字再读链接错误",
        "text": "用 c++filt 或 nm -C 把符号名还原，重点确认参数列表是否一致。很多 undefined reference 是因为声明与定义的 const、引用或命名空间不匹配，还原后一眼就能看出来。"
      },
      {
        "type": "p",
        "text": "符号可见性决定它是否进入动态符号表。-fvisibility=hidden 让默认符号不导出，只保留显式标记的接口，既能减小动态符号表，也能避免符号冲突与符号抢占。共享库应该默认隐藏，只导出稳定 API。"
      },
      {
        "type": "p",
        "text": "改编名字也是 ODR 的实现基础：同名同签名的 inline 函数在所有翻译单元里必须产生相同符号，链接器才能安全合并；签名不同则产生不同符号，不会互相覆盖。"
      },
      {
        "type": "p",
        "text": "调试时看到的调用栈是还原后的名字；发布版如果 strip 掉符号表，栈里就只剩地址。保留一份符号文件，配合 build id，是线上崩溃分析的标准做法。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：为什么不同编译器的改编规则必须统一"
      },
      {
        "type": "p",
        "text": "链接发生在目标文件层面，如果两个编译器对同一个函数生成不同的符号名，链接器就会认为它们是两个函数，最终报未定义或重复定义。Itanium ABI 把名字改编、调用约定、异常处理和对象布局写进同一份规范，Linux 上的 GCC、Clang 与 ICC 才能互相链接。MSVC 自己一套规则，所以跨平台库通常用 extern C 接口隔离。"
      },
      {
        "type": "table",
        "headers": [
          "工具",
          "用途",
          "示例"
        ],
        "rows": [
          [
            "nm -C",
            "列出符号并还原名字",
            "nm -C main.o"
          ],
          [
            "c++filt",
            "单独还原一个名字",
            "c++filt _Z3addii"
          ],
          [
            "readelf -s",
            "查看符号表原始字段",
            "readelf -s main.o"
          ],
          [
            "objdump -t",
            "查看符号与所属节",
            "objdump -t main.o"
          ]
        ]
      }
    ],
    "exercise": {
      "title": "符号表分类与名字还原",
      "brief": "读入若干符号记录，判断定义状态，并把 _Z 开头的名字还原成可读签名。",
      "requirements": [
        "第一行是符号数量 n，随后 n 行依次为 bind type ndx name",
        "bind 取 LOCAL、GLOBAL、WEAK；type 取 FUNC、OBJECT、NOTYPE",
        "ndx 为 U 或 UND 表示未定义，其余视为已定义",
        "名字不以 _Z 开头时原样输出",
        "以 _Z 开头时按规则还原：_Z 加长度前缀名字加参数类型串；嵌套用 N 开头、E 结尾",
        "参数类型字母为 i、d、c、b、f、l、s；单独的 v 表示无参数；无法解析时输出问号",
        "每条输出 name -> 结果 | bind | type | defined 或 undefined，最后输出 summary 行"
      ],
      "starter": "#include <cctype>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\n[[maybe_unused]] std::string builtinType(char code) {\n    switch (code) {\n        case 'i': return \"int\";\n        case 'd': return \"double\";\n        case 'c': return \"char\";\n        case 'b': return \"bool\";\n        case 'f': return \"float\";\n        case 'l': return \"long\";\n        case 's': return \"short\";\n        default: return {};\n    }\n}\n\nstd::string demangle(const std::string& name) {\n    if (name.rfind(\"_Z\", 0) != 0) return name;\n\n    // TODO: 依次解析 _Z、长度前缀、可选的 N...E 嵌套、参数类型串\n    return name;\n}\n\n}  // namespace\n\nint main() {\n    int count = 0;\n    if (!(std::cin >> count)) return 0;\n\n    for (int i = 0; i < count; ++i) {\n        std::string bind;\n        std::string type;\n        std::string index;\n        std::string name;\n        std::cin >> bind >> type >> index >> name;\n\n        // TODO: 根据 index 判断 defined / undefined 并累计\n        std::cout << name << \" -> \" << demangle(name) << \" | \" << bind << \" | \" << type\n                  << \" | defined\\n\";\n    }\n\n    std::cout << \"summary: defined=0 undefined=0\\n\";\n    return 0;\n}\n",
      "solution": "#include <cctype>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstd::string builtinType(char code) {\n    switch (code) {\n        case 'i': return \"int\";\n        case 'd': return \"double\";\n        case 'c': return \"char\";\n        case 'b': return \"bool\";\n        case 'f': return \"float\";\n        case 'l': return \"long\";\n        case 's': return \"short\";\n        default: return {};\n    }\n}\n\nstd::string demangle(const std::string& name) {\n    if (name.rfind(\"_Z\", 0) != 0) return name;\n\n    std::size_t pos = 2;\n    std::vector<std::string> parts;\n\n    if (pos < name.size() && name[pos] == 'N') {\n        ++pos;\n        while (pos < name.size() && std::isdigit(static_cast<unsigned char>(name[pos])) != 0) {\n            int length = 0;\n            while (pos < name.size() && std::isdigit(static_cast<unsigned char>(name[pos])) != 0) {\n                length = length * 10 + (name[pos] - '0');\n                ++pos;\n            }\n            if (length <= 0 || pos + static_cast<std::size_t>(length) > name.size()) return \"?\";\n            parts.push_back(name.substr(pos, static_cast<std::size_t>(length)));\n            pos += static_cast<std::size_t>(length);\n        }\n        if (parts.size() < 2) return \"?\";\n        if (pos >= name.size() || name[pos] != 'E') return \"?\";\n        ++pos;\n    } else {\n        if (pos >= name.size() || std::isdigit(static_cast<unsigned char>(name[pos])) == 0) return \"?\";\n        int length = 0;\n        while (pos < name.size() && std::isdigit(static_cast<unsigned char>(name[pos])) != 0) {\n            length = length * 10 + (name[pos] - '0');\n            ++pos;\n        }\n        if (length <= 0 || pos + static_cast<std::size_t>(length) > name.size()) return \"?\";\n        parts.push_back(name.substr(pos, static_cast<std::size_t>(length)));\n        pos += static_cast<std::size_t>(length);\n    }\n\n    std::vector<std::string> parameters;\n    while (pos < name.size()) {\n        const char code = name[pos];\n        if (code == 'v') {\n            if (!parameters.empty() || pos + 1 != name.size()) return \"?\";\n            ++pos;\n            break;\n        }\n        const std::string type = builtinType(code);\n        if (type.empty()) return \"?\";\n        parameters.push_back(type);\n        ++pos;\n    }\n\n    std::string result;\n    for (std::size_t i = 0; i < parts.size(); ++i) {\n        if (i != 0) result += \"::\";\n        result += parts[i];\n    }\n    result += \"(\";\n    for (std::size_t i = 0; i < parameters.size(); ++i) {\n        if (i != 0) result += \", \";\n        result += parameters[i];\n    }\n    result += \")\";\n    return result;\n}\n\n}  // namespace\n\nint main() {\n    int count = 0;\n    if (!(std::cin >> count)) return 0;\n\n    long long defined = 0;\n    long long undefined = 0;\n\n    for (int i = 0; i < count; ++i) {\n        std::string bind;\n        std::string type;\n        std::string index;\n        std::string name;\n        std::cin >> bind >> type >> index >> name;\n\n        const bool isUndefined = index == \"U\" || index == \"UND\";\n        if (isUndefined) ++undefined;\n        else ++defined;\n\n        std::cout << name << \" -> \" << demangle(name) << \" | \" << bind << \" | \" << type << \" | \"\n                  << (isUndefined ? \"undefined\" : \"defined\") << '\\n';\n    }\n\n    std::cout << \"summary: defined=\" << defined << \" undefined=\" << undefined << '\\n';\n    return 0;\n}\n",
      "hint": "先判断 _Z 前缀，再判断 N 嵌套。长度前缀是十进制数字串，读出长度后直接取对应个数的字符。参数串逐个字母查表，遇到未知字母就返回问号，不要部分输出。",
      "success": "你读懂了链接器的账本。下一课把符号地址真正写回镜像：重定位。",
      "tests": [
        {
          "name": "基本函数与未定义符号",
          "stdin": "4\nGLOBAL FUNC 1 _Z3addii\nGLOBAL FUNC U puts\nLOCAL OBJECT 2 counter\nWEAK FUNC 3 _ZN2ns3fooEv\n",
          "expected": "_Z3addii -> add(int, int) | GLOBAL | FUNC | defined\nputs -> puts | GLOBAL | FUNC | undefined\ncounter -> counter | LOCAL | OBJECT | defined\n_ZN2ns3fooEv -> ns::foo() | WEAK | FUNC | defined\nsummary: defined=3 undefined=1\n"
        },
        {
          "name": "参数类型与非法编码",
          "stdin": "5\nGLOBAL FUNC 1 _Z5mixindb\nGLOBAL FUNC 1 _Z4funch\nGLOBAL FUNC 1 _Z3negx\nLOCAL NOTYPE 4 _Z8overloadv\nWEAK OBJECT U _ZN3lib4dataE\n",
          "expected": "_Z5mixindb -> mixin(double, bool) | GLOBAL | FUNC | defined\n_Z4funch -> ? | GLOBAL | FUNC | defined\n_Z3negx -> ? | GLOBAL | FUNC | defined\n_Z8overloadv -> overload() | LOCAL | NOTYPE | defined\n_ZN3lib4dataE -> lib::data() | WEAK | OBJECT | undefined\nsummary: defined=4 undefined=1\n"
        },
        {
          "name": "嵌套名字与成员函数",
          "stdin": "3\nGLOBAL FUNC 1 _ZN2ui6Widget4drawEii\nGLOBAL FUNC 1 _ZN5graph4Node4drawEii\nLOCAL FUNC 7 _Z6helpercc\n",
          "expected": "_ZN2ui6Widget4drawEii -> ui::Widget::draw(int, int) | GLOBAL | FUNC | defined\n_ZN5graph4Node4drawEii -> graph::Node::draw(int, int) | GLOBAL | FUNC | defined\n_Z6helpercc -> helper(char, char) | LOCAL | FUNC | defined\nsummary: defined=3 undefined=0\n"
        },
        {
          "name": "综合：混合绑定、重载与未定义",
          "stdin": "6\nGLOBAL FUNC 1 _Z3addii\nGLOBAL FUNC 1 _Z3adddd\nWEAK FUNC U _Z7missingv\nLOCAL OBJECT 2 _ZN2ns5valueE\nGLOBAL NOTYPE 3 _Z3runv\nGLOBAL FUNC 1 _ZN1a1b1cEiii\n",
          "expected": "_Z3addii -> add(int, int) | GLOBAL | FUNC | defined\n_Z3adddd -> add(double, double) | GLOBAL | FUNC | defined\n_Z7missingv -> missing() | WEAK | FUNC | undefined\n_ZN2ns5valueE -> ns::value() | LOCAL | OBJECT | defined\n_Z3runv -> run() | GLOBAL | NOTYPE | defined\n_ZN1a1b1cEiii -> a::b::c(int, int, int) | GLOBAL | FUNC | defined\nsummary: defined=5 undefined=1\n"
        },
        {
          "name": "综合：命名空间、非法名与无参函数",
          "stdin": "5\nGLOBAL FUNC 1 _ZN3std6vectorEv\nLOCAL FUNC 1 _Z3negx\nWEAK FUNC U _Z1fv\nGLOBAL OBJECT 2 _ZN4impl6detailE\nGLOBAL FUNC 1 _Z2okb\n",
          "expected": "_ZN3std6vectorEv -> std::vector() | GLOBAL | FUNC | defined\n_Z3negx -> ? | LOCAL | FUNC | defined\n_Z1fv -> f() | WEAK | FUNC | undefined\n_ZN4impl6detailE -> impl::detail() | GLOBAL | OBJECT | defined\n_Z2okb -> ok(bool) | GLOBAL | FUNC | defined\nsummary: defined=4 undefined=1\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "_Z3addii 表示什么签名？",
        "options": [
          "add(int, int)",
          "add 的两个副本",
          "add 返回 int",
          "两个参数都是 double 的 add"
        ],
        "answer": 0,
        "explanation": "3 表示名字长 3 个字符即 add，后面两个 i 各表示一个 int 参数，所以是 add(int, int)。"
      },
      {
        "q": "WEAK 符号的典型来源是什么？",
        "options": [
          "static 函数",
          "模板实例与 inline 函数",
          "未定义引用",
          "函数内的局部变量"
        ],
        "answer": 1,
        "explanation": "模板实例与 inline 函数会在多个翻译单元里产生同名副本，编译器把它们标成 WEAK，允许链接器合并成一份；static 是 LOCAL，未定义引用是 UND。"
      }
    ],
    "interview": [
      {
        "q": "为什么 C++ 不能像 C 一样直接用函数名做符号？",
        "a": "因为 C++ 允许重载，同一个名字可以对应多个签名，链接器只认字符串，无法区分。编译器必须把参数类型、命名空间、const 与引用等信息编码进符号名，才能保证不同签名落到不同符号。这个编码规则由 ABI 规定，跨编译器必须一致。"
      },
      {
        "q": "strip 之后程序还能运行，为什么崩溃栈却不可读？",
        "a": "strip 删除的是符号表与调试节，它们不在加载段里，运行时不需要，所以程序照常运行。崩溃栈的可读性依赖符号名与行号表，这两样被删掉后就只剩地址。解决办法是保留独立的符号文件，用 build id 在事后匹配。"
      }
    ]
  },
  {
    "id": "elf-relocations",
    "trackId": "systems",
    "chapter": "S06 / 重定位计算",
    "title": "重定位落地：把 S+A-P 写回镜像",
    "subtitle": "链接器不生成代码，它只是把占位值改成正确地址，并检查宽度够不够。",
    "difficulty": 3,
    "minutes": 26,
    "tags": [
      "relocation",
      "ELF",
      "linker",
      "truncation",
      "PIE"
    ],
    "objectives": [
      "用 S、A、P 三个量手算 32 位绝对与 PC 相对重定位的结果",
      "解释 PC 相对重定位为什么要在最后减去字段地址",
      "判断 relocation truncated 的触发条件与修复方向"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "编译一个调用外部函数的翻译单元时，编译器并不知道对方最终地址。它先写一个占位值，并在重定位表里留下一条记录：在哪个偏移、用哪种公式、针对哪个符号、加多少。链接器完成布局后逐条回填，这一步叫重定位。"
      },
      {
        "type": "table",
        "headers": [
          "类型",
          "计算公式",
          "典型用途"
        ],
        "rows": [
          [
            "R32",
            "S + A",
            "32 位绝对地址，PIE 下受限"
          ],
          [
            "PC32",
            "S + A - P",
            "同模块内的相对跳转与取址"
          ],
          [
            "PLT32",
            "S + A - P，可经 PLT",
            "调用外部函数"
          ],
          [
            "R64",
            "S + A",
            "64 位绝对地址，如指针表"
          ]
        ]
      },
      {
        "type": "p",
        "text": "S 是符号最终地址，A 是 addend，P 是被改写字段自身的地址。PC 相对重定位要减去 P，因为 x86 的相对寻址以下一条指令为基准；如果字段正好位于指令末尾，addend 通常写成 -4 来抵消这个偏移。"
      },
      {
        "type": "code",
        "title": "在重定位表里看公式",
        "language": "bash",
        "code": "readelf -r main.o\n0000000000000010  0000000b R_X86_64_32     add + 0\n0000000000000014  00000002 R_X86_64_PC32   func - 4\n\nobjdump -dr main.o\n  10: e8 00 00 00 00   call 15 <main+0x15>\n      11: R_X86_64_PLT32 func-0x4"
      },
      {
        "type": "p",
        "text": "addend 有两种来源：RELA 把它显式存在条目里，REL 则把它编码进被改写的字段本身。x86-64 使用 RELA，所以能直接读到 -4；32 位 x86 常用 REL，字段里的旧值就是 addend，这也意味着同一个字段被写两次时结果会叠加，而不是覆盖。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "truncated 说的是宽度，不是符号",
        "text": "relocation truncated to fit 表示算出的值放不进这个字段。把超过 2GB 的地址塞进 32 位字段、在 PIE 下使用绝对地址，都会触发它。正确做法是改用位置无关代码或更宽的重定位，而不是关掉检查。"
      },
      {
        "type": "p",
        "text": "重定位只应该写一次。链接近似于按顺序执行这些记录，如果一个字段被两条记录命中，后写的会覆盖先写的；本课的模型直接覆盖，真实链接器通常会报错或按规则合并。理解这一点，才能解释为什么重复定义有时只表现为某个地址不对。"
      },
      {
        "type": "p",
        "text": "PIE 可执行文件本身也像共享库一样需要重定位，因为加载地址不固定。编译器必须生成位置无关的寻址：访问外部数据走 GOT，调用外部函数走 PLT。代价是多一次访存或跳转，收益是地址空间布局随机化。"
      },
      {
        "type": "table",
        "headers": [
          "步骤",
          "命令",
          "看什么"
        ],
        "rows": [
          [
            "列出重定位",
            "readelf -r main.o",
            "偏移、类型、符号、addend"
          ],
          [
            "对照反汇编",
            "objdump -dr main.o",
            "占位字节与重定位注释"
          ],
          [
            "确认符号",
            "nm -C main.o",
            "符号是否存在、绑定强弱"
          ],
          [
            "确认节地址",
            "readelf -S",
            "P 与 S 分别落在哪个节"
          ]
        ]
      },
      {
        "type": "p",
        "text": "静态链接在链接期完成全部重定位；动态链接把一部分推迟到加载期甚至首次调用。.rela.dyn 由加载器处理，.rela.plt 由延迟绑定处理。调试动态链接问题时，LD_DEBUG=reloc 能看到每一条重定位的落地过程。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "算错时先怀疑 P",
        "text": "怀疑重定位结果不对时，先手算一遍 S + A - P，再和 readelf -r 的偏移对照。多数地址不对其实是 P 取错：P 是字段地址，不是函数入口，也不是节起始。"
      },
      {
        "type": "p",
        "text": "链接脚本、节对齐和基址都会影响 P 与 S。自定义内存布局时，先确认段的虚拟地址，再检查重定位条目的落点是否仍在同一段内，否则会出现跨段跳转或越界写。"
      },
      {
        "type": "p",
        "text": "从重定位还能反推代码模型：小代码模型假设代码与数据都在 2GB 内，可以用 32 位相对寻址；大代码模型需要更长的指令序列。选错模型会直接表现为 truncated。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：PC32 的 addend 为什么常常是 -4"
      },
      {
        "type": "p",
        "text": "x86 的相对寻址以当前指令的下一条指令为基准，而重定位字段往往位于指令末尾。P 指向字段本身，CPU 用的基准是 P 加字段宽度，也就是 P+4。汇编器把 -4 写进 addend，链接器算出 S + A - P 后，正好等于 S 减去字段末尾地址。于是同一条公式既能描述字段在指令中间的情况，也能描述字段在末尾的情况。"
      },
      {
        "type": "table",
        "headers": [
          "错误信息",
          "根因",
          "处理"
        ],
        "rows": [
          [
            "undefined reference",
            "符号没有定义或没参与链接",
            "检查实现、链接顺序与命名空间"
          ],
          [
            "relocation truncated",
            "结果超出字段宽度",
            "改用 PIC 或更宽的重定位"
          ],
          [
            "symbol lookup error",
            "动态库缺失或版本不匹配",
            "检查运行库路径与符号版本"
          ]
        ]
      }
    ],
    "exercise": {
      "title": "重定位应用器",
      "brief": "读入镜像单元、符号表和重定位条目，逐条计算并写回，输出失败原因与最终镜像。",
      "requirements": [
        "第一段：单元数 c，随后 c 行 addr value，地址与取值都是十进制",
        "第二段：符号数 s，随后 s 行 name value",
        "第三段：重定位数 r，随后 r 行 addr type symbol addend",
        "R32 计算 S 加 A；PC32 与 PLT32 计算 S 加 A 减 P，其中 P 为该条目的 addr",
        "结果超出 int32 范围时输出 truncated 且不写回；符号不存在或目标地址不在镜像中输出 missing",
        "类型不是 R32、PC32、PLT32 时输出 unknown",
        "每条输出 addr type = value 或失败原因，最后输出 patched、failed 与全部单元的 addr: value"
      ],
      "starter": "#include <cstdint>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Cell {\n    long long address = 0;\n    long long value = 0;\n};\n\n}  // namespace\n\nint main() {\n    int cellCount = 0;\n    if (!(std::cin >> cellCount)) return 0;\n\n    std::vector<Cell> cells(cellCount);\n    for (Cell& cell : cells) std::cin >> cell.address >> cell.value;\n\n    int symbolCount = 0;\n    if (!(std::cin >> symbolCount)) return 0;\n    std::map<std::string, long long> symbols;\n    for (int i = 0; i < symbolCount; ++i) {\n        std::string name;\n        long long value = 0;\n        std::cin >> name >> value;\n        symbols[name] = value;\n    }\n\n    int relocationCount = 0;\n    if (!(std::cin >> relocationCount)) return 0;\n\n    long long patched = 0;\n    long long failed = 0;\n\n    for (int i = 0; i < relocationCount; ++i) {\n        long long address = 0;\n        long long addend = 0;\n        std::string type;\n        std::string symbol;\n        std::cin >> address >> type >> symbol >> addend;\n\n        const auto it = symbols.find(symbol);\n        if (it == symbols.end()) {\n            std::cout << address << ' ' << type << \" missing\\n\";\n            ++failed;\n            continue;\n        }\n\n        // TODO: 按 R32 = S + A、PC32/PLT32 = S + A - P 算出结果\n        long long value = 0;\n\n        // TODO: 结果超出 int32 范围时记为 truncated，不要写入\n        (void)value;\n\n        std::cout << address << ' ' << type << \" truncated\\n\";\n        ++failed;\n    }\n\n    std::cout << \"patched: \" << patched << '\\n';\n    std::cout << \"failed: \" << failed << '\\n';\n    for (const Cell& cell : cells) std::cout << cell.address << \": \" << cell.value << '\\n';\n    return 0;\n}\n",
      "solution": "#include <cstdint>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Cell {\n    long long address = 0;\n    long long value = 0;\n};\n\n}  // namespace\n\nint main() {\n    int cellCount = 0;\n    if (!(std::cin >> cellCount)) return 0;\n\n    std::vector<Cell> cells(cellCount);\n    for (Cell& cell : cells) std::cin >> cell.address >> cell.value;\n\n    int symbolCount = 0;\n    if (!(std::cin >> symbolCount)) return 0;\n    std::map<std::string, long long> symbols;\n    for (int i = 0; i < symbolCount; ++i) {\n        std::string name;\n        long long value = 0;\n        std::cin >> name >> value;\n        symbols[name] = value;\n    }\n\n    int relocationCount = 0;\n    if (!(std::cin >> relocationCount)) return 0;\n\n    long long patched = 0;\n    long long failed = 0;\n\n    for (int i = 0; i < relocationCount; ++i) {\n        long long address = 0;\n        long long addend = 0;\n        std::string type;\n        std::string symbol;\n        std::cin >> address >> type >> symbol >> addend;\n\n        const auto it = symbols.find(symbol);\n        if (it == symbols.end()) {\n            std::cout << address << ' ' << type << \" missing\\n\";\n            ++failed;\n            continue;\n        }\n\n        long long value = 0;\n        if (type == \"R32\") {\n            value = it->second + addend;\n        } else if (type == \"PC32\" || type == \"PLT32\") {\n            value = it->second + addend - address;\n        } else {\n            std::cout << address << ' ' << type << \" unknown\\n\";\n            ++failed;\n            continue;\n        }\n\n        if (value < INT32_MIN || value > INT32_MAX) {\n            std::cout << address << ' ' << type << \" truncated\\n\";\n            ++failed;\n            continue;\n        }\n\n        bool found = false;\n        for (Cell& cell : cells) {\n            if (cell.address == address) {\n                cell.value = value;\n                found = true;\n                break;\n            }\n        }\n        if (!found) {\n            std::cout << address << ' ' << type << \" missing\\n\";\n            ++failed;\n            continue;\n        }\n\n        std::cout << address << ' ' << type << \" = \" << value << '\\n';\n        ++patched;\n    }\n\n    std::cout << \"patched: \" << patched << '\\n';\n    std::cout << \"failed: \" << failed << '\\n';\n    for (const Cell& cell : cells) std::cout << cell.address << \": \" << cell.value << '\\n';\n    return 0;\n}\n",
      "hint": "用 long long 做中间计算，最后再和 INT32_MIN、INT32_MAX 比较，不要用 int 直接算，否则溢出发生在判断之前。写回时按地址找单元，找不到就是 missing。",
      "success": "你完成了链接器最核心的一次计算。把这六课串起来，就是从源码到可执行文件的一条完整链路。",
      "tests": [
        {
          "name": "绝对与相对重定位",
          "stdin": "2\n4096 0\n4100 0\n2\nadd 8192\nmain 4096\n3\n4096 R32 add 0\n4100 PC32 add 0\n4100 PLT32 main -4\n",
          "expected": "4096 R32 = 8192\n4100 PC32 = 4092\n4100 PLT32 = -8\npatched: 3\nfailed: 0\n4096: 8192\n4100: -8\n"
        },
        {
          "name": "重复写入与 addend",
          "stdin": "3\n4096 0\n4100 0\n4104 0\n2\ndata 4200\nfunc 4096\n4\n4096 R32 data 8\n4096 R32 data 16\n4100 PC32 func 4\n4104 PC32 func 0\n",
          "expected": "4096 R32 = 4208\n4096 R32 = 4216\n4100 PC32 = 0\n4104 PC32 = -8\npatched: 4\nfailed: 0\n4096: 4216\n4100: 0\n4104: -8\n"
        },
        {
          "name": "32 位截断",
          "stdin": "2\n4096 0\n4100 0\n2\nfar 2147483647\nnear 100\n3\n4096 R32 far 1\n4100 PC32 far 0\n4100 PC32 near -100\n",
          "expected": "4096 R32 truncated\n4100 PC32 = 2147479547\n4100 PC32 = -4100\npatched: 2\nfailed: 1\n4096: 0\n4100: -4100\n"
        },
        {
          "name": "综合：缺符号、未知类型与截断",
          "stdin": "3\n4096 0\n4100 0\n4104 0\n3\na 4096\nb 4100\nc 5000\n6\n4096 R32 a 0\n4096 R32 z 0\n4100 R64 a 0\n4100 PC32 c 0\n4104 PLT32 b -4\n4104 PC32 b -2147483648\n",
          "expected": "4096 R32 = 4096\n4096 R32 missing\n4100 R64 unknown\n4100 PC32 = 900\n4104 PLT32 = -8\n4104 PC32 truncated\npatched: 3\nfailed: 3\n4096: 4096\n4100: 900\n4104: -8\n"
        },
        {
          "name": "综合：多条目混合写回",
          "stdin": "4\n8192 0\n8196 0\n8200 0\n8204 0\n2\ng 8192\nh 12288\n7\n8192 PC32 g -4\n8196 R32 h 12\n8204 R32 g 100\n8200 PC32 h 0\n8250 R32 g 0\n8204 PLT32 h -8\n8196 R32 g 8\n",
          "expected": "8192 PC32 = -4\n8196 R32 = 12300\n8204 R32 = 8292\n8200 PC32 = 4088\n8250 R32 missing\n8204 PLT32 = 4076\n8196 R32 = 8200\npatched: 6\nfailed: 1\n8192: -4\n8196: 8200\n8200: 4088\n8204: 4076\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "PC32 的 addend 经常写成 -4，原因是什么？",
        "options": [
          "为了让地址按 4 字节对齐",
          "因为 CPU 以字段末尾为相对寻址基准",
          "因为符号地址需要整体减 4",
          "为了兼容 32 位系统"
        ],
        "answer": 1,
        "explanation": "P 指向字段本身，而相对寻址以字段末尾为基准，差 4 个字节；addend 写 -4 正好抵消，使公式与 CPU 语义一致。"
      },
      {
        "q": "relocation truncated to fit 的根因是什么？",
        "options": [
          "符号未定义",
          "重定位结果超出字段宽度",
          "段权限不足",
          "addend 写错符号"
        ],
        "answer": 1,
        "explanation": "它表示算出的值放不进目标字段，例如把超过 2GB 的偏移塞进 32 位字段；符号是否存在是另一类错误。"
      }
    ],
    "interview": [
      {
        "q": "为什么动态库里的函数调用通常要走 PLT？",
        "a": "因为函数地址在加载时才确定，代码段又不能被改写，不能直接把地址钉进指令。PLT 在数据段放一张跳转表，首次调用时由动态链接器填入真实地址，之后跳转只是一条间接跳转。这样代码保持位置无关，且同一份库可以被多个进程共享。"
      },
      {
        "q": "PIE 与 -fPIC 是什么关系？",
        "a": "-fPIC 让编译器生成位置无关代码，可以放进任意地址的共享库；PIE 是把同样的机制用于可执行文件，让主程序也随机加载。链接 PIE 需要 -pie，而 -fPIC 决定编译出的目标文件是否使用 GOT 与 PC 相对寻址。两者不配套时，常见结果是重定位截断或加载失败。"
      }
    ]
  }
];
