# Mukesh AI — C++ Vector Database & RAG Engine

**Mukesh AI** is a C++17-based vector database and Retrieval-Augmented Generation (RAG) project. It demonstrates semantic search, vector indexing, document embeddings, and AI-powered question answering through a web interface.

The project combines three vector search approaches — **HNSW, KD-Tree, and Brute Force** — with locally running AI models through Ollama.

**GitHub Repository:** https://github.com/Mukesh0141/Your-Own-AI

---

## Project Overview

Mukesh AI provides a practical demonstration of how vector databases and retrieval-based AI systems work.

| Feature | Description |
|---|---|
| HNSW Search | Approximate k-NN graph with diversity heuristic (`selectNbrsHeuristic`) |
| KD-Tree Search | Vector search using dimensional space partitioning |
| Brute Force Search | Exact nearest-neighbor search |
| Hybrid RAG Search | Fuses HNSW cosine similarity + BM25 lexical scoring via Reciprocal Rank Fusion |
| Distance Metrics | Cosine, Euclidean, Manhattan, and Chebyshev (`L∞`) distance |
| Document Embeddings | Generates real embeddings using Ollama (`nomic-embed-text`) |
| AI Generation | Uses local Ollama models (`llama3.2` default) with streaming replies |
| Voice & UX | Mic input, Read-aloud TTS, Meaning Map click-to-query & category filters, Edit & Resend, Chunk Inspector & filter, Toast alerts, Shortcuts (`?`, `P`), Chat History filter/export/import |
| Offline PWA Shell | Cache-first Service Worker (`sw.js`) for UI assets & responsive mobile layout |
| REST API & CLI | Configurable C++17 server (`--port`, `--data-dir`, `--ollama-host`, `--help`) + `POST /insert-batch` |

---

## Technology Stack

| Technology | Purpose |
|---|---|
| C++17 | Backend and vector database implementation |
| HTML5 | Frontend structure |
| CSS3 | Dashboard design and styling |
| JavaScript | Frontend interactions and API requests |
| Ollama | Local AI model execution |
| nomic-embed-text | Text embedding generation |
| llama3.2 | AI response generation |
| cpp-httplib | HTTP server functionality |
| Git & GitHub | Version control and project hosting |
| Ubuntu on WSL2 | Development and compilation environment |

---

## How Mukesh AI Works

### System Architecture

```mermaid
flowchart LR
    UI["Web UI (Chat / Vector Lab / Documents)"] -->|"REST + SSE Proxy"| Svr["C++17 HTTP Server (include/app_server.hpp)"]
    Svr --> VDB["VectorDB (16D): BruteForce + KD-Tree + HNSW"]
    Svr --> DDB["DocumentDB: HNSW Cosine + BM25 RRF Hybrid"]
    Svr -->|"Save / Load TSV"| Disk["data/vectors.tsv & data/docs.tsv"]
    Svr --> Ollama["Ollama (nomic-embed-text + llama3.2)"]
```

### Hybrid RAG Pipeline

```mermaid
sequenceDiagram
    participant U as User Browser
    participant S as C++ Backend
    participant D as DocumentDB (HNSW + BM25)
    participant O as Ollama Local LLM
    U->>S: POST /doc/search (question, k)
    S->>O: Embed question (nomic-embed-text)
    O-->>S: Query embedding vector
    S->>D: hybridSearch() via Cosine HNSW + BM25 RRF
    D-->>S: Top-k document chunks
    S-->>U: Ranked contexts + highlights
    U->>S: POST /ollama/api/chat (streaming)
    S->>O: Stream prompt + chunks to llama3.2
    O-->>U: Live Markdown reply (+ TTS Read-aloud)
```

### Main Components

**1. Vector Database**

Stores vector representations and provides nearest-neighbor search using different algorithms.

**2. Document Database**

Processes document text into smaller chunks, generates embeddings, and stores them for retrieval.

