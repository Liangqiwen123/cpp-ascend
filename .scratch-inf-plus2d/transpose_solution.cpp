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

    std::vector<std::size_t> in_stride(static_cast<std::size_t>(rank), 1);
    for (int axis = rank - 2; axis >= 0; --axis) {
        const int next = axis + 1;
        in_stride[static_cast<std::size_t>(axis)] =
            in_stride[static_cast<std::size_t>(next)]
            * static_cast<std::size_t>(shape[static_cast<std::size_t>(next)]);
    }

    std::vector<int> output(total);
    std::vector<int> coord(static_cast<std::size_t>(rank), 0);

    for (std::size_t linear = 0; linear < total; ++linear) {
        std::size_t rest = linear;
        for (int axis = rank - 1; axis >= 0; --axis) {
            const std::size_t extent =
                static_cast<std::size_t>(out_shape[static_cast<std::size_t>(axis)]);
            coord[static_cast<std::size_t>(axis)] =
                static_cast<int>(rest % extent);
            rest /= extent;
        }
        std::size_t source = 0;
        for (int axis = 0; axis < rank; ++axis) {
            const std::size_t in_axis =
                static_cast<std::size_t>(perm[static_cast<std::size_t>(axis)]);
            source += static_cast<std::size_t>(coord[static_cast<std::size_t>(axis)])
                    * in_stride[in_axis];
        }
        output[linear] = input[source];
    }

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
