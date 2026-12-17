FROM node:24-alpine AS frontend
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Swagger UI con los contratos OpenAPI de cada microservicio
FROM node:24-alpine AS swagger
WORKDIR /docs
RUN npm install --no-save --silent swagger-ui-dist@5.36.0
RUN mkdir -p /salida/specs && cp node_modules/swagger-ui-dist/swagger-ui.css node_modules/swagger-ui-dist/swagger-ui-bundle.js \
    node_modules/swagger-ui-dist/swagger-ui-standalone-preset.js node_modules/swagger-ui-dist/favicon-32x32.png /salida/
COPY docker/swagger/ /salida/
COPY api-gateway/openapi.yaml /salida/specs/gateway.yaml
COPY servicio_identidad/openapi.yaml /salida/specs/identidad.yaml
COPY servicio_catalogo/openapi.yaml /salida/specs/catalogo.yaml
COPY servicio_reservas/openapi.yaml /salida/specs/reservas.yaml
COPY servicio_prestamos/openapi.yaml /salida/specs/prestamos.yaml
COPY servicio_mantenimiento/openapi.yaml /salida/specs/mantenimiento.yaml
COPY servicio_reportes/openapi.yaml /salida/specs/reportes.yaml
COPY servicio_notificaciones/openapi.yaml /salida/specs/notificaciones.yaml
COPY servicio_documentos/openapi.yaml /salida/specs/documentos.yaml

FROM nginx:stable-alpine
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend /app/dist /usr/share/nginx/html
COPY --from=swagger /salida /usr/share/nginx/html/docs