**3. Ollama Client**

Connects the C++ backend to locally running embedding and language models.

**4. RAG Pipeline**

Retrieves relevant document chunks and supplies them as context to the language model before generating a response.

---

## Requirements

Before running Mukesh AI, install the following:

- Windows 10/11
- Windows Subsystem for Linux 2 (WSL2)
- Ubuntu
- GCC/G++ compiler supporting C++17
- Git
- Ollama for Windows
- `nomic-embed-text` model
- `llama3.2` model

---

## Installation and Setup

### Step 1 — Clone the Repository

Open your Ubuntu terminal and execute:

```bash
git clone https://github.com/Mukesh0141/Your-Own-AI.git
```

Navigate into the project:

```bash
cd Your-Own-AI
```

### Step 2 — Install the C++ Compiler

Update Ubuntu packages:

```bash
sudo apt update
```

Install the required compiler and tools:

```bash
sudo apt install g++ build-essential git -y
```

Check the compiler:

```bash
g++ --version
```

### Step 3 — Install Ollama and Required Models

Download and install Ollama from:

https://ollama.com/download

Open PowerShell on Windows and download the embedding model:

```powershell
ollama pull nomic-embed-text
```

Download the language model:

```powershell
ollama pull llama3.2
```

Check installed models:

```powershell
ollama list
```

Both models should appear in the list.

### Step 4 — Compile the Project

Inside the Ubuntu terminal, navigate to the project directory.

Compile the C++ source:

```bash
g++ -std=c++17 -O2 main.cpp -o db -pthread
```

This generates the Linux executable named `db`.

### Step 5 — Start the Application

Run the compiled application:

```bash
./db
```

The server starts on port `8080`.

Open your browser and visit:

http://localhost:8080

---

## Application Features

### 1. Vector Search

The vector search functionality demonstrates how different algorithms retrieve similar vectors.

Available algorithms:

- HNSW
- KD-Tree
- Brute Force

Available distance metrics:

- Cosine Similarity
- Euclidean Distance
- Manhattan Distance

Users can explore sample vectors and compare the different search approaches.

### 2. Document Management

Users can add document text through the web interface.

The backend:

1. Accepts document title and text.
2. Divides long text into smaller chunks.
3. Generates embeddings using `nomic-embed-text`.
4. Stores the generated vectors in the document database.
5. Makes the stored content available for semantic retrieval.

### 3. Ask AI — RAG-Based Question Answering

The Ask AI functionality allows users to ask questions related to their stored documents.

The process:

1. The user enters a question.
2. The question is converted into an embedding.
3. The document database retrieves relevant chunks.
4. Retrieved information is passed to `llama3.2`.
5. The model generates a response using the retrieved context.

This demonstrates how retrieval-augmented generation connects document search with language models.

---

## REST API

The C++ backend exposes HTTP endpoints through port `8080`.

### Document and RAG Endpoints

See [docs/API.md](docs/API.md) for full request/response schemas and HTTP `400`/`404`/`503` error codes.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Non-blocking liveness probe (`ok`, `uptimeMs`, `vectors`, `docs`) |
| GET | `/export` | Download JSON snapshot of demo vectors |
| GET | `/status` | Checks server and Ollama status |
| POST | `/doc/insert` | Chunks, embeds, and indexes document text |
| POST | `/doc/search` | Hybrid HNSW + BM25 RRF document search |
| POST | `/doc/ask` | Retrieves context and generates an AI answer |
| GET | `/doc/list` | Lists stored document chunks |
| GET | `/doc/chunks/:id` | Returns full text and metadata for a chunk |
| DELETE | `/doc/delete/:id` | Deletes a document entry (`404` if missing) |

