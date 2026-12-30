FROM apify/actor-node:22
COPY package*.json ./
RUN npm install --omit=dev --omit=optional --no-audit --no-fund
COPY . ./
CMD ["node","--max-old-space-size=600","--max-semi-space-size=8","src/main.js"]
