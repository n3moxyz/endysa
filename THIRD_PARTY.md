# Third-party software and model notices

## Clothing extraction

The scanner uses the [SCHP ATR 18-class checkpoint packaged by pirocheto](https://huggingface.co/pirocheto/schp-atr-18/tree/61f4ff3c508b899904e495cefbbaff9cacadeb45).
The repository lists the MIT license. [Peike Li and contributors](https://github.com/PeikeLi/Self-Correction-Human-Parsing) developed the original model.
See the [SCHP license](licenses/schp.txt). Endysa uses the static INT8 ONNX file without custom Python code.

Single-item background removal uses the compact [U²-Net model by Xuebin Qin and contributors](https://github.com/xuebinqin/U-2-Net).
See the [Apache License 2.0](licenses/u2net.txt) and the [ONNX file distributed by rembg](https://github.com/danielgatis/rembg/releases/tag/v0.0.0).

[ONNX Runtime Web](https://github.com/microsoft/onnxruntime) runs inference in a browser worker.
See the [MIT license](licenses/onnxruntime.txt). Endysa handles preprocessing, edge refinement, cutouts and color suggestions locally.

## Detailed mirror

Copyright 2025 FASHN AI. See the [Apache License 2.0](licenses/FASHN-Apache-2.0.txt).

Endysa adapts the forward pass of [FASHN VTON v1.5](https://github.com/fashn-AI/fashn-vton-1.5/tree/194a30deb69ebf9acc445a13a8695a0d85aa16ea).
Upstream credits components from [FLUX.1 by Black Forest Labs](https://github.com/black-forest-labs/flux).
The [checkpoint](https://huggingface.co/fashn-ai/fashn-vton-1.5/tree/b56146615d758bcdfa0af3083b567c459ac8cde5) is optional.

Endysa implements the renderer in TypeScript and WebGPU shaders. It derives a pose guide from the clothing scan.
It uses a smaller frame, a deterministic noise source and a local compositor to preserve the original face.
The preparation script converts weights from BF16 to FP16, transposes selected matrices and splits the result into checked files.
The repository excludes all checkpoints and converted weight files.

## Photo decoding and tests

The browser tries native decoding first. For unsupported HEIC files, Endysa loads [heic-to](https://github.com/hoppergee/heic-to) by Hopper Gee.
See its [LGPL notice](licenses/heic-to.txt). Run `npm ci` to install the pinned package or rebuild with a compatible replacement.
[Playwright](https://github.com/microsoft/playwright) runs the browser tests during development. It is outside the production bundle.
