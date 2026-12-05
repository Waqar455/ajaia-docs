FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev
COPY . .
ENV DB_FILE=/data/data.db PORT=3000
RUN mkdir -p /data
EXPOSE 3000
CMD ["node","index.js"]
