#pragma once

#include <algorithm>
#include <sstream>
#include <string>
#include <vector>

inline bool isSentenceEnd(const std::string& w) {
    if (w.empty()) return false;
    char c = w.back();
    return c == '.' || c == '!' || c == '?';
}

/**
 * Split `text` into overlapping word windows while preferring sentence
 * boundaries in the second half of each window to preserve semantic context.
 */
inline std::vector<std::string> chunkText(
    const std::string& text, int chunkWords = 250, int overlapWords = 30)
{
    std::istringstream ss(text);
    std::vector<std::string> words;
    std::string w;
    while (ss >> w) words.push_back(w);

    if (words.empty()) return {};
    if ((int)words.size() <= chunkWords) return {text};

    std::vector<std::string> chunks;
    int step = std::max(1, chunkWords - overlapWords);
    int i = 0;
    while (i < (int)words.size()) {
        int maxEnd = std::min(i + chunkWords, (int)words.size());
        int end = maxEnd;
        if (maxEnd < (int)words.size()) {
            int searchStart = i + std::max(1, chunkWords / 2);
            for (int j = maxEnd - 1; j >= searchStart; --j) {
                if (isSentenceEnd(words[j])) {
                    end = j + 1;
                    break;
                }
            }
        }
        std::string chunk;
        for (int j = i; j < end; j++) {
            if (j > i) chunk += ' ';
            chunk += words[j];
        }
        chunks.push_back(chunk);
        if (end == (int)words.size()) break;
        i = std::max(i + 1, std::min(i + step, end - std::min(overlapWords, end - i - 1)));
    }
    return chunks;
}
