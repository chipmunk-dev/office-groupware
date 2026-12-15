FROM node:24-bookworm-slim AS manifests
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY tests/e2e/package.json tests/e2e/package.json

FROM manifests AS dependencies
RUN npm ci

FROM dependencies AS build
COPY tsconfig.json tsconfig.base.json ./
COPY apps/ apps/
COPY packages/ packages/
COPY tests/e2e/ tests/e2e/
RUN npm run build

FROM build AS api-test
COPY db/migrations/ db/migrations/
CMD ["sh", "-c", "npm run test:unit && npm run test:integration"]

FROM dependencies AS browser
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npm exec -- playwright install --with-deps --only-shell chromium

FROM browser AS e2e
COPY tsconfig.base.json ./
COPY --chown=node:node tests/e2e/ tests/e2e/
RUN chown node:node /app/tests/e2e
USER node
CMD ["npm", "test", "--workspace", "@groupware/e2e"]

FROM manifests AS production-dependencies
RUN npm ci --omit=dev --include-workspace-root \
    --workspace @groupware/api --workspace @groupware/contracts

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY --from=production-dependencies /app/node_modules ./node_modules
COPY package.json ./
COPY apps/api/package.json apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY packages/contracts/package.json packages/contracts/package.json
COPY --from=build /app/packages/contracts/dist ./packages/contracts/dist
COPY db/migrations/ db/migrations/

RUN install -d -m 0700 -o node -g node /home/node/.ssh
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/server.js"]
