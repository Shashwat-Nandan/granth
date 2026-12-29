FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV DATA_DIR=/data NODE_ENV=production
RUN mkdir -p /data && chown node /data
VOLUME /data
USER node
EXPOSE 3000
CMD ["npm", "start"]
