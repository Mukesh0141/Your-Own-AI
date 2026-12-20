#pragma once

#include "doc_db.hpp"
#include "json_utils.hpp"
#include "vector_db.hpp"
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <sstream>
#include <string>
#include <vector>

namespace persistence {

inline std::string hexEncode(const std::string& in) {
    static const char* H = "0123456789abcdef";
    std::string out;
    out.reserve(in.size() * 2);
    for (unsigned char c : in) {
        out.push_back(H[c >> 4]);
        out.push_back(H[c & 0x0F]);
    }
    return out;
}

inline std::string hexDecode(const std::string& in) {
    auto val = [](char c) -> int {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'a' && c <= 'f') return c - 'a' + 10;
        if (c >= 'A' && c <= 'F') return c - 'A' + 10;
        return -1;
    };
    std::string out;
    out.reserve(in.size() / 2);
    for (size_t i = 0; i + 1 < in.size(); i += 2) {
        int hi = val(in[i]), lo = val(in[i + 1]);
        if (hi < 0 || lo < 0) break;
        out.push_back(static_cast<char>((hi << 4) | lo));
    }
    return out;
}

inline std::string encodeVec(const std::vector<float>& v) {
    std::ostringstream ss;
    ss << std::setprecision(7);
    for (size_t i = 0; i < v.size(); i++) {
        if (i) ss << ',';
        ss << v[i];
    }
    return ss.str();
}

inline void ensureParent(const std::string& path) {
    std::filesystem::path p(path);
    if (p.has_parent_path()) {
        std::error_code ec;
        std::filesystem::create_directories(p.parent_path(), ec);
    }
}

inline bool saveVectors(const std::string& path, VectorDB& db) {
    ensureParent(path);
    std::ofstream out(path, std::ios::trunc);
    if (!out.is_open()) return false;
    for (const auto& v : db.all()) {
        out << v.id << '\t'
            << hexEncode(v.metadata) << '\t'
            << hexEncode(v.category) << '\t'
            << encodeVec(v.emb) << '\n';
    }
    return out.good();
}

inline int loadVectors(const std::string& path, VectorDB& db, DistFn dist) {
    std::ifstream in(path);
    if (!in.is_open()) return 0;
    int count = 0;
    std::string line;
    while (std::getline(in, line)) {
        if (line.empty()) continue;
        std::istringstream ss(line);
        std::string idS, metaH, catH, vecS;
        if (!std::getline(ss, idS, '\t') ||
            !std::getline(ss, metaH, '\t') ||
            !std::getline(ss, catH, '\t') ||
            !std::getline(ss, vecS)) continue;
        try {
            int id = std::stoi(idS);
            auto emb = parseVec(vecS);
            if ((int)emb.size() != db.dims) continue;
            db.restoreItem({id, hexDecode(metaH), hexDecode(catH), emb}, dist);
            count++;
        } catch (...) {}
    }
    return count;
}

inline bool saveDocs(const std::string& path, DocumentDB& docDB) {
    ensureParent(path);
    std::ofstream out(path, std::ios::trunc);
    if (!out.is_open()) return false;
    for (const auto& d : docDB.all()) {
        out << d.id << '\t'
            << hexEncode(d.title) << '\t'
            << hexEncode(d.text) << '\t'
            << encodeVec(d.emb) << '\n';
    }
    return out.good();
}

inline int loadDocs(const std::string& path, DocumentDB& docDB) {
    std::ifstream in(path);
    if (!in.is_open()) return 0;
    int count = 0;
    std::string line;
    while (std::getline(in, line)) {
        if (line.empty()) continue;
        std::istringstream ss(line);
        std::string idS, titleH, textH, vecS;
        if (!std::getline(ss, idS, '\t') ||
            !std::getline(ss, titleH, '\t') ||
            !std::getline(ss, textH, '\t') ||
            !std::getline(ss, vecS)) continue;
        try {
            int id = std::stoi(idS);
            auto emb = parseVec(vecS);
            if (emb.empty()) continue;
            docDB.restoreDoc({id, hexDecode(titleH), hexDecode(textH), emb});
            count++;
        } catch (...) {}
    }
    return count;
}

} // namespace persistence
