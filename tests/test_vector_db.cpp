#include "../include/bruteforce.hpp"
#include "../include/chunker.hpp"
#include "../include/distance.hpp"
#include "../include/doc_db.hpp"
#include "../include/hnsw.hpp"
#include "../include/json_utils.hpp"
#include "../include/kdtree.hpp"
#include "../include/persistence.hpp"
#include "../include/vector_db.hpp"

#include <cassert>
#include <cmath>
#include <filesystem>
#include <iostream>
#include <random>
#include <set>
#include <string>
#include <vector>

static bool near(float a, float b, float eps = 1e-4f) {
    return std::fabs(a - b) <= eps;
}

static void testDistances() {
    std::vector<float> a{1.0f, 2.0f, 3.0f};
    std::vector<float> b{4.0f, 6.0f, 3.0f};
    assert(near(euclidean(a, b), 5.0f));
    assert(near(manhattan(a, b), 7.0f));
    assert(near(cosine(a, a), 0.0f));
    assert(near(cosine({1.0f, 0.0f}, {0.0f, 1.0f}), 1.0f));
    assert(near(cosine({0.0f, 0.0f}, {1.0f, 2.0f}), 1.0f));
    std::cout << "[PASS] testDistances\n";
}

static void testBruteForceAndKDTreeExactness() {
    std::mt19937 rng(123);
    std::uniform_real_distribution<float> dist(-10.0f, 10.0f);

    BruteForce bf;
    KDTree kdt(4);
    for (int i = 1; i <= 60; i++) {
        VectorItem it{i, "item_" + std::to_string(i), "test",
                      {dist(rng), dist(rng), dist(rng), dist(rng)}};
        bf.insert(it);
        kdt.insert(it);
    }

    std::vector<float> q{1.5f, -2.5f, 3.0f, 0.5f};
    auto bfHits = bf.knn(q, 5, euclidean);
    auto kdHits = kdt.knn(q, 5, euclidean);
    assert(bfHits.size() == 5 && kdHits.size() == 5);
    for (size_t i = 0; i < 5; i++) {
        assert(bfHits[i].second == kdHits[i].second);
        assert(near(bfHits[i].first, kdHits[i].first));
    }

    // Verify rebuild after deletion
    bf.remove(bfHits[0].second);
    kdt.rebuild(bf.items);
    auto bfAfter = bf.knn(q, 3, manhattan);
    auto kdAfter = kdt.knn(q, 3, manhattan);
    for (size_t i = 0; i < 3; i++) {
        assert(bfAfter[i].second == kdAfter[i].second);
    }
    std::cout << "[PASS] testBruteForceAndKDTreeExactness\n";
}

static void testHNSWRecallAndRemoval() {
    std::mt19937 rng(42);
    std::uniform_real_distribution<float> noise(-0.08f, 0.08f);

    HNSW hnsw(16, 200);
    BruteForce bf;
    for (int i = 1; i <= 40; i++) {
        float base = (i % 4) * 2.0f;
        VectorItem it{i, "vec_" + std::to_string(i), "cluster",
                      {base + noise(rng), base + noise(rng), 1.0f + noise(rng), noise(rng)}};
        hnsw.insert(it, euclidean);
        bf.insert(it);
    }

    std::vector<float> q{2.0f, 2.0f, 1.0f, 0.0f};
    auto exact = bf.knn(q, 5, euclidean);
    auto approx = hnsw.knn(q, 5, 50, euclidean);
    assert(approx.size() == 5);

    std::set<int> exactIds;
    for (auto& [d, id] : exact) exactIds.insert(id);
    int overlap = 0;
    for (auto& [d, id] : approx) if (exactIds.count(id)) overlap++;
    assert(overlap >= 4);

    hnsw.remove(exact[0].second);
    assert(hnsw.size() == 39);
    auto info = hnsw.getInfo();
    assert(info.nodeCount == 39);
    std::cout << "[PASS] testHNSWRecallAndRemoval\n";
}

static void testChunkerAndJson() {
    assert(chunkText("").empty());
    auto single = chunkText("hello world test", 10, 2);
    assert(single.size() == 1 && single[0] == "hello world test");

    std::string words;
    for (int i = 1; i <= 12; i++) {
        if (i > 1) words += ' ';
        words += "w" + std::to_string(i);
    }
    auto chunks = chunkText(words, 5, 2); // step = 3 -> [0..5), [3..8), [6..11), [9..12)
    assert(chunks.size() == 4);
    assert(chunks[0] == "w1 w2 w3 w4 w5");
    assert(chunks[1] == "w4 w5 w6 w7 w8");

    std::string body = R"({"metadata":"Quick \"sort\"","category":"cs","embedding":[0.5,0.25],"k":7})";
    std::string meta, cat;
    std::vector<float> emb;
    assert(parseBody(body, meta, cat, emb));
    assert(meta == "Quick \"sort\"");
    assert(cat == "cs");
    assert(emb.size() == 2 && near(emb[0], 0.5f) && near(emb[1], 0.25f));
    assert(extractInt(body, "k", 0) == 7);
    assert(jS("a\nb") == "\"a\\nb\"");
    std::cout << "[PASS] testChunkerAndJson\n";
}

static void testPersistenceRoundTrip() {
    const std::string tmpDir = "data_test_tmp";
    const std::string vecPath = tmpDir + "/vectors.tsv";
    const std::string docPath = tmpDir + "/docs.tsv";
    std::filesystem::remove_all(tmpDir);

    {
        VectorDB vdb(4);
        vdb.insert("alpha\nline", "cs", {1.0f, 0.2f, 0.3f, 0.4f}, cosine);
        vdb.insert("beta\ttab", "math", {0.1f, 0.9f, 0.2f, 0.3f}, cosine);
        assert(persistence::saveVectors(vecPath, vdb));

        DocumentDB ddb;
        ddb.insert("Doc One", "First chunk\nwith newline", {0.8f, 0.1f, 0.1f});
        assert(persistence::saveDocs(docPath, ddb));
    }

    {
        VectorDB vdb2(4);
        int loadedV = persistence::loadVectors(vecPath, vdb2, cosine);
        assert(loadedV == 2 && vdb2.size() == 2);
        auto res = vdb2.search({1.0f, 0.2f, 0.3f, 0.4f}, 1, "cosine", "hnsw");
        assert(res.hits.size() == 1 && res.hits[0].meta == "alpha\nline");

        DocumentDB ddb2;
        int loadedD = persistence::loadDocs(docPath, ddb2);
        assert(loadedD == 1 && ddb2.size() == 1 && ddb2.getDims() == 3);
        auto hits = ddb2.search({0.8f, 0.1f, 0.1f}, 1);
        assert(hits.size() == 1 && hits[0].second.text == "First chunk\nwith newline");
    }

    std::filesystem::remove_all(tmpDir);
    std::cout << "[PASS] testPersistenceRoundTrip\n";
}

int main() {
    testDistances();
    testBruteForceAndKDTreeExactness();
    testHNSWRecallAndRemoval();
    testChunkerAndJson();
    testPersistenceRoundTrip();
    std::cout << "All C++ unit tests passed!\n";
    return 0;
}
