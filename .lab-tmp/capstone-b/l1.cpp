#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>

int main() {
    int n = 0;
    double scale = 0.0, temperature = 1.0, outScale = 1.0;
    if (!(std::cin >> n >> scale >> temperature >> outScale)) return 0;
    if (n <= 0) return 0;

    std::vector<int> q(n);
    for (int& value : q) std::cin >> value;

    std::vector<double> deq(n);
    for (int i = 0; i < n; ++i) deq[i] = q[i] * scale;

    const double peak = *std::max_element(deq.begin(), deq.end());
    std::vector<double> probs(n, 0.0);
    double sum = 0.0;
    for (int i = 0; i < n; ++i) {
        probs[i] = std::exp((deq[i] - peak) / temperature);
        sum += probs[i];
    }
    for (int i = 0; i < n; ++i) probs[i] /= sum;

    double total = 0.0;
    for (double value : probs) total += value;

    std::vector<int> z(n);
    for (int i = 0; i < n; ++i) {
        const long long rounded = std::llround(probs[i] / outScale);
        z[i] = static_cast<int>(std::clamp<long long>(rounded, -128, 127));
    }

    int best = 0;
    for (int i = 1; i < n; ++i) {
        if (probs[i] > probs[best]) best = i;
    }

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "probs:";
    for (double value : probs) std::cout << ' ' << value;
    std::cout << '\n';
    std::cout << "quant:";
    for (int value : z) std::cout << ' ' << value;
    std::cout << '\n';
    std::cout << "sum: " << total << '\n';
    std::cout << "argmax: " << best << '\n';
    return 0;
}
