#include <cstddef>
#include <iostream>
#include <vector>

int main() {
    int H = 0, W = 0, C = 0, K = 0, S = 0, P = 0, M = 0;
    if (!(std::cin >> H >> W >> C >> K >> S >> P >> M)) return 0;

    std::vector<int> input(static_cast<std::size_t>(H) * W * C);
    for (int& value : input) std::cin >> value;

    const int out_channels = C * M;
    std::vector<int> weight(static_cast<std::size_t>(out_channels) * K * K);
    for (int& value : weight) std::cin >> value;
    std::vector<int> bias(static_cast<std::size_t>(out_channels));
    for (int& value : bias) std::cin >> value;

    const int padded_h = H + 2 * P;
    const int padded_w = W + 2 * P;
    const int Hout = padded_h >= K ? (padded_h - K) / S + 1 : 0;
    const int Wout = padded_w >= K ? (padded_w - K) / S + 1 : 0;

    std::vector<int> output(
        static_cast<std::size_t>(Hout) * Wout * out_channels, 0);

    for (int oh = 0; oh < Hout; ++oh) {
        for (int ow = 0; ow < Wout; ++ow) {
            for (int o = 0; o < out_channels; ++o) {
                const int channel = o / M;
                int acc = bias[static_cast<std::size_t>(o)];
                for (int kh = 0; kh < K; ++kh) {
                    const int ih = oh * S + kh - P;
                    if (ih < 0 || ih >= H) continue;
                    for (int kw = 0; kw < K; ++kw) {
                        const int iw = ow * S + kw - P;
                        if (iw < 0 || iw >= W) continue;
                        const std::size_t in_index =
                            (static_cast<std::size_t>(ih) * W + iw) * C + channel;
                        const std::size_t w_index =
                            (static_cast<std::size_t>(o) * K + kh) * K + kw;
                        acc += input[in_index] * weight[w_index];
                    }
                }
                output[(static_cast<std::size_t>(oh) * Wout + ow) * out_channels + o]
                    = acc;
            }
        }
    }

    std::cout << "out=" << Hout << 'x' << Wout << 'x' << out_channels << '\n';
    for (int p = 0; p < Hout * Wout; ++p) {
        for (int o = 0; o < out_channels; ++o) {
            if (o != 0) std::cout << ' ';
            std::cout << output[static_cast<std::size_t>(p) * out_channels + o];
        }
        std::cout << '\n';
    }
    return 0;
}
