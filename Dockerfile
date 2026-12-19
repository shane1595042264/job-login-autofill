# The feedback server and the public pages (privacy policy, setup guide), as
# Railway runs them. The extension itself is built by package.sh and never
# includes any of this.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY server/package.json server/*.mjs ./server/
COPY PRIVACY.md ./PRIVACY.md
COPY docs/SETUP.md ./docs/SETUP.md
USER node
EXPOSE 8080
CMD ["node", "server/server.mjs"]
