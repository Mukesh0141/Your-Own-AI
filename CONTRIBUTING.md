# Contributing to VectorDB + Local RAG Assistant

Thank you for contributing! Here is how the repository is structured and how to test changes before opening a pull request.

## Project Layout

- `main.cpp` — CLI argument parser (`ServerConfig`), startup persistence load, and server entry point
- `include/` — Header-only C++17 engine modules:
  - `distance.hpp`, `bruteforce.hpp`, `kdtree.hpp`, `hnsw.hpp`, `vector_db.hpp`
  - `bm25.hpp`, `doc_db.hpp`, `chunker.hpp`, `persistence.hpp`
  - `json_utils.hpp`, `ollama_client.hpp`, `app_server.hpp`
- `tests/` — C++ unit tests (`test_vector_db.cpp`), HTTP integration tests (`test_http_api.cpp`), and scale benchmarks (`benchmark_cli.cpp`)
- `index.html` & `assets/` — Modular dark/light UI, Vector Lab canvas, Chat, Document RAG, and PWA shell

## Build & Verify

Run inside Linux or WSL with `g++` (C++17) and `make`:

```bash
make all
make test
make test-api
make bench
```

Check C++ formatting before committing:

```bash
clang-format -i main.cpp include/*.hpp tests/*.cpp
```

## Coding Conventions

1. Keep header modules self-contained (`#pragma once`) and warning-free under `-Wall -Wextra`.
2. Reuse existing JSON and persistence helpers in `include/json_utils.hpp` and `include/persistence.hpp`.
3. Add matching assertions in `tests/test_vector_db.cpp` or `tests/test_http_api.cpp` for every engine or API change.
