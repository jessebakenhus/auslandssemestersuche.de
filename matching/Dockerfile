# Vorher ausführen: sammeln.py, modelle_laden.py, abgleich.py (siehe README.md)
FROM public.ecr.aws/lambda/python:3.13
COPY --from=ghcr.io/astral-sh/uv:0.13.4 /uv /bin/uv
COPY pyproject.toml uv.lock ./
RUN dnf install -y libgomp libstdc++ && dnf clean all
RUN uv export --frozen --no-dev --no-hashes --no-emit-project -o /tmp/pakete.txt \
 && uv pip install --system --no-cache --torch-backend cpu --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu --only-binary llama-cpp-python -r /tmp/pakete.txt
COPY modelle/ modelle/
COPY daten/kurse.json daten/vektoren.npz daten/
COPY abgleich.py lambda_app.py fokus.json ./
ENV HF_HUB_OFFLINE=1 HF_HOME=/tmp/hf
CMD ["lambda_app.handler"]
