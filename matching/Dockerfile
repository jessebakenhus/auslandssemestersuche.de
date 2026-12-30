# Vorher ausführen: sammeln.py, modelle_laden.py, abgleich.py (siehe README.md)
FROM public.ecr.aws/lambda/python:3.13
COPY --from=ghcr.io/astral-sh/uv:0.13.4 /uv /bin/uv
COPY pyproject.toml uv.lock ./
RUN dnf install -y libgomp libstdc++ && dnf clean all
# Nur CPU: Die CUDA-Pakete wären mehrere GB groß und auf Lambda nutzlos.
RUN uv export --frozen --no-dev --no-hashes --no-emit-project -o /tmp/alle.txt \
 && grep -vE "^(nvidia-|cuda-|triton)" /tmp/alle.txt > /tmp/cpu.txt \
 && uv pip install --system --no-cache --torch-backend cpu --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu --only-binary llama-cpp-python -r /tmp/cpu.txt
COPY modelle/ modelle/
COPY daten/kurse.json daten/vektoren.npz daten/
COPY abgleich.py lambda_app.py ./
ENV HF_HUB_OFFLINE=1 HF_HOME=/tmp/hf
CMD ["lambda_app.handler"]
