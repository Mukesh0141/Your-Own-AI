#pragma once

#include "distance.hpp"
#include <algorithm>
#include <utility>
#include <vector>

class BruteForce {
public:
    std::vector<VectorItem> items;

    void insert(const VectorItem& v) { items.push_back(v); }

    std::vector<std::pair<float, int>> knn(
        const std::vector<float>& q, int k, DistFn dist) const
    {
        std::vector<std::pair<float, int>> r;
        r.reserve(items.size());
        for (const auto& v : items) r.push_back({dist(q, v.emb), v.id});
        std::sort(r.begin(), r.end());
        if ((int)r.size() > k) r.resize(k);
        return r;
    }

    void remove(int id) {
        items.erase(std::remove_if(items.begin(), items.end(),
            [id](const VectorItem& v) { return v.id == id; }), items.end());
    }

    void clear() { items.clear(); }
};
