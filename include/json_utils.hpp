#pragma once

#include "../httplib.h"
#include <iomanip>
#include <sstream>
#include <string>
#include <vector>

inline std::string jS(const std::string& s) {
    std::string o = "\"";
    for (char c : s) {
        if      (c == '"')  o += "\\\"";
        else if (c == '\\') o += "\\\\";
        else if (c == '\n') o += "\\n";
        else if (c == '\r') o += "\\r";
        else if (c == '\t') o += "\\t";
        else                o += c;
    }
    return o + '"';
}

inline std::string jVec(const std::vector<float>& v) {
    std::ostringstream ss;
    ss << '[';
    for (size_t i = 0; i < v.size(); i++) {
        if (i) ss << ',';
        ss << std::fixed << std::setprecision(4) << v[i];
    }
    return ss.str() + ']';
}

inline std::vector<float> parseVec(const std::string& s) {
    std::vector<float> v;
    std::istringstream ss(s);
    std::string t;
    while (std::getline(ss, t, ',')) {
        try { v.push_back(std::stof(t)); } catch (...) {}
    }
    return v;
}

inline std::string extractStr(const std::string& body, const std::string& key) {
    size_t p = body.find('"' + key + '"');
    if (p == std::string::npos) return "";
    size_t colon = body.find(':', p);
    if (colon == std::string::npos) return "";
    p = colon + 1;
    while (p < body.size() && (body[p] == ' ' || body[p] == '\t')) p++;
    if (p >= body.size() || body[p] != '"') return "";
    p++;
    std::string result;
    while (p < body.size()) {
        if (body[p] == '"') break;
        if (body[p] == '\\' && p + 1 < body.size()) {
            p++;
            switch (body[p]) {
                case '"':  result += '"';  break;
                case '\\': result += '\\'; break;
                case 'n':  result += '\n'; break;
                case 'r':  result += '\r'; break;
                case 't':  result += '\t'; break;
                default:   result += body[p]; break;
            }
        } else {
            result += body[p];
        }
        p++;
    }
    return result;
}

inline int extractInt(const std::string& body, const std::string& key, int def = 0) {
    size_t p = body.find('"' + key + '"');
    if (p == std::string::npos) return def;
    size_t colon = body.find(':', p);
    if (colon == std::string::npos) return def;
    p = colon + 1;
    while (p < body.size() && (body[p] == ' ' || body[p] == '\t')) p++;
    try { return std::stoi(body.substr(p)); } catch (...) { return def; }
}

inline bool parseBody(const std::string& b, std::string& meta,
                      std::string& cat, std::vector<float>& emb)
{
    meta = extractStr(b, "metadata");
    cat  = extractStr(b, "category");
    auto extractArr = [&](const std::string& key) -> std::vector<float> {
        size_t p = b.find('"' + key + '"');
        if (p == std::string::npos) return {};
        p = b.find('[', p);
        if (p == std::string::npos) return {};
        size_t e = b.find(']', p);
        if (e == std::string::npos) return {};
        return parseVec(b.substr(p + 1, e - p - 1));
    };
    emb = extractArr("embedding");
    return !meta.empty() && !emb.empty();
}

struct BatchItemInput {
    std::string metadata;
    std::string category;
    std::vector<float> embedding;
};

/**
 * Parse a JSON array (or {"items":[...]}) of {metadata,category,embedding} objects.
 * Returns false if the input contains malformed objects or zero valid items.
 */
inline bool parseBatchBody(const std::string& body, std::vector<BatchItemInput>& out) {
    out.clear();
    size_t start = body.find('[');
    if (start == std::string::npos) return false;
    size_t i = start + 1;
    while (i < body.size()) {
        while (i < body.size() && (body[i] == ' ' || body[i] == '\t' || body[i] == '\n' ||
               body[i] == '\r' || body[i] == ',')) {
            i++;
        }
        if (i >= body.size() || body[i] == ']') break;
        if (body[i] != '{') return false;
        size_t objStart = i;
        int depth = 0;
        bool inStr = false;
        while (i < body.size()) {
            char c = body[i];
            if (c == '"' && (i == objStart || body[i - 1] != '\\')) {
                inStr = !inStr;
            } else if (!inStr) {
                if (c == '{') depth++;
                else if (c == '}') {
                    depth--;
                    if (depth == 0) { i++; break; }
                }
            }
            i++;
        }
        if (depth != 0) return false;
        BatchItemInput item;
        if (!parseBody(body.substr(objStart, i - objStart),
                       item.metadata, item.category, item.embedding)) {
            return false;
        }
        out.push_back(std::move(item));
    }
    return !out.empty();
}

inline void cors(httplib::Response& res) {
    res.set_header("Access-Control-Allow-Origin",  "*");
    res.set_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.set_header("Access-Control-Allow-Headers", "Content-Type");
}
