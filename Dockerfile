FROM node:22-alpine AS base
WORKDIR /app

COPY package.json tsconfig.json vitest.config.ts ./
COPY packages ./packages
COPY services ./services
RUN npm install
RUN npm run build

ARG SERVICE
ENV SERVICE=${SERVICE}
EXPOSE 3000
CMD ["sh", "-c", "npm run start:${SERVICE}"]
