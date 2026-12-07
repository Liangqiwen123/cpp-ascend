#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>
#include <cstdint>

int main() {
    double inScale = 1.0, mult1 = 1.0, outScale1 = 1.0, mult2 = 1.0, outScale2 = 1.0;
    int inZero = 0, zero1 = 0, zero2 = 0;
    if (!(std::cin >> inScale >> inZero >> mult1 >> outScale1 >> zero1 >> mult2 >> outScale2 >> zero2)) {
        return 0;
    }

    std::vector<int> x(4);
    for (int& value : x) std::cin >> value;

    std::vector<int> w1(12);
    for (int& value : w1) std::cin >> value;
    std::vector<std::int32_t> b1(3);
    for (std::int32_t& value : b1) std::cin >> value;

    std::vector<int> w2(6);
    for (int& value : w2) std::cin >> value;
    std::vector<std::int32_t> b2(2);
    for (std::int32_t& value : b2) std::cin >> value;

    std::vector<int> hidden(3, 0);
    for (int o = 0; o < 3; ++o) {
        std::int64_t acc = b1[o];
        for (int i = 0; i < 4; ++i) {
            acc += static_cast<std::int64_t>(x[i] - inZero) * w1[o * 4 + i];
        }
        const long long rounded = std::llround(static_cast<double>(acc) * mult1) + zero1;
        hidden[o] = static_cast<int>(std::clamp<long long>(rounded, -128, 127));
    }

    std::vector<int> logits(2, 0);
    for (int o = 0; o < 2; ++o) {
        std::int64_t acc = b2[o];
        for (int i = 0; i < 3; ++i) {
            acc += static_cast<std::int64_t>(hidden[i] - zero1) * w2[o * 3 + i];
        }
        const long long rounded = std::llround(static_cast<double>(acc) * mult2) + zero2;
        logits[o] = static_cast<int>(std::clamp<long long>(rounded, -128, 127));
    }

    std::vector<double> deq(2);
    for (int i = 0; i < 2; ++i) deq[i] = (logits[i] - zero2) * outScale2;

    int best = 0;
    for (int i = 1; i < 2; ++i) {
        if (deq[i] > deq[best]) best = i;
    }

    std::cout << "hidden:";
    for (int value : hidden) std::cout << ' ' << value;
    std::cout << '\n';
    std::cout << "logits:";
    for (int value : logits) std::cout << ' ' << value;
    std::cout << '\n';
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "deq:";
    for (double value : deq) std::cout << ' ' << value;
    std::cout << '\n';
    std::cout << "argmax: " << best << '\n';
    return 0;
}
