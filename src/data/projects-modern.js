// Native Lab · 现代 C++ 模块综合项目
// 三个单文件 C++20 项目分别覆盖对象模型、泛型管线和并发错误处理。
// 所有代码只依赖标准库，从 stdin 读入、向 stdout 输出，结果确定可逐行断言。

export const PROJECTS_MODERN = [
  {
    id: "project-modern-objects",
    moduleId: "modern-objects",
    trackId: "modern",
    title: "场景对象模型：多态图形与类型擦除",
    subtitle: "用封装、继承与五法则管理图形生命周期，再用类型擦除把变换命令与具体形状解耦。",
    minutes: 65,
    difficulty: 4,
    tags: [
      "继承与多态",
      "Rule of Five",
      "移动语义",
      "运算符重载",
      "类型擦除",
    ],
    objectives: [
      "设计带虚析构的 Shape 接口，用 unique_ptr 管理派生对象并避免对象切片",
      "为持有 new[] 缓冲区的 Polygon 正确实现五法则，区分深拷贝与所有权转移",
      "用运算符重载实现 Vec2 的值语义运算，让变换代码保持直观",
      "用类型擦除的 Transform 包装不同可调用对象，隔离命令层与具体形状",
    ],
    overview: [
      "这个项目把「对象模型」的零散语法点放进一个可运行的小型图形编辑器：场景里同时存在圆、矩形和多边形，命令层只认识 Shape 接口，具体形状由解析器创建。你会看到封装如何把半径、宽高和点数组藏起来，继承如何让容器只保存一种指针，多态又如何让面积、周长和包围盒各算各的。",
      "资源管理是第二条主线。Polygon 不使用 vector，而是自己持有 new[] 出来的点数组，因此必须完整实现析构、拷贝构造、拷贝赋值、移动构造与移动赋值。拷贝要深拷贝，移动要接管指针并把源对象置空；拷贝赋值采用拷贝并交换，自赋值和异常安全一并解决。",
      "Vec2 通过运算符重载获得接近内置类型的写法，平移和缩放不再需要拆开 x、y。命令层则用 Transform 做类型擦除：模板构造函数把任意满足 invocable 约束的可调用对象装进 Model，外部只看到一个 apply 接口，Shift、ScaleBy、MirrorBy 的具体类型不会泄漏到场景里。",
      "输出必须确定：所有图形按 id 字典序排列，面积、周长与包围盒统一保留两位小数，负零会被清理。错误命令不会中断程序，重复 id、未知 id 与非法参数各自打印一行 error，方便测试逐行比对。",
      "完成后你应该能解释：为什么多态基类需要虚析构；为什么拷贝赋值要先构造临时对象；为什么移动构造要标记 noexcept；以及类型擦除与继承各自适合解决什么问题。",
    ],
    exercise: {
      title: "图形场景引擎：复制、移动与变换",
      brief:
        "实现一个只依赖标准库的图形场景引擎：从标准输入读取创建、变换、拷贝、移动与查询命令，维护圆、矩形和多边形组成的场景。图形通过抽象基类统一处理，多边形自己持有动态点数组，复制要深拷贝、移动要转移缓冲区。命令层用类型擦除包装平移、缩放、镜像操作。最后按 id 排序输出面积、周长与包围盒，并汇总全场数据，所有数值保留两位小数。",
      requirements: [
        "从标准输入逐行读取命令，支持 create、transform、copy、move、list 与 summary；空行与未知命令忽略",
        "create 支持 circle、rect、poly 三种形状，参数非法时输出 error invalid 加 id，且不改变场景",
        "transform 支持 shift dx dy、scale k 与 mirror x/y；k 必须大于 0，轴只接受 x 或 y",
        "copy 对源图形做深拷贝，move 转移所有权并删除旧 id；两者都要检查源存在与目标不重复",
        "list 按 id 字典序输出 id、kind、area、per、bbox，其中 bbox 为 minx,miny,maxx,maxy，数值保留两位小数",
        "summary 输出 shapes、area 与 per，面积与周长是当前场景全部图形的累加",
        "重复 id 输出 error duplicate 加 id，未知 id 输出 error unknown 加 id，错误行不得影响已有图形",
        "多边形面积用鞋带公式，周长闭合到最后一条边；所有输出确定且不依赖输入顺序之外的随机因素",
      ],
      starter:
        "#include <algorithm>\n" +
        "#include <cmath>\n" +
        "#include <concepts>\n" +
        "#include <cstddef>\n" +
        "#include <iomanip>\n" +
        "#include <iostream>\n" +
        "#include <memory>\n" +
        "#include <sstream>\n" +
        "#include <string>\n" +
        "#include <utility>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "constexpr double kPi = 3.14159265358979323846;\n" +
        "\n" +
        "double clean(double value) {\n" +
        "    return std::abs(value) < 5e-7 ? 0.0 : value;\n" +
        "}\n" +
        "\n" +
        "struct Vec2 {\n" +
        "    double x = 0.0;\n" +
        "    double y = 0.0;\n" +
        "\n" +
        "    Vec2 operator+(const Vec2& other) const { return {x + other.x, y + other.y}; }\n" +
        "    Vec2 operator-(const Vec2& other) const { return {x - other.x, y - other.y}; }\n" +
        "    Vec2 operator*(double factor) const { return {x * factor, y * factor}; }\n" +
        "    Vec2& operator+=(const Vec2& other) {\n" +
        "        x += other.x;\n" +
        "        y += other.y;\n" +
        "        return *this;\n" +
        "    }\n" +
        "};\n" +
        "\n" +
        "class Shape {\n" +
        "public:\n" +
        "    virtual ~Shape() = default;\n" +
        "    virtual std::string kind() const = 0;\n" +
        "    virtual double area() const = 0;\n" +
        "    virtual double perimeter() const = 0;\n" +
        "    virtual Vec2 min_corner() const = 0;\n" +
        "    virtual Vec2 max_corner() const = 0;\n" +
        "    virtual void translate(const Vec2& delta) = 0;\n" +
        "    virtual void scale(double factor) = 0;\n" +
        "    virtual void mirror(char axis) = 0;\n" +
        "    virtual std::unique_ptr<Shape> clone() const = 0;\n" +
        "};\n" +
        "\n" +
        "class Circle final : public Shape {\n" +
        "public:\n" +
        "    Circle(Vec2 center, double radius) : center_(center), radius_(radius) {}\n" +
        "\n" +
        "    std::string kind() const override { return \"circle\"; }\n" +
        "    double area() const override { return kPi * radius_ * radius_; }\n" +
        "    double perimeter() const override { return 2.0 * kPi * radius_; }\n" +
        "    Vec2 min_corner() const override { return {center_.x - radius_, center_.y - radius_}; }\n" +
        "    Vec2 max_corner() const override { return {center_.x + radius_, center_.y + radius_}; }\n" +
        "\n" +
        "    void translate(const Vec2& delta) override { center_ += delta; }\n" +
        "    void scale(double factor) override { radius_ *= factor; }\n" +
        "    void mirror(char axis) override {\n" +
        "        if (axis == 'x') {\n" +
        "            center_.y = -center_.y;\n" +
        "        } else {\n" +
        "            center_.x = -center_.x;\n" +
        "        }\n" +
        "    }\n" +
        "    std::unique_ptr<Shape> clone() const override { return std::make_unique<Circle>(*this); }\n" +
        "\n" +
        "private:\n" +
        "    Vec2 center_;\n" +
        "    double radius_ = 0.0;\n" +
        "};\n" +
        "\n" +
        "class Rect final : public Shape {\n" +
        "public:\n" +
        "    Rect(Vec2 center, double width, double height)\n" +
        "        : center_(center), width_(width), height_(height) {}\n" +
        "\n" +
        "    std::string kind() const override { return \"rect\"; }\n" +
        "    double area() const override { return width_ * height_; }\n" +
        "    double perimeter() const override { return 2.0 * (width_ + height_); }\n" +
        "    Vec2 min_corner() const override {\n" +
        "        return {center_.x - width_ * 0.5, center_.y - height_ * 0.5};\n" +
        "    }\n" +
        "    Vec2 max_corner() const override {\n" +
        "        return {center_.x + width_ * 0.5, center_.y + height_ * 0.5};\n" +
        "    }\n" +
        "\n" +
        "    void translate(const Vec2& delta) override { center_ += delta; }\n" +
        "    void scale(double factor) override {\n" +
        "        width_ *= factor;\n" +
        "        height_ *= factor;\n" +
        "    }\n" +
        "    void mirror(char axis) override {\n" +
        "        if (axis == 'x') {\n" +
        "            center_.y = -center_.y;\n" +
        "        } else {\n" +
        "            center_.x = -center_.x;\n" +
        "        }\n" +
        "    }\n" +
        "    std::unique_ptr<Shape> clone() const override { return std::make_unique<Rect>(*this); }\n" +
        "\n" +
        "private:\n" +
        "    Vec2 center_;\n" +
        "    double width_ = 0.0;\n" +
        "    double height_ = 0.0;\n" +
        "};\n" +
        "\n" +
        "class Polygon final : public Shape {\n" +
        "public:\n" +
        "    explicit Polygon(std::vector<Vec2> points) : count_(points.size()) {\n" +
        "        if (count_ != 0) {\n" +
        "            points_ = new Vec2[count_];\n" +
        "            std::copy(points.begin(), points.end(), points_);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    Polygon(const Polygon& other) : count_(other.count_) {\n" +
        "        // TODO: 深拷贝 other 的点数组，别只复制指针\n" +
        "        (void)other;\n" +
        "    }\n" +
        "\n" +
        "    Polygon& operator=(const Polygon& other) {\n" +
        "        // TODO: 先拷贝再交换，保证自赋值与异常安全\n" +
        "        (void)other;\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    Polygon(Polygon&& other) noexcept : points_(other.points_), count_(other.count_) {\n" +
        "        other.points_ = nullptr;\n" +
        "        other.count_ = 0;\n" +
        "    }\n" +
        "\n" +
        "    Polygon& operator=(Polygon&& other) noexcept {\n" +
        "        // TODO: 释放旧缓冲区，接管 other 的指针，把 other 置空\n" +
        "        (void)other;\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    ~Polygon() override { delete[] points_; }\n" +
        "\n" +
        "    void swap(Polygon& other) noexcept {\n" +
        "        std::swap(points_, other.points_);\n" +
        "        std::swap(count_, other.count_);\n" +
        "    }\n" +
        "\n" +
        "    std::string kind() const override { return \"poly\"; }\n" +
        "\n" +
        "    double area() const override {\n" +
        "        // TODO: 用鞋带公式求多边形面积\n" +
        "        return 0.0;\n" +
        "    }\n" +
        "\n" +
        "    double perimeter() const override {\n" +
        "        // TODO: 累加相邻顶点距离，最后一条边回到起点\n" +
        "        return 0.0;\n" +
        "    }\n" +
        "\n" +
        "    Vec2 min_corner() const override {\n" +
        "        // TODO: 扫描所有顶点求最小 x 与最小 y\n" +
        "        return {};\n" +
        "    }\n" +
        "\n" +
        "    Vec2 max_corner() const override {\n" +
        "        // TODO: 扫描所有顶点求最大 x 与最大 y\n" +
        "        return {};\n" +
        "    }\n" +
        "\n" +
        "    void translate(const Vec2& delta) override {\n" +
        "        // TODO: 让每个顶点都加上 delta\n" +
        "        (void)delta;\n" +
        "    }\n" +
        "\n" +
        "    void scale(double factor) override {\n" +
        "        // TODO: 让每个顶点都乘以 factor\n" +
        "        (void)factor;\n" +
        "    }\n" +
        "\n" +
        "    void mirror(char axis) override {\n" +
        "        // TODO: axis 为 x 时翻转 y，为 y 时翻转 x\n" +
        "        (void)axis;\n" +
        "    }\n" +
        "\n" +
        "    std::unique_ptr<Shape> clone() const override {\n" +
        "        // TODO: 通过拷贝构造返回新的 Polygon\n" +
        "        return nullptr;\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    Vec2* points_ = nullptr;\n" +
        "    std::size_t count_ = 0;\n" +
        "};\n" +
        "\n" +
        "class Transform {\n" +
        "public:\n" +
        "    template <class Fn>\n" +
        "        requires std::invocable<Fn&, Shape&>\n" +
        "    explicit Transform(Fn fn) {\n" +
        "        // TODO: 用 Model<Fn> 包住 fn，把具体类型擦除到 Concept\n" +
        "        (void)fn;\n" +
        "    }\n" +
        "\n" +
        "    void operator()(Shape& shape) const {\n" +
        "        // TODO: 转发到 self_->apply(shape)\n" +
        "        (void)shape;\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    struct Concept {\n" +
        "        virtual ~Concept() = default;\n" +
        "        virtual void apply(Shape& shape) const = 0;\n" +
        "    };\n" +
        "\n" +
        "    template <class Fn>\n" +
        "    struct Model final : Concept {\n" +
        "        explicit Model(Fn fn) : fn_(std::move(fn)) {}\n" +
        "        void apply(Shape& shape) const override { fn_(shape); }\n" +
        "        Fn fn_;\n" +
        "    };\n" +
        "\n" +
        "    std::unique_ptr<Concept> self_;\n" +
        "};\n" +
        "\n" +
        "struct Shift {\n" +
        "    Vec2 delta;\n" +
        "    void operator()(Shape& shape) const { shape.translate(delta); }\n" +
        "};\n" +
        "\n" +
        "struct ScaleBy {\n" +
        "    double factor = 1.0;\n" +
        "    void operator()(Shape& shape) const { shape.scale(factor); }\n" +
        "};\n" +
        "\n" +
        "struct MirrorBy {\n" +
        "    char axis = 'x';\n" +
        "    void operator()(Shape& shape) const { shape.mirror(axis); }\n" +
        "};\n" +
        "\n" +
        "class Scene {\n" +
        "public:\n" +
        "    struct Entry {\n" +
        "        std::string id;\n" +
        "        std::unique_ptr<Shape> shape;\n" +
        "    };\n" +
        "\n" +
        "    bool contains(const std::string& id) const { return find(id) != nullptr; }\n" +
        "\n" +
        "    Shape* find(const std::string& id) {\n" +
        "        for (Entry& entry : entries_) {\n" +
        "            if (entry.id == id) {\n" +
        "                return entry.shape.get();\n" +
        "            }\n" +
        "        }\n" +
        "        return nullptr;\n" +
        "    }\n" +
        "\n" +
        "    const Shape* find(const std::string& id) const {\n" +
        "        for (const Entry& entry : entries_) {\n" +
        "            if (entry.id == id) {\n" +
        "                return entry.shape.get();\n" +
        "            }\n" +
        "        }\n" +
        "        return nullptr;\n" +
        "    }\n" +
        "\n" +
        "    bool add(const std::string& id, std::unique_ptr<Shape> shape) {\n" +
        "        if (contains(id)) {\n" +
        "            return false;\n" +
        "        }\n" +
        "        entries_.push_back(Entry{id, std::move(shape)});\n" +
        "        return true;\n" +
        "    }\n" +
        "\n" +
        "    std::unique_ptr<Shape> take(const std::string& id) {\n" +
        "        for (auto it = entries_.begin(); it != entries_.end(); ++it) {\n" +
        "            if (it->id == id) {\n" +
        "                std::unique_ptr<Shape> shape = std::move(it->shape);\n" +
        "                entries_.erase(it);\n" +
        "                return shape;\n" +
        "            }\n" +
        "        }\n" +
        "        return nullptr;\n" +
        "    }\n" +
        "\n" +
        "    std::size_t size() const { return entries_.size(); }\n" +
        "\n" +
        "    std::vector<const Entry*> sorted_entries() const {\n" +
        "        std::vector<const Entry*> result;\n" +
        "        result.reserve(entries_.size());\n" +
        "        for (const Entry& entry : entries_) {\n" +
        "            result.push_back(&entry);\n" +
        "        }\n" +
        "        std::ranges::sort(result, [](const Entry* lhs, const Entry* rhs) {\n" +
        "            return lhs->id < rhs->id;\n" +
        "        });\n" +
        "        return result;\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    std::vector<Entry> entries_;\n" +
        "};\n" +
        "\n" +
        "void apply_transform(Scene& scene, const std::string& id, Transform transform) {\n" +
        "    Shape* shape = scene.find(id);\n" +
        "    if (shape == nullptr) {\n" +
        "        std::cout << \"error unknown \" << id << '\\n';\n" +
        "        return;\n" +
        "    }\n" +
        "    transform(*shape);\n" +
        "}\n" +
        "\n" +
        "void print_scene(const Scene& scene) {\n" +
        "    std::cout << std::fixed << std::setprecision(2);\n" +
        "    for (const Scene::Entry* entry : scene.sorted_entries()) {\n" +
        "        const Shape& shape = *entry->shape;\n" +
        "        const Vec2 low = shape.min_corner();\n" +
        "        const Vec2 high = shape.max_corner();\n" +
        "        std::cout << entry->id << ' ' << shape.kind()\n" +
        "                  << \" area=\" << clean(shape.area())\n" +
        "                  << \" per=\" << clean(shape.perimeter())\n" +
        "                  << \" bbox=\" << clean(low.x) << ',' << clean(low.y) << ','\n" +
        "                  << clean(high.x) << ',' << clean(high.y) << '\\n';\n" +
        "    }\n" +
        "}\n" +
        "\n" +
        "void print_summary(const Scene& scene) {\n" +
        "    double area = 0.0;\n" +
        "    double perimeter = 0.0;\n" +
        "    for (const Scene::Entry* entry : scene.sorted_entries()) {\n" +
        "        area += entry->shape->area();\n" +
        "        perimeter += entry->shape->perimeter();\n" +
        "    }\n" +
        "    std::cout << std::fixed << std::setprecision(2);\n" +
        "    std::cout << \"shapes=\" << scene.size()\n" +
        "              << \" area=\" << clean(area)\n" +
        "              << \" per=\" << clean(perimeter) << '\\n';\n" +
        "}\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    std::ios::sync_with_stdio(false);\n" +
        "    std::cin.tie(nullptr);\n" +
        "\n" +
        "    Scene scene;\n" +
        "    std::string line;\n" +
        "    while (std::getline(std::cin, line)) {\n" +
        "        std::istringstream input(line);\n" +
        "        std::string command;\n" +
        "        if (!(input >> command)) {\n" +
        "            continue;\n" +
        "        }\n" +
        "\n" +
        "        if (command == \"create\") {\n" +
        "            std::string kind;\n" +
        "            std::string id;\n" +
        "            if (!(input >> kind >> id)) {\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (scene.contains(id)) {\n" +
        "                std::cout << \"error duplicate \" << id << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (kind == \"circle\") {\n" +
        "                double cx = 0.0;\n" +
        "                double cy = 0.0;\n" +
        "                double radius = 0.0;\n" +
        "                if (!(input >> cx >> cy >> radius) || radius <= 0.0) {\n" +
        "                    std::cout << \"error invalid \" << id << '\\n';\n" +
        "                    continue;\n" +
        "                }\n" +
        "                scene.add(id, std::make_unique<Circle>(Vec2{cx, cy}, radius));\n" +
        "            } else if (kind == \"rect\") {\n" +
        "                double cx = 0.0;\n" +
        "                double cy = 0.0;\n" +
        "                double width = 0.0;\n" +
        "                double height = 0.0;\n" +
        "                if (!(input >> cx >> cy >> width >> height) || width <= 0.0 || height <= 0.0) {\n" +
        "                    std::cout << \"error invalid \" << id << '\\n';\n" +
        "                    continue;\n" +
        "                }\n" +
        "                scene.add(id, std::make_unique<Rect>(Vec2{cx, cy}, width, height));\n" +
        "            } else if (kind == \"poly\") {\n" +
        "                std::size_t count = 0;\n" +
        "                if (!(input >> count) || count < 3) {\n" +
        "                    std::cout << \"error invalid \" << id << '\\n';\n" +
        "                    continue;\n" +
        "                }\n" +
        "                std::vector<Vec2> points;\n" +
        "                points.reserve(count);\n" +
        "                bool ok = true;\n" +
        "                for (std::size_t i = 0; i < count; ++i) {\n" +
        "                    double x = 0.0;\n" +
        "                    double y = 0.0;\n" +
        "                    if (!(input >> x >> y)) {\n" +
        "                        ok = false;\n" +
        "                        break;\n" +
        "                    }\n" +
        "                    points.push_back(Vec2{x, y});\n" +
        "                }\n" +
        "                if (!ok) {\n" +
        "                    std::cout << \"error invalid \" << id << '\\n';\n" +
        "                    continue;\n" +
        "                }\n" +
        "                scene.add(id, std::make_unique<Polygon>(std::move(points)));\n" +
        "            } else {\n" +
        "                std::cout << \"error invalid \" << id << '\\n';\n" +
        "            }\n" +
        "        } else if (command == \"transform\") {\n" +
        "            std::string id;\n" +
        "            std::string action;\n" +
        "            if (!(input >> id >> action)) {\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (action == \"shift\") {\n" +
        "                double dx = 0.0;\n" +
        "                double dy = 0.0;\n" +
        "                if (!(input >> dx >> dy)) {\n" +
        "                    continue;\n" +
        "                }\n" +
        "                apply_transform(scene, id, Transform(Shift{Vec2{dx, dy}}));\n" +
        "            } else if (action == \"scale\") {\n" +
        "                double factor = 0.0;\n" +
        "                if (!(input >> factor)) {\n" +
        "                    continue;\n" +
        "                }\n" +
        "                if (factor <= 0.0) {\n" +
        "                    std::cout << \"error invalid \" << id << '\\n';\n" +
        "                    continue;\n" +
        "                }\n" +
        "                apply_transform(scene, id, Transform(ScaleBy{factor}));\n" +
        "            } else if (action == \"mirror\") {\n" +
        "                char axis = 'x';\n" +
        "                if (!(input >> axis) || (axis != 'x' && axis != 'y')) {\n" +
        "                    continue;\n" +
        "                }\n" +
        "                apply_transform(scene, id, Transform(MirrorBy{axis}));\n" +
        "            }\n" +
        "        } else if (command == \"copy\") {\n" +
        "            std::string id;\n" +
        "            std::string target;\n" +
        "            if (!(input >> id >> target)) {\n" +
        "                continue;\n" +
        "            }\n" +
        "            Shape* source = scene.find(id);\n" +
        "            if (source == nullptr) {\n" +
        "                std::cout << \"error unknown \" << id << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (scene.contains(target)) {\n" +
        "                std::cout << \"error duplicate \" << target << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            scene.add(target, source->clone());\n" +
        "        } else if (command == \"move\") {\n" +
        "            std::string id;\n" +
        "            std::string target;\n" +
        "            if (!(input >> id >> target)) {\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (!scene.contains(id)) {\n" +
        "                std::cout << \"error unknown \" << id << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (scene.contains(target)) {\n" +
        "                std::cout << \"error duplicate \" << target << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            std::unique_ptr<Shape> shape = scene.take(id);\n" +
        "            scene.add(target, std::move(shape));\n" +
        "        } else if (command == \"list\") {\n" +
        "            print_scene(scene);\n" +
        "        } else if (command == \"summary\") {\n" +
        "            print_summary(scene);\n" +
        "        }\n" +
        "    }\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <algorithm>\n" +
        "#include <cmath>\n" +
        "#include <concepts>\n" +
        "#include <cstddef>\n" +
        "#include <iomanip>\n" +
        "#include <iostream>\n" +
        "#include <memory>\n" +
        "#include <sstream>\n" +
        "#include <string>\n" +
        "#include <utility>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "constexpr double kPi = 3.14159265358979323846;\n" +
        "\n" +
        "double clean(double value) {\n" +
        "    return std::abs(value) < 5e-7 ? 0.0 : value;\n" +
        "}\n" +
        "\n" +
        "struct Vec2 {\n" +
        "    double x = 0.0;\n" +
        "    double y = 0.0;\n" +
        "\n" +
        "    Vec2 operator+(const Vec2& other) const { return {x + other.x, y + other.y}; }\n" +
        "    Vec2 operator-(const Vec2& other) const { return {x - other.x, y - other.y}; }\n" +
        "    Vec2 operator*(double factor) const { return {x * factor, y * factor}; }\n" +
        "    Vec2& operator+=(const Vec2& other) {\n" +
        "        x += other.x;\n" +
        "        y += other.y;\n" +
        "        return *this;\n" +
        "    }\n" +
        "};\n" +
        "\n" +
        "class Shape {\n" +
        "public:\n" +
        "    virtual ~Shape() = default;\n" +
        "    virtual std::string kind() const = 0;\n" +
        "    virtual double area() const = 0;\n" +
        "    virtual double perimeter() const = 0;\n" +
        "    virtual Vec2 min_corner() const = 0;\n" +
        "    virtual Vec2 max_corner() const = 0;\n" +
        "    virtual void translate(const Vec2& delta) = 0;\n" +
        "    virtual void scale(double factor) = 0;\n" +
        "    virtual void mirror(char axis) = 0;\n" +
        "    virtual std::unique_ptr<Shape> clone() const = 0;\n" +
        "};\n" +
        "\n" +
        "class Circle final : public Shape {\n" +
        "public:\n" +
        "    Circle(Vec2 center, double radius) : center_(center), radius_(radius) {}\n" +
        "\n" +
        "    std::string kind() const override { return \"circle\"; }\n" +
        "    double area() const override { return kPi * radius_ * radius_; }\n" +
        "    double perimeter() const override { return 2.0 * kPi * radius_; }\n" +
        "    Vec2 min_corner() const override { return {center_.x - radius_, center_.y - radius_}; }\n" +
        "    Vec2 max_corner() const override { return {center_.x + radius_, center_.y + radius_}; }\n" +
        "\n" +
        "    void translate(const Vec2& delta) override { center_ += delta; }\n" +
        "    void scale(double factor) override { radius_ *= factor; }\n" +
        "    void mirror(char axis) override {\n" +
        "        if (axis == 'x') {\n" +
        "            center_.y = -center_.y;\n" +
        "        } else {\n" +
        "            center_.x = -center_.x;\n" +
        "        }\n" +
        "    }\n" +
        "    std::unique_ptr<Shape> clone() const override { return std::make_unique<Circle>(*this); }\n" +
        "\n" +
        "private:\n" +
        "    Vec2 center_;\n" +
        "    double radius_ = 0.0;\n" +
        "};\n" +
        "\n" +
        "class Rect final : public Shape {\n" +
        "public:\n" +
        "    Rect(Vec2 center, double width, double height)\n" +
        "        : center_(center), width_(width), height_(height) {}\n" +
        "\n" +
        "    std::string kind() const override { return \"rect\"; }\n" +
        "    double area() const override { return width_ * height_; }\n" +
        "    double perimeter() const override { return 2.0 * (width_ + height_); }\n" +
        "    Vec2 min_corner() const override {\n" +
        "        return {center_.x - width_ * 0.5, center_.y - height_ * 0.5};\n" +
        "    }\n" +
        "    Vec2 max_corner() const override {\n" +
        "        return {center_.x + width_ * 0.5, center_.y + height_ * 0.5};\n" +
        "    }\n" +
        "\n" +
        "    void translate(const Vec2& delta) override { center_ += delta; }\n" +
        "    void scale(double factor) override {\n" +
        "        width_ *= factor;\n" +
        "        height_ *= factor;\n" +
        "    }\n" +
        "    void mirror(char axis) override {\n" +
        "        if (axis == 'x') {\n" +
        "            center_.y = -center_.y;\n" +
        "        } else {\n" +
        "            center_.x = -center_.x;\n" +
        "        }\n" +
        "    }\n" +
        "    std::unique_ptr<Shape> clone() const override { return std::make_unique<Rect>(*this); }\n" +
        "\n" +
        "private:\n" +
        "    Vec2 center_;\n" +
        "    double width_ = 0.0;\n" +
        "    double height_ = 0.0;\n" +
        "};\n" +
        "\n" +
        "class Polygon final : public Shape {\n" +
        "public:\n" +
        "    explicit Polygon(std::vector<Vec2> points) : count_(points.size()) {\n" +
        "        if (count_ != 0) {\n" +
        "            points_ = new Vec2[count_];\n" +
        "            std::copy(points.begin(), points.end(), points_);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    Polygon(const Polygon& other) : count_(other.count_) {\n" +
        "        if (count_ != 0) {\n" +
        "            points_ = new Vec2[count_];\n" +
        "            std::copy(other.points_, other.points_ + count_, points_);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    Polygon& operator=(const Polygon& other) {\n" +
        "        if (this != &other) {\n" +
        "            Polygon temp(other);\n" +
        "            swap(temp);\n" +
        "        }\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    Polygon(Polygon&& other) noexcept : points_(other.points_), count_(other.count_) {\n" +
        "        other.points_ = nullptr;\n" +
        "        other.count_ = 0;\n" +
        "    }\n" +
        "\n" +
        "    Polygon& operator=(Polygon&& other) noexcept {\n" +
        "        if (this != &other) {\n" +
        "            delete[] points_;\n" +
        "            points_ = other.points_;\n" +
        "            count_ = other.count_;\n" +
        "            other.points_ = nullptr;\n" +
        "            other.count_ = 0;\n" +
        "        }\n" +
        "        return *this;\n" +
        "    }\n" +
        "\n" +
        "    ~Polygon() override { delete[] points_; }\n" +
        "\n" +
        "    void swap(Polygon& other) noexcept {\n" +
        "        std::swap(points_, other.points_);\n" +
        "        std::swap(count_, other.count_);\n" +
        "    }\n" +
        "\n" +
        "    std::string kind() const override { return \"poly\"; }\n" +
        "\n" +
        "    double area() const override {\n" +
        "        double twice = 0.0;\n" +
        "        for (std::size_t i = 0; i < count_; ++i) {\n" +
        "            const Vec2& a = points_[i];\n" +
        "            const Vec2& b = points_[(i + 1) % count_];\n" +
        "            twice += a.x * b.y - b.x * a.y;\n" +
        "        }\n" +
        "        return std::abs(twice) * 0.5;\n" +
        "    }\n" +
        "\n" +
        "    double perimeter() const override {\n" +
        "        double total = 0.0;\n" +
        "        for (std::size_t i = 0; i < count_; ++i) {\n" +
        "            const Vec2& a = points_[i];\n" +
        "            const Vec2& b = points_[(i + 1) % count_];\n" +
        "            total += std::hypot(a.x - b.x, a.y - b.y);\n" +
        "        }\n" +
        "        return total;\n" +
        "    }\n" +
        "\n" +
        "    Vec2 min_corner() const override {\n" +
        "        Vec2 result = points_[0];\n" +
        "        for (std::size_t i = 1; i < count_; ++i) {\n" +
        "            result.x = std::min(result.x, points_[i].x);\n" +
        "            result.y = std::min(result.y, points_[i].y);\n" +
        "        }\n" +
        "        return result;\n" +
        "    }\n" +
        "\n" +
        "    Vec2 max_corner() const override {\n" +
        "        Vec2 result = points_[0];\n" +
        "        for (std::size_t i = 1; i < count_; ++i) {\n" +
        "            result.x = std::max(result.x, points_[i].x);\n" +
        "            result.y = std::max(result.y, points_[i].y);\n" +
        "        }\n" +
        "        return result;\n" +
        "    }\n" +
        "\n" +
        "    void translate(const Vec2& delta) override {\n" +
        "        for (std::size_t i = 0; i < count_; ++i) {\n" +
        "            points_[i] += delta;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    void scale(double factor) override {\n" +
        "        for (std::size_t i = 0; i < count_; ++i) {\n" +
        "            points_[i] = points_[i] * factor;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    void mirror(char axis) override {\n" +
        "        for (std::size_t i = 0; i < count_; ++i) {\n" +
        "            if (axis == 'x') {\n" +
        "                points_[i].y = -points_[i].y;\n" +
        "            } else {\n" +
        "                points_[i].x = -points_[i].x;\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::unique_ptr<Shape> clone() const override {\n" +
        "        std::vector<Vec2> copy;\n" +
        "        copy.reserve(count_);\n" +
        "        for (std::size_t i = 0; i < count_; ++i) {\n" +
        "            copy.push_back(points_[i]);\n" +
        "        }\n" +
        "        return std::make_unique<Polygon>(std::move(copy));\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    Vec2* points_ = nullptr;\n" +
        "    std::size_t count_ = 0;\n" +
        "};\n" +
        "\n" +
        "class Transform {\n" +
        "public:\n" +
        "    template <class Fn>\n" +
        "        requires std::invocable<Fn&, Shape&>\n" +
        "    explicit Transform(Fn fn) : self_(std::make_unique<Model<Fn>>(std::move(fn))) {}\n" +
        "\n" +
        "    void operator()(Shape& shape) const { self_->apply(shape); }\n" +
        "\n" +
        "private:\n" +
        "    struct Concept {\n" +
        "        virtual ~Concept() = default;\n" +
        "        virtual void apply(Shape& shape) const = 0;\n" +
        "    };\n" +
        "\n" +
        "    template <class Fn>\n" +
        "    struct Model final : Concept {\n" +
        "        explicit Model(Fn fn) : fn_(std::move(fn)) {}\n" +
        "        void apply(Shape& shape) const override { fn_(shape); }\n" +
        "        Fn fn_;\n" +
        "    };\n" +
        "\n" +
        "    std::unique_ptr<Concept> self_;\n" +
        "};\n" +
        "\n" +
        "struct Shift {\n" +
        "    Vec2 delta;\n" +
        "    void operator()(Shape& shape) const { shape.translate(delta); }\n" +
        "};\n" +
        "\n" +
        "struct ScaleBy {\n" +
        "    double factor = 1.0;\n" +
        "    void operator()(Shape& shape) const { shape.scale(factor); }\n" +
        "};\n" +
        "\n" +
        "struct MirrorBy {\n" +
        "    char axis = 'x';\n" +
        "    void operator()(Shape& shape) const { shape.mirror(axis); }\n" +
        "};\n" +
        "\n" +
        "class Scene {\n" +
        "public:\n" +
        "    struct Entry {\n" +
        "        std::string id;\n" +
        "        std::unique_ptr<Shape> shape;\n" +
        "    };\n" +
        "\n" +
        "    bool contains(const std::string& id) const { return find(id) != nullptr; }\n" +
        "\n" +
        "    Shape* find(const std::string& id) {\n" +
        "        for (Entry& entry : entries_) {\n" +
        "            if (entry.id == id) {\n" +
        "                return entry.shape.get();\n" +
        "            }\n" +
        "        }\n" +
        "        return nullptr;\n" +
        "    }\n" +
        "\n" +
        "    const Shape* find(const std::string& id) const {\n" +
        "        for (const Entry& entry : entries_) {\n" +
        "            if (entry.id == id) {\n" +
        "                return entry.shape.get();\n" +
        "            }\n" +
        "        }\n" +
        "        return nullptr;\n" +
        "    }\n" +
        "\n" +
        "    bool add(const std::string& id, std::unique_ptr<Shape> shape) {\n" +
        "        if (contains(id)) {\n" +
        "            return false;\n" +
        "        }\n" +
        "        entries_.push_back(Entry{id, std::move(shape)});\n" +
        "        return true;\n" +
        "    }\n" +
        "\n" +
        "    std::unique_ptr<Shape> take(const std::string& id) {\n" +
        "        for (auto it = entries_.begin(); it != entries_.end(); ++it) {\n" +
        "            if (it->id == id) {\n" +
        "                std::unique_ptr<Shape> shape = std::move(it->shape);\n" +
        "                entries_.erase(it);\n" +
        "                return shape;\n" +
        "            }\n" +
        "        }\n" +
        "        return nullptr;\n" +
        "    }\n" +
        "\n" +
        "    std::size_t size() const { return entries_.size(); }\n" +
        "\n" +
        "    std::vector<const Entry*> sorted_entries() const {\n" +
        "        std::vector<const Entry*> result;\n" +
        "        result.reserve(entries_.size());\n" +
        "        for (const Entry& entry : entries_) {\n" +
        "            result.push_back(&entry);\n" +
        "        }\n" +
        "        std::ranges::sort(result, [](const Entry* lhs, const Entry* rhs) {\n" +
        "            return lhs->id < rhs->id;\n" +
        "        });\n" +
        "        return result;\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    std::vector<Entry> entries_;\n" +
        "};\n" +
        "\n" +
        "void apply_transform(Scene& scene, const std::string& id, Transform transform) {\n" +
        "    Shape* shape = scene.find(id);\n" +
        "    if (shape == nullptr) {\n" +
        "        std::cout << \"error unknown \" << id << '\\n';\n" +
        "        return;\n" +
        "    }\n" +
        "    transform(*shape);\n" +
        "}\n" +
        "\n" +
        "void print_scene(const Scene& scene) {\n" +
        "    std::cout << std::fixed << std::setprecision(2);\n" +
        "    for (const Scene::Entry* entry : scene.sorted_entries()) {\n" +
        "        const Shape& shape = *entry->shape;\n" +
        "        const Vec2 low = shape.min_corner();\n" +
        "        const Vec2 high = shape.max_corner();\n" +
        "        std::cout << entry->id << ' ' << shape.kind()\n" +
        "                  << \" area=\" << clean(shape.area())\n" +
        "                  << \" per=\" << clean(shape.perimeter())\n" +
        "                  << \" bbox=\" << clean(low.x) << ',' << clean(low.y) << ','\n" +
        "                  << clean(high.x) << ',' << clean(high.y) << '\\n';\n" +
        "    }\n" +
        "}\n" +
        "\n" +
        "void print_summary(const Scene& scene) {\n" +
        "    double area = 0.0;\n" +
        "    double perimeter = 0.0;\n" +
        "    for (const Scene::Entry* entry : scene.sorted_entries()) {\n" +
        "        area += entry->shape->area();\n" +
        "        perimeter += entry->shape->perimeter();\n" +
        "    }\n" +
        "    std::cout << std::fixed << std::setprecision(2);\n" +
        "    std::cout << \"shapes=\" << scene.size()\n" +
        "              << \" area=\" << clean(area)\n" +
        "              << \" per=\" << clean(perimeter) << '\\n';\n" +
        "}\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    std::ios::sync_with_stdio(false);\n" +
        "    std::cin.tie(nullptr);\n" +
        "\n" +
        "    Scene scene;\n" +
        "    std::string line;\n" +
        "    while (std::getline(std::cin, line)) {\n" +
        "        std::istringstream input(line);\n" +
        "        std::string command;\n" +
        "        if (!(input >> command)) {\n" +
        "            continue;\n" +
        "        }\n" +
        "\n" +
        "        if (command == \"create\") {\n" +
        "            std::string kind;\n" +
        "            std::string id;\n" +
        "            if (!(input >> kind >> id)) {\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (scene.contains(id)) {\n" +
        "                std::cout << \"error duplicate \" << id << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (kind == \"circle\") {\n" +
        "                double cx = 0.0;\n" +
        "                double cy = 0.0;\n" +
        "                double radius = 0.0;\n" +
        "                if (!(input >> cx >> cy >> radius) || radius <= 0.0) {\n" +
        "                    std::cout << \"error invalid \" << id << '\\n';\n" +
        "                    continue;\n" +
        "                }\n" +
        "                scene.add(id, std::make_unique<Circle>(Vec2{cx, cy}, radius));\n" +
        "            } else if (kind == \"rect\") {\n" +
        "                double cx = 0.0;\n" +
        "                double cy = 0.0;\n" +
        "                double width = 0.0;\n" +
        "                double height = 0.0;\n" +
        "                if (!(input >> cx >> cy >> width >> height) || width <= 0.0 || height <= 0.0) {\n" +
        "                    std::cout << \"error invalid \" << id << '\\n';\n" +
        "                    continue;\n" +
        "                }\n" +
        "                scene.add(id, std::make_unique<Rect>(Vec2{cx, cy}, width, height));\n" +
        "            } else if (kind == \"poly\") {\n" +
        "                std::size_t count = 0;\n" +
        "                if (!(input >> count) || count < 3) {\n" +
        "                    std::cout << \"error invalid \" << id << '\\n';\n" +
        "                    continue;\n" +
        "                }\n" +
        "                std::vector<Vec2> points;\n" +
        "                points.reserve(count);\n" +
        "                bool ok = true;\n" +
        "                for (std::size_t i = 0; i < count; ++i) {\n" +
        "                    double x = 0.0;\n" +
        "                    double y = 0.0;\n" +
        "                    if (!(input >> x >> y)) {\n" +
        "                        ok = false;\n" +
        "                        break;\n" +
        "                    }\n" +
        "                    points.push_back(Vec2{x, y});\n" +
        "                }\n" +
        "                if (!ok) {\n" +
        "                    std::cout << \"error invalid \" << id << '\\n';\n" +
        "                    continue;\n" +
        "                }\n" +
        "                scene.add(id, std::make_unique<Polygon>(std::move(points)));\n" +
        "            } else {\n" +
        "                std::cout << \"error invalid \" << id << '\\n';\n" +
        "            }\n" +
        "        } else if (command == \"transform\") {\n" +
        "            std::string id;\n" +
        "            std::string action;\n" +
        "            if (!(input >> id >> action)) {\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (action == \"shift\") {\n" +
        "                double dx = 0.0;\n" +
        "                double dy = 0.0;\n" +
        "                if (!(input >> dx >> dy)) {\n" +
        "                    continue;\n" +
        "                }\n" +
        "                apply_transform(scene, id, Transform(Shift{Vec2{dx, dy}}));\n" +
        "            } else if (action == \"scale\") {\n" +
        "                double factor = 0.0;\n" +
        "                if (!(input >> factor)) {\n" +
        "                    continue;\n" +
        "                }\n" +
        "                if (factor <= 0.0) {\n" +
        "                    std::cout << \"error invalid \" << id << '\\n';\n" +
        "                    continue;\n" +
        "                }\n" +
        "                apply_transform(scene, id, Transform(ScaleBy{factor}));\n" +
        "            } else if (action == \"mirror\") {\n" +
        "                char axis = 'x';\n" +
        "                if (!(input >> axis) || (axis != 'x' && axis != 'y')) {\n" +
        "                    continue;\n" +
        "                }\n" +
        "                apply_transform(scene, id, Transform(MirrorBy{axis}));\n" +
        "            }\n" +
        "        } else if (command == \"copy\") {\n" +
        "            std::string id;\n" +
        "            std::string target;\n" +
        "            if (!(input >> id >> target)) {\n" +
        "                continue;\n" +
        "            }\n" +
        "            Shape* source = scene.find(id);\n" +
        "            if (source == nullptr) {\n" +
        "                std::cout << \"error unknown \" << id << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (scene.contains(target)) {\n" +
        "                std::cout << \"error duplicate \" << target << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            scene.add(target, source->clone());\n" +
        "        } else if (command == \"move\") {\n" +
        "            std::string id;\n" +
        "            std::string target;\n" +
        "            if (!(input >> id >> target)) {\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (!scene.contains(id)) {\n" +
        "                std::cout << \"error unknown \" << id << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            if (scene.contains(target)) {\n" +
        "                std::cout << \"error duplicate \" << target << '\\n';\n" +
        "                continue;\n" +
        "            }\n" +
        "            std::unique_ptr<Shape> shape = scene.take(id);\n" +
        "            scene.add(target, std::move(shape));\n" +
        "        } else if (command == \"list\") {\n" +
        "            print_scene(scene);\n" +
        "        } else if (command == \"summary\") {\n" +
        "            print_summary(scene);\n" +
        "        }\n" +
        "    }\n" +
        "    return 0;\n" +
        "}\n",
      hint: "先让 Shape 的虚析构和纯虚接口稳定，再实现 Circle 与 Rect。Polygon 的拷贝构造要 new 一块同样大的数组并逐个复制，移动构造只接管指针后把源置空；拷贝赋值可以构造临时对象再 swap。Vec2 的运算符让变换一行完成。Transform 的模板构造函数里 make_unique<Model<Fn>>(std::move(fn))，operator() 只调用 self_->apply。最后按 id 排序再输出，fixed 与 setprecision(2) 放在打印前。",
      success: "你把多态、资源所有权、值语义与类型擦除放进了同一个可运行的程序。接下来做泛型项目时，会看到同一批数据如何在不写循环的情况下被范围和策略重新组合。",
      tests: [
        {
          name: "三种图形与汇总",
          stdin:
            "create circle c1 0 0 2\n" +
            "create rect r1 1 1 4 2\n" +
            "create poly p1 3 0 0 4 0 0 3\n" +
            "list\n" +
            "summary\n",
          expected:
            "c1 circle area=12.57 per=12.57 bbox=-2.00,-2.00,2.00,2.00\n" +
            "p1 poly area=6.00 per=12.00 bbox=0.00,0.00,4.00,3.00\n" +
            "r1 rect area=8.00 per=12.00 bbox=-1.00,0.00,3.00,2.00\n" +
            "shapes=3 area=26.57 per=36.57\n",
        },
        {
          name: "平移缩放镜像",
          stdin:
            "create circle c 1 -2 1.5\n" +
            "create rect r -1 2 2 4\n" +
            "transform c shift 2 3\n" +
            "transform r scale 2\n" +
            "transform r mirror x\n" +
            "list\n",
          expected:
            "c circle area=7.07 per=9.42 bbox=1.50,-0.50,4.50,2.50\n" +
            "r rect area=32.00 per=24.00 bbox=-3.00,-6.00,1.00,2.00\n",
        },
        {
          name: "深拷贝互不影响",
          stdin:
            "create poly p 4 0 0 2 0 2 2 0 2\n" +
            "copy p q\n" +
            "transform q shift 10 0\n" +
            "list\n",
          expected:
            "p poly area=4.00 per=8.00 bbox=0.00,0.00,2.00,2.00\n" +
            "q poly area=4.00 per=8.00 bbox=10.00,0.00,12.00,2.00\n",
        },
        {
          name: "移动所有权后继续变换",
          stdin:
            "create poly p 3 0 0 4 0 0 3\n" +
            "move p m\n" +
            "transform m scale 2\n" +
            "transform m mirror y\n" +
            "list\n",
          expected:
            "m poly area=24.00 per=24.00 bbox=-8.00,0.00,0.00,6.00\n",
        },
        {
          name: "重复、未知与非法参数",
          stdin:
            "create circle c 0 0 1\n" +
            "create circle c 5 5 1\n" +
            "transform missing shift 1 1\n" +
            "create rect bad 0 0 -2 3\n" +
            "transform c scale 0\n" +
            "list\n",
          expected:
            "error duplicate c\n" +
            "error unknown missing\n" +
            "error invalid bad\n" +
            "error invalid c\n" +
            "c circle area=3.14 per=6.28 bbox=-1.00,-1.00,1.00,1.00\n",
        },
      ],
    },
  },

  {
    id: "project-modern-generics",
    moduleId: "modern-generics",
    trackId: "modern",
    title: "泛型流水线：概念约束、范围与策略",
    subtitle: "把过滤、变换与聚合拆成可注册阶段，用 concepts、ranges、策略与 PMR 分配器拼出同一条数据管线。",
    minutes: 70,
    difficulty: 4,
    tags: [
      "模板",
      "concepts",
      "ranges",
      "策略设计",
      "分配器感知",
    ],
    objectives: [
      "用 concepts 约束缓冲区与聚合策略，把模板错误提前到调用点",
      "用 ranges 视图实现过滤、变换、截断、反转与前缀和",
      "把聚合逻辑拆成可替换的策略类，并通过概念检查接口",
      "让 heap 与 arena 两种分配策略共享阶段实现，理解分配器传播",
    ],
    overview: [
      "这个项目实现一条可注册的数据处理管线。输入先给出存储模式（heap 或 arena）、聚合方式和阶段列表，再给出整数序列；程序按顺序执行阶段，最后用策略对象把结果折叠成一个数。多个查询可以在同一次运行中连续出现，用来观察注册表与分配器的复用。",
      "Pipeline 是类模板，Buffer 类型由存储策略决定：HeapStorage 给出 std::vector，ArenaStorage 给出 std::pmr::vector。阶段统一存成 std::function，但每个阶段的实现都通过 ranges 视图完成，过滤、映射、截断和反转都不写下标循环。",
      "StageRegistry 用 unordered_map 保存名字到 StageInfo 的映射，值由 unique_ptr 独占，查找失败会返回空指针。带参数的阶段在注册时标记 needs_argument，解析器据此决定是否再读一个整数，并把规范化标签写进 trace，例如 take(2)。",
      "聚合被抽象成策略：SumPolicy、ProductPolicy、MaxPolicy、CountPolicy 各自提供 seed、fold 与 finish。AggregationPolicy 概念在编译期检查这些成员是否存在，写错一个签名就会在实例化处得到清晰的错误。",
      "ArenaStorage 把中间缓冲区放进 monotonic_buffer_resource，演示分配器感知：同一套阶段代码既能跑在堆上，也能跑在一块预分配的字节数组上，结果必须完全一致。输出包含 mode、trace、values 与 result 四行，便于定位阶段顺序。",
    ],
    exercise: {
      title: "可注册数据处理管线",
      brief:
        "实现一条可注册的数据处理管线：从标准输入读取存储模式、聚合方式、阶段列表和整数序列，按顺序应用过滤、变换、去重、截断、前缀和与反转，再用求和、乘积、最大值或计数收尾。阶段通过注册表按名字查找，核心循环用 concepts 约束、用 ranges 视图实现；heap 与 arena 两种存储策略共享同一套阶段代码，输出必须完全一致。",
      requirements: [
        "输入由若干查询组成，每个查询依次为 mode、aggregation、阶段数 m、m 个阶段、元素个数 n 与 n 个整数",
        "mode 只接受 heap 与 arena；aggregation 只接受 sum、product、max 与 count",
        "阶段注册表至少包含 filter_even、filter_positive、square、scale、offset、unique、take、drop、prefix 与 reverse",
        "filter_even 保留偶数，filter_positive 保留正数；square、scale、offset 对每个元素做对应运算",
        "unique 先排序再去重；take 保留前 k 个，drop 丢掉前 k 个，reverse 原地反转，prefix 原地求前缀和",
        "聚合策略：sum 初值 0，product 初值 1，max 在空序列上为 0，count 统计元素个数",
        "heap 与 arena 必须产出完全相同的结果；arena 的中间缓冲区由 monotonic_buffer_resource 提供",
        "每个查询输出 mode 与 agg、trace、values、result 四行；trace 用 -> 连接规范化阶段名，带参阶段写成 take(2) 形式",
      ],
      starter:
        "#include <algorithm>\n" +
        "#include <array>\n" +
        "#include <concepts>\n" +
        "#include <cstddef>\n" +
        "#include <functional>\n" +
        "#include <iostream>\n" +
        "#include <limits>\n" +
        "#include <memory>\n" +
        "#include <memory_resource>\n" +
        "#include <numeric>\n" +
        "#include <ranges>\n" +
        "#include <string>\n" +
        "#include <string_view>\n" +
        "#include <unordered_map>\n" +
        "#include <utility>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "template <class Buffer>\n" +
        "concept IntBuffer = std::ranges::random_access_range<Buffer> &&\n" +
        "                    std::same_as<std::ranges::range_value_t<Buffer>, long long> &&\n" +
        "                    requires(Buffer buffer) { buffer.get_allocator(); };\n" +
        "\n" +
        "template <class Policy>\n" +
        "concept AggregationPolicy =\n" +
        "    requires(const Policy policy, long long acc, long long value, std::size_t count) {\n" +
        "        { Policy::name() } -> std::convertible_to<std::string>;\n" +
        "        { Policy::seed() } -> std::convertible_to<long long>;\n" +
        "        { policy.fold(acc, value) } -> std::convertible_to<long long>;\n" +
        "        { policy.finish(acc, count) } -> std::convertible_to<long long>;\n" +
        "    };\n" +
        "\n" +
        "struct SumPolicy {\n" +
        "    static std::string name() { return \"sum\"; }\n" +
        "    static long long seed() { return 0; }\n" +
        "    long long fold(long long acc, long long value) const { return acc + value; }\n" +
        "    long long finish(long long acc, std::size_t) const { return acc; }\n" +
        "};\n" +
        "\n" +
        "struct ProductPolicy {\n" +
        "    static std::string name() { return \"product\"; }\n" +
        "    static long long seed() { return 1; }\n" +
        "    long long fold(long long acc, long long value) const { return acc * value; }\n" +
        "    long long finish(long long acc, std::size_t) const { return acc; }\n" +
        "};\n" +
        "\n" +
        "struct MaxPolicy {\n" +
        "    static std::string name() { return \"max\"; }\n" +
        "    static long long seed() { return std::numeric_limits<long long>::min(); }\n" +
        "    long long fold(long long acc, long long value) const {\n" +
        "        return value > acc ? value : acc;\n" +
        "    }\n" +
        "    long long finish(long long acc, std::size_t count) const {\n" +
        "        return count == 0 ? 0 : acc;\n" +
        "    }\n" +
        "};\n" +
        "\n" +
        "struct CountPolicy {\n" +
        "    static std::string name() { return \"count\"; }\n" +
        "    static long long seed() { return 0; }\n" +
        "    long long fold(long long acc, long long) const { return acc + 1; }\n" +
        "    long long finish(long long acc, std::size_t) const { return acc; }\n" +
        "};\n" +
        "\n" +
        "template <AggregationPolicy Policy, IntBuffer Buffer>\n" +
        "long long aggregate(const Buffer& values) {\n" +
        "    // TODO: 用 Policy::seed 起步，遍历 values 调用 fold，最后用 finish 收尾\n" +
        "    (void)values;\n" +
        "    return 0;\n" +
        "}\n" +
        "\n" +
        "struct HeapStorage {\n" +
        "    using Buffer = std::vector<long long>;\n" +
        "\n" +
        "    static Buffer make(const std::vector<long long>& input, std::pmr::memory_resource*) {\n" +
        "        return input;\n" +
        "    }\n" +
        "};\n" +
        "\n" +
        "struct ArenaStorage {\n" +
        "    using Buffer = std::pmr::vector<long long>;\n" +
        "\n" +
        "    static Buffer make(const std::vector<long long>& input, std::pmr::memory_resource* resource) {\n" +
        "        return Buffer(input.begin(), input.end(), resource);\n" +
        "    }\n" +
        "};\n" +
        "\n" +
        "template <IntBuffer Buffer, std::ranges::input_range Range>\n" +
        "void replace_with(Buffer& buffer, Range&& range) {\n" +
        "    // TODO: 先把 range 收进同分配器的新缓冲区，再整体换给 buffer\n" +
        "    (void)buffer;\n" +
        "    (void)range;\n" +
        "}\n" +
        "\n" +
        "template <class Storage>\n" +
        "class Pipeline {\n" +
        "public:\n" +
        "    using Buffer = typename Storage::Buffer;\n" +
        "    using Stage = std::function<void(Buffer&)>;\n" +
        "\n" +
        "    void add(std::string label, Stage stage) {\n" +
        "        labels_.push_back(std::move(label));\n" +
        "        stages_.push_back(std::move(stage));\n" +
        "    }\n" +
        "\n" +
        "    void run(Buffer& data) const {\n" +
        "        for (const Stage& stage : stages_) {\n" +
        "            stage(data);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::string trace() const {\n" +
        "        std::string result;\n" +
        "        for (std::size_t i = 0; i < labels_.size(); ++i) {\n" +
        "            if (i != 0) {\n" +
        "                result += \"->\";\n" +
        "            }\n" +
        "            result += labels_[i];\n" +
        "        }\n" +
        "        return result;\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    std::vector<Stage> stages_;\n" +
        "    std::vector<std::string> labels_;\n" +
        "};\n" +
        "\n" +
        "enum class StageKind {\n" +
        "    FilterEven,\n" +
        "    FilterPositive,\n" +
        "    Square,\n" +
        "    Scale,\n" +
        "    Offset,\n" +
        "    Unique,\n" +
        "    Take,\n" +
        "    Drop,\n" +
        "    Prefix,\n" +
        "    Reverse,\n" +
        "};\n" +
        "\n" +
        "struct StageSpec {\n" +
        "    StageKind kind = StageKind::FilterEven;\n" +
        "    long long argument = 0;\n" +
        "    std::string label;\n" +
        "};\n" +
        "\n" +
        "struct StageInfo {\n" +
        "    StageKind kind = StageKind::FilterEven;\n" +
        "    bool needs_argument = false;\n" +
        "    std::string_view canonical;\n" +
        "};\n" +
        "\n" +
        "class StageRegistry {\n" +
        "public:\n" +
        "    StageRegistry() {\n" +
        "        add(\"filter_even\", {StageKind::FilterEven, false, \"filter_even\"});\n" +
        "        add(\"filter_positive\", {StageKind::FilterPositive, false, \"filter_positive\"});\n" +
        "        add(\"square\", {StageKind::Square, false, \"square\"});\n" +
        "        add(\"scale\", {StageKind::Scale, true, \"scale\"});\n" +
        "        add(\"offset\", {StageKind::Offset, true, \"offset\"});\n" +
        "        add(\"unique\", {StageKind::Unique, false, \"unique\"});\n" +
        "        add(\"take\", {StageKind::Take, true, \"take\"});\n" +
        "        add(\"drop\", {StageKind::Drop, true, \"drop\"});\n" +
        "        add(\"prefix\", {StageKind::Prefix, false, \"prefix\"});\n" +
        "        add(\"reverse\", {StageKind::Reverse, false, \"reverse\"});\n" +
        "    }\n" +
        "\n" +
        "    const StageInfo* find(std::string_view name) const {\n" +
        "        const auto it = entries_.find(std::string(name));\n" +
        "        return it == entries_.end() ? nullptr : it->second.get();\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    void add(std::string name, StageInfo info) {\n" +
        "        entries_.emplace(std::move(name), std::make_unique<StageInfo>(info));\n" +
        "    }\n" +
        "\n" +
        "    std::unordered_map<std::string, std::unique_ptr<StageInfo>> entries_;\n" +
        "};\n" +
        "\n" +
        "template <class Storage>\n" +
        "void append_stage(Pipeline<Storage>& pipeline, const StageSpec& spec) {\n" +
        "    const long long argument = spec.argument;\n" +
        "    (void)argument;\n" +
        "\n" +
        "    switch (spec.kind) {\n" +
        "        case StageKind::FilterEven:\n" +
        "            // TODO: 用 views::filter 保留偶数\n" +
        "            break;\n" +
        "        case StageKind::FilterPositive:\n" +
        "            // TODO: 用 views::filter 保留正数\n" +
        "            break;\n" +
        "        case StageKind::Square:\n" +
        "            // TODO: 用 views::transform 求平方\n" +
        "            break;\n" +
        "        case StageKind::Scale:\n" +
        "            // TODO: 每个元素乘以 argument\n" +
        "            break;\n" +
        "        case StageKind::Offset:\n" +
        "            // TODO: 每个元素加上 argument\n" +
        "            break;\n" +
        "        case StageKind::Unique:\n" +
        "            // TODO: 排序后去重\n" +
        "            break;\n" +
        "        case StageKind::Take:\n" +
        "            // TODO: 只保留前 argument 个\n" +
        "            break;\n" +
        "        case StageKind::Drop:\n" +
        "            // TODO: 丢掉前 argument 个\n" +
        "            break;\n" +
        "        case StageKind::Prefix:\n" +
        "            // TODO: 原地做前缀和\n" +
        "            break;\n" +
        "        case StageKind::Reverse:\n" +
        "            // TODO: 原地反转\n" +
        "            break;\n" +
        "    }\n" +
        "    (void)pipeline;\n" +
        "}\n" +
        "\n" +
        "struct Query {\n" +
        "    std::string mode;\n" +
        "    std::string aggregation;\n" +
        "    std::vector<StageSpec> stages;\n" +
        "    std::vector<long long> values;\n" +
        "};\n" +
        "\n" +
        "bool parse_query(std::istream& input, const StageRegistry& registry, Query& query) {\n" +
        "    std::size_t stage_count = 0;\n" +
        "    if (!(input >> stage_count)) {\n" +
        "        return false;\n" +
        "    }\n" +
        "    for (std::size_t i = 0; i < stage_count; ++i) {\n" +
        "        std::string name;\n" +
        "        if (!(input >> name)) {\n" +
        "            return false;\n" +
        "        }\n" +
        "        const StageInfo* info = registry.find(name);\n" +
        "        if (info == nullptr) {\n" +
        "            return false;\n" +
        "        }\n" +
        "        StageSpec spec;\n" +
        "        spec.kind = info->kind;\n" +
        "        spec.label = std::string(info->canonical);\n" +
        "        if (info->needs_argument) {\n" +
        "            long long argument = 0;\n" +
        "            if (!(input >> argument)) {\n" +
        "                return false;\n" +
        "            }\n" +
        "            spec.argument = argument;\n" +
        "            spec.label += \"(\" + std::to_string(argument) + \")\";\n" +
        "        }\n" +
        "        query.stages.push_back(std::move(spec));\n" +
        "    }\n" +
        "\n" +
        "    std::size_t value_count = 0;\n" +
        "    if (!(input >> value_count)) {\n" +
        "        return false;\n" +
        "    }\n" +
        "    query.values.resize(value_count);\n" +
        "    for (long long& value : query.values) {\n" +
        "        if (!(input >> value)) {\n" +
        "            return false;\n" +
        "        }\n" +
        "    }\n" +
        "    return true;\n" +
        "}\n" +
        "\n" +
        "template <class Buffer>\n" +
        "long long aggregate_by_name(const std::string& name, const Buffer& values) {\n" +
        "    if (name == \"sum\") {\n" +
        "        return aggregate<SumPolicy>(values);\n" +
        "    }\n" +
        "    if (name == \"product\") {\n" +
        "        return aggregate<ProductPolicy>(values);\n" +
        "    }\n" +
        "    if (name == \"max\") {\n" +
        "        return aggregate<MaxPolicy>(values);\n" +
        "    }\n" +
        "    return aggregate<CountPolicy>(values);\n" +
        "}\n" +
        "\n" +
        "template <class Storage>\n" +
        "void execute(const Query& query, std::pmr::memory_resource* resource) {\n" +
        "    Pipeline<Storage> pipeline;\n" +
        "    for (const StageSpec& spec : query.stages) {\n" +
        "        append_stage(pipeline, spec);\n" +
        "    }\n" +
        "    typename Storage::Buffer data = Storage::make(query.values, resource);\n" +
        "    pipeline.run(data);\n" +
        "    const long long result = aggregate_by_name(query.aggregation, data);\n" +
        "\n" +
        "    std::cout << \"mode=\" << query.mode << \" agg=\" << query.aggregation << '\\n';\n" +
        "    std::cout << \"trace=\" << pipeline.trace() << '\\n';\n" +
        "    std::cout << \"values=\";\n" +
        "    for (std::size_t i = 0; i < data.size(); ++i) {\n" +
        "        if (i != 0) {\n" +
        "            std::cout << ' ';\n" +
        "        }\n" +
        "        std::cout << data[i];\n" +
        "    }\n" +
        "    std::cout << '\\n';\n" +
        "    std::cout << \"result=\" << result << '\\n';\n" +
        "}\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    std::ios::sync_with_stdio(false);\n" +
        "    std::cin.tie(nullptr);\n" +
        "\n" +
        "    StageRegistry registry;\n" +
        "    alignas(std::max_align_t) std::array<std::byte, 65536> arena_buffer{};\n" +
        "    std::pmr::monotonic_buffer_resource arena(arena_buffer.data(), arena_buffer.size());\n" +
        "\n" +
        "    std::string mode;\n" +
        "    while (std::cin >> mode) {\n" +
        "        Query query;\n" +
        "        query.mode = mode;\n" +
        "        if (!(std::cin >> query.aggregation)) {\n" +
        "            break;\n" +
        "        }\n" +
        "        if (!parse_query(std::cin, registry, query)) {\n" +
        "            std::cout << \"error invalid-input\\n\";\n" +
        "            break;\n" +
        "        }\n" +
        "        if (query.mode == \"arena\") {\n" +
        "            execute<ArenaStorage>(query, &arena);\n" +
        "        } else if (query.mode == \"heap\") {\n" +
        "            execute<HeapStorage>(query, nullptr);\n" +
        "        } else {\n" +
        "            std::cout << \"error invalid-mode \" << query.mode << '\\n';\n" +
        "            break;\n" +
        "        }\n" +
        "    }\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <algorithm>\n" +
        "#include <array>\n" +
        "#include <concepts>\n" +
        "#include <cstddef>\n" +
        "#include <functional>\n" +
        "#include <iostream>\n" +
        "#include <limits>\n" +
        "#include <memory>\n" +
        "#include <memory_resource>\n" +
        "#include <numeric>\n" +
        "#include <ranges>\n" +
        "#include <string>\n" +
        "#include <string_view>\n" +
        "#include <unordered_map>\n" +
        "#include <utility>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "template <class Buffer>\n" +
        "concept IntBuffer = std::ranges::random_access_range<Buffer> &&\n" +
        "                    std::same_as<std::ranges::range_value_t<Buffer>, long long> &&\n" +
        "                    requires(Buffer buffer) { buffer.get_allocator(); };\n" +
        "\n" +
        "template <class Policy>\n" +
        "concept AggregationPolicy =\n" +
        "    requires(const Policy policy, long long acc, long long value, std::size_t count) {\n" +
        "        { Policy::name() } -> std::convertible_to<std::string>;\n" +
        "        { Policy::seed() } -> std::convertible_to<long long>;\n" +
        "        { policy.fold(acc, value) } -> std::convertible_to<long long>;\n" +
        "        { policy.finish(acc, count) } -> std::convertible_to<long long>;\n" +
        "    };\n" +
        "\n" +
        "struct SumPolicy {\n" +
        "    static std::string name() { return \"sum\"; }\n" +
        "    static long long seed() { return 0; }\n" +
        "    long long fold(long long acc, long long value) const { return acc + value; }\n" +
        "    long long finish(long long acc, std::size_t) const { return acc; }\n" +
        "};\n" +
        "\n" +
        "struct ProductPolicy {\n" +
        "    static std::string name() { return \"product\"; }\n" +
        "    static long long seed() { return 1; }\n" +
        "    long long fold(long long acc, long long value) const { return acc * value; }\n" +
        "    long long finish(long long acc, std::size_t) const { return acc; }\n" +
        "};\n" +
        "\n" +
        "struct MaxPolicy {\n" +
        "    static std::string name() { return \"max\"; }\n" +
        "    static long long seed() { return std::numeric_limits<long long>::min(); }\n" +
        "    long long fold(long long acc, long long value) const {\n" +
        "        return value > acc ? value : acc;\n" +
        "    }\n" +
        "    long long finish(long long acc, std::size_t count) const {\n" +
        "        return count == 0 ? 0 : acc;\n" +
        "    }\n" +
        "};\n" +
        "\n" +
        "struct CountPolicy {\n" +
        "    static std::string name() { return \"count\"; }\n" +
        "    static long long seed() { return 0; }\n" +
        "    long long fold(long long acc, long long) const { return acc + 1; }\n" +
        "    long long finish(long long acc, std::size_t) const { return acc; }\n" +
        "};\n" +
        "\n" +
        "template <AggregationPolicy Policy, IntBuffer Buffer>\n" +
        "long long aggregate(const Buffer& values) {\n" +
        "    Policy policy{};\n" +
        "    long long acc = Policy::seed();\n" +
        "    for (long long value : values) {\n" +
        "        acc = policy.fold(acc, value);\n" +
        "    }\n" +
        "    return policy.finish(acc, values.size());\n" +
        "}\n" +
        "\n" +
        "struct HeapStorage {\n" +
        "    using Buffer = std::vector<long long>;\n" +
        "\n" +
        "    static Buffer make(const std::vector<long long>& input, std::pmr::memory_resource*) {\n" +
        "        return input;\n" +
        "    }\n" +
        "};\n" +
        "\n" +
        "struct ArenaStorage {\n" +
        "    using Buffer = std::pmr::vector<long long>;\n" +
        "\n" +
        "    static Buffer make(const std::vector<long long>& input, std::pmr::memory_resource* resource) {\n" +
        "        return Buffer(input.begin(), input.end(), resource);\n" +
        "    }\n" +
        "};\n" +
        "\n" +
        "template <IntBuffer Buffer, std::ranges::input_range Range>\n" +
        "void replace_with(Buffer& buffer, Range&& range) {\n" +
        "    Buffer replacement(std::ranges::begin(range), std::ranges::end(range),\n" +
        "                       buffer.get_allocator());\n" +
        "    buffer = std::move(replacement);\n" +
        "}\n" +
        "\n" +
        "template <class Storage>\n" +
        "class Pipeline {\n" +
        "public:\n" +
        "    using Buffer = typename Storage::Buffer;\n" +
        "    using Stage = std::function<void(Buffer&)>;\n" +
        "\n" +
        "    void add(std::string label, Stage stage) {\n" +
        "        labels_.push_back(std::move(label));\n" +
        "        stages_.push_back(std::move(stage));\n" +
        "    }\n" +
        "\n" +
        "    void run(Buffer& data) const {\n" +
        "        for (const Stage& stage : stages_) {\n" +
        "            stage(data);\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::string trace() const {\n" +
        "        std::string result;\n" +
        "        for (std::size_t i = 0; i < labels_.size(); ++i) {\n" +
        "            if (i != 0) {\n" +
        "                result += \"->\";\n" +
        "            }\n" +
        "            result += labels_[i];\n" +
        "        }\n" +
        "        return result;\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    std::vector<Stage> stages_;\n" +
        "    std::vector<std::string> labels_;\n" +
        "};\n" +
        "\n" +
        "enum class StageKind {\n" +
        "    FilterEven,\n" +
        "    FilterPositive,\n" +
        "    Square,\n" +
        "    Scale,\n" +
        "    Offset,\n" +
        "    Unique,\n" +
        "    Take,\n" +
        "    Drop,\n" +
        "    Prefix,\n" +
        "    Reverse,\n" +
        "};\n" +
        "\n" +
        "struct StageSpec {\n" +
        "    StageKind kind = StageKind::FilterEven;\n" +
        "    long long argument = 0;\n" +
        "    std::string label;\n" +
        "};\n" +
        "\n" +
        "struct StageInfo {\n" +
        "    StageKind kind = StageKind::FilterEven;\n" +
        "    bool needs_argument = false;\n" +
        "    std::string_view canonical;\n" +
        "};\n" +
        "\n" +
        "class StageRegistry {\n" +
        "public:\n" +
        "    StageRegistry() {\n" +
        "        add(\"filter_even\", {StageKind::FilterEven, false, \"filter_even\"});\n" +
        "        add(\"filter_positive\", {StageKind::FilterPositive, false, \"filter_positive\"});\n" +
        "        add(\"square\", {StageKind::Square, false, \"square\"});\n" +
        "        add(\"scale\", {StageKind::Scale, true, \"scale\"});\n" +
        "        add(\"offset\", {StageKind::Offset, true, \"offset\"});\n" +
        "        add(\"unique\", {StageKind::Unique, false, \"unique\"});\n" +
        "        add(\"take\", {StageKind::Take, true, \"take\"});\n" +
        "        add(\"drop\", {StageKind::Drop, true, \"drop\"});\n" +
        "        add(\"prefix\", {StageKind::Prefix, false, \"prefix\"});\n" +
        "        add(\"reverse\", {StageKind::Reverse, false, \"reverse\"});\n" +
        "    }\n" +
        "\n" +
        "    const StageInfo* find(std::string_view name) const {\n" +
        "        const auto it = entries_.find(std::string(name));\n" +
        "        return it == entries_.end() ? nullptr : it->second.get();\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    void add(std::string name, StageInfo info) {\n" +
        "        entries_.emplace(std::move(name), std::make_unique<StageInfo>(info));\n" +
        "    }\n" +
        "\n" +
        "    std::unordered_map<std::string, std::unique_ptr<StageInfo>> entries_;\n" +
        "};\n" +
        "\n" +
        "template <class Storage>\n" +
        "void append_stage(Pipeline<Storage>& pipeline, const StageSpec& spec) {\n" +
        "    using Buffer = typename Storage::Buffer;\n" +
        "    const long long argument = spec.argument;\n" +
        "\n" +
        "    switch (spec.kind) {\n" +
        "        case StageKind::FilterEven:\n" +
        "            pipeline.add(spec.label, [](Buffer& values) {\n" +
        "                replace_with(values, values | std::views::filter([](long long value) {\n" +
        "                                  return value % 2 == 0;\n" +
        "                              }));\n" +
        "            });\n" +
        "            break;\n" +
        "        case StageKind::FilterPositive:\n" +
        "            pipeline.add(spec.label, [](Buffer& values) {\n" +
        "                replace_with(values, values | std::views::filter([](long long value) {\n" +
        "                                  return value > 0;\n" +
        "                              }));\n" +
        "            });\n" +
        "            break;\n" +
        "        case StageKind::Square:\n" +
        "            pipeline.add(spec.label, [](Buffer& values) {\n" +
        "                replace_with(values, values | std::views::transform([](long long value) {\n" +
        "                                  return value * value;\n" +
        "                              }));\n" +
        "            });\n" +
        "            break;\n" +
        "        case StageKind::Scale:\n" +
        "            pipeline.add(spec.label, [argument](Buffer& values) {\n" +
        "                replace_with(values, values | std::views::transform([argument](long long value) {\n" +
        "                                  return value * argument;\n" +
        "                              }));\n" +
        "            });\n" +
        "            break;\n" +
        "        case StageKind::Offset:\n" +
        "            pipeline.add(spec.label, [argument](Buffer& values) {\n" +
        "                replace_with(values, values | std::views::transform([argument](long long value) {\n" +
        "                                  return value + argument;\n" +
        "                              }));\n" +
        "            });\n" +
        "            break;\n" +
        "        case StageKind::Unique:\n" +
        "            pipeline.add(spec.label, [](Buffer& values) {\n" +
        "                std::ranges::sort(values);\n" +
        "                const auto tail = std::ranges::unique(values);\n" +
        "                values.erase(tail.begin(), tail.end());\n" +
        "            });\n" +
        "            break;\n" +
        "        case StageKind::Take:\n" +
        "            pipeline.add(spec.label, [argument](Buffer& values) {\n" +
        "                if (argument < 0) {\n" +
        "                    return;\n" +
        "                }\n" +
        "                const std::size_t limit = static_cast<std::size_t>(argument);\n" +
        "                if (values.size() > limit) {\n" +
        "                    values.resize(limit);\n" +
        "                }\n" +
        "            });\n" +
        "            break;\n" +
        "        case StageKind::Drop:\n" +
        "            pipeline.add(spec.label, [argument](Buffer& values) {\n" +
        "                if (argument <= 0) {\n" +
        "                    return;\n" +
        "                }\n" +
        "                const std::size_t count =\n" +
        "                    std::min(static_cast<std::size_t>(argument), values.size());\n" +
        "                values.erase(values.begin(),\n" +
        "                             values.begin() + static_cast<std::ptrdiff_t>(count));\n" +
        "            });\n" +
        "            break;\n" +
        "        case StageKind::Prefix:\n" +
        "            pipeline.add(spec.label, [](Buffer& values) {\n" +
        "                std::partial_sum(values.begin(), values.end(), values.begin());\n" +
        "            });\n" +
        "            break;\n" +
        "        case StageKind::Reverse:\n" +
        "            pipeline.add(spec.label, [](Buffer& values) {\n" +
        "                std::ranges::reverse(values);\n" +
        "            });\n" +
        "            break;\n" +
        "    }\n" +
        "}\n" +
        "\n" +
        "struct Query {\n" +
        "    std::string mode;\n" +
        "    std::string aggregation;\n" +
        "    std::vector<StageSpec> stages;\n" +
        "    std::vector<long long> values;\n" +
        "};\n" +
        "\n" +
        "bool parse_query(std::istream& input, const StageRegistry& registry, Query& query) {\n" +
        "    std::size_t stage_count = 0;\n" +
        "    if (!(input >> stage_count)) {\n" +
        "        return false;\n" +
        "    }\n" +
        "    for (std::size_t i = 0; i < stage_count; ++i) {\n" +
        "        std::string name;\n" +
        "        if (!(input >> name)) {\n" +
        "            return false;\n" +
        "        }\n" +
        "        const StageInfo* info = registry.find(name);\n" +
        "        if (info == nullptr) {\n" +
        "            return false;\n" +
        "        }\n" +
        "        StageSpec spec;\n" +
        "        spec.kind = info->kind;\n" +
        "        spec.label = std::string(info->canonical);\n" +
        "        if (info->needs_argument) {\n" +
        "            long long argument = 0;\n" +
        "            if (!(input >> argument)) {\n" +
        "                return false;\n" +
        "            }\n" +
        "            spec.argument = argument;\n" +
        "            spec.label += \"(\" + std::to_string(argument) + \")\";\n" +
        "        }\n" +
        "        query.stages.push_back(std::move(spec));\n" +
        "    }\n" +
        "\n" +
        "    std::size_t value_count = 0;\n" +
        "    if (!(input >> value_count)) {\n" +
        "        return false;\n" +
        "    }\n" +
        "    query.values.resize(value_count);\n" +
        "    for (long long& value : query.values) {\n" +
        "        if (!(input >> value)) {\n" +
        "            return false;\n" +
        "        }\n" +
        "    }\n" +
        "    return true;\n" +
        "}\n" +
        "\n" +
        "template <class Buffer>\n" +
        "long long aggregate_by_name(const std::string& name, const Buffer& values) {\n" +
        "    if (name == \"sum\") {\n" +
        "        return aggregate<SumPolicy>(values);\n" +
        "    }\n" +
        "    if (name == \"product\") {\n" +
        "        return aggregate<ProductPolicy>(values);\n" +
        "    }\n" +
        "    if (name == \"max\") {\n" +
        "        return aggregate<MaxPolicy>(values);\n" +
        "    }\n" +
        "    return aggregate<CountPolicy>(values);\n" +
        "}\n" +
        "\n" +
        "template <class Storage>\n" +
        "void execute(const Query& query, std::pmr::memory_resource* resource) {\n" +
        "    Pipeline<Storage> pipeline;\n" +
        "    for (const StageSpec& spec : query.stages) {\n" +
        "        append_stage(pipeline, spec);\n" +
        "    }\n" +
        "    typename Storage::Buffer data = Storage::make(query.values, resource);\n" +
        "    pipeline.run(data);\n" +
        "    const long long result = aggregate_by_name(query.aggregation, data);\n" +
        "\n" +
        "    std::cout << \"mode=\" << query.mode << \" agg=\" << query.aggregation << '\\n';\n" +
        "    std::cout << \"trace=\" << pipeline.trace() << '\\n';\n" +
        "    std::cout << \"values=\";\n" +
        "    for (std::size_t i = 0; i < data.size(); ++i) {\n" +
        "        if (i != 0) {\n" +
        "            std::cout << ' ';\n" +
        "        }\n" +
        "        std::cout << data[i];\n" +
        "    }\n" +
        "    std::cout << '\\n';\n" +
        "    std::cout << \"result=\" << result << '\\n';\n" +
        "}\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    std::ios::sync_with_stdio(false);\n" +
        "    std::cin.tie(nullptr);\n" +
        "\n" +
        "    StageRegistry registry;\n" +
        "    alignas(std::max_align_t) std::array<std::byte, 65536> arena_buffer{};\n" +
        "    std::pmr::monotonic_buffer_resource arena(arena_buffer.data(), arena_buffer.size());\n" +
        "\n" +
        "    std::string mode;\n" +
        "    while (std::cin >> mode) {\n" +
        "        Query query;\n" +
        "        query.mode = mode;\n" +
        "        if (!(std::cin >> query.aggregation)) {\n" +
        "            break;\n" +
        "        }\n" +
        "        if (!parse_query(std::cin, registry, query)) {\n" +
        "            std::cout << \"error invalid-input\\n\";\n" +
        "            break;\n" +
        "        }\n" +
        "        if (query.mode == \"arena\") {\n" +
        "            execute<ArenaStorage>(query, &arena);\n" +
        "        } else if (query.mode == \"heap\") {\n" +
        "            execute<HeapStorage>(query, nullptr);\n" +
        "        } else {\n" +
        "            std::cout << \"error invalid-mode \" << query.mode << '\\n';\n" +
        "            break;\n" +
        "        }\n" +
        "    }\n" +
        "    return 0;\n" +
        "}\n",
      hint: "replace_with 先用 buffer.get_allocator() 构造同分配器的新缓冲区，把视图元素收进去，再移动赋值回 buffer，避免边遍历边改自身。过滤与映射直接用 views::filter 和 views::transform；unique 用 ranges::sort 加 ranges::unique 后 erase；take 用 resize，drop 用 erase；prefix 用 partial_sum，reverse 用 ranges::reverse。聚合从 Policy::seed() 起步，循环调用 fold，最后 finish。",
      success: "你能用概念把接口错误提前，用范围把算法写成声明式，用策略替换聚合，还能让同一套代码跑在两种分配器上。接下来把异常、线程与重试组合起来，处理真实系统中的失败。",
      tests: [
        {
          name: "偶数平方取前二求和",
          stdin:
            "heap sum 3 filter_even square take 2 6 1 2 3 4 5 6\n",
          expected:
            "mode=heap agg=sum\n" +
            "trace=filter_even->square->take(2)\n" +
            "values=4 16\n" +
            "result=20\n",
        },
        {
          name: "arena 上的偏移缩放求最大",
          stdin:
            "arena max 2 offset -10 scale 2 3 1 2 3\n",
          expected:
            "mode=arena agg=max\n" +
            "trace=offset(-10)->scale(2)\n" +
            "values=-18 -16 -14\n" +
            "result=-14\n",
        },
        {
          name: "去重反转前缀和",
          stdin:
            "heap sum 3 unique reverse prefix 5 3 1 3 2 2\n",
          expected:
            "mode=heap agg=sum\n" +
            "trace=unique->reverse->prefix\n" +
            "values=3 5 6\n" +
            "result=14\n",
        },
        {
          name: "正数丢弃取二后计数",
          stdin:
            "arena count 3 filter_positive drop 1 take 2 5 -1 5 0 7 9\n",
          expected:
            "mode=arena agg=count\n" +
            "trace=filter_positive->drop(1)->take(2)\n" +
            "values=7 9\n" +
            "result=2\n",
        },
        {
          name: "同一程序内多查询与两种存储",
          stdin:
            "heap product 2 square offset -1 4 2 3 4 5\n" +
            "arena sum 2 filter_positive take 10 3 -2 4 6\n",
          expected:
            "mode=heap agg=product\n" +
            "trace=square->offset(-1)\n" +
            "values=3 8 15 24\n" +
            "result=8640\n" +
            "mode=arena agg=sum\n" +
            "trace=filter_positive->take(10)\n" +
            "values=4 6\n" +
            "result=10\n",
        },
      ],
    },
  },

  {
    id: "project-modern-errors",
    moduleId: "modern-errors",
    trackId: "modern",
    title: "可靠并发队列：重试、结果与 RAII",
    subtitle: "用互斥量与条件变量驱动工作线程，把文件式错误、重试与 expected 风格结果收敛成确定输出。",
    minutes: 75,
    difficulty: 4,
    tags: [
      "并发队列",
      "异常安全",
      "Result",
      "RAII",
      "重试策略",
    ],
    objectives: [
      "用 mutex 与 condition_variable 实现可关闭的阻塞任务队列",
      "用 expected 风格的 Result 表达成功或失败，把异常挡在工作线程边界内",
      "用 RAII 管理线程、活动计数与资源，保证异常路径正确收尾",
      "按错误类别决定是否重试，并以排序输出消除调度不确定性",
    ],
    overview: [
      "这个项目把异常、expected 风格返回值、RAII、线程与条件变量放进一个可靠的任务执行器。主线程解析 workers、limit 与 job 行，把所有任务压入队列，然后启动固定数量的工作线程；每个线程循环取任务、执行、把结果写回自己的槽位。",
      "TaskQueue 用 mutex 保护 std::queue，用 condition_variable 等待「队列非空或已关闭」。close 之后 pop 仍会清空剩余任务，队列为空时才返回 false，因此不会丢任务，也不会让工作线程永久阻塞。",
      "错误模型分两层：底层 perform 用 TaskError 抛出带类别与可重试标记的失败；上层 process_job 捕获它，把永久错误立即转成 Failure，把瞬时错误在尝试次数内重试，最终统一装进 Result。Result 用 variant 保存值或 Failure，提供 has_value、value 与 failure。",
      "文件系统语义用路径前缀模拟：deny/ 永久拒绝，missing/ 永久缺失，flaky/ 第一次瞬时失败、第二次成功，超过 limit 的请求持续报配额错误。ActiveGuard 在每次尝试开始时增加活动计数、结束时减少，异常展开也会执行析构。",
      "输出只由主线程负责：所有结果按 id 排序后打印，再汇总成功、失败、字节、重试与守卫次数。工作线程的调度顺序、完成先后都不会改变一行输出，这让并发程序可以被逐行断言。",
    ],
    exercise: {
      title: "带重试的并发任务执行器",
      brief:
        "实现一个带重试的并发任务执行器：工作线程从互斥量与条件变量保护的队列中取任务，按路径前缀与配额模拟文件读写错误，区分永久失败与可重试失败，并用 expected 风格的 Result 收集结果。线程与活动计数由 RAII 管理，异常不得穿出工作线程。主线程等待全部任务结束后按 id 排序输出，再汇总成功数、失败数、字节数、重试次数与守卫次数。",
      requirements: [
        "输入先给 workers 与 limit，再给若干 job 行，遇到 run 或文件结束开始执行；workers 限制在 1 到 8",
        "job 行格式为 job id op path size attempts；op 只接受 read 与 write，attempts 在 1 到 8，非法行输出 parse_error 加原因并跳过",
        "路径以 deny/ 开头时每次尝试都抛永久 permission_denied；以 missing/ 开头时抛永久 not_found",
        "路径以 flaky/ 开头时第一次尝试抛瞬时 no_space，第二次起成功；size 大于 limit 时每次尝试都抛瞬时 no_space",
        "TaskQueue 用 mutex 与 condition_variable 阻塞等待，close 后仍处理完剩余任务，队列为空时 pop 返回 false",
        "工作线程必须捕获 TaskError 与其它异常并转成 Failure，任何异常都不得穿出线程函数",
        "ThreadGroup 在析构时 join 所有线程；ActiveGuard 在每次尝试期间维护活动计数与守卫计数，异常展开也要递减",
        "结果按 id 字典序输出：成功为 ok id op attempts bytes，失败为 err id attempts code，最后输出 summary 汇总 total、ok、err、bytes、retries、guards",
      ],
      starter:
        "#include <algorithm>\n" +
        "#include <atomic>\n" +
        "#include <condition_variable>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <mutex>\n" +
        "#include <numeric>\n" +
        "#include <optional>\n" +
        "#include <queue>\n" +
        "#include <sstream>\n" +
        "#include <stdexcept>\n" +
        "#include <string>\n" +
        "#include <thread>\n" +
        "#include <utility>\n" +
        "#include <variant>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "enum class ErrorCode {\n" +
        "    NotFound,\n" +
        "    PermissionDenied,\n" +
        "    NoSpace,\n" +
        "    Invalid,\n" +
        "    Internal,\n" +
        "};\n" +
        "\n" +
        "std::string code_name(ErrorCode code) {\n" +
        "    switch (code) {\n" +
        "        case ErrorCode::NotFound:\n" +
        "            return \"not_found\";\n" +
        "        case ErrorCode::PermissionDenied:\n" +
        "            return \"permission_denied\";\n" +
        "        case ErrorCode::NoSpace:\n" +
        "            return \"no_space\";\n" +
        "        case ErrorCode::Invalid:\n" +
        "            return \"invalid\";\n" +
        "        case ErrorCode::Internal:\n" +
        "            return \"internal\";\n" +
        "    }\n" +
        "    return \"internal\";\n" +
        "}\n" +
        "\n" +
        "struct Failure {\n" +
        "    ErrorCode code = ErrorCode::Internal;\n" +
        "    std::string detail;\n" +
        "    int attempts = 0;\n" +
        "};\n" +
        "\n" +
        "template <class T>\n" +
        "class Result {\n" +
        "public:\n" +
        "    Result(T value) : data_(std::in_place_index<0>, std::move(value)) {}\n" +
        "    Result(Failure failure) : data_(std::in_place_index<1>, std::move(failure)) {}\n" +
        "\n" +
        "    bool has_value() const { return data_.index() == 0; }\n" +
        "    explicit operator bool() const { return has_value(); }\n" +
        "\n" +
        "    const T& value() const {\n" +
        "        if (!has_value()) {\n" +
        "            throw std::logic_error(\"result has no value\");\n" +
        "        }\n" +
        "        return std::get<0>(data_);\n" +
        "    }\n" +
        "\n" +
        "    T& value() {\n" +
        "        if (!has_value()) {\n" +
        "            throw std::logic_error(\"result has no value\");\n" +
        "        }\n" +
        "        return std::get<0>(data_);\n" +
        "    }\n" +
        "\n" +
        "    const Failure& failure() const {\n" +
        "        if (has_value()) {\n" +
        "            throw std::logic_error(\"result has no failure\");\n" +
        "        }\n" +
        "        return std::get<1>(data_);\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    std::variant<T, Failure> data_;\n" +
        "};\n" +
        "\n" +
        "class TaskError : public std::runtime_error {\n" +
        "public:\n" +
        "    TaskError(ErrorCode code, bool transient, const std::string& detail)\n" +
        "        : std::runtime_error(detail), code_(code), transient_(transient) {}\n" +
        "\n" +
        "    ErrorCode code() const { return code_; }\n" +
        "    bool transient() const { return transient_; }\n" +
        "\n" +
        "private:\n" +
        "    ErrorCode code_;\n" +
        "    bool transient_;\n" +
        "};\n" +
        "\n" +
        "struct Job {\n" +
        "    std::string id;\n" +
        "    std::string op;\n" +
        "    std::string path;\n" +
        "    long long size = 0;\n" +
        "    int max_attempts = 1;\n" +
        "    std::size_t index = 0;\n" +
        "};\n" +
        "\n" +
        "struct Report {\n" +
        "    std::string id;\n" +
        "    std::string op;\n" +
        "    int attempts = 0;\n" +
        "    long long bytes = 0;\n" +
        "};\n" +
        "\n" +
        "class TaskQueue {\n" +
        "public:\n" +
        "    void push(Job job) {\n" +
        "        // TODO: 加锁入队，然后 notify_one 唤醒一个工作者\n" +
        "        (void)job;\n" +
        "    }\n" +
        "\n" +
        "    bool pop(Job& job) {\n" +
        "        // TODO: 用 condition_variable 等待；关闭且队列为空时返回 false\n" +
        "        (void)job;\n" +
        "        return false;\n" +
        "    }\n" +
        "\n" +
        "    void close() {\n" +
        "        // TODO: 在锁内置 closed_，再 notify_all 唤醒全部工作者\n" +
        "        (void)closed_;\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    std::mutex mutex_;\n" +
        "    std::condition_variable cv_;\n" +
        "    std::queue<Job> jobs_;\n" +
        "    bool closed_ = false;\n" +
        "};\n" +
        "\n" +
        "class ThreadGroup {\n" +
        "public:\n" +
        "    ThreadGroup() = default;\n" +
        "    ThreadGroup(const ThreadGroup&) = delete;\n" +
        "    ThreadGroup& operator=(const ThreadGroup&) = delete;\n" +
        "\n" +
        "    template <class Fn>\n" +
        "    void spawn(Fn&& fn) {\n" +
        "        threads_.emplace_back(std::forward<Fn>(fn));\n" +
        "    }\n" +
        "\n" +
        "    void join() {\n" +
        "        for (std::thread& thread : threads_) {\n" +
        "            if (thread.joinable()) {\n" +
        "                thread.join();\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    ~ThreadGroup() { join(); }\n" +
        "\n" +
        "private:\n" +
        "    std::vector<std::thread> threads_;\n" +
        "};\n" +
        "\n" +
        "class ActiveGuard {\n" +
        "public:\n" +
        "    ActiveGuard(std::atomic<int>& active, std::atomic<int>& guards)\n" +
        "        : active_(active), guards_(guards) {\n" +
        "        // TODO: active_ 与 guards_ 各自加一\n" +
        "        (void)active_;\n" +
        "        (void)guards_;\n" +
        "    }\n" +
        "\n" +
        "    ActiveGuard(const ActiveGuard&) = delete;\n" +
        "    ActiveGuard& operator=(const ActiveGuard&) = delete;\n" +
        "\n" +
        "    ~ActiveGuard() {\n" +
        "        // TODO: active_ 减一，异常路径也必须执行到这里\n" +
        "        (void)active_;\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    std::atomic<int>& active_;\n" +
        "    std::atomic<int>& guards_;\n" +
        "};\n" +
        "\n" +
        "[[maybe_unused]] long long perform(const Job& job, int attempt, long long limit) {\n" +
        "    // TODO: 按 deny/、missing/、flaky/ 与 limit 规则抛出 TaskError 或返回字节数\n" +
        "    (void)job;\n" +
        "    (void)attempt;\n" +
        "    (void)limit;\n" +
        "    return 0;\n" +
        "}\n" +
        "\n" +
        "Result<Report> process_job(const Job& job, long long limit, std::atomic<int>& active,\n" +
        "                           std::atomic<int>& guards) {\n" +
        "    // TODO: 在重试循环里用 ActiveGuard 包住每次尝试，\n" +
        "    //       捕获 TaskError，可重试且未到上限就继续，否则转成 Failure\n" +
        "    (void)job;\n" +
        "    (void)limit;\n" +
        "    (void)active;\n" +
        "    (void)guards;\n" +
        "    return Failure{ErrorCode::Internal, \"not implemented\", 0};\n" +
        "}\n" +
        "\n" +
        "Result<Job> parse_job_line(const std::string& line) {\n" +
        "    // TODO: 解析 job 行，校验操作名、大小、尝试次数与多余字段\n" +
        "    (void)line;\n" +
        "    return Failure{ErrorCode::Invalid, \"not implemented\", 0};\n" +
        "}\n" +
        "\n" +
        "void print_report(const Job& job, const Result<Report>& result) {\n" +
        "    if (result) {\n" +
        "        const Report& report = result.value();\n" +
        "        std::cout << \"ok \" << report.id << ' ' << report.op\n" +
        "                  << \" attempts=\" << report.attempts\n" +
        "                  << \" bytes=\" << report.bytes << '\\n';\n" +
        "    } else {\n" +
        "        const Failure& failure = result.failure();\n" +
        "        std::cout << \"err \" << job.id << \" attempts=\" << failure.attempts\n" +
        "                  << \" code=\" << code_name(failure.code) << '\\n';\n" +
        "    }\n" +
        "}\n" +
        "\n" +
        "void print_summary(const std::vector<Job>& jobs,\n" +
        "                   const std::vector<std::optional<Result<Report>>>& results,\n" +
        "                   int guards) {\n" +
        "    long long ok = 0;\n" +
        "    long long err = 0;\n" +
        "    long long bytes = 0;\n" +
        "    long long retries = 0;\n" +
        "    for (const std::optional<Result<Report>>& slot : results) {\n" +
        "        if (!slot) {\n" +
        "            continue;\n" +
        "        }\n" +
        "        if (*slot) {\n" +
        "            const Report& report = slot->value();\n" +
        "            ++ok;\n" +
        "            bytes += report.bytes;\n" +
        "            retries += report.attempts - 1;\n" +
        "        } else {\n" +
        "            const Failure& failure = slot->failure();\n" +
        "            ++err;\n" +
        "            retries += failure.attempts > 0 ? failure.attempts - 1 : 0;\n" +
        "        }\n" +
        "    }\n" +
        "    std::cout << \"summary total=\" << jobs.size() << \" ok=\" << ok << \" err=\" << err\n" +
        "              << \" bytes=\" << bytes << \" retries=\" << retries\n" +
        "              << \" guards=\" << guards << '\\n';\n" +
        "}\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    std::ios::sync_with_stdio(false);\n" +
        "    std::cin.tie(nullptr);\n" +
        "\n" +
        "    int workers = 1;\n" +
        "    long long limit = 100;\n" +
        "    std::vector<Job> jobs;\n" +
        "    std::string line;\n" +
        "\n" +
        "    while (std::getline(std::cin, line)) {\n" +
        "        std::istringstream input(line);\n" +
        "        std::string tag;\n" +
        "        if (!(input >> tag)) {\n" +
        "            continue;\n" +
        "        }\n" +
        "        if (tag == \"workers\") {\n" +
        "            int value = 1;\n" +
        "            if (input >> value) {\n" +
        "                workers = std::clamp(value, 1, 8);\n" +
        "            }\n" +
        "        } else if (tag == \"limit\") {\n" +
        "            long long value = 100;\n" +
        "            if (input >> value) {\n" +
        "                limit = std::max(0LL, value);\n" +
        "            }\n" +
        "        } else if (tag == \"job\") {\n" +
        "            Result<Job> parsed = parse_job_line(line);\n" +
        "            if (parsed) {\n" +
        "                Job job = std::move(parsed.value());\n" +
        "                job.index = jobs.size();\n" +
        "                jobs.push_back(std::move(job));\n" +
        "            } else {\n" +
        "                std::cout << \"parse_error \" << parsed.failure().detail << '\\n';\n" +
        "            }\n" +
        "        } else if (tag == \"run\") {\n" +
        "            break;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    TaskQueue queue;\n" +
        "    for (const Job& job : jobs) {\n" +
        "        queue.push(job);\n" +
        "    }\n" +
        "\n" +
        "    std::vector<std::optional<Result<Report>>> results(jobs.size());\n" +
        "    std::atomic<int> active{0};\n" +
        "    std::atomic<int> guards{0};\n" +
        "\n" +
        "    ThreadGroup threads;\n" +
        "    for (int i = 0; i < workers; ++i) {\n" +
        "        threads.spawn([&queue, &results, limit, &active, &guards] {\n" +
        "            Job job;\n" +
        "            while (queue.pop(job)) {\n" +
        "                results[job.index] = process_job(job, limit, active, guards);\n" +
        "            }\n" +
        "        });\n" +
        "    }\n" +
        "    queue.close();\n" +
        "    threads.join();\n" +
        "\n" +
        "    std::vector<std::size_t> order(jobs.size());\n" +
        "    std::iota(order.begin(), order.end(), std::size_t{0});\n" +
        "    std::sort(order.begin(), order.end(), [&jobs](std::size_t lhs, std::size_t rhs) {\n" +
        "        return jobs[lhs].id < jobs[rhs].id;\n" +
        "    });\n" +
        "\n" +
        "    for (std::size_t index : order) {\n" +
        "        if (results[index]) {\n" +
        "            print_report(jobs[index], *results[index]);\n" +
        "        }\n" +
        "    }\n" +
        "    print_summary(jobs, results, guards.load());\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <algorithm>\n" +
        "#include <atomic>\n" +
        "#include <condition_variable>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <mutex>\n" +
        "#include <numeric>\n" +
        "#include <optional>\n" +
        "#include <queue>\n" +
        "#include <sstream>\n" +
        "#include <stdexcept>\n" +
        "#include <string>\n" +
        "#include <thread>\n" +
        "#include <utility>\n" +
        "#include <variant>\n" +
        "#include <vector>\n" +
        "\n" +
        "namespace {\n" +
        "\n" +
        "enum class ErrorCode {\n" +
        "    NotFound,\n" +
        "    PermissionDenied,\n" +
        "    NoSpace,\n" +
        "    Invalid,\n" +
        "    Internal,\n" +
        "};\n" +
        "\n" +
        "std::string code_name(ErrorCode code) {\n" +
        "    switch (code) {\n" +
        "        case ErrorCode::NotFound:\n" +
        "            return \"not_found\";\n" +
        "        case ErrorCode::PermissionDenied:\n" +
        "            return \"permission_denied\";\n" +
        "        case ErrorCode::NoSpace:\n" +
        "            return \"no_space\";\n" +
        "        case ErrorCode::Invalid:\n" +
        "            return \"invalid\";\n" +
        "        case ErrorCode::Internal:\n" +
        "            return \"internal\";\n" +
        "    }\n" +
        "    return \"internal\";\n" +
        "}\n" +
        "\n" +
        "struct Failure {\n" +
        "    ErrorCode code = ErrorCode::Internal;\n" +
        "    std::string detail;\n" +
        "    int attempts = 0;\n" +
        "};\n" +
        "\n" +
        "template <class T>\n" +
        "class Result {\n" +
        "public:\n" +
        "    Result(T value) : data_(std::in_place_index<0>, std::move(value)) {}\n" +
        "    Result(Failure failure) : data_(std::in_place_index<1>, std::move(failure)) {}\n" +
        "\n" +
        "    bool has_value() const { return data_.index() == 0; }\n" +
        "    explicit operator bool() const { return has_value(); }\n" +
        "\n" +
        "    const T& value() const {\n" +
        "        if (!has_value()) {\n" +
        "            throw std::logic_error(\"result has no value\");\n" +
        "        }\n" +
        "        return std::get<0>(data_);\n" +
        "    }\n" +
        "\n" +
        "    T& value() {\n" +
        "        if (!has_value()) {\n" +
        "            throw std::logic_error(\"result has no value\");\n" +
        "        }\n" +
        "        return std::get<0>(data_);\n" +
        "    }\n" +
        "\n" +
        "    const Failure& failure() const {\n" +
        "        if (has_value()) {\n" +
        "            throw std::logic_error(\"result has no failure\");\n" +
        "        }\n" +
        "        return std::get<1>(data_);\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    std::variant<T, Failure> data_;\n" +
        "};\n" +
        "\n" +
        "class TaskError : public std::runtime_error {\n" +
        "public:\n" +
        "    TaskError(ErrorCode code, bool transient, const std::string& detail)\n" +
        "        : std::runtime_error(detail), code_(code), transient_(transient) {}\n" +
        "\n" +
        "    ErrorCode code() const { return code_; }\n" +
        "    bool transient() const { return transient_; }\n" +
        "\n" +
        "private:\n" +
        "    ErrorCode code_;\n" +
        "    bool transient_;\n" +
        "};\n" +
        "\n" +
        "struct Job {\n" +
        "    std::string id;\n" +
        "    std::string op;\n" +
        "    std::string path;\n" +
        "    long long size = 0;\n" +
        "    int max_attempts = 1;\n" +
        "    std::size_t index = 0;\n" +
        "};\n" +
        "\n" +
        "struct Report {\n" +
        "    std::string id;\n" +
        "    std::string op;\n" +
        "    int attempts = 0;\n" +
        "    long long bytes = 0;\n" +
        "};\n" +
        "\n" +
        "class TaskQueue {\n" +
        "public:\n" +
        "    void push(Job job) {\n" +
        "        {\n" +
        "            std::lock_guard<std::mutex> lock(mutex_);\n" +
        "            jobs_.push(std::move(job));\n" +
        "        }\n" +
        "        cv_.notify_one();\n" +
        "    }\n" +
        "\n" +
        "    bool pop(Job& job) {\n" +
        "        std::unique_lock<std::mutex> lock(mutex_);\n" +
        "        cv_.wait(lock, [this] { return closed_ || !jobs_.empty(); });\n" +
        "        if (jobs_.empty()) {\n" +
        "            return false;\n" +
        "        }\n" +
        "        job = std::move(jobs_.front());\n" +
        "        jobs_.pop();\n" +
        "        return true;\n" +
        "    }\n" +
        "\n" +
        "    void close() {\n" +
        "        {\n" +
        "            std::lock_guard<std::mutex> lock(mutex_);\n" +
        "            closed_ = true;\n" +
        "        }\n" +
        "        cv_.notify_all();\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    std::mutex mutex_;\n" +
        "    std::condition_variable cv_;\n" +
        "    std::queue<Job> jobs_;\n" +
        "    bool closed_ = false;\n" +
        "};\n" +
        "\n" +
        "class ThreadGroup {\n" +
        "public:\n" +
        "    ThreadGroup() = default;\n" +
        "    ThreadGroup(const ThreadGroup&) = delete;\n" +
        "    ThreadGroup& operator=(const ThreadGroup&) = delete;\n" +
        "\n" +
        "    template <class Fn>\n" +
        "    void spawn(Fn&& fn) {\n" +
        "        threads_.emplace_back(std::forward<Fn>(fn));\n" +
        "    }\n" +
        "\n" +
        "    void join() {\n" +
        "        for (std::thread& thread : threads_) {\n" +
        "            if (thread.joinable()) {\n" +
        "                thread.join();\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    ~ThreadGroup() { join(); }\n" +
        "\n" +
        "private:\n" +
        "    std::vector<std::thread> threads_;\n" +
        "};\n" +
        "\n" +
        "class ActiveGuard {\n" +
        "public:\n" +
        "    ActiveGuard(std::atomic<int>& active, std::atomic<int>& guards)\n" +
        "        : active_(active), guards_(guards) {\n" +
        "        active_.fetch_add(1, std::memory_order_relaxed);\n" +
        "        guards_.fetch_add(1, std::memory_order_relaxed);\n" +
        "    }\n" +
        "\n" +
        "    ActiveGuard(const ActiveGuard&) = delete;\n" +
        "    ActiveGuard& operator=(const ActiveGuard&) = delete;\n" +
        "\n" +
        "    ~ActiveGuard() { active_.fetch_sub(1, std::memory_order_relaxed); }\n" +
        "\n" +
        "private:\n" +
        "    std::atomic<int>& active_;\n" +
        "    std::atomic<int>& guards_;\n" +
        "};\n" +
        "\n" +
        "long long perform(const Job& job, int attempt, long long limit) {\n" +
        "    if (job.path.starts_with(\"deny/\")) {\n" +
        "        throw TaskError(ErrorCode::PermissionDenied, false,\n" +
        "                        \"permission denied: \" + job.path);\n" +
        "    }\n" +
        "    if (job.path.starts_with(\"missing/\")) {\n" +
        "        throw TaskError(ErrorCode::NotFound, false, \"not found: \" + job.path);\n" +
        "    }\n" +
        "    if (job.path.starts_with(\"flaky/\") && attempt == 1) {\n" +
        "        throw TaskError(ErrorCode::NoSpace, true, \"transient no space: \" + job.path);\n" +
        "    }\n" +
        "    if (job.size > limit) {\n" +
        "        throw TaskError(ErrorCode::NoSpace, true, \"quota exceeded: \" + job.path);\n" +
        "    }\n" +
        "    return job.size;\n" +
        "}\n" +
        "\n" +
        "Result<Report> process_job(const Job& job, long long limit, std::atomic<int>& active,\n" +
        "                           std::atomic<int>& guards) {\n" +
        "    for (int attempt = 1; attempt <= job.max_attempts; ++attempt) {\n" +
        "        try {\n" +
        "            ActiveGuard guard(active, guards);\n" +
        "            const long long bytes = perform(job, attempt, limit);\n" +
        "            return Report{job.id, job.op, attempt, bytes};\n" +
        "        } catch (const TaskError& error) {\n" +
        "            if (!error.transient() || attempt == job.max_attempts) {\n" +
        "                return Failure{error.code(), error.what(), attempt};\n" +
        "            }\n" +
        "        } catch (const std::exception& error) {\n" +
        "            return Failure{ErrorCode::Internal, error.what(), attempt};\n" +
        "        } catch (...) {\n" +
        "            return Failure{ErrorCode::Internal, \"unknown failure\", attempt};\n" +
        "        }\n" +
        "    }\n" +
        "    return Failure{ErrorCode::Internal, \"retry loop exhausted\", job.max_attempts};\n" +
        "}\n" +
        "\n" +
        "Result<Job> parse_job_line(const std::string& line) {\n" +
        "    std::istringstream input(line);\n" +
        "    std::string tag;\n" +
        "    if (!(input >> tag) || tag != \"job\") {\n" +
        "        return Failure{ErrorCode::Invalid, \"expected_job\", 0};\n" +
        "    }\n" +
        "    Job job;\n" +
        "    if (!(input >> job.id >> job.op >> job.path >> job.size >> job.max_attempts)) {\n" +
        "        return Failure{ErrorCode::Invalid, \"missing_fields\", 0};\n" +
        "    }\n" +
        "    if (job.op != \"read\" && job.op != \"write\") {\n" +
        "        return Failure{ErrorCode::Invalid, \"invalid_operation\", 0};\n" +
        "    }\n" +
        "    if (job.size < 0) {\n" +
        "        return Failure{ErrorCode::Invalid, \"invalid_size\", 0};\n" +
        "    }\n" +
        "    if (job.max_attempts < 1 || job.max_attempts > 8) {\n" +
        "        return Failure{ErrorCode::Invalid, \"invalid_attempts\", 0};\n" +
        "    }\n" +
        "    std::string extra;\n" +
        "    if (input >> extra) {\n" +
        "        return Failure{ErrorCode::Invalid, \"trailing_tokens\", 0};\n" +
        "    }\n" +
        "    return job;\n" +
        "}\n" +
        "\n" +
        "void print_report(const Job& job, const Result<Report>& result) {\n" +
        "    if (result) {\n" +
        "        const Report& report = result.value();\n" +
        "        std::cout << \"ok \" << report.id << ' ' << report.op\n" +
        "                  << \" attempts=\" << report.attempts\n" +
        "                  << \" bytes=\" << report.bytes << '\\n';\n" +
        "    } else {\n" +
        "        const Failure& failure = result.failure();\n" +
        "        std::cout << \"err \" << job.id << \" attempts=\" << failure.attempts\n" +
        "                  << \" code=\" << code_name(failure.code) << '\\n';\n" +
        "    }\n" +
        "}\n" +
        "\n" +
        "void print_summary(const std::vector<Job>& jobs,\n" +
        "                   const std::vector<std::optional<Result<Report>>>& results,\n" +
        "                   int guards) {\n" +
        "    long long ok = 0;\n" +
        "    long long err = 0;\n" +
        "    long long bytes = 0;\n" +
        "    long long retries = 0;\n" +
        "    for (const std::optional<Result<Report>>& slot : results) {\n" +
        "        if (!slot) {\n" +
        "            continue;\n" +
        "        }\n" +
        "        if (*slot) {\n" +
        "            const Report& report = slot->value();\n" +
        "            ++ok;\n" +
        "            bytes += report.bytes;\n" +
        "            retries += report.attempts - 1;\n" +
        "        } else {\n" +
        "            const Failure& failure = slot->failure();\n" +
        "            ++err;\n" +
        "            retries += failure.attempts > 0 ? failure.attempts - 1 : 0;\n" +
        "        }\n" +
        "    }\n" +
        "    std::cout << \"summary total=\" << jobs.size() << \" ok=\" << ok << \" err=\" << err\n" +
        "              << \" bytes=\" << bytes << \" retries=\" << retries\n" +
        "              << \" guards=\" << guards << '\\n';\n" +
        "}\n" +
        "\n" +
        "}  // namespace\n" +
        "\n" +
        "int main() {\n" +
        "    std::ios::sync_with_stdio(false);\n" +
        "    std::cin.tie(nullptr);\n" +
        "\n" +
        "    int workers = 1;\n" +
        "    long long limit = 100;\n" +
        "    std::vector<Job> jobs;\n" +
        "    std::string line;\n" +
        "\n" +
        "    while (std::getline(std::cin, line)) {\n" +
        "        std::istringstream input(line);\n" +
        "        std::string tag;\n" +
        "        if (!(input >> tag)) {\n" +
        "            continue;\n" +
        "        }\n" +
        "        if (tag == \"workers\") {\n" +
        "            int value = 1;\n" +
        "            if (input >> value) {\n" +
        "                workers = std::clamp(value, 1, 8);\n" +
        "            }\n" +
        "        } else if (tag == \"limit\") {\n" +
        "            long long value = 100;\n" +
        "            if (input >> value) {\n" +
        "                limit = std::max(0LL, value);\n" +
        "            }\n" +
        "        } else if (tag == \"job\") {\n" +
        "            Result<Job> parsed = parse_job_line(line);\n" +
        "            if (parsed) {\n" +
        "                Job job = std::move(parsed.value());\n" +
        "                job.index = jobs.size();\n" +
        "                jobs.push_back(std::move(job));\n" +
        "            } else {\n" +
        "                std::cout << \"parse_error \" << parsed.failure().detail << '\\n';\n" +
        "            }\n" +
        "        } else if (tag == \"run\") {\n" +
        "            break;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    TaskQueue queue;\n" +
        "    for (const Job& job : jobs) {\n" +
        "        queue.push(job);\n" +
        "    }\n" +
        "\n" +
        "    std::vector<std::optional<Result<Report>>> results(jobs.size());\n" +
        "    std::atomic<int> active{0};\n" +
        "    std::atomic<int> guards{0};\n" +
        "\n" +
        "    ThreadGroup threads;\n" +
        "    for (int i = 0; i < workers; ++i) {\n" +
        "        threads.spawn([&queue, &results, limit, &active, &guards] {\n" +
        "            Job job;\n" +
        "            while (queue.pop(job)) {\n" +
        "                results[job.index] = process_job(job, limit, active, guards);\n" +
        "            }\n" +
        "        });\n" +
        "    }\n" +
        "    queue.close();\n" +
        "    threads.join();\n" +
        "\n" +
        "    std::vector<std::size_t> order(jobs.size());\n" +
        "    std::iota(order.begin(), order.end(), std::size_t{0});\n" +
        "    std::sort(order.begin(), order.end(), [&jobs](std::size_t lhs, std::size_t rhs) {\n" +
        "        return jobs[lhs].id < jobs[rhs].id;\n" +
        "    });\n" +
        "\n" +
        "    for (std::size_t index : order) {\n" +
        "        if (results[index]) {\n" +
        "            print_report(jobs[index], *results[index]);\n" +
        "        }\n" +
        "    }\n" +
        "    print_summary(jobs, results, guards.load());\n" +
        "    return 0;\n" +
        "}\n",
      hint: "pop 用 unique_lock 加 cv_.wait(lock, 谓词)，谓词是 closed_ 或队列非空；取任务前再判断空队列并返回 false。process_job 每次尝试构造 ActiveGuard，成功就返回 Report；捕获 TaskError 后看 transient 与 attempt 是否到上限，永久错误或最后一次尝试直接返回 Failure。perform 先判 deny 与 missing，再判 flaky 的第一次尝试，最后判 size 与 limit。输出阶段只由主线程做，先按 id 排序再打印。",
      success: "你让并发执行的结果与串行断言兼容：调度顺序不影响输出，异常不会泄漏，重试次数可解释。下一步可以把队列换成有界队列，或用 stop_token 让关闭更及时。",
      tests: [
        {
          name: "成功与永久错误",
          stdin:
            "workers 2\n" +
            "limit 100\n" +
            "job a read data/a.txt 40 1\n" +
            "job b read missing/b.txt 10 2\n" +
            "job c write deny/c.txt 10 2\n" +
            "run\n",
          expected:
            "ok a read attempts=1 bytes=40\n" +
            "err b attempts=1 code=not_found\n" +
            "err c attempts=1 code=permission_denied\n" +
            "summary total=3 ok=1 err=2 bytes=40 retries=0 guards=3\n",
        },
        {
          name: "瞬时错误重试成功",
          stdin:
            "workers 3\n" +
            "limit 100\n" +
            "job f read flaky/data.txt 30 3\n" +
            "job g write flaky/out.txt 20 3\n" +
            "run\n",
          expected:
            "ok f read attempts=2 bytes=30\n" +
            "ok g write attempts=2 bytes=20\n" +
            "summary total=2 ok=2 err=0 bytes=50 retries=2 guards=4\n",
        },
        {
          name: "配额错误耗尽重试",
          stdin:
            "workers 2\n" +
            "limit 50\n" +
            "job big write data/big.bin 80 3\n" +
            "job ok read data/small.txt 10 1\n" +
            "run\n",
          expected:
            "err big attempts=3 code=no_space\n" +
            "ok ok read attempts=1 bytes=10\n" +
            "summary total=2 ok=1 err=1 bytes=10 retries=2 guards=4\n",
        },
        {
          name: "单次尝试下瞬时错误失败",
          stdin:
            "workers 4\n" +
            "limit 100\n" +
            "job q read flaky/q.txt 10 1\n" +
            "job z write z.txt 99 1\n" +
            "run\n",
          expected:
            "err q attempts=1 code=no_space\n" +
            "ok z write attempts=1 bytes=99\n" +
            "summary total=2 ok=1 err=1 bytes=99 retries=0 guards=2\n",
        },
        {
          name: "解析错误与乱序完成",
          stdin:
            "workers 3\n" +
            "limit 100\n" +
            "job m1 read data/m1 10 2\n" +
            "job bad1 copy data/x 10 1\n" +
            "job m2 write flaky/m2 5 2\n" +
            "job m3 read missing/m3 5 1\n" +
            "run\n",
          expected:
            "parse_error invalid_operation\n" +
            "ok m1 read attempts=1 bytes=10\n" +
            "ok m2 write attempts=2 bytes=5\n" +
            "err m3 attempts=1 code=not_found\n" +
            "summary total=3 ok=2 err=1 bytes=15 retries=1 guards=4\n",
        },
      ],
    },
  },
];
