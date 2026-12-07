#include <iostream>
#include <vector>
#include <deque>
#include <iomanip>
#include <algorithm>

struct Frame {
    long long arrival = 0;
    long long cost = 0;
    int id = 0;
};

int main() {
    int capacity = 0, frames = 0;
    if (!(std::cin >> capacity >> frames)) return 0;

    std::vector<Frame> input(frames);
    for (int i = 0; i < frames; ++i) {
        std::cin >> input[i].arrival >> input[i].cost;
        input[i].id = i;
    }

    std::deque<Frame> waiting;
    std::vector<long long> latencies;
    std::vector<int> dropped;
    long long cpu = 0;

    auto run = [&](const Frame& frame) {
        const long long start = std::max(cpu, frame.arrival);
        cpu = start + frame.cost;
        latencies.push_back(cpu - frame.arrival);
    };

    for (const Frame& frame : input) {
        while (!waiting.empty() && cpu <= frame.arrival) {
            const Frame next = waiting.front();
            waiting.pop_front();
            run(next);
        }
        if (waiting.empty() && cpu <= frame.arrival) {
            run(frame);
        } else if (static_cast<int>(waiting.size()) >= capacity) {
            dropped.push_back(frame.id);
        } else {
            waiting.push_back(frame);
        }
    }
    while (!waiting.empty()) {
        const Frame next = waiting.front();
        waiting.pop_front();
        run(next);
    }

    long long total = 0;
    long long worst = 0;
    for (long long value : latencies) {
        total += value;
        worst = std::max(worst, value);
    }
    const double mean = latencies.empty()
        ? 0.0
        : static_cast<double>(total) / static_cast<double>(latencies.size());

    std::cout << "processed: " << latencies.size() << '\n';
    std::cout << "dropped: " << dropped.size() << '\n';
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "mean: " << mean << '\n';
    std::cout << "max: " << static_cast<double>(worst) << '\n';
    std::cout << "drop_ids:";
    for (int id : dropped) std::cout << ' ' << id;
    if (dropped.empty()) std::cout << " none";
    std::cout << '\n';
    return 0;
}
