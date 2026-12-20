#include "../httplib.h"
#include "../include/app_server.hpp"
#include "../include/doc_db.hpp"
#include "../include/ollama_client.hpp"
#include "../include/vector_db.hpp"
#include <cassert>
#include <iostream>
#include <string>
#include <thread>

static bool contains(const std::string& hay, const std::string& needle) {
    return hay.find(needle) != std::string::npos;
}

int main() {
    constexpr int DIMS = 4;
    VectorDB db(DIMS);
    DocumentDB docDB;
    OllamaClient ollama("127.0.0.1", 19); // deterministic fast-refused port

    httplib::Server svr;
    app_server::registerRoutes(svr, db, docDB, ollama, "", "", DIMS, false);

    int port = svr.bind_to_any_port("127.0.0.1");
    assert(port > 0);
    std::thread serverThread([&]() { svr.listen_after_bind(); });
    svr.wait_until_ready();

    httplib::Client cli("127.0.0.1", port);
    cli.set_connection_timeout(2, 0);
    cli.set_read_timeout(5, 0);

    // 1. /health, /status, and /stats
    auto rHealth = cli.Get("/health");
    assert(rHealth && rHealth->status == 200);
    assert(contains(rHealth->body, "\"ok\":true"));

    auto rStatus = cli.Get("/status");
    assert(rStatus && rStatus->status == 200);
    assert(contains(rStatus->body, "\"demoDims\":4"));

    auto rStats = cli.Get("/stats");
    assert(rStats && rStats->status == 200);
    assert(contains(rStats->body, "\"algorithms\":[\"bruteforce\",\"kdtree\",\"hnsw\"]"));
    assert(contains(rStats->body, "\"chebyshev\""));

    // 2. Empty /items
    auto rEmpty = cli.Get("/items");
    assert(rEmpty && rEmpty->status == 200 && rEmpty->body == "[]");

    // 3. POST /insert (valid + 400 validation)
    auto rBadIns = cli.Post("/insert", R"({"metadata":"bad","category":"cs","embedding":[1,2]})", "application/json");
    assert(rBadIns && rBadIns->status == 400);

    auto rIns = cli.Post("/insert", R"({"metadata":"first item","category":"cs","embedding":[1,0,0,0]})", "application/json");
    assert(rIns && rIns->status == 200 && contains(rIns->body, "\"id\":1"));

    // 4. POST /insert-batch (valid + 400 validation)
    auto rBadBatch = cli.Post("/insert-batch", R"([{"metadata":"bad","category":"cs","embedding":[1,0]}])", "application/json");
    assert(rBadBatch && rBadBatch->status == 400);

    auto rBatch = cli.Post(
        "/insert-batch",
        R"([{"metadata":"second","category":"math","embedding":[0,1,0,0]},{"metadata":"third","category":"food","embedding":[0,0,1,0]}])",
        "application/json");
    assert(rBatch && rBatch->status == 200);
    assert(contains(rBatch->body, "\"count\":2"));

    // 5. GET /search (valid + 400)
    auto rBadSearch = cli.Get("/search?v=1,0&k=2");
    assert(rBadSearch && rBadSearch->status == 400);

    auto rSearch = cli.Get("/search?v=1,0,0,0&k=2&algo=hnsw&metric=cosine");
    assert(rSearch && rSearch->status == 200);
    assert(contains(rSearch->body, "\"algo\":\"hnsw\""));
    assert(contains(rSearch->body, "first item"));

    auto rChebSearch = cli.Get("/search?v=1,0,0,0&k=2&algo=kdtree&metric=chebyshev");
    assert(rChebSearch && rChebSearch->status == 200);
    assert(contains(rChebSearch->body, "\"metric\":\"chebyshev\""));

    auto rExport = cli.Get("/export");
    assert(rExport && rExport->status == 200);
    assert(contains(rExport->body, "\"count\":3"));
    assert(rExport->has_header("Content-Disposition"));

    // 6. GET /benchmark and /hnsw-info
    auto rBench = cli.Get("/benchmark?v=1,0,0,0&k=2");
    assert(rBench && rBench->status == 200 && contains(rBench->body, "\"hnswUs\""));

    auto rHnsw = cli.Get("/hnsw-info");
    assert(rHnsw && rHnsw->status == 200 && contains(rHnsw->body, "\"nodeCount\":3"));

    // 7. DELETE /delete/:id and /doc/delete/:id (200 and 404)
    auto rDelOk = cli.Delete("/delete/1");
    assert(rDelOk && rDelOk->status == 200 && contains(rDelOk->body, "\"ok\":true"));

    auto rDelMissing = cli.Delete("/delete/99999");
    assert(rDelMissing && rDelMissing->status == 404 && contains(rDelMissing->body, "\"ok\":false"));

    auto rDocDelMissing = cli.Delete("/doc/delete/99999");
    assert(rDocDelMissing && rDocDelMissing->status == 404);

    auto rDocChunkMissing = cli.Get("/doc/chunks/99999");
    assert(rDocChunkMissing && rDocChunkMissing->status == 404);

    // 7b. Seeded document list, chunk inspector, and delete 200/404 lifecycle
    int docId = docDB.insert("Sample Note", "Full text for chunk inspector test.", {1.0f, 0.0f, 0.0f, 0.0f});
    auto rDocList = cli.Get("/doc/list");
    assert(rDocList && rDocList->status == 200 && contains(rDocList->body, "Sample Note"));

    auto rDocChunk = cli.Get("/doc/chunks/" + std::to_string(docId));
    assert(rDocChunk && rDocChunk->status == 200);
    assert(contains(rDocChunk->body, "Full text for chunk inspector test."));
    assert(contains(rDocChunk->body, "\"dims\":4"));

    auto rDocDelOk = cli.Delete("/doc/delete/" + std::to_string(docId));
    assert(rDocDelOk && rDocDelOk->status == 200 && contains(rDocDelOk->body, "\"ok\":true"));
    auto rDocDelAgain = cli.Delete("/doc/delete/" + std::to_string(docId));
    assert(rDocDelAgain && rDocDelAgain->status == 404);

    // 8. Validation on document endpoints
    auto rBadDocSearch = cli.Post("/doc/search", R"({"question":""})", "application/json");
    assert(rBadDocSearch && rBadDocSearch->status == 400);

    auto rBadDocAsk = cli.Post("/doc/ask", R"({})", "application/json");
    assert(rBadDocAsk && rBadDocAsk->status == 400);

    svr.stop();
    serverThread.join();
    std::cout << "All HTTP API integration tests passed!\n";
    return 0;
}
