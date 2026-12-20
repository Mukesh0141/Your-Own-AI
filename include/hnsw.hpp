#pragma once

#include "distance.hpp"
#include <algorithm>
#include <cmath>
#include <functional>
#include <queue>
#include <random>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

class HNSW {
    struct Node {
        VectorItem item;
        int maxLyr;
        std::vector<std::vector<int>> nbrs;
    };

    std::unordered_map<int, Node> G;
    int   M, M0, ef_build;
    float mL;
    int   topLayer = -1;
    int   entryPt  = -1;
    std::mt19937 rng;

    int randLevel() {
        std::uniform_real_distribution<float> u(0.0f, 1.0f);
        float r = std::max(u(rng), 1e-9f);
        return (int)std::floor(-std::log(r) * mL);
    }

    std::vector<std::pair<float, int>> searchLayer(
        const std::vector<float>& q, int ep, int ef, int lyr, DistFn dist) const
    {
        std::unordered_map<int, bool> vis;
        std::priority_queue<std::pair<float, int>,
            std::vector<std::pair<float, int>>, std::greater<>> cands;
        std::priority_queue<std::pair<float, int>> found;

        float d0 = dist(q, G.at(ep).item.emb);
        vis[ep] = true;
        cands.push({d0, ep});
        found.push({d0, ep});

        while (!cands.empty()) {
            auto [cd, cid] = cands.top(); cands.pop();
            if ((int)found.size() >= ef && cd > found.top().first) break;
            const auto& node = G.at(cid);
            if (lyr >= (int)node.nbrs.size()) continue;
            for (int nid : node.nbrs[lyr]) {
                if (vis[nid] || !G.count(nid)) continue;
                vis[nid] = true;
                float nd = dist(q, G.at(nid).item.emb);
                if ((int)found.size() < ef || nd < found.top().first) {
                    cands.push({nd, nid});
                    found.push({nd, nid});
                    if ((int)found.size() > ef) found.pop();
                }
            }
        }

        std::vector<std::pair<float, int>> res;
        while (!found.empty()) { res.push_back(found.top()); found.pop(); }
        std::sort(res.begin(), res.end());
        return res;
    }

    // Algorithm 4 (Malkov & Yashunin): prefer diverse neighbors that span distinct clusters
    std::vector<int> selectNbrsHeuristic(
        const std::vector<float>& qEmb,
        const std::vector<std::pair<float, int>>& cands,
        int maxM, DistFn dist) const
    {
        std::vector<int> selected;
        std::vector<int> discarded;
        selected.reserve(maxM);
        for (const auto& [dQE, cid] : cands) {
            if ((int)selected.size() >= maxM) break;
            if (!G.count(cid)) continue;
            bool good = true;
            for (int sid : selected) {
                if (dist(G.at(cid).item.emb, G.at(sid).item.emb) < dQE) {
                    good = false;
                    break;
                }
            }
            if (good) selected.push_back(cid);
            else discarded.push_back(cid);
        }
        // Keep pruned connections if fewer than maxM diverse neighbors were found
        for (int cid : discarded) {
            if ((int)selected.size() >= maxM) break;
            selected.push_back(cid);
        }
        return selected;
    }

public:
    HNSW(int m = 16, int efBuild = 200)
        : M(m), M0(2 * m), ef_build(efBuild),
          mL(1.0f / std::log((float)m)), rng(42) {}

    void insert(const VectorItem& item, DistFn dist) {
        int id  = item.id;
        int lvl = randLevel();
        G[id]   = {item, lvl, std::vector<std::vector<int>>(lvl + 1)};

        if (entryPt == -1) { entryPt = id; topLayer = lvl; return; }

        int ep = entryPt;
        for (int lc = topLayer; lc > lvl; lc--) {
            if (lc < (int)G[ep].nbrs.size()) {
                auto W = searchLayer(item.emb, ep, 1, lc, dist);
                if (!W.empty()) ep = W[0].second;
            }
        }
        for (int lc = std::min(topLayer, lvl); lc >= 0; lc--) {
            auto W   = searchLayer(item.emb, ep, ef_build, lc, dist);
            int maxM = (lc == 0) ? M0 : M;
            auto sel = selectNbrsHeuristic(item.emb, W, maxM, dist);
            G[id].nbrs[lc] = sel;

            for (int nid : sel) {
                if (!G.count(nid)) continue;
                if ((int)G[nid].nbrs.size() <= lc) G[nid].nbrs.resize(lc + 1);
                auto& conn = G[nid].nbrs[lc];
                conn.push_back(id);
                if ((int)conn.size() > maxM) {
                    std::vector<std::pair<float, int>> ds;
                    for (int c : conn) if (G.count(c))
                        ds.push_back({dist(G[nid].item.emb, G[c].item.emb), c});
                    std::sort(ds.begin(), ds.end());
                    conn = selectNbrsHeuristic(G[nid].item.emb, ds, maxM, dist);
                }
            }
            if (!W.empty()) ep = W[0].second;
        }
        if (lvl > topLayer) { topLayer = lvl; entryPt = id; }
    }

    std::vector<std::pair<float, int>> knn(
        const std::vector<float>& q, int k, int ef, DistFn dist) const
    {
        if (entryPt == -1) return {};
        int ep = entryPt;
        for (int lc = topLayer; lc > 0; lc--) {
            if (lc < (int)G.at(ep).nbrs.size()) {
                auto W = searchLayer(q, ep, 1, lc, dist);
                if (!W.empty()) ep = W[0].second;
            }
        }
        auto W = searchLayer(q, ep, std::max(ef, k), 0, dist);
        if ((int)W.size() > k) W.resize(k);
        return W;
    }

    void remove(int id) {
        if (!G.count(id)) return;
        for (auto& [nid, nd] : G)
            for (auto& layer : nd.nbrs)
                layer.erase(std::remove(layer.begin(), layer.end(), id), layer.end());
        if (entryPt == id) {
            entryPt = -1;
            topLayer = -1;
            for (auto& [nid, nd] : G) {
                if (nid != id && nd.maxLyr > topLayer) {
                    entryPt = nid;
                    topLayer = nd.maxLyr;
                }
            }
        }
        G.erase(id);
    }

    void clear() {
        G.clear();
        topLayer = -1;
        entryPt  = -1;
    }

    struct GraphInfo {
        int topLayer, nodeCount;
        std::vector<int> nodesPerLayer, edgesPerLayer;
        struct NV { int id; std::string metadata, category; int maxLyr; };
        struct EV { int src, dst, lyr; };
        std::vector<NV> nodes;
        std::vector<EV> edges;
    };

    GraphInfo getInfo() const {
        GraphInfo gi;
        gi.topLayer  = topLayer;
        gi.nodeCount = (int)G.size();
        int maxL = std::max(topLayer + 1, 1);
        gi.nodesPerLayer.assign(maxL, 0);
        gi.edgesPerLayer.assign(maxL, 0);
        for (const auto& [id, nd] : G) {
            gi.nodes.push_back({id, nd.item.metadata, nd.item.category, nd.maxLyr});
            for (int lc = 0; lc <= nd.maxLyr && lc < maxL; lc++) {
                gi.nodesPerLayer[lc]++;
                if (lc < (int)nd.nbrs.size())
                    for (int nid : nd.nbrs[lc])
                        if (id < nid) {
                            gi.edgesPerLayer[lc]++;
                            gi.edges.push_back({id, nid, lc});
                        }
            }
        }
        return gi;
    }

    size_t size() const { return G.size(); }
};
