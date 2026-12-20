FROM gcc:13 AS build

WORKDIR /app
COPY . .
RUN g++ -std=c++17 -O2 main.cpp -o db -pthread

FROM debian:bookworm-slim
WORKDIR /app
COPY --from=build /app/db /app/db
COPY --from=build /app/index.html /app/index.html
COPY --from=build /app/assets /app/assets

EXPOSE 8080
ENV PORT=8080
CMD ["./db"]
