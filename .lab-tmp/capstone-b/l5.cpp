#include <iostream>
#include <string>
#include <vector>
#include <map>
#include <algorithm>
#include <cstdint>

struct Definition {
    bool strong = false;
    std::uint64_t value = 0;
};

std::uint64_t parseHex(const std::string& text) {
    try {
        return std::stoull(text, nullptr, 16);
    } catch (...) {
        return 0;
    }
}

void printHex(std::uint64_t value) {
    std::cout << "0x" << std::hex << std::uppercase << value << std::dec;
}

int main() {
    int files = 0;
    if (!(std::cin >> files)) return 0;

    std::map<std::string, Definition> defined;
    std::map<std::string, bool> referenced;
    std::map<std::string, int> strongCounts;

    for (int f = 0; f < files; ++f) {
        int symbols = 0;
        std::cin >> symbols;
        for (int i = 0; i < symbols; ++i) {
            std::string name, kind, valueText;
            std::cin >> name >> kind >> valueText;
            if (kind == "U") {
                referenced[name] = true;
                continue;
            }
            if (kind != "G" && kind != "W") continue;
            if (kind == "G") ++strongCounts[name];
            auto it = defined.find(name);
            if (it == defined.end()) {
                defined[name] = {kind == "G", parseHex(valueText)};
            } else if (kind == "G" && !it->second.strong) {
                it->second = {true, parseHex(valueText)};
            }
        }
    }

    std::vector<std::string> duplicates;
    for (const auto& [name, count] : strongCounts) {
        if (count > 1) duplicates.push_back(name);
    }
    std::vector<std::string> unresolved;
    for (const auto& [name, used] : referenced) {
        (void)used;
        if (defined.find(name) == defined.end()) unresolved.push_back(name);
    }

    std::cout << "symbols:\n";
    for (const auto& [name, definition] : defined) {
        std::cout << name << ' ';
        printHex(definition.value);
        std::cout << ' ' << (definition.strong ? 'G' : 'W') << '\n';
    }
    std::cout << "duplicates:";
    if (duplicates.empty()) {
        std::cout << " none";
    } else {
        for (const std::string& name : duplicates) std::cout << ' ' << name;
    }
    std::cout << '\n';
    std::cout << "unresolved:";
    if (unresolved.empty()) {
        std::cout << " none";
    } else {
        for (const std::string& name : unresolved) std::cout << ' ' << name;
    }
    std::cout << '\n';
    return 0;
}
