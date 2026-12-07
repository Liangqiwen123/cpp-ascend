#include <cstddef>
#include <iostream>
#include <vector>

int main() {
    int rank = 0;
    if (!(std::cin >> rank)) return 0;
    if (rank <= 0) return 0;

    std::vector<int> shape(static_cast<std::size_t>(rank));
    std::vector<int> perm(static_cast<std::size_t>(rank));
    for (int& value : shape) std::cin >> value;
    for (int& value : perm) std::cin >> value;

    std::size_t total = 1;
    for (int axis = 0; axis < rank; ++axis) {
        total *= static_cast<std::size_t>(shape[static_cast<std::size_t>(axis)]);
    }

    std::vector<int> input(total);
    for (int& value : input) std::cin >> value;

    std::vector<int> out_shape(static_cast<std::size_t>(rank));
    for (int axis = 0; axis < rank; ++axis) {
        out_shape[static_cast<std::size_t>(axis)] =
            shape[static_cast<std::size_t>(perm[static_cast<std::size_t>(axis)])];
    }

    std::vector<int> output(total);

    // TODO: 先从右往左算出 in_stride，再按输出线性下标拆出坐标，
    // 用 coord[axis] * in_stride[perm[axis]] 累加出输入偏移。

    std::cout << "out=";
    for (int axis = 0; axis < rank; ++axis) {
        if (axis != 0) std::cout << 'x';
        std::cout << out_shape[static_cast<std::size_t>(axis)];
    }
    std::cout << '\n';
    for (std::size_t i = 0; i < total; ++i) {
        if (i != 0) std::cout << ' ';
        std::cout << output[i];
    }
    std::cout << '\n';
    return 0;
}
