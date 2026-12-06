FROM node:24-bookworm-slim
WORKDIR /app
COPY rop-2414.json ./
COPY site/rop-cabinet2/core/ site/rop-cabinet2/core/
COPY site/rop-cabinet2/data/ site/rop-cabinet2/data/
COPY site/rop-cabinet2/server/ site/rop-cabinet2/server/
COPY site/rop-cabinet2/staging/package.json site/rop-cabinet2/staging/package-lock.json site/rop-cabinet2/staging/
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi; \
    npm ci --prefix site/rop-cabinet2/staging --omit=dev --ignore-scripts --no-audit --no-fund
COPY site/rop-cabinet2/staging/server.mjs site/rop-cabinet2/staging/training-files.mjs site/rop-cabinet2/staging/work-schema.sql site/rop-cabinet2/staging/mirlex-auth.mjs site/rop-cabinet2/staging/work-account.mjs site/rop-cabinet2/staging/scenario.mjs site/rop-cabinet2/staging/experiment.mjs site/rop-cabinet2/staging/act-example.mjs site/rop-cabinet2/staging/t123.mjs site/rop-cabinet2/staging/
COPY site/rop-cabinet2/staging/index.html site/rop-cabinet2/staging/app.mjs site/rop-cabinet2/staging/guide.mjs site/rop-cabinet2/staging/style.css site/rop-cabinet2/staging/
RUN chmod -R a+rX /app
USER node
ENV MIRLEX_STAGING_BIND=0.0.0.0
EXPOSE 3000
CMD ["node","site/rop-cabinet2/staging/server.mjs"]
