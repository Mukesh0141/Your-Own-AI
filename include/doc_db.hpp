#pragma once

#include "bm25.hpp"
#include "bruteforce.hpp"
#include "distance.hpp"
#include "hnsw.hpp"
#include <algorithm>
#include <mutex>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

struct DocItem {
    int id = 0;
    std::string title;
    std::string text;
    std::vector<float> emb;
};

class DocumentDB {
    std::unordered_map<int, DocItem> store;
    HNSW       hnsw;
    BruteForce bf;
    BM25Index  bm25;
    std::mutex mu;
    int nextId = 1;
    int dims   = 0;

public:
    DocumentDB() : hnsw(16, 200) {}

    int insert(const std::string& title, const std::string& text,
               const std::vector<float>& emb)
    {
        std::lock_guard<std::mutex> lk(mu);
        if (dims == 0) dims = (int)emb.size();
        DocItem item{nextId++, title, text, emb};
        store[item.id] = item;
        VectorItem vi{item.id, title, "doc", emb};
        hnsw.insert(vi, cosine);
        bf.insert(vi);
        bm25.insert(item.id, title + " " + text);
        return item.id;
    }

    void restoreDoc(const DocItem& item) {
        std::lock_guard<std::mutex> lk(mu);
        if (dims == 0) dims = (int)item.emb.size();
        store[item.id] = item;
        nextId = std::max(nextId, item.id + 1);
        VectorItem vi{item.id, item.title, "doc", item.emb};
        hnsw.insert(vi, cosine);
        bf.insert(vi);
        bm25.insert(item.id, item.title + " " + item.text);
    }

    std::vector<std::pair<float, DocItem>> search(
        const std::vector<float>& q, int k, float max_dist = 0.7f)
    {
        std::lock_guard<std::mutex> lk(mu);
        if (store.empty()) return {};
        auto raw = (store.size() < 10)
                   ? bf.knn(q, k, cosine)
                   : hnsw.knn(q, k, 50, cosine);
        std::vector<std::pair<float, DocItem>> out;
        for (const auto& [d, id] : raw)
            if (store.count(id) && d <= max_dist) out.push_back({d, store[id]});
        return out;
    }

    // Hybrid search combining cosine vector search and BM25 via Reciprocal Rank Fusion (RRF)
    std::vector<std::pair<float, DocItem>> hybridSearch(
        const std::string& queryText, const std::vector<float>& q,
        int k, float max_dist = 0.75f)
    {
        std::lock_guard<std::mutex> lk(mu);
        if (store.empty()) return {};
        int pool = std::max(k * 3, 10);
        auto vecRaw = (store.size() < 10)
                      ? bf.knn(q, pool, cosine)
                      : hnsw.knn(q, pool, 50, cosine);
        auto lexRaw = bm25.search(queryText, pool);

        std::unordered_map<int, float> distById;
        std::unordered_map<int, double> rrf;
        for (size_t i = 0; i < vecRaw.size(); i++) {
            int id = vecRaw[i].second;
            float d = vecRaw[i].first;
            distById[id] = d;
            if (d <= max_dist) rrf[id] += 1.0 / (60.0 + (double)(i + 1));
        }
        for (size_t i = 0; i < lexRaw.size(); i++) {
            int id = lexRaw[i].second;
            rrf[id] += 0.85 / (60.0 + (double)(i + 1));
            if (!distById.count(id) && store.count(id))
                distById[id] = cosine(q, store.at(id).emb);
        }

        std::vector<std::pair<double, int>> ranked;
        ranked.reserve(rrf.size());
        for (const auto& [id, score] : rrf) {
            if (store.count(id)) ranked.push_back({score, id});
        }
        std::sort(ranked.begin(), ranked.end(), [](const auto& a, const auto& b) {
            return a.first > b.first;
        });

        std::vector<std::pair<float, DocItem>> out;
        for (size_t i = 0; i < ranked.size() && (int)out.size() < k; i++) {
            int id = ranked[i].second;
            float d = distById.count(id) ? distById[id] : 1.0f;
            out.push_back({d, store.at(id)});
        }
        return out;
    }

    bool remove(int id) {
        std::lock_guard<std::mutex> lk(mu);
        if (!store.count(id)) return false;
        store.erase(id);
        hnsw.remove(id);
        bf.remove(id);
        bm25.remove(id);
        return true;
    }

    std::vector<DocItem> all() {
        std::lock_guard<std::mutex> lk(mu);
        std::vector<DocItem> r;
        for (const auto& [id, v] : store) r.push_back(v);
        return r;
    }

    size_t size() {
        std::lock_guard<std::mutex> lk(mu);
        return store.size();
    }

    int getDims() {
        std::lock_guard<std::mutex> lk(mu);
        return dims;
    }
};
