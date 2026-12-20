CXX ?= g++
CXXFLAGS ?= -std=c++17 -O2 -Wall -Wextra
LDFLAGS ?= -pthread

.PHONY: all test test-api bench run clean

all: db

db: main.cpp httplib.h include/*.hpp
	$(CXX) $(CXXFLAGS) main.cpp -o db $(LDFLAGS)

test_runner: tests/test_vector_db.cpp include/*.hpp httplib.h
	$(CXX) $(CXXFLAGS) tests/test_vector_db.cpp -o test_runner $(LDFLAGS)

api_test_runner: tests/test_http_api.cpp include/*.hpp httplib.h
	$(CXX) $(CXXFLAGS) tests/test_http_api.cpp -o api_test_runner $(LDFLAGS)

bench_runner: tests/benchmark_cli.cpp include/*.hpp
	$(CXX) $(CXXFLAGS) tests/benchmark_cli.cpp -o bench_runner $(LDFLAGS)

test: test_runner
	./test_runner

test-api: api_test_runner
	./api_test_runner

bench: bench_runner
	./bench_runner

run: db
	./db

clean:
	rm -f db test_runner api_test_runner bench_runner
