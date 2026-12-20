# Engine & RAG Architecture

This document details the internal data structures, indexing algorithms, persistence format, and frontend module layout of **Mukesh AI**.

## 1. Vector Storage & Search (`VectorDB`)

`VectorDB` (`include/vector_db.hpp`) synchronizes mutations with a `std::mutex` across three concurrent index implementations over 16D demo vectors:

- **Brute Force (`include/bruteforce.hpp`)**: Exact linear scan used as the ground-truth baseline in `/benchmark` and `tests/benchmark_cli.cpp`.
- **KD-Tree (`include/kdtree.hpp`)**: Recursive axis-aligned spatial binary tree (`axis = depth % dims`). Pruning checks `|q[ax] - node.emb[ax]| < bestDist`, which is exact for Euclidean, Manhattan, and Chebyshev (`L∞`) metrics. Deletions trigger a clean tree rebuild.
- **HNSW (`include/hnsw.hpp`)**: Multilayer navigable small-world graph (`M = 16`, `M0 = 32`, `ef_build = 200`). Neighbor pruning uses `selectNbrsHeuristic` (Algorithm 4 from Malkov & Yashunin): a candidate `cid` is kept only if its distance to already-selected neighbors is not strictly smaller than its distance to the base node, preventing degree collapse on tight clusters.

## 2. Distance Metrics (`include/distance.hpp`)

- `cosine`: `1 - dot(a, b) / (||a|| * ||b||)`
- `euclidean`: `sqrt(sum((a_i - b_i)^2))`
- `manhattan`: `sum(|a_i - b_i|)`
- `chebyshev`: `max(|a_i - b_i|)`

## 3. Hybrid Document Retrieval (`DocumentDB`)

Documents uploaded via `POST /doc/insert` flow through:

1. **Sentence-Aware Chunking (`include/chunker.hpp`)**: Splits text into `250`-word overlapping windows (`overlap = 30`), snapping breaks to sentence terminators (`.`, `!`, `?`) in the second half of each window when available.
2. **Dense Embedding (`include/ollama_client.hpp`)**: Calls Ollama `/api/embeddings` (`nomic-embed-text` by default) to compute chunk vectors.
3. **Lexical Indexing (`include/bm25.hpp`)**: Tokenizes alphanumerically, strips English stop words, normalizes simple plural trailing `s` (for tokens > 4 chars), and computes BM25 scores (`k1 = 1.5`, `b = 0.75`).
4. **Reciprocal Rank Fusion (`include/doc_db.hpp`)**: `DocumentDB::hybridSearch` retrieves semantic candidates (Brute Force for `< 10` chunks, HNSW for `>= 10`) and lexical BM25 candidates, fusing rankings via:
   - Semantic weight: `1.0 / (60.0 + rank)` (filtered by `max_dist = 0.75`)
   - BM25 weight: `0.85 / (60.0 + rank)`

## 4. Disk Persistence (`include/persistence.hpp`)

State snapshots are stored as tab-separated files under `--data-dir` (default `data/`):

- `vectors.tsv`: `<id>\t<hexEncode(metadata)>\t<hexEncode(category)>\t<comma_separated_floats>`
- `docs.tsv`: `<id>\t<hexEncode(title)>\t<hexEncode(text)>\t<comma_separated_floats>`

Hex-encoding strings ensures arbitrary UTF-8 punctuation, newlines, and tabs round-trip safely without delimiter ambiguity. Malformed or mismatched-dimension lines are skipped cleanly on startup.
