# REST API Reference

Base URL: `http://localhost:8080` (configurable via `--port` or `PORT`).  
All responses include `Access-Control-Allow-Origin: *`.

## Demo Vector Index (`16D`)

### `GET /search`
Search the 16-dimensional vector store.
- **Query Parameters**:
  - `v` (required): comma-separated 16 floats (e.g. `0.9,0.8,...`)
  - `k` (optional, default `5`): number of nearest neighbors
  - `metric` (optional, default `cosine`): `cosine` | `euclidean` | `manhattan`
  - `algo` (optional, default `hnsw`): `hnsw` | `kdtree` | `bruteforce`
- **Responses**:
  - `200 OK`: `{"results":[{"id":1,"metadata":"...","category":"cs","distance":0.012,"embedding":[...]}],"latencyUs":42,"algo":"hnsw","metric":"cosine"}`
  - `400 Bad Request`: `{"error":"need 16D vector"}`

### `POST /insert`
Insert a single labeled 16D vector and persist to `vectors.tsv`.
- **Body**: `{"metadata":"Quick sort","category":"cs","embedding":[...]}`
- **Responses**:
  - `200 OK`: `{"id":17}`
  - `400 Bad Request`: `{"error":"invalid body"}`

### `POST /insert-batch`
Bulk-insert an array of labeled 16D vectors in one request and save once to disk.
- **Body**: `[{"metadata":"A","category":"cs","embedding":[...]}, {"metadata":"B","category":"math","embedding":[...]}]`
- **Responses**:
  - `200 OK`: `{"ids":[17,18],"count":2}`
  - `400 Bad Request`: `{"error":"invalid batch body"}` or dimension mismatch error

### `DELETE /delete/:id`
Remove a vector by numeric ID from all indices (Brute Force, KD-Tree rebuild, HNSW).
- **Responses**:
  - `200 OK`: `{"ok":true}`
  - `404 Not Found`: `{"ok":false}`

### `GET /items`
Return all stored demo vectors (`[{id, metadata, category, embedding}, ...]`).

### `GET /export`
Download a JSON snapshot (`{dims, count, items}`) of all stored demo vectors.

### `GET /benchmark`
Time Brute Force, KD-Tree, and HNSW side-by-side on the current store for a query vector `v`, `k`, `metric`.
- **Responses**: `200 OK` `{"bruteforceUs":...,"kdtreeUs":...,"hnswUs":...,"itemCount":...}` or `400 Bad Request`.

### `GET /hnsw-info`
Export the multi-layer HNSW graph topology (`topLayer`, `nodeCount`, `nodesPerLayer`, `edgesPerLayer`, `nodes`, `edges`).

## Document RAG & Hybrid Search (`BM25 + HNSW`)

### `POST /doc/insert`
Chunk text (`250` words, `30`-word overlap), embed each chunk with Ollama (`nomic-embed-text`), and index into both HNSW and `BM25Index`.
- **Body**: `{"title":"Notes","text":"..."}`
- **Responses**: `200 OK` `{"ids":[1,2],"chunks":2,"dims":768}`, `400 Bad Request`, or `503 Service Unavailable` (Ollama offline).

### `GET /doc/list`
List stored document chunks (`[{id, title, preview, words}, ...]`).

### `GET /doc/chunks/:id`
Fetch full chunk metadata, word count, embedding dimensions, and full text for a stored chunk ID, or `404 Not Found`.

### `DELETE /doc/delete/:id`
Delete a document chunk by ID (`200 OK` or `404 Not Found`).

### `POST /doc/search`
Run hybrid retrieval (cosine HNSW + BM25 fused with Reciprocal Rank Fusion).
- **Body**: `{"question":"...","k":3}`
- **Responses**: `200 OK` `{"contexts":[{"id":1,"title":"...","text":"...","distance":0.012}]}` or `400`/`503`.

### `POST /doc/ask`
Full RAG pipeline: retrieve hybrid contexts via `/doc/search` logic, construct prompt, and generate with Ollama.

## Server & Proxy Routes

- `GET /health` — Non-blocking liveness probe (`ok`, `uptimeMs`, `vectors`, `docs`)
- `GET /status` — Ollama availability, model names, document chunk count, and vector count
- `GET /stats` — Vector store count, dimension count, supported algorithms and metrics
- `GET /ollama/api/tags` — Proxy to Ollama `/api/tags` (`502` if Ollama unreachable)
- `POST /ollama/api/chat` — Streaming NDJSON proxy to Ollama `/api/chat`

## Quick Examples

```bash
curl http://localhost:8080/status
curl -X POST http://localhost:8080/insert-batch \
  -H "Content-Type: application/json" \
  -d '[{"metadata":"Merge sort","category":"cs","embedding":[0.9,0.8,0.7,0.6,0.1,0.1,0.1,0.1,0.05,0.05,0.05,0.05,0.05,0.05,0.05,0.05]}]'
curl -X DELETE http://localhost:8080/delete/99999 -i
```
