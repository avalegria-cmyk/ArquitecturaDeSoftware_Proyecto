FROM python:3.13-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 TZ=America/Guayaquil
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN DOCUMENTOS_CLAVE=clave-solo-para-pruebas-unitarias INTERNAL_TOKEN=prueba python -m pytest -q tests
EXPOSE 3008
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "3008"]
