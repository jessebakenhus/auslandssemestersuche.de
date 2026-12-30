"""Lädt beide Modelle nach modelle/, damit Lambda sie nicht zur Laufzeit holen muss."""
from huggingface_hub import snapshot_download

from abgleich import EMBEDDING, MODELLE, RERANKER

for name in (EMBEDDING, RERANKER):
    snapshot_download(name, local_dir=MODELLE / name, allow_patterns=["*.json", "*.txt", "*.jinja", "*.model", "model.safetensors", "1_*/*"], ignore_patterns=["onnx/*", "openvino/*"])
