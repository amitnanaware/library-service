FROM python:3.11-slim

WORKDIR /app

# Install system dependencies for postgres connector and protobuf compilation
RUN apt-get update && apt-get install -y \
    gcc \
    libpq-dev \
    protobuf-compiler \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Compile Protocol Buffers
RUN protoc --python_out=. library.proto

EXPOSE 5001

ENV FLASK_APP=app.py
ENV FLASK_ENV=development

# First seed the database (safe, skips if data exists) and then start the server
CMD ["sh", "-c", "python seed.py && python app.py"]
