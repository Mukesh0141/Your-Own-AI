#pragma once

#include "../httplib.h"
#include "json_utils.hpp"
#include <cstdlib>
#include <string>
#include <vector>

class OllamaClient {
    std::string host;
    int         port;

    std::string esc(const std::string& s) const {
        std::string o;
        for (char c : s) {
            if      (c == '"')  o += "\\\"";
            else if (c == '\\') o += "\\\\";
            else if (c == '\n') o += "\\n";
            else if (c == '\r') o += "\\r";
            else if (c == '\t') o += "\\t";
            else                o += c;
        }
        return o;
    }

    std::vector<float> parseEmbedding(const std::string& body) const {
        size_t p = body.find("\"embedding\"");
        if (p == std::string::npos) return {};
        p = body.find('[', p);
        if (p == std::string::npos) return {};
        size_t e = p + 1, depth = 1;
        while (e < body.size() && depth > 0) {
            if (body[e] == '[') depth++;
            else if (body[e] == ']') depth--;
            e++;
        }
        return parseVec(body.substr(p + 1, e - p - 2));
    }

    std::string parseResponse(const std::string& body) const {
        return extractStr(body, "response");
    }

public:
    std::string embedModel = "nomic-embed-text";
    std::string genModel   = "llama3.2";

    OllamaClient(const std::string& h = "172.21.192.1", int p = 11434)
        : host(h), port(p) {
        if (const char* envH = std::getenv("OLLAMA_HOST")) {
            setEndpoint(envH);
        }
    }

    /** Override the Ollama host (and optional :port) from a spec string. */
    void setEndpoint(const std::string& spec) {
        std::string s = spec;
        if (s.rfind("http://", 0) == 0) s = s.substr(7);
        else if (s.rfind("https://", 0) == 0) s = s.substr(8);
        auto slash = s.find('/');
        if (slash != std::string::npos) s = s.substr(0, slash);
        auto col = s.rfind(':');
        if (col != std::string::npos) {
            host = s.substr(0, col);
            try { port = std::stoi(s.substr(col + 1)); } catch (...) {}
        } else if (!s.empty()) {
            host = s;
        }
    }

    const std::string& getHost() const { return host; }
    int getPort() const { return port; }

    bool isAvailable() const {
        httplib::Client cli(host, port);
        cli.set_connection_timeout(2, 0);
        auto res = cli.Get("/api/tags");
        return res && res->status == 200;
    }

    std::vector<float> embed(const std::string& text) const {
        httplib::Client cli(host, port);
        cli.set_connection_timeout(3, 0);
        cli.set_read_timeout(30, 0);
        std::string body = "{\"model\":\"" + embedModel + "\",\"prompt\":\"" + esc(text) + "\"}";
        auto res = cli.Post("/api/embeddings", body, "application/json");
        if (!res || res->status != 200) return {};
        return parseEmbedding(res->body);
    }

    std::string generate(const std::string& prompt) const {
        httplib::Client cli(host, port);
        cli.set_connection_timeout(3, 0);
        cli.set_read_timeout(180, 0);
        std::string body = "{\"model\":\"" + genModel + "\","
                           "\"prompt\":\"" + esc(prompt) + "\","
                           "\"stream\":false}";
        auto res = cli.Post("/api/generate", body, "application/json");
        if (!res || res->status != 200)
            return "ERROR: Ollama unavailable. Run: ollama serve";
        return parseResponse(res->body);
    }
};
