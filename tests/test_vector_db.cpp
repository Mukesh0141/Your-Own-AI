#include "../include/bm25.hpp"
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
#include <fstream>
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
    assert(near(chebyshev(a, b), 4.0f));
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

    auto proseChunks = chunkText("One two three four. Five six seven eight nine.", 6, 1);
    assert(proseChunks.size() == 2 && proseChunks[0] == "One two three four.");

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

static void testBM25AndHybridSearch() {
    BM25Index idx;
    assert(idx.search("empty query", 3).empty());

    idx.insert(1, "HNSW Hierarchical Navigable Small World graph search");
    idx.insert(2, "KD Tree binary space partitioning for vectors");
    idx.insert(3, "Brute force linear scan cosine distance");
    assert(idx.size() == 3);

    auto bmHits = idx.search("what are the navigable graphs", 2);
    assert(!bmHits.empty() && bmHits[0].second == 1);
    auto toks = BM25Index::tokenize("The algorithms and graphs!");
    assert(toks.size() == 2 && toks[0] == "algorithm" && toks[1] == "graph");

    idx.remove(1);
    assert(idx.size() == 2);
    auto afterRemove = idx.search("navigable", 2);
    for (const auto& [score, id] : afterRemove) assert(id != 1);

    DocumentDB emptyDoc;
    assert(emptyDoc.hybridSearch("hello", {1.0f, 0.0f}, 3).empty());

    DocumentDB ddb;
    int id1 = ddb.insert("Graph", "HNSW navigable small world layers", {0.7f, 0.7f, 0.0f});
    int id2 = ddb.insert("Token", "Exact lexical token needle inside doc", {0.8f, 0.5f, 0.1f});
    int id3 = ddb.insert("Unrelated", "Banana smoothie recipe ingredients", {0.0f, 0.1f, 0.99f});
    (void)id1;
    (void)id3;

    auto hybrid = ddb.hybridSearch("needle lexical", {0.9f, 0.4f, 0.1f}, 2);
    assert(!hybrid.empty() && hybrid[0].second.id == id2);
    assert(idx.search("", 2).empty());
    assert(!ddb.hybridSearch("", {0.9f, 0.4f, 0.1f}, 2).empty());
    std::cout << "[PASS] testBM25AndHybridSearch\n";
}

static void testMalformedJsonAndEmptyDB() {
    VectorDB emptyDb(4);
    assert(emptyDb.size() == 0);
    assert(!emptyDb.remove(42));
    assert(emptyDb.hnswInfo().nodeCount == 0);
    auto emptyOut = emptyDb.search({1.0f, 0.0f, 0.0f, 0.0f}, 3, "cosine", "hnsw");
    assert(emptyOut.hits.empty());

    std::string meta, cat;
    std::vector<float> emb;
    assert(!parseBody("", meta, cat, emb));
    assert(!parseBody(R"({"metadata":"only_meta"})", meta, cat, emb));

    std::vector<BatchItemInput> batch;
    assert(!parseBatchBody("[]", batch));
    assert(!parseBatchBody("{not json}", batch));
    assert(parseBatchBody(
        R"([{"metadata":"a{b}","category":"cs","embedding":[1,0]},{"metadata":"c","category":"math","embedding":[0,1]}])",
        batch));
    assert(batch.size() == 2 && batch[0].metadata == "a{b}" && batch[1].embedding.size() == 2);

    const std::string tmpDir = "data_corrupt_tmp";
    const std::string badPath = tmpDir + "/vectors.tsv";
    std::filesystem::remove_all(tmpDir);
    std::filesystem::create_directories(tmpDir);
    {
        std::ofstream f(badPath);
        f << "not_an_id\tbad\tline\n";
        f << "1\tcs\tvalid item\t1,0,0,0\n";
    }
    VectorDB recovered(4);
    int loaded = persistence::loadVectors(badPath, recovered, cosine);
    assert(loaded == 1 && recovered.size() == 1);
    std::filesystem::remove_all(tmpDir);
    std::cout << "[PASS] testMalformedJsonAndEmptyDB\n";
}

int main() {
    testDistances();
    testBruteForceAndKDTreeExactness();
    testHNSWRecallAndRemoval();
    testChunkerAndJson();
    testPersistenceRoundTrip();
    testBM25AndHybridSearch();
    testMalformedJsonAndEmptyDB();
    std::cout << "All C++ unit tests passed!\n";
    return 0;
}
