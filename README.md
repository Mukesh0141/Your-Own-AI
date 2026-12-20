# Mukesh AI — C++ Vector Database & RAG Engine

**Mukesh AI** is a C++17-based vector database and Retrieval-Augmented Generation (RAG) project. It demonstrates semantic search, vector indexing, document embeddings, and AI-powered question answering through a web interface.

The project combines three vector search approaches — **HNSW, KD-Tree, and Brute Force** — with locally running AI models through Ollama.

**GitHub Repository:** https://github.com/Mukesh0141/Your-Own-AI

---

## Project Overview

Mukesh AI provides a practical demonstration of how vector databases and retrieval-based AI systems work.

| Feature | Description |
|---|---|
| HNSW Search | Approximate nearest-neighbor search using a multilayer graph |
| KD-Tree Search | Vector search using dimensional space partitioning |
| Brute Force Search | Exact nearest-neighbor search |
| Distance Metrics | Cosine, Euclidean, and Manhattan distance |
| Demo Dataset | 20 sample vectors across 4 categories |
| Vector Dimensions | 16 dimensions for demo vectors |
| Document Embeddings | Generates real embeddings using Ollama |
| Embedding Model | `nomic-embed-text` |
| AI Generation | Uses the local `llama3.2` model |
| RAG Pipeline | Retrieves relevant document chunks before generating answers |
| Web Interface | HTML, CSS, and JavaScript dashboard |
| REST API | C++ backend for vector and document operations |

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

The application uses a retrieval-based workflow to answer questions about stored documents.

```text
             User Document
                   |
                   v
          Document Processing
                   |
                   v
       Ollama: nomic-embed-text
                   |
                   v
          Vector Embeddings
                   |
                   v
             HNSW Index
                   |
                   v
           Semantic Search
                   |
                   v
         Retrieve Relevant Chunks
                   |
                   v
          Ollama: llama3.2
                   |
                   v
             AI Answer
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

| Method | Endpoint | Description |
|---|---|---|
| GET | `/status` | Checks server and Ollama status |
| POST | `/doc/insert` | Inserts and embeds document text |
| POST | `/doc/search` | Searches stored document chunks |
| POST | `/doc/ask` | Retrieves context and generates an AI answer |
| GET | `/doc/list` | Lists stored documents |
| DELETE | `/doc/delete/:id` | Deletes a document entry |

### Vector Database Endpoints

| Endpoint | Description |
|---|---|
| `/search` | Searches demo vectors |
| `/insert` | Inserts a demo vector |
| `/delete/:id` | Deletes a vector |
| `/items` | Lists stored vectors |
| `/benchmark` | Compares search algorithms |
| `/hnsw-info` | Provides HNSW index information |
| `/stats` | Displays database statistics |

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
│   ├── distance.hpp            # VectorItem & Cosine/Euclidean/Manhattan metrics
│   ├── bruteforce.hpp          # Exact brute-force k-NN index
│   ├── kdtree.hpp              # Spatial KD-Tree index
│   ├── hnsw.hpp                # Hierarchical Navigable Small World graph
│   ├── vector_db.hpp           # Thread-safe demo vector DB & benchmark
│   ├── doc_db.hpp              # Document chunk index for RAG
│   ├── chunker.hpp             # Overlapping word-window chunker
│   ├── json_utils.hpp          # JSON helpers & CORS headers
│   ├── ollama_client.hpp       # Ollama REST client (env-configurable)
│   └── persistence.hpp         # Disk snapshot save/load (data/*.tsv)
│
├── assets/                     # Modular frontend styles, scripts, and PWA
│   ├── css/                    # tokens.css, app.css, mobile.css
│   ├── js/                     # theme, stage, docs, chat, docgen, robot, particles, app
│   ├── icon.svg                # App icon
│   └── manifest.webmanifest    # PWA manifest
│
├── tests/
│   └── test_vector_db.cpp      # C++17 unit tests (metrics, indexes, persistence)
│
├── .github/workflows/ci.yml    # GitHub Actions build & test CI
└── README.md                   # Project documentation
```

## Build, Unit Tests & Docker

Build and run the server and C++ unit tests using `make`:

```bash
make all       # compiles ./db
make test      # compiles and runs ./test_runner
make run       # starts ./db on port 8080
```

Or run in Docker:

```bash
docker build -t mukesh-ai .
docker run -p 8080:8080 -e OLLAMA_HOST=host.docker.internal:11434 mukesh-ai
```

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

- HNSW diversity heuristic (`SELECT-NEIGHBORS-HEURISTIC`).
- Hybrid keyword (BM25) + vector retrieval & reranking.
- User authentication & multi-user workspaces.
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