#include "../include/bruteforce.hpp"
#include "../include/distance.hpp"
#include "../include/hnsw.hpp"
#include "../include/kdtree.hpp"
#include <chrono>
#include <iomanip>
#include <iostream>
#include <random>
#include <unordered_set>
#include <vector>

namespace {

std::vector<float> makeRandomVec(std::mt19937& rng, int dims) {
    std::uniform_real_distribution<float> dist(0.0f, 1.0f);
    std::vector<float> v(dims);
    for (int i = 0; i < dims; ++i) v[i] = dist(rng);
    return v;
}

double computeRecallAtK(
    const std::vector<std::pair<float, int>>& exact,
    const std::vector<std::pair<float, int>>& approx)
{
    if (exact.empty()) return 1.0;
    std::unordered_set<int> gt;
    for (const auto& p : exact) gt.insert(p.second);
    int matched = 0;
    for (const auto& p : approx) {
        if (gt.count(p.second)) matched++;
    }
    return static_cast<double>(matched) / static_cast<double>(exact.size());
}

void runScaleBenchmark(int nVectors, int dims, int nQueries, int k) {
    std::mt19937 rng(42 + nVectors);
    auto dfn = getDistFn("cosine");

    BruteForce bf;
    std::vector<VectorItem> items;
    items.reserve(nVectors);
    HNSW hnsw(16, 128);

    auto tBuild0 = std::chrono::high_resolution_clock::now();
    for (int i = 0; i < nVectors; ++i) {
        VectorItem it{i + 1, "vec_" + std::to_string(i + 1), "bench", makeRandomVec(rng, dims)};
        items.push_back(it);
        bf.insert(it);
        hnsw.insert(it, dfn);
    }
    KDTree kdt(dims);
    kdt.rebuild(items);
    auto tBuildMs = std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::high_resolution_clock::now() - tBuild0).count();

    std::vector<std::vector<float>> queries;
    queries.reserve(nQueries);
    for (int q = 0; q < nQueries; ++q) queries.push_back(makeRandomVec(rng, dims));

    double bfUs = 0.0, kdUs = 0.0, hnswUs = 0.0;
    double kdRecall = 0.0, hnswRecall = 0.0;

    for (const auto& q : queries) {
        auto t0 = std::chrono::high_resolution_clock::now();
        auto exact = bf.knn(q, k, dfn);
        auto t1 = std::chrono::high_resolution_clock::now();
        auto kdRes = kdt.knn(q, k, dfn);
        auto t2 = std::chrono::high_resolution_clock::now();
        auto hnswRes = hnsw.knn(q, k, 50, dfn);
        auto t3 = std::chrono::high_resolution_clock::now();

        bfUs   += std::chrono::duration<double, std::micro>(t1 - t0).count();
        kdUs   += std::chrono::duration<double, std::micro>(t2 - t1).count();
        hnswUs += std::chrono::duration<double, std::micro>(t3 - t2).count();

        kdRecall   += computeRecallAtK(exact, kdRes);
        hnswRecall += computeRecallAtK(exact, hnswRes);
    }

    bfUs       /= nQueries;
    kdUs       /= nQueries;
    hnswUs     /= nQueries;
    kdRecall   = (kdRecall / nQueries) * 100.0;
    hnswRecall = (hnswRecall / nQueries) * 100.0;

    std::cout << "\n=== Scale Benchmark (" << nVectors << " vectors, " << dims
              << "D, k=" << k << ", " << nQueries << " queries, build "
              << tBuildMs << " ms) ===\n";
    std::cout << std::fixed << std::setprecision(1);
    std::cout << "| Algorithm   | Mean Query (us) | Recall@" << k << " |\n";
    std::cout << "|-------------|-----------------|----------|\n";
    std::cout << "| Brute Force | " << std::setw(15) << bfUs   << " |   100.0% |\n";
    std::cout << "| KD-Tree     | " << std::setw(15) << kdUs   << " | " << std::setw(7) << kdRecall   << "% |\n";
    std::cout << "| HNSW (ef=50)| " << std::setw(15) << hnswUs << " | " << std::setw(7) << hnswRecall << "% |\n";
}

} // namespace

int main() {
    runScaleBenchmark(1000, 16, 50, 5);
    runScaleBenchmark(10000, 16, 50, 5);
    return 0;
}
