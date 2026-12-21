FROM node:22-slim

ENV NODE_ENV=production
WORKDIR /app

# Install exactly what package-lock.json pins, without test tools (better caching)
COPY package.json package-lock.json ./
# then remove npm and corepack: the app only needs node at runtime, and the npm
# bundled in the base image carries its own vulnerabilities
RUN npm ci --omit=dev && npm cache clean --force \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

# Only the app files. They stay owned by root, so the app can't change its own code.
COPY app.js db.js user.js server.js createuser.js ./

# Run as the unprivileged "node" user (uid 1000) that comes with the image
USER node

EXPOSE 3000
# createuser.js runs separately, as an initContainer in Kubernetes
CMD ["node", "server.js"]
