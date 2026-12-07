#include <iostream>
#include <vector>
#include <string>
#include <algorithm>

struct Node {
    std::string op;
    int a = -1;
    int b = -1;
    long long value = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Node> nodes(n);
    for (Node& node : nodes) {
        std::cin >> node.op;
        if (node.op == "CONST") {
            std::cin >> node.value;
        } else if (node.op == "IN") {
            std::cin >> node.a;
        } else if (node.op == "RELU") {
            std::cin >> node.a;
        } else {
            std::cin >> node.a >> node.b;
        }
    }

    int k = 0;
    std::cin >> k;
    std::vector<long long> inputs(k, 0);
    for (long long& value : inputs) std::cin >> value;

    std::vector<long long> values(n, 0);
    std::vector<int> known(n, 0);
    int folded = 0;

    for (int i = 0; i < n; ++i) {
        const Node& node = nodes[i];
        if (node.op == "CONST") {
            values[i] = node.value;
            known[i] = 1;
        } else if (node.op == "IN") {
            values[i] = node.a >= 0 && node.a < k ? inputs[node.a] : 0;
            known[i] = 0;
        } else if (node.op == "RELU") {
            const bool allKnown = known[node.a] != 0;
            values[i] = std::max<long long>(0, values[node.a]);
            known[i] = allKnown ? 1 : 0;
            if (allKnown) ++folded;
        } else {
            const bool allKnown = known[node.a] != 0 && known[node.b] != 0;
            if (node.op == "ADD") {
                values[i] = values[node.a] + values[node.b];
            } else if (node.op == "MUL") {
                values[i] = values[node.a] * values[node.b];
            } else if (node.op == "SUB") {
                values[i] = values[node.a] - values[node.b];
            }
            known[i] = allKnown ? 1 : 0;
            if (allKnown) ++folded;
        }
    }

    std::vector<int> live(n, 0);
    std::vector<int> stack;
    if (n > 0) stack.push_back(n - 1);
    while (!stack.empty()) {
        const int id = stack.back();
        stack.pop_back();
        if (live[id]) continue;
        live[id] = 1;
        const Node& node = nodes[id];
        if (node.op != "CONST" && node.op != "IN") stack.push_back(node.a);
        if (node.op != "CONST" && node.op != "IN" && node.op != "RELU" && node.b >= 0) {
            stack.push_back(node.b);
        }
    }
    int liveCount = 0;
    for (int flag : live) liveCount += flag;

    std::cout << "value: " << (n > 0 ? values[n - 1] : 0) << '\n';
    std::cout << "folded: " << folded << '\n';
    std::cout << "live: " << liveCount << '\n';
    std::cout << "pruned: " << (n - liveCount) << '\n';
    return 0;
}