### Vector Database Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/search` | Searches demo vectors (`400` on invalid dims) |
| POST | `/insert` | Inserts a demo vector (`400` on invalid body) |
| POST | `/insert-batch` | Bulk-inserts an array of demo vectors |
| DELETE | `/delete/:id` | Deletes a vector (`404` if missing) |
| GET | `/items` | Lists stored vectors |
| GET | `/benchmark` | Compares Brute Force, KD-Tree, and HNSW timing |
| GET | `/hnsw-info` | Exports HNSW layer/edge topology |
| GET | `/stats` | Displays database statistics |

### Example: Check Server Status

Open the following URL in your browser:

```text
http://localhost:8080/status
```

The response provides information about the server and Ollama availability.

### Example: Ask AI Using cURL

```bash
curl -X POST http://localhost:8080/doc/ask \
  -H "Content-Type: application/json" \
  -d '{"question":"Explain the main topic","k":3}'
```

---

## Project Structure

```text
Your-Own-AI/
│
├── main.cpp                    # HTTP server, REST endpoints, Ollama proxy
├── httplib.h                   # cpp-httplib HTTP server library
├── index.html                  # App shell markup and module links
├── Makefile                    # Build, test, run, and clean targets
├── Dockerfile                  # Multi-stage container build
│
├── include/                    # Modular C++17 backend headers
│   ├── app_server.hpp          # HTTP route registration & static file handlers
│   ├── bm25.hpp                # BM25 lexical index for hybrid RAG search
│   ├── distance.hpp            # VectorItem & Cosine/Euclidean/Manhattan metrics
│   ├── bruteforce.hpp          # Exact brute-force k-NN index
│   ├── kdtree.hpp              # Spatial KD-Tree index
│   ├── hnsw.hpp                # HNSW graph with diversity heuristic
│   ├── vector_db.hpp           # Thread-safe demo vector DB & benchmark
│   ├── doc_db.hpp              # Document chunk index (HNSW + BM25 RRF)
│   ├── chunker.hpp             # Overlapping word-window chunker
│   ├── json_utils.hpp          # JSON & batch body helpers, CORS headers
│   ├── ollama_client.hpp       # Ollama REST client (CLI & env-configurable)
│   └── persistence.hpp         # Disk snapshot save/load (data/*.tsv)
│
├── assets/                     # Modular frontend styles, scripts, and PWA
│   ├── css/                    # tokens.css, app.css, mobile.css
│   ├── js/                     # theme, stage, docs, chat, docgen, robot, particles, app
│   ├── icon.svg                # App icon
│   ├── manifest.webmanifest    # PWA manifest
│   └── sw.js                   # Cache-first Service Worker for app shell
│
├── tests/
│   ├── test_vector_db.cpp      # C++17 unit tests (metrics, HNSW, BM25, JSON, persistence)
│   ├── test_http_api.cpp       # In-process HTTP API integration tests
│   └── benchmark_cli.cpp       # Scale benchmark CLI (1K & 10K vectors)
│
├── docs/
│   ├── API.md                  # Full REST API specification
│   └── ARCHITECTURE.md         # Engine internals, RRF scoring & persistence schema
├── docker-compose.yml          # Multi-container app + Ollama stack
├── CONTRIBUTING.md             # Contributor setup and style guide
├── LICENSE                     # MIT License
├── .clang-format               # C++ formatting rules
├── .github/workflows/ci.yml    # GitHub Actions build, unit/API tests, benchmarks
└── README.md                   # Project documentation
```

## Build, Tests, Benchmarks & CLI

Build, test, benchmark, and run using `make`:

```bash
make all       # compiles ./db
make test      # compiles and runs C++ unit tests (./test_runner)
make test-api  # compiles and runs HTTP API integration tests (./api_test_runner)
make bench     # compiles and runs scale benchmarks (./bench_runner)
make run       # starts ./db on port 8080
```

CLI flags supported by `./db`:

```bash
./db --port 9000 --data-dir ./my_data --ollama-host 127.0.0.1:11434
./db --help
```

Or run in Docker:

