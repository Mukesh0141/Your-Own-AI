#pragma once

#include "../httplib.h"
#include "chunker.hpp"
#include "distance.hpp"
#include "doc_db.hpp"
#include "json_utils.hpp"
#include "ollama_client.hpp"
#include "persistence.hpp"
#include "vector_db.hpp"
#include <algorithm>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <sstream>
#include <string>
#include <vector>

namespace app_server {

inline std::string serializeVectorItems(const std::vector<VectorItem>& items) {
    std::ostringstream ss;
    ss << '[';
    for (size_t i = 0; i < items.size(); i++) {
        if (i) ss << ',';
        const auto& v = items[i];
        ss << "{\"id\":"        << v.id
           << ",\"metadata\":"  << jS(v.metadata)
           << ",\"category\":"  << jS(v.category)
           << ",\"embedding\":" << jVec(v.emb) << '}';
    }
    ss << ']';
    return ss.str();
}

inline std::string serializeDocContexts(
    const std::vector<std::pair<float, DocItem>>& hits)
{
    std::ostringstream ss;
    ss << '[';
    for (size_t i = 0; i < hits.size(); i++) {
        if (i) ss << ',';
        ss << "{\"id\":"       << hits[i].second.id
           << ",\"title\":"    << jS(hits[i].second.title)
           << ",\"text\":"     << jS(hits[i].second.text)
           << ",\"distance\":" << std::fixed << std::setprecision(4) << hits[i].first << '}';
    }
    ss << ']';
    return ss.str();
}

/** Register all REST API endpoints, Ollama proxy routes, and static assets on `svr`. */
inline void registerRoutes(
    httplib::Server& svr,
    VectorDB& db,
    DocumentDB& docDB,
    OllamaClient& ollama,
    const std::string& vecPath,
    const std::string& docPath,
    int dims = 16,
    bool mountStatic = true)
{
    svr.Options(".*", [](const httplib::Request&, httplib::Response& res) {
        cors(res);
        res.status = 204;
    });

    // ── DEMO VECTOR ENDPOINTS ─────────────────────────────────────────

    svr.Get("/search", [&db, dims](const httplib::Request& req, httplib::Response& res) {
        cors(res);
        auto q = parseVec(req.get_param_value("v"));
        if ((int)q.size() != dims) {
            res.status = 400;
            res.set_content("{\"error\":\"need " + std::to_string(dims) + "D vector\"}",
                            "application/json");
            return;
        }
        int k = 5;
        try { k = std::stoi(req.get_param_value("k")); } catch (...) {}
        auto metric = req.get_param_value("metric"); if (metric.empty()) metric = "cosine";
        auto algo   = req.get_param_value("algo");   if (algo.empty())   algo   = "hnsw";

        auto out = db.search(q, k, metric, algo);
        std::ostringstream ss;
        ss << "{\"results\":[";
        for (size_t i = 0; i < out.hits.size(); i++) {
            if (i) ss << ',';
            auto& h = out.hits[i];
            ss << "{\"id\":"        << h.id
               << ",\"metadata\":"  << jS(h.meta)
               << ",\"category\":"  << jS(h.cat)
               << ",\"distance\":"  << std::fixed << std::setprecision(6) << h.dist
               << ",\"embedding\":" << jVec(h.emb) << '}';
        }
        ss << "],\"latencyUs\":" << out.us
           << ",\"algo\":"       << jS(out.algo)
           << ",\"metric\":"     << jS(out.metric) << '}';
        res.set_content(ss.str(), "application/json");
    });

    svr.Post("/insert", [&db, vecPath, dims](const httplib::Request& req, httplib::Response& res) {
        cors(res);
        std::string meta, cat; std::vector<float> emb;
        if (!parseBody(req.body, meta, cat, emb) || (int)emb.size() != dims) {
            res.status = 400;
            res.set_content("{\"error\":\"invalid body\"}", "application/json");
            return;
        }
        int id = db.insert(meta, cat, emb, getDistFn("cosine"));
        if (!vecPath.empty()) persistence::saveVectors(vecPath, db);
        res.set_content("{\"id\":" + std::to_string(id) + "}", "application/json");
    });

    svr.Post("/insert-batch", [&db, vecPath, dims](const httplib::Request& req, httplib::Response& res) {
        cors(res);
        std::vector<BatchItemInput> items;
        if (!parseBatchBody(req.body, items)) {
            res.status = 400;
            res.set_content("{\"error\":\"invalid batch body\"}", "application/json");
            return;
        }
        for (const auto& it : items) {
            if ((int)it.embedding.size() != dims) {
                res.status = 400;
                res.set_content("{\"error\":\"each vector must be " + std::to_string(dims) + "D\"}",
                                "application/json");
                return;
            }
        }
        std::ostringstream ss;
        ss << "{\"ids\":[";
        auto dist = getDistFn("cosine");
        for (size_t i = 0; i < items.size(); ++i) {
            int id = db.insert(items[i].metadata, items[i].category, items[i].embedding, dist);
            if (i) ss << ',';
            ss << id;
        }
        if (!vecPath.empty()) persistence::saveVectors(vecPath, db);
        ss << "],\"count\":" << items.size() << '}';
        res.set_content(ss.str(), "application/json");
    });

    svr.Delete(R"(/delete/(\d+))", [&db, vecPath](const httplib::Request& req, httplib::Response& res) {
        cors(res);
        int id  = std::stoi(req.matches[1]);
        bool ok = db.remove(id);
        if (!ok) res.status = 404;
        else if (!vecPath.empty()) persistence::saveVectors(vecPath, db);
        res.set_content("{\"ok\":" + std::string(ok ? "true" : "false") + "}",
                        "application/json");
    });

    svr.Get("/items", [&db](const httplib::Request&, httplib::Response& res) {
        cors(res);
        res.set_content(serializeVectorItems(db.all()), "application/json");
    });

    svr.Get("/export", [&db, dims](const httplib::Request&, httplib::Response& res) {
        cors(res);
        auto items = db.all();
        std::ostringstream ss;
        ss << "{\"dims\":" << dims
           << ",\"count\":" << items.size()
           << ",\"items\":" << serializeVectorItems(items) << '}';
        res.set_header("Content-Disposition", "attachment; filename=\"vectors-export.json\"");
        res.set_content(ss.str(), "application/json");
    });

    svr.Get("/benchmark", [&db, dims](const httplib::Request& req, httplib::Response& res) {
        cors(res);
        auto q = parseVec(req.get_param_value("v"));
        if ((int)q.size() != dims) {
            res.status = 400;
            res.set_content("{\"error\":\"need " + std::to_string(dims) + "D vector\"}",
                            "application/json");
            return;
        }
        int k = 5; try { k = std::stoi(req.get_param_value("k")); } catch (...) {}
        auto metric = req.get_param_value("metric"); if (metric.empty()) metric = "cosine";
        auto b = db.benchmark(q, k, metric);
        std::ostringstream ss;
        ss << "{\"bruteforceUs\":" << b.bfUs << ",\"kdtreeUs\":" << b.kdUs
           << ",\"hnswUs\":"       << b.hnswUs << ",\"itemCount\":" << b.n << '}';
        res.set_content(ss.str(), "application/json");
    });

    svr.Get("/hnsw-info", [&db](const httplib::Request&, httplib::Response& res) {
        cors(res);
        auto gi = db.hnswInfo();
        std::ostringstream ss;
        ss << "{\"topLayer\":" << gi.topLayer << ",\"nodeCount\":" << gi.nodeCount
           << ",\"nodesPerLayer\":[";
        for (size_t i = 0; i < gi.nodesPerLayer.size(); i++) {
            if (i) ss << ',';
            ss << gi.nodesPerLayer[i];
        }
        ss << "],\"edgesPerLayer\":[";
        for (size_t i = 0; i < gi.edgesPerLayer.size(); i++) {
            if (i) ss << ',';
            ss << gi.edgesPerLayer[i];
        }
        ss << "],\"nodes\":[";
        for (size_t i = 0; i < gi.nodes.size(); i++) {
            if (i) ss << ',';
            auto& n = gi.nodes[i];
            ss << "{\"id\":" << n.id << ",\"metadata\":" << jS(n.metadata)
               << ",\"category\":" << jS(n.category) << ",\"maxLyr\":" << n.maxLyr << '}';
        }
        ss << "],\"edges\":[";
        for (size_t i = 0; i < gi.edges.size(); i++) {
            if (i) ss << ',';
            auto& e = gi.edges[i];
            ss << "{\"src\":" << e.src << ",\"dst\":" << e.dst << ",\"lyr\":" << e.lyr << '}';
        }
        ss << "]}";
        res.set_content(ss.str(), "application/json");
    });

    // ── DOCUMENT + RAG ENDPOINTS ──────────────────────────────────────

    svr.Post("/doc/insert", [&docDB, &ollama, docPath](const httplib::Request& req, httplib::Response& res) {
        cors(res);
        auto title = extractStr(req.body, "title");
        auto text  = extractStr(req.body, "text");
        if (title.empty() || text.empty()) {
            res.status = 400;
            res.set_content("{\"error\":\"need title and text\"}", "application/json");
            return;
        }

        auto chunks = chunkText(text, 250, 30);
        std::vector<int> ids;

        for (int i = 0; i < (int)chunks.size(); i++) {
            auto emb = ollama.embed(chunks[i]);
            if (emb.empty()) {
                res.status = 503;
                res.set_content(
                    "{\"error\":\"Ollama unavailable. "
                    "Install from https://ollama.com then run: "
                    "ollama pull nomic-embed-text && ollama pull llama3.2\"}",
                    "application/json");
                return;
            }
            std::string chunkTitle = (chunks.size() > 1)
                ? title + " [" + std::to_string(i + 1) + "/" + std::to_string(chunks.size()) + "]"
                : title;
            ids.push_back(docDB.insert(chunkTitle, chunks[i], emb));
        }
        if (!docPath.empty()) persistence::saveDocs(docPath, docDB);

        std::ostringstream ss;
        ss << "{\"ids\":[";
        for (size_t i = 0; i < ids.size(); i++) { if (i) ss << ','; ss << ids[i]; }
        ss << "],\"chunks\":" << chunks.size()
           << ",\"dims\":"    << docDB.getDims() << '}';
        res.set_content(ss.str(), "application/json");
    });

    svr.Delete(R"(/doc/delete/(\d+))", [&docDB, docPath](const httplib::Request& req, httplib::Response& res) {
        cors(res);
        int id  = std::stoi(req.matches[1]);
        bool ok = docDB.remove(id);
        if (!ok) res.status = 404;
        else if (!docPath.empty()) persistence::saveDocs(docPath, docDB);
        res.set_content("{\"ok\":" + std::string(ok ? "true" : "false") + "}",
                        "application/json");
    });

    svr.Get("/doc/list", [&docDB](const httplib::Request&, httplib::Response& res) {
        cors(res);
        auto docs = docDB.all();
        std::ostringstream ss; ss << '[';
        for (size_t i = 0; i < docs.size(); i++) {
            if (i) ss << ',';
            std::string preview = docs[i].text.substr(0, 120);
            if (docs[i].text.size() > 120) preview += "…";
            ss << "{\"id\":" << docs[i].id
               << ",\"title\":" << jS(docs[i].title)
               << ",\"preview\":" << jS(preview)
               << ",\"words\":"  << (int)std::count(docs[i].text.begin(), docs[i].text.end(), ' ') + 1
               << '}';
        }
        ss << ']';
        res.set_content(ss.str(), "application/json");
    });

    svr.Get(R"(/doc/chunks/(\d+))", [&docDB](const httplib::Request& req, httplib::Response& res) {
        cors(res);
        int id = std::stoi(req.matches[1]);
        auto docs = docDB.all();
        for (const auto& d : docs) {
            if (d.id == id) {
                std::ostringstream ss;
                ss << "{\"id\":" << d.id
                   << ",\"title\":" << jS(d.title)
                   << ",\"text\":" << jS(d.text)
                   << ",\"words\":" << (int)std::count(d.text.begin(), d.text.end(), ' ') + 1
                   << ",\"dims\":" << d.emb.size() << '}';
                res.set_content(ss.str(), "application/json");
                return;
            }
        }
        res.status = 404;
        res.set_content("{\"error\":\"chunk not found\"}", "application/json");
    });

    svr.Post("/doc/search", [&docDB, &ollama](const httplib::Request& req, httplib::Response& res) {
        cors(res);
        auto question = extractStr(req.body, "question");
        int  k        = extractInt(req.body, "k", 3);
        if (question.empty()) {
            res.status = 400;
            res.set_content("{\"error\":\"need question\"}", "application/json");
            return;
        }

        auto qEmb = ollama.embed(question);
        if (qEmb.empty()) {
            res.status = 503;
            res.set_content("{\"error\":\"Ollama unavailable\"}", "application/json");
            return;
        }

        auto hits = docDB.hybridSearch(question, qEmb, k);
        res.set_content("{\"contexts\":" + serializeDocContexts(hits) + '}', "application/json");
    });

    svr.Post("/doc/ask", [&docDB, &ollama](const httplib::Request& req, httplib::Response& res) {
        cors(res);
        auto question = extractStr(req.body, "question");
        int  k        = extractInt(req.body, "k", 3);
        if (question.empty()) {
            res.status = 400;
            res.set_content("{\"error\":\"need question\"}", "application/json");
            return;
        }

        auto qEmb = ollama.embed(question);
        if (qEmb.empty()) {
            res.status = 503;
            res.set_content("{\"error\":\"Ollama unavailable\"}", "application/json");
            return;
        }

        auto hits = docDB.hybridSearch(question, qEmb, k);

        std::ostringstream ctx;
        for (int i = 0; i < (int)hits.size(); i++) {
            ctx << "[" << (i + 1) << "] " << hits[i].second.title << ":\n"
                << hits[i].second.text << "\n\n";
        }
        std::string prompt =
            "You are a helpful assistant. Answer the user's question directly. "
            "Use the provided context if it contains relevant information. "
            "If it doesn't, just use your own general knowledge. "
            "IMPORTANT: Do NOT mention the 'context', 'provided text', or say things like 'the context doesn't mention'. "
            "Just answer the question naturally.\n\n"
            "Context:\n" + ctx.str() +
            "Question: " + question + "\n\n"
            "Answer:";

        auto answer = ollama.generate(prompt);

        std::ostringstream ss;
        ss << "{\"answer\":" << jS(answer)
           << ",\"model\":"  << jS(ollama.genModel)
           << ",\"contexts\":" << serializeDocContexts(hits)
           << ",\"docCount\":" << docDB.size() << '}';
        res.set_content(ss.str(), "application/json");
    });

    // ── STATUS & STATS ────────────────────────────────────────────────

    const auto startTp = std::chrono::steady_clock::now();
    svr.Get("/health", [&db, &docDB, startTp](const httplib::Request&, httplib::Response& res) {
        cors(res);
        auto upMs = std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::steady_clock::now() - startTp).count();
        std::ostringstream ss;
        ss << "{\"ok\":true"
           << ",\"uptimeMs\":" << upMs
           << ",\"vectors\":"  << db.size()
           << ",\"docs\":"     << docDB.size() << '}';
        res.set_content(ss.str(), "application/json");
    });

