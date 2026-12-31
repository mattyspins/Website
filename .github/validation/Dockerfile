FROM node:22-bookworm
WORKDIR /check
ENV NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1 PRISMA_GENERATE_SKIP_AUTOINSTALL=1
# Only locked dependencies and Prisma engine downloads have network access.
COPY backend/package.json backend/package-lock.json backend/
COPY frontend/package.json frontend/package-lock.json frontend/
RUN cd backend && npm ci --ignore-scripts --no-audit --no-fund && node node_modules/@prisma/engines/scripts/postinstall.js
RUN cd frontend && npm ci --ignore-scripts --no-audit --no-fund
COPY backend/ backend/
COPY frontend/ frontend/
COPY .github/validation/ .github/validation/
CMD ["bash", ".github/validation/check.sh"]