```bash
docker compose up --build
# or standalone app container:
docker build -t mukesh-ai .
docker run -p 8080:8080 -e OLLAMA_HOST=host.docker.internal:11434 mukesh-ai
```

## Benchmarks

Measured via `make bench` (`tests/benchmark_cli.cpp`) across 50 random 16D cosine queries (`k=5`):

- **1,000 vectors** (build time `317 ms`): Brute Force `68.9 us` (`100.0%` recall), KD-Tree `4.5 us` (`34.8%` recall), HNSW `91.7 us` (`100.0%` recall)
- **10,000 vectors** (build time `7418 ms`): Brute Force `938.0 us` (`100.0%` recall), KD-Tree `16.6 us` (`20.0%` recall), HNSW `283.4 us` (`100.0%` recall) — **3.31x faster** than Brute Force at full recall.

---

## Search Algorithms

### HNSW — Hierarchical Navigable Small World

HNSW uses a multilayer graph to perform approximate nearest-neighbor searches.

It allows the search process to navigate through different graph layers to find nearby vectors efficiently.

### KD-Tree — K-Dimensional Tree

KD-Tree organizes vectors through recursive space partitioning.

Each node divides the search space along a selected dimension.

### Brute Force

Brute Force calculates distances between the query vector and every stored vector.

It provides an exact search result and serves as a baseline for comparing other algorithms.

---

## Configuration

Mukesh AI uses two local Ollama models.

| Model | Function |
|---|---|
| `nomic-embed-text` | Converts text into numerical embeddings |
| `llama3.2` | Generates natural-language responses |

Default Ollama configuration:

```cpp
Host: 127.0.0.1
Port: 11434

Embedding Model: nomic-embed-text
Generation Model: llama3.2
```

Make sure Ollama is running and the required models are installed before using document embedding and AI question answering.

**WSL note:** If the backend is running inside Ubuntu on WSL2 while Ollama is running on Windows, the backend may need a reachable Windows host address instead of `127.0.0.1`.

---

## Troubleshooting

| Problem | Possible Solution |
|---|---|
| `g++: command not found` | Install G++ using Ubuntu package manager |
| Port 8080 already in use | Stop the other process using port 8080 |
| Ollama unavailable | Check that Ollama is running |
| Embedding fails | Verify `nomic-embed-text` is installed |
| AI generation fails | Verify `llama3.2` is installed |
| Website does not open | Check whether the C++ server is running |
| Ask AI does not respond | Check `/status` and browser console for errors |
| WSL cannot connect to Ollama | Check Windows-to-WSL network connectivity |

---

## Learning Objectives

This project demonstrates practical concepts related to:

- Vector databases and vector representations.
- Nearest-neighbor search algorithms.
- Semantic similarity and distance metrics.
- High-dimensional data processing.
- Text embeddings.
- Document chunking.
- Retrieval-Augmented Generation.
- Integration of local AI models.
- C++ backend development.
- REST API development.
- Frontend and backend integration.

---

## Future Improvements

Potential enhancements include:

- Cross-encoder neural reranking pass over fused RRF candidates.
- User authentication & multi-user workspaces.
- Disk snapshot compression and incremental append-only WAL persistence.
- Additional embedding and language model providers.

---

## Third-Party Technologies and Acknowledgments

This project uses external technologies and libraries, including:

- [Ollama](https://ollama.com/) for local model execution.
- [cpp-httplib](https://github.com/yhirose/cpp-httplib) for HTTP server functionality.
- [GCC](https://gcc.gnu.org/) for C++ compilation.

Their respective names, licenses, and applicable copyright notices remain with their original authors and maintainers. Refer to the relevant license files and notices when redistributing the project.

---

## Author

**Mukesh Gupta**

GitHub: [@Mukesh0141](https://github.com/Mukesh0141)

Project Repository: [Your-Own-AI](https://github.com/Mukesh0141/Your-Own-AI)

---

## License

See the repository's license and third-party dependency notices for the applicable terms of use and redistribution.