#pragma once

#include <algorithm>
#include <cmath>
#include <functional>
#include <string>
#include <vector>

struct VectorItem {
    int id = 0;
    std::string metadata;
    std::string category;
    std::vector<float> emb;
};

using DistFn = std::function<float(const std::vector<float>&, const std::vector<float>&)>;

inline float euclidean(const std::vector<float>& a, const std::vector<float>& b) {
    float s = 0.0f;
    for (int i = 0; i < (int)a.size(); i++) {
        float d = a[i] - b[i];
        s += d * d;
    }
    return std::sqrt(s);
}

inline float cosine(const std::vector<float>& a, const std::vector<float>& b) {
    float dot = 0.0f, na = 0.0f, nb = 0.0f;
    for (int i = 0; i < (int)a.size(); i++) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    if (na < 1e-9f || nb < 1e-9f) return 1.0f;
    return 1.0f - dot / (std::sqrt(na) * std::sqrt(nb));
}

inline float manhattan(const std::vector<float>& a, const std::vector<float>& b) {
    float s = 0.0f;
    for (int i = 0; i < (int)a.size(); i++) s += std::abs(a[i] - b[i]);
    return s;
}

inline float chebyshev(const std::vector<float>& a, const std::vector<float>& b) {
    float m = 0.0f;
    for (int i = 0; i < (int)a.size(); i++) m = std::max(m, std::abs(a[i] - b[i]));
    return m;
}

inline DistFn getDistFn(const std::string& m) {
    if (m == "cosine")    return cosine;
    if (m == "manhattan") return manhattan;
    if (m == "chebyshev") return chebyshev;
    return euclidean;
}
