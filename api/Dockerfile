FROM python:3.13-slim
WORKDIR /app
# a Unicode font for PDF reports (signs like ⁹ and µ); if this step fails the build still goes on and the PDF spells them out
RUN (apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/*) || true
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
ENV NIROG_DB=/data/nirog.db
VOLUME /data
EXPOSE 8000
# one process, many threads: SQLite has a single writer, and the action lock lives in this process
CMD ["gunicorn", "-w", "1", "--threads", "16", "-b", "0.0.0.0:8000", "app:app"]
