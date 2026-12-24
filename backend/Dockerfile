FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 DEGREEBUDDY_CLIENT_IP_HEADER=x-real-ip
# Exact versions with checksums. To update them, run the command at the top of requirements.lock.
COPY degreebuddy/requirements.lock degreebuddy/requirements.lock
RUN pip install --no-cache-dir --require-hashes -r degreebuddy/requirements.lock
COPY alembic.ini .
COPY degreebuddy degreebuddy
# Migrations run on every start (safe to repeat), then the API. One replica only: plan state and rate limits live in memory.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn --factory degreebuddy.api.app:create_app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
