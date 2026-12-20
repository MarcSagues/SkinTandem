# SkinTandem API. Runs TypeScript through tsx, as in development; migrations apply at startup.
FROM node:22-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY packages packages
COPY apps/api apps/api
COPY infra/db infra/db
USER node
EXPOSE 4000
CMD ["node", "--import", "tsx", "apps/api/src/main.ts"]
