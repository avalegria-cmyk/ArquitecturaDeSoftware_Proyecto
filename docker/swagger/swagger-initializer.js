// Swagger UI con los contratos OpenAPI de cada microservicio (enfoque API-First).
// Se sirve desde el mismo origen que la aplicación, así "Try it out" usa la cookie de sesión.
window.onload = () => {
  window.ui = SwaggerUIBundle({
    urls: [
      { url: 'specs/gateway.yaml', name: '0. API Gateway (Spring Boot)' },
      { url: 'specs/identidad.yaml', name: '1. Identidad (PHP)' },
      { url: 'specs/catalogo.yaml', name: '2. Catálogo (AdonisJS)' },
      { url: 'specs/reservas.yaml', name: '3. Reservas (NestJS)' },
      { url: 'specs/prestamos.yaml', name: '4. Préstamos (Rust)' },
      { url: 'specs/mantenimiento.yaml', name: '5. Mantenimiento (Bun)' },
      { url: 'specs/reportes.yaml', name: '6. Reportes (FastAPI)' },
      { url: 'specs/notificaciones.yaml', name: '7. Notificaciones (Go)' },
      { url: 'specs/documentos.yaml', name: '8. Documentos y firma electrónica (FastAPI)' },
    ],
    'urls.primaryName': '1. Identidad (PHP)',
    dom_id: '#swagger-ui',
    deepLinking: true,
    presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
    layout: 'StandaloneLayout',
    // El API Gateway exige esta cabecera en POST, PUT, PATCH y DELETE (protección contra CSRF).
    requestInterceptor: (peticion) => {
      peticion.headers['X-Requested-With'] = 'UniEquipos';
      peticion.credentials = 'same-origin';
      return peticion;
    },
  });
};
