#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>
#include <cstdint>

int main() {
    int m = 0, n = 0, k = 0, tile = 0;
    if (!(std::cin >> m >> n >> k >> tile)) return 0;
    if (m <= 0 || n <= 0 || k <= 0 || tile <= 0) return 0;

    std::vector<std::int32_t> a(static_cast<std::size_t>(m) * k);
    std::vector<std::int32_t> b(static_cast<std::size_t>(k) * n);
    for (std::int32_t& value : a) std::cin >> value;
    for (std::int32_t& value : b) std::cin >> value;

    std::vector<long long> c(static_cast<std::size_t>(m) * n, 0);
    std::vector<long long> partial(static_cast<std::size_t>(m) * n, 0);
    long long maxTile = 0;

    for (int k0 = 0; k0 < k; k0 += tile) {
        const int kEnd = std::min(k, k0 + tile);
        std::fill(partial.begin(), partial.end(), 0);
        for (int p = k0; p < kEnd; ++p) {
            for (int i = 0; i < m; ++i) {
                const std::int32_t av = a[static_cast<std::size_t>(i) * k + p];
                for (int j = 0; j < n; ++j) {
                    partial[static_cast<std::size_t>(i) * n + j] +=
                        static_cast<long long>(av) * b[static_cast<std::size_t>(p) * n + j];
                }
            }
        }
        for (std::size_t index = 0; index < c.size(); ++index) {
            c[index] += partial[index];
            maxTile = std::max(maxTile, std::llabs(partial[index]));
        }
    }

    long long checksum = 0;
    long long magnitude = 0;
    for (long long value : c) {
        checksum += value;
        magnitude += std::llabs(value);
    }

    const long long tileM = (m + tile - 1) / tile;
    const long long tileN = (n + tile - 1) / tile;
    const long long tileK = (k + tile - 1) / tile;
    const long long tiles = tileM * tileN * tileK;

    std::cout << "C:\n";
    for (int i = 0; i < m; ++i) {
        for (int j = 0; j < n; ++j) {
            if (j) std::cout << ' ';
            std::cout << c[static_cast<std::size_t>(i) * n + j];
        }
        std::cout << '\n';
    }
    std::cout << "checksum: " << checksum << '\n';
    std::cout << "max_tile: " << maxTile << '\n';
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "mean_abs: " << static_cast<double>(magnitude) / (static_cast<double>(m) * n) << '\n';
    std::cout << "tiles: " << tiles << '\n';
    return 0;
}
