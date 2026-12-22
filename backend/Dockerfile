FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY degreebuddy/requirements.txt degreebuddy/requirements.txt
RUN pip install --no-cache-dir -r degreebuddy/requirements.txt
COPY alembic.ini .
COPY degreebuddy degreebuddy
# Migrations run on every start (safe to repeat), then the API. One replica only: plan state and rate limits live in memory.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn --factory degreebuddy.api.app:create_app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