    svr.Get("/status", [&db, &docDB, &ollama, dims](const httplib::Request&, httplib::Response& res) {
        cors(res);
        bool up = ollama.isAvailable();
        std::ostringstream ss;
        ss << "{\"ollamaAvailable\":"  << (up ? "true" : "false")
           << ",\"embedModel\":"       << jS(ollama.embedModel)
           << ",\"genModel\":"         << jS(ollama.genModel)
           << ",\"docCount\":"         << docDB.size()
           << ",\"docDims\":"          << docDB.getDims()
           << ",\"demoDims\":"         << dims
           << ",\"demoCount\":"        << db.size() << '}';
        res.set_content(ss.str(), "application/json");
    });

    svr.Get("/stats", [&db, dims](const httplib::Request&, httplib::Response& res) {
        cors(res);
        std::ostringstream ss;
        ss << "{\"count\":"      << db.size()
           << ",\"dims\":"       << dims
           << ",\"algorithms\":[\"bruteforce\",\"kdtree\",\"hnsw\"]"
           << ",\"metrics\":[\"euclidean\",\"cosine\",\"manhattan\",\"chebyshev\"]}";
        res.set_content(ss.str(), "application/json");
    });

    // ── OLLAMA PROXY ──────────────────────────────────────────────────

    svr.Get("/ollama/api/tags", [&ollama](const httplib::Request&, httplib::Response& res) {
        cors(res);
        httplib::Client cli(ollama.getHost(), ollama.getPort());
        cli.set_connection_timeout(2, 0);
        cli.set_read_timeout(10, 0);
        auto r = cli.Get("/api/tags");
        if (!r) {
            res.status = 502;
            res.set_content("{\"error\":\"Ollama unavailable\"}", "application/json");
            return;
        }
        res.status = r->status;
        res.set_content(r->body, "application/json");
    });

