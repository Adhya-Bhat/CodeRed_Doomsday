# Air-gapped deployment image: everything (code, model, CesiumJS) is inside; no cloud calls at runtime.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
ENV HOST=0.0.0.0 PORT=8000
EXPOSE 8000
# Generate scenario data on first start if it is not already in outputs/, then serve the dashboard.
CMD ["sh", "-c", "[ -f outputs/demo/events.json ] || python run_pipeline.py --quick; python server.py"]
