# ============================================
# AL-AISAI CLOUD – Web (PWA) Dockerfile
# ============================================
# Stage 1: Builder
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json ./
RUN npm install --no-audit --no-fund

COPY . .
RUN npm run build

# ============================================
# Stage 2: Runtime (Nginx)
# ============================================
FROM nginx:1.27-alpine AS runner

# إزالة إعداد Nginx الافتراضي لاستخدام إعدادنا المخصص
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf

# نسخ ناتج البناء
COPY --from=builder /app/dist /usr/share/nginx/html

# مستخدم غير جذري حيث أمكن (Nginx يحتاج root للاستماع على 80 داخل الحاوية)
RUN chown -R nginx:nginx /usr/share/nginx/html

EXPOSE 80

# فحص صحي خفيف
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O- http://127.0.0.1/ >/dev/null 2>&1 || exit 1

CMD ["nginx", "-g", "daemon off;"]