    svr.Post("/ollama/api/chat", [&ollama](const httplib::Request& req, httplib::Response& res) {
        cors(res);
        std::string body = req.body;
        res.set_chunked_content_provider("application/x-ndjson",
            [&ollama, body](size_t, httplib::DataSink& sink) {
                httplib::Client cli(ollama.getHost(), ollama.getPort());
                cli.set_connection_timeout(3, 0);
                cli.set_read_timeout(180, 0);
                auto r = cli.Post("/api/chat", httplib::Headers{}, body, "application/json",
                    [&](const char* data, size_t len) {
                        return sink.is_writable() && sink.write(data, len);
                    });
                if (!r) {
                    std::string err = "{\"error\":\"Ollama unavailable. Start it with ollama serve.\"}\n";
                    sink.write(err.data(), err.size());
                } else if (r->status >= 400 && !r->body.empty()) {
                    sink.write(r->body.data(), r->body.size());
                }
                sink.done();
                return false;
            });
    });

    if (mountStatic) {
        std::error_code assetEc;
        std::filesystem::create_directories("assets", assetEc);
        svr.set_file_extension_and_mimetype_mapping("webmanifest", "application/manifest+json");
        svr.set_file_extension_and_mimetype_mapping("svg", "image/svg+xml");
        svr.set_mount_point("/assets", "./assets");

        auto serveFile = [](const char* path, const char* mime, httplib::Response& res) {
            std::ifstream f(path);
            if (!f.is_open()) { res.status = 404; return; }
            res.set_content(
                std::string(std::istreambuf_iterator<char>(f),
                            std::istreambuf_iterator<char>()),
                mime);
        };
        svr.Get("/", [serveFile](const httplib::Request&, httplib::Response& res) {
            serveFile("index.html", "text/html", res);
        });
        svr.Get("/sw.js", [serveFile](const httplib::Request&, httplib::Response& res) {
            serveFile("assets/sw.js", "application/javascript", res);
        });
    }
}

} // namespace app_server
