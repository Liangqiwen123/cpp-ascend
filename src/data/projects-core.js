// Native Atlas · Core 模块级综合项目
// 三个项目分别对应 core-language / core-data / core-engineering，均为纯 C++20、
// 确定性 stdin/stdout 程序，不依赖外部库与文件系统。

export const PROJECTS_CORE = [
  {
    id: "project-core-language",
    moduleId: "core-language",
    trackId: "core",
    title: "表达式解释器：从词法到求值",
    subtitle: "把一行算式变成 Token、语法结构与变量表上的确定结果",
    minutes: 65,
    difficulty: 4,
    tags: ["词法分析", "递归下降", "运算符优先级", "变量环境", "错误恢复"],
    objectives: [
      "能把一行源码切成数字、标识符、运算符与括号，并对非法字符给出可读错误",
      "能写出按优先级分层的递归下降解析器，让 2 + 3 * 4 与 (2 + 3) * 4 得到不同结果",
      "能用 std::map 维护变量表，支持定义、覆盖、读取与删除，并让未知变量变成可恢复错误",
      "能让单行错误不影响后续语句，用统一的 error: 前缀输出原因并继续 REPL 循环",
    ],
    overview: [
      "这个项目把「语言基础」模块里分散的知识点接成一条完整链路：字符串进来，先被切成 Token，再按优先级组织成表达式结构，最后在变量环境里求值。",
      "词法阶段要处理空白、数字、标识符与单字符运算符；任何不认识的字符都必须变成一条错误，而不是让程序崩溃或静默跳过。",
      "语法阶段用递归下降实现四层优先级：比较、加减、乘除取模、一元正负；括号在最深的一层被接住，负责改变结合顺序。",
      "求值阶段需要一张 std::map 保存变量：let 写入，print 读取，vars 按字典序展示，del 删除并同步报错。",
      "工程上最重要的是错误恢复：除零、缺右括号、多余 token、未知命令都只影响当前行，REPL 继续读下一行，这样解释器才敢用于真实输入。",
    ],
    exercise: {
      title: "手写一个可恢复错误的表达式解释器",
      brief:
        "实现一个按行读取的迷你解释器。每行是一条语句：let 定义或覆盖变量并打印结果，print 求值输出，vars 按字典序列出全部变量，del 删除变量，tokens 打印词法切分结果。表达式支持整数、变量、括号、一元正负，以及 ==、<、> 与 +、-、*、/、% 六级运算，除法与取模遵循 C++ 整数语义。任何词法或语法错误都输出 error: 原因 并继续处理下一行，不能让一次输入错误终止整个会话；除零、缺右括号、多余 token 都算错误。建议先写出 Token 结构，再逐层实现解析与错误恢复，最后用 tokens 命令检查词法结果。",
      requirements: [
        "按行读取语句，忽略空行与以 # 开头的注释；行尾分号可有可无",
        "表达式优先级从低到高为 == < >、+ -、* / %、一元 + -，括号可以改变结合顺序",
        "let 写入或覆盖变量并输出 name = value；变量名以字母或下划线开头，只含字母、数字、下划线",
        "print 输出求值结果；引用未定义变量输出 error: unknown variable 'name'",
        "除数为 0 输出 error: division by zero，并且不修改任何变量",
        "语法错误输出 error: unexpected token 'x'、error: expected ')' 或 error: unexpected end of expression 之一，然后继续下一行",
        "vars 按变量名字典序输出 name = value，空表输出 (empty)；del 删除变量输出 deleted name，变量不存在则报错",
        "tokens 按 lparen、num(3)、ident(x)、op(+) 的格式输出切分结果，便于检查词法阶段",
      ],
      starter:
        "// 脚手架：词法分析已就绪，解析与求值留给你补全。\n" +
        "#include <cctype>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <map>\n" +
        "#include <string>\n" +
        "#include <string_view>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "enum class Kind { Number, Ident, Op, LParen, RParen, End };\n" +
        "\n" +
        "struct Token {\n" +
        "    Kind kind = Kind::End;\n" +
        "    std::string text;\n" +
        "    long long number = 0;\n" +
        "};\n" +
        "\n" +
        "std::string trim(std::string_view input) {\n" +
        "    std::size_t begin = 0;\n" +
        "    std::size_t end = input.size();\n" +
        "    while (begin < end && std::isspace(static_cast<unsigned char>(input[begin])) != 0) ++begin;\n" +
        "    while (end > begin && std::isspace(static_cast<unsigned char>(input[end - 1])) != 0) --end;\n" +
        "    return std::string(input.substr(begin, end - begin));\n" +
        "}\n" +
        "\n" +
        "bool tokenize(const std::string& line, std::vector<Token>& out, std::string& error) {\n" +
        "    out.clear();\n" +
        "    std::size_t i = 0;\n" +
        "    while (i < line.size()) {\n" +
        "        const char c = line[i];\n" +
        "        if (std::isspace(static_cast<unsigned char>(c)) != 0) {\n" +
        "            ++i;\n" +
        "        } else if (std::isdigit(static_cast<unsigned char>(c)) != 0) {\n" +
        "            const std::size_t start = i;\n" +
        "            while (i < line.size() && std::isdigit(static_cast<unsigned char>(line[i])) != 0) ++i;\n" +
        "            out.push_back({Kind::Number, line.substr(start, i - start), 0});\n" +
        "        } else if (std::isalpha(static_cast<unsigned char>(c)) != 0 || c == '_') {\n" +
        "            const std::size_t start = i;\n" +
        "            while (i < line.size() &&\n" +
        "                   (std::isalnum(static_cast<unsigned char>(line[i])) != 0 || line[i] == '_')) {\n" +
        "                ++i;\n" +
        "            }\n" +
        "            out.push_back({Kind::Ident, line.substr(start, i - start), 0});\n" +
        "        } else if (c == '+' || c == '-' || c == '*' || c == '/' || c == '%' || c == '<' ||\n" +
        "                   c == '>') {\n" +
        "            out.push_back({Kind::Op, std::string(1, c), 0});\n" +
        "            ++i;\n" +
        "        } else if (c == '(' || c == ')') {\n" +
        "            out.push_back({c == '(' ? Kind::LParen : Kind::RParen, std::string(1, c), 0});\n" +
        "            ++i;\n" +
        "        } else {\n" +
        "            error = std::string(\"invalid character '\") + c + \"'\";\n" +
        "            return false;\n" +
        "        }\n" +
        "    }\n" +
        "    out.push_back({Kind::End, \"<end>\", 0});\n" +
        "    return true;\n" +
        "}\n" +
        "\n" +
        "// TODO: 用递归下降实现解析器，优先级从低到高：\n" +
        "//   比较（== < >） -> 加减 -> 乘除取模 -> 一元正负 -> 数字/变量/括号\n" +
        "// 每个函数返回 bool，失败时把原因写进 error；除数为 0 报 \"division by zero\"。\n" +
        "bool evaluate(const std::string& source, const std::map<std::string, long long>& variables,\n" +
        "              long long& value, std::string& error) {\n" +
        "    std::vector<Token> tokens;\n" +
        "    if (!tokenize(source, tokens, error)) return false;\n" +
        "    (void)variables;\n" +
        "    (void)value;\n" +
        "    error = \"evaluator not implemented\";\n" +
        "    return false;\n" +
        "}\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    std::map<std::string, long long> variables;\n" +
        "    std::string raw;\n" +
        "    while (std::getline(std::cin, raw)) {\n" +
        "        std::string line = trim(raw);\n" +
        "        if (line.empty() || line.front() == '#') continue;\n" +
        "        if (line.back() == ';') line = trim(std::string_view(line).substr(0, line.size() - 1));\n" +
        "        if (line.empty()) continue;\n" +
        "\n" +
        "        std::size_t nameEnd = 0;\n" +
        "        while (nameEnd < line.size() &&\n" +
        "               std::isalpha(static_cast<unsigned char>(line[nameEnd])) != 0) {\n" +
        "            ++nameEnd;\n" +
        "        }\n" +
        "        const std::string command = line.substr(0, nameEnd);\n" +
        "        const std::string rest = trim(std::string_view(line).substr(nameEnd));\n" +
        "\n" +
        "        if (command == \"vars\") {\n" +
        "            if (variables.empty()) std::cout << \"(empty)\\n\";\n" +
        "            for (const auto& [name, value] : variables) {\n" +
        "                std::cout << name << \" = \" << value << '\\n';\n" +
        "            }\n" +
        "        } else if (command == \"let\") {\n" +
        "            // TODO: 读出变量名、校验 '='，求值后写入 variables 并输出 \"name = value\"\n" +
        "            std::cout << \"error: let not implemented\\n\";\n" +
        "        } else if (command == \"print\") {\n" +
        "            long long value = 0;\n" +
        "            std::string error;\n" +
        "            if (!evaluate(rest, variables, value, error)) {\n" +
        "                std::cout << \"error: \" << error << '\\n';\n" +
        "            } else {\n" +
        "                std::cout << value << '\\n';\n" +
        "            }\n" +
        "        } else if (command == \"del\") {\n" +
        "            // TODO: 变量不存在时报 \"unknown variable 'name'\"，否则删除并输出 \"deleted name\"\n" +
        "        } else if (command == \"tokens\") {\n" +
        "            std::vector<Token> tokens;\n" +
        "            std::string error;\n" +
        "            if (!tokenize(rest, tokens, error)) {\n" +
        "                std::cout << \"error: \" << error << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            // TODO: 按 lparen / num(3) / ident(x) / op(+) 的格式输出，而不是原始枚举值\n" +
        "            for (const Token& token : tokens) {\n" +
        "                if (token.kind == Kind::End) break;\n" +
        "                std::cout << token.text << ' ';\n" +
        "            }\n" +
        "            std::cout << '\\n';\n" +
        "        } else {\n" +
        "            std::cout << \"error: unknown command '\" << command << \"'\\n\";\n" +
        "        }\n" +
        "    }\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "// 迷你表达式解释器：词法分析 → 优先级爬升 → 求值 → 变量表\n" +
        "#include <cctype>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <map>\n" +
        "#include <string>\n" +
        "#include <string_view>\n" +
        "#include <vector>\n" +
        "namespace {\n" +
        "enum class Kind { Number, Ident, Op, LParen, RParen, End };\n" +
        "struct Token { Kind kind = Kind::End; std::string text; long long number = 0; };\n" +
        "std::string trim(std::string_view input) {\n" +
        "    std::size_t begin = 0;\n" +
        "    std::size_t end = input.size();\n" +
        "    while (begin < end && std::isspace(static_cast<unsigned char>(input[begin])) != 0) ++begin;\n" +
        "    while (end > begin && std::isspace(static_cast<unsigned char>(input[end - 1])) != 0) --end;\n" +
        "    return std::string(input.substr(begin, end - begin));\n" +
        "}\n" +
        "bool isIdentStart(char c) { return std::isalpha(static_cast<unsigned char>(c)) != 0 || c == '_'; }\n" +
        "bool isIdentChar(char c) { return std::isalnum(static_cast<unsigned char>(c)) != 0 || c == '_'; }\n" +
        "// 词法：把一行源码切成 Token 序列，失败时给出可读原因。\n" +
        "bool tokenize(const std::string& line, std::vector<Token>& out, std::string& error) {\n" +
        "    out.clear();\n" +
        "    std::size_t i = 0;\n" +
        "    while (i < line.size()) {\n" +
        "        const char c = line[i];\n" +
        "        if (std::isspace(static_cast<unsigned char>(c)) != 0) {\n" +
        "            ++i;\n" +
        "        } else if (std::isdigit(static_cast<unsigned char>(c)) != 0) {\n" +
        "            const std::size_t start = i;\n" +
        "            while (i < line.size() && std::isdigit(static_cast<unsigned char>(line[i])) != 0) ++i;\n" +
        "            long long value = 0;\n" +
        "            for (std::size_t k = start; k < i; ++k) value = value * 10 + (line[k] - '0');\n" +
        "            out.push_back({Kind::Number, line.substr(start, i - start), value});\n" +
        "        } else if (isIdentStart(c)) {\n" +
        "            const std::size_t start = i;\n" +
        "            while (i < line.size() && isIdentChar(line[i])) ++i;\n" +
        "            out.push_back({Kind::Ident, line.substr(start, i - start), 0});\n" +
        "        } else if (c == '=' && i + 1 < line.size() && line[i + 1] == '=') {\n" +
        "            out.push_back({Kind::Op, \"==\", 0});\n" +
        "            i += 2;\n" +
        "        } else if (std::string_view(\"+-*/%<>\").find(c) != std::string_view::npos) {\n" +
        "            out.push_back({Kind::Op, std::string(1, c), 0});\n" +
        "            ++i;\n" +
        "        } else if (c == '(' || c == ')') {\n" +
        "            out.push_back({c == '(' ? Kind::LParen : Kind::RParen, std::string(1, c), 0});\n" +
        "            ++i;\n" +
        "        } else {\n" +
        "            error = std::string(\"invalid character '\") + c + \"'\";\n" +
        "            return false;\n" +
        "        }\n" +
        "    }\n" +
        "    out.push_back({Kind::End, \"<end>\", 0});\n" +
        "    return true;\n" +
        "}\n" +
        "int precedence(const std::string& op) {\n" +
        "    if (op == \"==\" || op == \"<\" || op == \">\") return 1;\n" +
        "    if (op == \"+\" || op == \"-\") return 2;\n" +
        "    if (op == \"*\" || op == \"/\" || op == \"%\") return 3;\n" +
        "    return 0;\n" +
        "}\n" +
        "// 递归下降 + 优先级爬升：每层只消费不低于当前优先级的运算符。\n" +
        "class Parser {\n" +
        "public:\n" +
        "    Parser(const std::vector<Token>& tokens, const std::map<std::string, long long>& variables)\n" +
        "        : tokens_(tokens), variables_(variables) {}\n" +
        "    bool run(long long& value) {\n" +
        "        if (!parseBinary(value, 1)) return false;\n" +
        "        if (peek().kind != Kind::End) return fail(\"unexpected token '\" + peek().text + \"'\");\n" +
        "        return true;\n" +
        "    }\n" +
        "    const std::string& error() const { return error_; }\n" +
        "private:\n" +
        "    const Token& peek() const { return tokens_[pos_]; }\n" +
        "\n" +
        "    bool fail(const std::string& message) {\n" +
        "        if (error_.empty()) error_ = message;\n" +
        "        return false;\n" +
        "    }\n" +
        "\n" +
        "    bool parseBinary(long long& value, int minPrecedence) {\n" +
        "        if (!parseUnary(value)) return false;\n" +
        "        while (peek().kind == Kind::Op && precedence(peek().text) >= minPrecedence) {\n" +
        "            const std::string op = tokens_[pos_++].text;\n" +
        "            long long rhs = 0;\n" +
        "            if (!parseBinary(rhs, precedence(op) + 1)) return false;\n" +
        "            if (op == \"==\") value = (value == rhs) ? 1 : 0;\n" +
        "            else if (op == \"<\") value = (value < rhs) ? 1 : 0;\n" +
        "            else if (op == \">\") value = (value > rhs) ? 1 : 0;\n" +
        "            else if ((op == \"/\" || op == \"%\") && rhs == 0) return fail(\"division by zero\");\n" +
        "            else if (op == \"+\") value += rhs;\n" +
        "            else if (op == \"-\") value -= rhs;\n" +
        "            else if (op == \"*\") value *= rhs;\n" +
        "            else if (op == \"/\") value /= rhs;\n" +
        "            else value %= rhs;\n" +
        "        }\n" +
        "        return true;\n" +
        "    }\n" +
        "\n" +
        "    bool parseUnary(long long& value) {\n" +
        "        if (peek().kind == Kind::Op && (peek().text == \"-\" || peek().text == \"+\")) {\n" +
        "            const bool negative = tokens_[pos_++].text == \"-\";\n" +
        "            long long operand = 0;\n" +
        "            if (!parseUnary(operand)) return false;\n" +
        "            value = negative ? -operand : operand;\n" +
        "            return true;\n" +
        "        }\n" +
        "        return parsePrimary(value);\n" +
        "    }\n" +
        "\n" +
        "    bool parsePrimary(long long& value) {\n" +
        "        const Token& token = peek();\n" +
        "        if (token.kind == Kind::Number) { value = token.number; ++pos_; return true; }\n" +
        "        if (token.kind == Kind::Ident) {\n" +
        "            const auto it = variables_.find(token.text);\n" +
        "            if (it == variables_.end()) return fail(\"unknown variable '\" + token.text + \"'\");\n" +
        "            value = it->second;\n" +
        "            ++pos_;\n" +
        "            return true;\n" +
        "        }\n" +
        "        if (token.kind == Kind::LParen) {\n" +
        "            ++pos_;\n" +
        "            if (!parseBinary(value, 1)) return false;\n" +
        "            if (peek().kind != Kind::RParen) return fail(\"expected ')'\");\n" +
        "            ++pos_;\n" +
        "            return true;\n" +
        "        }\n" +
        "        if (token.kind == Kind::End) return fail(\"unexpected end of expression\");\n" +
        "        return fail(\"unexpected token '\" + token.text + \"'\");\n" +
        "    }\n" +
        "\n" +
        "    const std::vector<Token>& tokens_;\n" +
        "    const std::map<std::string, long long>& variables_;\n" +
        "    std::size_t pos_ = 0;\n" +
        "    std::string error_;\n" +
        "};\n" +
        "\n" +
        "std::string describe(const Token& token) {\n" +
        "    if (token.kind == Kind::Number) return \"num(\" + token.text + \")\";\n" +
        "    if (token.kind == Kind::Ident) return \"ident(\" + token.text + \")\";\n" +
        "    if (token.kind == Kind::Op) return \"op(\" + token.text + \")\";\n" +
        "    if (token.kind == Kind::LParen) return \"lparen\";\n" +
        "    if (token.kind == Kind::RParen) return \"rparen\";\n" +
        "    return \"end\";\n" +
        "}\n" +
        "\n" +
        "// 读取一个标识符，跳过前导空格，返回剩余文本。\n" +
        "bool readName(const std::string& source, std::string& name, std::string& rest) {\n" +
        "    std::size_t i = 0;\n" +
        "    while (i < source.size() && source[i] == ' ') ++i;\n" +
        "    if (i >= source.size() || !isIdentStart(source[i])) return false;\n" +
        "    const std::size_t start = i;\n" +
        "    while (i < source.size() && isIdentChar(source[i])) ++i;\n" +
        "    name = source.substr(start, i - start);\n" +
        "    while (i < source.size() && source[i] == ' ') ++i;\n" +
        "    rest = source.substr(i);\n" +
        "    return true;\n" +
        "}\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    std::map<std::string, long long> variables;\n" +
        "    std::string raw;\n" +
        "    while (std::getline(std::cin, raw)) {\n" +
        "        std::string line = trim(raw);\n" +
        "        if (line.empty() || line.front() == '#') continue;\n" +
        "        if (line.back() == ';') line = trim(std::string_view(line).substr(0, line.size() - 1));\n" +
        "        if (line.empty()) continue;\n" +
        "\n" +
        "        std::size_t nameEnd = 0;\n" +
        "        while (nameEnd < line.size() &&\n" +
        "               std::isalpha(static_cast<unsigned char>(line[nameEnd])) != 0) {\n" +
        "            ++nameEnd;\n" +
        "        }\n" +
        "        const std::string command = line.substr(0, nameEnd);\n" +
        "        const std::string rest = trim(std::string_view(line).substr(nameEnd));\n" +
        "\n" +
        "        if (command == \"vars\") {\n" +
        "            if (variables.empty()) std::cout << \"(empty)\\n\";\n" +
        "            for (const auto& [name, value] : variables) {\n" +
        "                std::cout << name << \" = \" << value << '\\n';\n" +
        "            }\n" +
        "        } else if (command == \"let\") {\n" +
        "            std::string name;\n" +
        "            std::string tail;\n" +
        "            if (!readName(rest, name, tail)) {\n" +
        "                std::cout << \"error: name expected\\n\";\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (tail.empty() || tail.front() != '=') {\n" +
        "                std::cout << \"error: expected '='\\n\";\n" +
        "                continue;\n" +
        "            }\n" +
        "            std::vector<Token> tokens;\n" +
        "            std::string error;\n" +
        "            if (!tokenize(trim(tail.substr(1)), tokens, error)) {\n" +
        "                std::cout << \"error: \" << error << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            Parser parser(tokens, variables);\n" +
        "            long long value = 0;\n" +
        "            if (!parser.run(value)) {\n" +
        "                std::cout << \"error: \" << parser.error() << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            variables[name] = value;\n" +
        "            std::cout << name << \" = \" << value << '\\n';\n" +
        "        } else if (command == \"del\") {\n" +
        "            std::string name;\n" +
        "            std::string tail;\n" +
        "            if (!readName(rest, name, tail) || !tail.empty()) {\n" +
        "                std::cout << \"error: name expected\\n\";\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (variables.erase(name) == 0) {\n" +
        "                std::cout << \"error: unknown variable '\" << name << \"'\\n\";\n" +
        "            } else {\n" +
        "                std::cout << \"deleted \" << name << '\\n';\n" +
        "            }\n" +
        "        } else if (command == \"print\" || command == \"tokens\") {\n" +
        "            std::vector<Token> tokens;\n" +
        "            std::string error;\n" +
        "            if (!tokenize(rest, tokens, error)) {\n" +
        "                std::cout << \"error: \" << error << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (command == \"print\") {\n" +
        "                long long value = 0;\n" +
        "                Parser parser(tokens, variables);\n" +
        "                if (!parser.run(value)) {\n" +
        "                    std::cout << \"error: \" << parser.error() << '\\n';\n" +
        "                    continue;\n" +
        "                }\n" +
        "                std::cout << value << '\\n';\n" +
        "            } else {\n" +
        "                bool first = true;\n" +
        "                for (const Token& token : tokens) {\n" +
        "                    if (token.kind == Kind::End) break;\n" +
        "                    std::cout << (first ? \"\" : \" \") << describe(token);\n" +
        "                    first = false;\n" +
        "                }\n" +
        "                std::cout << '\\n';\n" +
        "            }\n" +
        "        } else {\n" +
        "            std::cout << \"error: unknown command '\" << command << \"'\\n\";\n" +
        "        }\n" +
        "    }\n" +
        "    return 0;\n" +
        "}\n",
      hint: "先把 Token 与 tokenize 用起来：数字解析成长整数，字母开头收进标识符。解析器按优先级拆成五个函数，每个函数只处理自己那一层，失败时把原因写进 error 并向上返回 false。注意 let 要先找到等号再对右侧整体求值，而 print 必须在解析结束后检查是否还有剩余 token，否则 1 2 会被悄悄当成 1。",
      success: "你写出的不再是一道算术题，而是一条从字符流到求值结果的完整链路；这条链路正是编译器、配置语言与规则引擎的共同骨架。",
      tests: [
        {
          name: "优先级与括号",
          stdin: "print 2 + 3 * 4\nprint (2 + 3) * 4\nprint 100 / 7\nprint 100 % 7\nprint -2 * 3 + 1\nprint 9 % 4 * 2\n",
          expected: "14\n20\n14\n2\n-5\n2\n",
        },
        {
          name: "变量赋值与删除",
          stdin: "let x = 5\nlet y = x * 2 + 1\nprint y - x\nvars\nlet x = 9\nprint x + y\ndel x\nprint x\nvars\n",
          expected: "x = 5\ny = 11\n6\nx = 5\ny = 11\nx = 9\n20\ndeleted x\nerror: unknown variable 'x'\ny = 11\n",
        },
        {
          name: "比较与一元运算",
          stdin: "let a = 7\nprint a > 5\nprint a == 7\nprint a < 3\nprint -(a - 10)\nprint 3 - -4\nprint (a > 5) + (a == 7)\n",
          expected: "a = 7\n1\n1\n0\n3\n7\n2\n",
        },
        {
          name: "错误恢复",
          stdin: "print 1 / 0\nprint 1 + \nprint (1 + 2\nprint 1 2\nfoo 3\nlet q 5\nprint 8 / 2\nprint 4 % 0\n",
          expected: "error: division by zero\nerror: unexpected end of expression\nerror: expected ')'\nerror: unexpected token '2'\nerror: unknown command 'foo'\nerror: expected '='\n4\nerror: division by zero\n",
        },
        {
          name: "综合：词法、变量与求值",
          stdin: "tokens (2 + x) * 3\nlet x = 4\nlet y = x * x - 1\ntokens x == y\nprint (x + y) * 2\nprint y > x\nvars\ndel y\nprint y\n",
          expected: "lparen num(2) op(+) ident(x) rparen op(*) num(3)\nx = 4\ny = 15\nident(x) op(==) ident(y)\n38\n1\nx = 4\ny = 15\ndeleted y\nerror: unknown variable 'y'\n",
        },
      ],
    },
  },
  {
    id: "project-core-data",
    moduleId: "core-data",
    trackId: "core",
    title: "内存查询引擎：索引、排序与分页",
    subtitle: "让数据、顺序与索引各司其职，每次查询都有确定答案",
    minutes: 70,
    difficulty: 4,
    tags: ["容器选型", "倒排索引", "排序投影", "迭代器", "span 视图"],
    objectives: [
      "能用 std::map 做主存储、vector 维护展示顺序、map<string, vector<int>> 维护部门索引，并让三者在增删时保持一致",
      "能用带字段投影与平局规则的比较器完成按 id、姓名或分数的升降序排序",
      "能用 std::span::subspan 实现分页，并区分「空页」与「非法参数」两种失败",
      "能用 accumulate 与 minmax_element 计算统计量，并说清并列最值的取舍规则",
    ],
    overview: [
      "这个项目把「函数与数据」模块里的容器、迭代器与算法放进同一个查询引擎：数据只存一份，索引用不同的容器各管一件事。",
      "主存储用 std::map<int, Record> 保证按 id 查找与遍历顺序稳定；展示顺序用 vector<int> 单独维护，排序只移动 id，不搬动记录本体。",
      "部门索引用 map<string, vector<int>>，查询某个部门时直接取倒排表，再按分数与 id 二次排序，避免每次全表扫描。",
      "分页用 std::span 在 id 序列上取子区间；空页返回 none，参数非法返回 error，这两种情况必须区分，否则调用方无法判断该翻页还是该改参数。",
      "统计用 std::accumulate 求总和、std::minmax_element 求最值；并列时 min 取 id 最小、max 取 id 最大，输出因此完全确定。",
    ],
    exercise: {
      title: "写一个带索引的内存查询引擎",
      brief:
        "读入一串命令，维护员工记录并回答查询。add 增加记录，要求 id 为正、分数在 0 到 1000 之间且 id 不重复；del 删除记录并同步清理展示顺序、部门索引与姓名索引；sort 按 score、name 或 id 的升序或降序重排；list 打印当前顺序，page 分页，dept 与 depts 走部门索引，top 取分数最高的若干条，stats 输出数量、平均分、最小与最大记录，find 按姓名查询。非法参数、重复 id、未知 id 都以 error: 开头并继续执行后续命令。建议先固定唯一数据源，再让各个索引随增删同步更新，避免查询到已删除的记录。",
      requirements: [
        "add <id> <name> <dept> <score>：id 必须大于 0，score 在 0 到 1000 之间，重复 id 输出 error: duplicate id N",
        "del <id> 删除记录，同时从展示顺序、部门索引与姓名索引中移除；不存在输出 error: unknown id N",
        "sort <field> <asc|desc> 支持 score、name、id，非法字段或方向输出 error: invalid sort；平局一律按 id 升序",
        "list 输出 list: 加当前 id 顺序；空数据集输出 list: none",
        "page <page> <size> 从 1 开始计数，越界输出 page N: none，参数小于 1 输出 error: invalid page",
        "dept <name> 通过部门索引查询，按分数降序、同分 id 升序输出 id:name:score；depts 按字典序列出部门",
        "top <k> 输出分数最高的 k 条（同分 id 升序），k 小于 1 输出 error: invalid k N，空数据集输出 none",
        "stats 输出 count、avg（两位小数）、min、max、depts；min 取最低分中 id 最小者，max 取最高分中 id 最大者",
      ],
      starter:
        "// 脚手架：主循环与数据成员已就绪，查询与索引逻辑留给你补全。\n" +
        "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <map>\n" +
        "#include <span>\n" +
        "#include <string>\n" +
        "#include <unordered_map>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "struct Record {\n" +
        "    int id = 0;\n" +
        "    std::string name;\n" +
        "    std::string dept;\n" +
        "    int score = 0;\n" +
        "};\n" +
        "\n" +
        "[[maybe_unused]] std::string describe(const Record& record) {\n" +
        "    return std::to_string(record.id) + \":\" + record.name + \":\" + std::to_string(record.score);\n" +
        "}\n" +
        "\n" +
        "class Engine {\n" +
        "public:\n" +
        "    void add(int id, const std::string& name, const std::string& dept, int score) {\n" +
        "        if (id <= 0) {\n" +
        "            std::cout << \"error: invalid id \" << id << '\\n';\n" +
        "            return;\n" +
        "        }\n" +
        "        if (score < 0 || score > 1000) {\n" +
        "            std::cout << \"error: invalid score \" << score << '\\n';\n" +
        "            return;\n" +
        "        }\n" +
        "        if (records_.find(id) != records_.end()) {\n" +
        "            std::cout << \"error: duplicate id \" << id << '\\n';\n" +
        "            return;\n" +
        "        }\n" +
        "        records_.emplace(id, Record{id, name, dept, score});\n" +
        "        order_.push_back(id);\n" +
        "        byDept_[dept].push_back(id);\n" +
        "        std::cout << \"added \" << id << '\\n';\n" +
        "    }\n" +
        "\n" +
        "    void remove(int id) {\n" +
        "        // TODO: 同步清理 records_ / order_ / byDept_ / byName_ 四处状态\n" +
        "        (void)id;\n" +
        "        std::cout << \"error: remove not implemented\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void sortBy(const std::string& field, const std::string& direction) {\n" +
        "        // TODO: 校验 score|name|id 与 asc|desc，排序后输出 \"order: ...\"（平局按 id 升序）\n" +
        "        (void)field;\n" +
        "        (void)direction;\n" +
        "        std::cout << \"error: sort not implemented\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void list() const { printOrder(\"list\"); }\n" +
        "\n" +
        "    void page(int pageNumber, int pageSize) const {\n" +
        "        // TODO: 用 std::span 取子区间，越界输出 \"page N: none\"\n" +
        "        (void)pageNumber;\n" +
        "        (void)pageSize;\n" +
        "        std::cout << \"error: page not implemented\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void dept(const std::string& name) const {\n" +
        "        // TODO: 走 byDept_ 索引，按分数降序、同分 id 升序输出\n" +
        "        (void)name;\n" +
        "        std::cout << \"error: dept not implemented\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void depts() const {\n" +
        "        // TODO: 输出按字典序排列的部门名\n" +
        "        std::cout << \"depts: none\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void top(int limit) {\n" +
        "        // TODO: limit 非法报错；否则输出分数最高的 limit 条\n" +
        "        (void)limit;\n" +
        "        std::cout << \"error: top not implemented\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void stats() const {\n" +
        "        // TODO: 用 accumulate 求平均，用 minmax_element 求最小/最大记录\n" +
        "        std::cout << \"error: stats not implemented\\n\";\n" +
        "    }\n" +
        "\n" +
        "    void find(const std::string& name) const {\n" +
        "        // TODO: 走 byName_ 索引查询\n" +
        "        (void)name;\n" +
        "        std::cout << \"error: find not implemented\\n\";\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    void printOrder(const std::string& label) const {\n" +
        "        std::cout << label << ':';\n" +
        "        if (order_.empty()) {\n" +
        "            std::cout << \" none\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        for (int id : order_) std::cout << ' ' << id;\n" +
        "        std::cout << '\\n';\n" +
        "    }\n" +
        "\n" +
        "    std::map<int, Record> records_;\n" +
        "    std::vector<int> order_;\n" +
        "    std::map<std::string, std::vector<int>> byDept_;\n" +
        "    std::unordered_map<std::string, int> byName_;\n" +
        "};\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    Engine engine;\n" +
        "    std::string command;\n" +
        "    while (std::cin >> command) {\n" +
        "        if (command == \"add\") {\n" +
        "            int id = 0;\n" +
        "            int score = 0;\n" +
        "            std::string name;\n" +
        "            std::string dept;\n" +
        "            if (!(std::cin >> id >> name >> dept >> score)) break;\n" +
        "            engine.add(id, name, dept, score);\n" +
        "        } else if (command == \"del\") {\n" +
        "            int id = 0;\n" +
        "            if (!(std::cin >> id)) break;\n" +
        "            engine.remove(id);\n" +
        "        } else if (command == \"sort\") {\n" +
        "            std::string field;\n" +
        "            std::string direction;\n" +
        "            if (!(std::cin >> field >> direction)) break;\n" +
        "            engine.sortBy(field, direction);\n" +
        "        } else if (command == \"list\") {\n" +
        "            engine.list();\n" +
        "        } else if (command == \"page\") {\n" +
        "            int pageNumber = 0;\n" +
        "            int pageSize = 0;\n" +
        "            if (!(std::cin >> pageNumber >> pageSize)) break;\n" +
        "            engine.page(pageNumber, pageSize);\n" +
        "        } else if (command == \"dept\") {\n" +
        "            std::string name;\n" +
        "            if (!(std::cin >> name)) break;\n" +
        "            engine.dept(name);\n" +
        "        } else if (command == \"depts\") {\n" +
        "            engine.depts();\n" +
        "        } else if (command == \"top\") {\n" +
        "            int limit = 0;\n" +
        "            if (!(std::cin >> limit)) break;\n" +
        "            engine.top(limit);\n" +
        "        } else if (command == \"stats\") {\n" +
        "            engine.stats();\n" +
        "        } else if (command == \"find\") {\n" +
        "            std::string name;\n" +
        "            if (!(std::cin >> name)) break;\n" +
        "            engine.find(name);\n" +
        "        } else {\n" +
        "            std::cout << \"error: unknown command \" << command << '\\n';\n" +
        "        }\n" +
        "    }\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "// 内存查询与索引引擎：容器 + 迭代器 + 排序 + 映射 + span + 算法\n" +
        "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <iomanip>\n" +
        "#include <iostream>\n" +
        "#include <map>\n" +
        "#include <numeric>\n" +
        "#include <span>\n" +
        "#include <string>\n" +
        "#include <unordered_map>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "struct Record {\n" +
        "    int id = 0;\n" +
        "    std::string name;\n" +
        "    std::string dept;\n" +
        "    int score = 0;\n" +
        "};\n" +
        "\n" +
        "std::string describe(const Record& record) {\n" +
        "    return std::to_string(record.id) + \":\" + record.name + \":\" + std::to_string(record.score);\n" +
        "}\n" +
        "\n" +
        "class Engine {\n" +
        "public:\n" +
        "    void add(int id, const std::string& name, const std::string& dept, int score) {\n" +
        "        if (id <= 0) {\n" +
        "            std::cout << \"error: invalid id \" << id << '\\n';\n" +
        "            return;\n" +
        "        }\n" +
        "        if (score < 0 || score > 1000) {\n" +
        "            std::cout << \"error: invalid score \" << score << '\\n';\n" +
        "            return;\n" +
        "        }\n" +
        "        if (records_.find(id) != records_.end()) {\n" +
        "            std::cout << \"error: duplicate id \" << id << '\\n';\n" +
        "            return;\n" +
        "        }\n" +
        "        records_.emplace(id, Record{id, name, dept, score});\n" +
        "        order_.push_back(id);\n" +
        "        byDept_[dept].push_back(id);\n" +
        "        byName_.emplace(name, id);\n" +
        "        std::cout << \"added \" << id << '\\n';\n" +
        "    }\n" +
        "    void remove(int id) {\n" +
        "        const auto it = records_.find(id);\n" +
        "        if (it == records_.end()) {\n" +
        "            std::cout << \"error: unknown id \" << id << '\\n';\n" +
        "            return;\n" +
        "        }\n" +
        "        const std::string name = it->second.name;\n" +
        "        const auto bucket = byDept_.find(it->second.dept);\n" +
        "        records_.erase(it);\n" +
        "        std::erase(order_, id);\n" +
        "        if (bucket != byDept_.end()) {\n" +
        "            std::erase(bucket->second, id);\n" +
        "            if (bucket->second.empty()) byDept_.erase(bucket);\n" +
        "        }\n" +
        "        const auto named = byName_.find(name);\n" +
        "        if (named != byName_.end() && named->second == id) byName_.erase(named);\n" +
        "        std::cout << \"deleted \" << id << '\\n';\n" +
        "    }\n" +
        "    void sortBy(const std::string& field, const std::string& direction) {\n" +
        "        if ((field != \"score\" && field != \"name\" && field != \"id\") ||\n" +
        "            (direction != \"asc\" && direction != \"desc\")) {\n" +
        "            std::cout << \"error: invalid sort\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        const bool descending = direction == \"desc\";\n" +
        "        std::sort(order_.begin(), order_.end(), [this, field, descending](int left, int right) {\n" +
        "            const Record& a = records_.at(left);\n" +
        "            const Record& b = records_.at(right);\n" +
        "            int result = 0;\n" +
        "            if (field == \"id\") {\n" +
        "                result = (a.id < b.id) ? -1 : (a.id > b.id ? 1 : 0);\n" +
        "            } else if (field == \"name\") {\n" +
        "                result = a.name.compare(b.name);\n" +
        "                result = (result < 0) ? -1 : (result > 0 ? 1 : 0);\n" +
        "            } else {\n" +
        "                result = (a.score < b.score) ? -1 : (a.score > b.score ? 1 : 0);\n" +
        "            }\n" +
        "            if (result == 0) return left < right;  // 平局永远按 id 升序\n" +
        "            return descending ? result > 0 : result < 0;\n" +
        "        });\n" +
        "        printOrder(\"order\");\n" +
        "    }\n" +
        "    void list() const { printOrder(\"list\"); }\n" +
        "    void page(int pageNumber, int pageSize) const {\n" +
        "        if (pageNumber < 1 || pageSize < 1) { std::cout << \"error: invalid page\\n\"; return; }\n" +
        "        const long long start = static_cast<long long>(pageNumber - 1) * pageSize;\n" +
        "        std::cout << \"page \" << pageNumber << ':';\n" +
        "        if (start >= static_cast<long long>(order_.size())) {\n" +
        "            std::cout << \" none\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        const std::span<const int> view(order_);\n" +
        "        const std::size_t begin = static_cast<std::size_t>(start);\n" +
        "        const std::size_t length = std::min(static_cast<std::size_t>(pageSize), view.size() - begin);\n" +
        "        for (int id : view.subspan(begin, length)) std::cout << ' ' << describe(records_.at(id));\n" +
        "        std::cout << '\\n';\n" +
        "    }\n" +
        "    void dept(const std::string& name) const {\n" +
        "        const auto it = byDept_.find(name);\n" +
        "        std::cout << \"dept \" << name << ':';\n" +
        "        if (it == byDept_.end() || it->second.empty()) {\n" +
        "            std::cout << \" none\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        std::vector<int> ids = it->second;\n" +
        "        std::sort(ids.begin(), ids.end(),\n" +
        "                  [this](int left, int right) { return scoreLess(left, right); });\n" +
        "        for (int id : ids) std::cout << ' ' << describe(records_.at(id));\n" +
        "        std::cout << '\\n';\n" +
        "    }\n" +
        "    void depts() const {\n" +
        "        std::cout << \"depts:\";\n" +
        "        if (byDept_.empty()) {\n" +
        "            std::cout << \" none\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        for (const auto& entry : byDept_) std::cout << ' ' << entry.first;\n" +
        "        std::cout << '\\n';\n" +
        "    }\n" +
        "    void top(int limit) {\n" +
        "        if (limit <= 0) {\n" +
        "            std::cout << \"error: invalid k \" << limit << '\\n';\n" +
        "            return;\n" +
        "        }\n" +
        "        std::vector<int> ids;\n" +
        "        ids.reserve(records_.size());\n" +
        "        for (const auto& entry : records_) ids.push_back(entry.first);\n" +
        "        std::sort(ids.begin(), ids.end(),\n" +
        "                  [this](int left, int right) { return scoreLess(left, right); });\n" +
        "        std::cout << \"top \" << limit << ':';\n" +
        "        if (ids.empty()) {\n" +
        "            std::cout << \" none\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        const std::size_t take = std::min(ids.size(), static_cast<std::size_t>(limit));\n" +
        "        for (std::size_t i = 0; i < take; ++i) std::cout << ' ' << describe(records_.at(ids[i]));\n" +
        "        std::cout << '\\n';\n" +
        "    }\n" +
        "    void stats() const {\n" +
        "        const long long total = std::accumulate(\n" +
        "            records_.begin(), records_.end(), 0LL,\n" +
        "            [](long long sum, const auto& entry) { return sum + entry.second.score; });\n" +
        "        const double average =\n" +
        "            records_.empty() ? 0.0 : static_cast<double>(total) / static_cast<double>(records_.size());\n" +
        "        std::cout << \"count: \" << records_.size() << '\\n'\n" +
        "                  << std::fixed << std::setprecision(2) << \"avg: \" << average << '\\n';\n" +
        "        std::vector<const Record*> all;\n" +
        "        all.reserve(records_.size());\n" +
        "        for (const auto& entry : records_) all.push_back(&entry.second);\n" +
        "        if (all.empty()) {\n" +
        "            std::cout << \"min: none\\nmax: none\\n\";\n" +
        "        } else {\n" +
        "            const auto [low, high] = std::minmax_element(\n" +
        "                all.begin(), all.end(),\n" +
        "                [](const Record* a, const Record* b) { return a->score < b->score; });\n" +
        "            std::cout << \"min: \" << describe(**low) << '\\n' << \"max: \" << describe(**high) << '\\n';\n" +
        "        }\n" +
        "        std::cout << \"depts: \" << byDept_.size() << '\\n';\n" +
        "    }\n" +
        "    void find(const std::string& name) const {\n" +
        "        const auto it = byName_.find(name);\n" +
        "        std::cout << \"find \" << name << ':';\n" +
        "        if (it == byName_.end()) std::cout << \" none\\n\";\n" +
        "        else std::cout << ' ' << describe(records_.at(it->second)) << '\\n';\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    bool scoreLess(int left, int right) const {\n" +
        "        const Record& a = records_.at(left);\n" +
        "        const Record& b = records_.at(right);\n" +
        "        if (a.score != b.score) return a.score > b.score;\n" +
        "        return a.id < b.id;\n" +
        "    }\n" +
        "    void printOrder(const std::string& label) const {\n" +
        "        std::cout << label << ':';\n" +
        "        if (order_.empty()) {\n" +
        "            std::cout << \" none\\n\";\n" +
        "            return;\n" +
        "        }\n" +
        "        for (int id : order_) std::cout << ' ' << id;\n" +
        "        std::cout << '\\n';\n" +
        "    }\n" +
        "    std::map<int, Record> records_;\n" +
        "    std::vector<int> order_;\n" +
        "    std::map<std::string, std::vector<int>> byDept_;\n" +
        "    std::unordered_map<std::string, int> byName_;\n" +
        "};\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    Engine engine;\n" +
        "    std::string command;\n" +
        "    while (std::cin >> command) {\n" +
        "        if (command == \"add\") {\n" +
        "            int id = 0;\n" +
        "            int score = 0;\n" +
        "            std::string name;\n" +
        "            std::string dept;\n" +
        "            if (!(std::cin >> id >> name >> dept >> score)) break;\n" +
        "            engine.add(id, name, dept, score);\n" +
        "        } else if (command == \"del\") {\n" +
        "            int id = 0;\n" +
        "            if (!(std::cin >> id)) break;\n" +
        "            engine.remove(id);\n" +
        "        } else if (command == \"sort\") {\n" +
        "            std::string field;\n" +
        "            std::string direction;\n" +
        "            if (!(std::cin >> field >> direction)) break;\n" +
        "            engine.sortBy(field, direction);\n" +
        "        } else if (command == \"list\") {\n" +
        "            engine.list();\n" +
        "        } else if (command == \"page\") {\n" +
        "            int pageNumber = 0;\n" +
        "            int pageSize = 0;\n" +
        "            if (!(std::cin >> pageNumber >> pageSize)) break;\n" +
        "            engine.page(pageNumber, pageSize);\n" +
        "        } else if (command == \"dept\") {\n" +
        "            std::string name;\n" +
        "            if (!(std::cin >> name)) break;\n" +
        "            engine.dept(name);\n" +
        "        } else if (command == \"depts\") {\n" +
        "            engine.depts();\n" +
        "        } else if (command == \"top\") {\n" +
        "            int limit = 0;\n" +
        "            if (!(std::cin >> limit)) break;\n" +
        "            engine.top(limit);\n" +
        "        } else if (command == \"stats\") {\n" +
        "            engine.stats();\n" +
        "        } else if (command == \"find\") {\n" +
        "            std::string name;\n" +
        "            if (!(std::cin >> name)) break;\n" +
        "            engine.find(name);\n" +
        "        } else {\n" +
        "            std::cout << \"error: unknown command \" << command << '\\n';\n" +
        "        }\n" +
        "    }\n" +
        "    return 0;\n" +
        "}\n",
      hint: "先想清楚谁是唯一数据源：records_ 存记录，order_ 只存 id，byDept_ 与 byName_ 只是索引。排序的比较器只读取记录、不修改容器；删除时四处都要清，否则 dept 或 find 会返回已删除的人。分页用 span.subspan(begin, length)，length 要按剩余元素数截断；统计用 minmax_element 时它返回的是迭代器，记得解引用。",
      success: "你已经在用容器的分工解决真实查询问题：数据、顺序、索引各司其职，增删改查才不会互相拖累。",
      tests: [
        {
          name: "添加与统计",
          stdin: "add 1 alice eng 120\nadd 2 bob eng 95\nadd 3 carol ops 88\nadd 4 dave qa 70\nadd 1 erin ops 60\nadd 5 frank test 1500\nstats\n",
          expected: "added 1\nadded 2\nadded 3\nadded 4\nerror: duplicate id 1\nerror: invalid score 1500\ncount: 4\navg: 93.25\nmin: 4:dave:70\nmax: 1:alice:120\ndepts: 3\n",
        },
        {
          name: "排序与分页",
          stdin: "add 1 alice eng 95\nadd 2 bob eng 95\nadd 3 carol ops 60\nadd 4 dave qa 88\nsort score desc\nlist\npage 2 2\nsort name desc\npage 1 3\nsort id asc\n",
          expected: "added 1\nadded 2\nadded 3\nadded 4\norder: 1 2 4 3\nlist: 1 2 4 3\npage 2: 4:dave:88 3:carol:60\norder: 4 3 2 1\npage 1: 4:dave:88 3:carol:60 2:bob:95\norder: 1 2 3 4\n",
        },
        {
          name: "部门索引与删除",
          stdin: "add 1 alice eng 120\nadd 2 bob eng 95\nadd 3 carol ops 88\nadd 4 dave ops 88\ndept eng\ndept ops\ndepts\ndel 2\ndept eng\ndepts\ndel 2\nfind carol\nfind bob\n",
          expected: "added 1\nadded 2\nadded 3\nadded 4\ndept eng: 1:alice:120 2:bob:95\ndept ops: 3:carol:88 4:dave:88\ndepts: eng ops\ndeleted 2\ndept eng: 1:alice:120\ndepts: eng ops\nerror: unknown id 2\nfind carol: 3:carol:88\nfind bob: none\n",
        },
        {
          name: "空榜单与越界分页",
          stdin: "top 2\nadd 1 alice eng 120\nadd 2 bob eng 120\nadd 3 carol ops 95\ntop 2\ntop 9\ndept missing\npage 3 2\nsort score desc\n",
          expected: "top 2: none\nadded 1\nadded 2\nadded 3\ntop 2: 1:alice:120 2:bob:120\ntop 9: 1:alice:120 2:bob:120 3:carol:95\ndept missing: none\npage 3: none\norder: 1 2 3\n",
        },
        {
          name: "综合：校验、排序与聚合",
          stdin: "add 0 zed eng 50\nadd 6 gina ops 1001\nadd 1 alice eng 120\nadd 2 bob ops 80\nadd 3 carol eng 120\nstats\nsort name asc\nsort dept asc\ntop 2\ndept eng\npage 2 2\nfind alice\ndel 1\nstats\n",
          expected: "error: invalid id 0\nerror: invalid score 1001\nadded 1\nadded 2\nadded 3\ncount: 3\navg: 106.67\nmin: 2:bob:80\nmax: 3:carol:120\ndepts: 2\norder: 1 2 3\nerror: invalid sort\ntop 2: 1:alice:120 3:carol:120\ndept eng: 1:alice:120 3:carol:120\npage 2: 3:carol:120\nfind alice: 1:alice:120\ndeleted 1\ncount: 2\navg: 100.00\nmin: 2:bob:80\nmax: 3:carol:120\ndepts: 2\n",
        },
      ],
    },
  },
  {
    id: "project-core-engineering",
    moduleId: "core-engineering",
    trackId: "core",
    title: "日志分析器：从 CSV 到报表",
    subtitle: "把一行行原始日志整理成可核对、可复现的统计",
    minutes: 60,
    difficulty: 4,
    tags: ["CSV 解析", "字符串处理", "结构化记录", "格式化输出", "防御式断言"],
    objectives: [
      "能实现带双引号与 \"\" 转义的 CSV 拆列，并把列数不符、字段非法的坏行稳定计入 skipped",
      "能用结构体与 std::map 聚合每个服务的次数、均值、最大值与错误数",
      "能用 fixed、setprecision、setw 输出列对齐、精度确定的报表",
      "能在输出前用一致性检查断言聚合结果与原始行数吻合，避免打印自相矛盾的数据",
    ],
    overview: [
      "这个项目对应「文本与工程」模块：输入是别人导出的 CSV，输出是给人看的报表，中间每一步都要能解释清楚。",
      "读取阶段逐行处理，先识别可选的 @top= 与 @slow= 指令，再严格校验五列表头，最后才进入数据行。",
      "解析阶段要处理引号包裹的逗号与双引号转义；坏行不能中断程序，只能增加 skipped 计数，保证一次脏数据不影响整批分析。",
      "聚合阶段用 map<string, ServiceStat> 按服务名有序输出，用 count_if 统计慢请求，用最近秩法给出 p95。",
      "输出前做一次防御式断言：各服务 count 之和必须等于有效行数，错误数必须等于 ERROR 行数，否则拒绝输出报表。",
    ],
    exercise: {
      title: "写一个 CSV 日志分析报表",
      brief:
        "从标准输入读入请求日志 CSV，第一行是表头 ts,level,service,ms,path，表头之前可以有一行 @top=N @slow=M 选项。程序需要解析带引号的字段、跳过坏行，然后输出九段报表：有效行数、跳过行数、服务数、错误数、错误率、慢请求数、p95、最慢的 N 条与服务维度统计。字段可用双引号包裹以包含逗号，字段内的两个双引号表示一个双引号；列数不符、级别非法、耗时越界都只累加 skipped。错误率与均值保留一位小数，服务名左对齐，同样的输入必须得到逐字节相同的输出。",
      requirements: [
        "可选指令行以 @ 开头，支持 @top=N（0 到 50）与 @slow=M（0 到 60000），非法 token 输出 error: bad option 'x'",
        "表头必须严格等于 ts,level,service,ms,path，否则只输出 error: bad header",
        "CSV 字段可用双引号包裹以包含逗号，字段内的 \"\" 表示一个双引号；引号未闭合或列数不为 5 计入 skipped",
        "level 只接受 INFO、WARN、ERROR，ms 必须是 0 到 60000 的整数，path 必须以 / 开头，timestamp 至少 19 个字符",
        "输出 rows、skipped、services、errors、error_rate（一位小数加 %）与 slow（ms 大于等于慢阈值）",
        "p95 用最近秩法：升序排序后取第 ceil(0.95*n) 个，空数据输出 p95: none",
        "top_slowest 按 ms 降序、timestamp 升序、path 升序取前 N 条，每行以两个空格缩进、序号右对齐两位",
        "by_service 按服务名字典序输出 count、avg（一位小数）、max、errors，服务名左对齐；空数据输出 by_service: none",
      ],
      starter:
        "// 脚手架：CSV 拆列已就绪，记录解析、聚合与报表格式化留给你补全。\n" +
        "#include <algorithm>\n" +
        "#include <cctype>\n" +
        "#include <cstddef>\n" +
        "#include <iomanip>\n" +
        "#include <iostream>\n" +
        "#include <map>\n" +
        "#include <numeric>\n" +
        "#include <string>\n" +
        "#include <string_view>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "struct Record {\n" +
        "    std::string timestamp;\n" +
        "    std::string level;\n" +
        "    std::string service;\n" +
        "    long long ms = 0;\n" +
        "    std::string path;\n" +
        "};\n" +
        "\n" +
        "struct Options {\n" +
        "    int top = 3;\n" +
        "    long long slowMs = 500;\n" +
        "};\n" +
        "\n" +
        "struct ServiceStat {\n" +
        "    long long count = 0;\n" +
        "    long long total = 0;\n" +
        "    long long maxMs = 0;\n" +
        "    long long errors = 0;\n" +
        "};\n" +
        "\n" +
        "std::string trim(std::string_view input) {\n" +
        "    std::size_t begin = 0;\n" +
        "    std::size_t end = input.size();\n" +
        "    while (begin < end && std::isspace(static_cast<unsigned char>(input[begin])) != 0) ++begin;\n" +
        "    while (end > begin && std::isspace(static_cast<unsigned char>(input[end - 1])) != 0) --end;\n" +
        "    return std::string(input.substr(begin, end - begin));\n" +
        "}\n" +
        "\n" +
        "// 支持双引号包裹与 \"\" 转义。\n" +
        "bool splitCsv(const std::string& line, std::vector<std::string>& fields) {\n" +
        "    fields.clear();\n" +
        "    std::string field;\n" +
        "    bool quoted = false;\n" +
        "    bool quotedField = false;\n" +
        "    bool closedQuote = false;\n" +
        "    for (std::size_t i = 0; i < line.size(); ++i) {\n" +
        "        const char c = line[i];\n" +
        "        if (quoted) {\n" +
        "            if (c == '\"') {\n" +
        "                if (i + 1 < line.size() && line[i + 1] == '\"') {\n" +
        "                    field.push_back('\"');\n" +
        "                    ++i;\n" +
        "                } else {\n" +
        "                    quoted = false;\n" +
        "                    closedQuote = true;\n" +
        "                }\n" +
        "            } else {\n" +
        "                field.push_back(c);\n" +
        "            }\n" +
        "        } else if (c == ',') {\n" +
        "            fields.push_back(quotedField ? field : trim(field));\n" +
        "            field.clear();\n" +
        "            quotedField = false;\n" +
        "            closedQuote = false;\n" +
        "        } else if (c == '\"') {\n" +
        "            if (!field.empty() || quotedField) return false;\n" +
        "            quoted = true;\n" +
        "            quotedField = true;\n" +
        "        } else if (closedQuote) {\n" +
        "            return false;\n" +
        "        } else {\n" +
        "            field.push_back(c);\n" +
        "        }\n" +
        "    }\n" +
        "    if (quoted) return false;\n" +
        "    fields.push_back(quotedField ? field : trim(field));\n" +
        "    return true;\n" +
        "}\n" +
        "\n" +
        "// TODO: 逐列校验 timestamp 长度、level 取值、service 非空、ms 为数字且不超过 60000、\n" +
        "// path 以 '/' 开头；全部通过再把字段装入 record。\n" +
        "bool parseRecord(const std::vector<std::string>& fields, Record& record) {\n" +
        "    (void)fields;\n" +
        "    (void)record;\n" +
        "    return false;\n" +
        "}\n" +
        "\n" +
        "// TODO: 解析 \"@top=3 @slow=400\" 形式的选项；非法 token 输出 \"error: bad option 'x'\"。\n" +
        "void applyDirective(const std::string& line, Options& options) {\n" +
        "    (void)line;\n" +
        "    (void)options;\n" +
        "}\n" +
        "\n" +
        "// TODO: 聚合各 service 的 count / total / max / errors，输出 rows、skipped、services、\n" +
        "// errors、error_rate、slow、p95、top_slowest 与 by_service 九段报表。\n" +
        "void printReport(const std::vector<Record>& rows, long long skipped, const Options& options) {\n" +
        "    (void)rows;\n" +
        "    (void)skipped;\n" +
        "    (void)options;\n" +
        "    std::cout << \"error: report not implemented\\n\";\n" +
        "}\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    Options options;\n" +
        "    std::vector<Record> rows;\n" +
        "    long long skipped = 0;\n" +
        "    bool headerSeen = false;\n" +
        "\n" +
        "    std::string line;\n" +
        "    while (std::getline(std::cin, line)) {\n" +
        "        if (!line.empty() && line.back() == '\\r') line.pop_back();\n" +
        "        if (headerSeen) {\n" +
        "            if (trim(line).empty()) continue;\n" +
        "            std::vector<std::string> fields;\n" +
        "            Record record;\n" +
        "            if (!splitCsv(line, fields) || !parseRecord(fields, record)) {\n" +
        "                ++skipped;\n" +
        "                continue;\n" +
        "            }\n" +
        "            rows.push_back(std::move(record));\n" +
        "            continue;\n" +
        "        }\n" +
        "        if (line.empty()) continue;\n" +
        "        if (line.front() == '@') {\n" +
        "            applyDirective(line, options);\n" +
        "            continue;\n" +
        "        }\n" +
        "        std::vector<std::string> fields;\n" +
        "        const bool headerOk = splitCsv(line, fields) && fields.size() == 5 &&\n" +
        "                              fields[0] == \"ts\" && fields[1] == \"level\" &&\n" +
        "                              fields[2] == \"service\" && fields[3] == \"ms\" &&\n" +
        "                              fields[4] == \"path\";\n" +
        "        if (!headerOk) {\n" +
        "            std::cout << \"error: bad header\\n\";\n" +
        "            return 0;\n" +
        "        }\n" +
        "        headerSeen = true;\n" +
        "    }\n" +
        "\n" +
        "    printReport(rows, skipped, options);\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "// 日志 CSV 分析器：字符串处理 + 流式读取 + CSV 解析 + 结构化记录 + 统计格式化\n" +
        "#include <algorithm>\n" +
        "#include <cctype>\n" +
        "#include <cstddef>\n" +
        "#include <iomanip>\n" +
        "#include <iostream>\n" +
        "#include <map>\n" +
        "#include <numeric>\n" +
        "#include <string>\n" +
        "#include <string_view>\n" +
        "#include <vector>\n" +
        "namespace {\n" +
        "struct Record {\n" +
        "    std::string timestamp;\n" +
        "    std::string level;\n" +
        "    std::string service;\n" +
        "    long long ms = 0;\n" +
        "    std::string path;\n" +
        "};\n" +
        "struct Options {\n" +
        "    int top = 3;\n" +
        "    long long slowMs = 500;\n" +
        "};\n" +
        "struct ServiceStat {\n" +
        "    long long count = 0;\n" +
        "    long long total = 0;\n" +
        "    long long maxMs = 0;\n" +
        "    long long errors = 0;\n" +
        "};\n" +
        "std::string trim(std::string_view input) {\n" +
        "    std::size_t begin = 0;\n" +
        "    std::size_t end = input.size();\n" +
        "    while (begin < end && std::isspace(static_cast<unsigned char>(input[begin])) != 0) ++begin;\n" +
        "    while (end > begin && std::isspace(static_cast<unsigned char>(input[end - 1])) != 0) --end;\n" +
        "    return std::string(input.substr(begin, end - begin));\n" +
        "}\n" +
        "// 支持双引号包裹与 \"\" 转义的最小 CSV 解析器。\n" +
        "\n" +
        "bool splitCsv(const std::string& line, std::vector<std::string>& fields) {\n" +
        "    fields.clear();\n" +
        "    std::string field;\n" +
        "    bool quoted = false;\n" +
        "    bool quotedField = false;\n" +
        "    bool closedQuote = false;\n" +
        "    for (std::size_t i = 0; i < line.size(); ++i) {\n" +
        "        const char c = line[i];\n" +
        "        if (quoted) {\n" +
        "            if (c == '\"') {\n" +
        "                if (i + 1 < line.size() && line[i + 1] == '\"') {\n" +
        "                    field.push_back('\"');\n" +
        "                    ++i;\n" +
        "                } else {\n" +
        "                    quoted = false;\n" +
        "                    closedQuote = true;\n" +
        "                }\n" +
        "            } else {\n" +
        "                field.push_back(c);\n" +
        "            }\n" +
        "        } else if (c == ',') {\n" +
        "            fields.push_back(quotedField ? field : trim(field));\n" +
        "            field.clear();\n" +
        "            quotedField = false;\n" +
        "            closedQuote = false;\n" +
        "        } else if (c == '\"') {\n" +
        "            if (!field.empty() || quotedField) return false;\n" +
        "            quoted = true;\n" +
        "            quotedField = true;\n" +
        "        } else if (closedQuote) {\n" +
        "            return false;\n" +
        "        } else {\n" +
        "            field.push_back(c);\n" +
        "        }\n" +
        "    }\n" +
        "    if (quoted) return false;\n" +
        "    fields.push_back(quotedField ? field : trim(field));\n" +
        "    return true;\n" +
        "}\n" +
        "bool parseInteger(const std::string& text, long long& value) {\n" +
        "    if (text.empty()) return false;\n" +
        "    long long result = 0;\n" +
        "    for (char c : text) {\n" +
        "        if (std::isdigit(static_cast<unsigned char>(c)) == 0) return false;\n" +
        "        result = result * 10 + (c - '0');\n" +
        "    }\n" +
        "    value = result;\n" +
        "    return true;\n" +
        "}\n" +
        "\n" +
        "bool parseRecord(const std::vector<std::string>& fields, Record& record) {\n" +
        "    if (fields.size() != 5) return false;\n" +
        "    if (fields[0].size() < 19) return false;  // YYYY-MM-DDTHH:MM:SS\n" +
        "    if (fields[1] != \"INFO\" && fields[1] != \"WARN\" && fields[1] != \"ERROR\") return false;\n" +
        "    if (fields[2].empty()) return false;\n" +
        "    long long ms = 0;\n" +
        "    if (!parseInteger(fields[3], ms) || ms > 60000) return false;\n" +
        "    if (fields[4].empty() || fields[4].front() != '/') return false;\n" +
        "    record = Record{fields[0], fields[1], fields[2], ms, fields[4]};\n" +
        "    return true;\n" +
        "}\n" +
        "\n" +
        "void applyDirective(const std::string& line, Options& options) {\n" +
        "    const std::string_view view(line);\n" +
        "    std::size_t pos = 1;\n" +
        "    while (pos < view.size()) {\n" +
        "        while (pos < view.size() && view[pos] == ' ') ++pos;\n" +
        "        const std::size_t start = pos;\n" +
        "        while (pos < view.size() && view[pos] != ' ') ++pos;\n" +
        "        if (pos == start) break;\n" +
        "        std::string token(view.substr(start, pos - start));\n" +
        "        if (!token.empty() && token.front() == '@') token.erase(0, 1);\n" +
        "        const std::size_t eq = token.find('=');\n" +
        "        long long value = 0;\n" +
        "        const bool valid =\n" +
        "            eq != std::string::npos && eq > 0 && parseInteger(token.substr(eq + 1), value);\n" +
        "        const std::string key = valid ? token.substr(0, eq) : \"\";\n" +
        "        if (valid && key == \"top\" && value >= 0 && value <= 50) {\n" +
        "            options.top = static_cast<int>(value);\n" +
        "        } else if (valid && key == \"slow\" && value >= 0 && value <= 60000) {\n" +
        "            options.slowMs = value;\n" +
        "        } else {\n" +
        "            std::cout << \"error: bad option '\" << token << \"'\\n\";\n" +
        "        }\n" +
        "    }\n" +
        "}\n" +
        "\n" +
        "bool consistent(const std::vector<Record>& rows, const std::map<std::string, ServiceStat>& stats) {\n" +
        "    long long counted = 0;\n" +
        "    long long errored = 0;\n" +
        "    for (const auto& entry : stats) {\n" +
        "        counted += entry.second.count;\n" +
        "        errored += entry.second.errors;\n" +
        "    }\n" +
        "    if (counted != static_cast<long long>(rows.size())) return false;\n" +
        "    long long actualErrors = 0;\n" +
        "    for (const Record& row : rows) {\n" +
        "        if (stats.find(row.service) == stats.end()) return false;\n" +
        "        if (row.level == \"ERROR\") ++actualErrors;\n" +
        "    }\n" +
        "    return errored == actualErrors;\n" +
        "}\n" +
        "\n" +
        "void printReport(const std::vector<Record>& rows, long long skipped, const Options& options) {\n" +
        "    std::map<std::string, ServiceStat> stats;\n" +
        "    for (const Record& row : rows) {\n" +
        "        ServiceStat& stat = stats[row.service];\n" +
        "        ++stat.count;\n" +
        "        stat.total += row.ms;\n" +
        "        stat.maxMs = std::max(stat.maxMs, row.ms);\n" +
        "        if (row.level == \"ERROR\") ++stat.errors;\n" +
        "    }\n" +
        "    // 防御式断言：聚合结果必须能还原出行数与错误数，否则拒绝输出误导性报表。\n" +
        "    if (!consistent(rows, stats)) {\n" +
        "        std::cout << \"internal error: inconsistent aggregation\\n\";\n" +
        "        return;\n" +
        "    }\n" +
        "    const long long errors = std::accumulate(\n" +
        "        stats.begin(), stats.end(), 0LL,\n" +
        "        [](long long sum, const auto& entry) { return sum + entry.second.errors; });\n" +
        "    const long long slow = std::count_if(rows.begin(), rows.end(), [&](const Record& row) {\n" +
        "        return row.ms >= options.slowMs;\n" +
        "    });\n" +
        "    std::cout << \"rows: \" << rows.size() << '\\n'\n" +
        "              << \"skipped: \" << skipped << '\\n'\n" +
        "              << \"services: \" << stats.size() << '\\n'\n" +
        "              << \"errors: \" << errors << '\\n';\n" +
        "    const double errorRate = rows.empty()\n" +
        "                                 ? 0.0\n" +
        "                                 : 100.0 * static_cast<double>(errors) / static_cast<double>(rows.size());\n" +
        "    std::cout << std::fixed << std::setprecision(1) << \"error_rate: \" << errorRate << \"%\\n\"\n" +
        "              << \"slow: \" << slow << '\\n';\n" +
        "    std::vector<long long> latencies;\n" +
        "    latencies.reserve(rows.size());\n" +
        "    for (const Record& row : rows) latencies.push_back(row.ms);\n" +
        "    std::sort(latencies.begin(), latencies.end());\n" +
        "    if (latencies.empty()) {\n" +
        "        std::cout << \"p95: none\\n\";\n" +
        "    } else {\n" +
        "        const std::size_t rank = static_cast<std::size_t>((95 * latencies.size() + 99) / 100);\n" +
        "        std::cout << \"p95: \" << latencies[std::min(latencies.size() - 1, rank - 1)] << '\\n';\n" +
        "    }\n" +
        "    std::vector<const Record*> ranked;\n" +
        "    ranked.reserve(rows.size());\n" +
        "    for (const Record& row : rows) ranked.push_back(&row);\n" +
        "    std::sort(ranked.begin(), ranked.end(), [](const Record* a, const Record* b) {\n" +
        "        if (a->ms != b->ms) return a->ms > b->ms;\n" +
        "        if (a->timestamp != b->timestamp) return a->timestamp < b->timestamp;\n" +
        "        return a->path < b->path;\n" +
        "    });\n" +
        "    std::cout << \"top_slowest:\";\n" +
        "    if (ranked.empty() || options.top == 0) std::cout << \" none\\n\";\n" +
        "    else {\n" +
        "        std::cout << '\\n';\n" +
        "        const std::size_t take = std::min(ranked.size(), static_cast<std::size_t>(options.top));\n" +
        "        for (std::size_t i = 0; i < take; ++i) {\n" +
        "            const Record& row = *ranked[i];\n" +
        "            std::cout << \"  \" << std::right << std::setw(2) << (i + 1) << \". \" << row.service\n" +
        "                      << ' ' << row.ms << ' ' << row.level << ' ' << row.path << '\\n';\n" +
        "        }\n" +
        "    }\n" +
        "    std::cout << \"by_service:\";\n" +
        "    if (stats.empty()) std::cout << \" none\\n\";\n" +
        "    else {\n" +
        "        std::cout << '\\n';\n" +
        "        std::size_t width = 0;\n" +
        "        for (const auto& entry : stats) width = std::max(width, entry.first.size());\n" +
        "        for (const auto& entry : stats) {\n" +
        "            const ServiceStat& stat = entry.second;\n" +
        "            const double average =\n" +
        "                static_cast<double>(stat.total) / static_cast<double>(stat.count);\n" +
        "            std::cout << \"  \" << std::left << std::setw(static_cast<int>(width)) << entry.first\n" +
        "                      << std::right << \" count=\" << stat.count << \" avg=\" << average\n" +
        "                      << \" max=\" << stat.maxMs << \" errors=\" << stat.errors << '\\n';\n" +
        "        }\n" +
        "    }\n" +
        "}\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    Options options;\n" +
        "    std::vector<Record> rows;\n" +
        "    long long skipped = 0;\n" +
        "    bool headerSeen = false;\n" +
        "    std::string line;\n" +
        "    while (std::getline(std::cin, line)) {\n" +
        "        if (!line.empty() && line.back() == '\\r') line.pop_back();\n" +
        "        if (headerSeen) {\n" +
        "            if (trim(line).empty()) continue;\n" +
        "            std::vector<std::string> fields;\n" +
        "            Record record;\n" +
        "            if (!splitCsv(line, fields) || !parseRecord(fields, record)) {\n" +
        "                ++skipped;\n" +
        "                continue;\n" +
        "            }\n" +
        "            rows.push_back(std::move(record));\n" +
        "            continue;\n" +
        "        }\n" +
        "        if (line.empty()) continue;\n" +
        "        if (line.front() == '@') { applyDirective(line, options); continue; }\n" +
        "        std::vector<std::string> fields;\n" +
        "        const bool headerOk = splitCsv(line, fields) && fields.size() == 5 &&\n" +
        "                              fields[0] == \"ts\" && fields[1] == \"level\" &&\n" +
        "                              fields[2] == \"service\" && fields[3] == \"ms\" &&\n" +
        "                              fields[4] == \"path\";\n" +
        "        if (!headerOk) { std::cout << \"error: bad header\\n\"; return 0; }\n" +
        "        headerSeen = true;\n" +
        "    }\n" +
        "    printReport(rows, skipped, options);\n" +
        "    return 0;\n" +
        "}\n",
      hint: "splitCsv 用 quoted 与 closedQuote 两个状态位就能覆盖引号场景：引号内遇到两个连续引号写入一个引号并跳过下一个字符。聚合时先建 map 再统一输出，顺序自然稳定。p95 的秩用整数算 (95*n+99)/100，避免浮点边界；输出前先 fixed 再 setprecision，别让后续整数被意外格式化。",
      success: "你已经把「读文本、建记录、算统计、排版输出」走通了一遍，这条流水线可以直接迁移到日志平台与离线分析脚本。",
      tests: [
        {
          name: "基础统计",
          stdin: "ts,level,service,ms,path\n2024-05-01T10:00:00,INFO,api,120,/orders\n2024-05-01T10:00:01,ERROR,db,950,/users\n2024-05-01T10:00:02,WARN,api,320,/orders\n2024-05-01T10:00:03,INFO,db,120,/health\n",
          expected: "rows: 4\nskipped: 0\nservices: 2\nerrors: 1\nerror_rate: 25.0%\nslow: 1\np95: 950\ntop_slowest:\n   1. db 950 ERROR /users\n   2. api 320 WARN /orders\n   3. api 120 INFO /orders\nby_service:\n  api count=2 avg=220.0 max=320 errors=0\n  db  count=2 avg=535.0 max=950 errors=1\n",
        },
        {
          name: "引号字段与坏行",
          stdin: "ts,level,service,ms,path\n2024-05-02T09:00:00,INFO,api,100,\"/a,b\"\n2024-05-02T09:00:01,ERROR,db,600,\"/q \"\"x\"\"\"\nbad,line\n2024-05-02T09:00:02,DEBUG,api,50,/ok\n2024-05-02T09:00:03,INFO,web,700\n2024-05-02T09:00:04,INFO,web,900,/big\n",
          expected: "rows: 3\nskipped: 3\nservices: 3\nerrors: 1\nerror_rate: 33.3%\nslow: 2\np95: 900\ntop_slowest:\n   1. web 900 INFO /big\n   2. db 600 ERROR /q \"x\"\n   3. api 100 INFO /a,b\nby_service:\n  api count=1 avg=100.0 max=100 errors=0\n  db  count=1 avg=600.0 max=600 errors=1\n  web count=1 avg=900.0 max=900 errors=0\n",
        },
        {
          name: "指令覆盖 top 与 slow",
          stdin: "@top=2 @slow=300\nts,level,service,ms,path\n2024-05-03T08:00:00,INFO,api,120,/a\n2024-05-03T08:00:01,ERROR,api,900,/b\n2024-05-03T08:00:02,INFO,db,400,/c\n2024-05-03T08:00:03,WARN,db,700,/d\n",
          expected: "rows: 4\nskipped: 0\nservices: 2\nerrors: 1\nerror_rate: 25.0%\nslow: 3\np95: 900\ntop_slowest:\n   1. api 900 ERROR /b\n   2. db 700 WARN /d\nby_service:\n  api count=2 avg=510.0 max=900 errors=1\n  db  count=2 avg=550.0 max=700 errors=0\n",
        },
        {
          name: "全坏行与空聚合",
          stdin: "ts,level,service,ms,path\n2024-05-04T00:00:00,TRACE,api,10,/a\n",
          expected: "rows: 0\nskipped: 1\nservices: 0\nerrors: 0\nerror_rate: 0.0%\nslow: 0\np95: none\ntop_slowest: none\nby_service: none\n",
        },
        {
          name: "综合：选项、转义与多服务",
          stdin: "@top=1 @bad=7 @slow=250\nts,level,service,ms,path\n2024-05-05T12:00:00,INFO,api,250,/a\n2024-05-05T12:00:01,ERROR,web,1000,\"/search \"\"v3\"\"\"\n2024-05-05T12:00:02,WARN,api,250,/a\n2024-05-05T12:00:03,ERROR,db,500,\"/k,v\"\n2024-05-05T12:00:03,INFO,api,400,/a\n2024-05-05T12:00:04,ERROR,api,50,/ping\n2024-05-05T12:00:05,INFO,db,30000,/bulk\ngarbage\n2024-05-05T12:00:06,INFO,web,250,\"/unterminated\n",
          expected: "error: bad option 'bad=7'\nrows: 7\nskipped: 2\nservices: 3\nerrors: 3\nerror_rate: 42.9%\nslow: 6\np95: 30000\ntop_slowest:\n   1. db 30000 INFO /bulk\nby_service:\n  api count=4 avg=237.5 max=400 errors=1\n  db  count=2 avg=15250.0 max=30000 errors=1\n  web count=1 avg=1000.0 max=1000 errors=1\n",
        },
      ],
    },
  },
];
