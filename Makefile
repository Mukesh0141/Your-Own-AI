CXX ?= g++
CXXFLAGS ?= -std=c++17 -O2 -Wall -Wextra
LDFLAGS ?= -pthread

.PHONY: all test run clean

all: db

db: main.cpp httplib.h include/*.hpp
	$(CXX) $(CXXFLAGS) main.cpp -o db $(LDFLAGS)

test_runner: tests/test_vector_db.cpp include/*.hpp httplib.h
	$(CXX) $(CXXFLAGS) tests/test_vector_db.cpp -o test_runner $(LDFLAGS)

test: test_runner
	./test_runner

run: db
	./db

clean:
	rm -f db test_runner
