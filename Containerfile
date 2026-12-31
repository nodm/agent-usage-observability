FROM docker.io/library/node:26.10.0-slim
WORKDIR /app
COPY package.json ./
COPY src ./src
CMD ["node", "src/cli.ts", "collect", "--every", "5m"]
