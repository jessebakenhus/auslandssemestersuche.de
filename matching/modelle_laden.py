"""Lädt beide Modelle nach modelle/, damit Lambda sie nicht zur Laufzeit holen muss."""
from huggingface_hub import snapshot_download

from abgleich import EMBEDDING, MODELLE, RERANKER, RERANKER_DATEI

snapshot_download(EMBEDDING, local_dir=MODELLE / EMBEDDING, allow_patterns=["*.json", "*.model", "model.safetensors"], ignore_patterns=["onnx/*", "openvino/*"])
snapshot_download(RERANKER, local_dir=MODELLE / RERANKER, allow_patterns=[RERANKER_DATEI])
