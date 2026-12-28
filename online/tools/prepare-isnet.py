"""Rebuild the optional IS-Net weights from the rembg v0.0.0 ONNX artifact.

Usage: python prepare-isnet.py isnet-general-use.onnx
Requires numpy and onnx (tested with 1.24). Not needed for normal web builds.
"""
import hashlib
from pathlib import Path
import sys

import numpy as np
import onnx
from onnx import helper, numpy_helper


source = Path(sys.argv[1])
with source.open("rb") as file:
    digest = hashlib.file_digest(file, "sha256").hexdigest()
if digest != "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a":
    raise ValueError("Unexpected input model")

model = onnx.load(source)
graph = model.graph
# Eliminate training side outputs and feature tensors from the WASM session.
del graph.output[1:]
required = {graph.output[0].name}
nodes = []
for node in reversed(graph.node):
    if required.intersection(node.output):
        required.update(node.input)
        nodes.append(node)
del graph.node[:]

# Compress large kernels only. Keep the model input, activations and
# computation in float32. Each output channel gets a separate scale.
weights = []
for tensor in graph.initializer:
    name = tensor.name
    if name not in required:
        continue
    if len(tensor.dims) != 4 or np.prod(tensor.dims) < 8192:
        weights.append(tensor)
        continue
    values = numpy_helper.to_array(tensor)
    scale = np.max(np.abs(values), axis=(1, 2, 3)) / np.float32(127)
    scale[scale == 0] = 1
    packed = np.rint(values / scale[:, None, None, None]).clip(-127, 127).astype(np.int8)
    keys = [name + suffix for suffix in (".int8", ".scale", ".zero")]
    for key, array in zip(keys, [packed, scale, np.zeros_like(scale, dtype=np.int8)]):
        weights.append(numpy_helper.from_array(array, key))
    graph.node.append(helper.make_node("DequantizeLinear", keys, [name], axis=0))

del graph.initializer[:]
graph.initializer.extend(weights)
graph.node.extend(reversed(nodes))
model.doc_string = ("IS-Net general use, Xuebin Qin et al., Apache-2.0. "
                    "Modified by Vector Workbench: main mask output only, per-channel int8 storage.")
onnx.checker.check_model(model)
dest = Path(__file__).resolve().parents[2] / "vendor" / "cutout" / "isnet-q8.onnx"
onnx.save(model, dest)
print(dest, dest.stat().st_size, hashlib.sha256(dest.read_bytes()).hexdigest())
