#pragma once

#include <algorithm>
#include <cctype>
#include <cmath>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

class BM25Index {
    struct DocTerms {
        int len = 0;
        std::unordered_map<std::string, int> tf;
    };

    std::unordered_map<int, DocTerms> docs;
    std::unordered_map<std::string, int> df;
    long long totalLen = 0;

public:
    static const std::unordered_set<std::string>& stopWords() {
        static const std::unordered_set<std::string> sw = {
            "a", "an", "and", "are", "as", "at", "be", "by", "for", "from",
            "how", "in", "is", "it", "of", "on", "or", "that", "the", "this",
            "to", "was", "were", "what", "which", "who", "why", "with"
        };
        return sw;
    }

    static void pushToken(std::vector<std::string>& out, std::string& cur) {
        if (cur.empty()) return;
        if (!stopWords().count(cur)) {
            if (cur.size() > 4 && cur.back() == 's' && cur[cur.size() - 2] != 's') {
                cur.pop_back();
            }
            if (!stopWords().count(cur)) out.push_back(cur);
        }
        cur.clear();
    }

    static std::vector<std::string> tokenize(const std::string& text) {
        std::vector<std::string> out;
        std::string cur;
        for (unsigned char c : text) {
            if (std::isalnum(c)) {
                cur.push_back(static_cast<char>(std::tolower(c)));
            } else if (!cur.empty()) {
                pushToken(out, cur);
            }
        }
        pushToken(out, cur);
        return out;
    }

    void insert(int id, const std::string& text) {
        remove(id);
        auto toks = tokenize(text);
        DocTerms dt;
        dt.len = (int)toks.size();
        for (const auto& t : toks) dt.tf[t]++;
        for (const auto& [t, _] : dt.tf) df[t]++;
        totalLen += dt.len;
        docs[id] = std::move(dt);
    }

    void remove(int id) {
        auto it = docs.find(id);
        if (it == docs.end()) return;
        totalLen -= it->second.len;
        for (const auto& [t, _] : it->second.tf) {
            auto dit = df.find(t);
            if (dit != df.end() && --dit->second <= 0) df.erase(dit);
        }
        docs.erase(it);
    }

    std::vector<std::pair<float, int>> search(const std::string& query, int k,
                                              float k1 = 1.5f, float b = 0.75f) const
    {
        if (docs.empty()) return {};
        auto qToks = tokenize(query);
        if (qToks.empty()) return {};

        double N = (double)docs.size();
        double avgdl = totalLen > 0 ? (double)totalLen / N : 1.0;

        std::unordered_map<int, double> scores;
        for (const auto& qt : qToks) {
            auto dit = df.find(qt);
            if (dit == df.end()) continue;
            double n_q = (double)dit->second;
            double idf = std::log((N - n_q + 0.5) / (n_q + 0.5) + 1.0);
            for (const auto& [docId, dt] : docs) {
                auto tit = dt.tf.find(qt);
                if (tit == dt.tf.end()) continue;
                double f = (double)tit->second;
                double num = f * (k1 + 1.0);
                double den = f + k1 * (1.0 - b + b * ((double)dt.len / avgdl));
                scores[docId] += idf * (num / den);
            }
        }

        std::vector<std::pair<float, int>> out;
        out.reserve(scores.size());
        for (const auto& [id, sc] : scores) {
            if (sc > 0.0) out.push_back({(float)sc, id});
        }
        std::sort(out.begin(), out.end(), [](const auto& a, const auto& b) {
            return a.first > b.first;
        });
        if ((int)out.size() > k) out.resize(k);
        return out;
    }

    size_t size() const { return docs.size(); }
};
