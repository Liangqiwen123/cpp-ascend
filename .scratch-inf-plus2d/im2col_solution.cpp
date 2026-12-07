#include <cstddef>
#include <iostream>
#include <vector>

int main() {
    int H = 0, W = 0, C = 0, K = 0, S = 0, P = 0;
    if (!(std::cin >> H >> W >> C >> K >> S >> P)) return 0;

    std::vector<int> input(static_cast<std::size_t>(H) * W * C);
    for (int& value : input) std::cin >> value;

    const int padded_h = H + 2 * P;
    const int padded_w = W + 2 * P;
    const int Hout = padded_h >= K ? (padded_h - K) / S + 1 : 0;
    const int Wout = padded_w >= K ? (padded_w - K) / S + 1 : 0;

    const int rows = Hout * Wout;
    const int cols = K * K * C;
    std::vector<int> col(static_cast<std::size_t>(rows) * cols, 0);

    for (int oh = 0; oh < Hout; ++oh) {
        for (int ow = 0; ow < Wout; ++ow) {
            int* row = col.data()
                     + (static_cast<std::size_t>(oh) * Wout + ow) * cols;
            int k = 0;
            for (int kh = 0; kh < K; ++kh) {
                const int ih = oh * S + kh - P;
                for (int kw = 0; kw < K; ++kw) {
                    const int iw = ow * S + kw - P;
                    const bool inside = ih >= 0 && ih < H && iw >= 0 && iw < W;
                    for (int c = 0; c < C; ++c) {
                        row[k] = inside
                                   ? input[(static_cast<std::size_t>(ih) * W + iw) * C + c]
                                   : 0;
                        ++k;
                    }
                }
            }
        }
    }

    std::cout << "out=" << Hout << 'x' << Wout
              << " col=" << rows << 'x' << cols << '\n';
    for (int r = 0; r < rows; ++r) {
        for (int c = 0; c < cols; ++c) {
            if (c != 0) std::cout << ' ';
            std::cout << col[static_cast<std::size_t>(r) * cols + c];
        }
        std::cout << '\n';
    }
    return 0;
}
