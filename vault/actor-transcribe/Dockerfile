FROM apify/actor-python:3.12
USER root
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl && rm -rf /var/lib/apt/lists/*
# The speech model is part of the image, checked by its fingerprint.
COPY src/model.sha256 /model/
RUN cd /model && B=https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/main \
 && for f in encoder.int8.onnx decoder.int8.onnx joiner.int8.onnx tokens.txt; do curl -fsSL --retry 5 -o $f $B/$f || exit 1; done \
 && C=https://huggingface.co/csukuangfj/sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8/resolve/main \
 && for f in encoder.int8.onnx decoder.int8.onnx tokens.txt; do curl -fsSL --retry 5 -o canary-$f $C/$f || exit 1; done \
 && W=https://huggingface.co/csukuangfj/sherpa-onnx-whisper-base/resolve/main \
 && for f in encoder.int8.onnx decoder.int8.onnx; do curl -fsSL --retry 5 -o lid-$f $W/base-$f || exit 1; done \
 && curl -fsSL --retry 5 -o vad.onnx https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx \
 && curl -fsSL --retry 5 -o speaker.onnx https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx \
 && sha256sum -c model.sha256 && chmod -R a+rX /model
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY . ./
CMD ["python3", "src/main.py"]
