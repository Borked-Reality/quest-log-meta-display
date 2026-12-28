"""Makes the small models the glasses use (../models/) from BirdNET's full ones.

    pip install onnx onnxruntime numpy
    python3 shrink_models.py <BirdNET models folder> ../models

The input folder is what https://birdnet-team.github.io/BirdBox-Live/models/ serves.

- Species: only birds the location model expects somewhere in the US or Canada, plus the
  non-bird sounds BirdNET knows. Their scores don't change, the others are just not computed.
- Weights: stored as 8-bit numbers with one scale per channel, unpacked layer by layer as the
  model runs. This moves scores slightly.
- Files are cut in 1 MB parts, so a download that is interrupted picks up where it was.
"""
import hashlib, json, sys
from pathlib import Path
import numpy as np, onnx, onnxruntime as ort
from onnx import TensorProto as T, helper, numpy_helper as nh

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
LOCAL = .03                      # a bird stays if its location score reaches this in some place and week
PART = 1 << 20
manifest = json.loads((SRC / "manifest.json").read_text())
labels = json.loads((SRC / manifest["v3"]["labels"]["path"]).read_text())
credits = json.loads((SRC / manifest["v3"]["credits"]["path"]).read_text())
geo_index = json.loads((SRC / manifest["geo"]["index"]["path"]).read_text())   # geo output -> label, or -1
species, classes = labels["species"], labels["classes"]
BIRD, SOUND = classes.index("Aves"), classes.index("Sound")
geo_path = SRC / manifest["geo"]["model"]["path"]


def expected():
    """Each geo output's highest score over the US and Canada, all year."""
    s = ort.InferenceSession(str(geo_path))
    places = [(a, b) for a in np.arange(25, 56, 2.) for b in np.arange(-125, -59, 2.5)]
    places += [(a, b) for a in range(55, 71, 3) for b in range(-165, -134, 6)]                 # Alaska
    places += [(21.3, -157.9), (19.7, -155.5), (22, -159.5), (20.8, -156.3)]                   # Hawaii
    return np.max([s.run(None, {s.get_inputs()[0].name: np.array([[a, b, w] for a, b in places], np.float32)})[0].max(0)
                   for w in range(1, 49, 3)], 0)


best = expected()
geo_of = {label: k for k, label in enumerate(geo_index) if label >= 0}
keep = [i for i, s in enumerate(species) if s[2] == SOUND or (s[2] == BIRD and i in geo_of and best[geo_of[i]] >= LOCAL)]
print(len(keep), "labels,", sum(species[i][2] == BIRD for i in keep), "of them birds")


def keep_rows(graph, rows, total, only=None):
    """Cut every per-species constant to `rows`."""
    for x in graph.initializer:
        a = nh.to_array(x)
        if a.ndim and a.shape[0] == total: a = a[rows]
        elif a.dtype == np.int64 and np.any(a == total): a = np.where(a == total, len(rows), a)
        else: continue
        x.CopyFrom(nh.from_array(a, x.name))
    graph.output[0].type.tensor_type.shape.dim[1].dim_value = len(rows)
    del graph.value_info[:]


def bird_model():
    m = onnx.load(str(SRC / manifest["v3"]["model"]["path"])); g = m.graph
    del g.output[1:]                                                  # only the scores
    keep_rows(g, keep, len(species))
    init = {x.name: x for x in g.initializer}
    makes = {n.output[0]: n for n in g.node}
    uses = {}
    for n in g.node:
        for i in n.input: uses.setdefault(i, []).append(n)
    # Half-precision layers become full precision, the only kind WebAssembly computes in
    unpack, dropped = [], set()
    for n in g.node:
        if n.op_type != "Conv" or n.input[1] not in init or init[n.input[1]].data_type != T.FLOAT16: continue
        before, after = makes[n.input[0]], uses[n.output[0]]
        assert before.op_type == "Cast" and len(after) == 1 and after[0].op_type == "Cast"
        w = n.input[1]
        unpack.append(helper.make_node("Cast", [w], [w + "_full"], to=T.FLOAT))
        n.input[0], n.input[1] = before.input[0], w + "_full"
        if len(n.input) > 2:
            b = init[n.input[2]]; b.CopyFrom(nh.from_array(nh.to_array(b).astype(np.float32), b.name))
        n.output[0] = after[0].output[0]; dropped.add(n.output[0])
    nodes = [n for n in g.node if not (n.op_type == "Cast" and n.output[0] in dropped)] + unpack
    read = {i for n in nodes for i in n.input} | {o.name for o in g.output}
    nodes = [n for n in nodes if any(o in read for o in n.output)]
    # 8-bit weights
    uses = {}
    for n in nodes:
        for k, i in enumerate(n.input): uses.setdefault(i, []).append((n.op_type, k))
    gone, packed = set(), []
    for at, n in enumerate(nodes):
        if n.op_type != "Cast" or n.input[0] not in init: continue
        name, a = n.input[0], nh.to_array(init[n.input[0]]).astype(np.float32)
        if a.size < 600 or not name.startswith(("encoder", "head")) or set(uses[n.output[0]]) - {("Conv", 1), ("Gemm", 1)}: continue
        scale = np.abs(a.reshape(len(a), -1)).max(1) / 127; scale[scale == 0] = 1
        q = np.clip(np.round(a / scale.reshape(-1, *[1] * (a.ndim - 1))), -127, 127).astype(np.int8)
        packed += [nh.from_array(q, name + "_q"), nh.from_array(scale.astype(np.float32), name + "_s"), nh.from_array(np.zeros(len(a), np.int8), name + "_z")]
        nodes[at] = helper.make_node("DequantizeLinear", [name + "_q", name + "_s", name + "_z"], list(n.output), axis=0)
        gone.add(name)
    left = [x for x in g.initializer if x.name not in gone] + packed
    # Unpack each weight right before the layer that needs it, so they are never all in memory
    names = {x.name for x in left}
    unpacks = {n.output[0]: n for n in nodes if n.op_type in ("Cast", "DequantizeLinear") and n.input[0] in names}
    order, placed = [], set()
    for n in nodes:
        if n.output[0] in unpacks: continue
        for i in n.input:
            if i in unpacks and i not in placed: order.append(unpacks[i]); placed.add(i)
        order.append(n)
    del g.node[:], g.initializer[:]
    g.node.extend(order); g.initializer.extend(left)
    return m


def geo_model():
    m = onnx.load(str(geo_path))
    rows = [geo_of[i] for i in keep if i in geo_of]
    keep_rows(m.graph, rows, len(geo_index))
    return m, [n for n, i in enumerate(keep) if i in geo_of]


def save(name, data):
    p = OUT / name; p.parent.mkdir(parents=True, exist_ok=True)
    entry = {"path": name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}
    if len(data) <= PART: p.write_bytes(data); return entry
    entry["parts"] = []
    for k in range(0, len(data), PART):
        part = f"{name}.{k // PART:02d}"
        (OUT / part).write_bytes(data[k:k + PART]); entry["parts"].append(part)
    return entry


compact = lambda o: json.dumps(o, separators=(",", ":"), ensure_ascii=False).encode()
birds, (geo, index) = bird_model(), geo_model()
for m in (birds, geo): onnx.checker.check_model(m)
new = {i: n for n, i in enumerate(keep)}
v3, g4 = manifest["v3"], manifest["geo"]
(OUT / "manifest.json").parent.mkdir(parents=True, exist_ok=True)
(OUT / "manifest.json").write_bytes(compact({
    "v3": {"name": v3["name"] + ", US and Canada birds, 8-bit", "from": v3["source"], "sampleRate": v3["sampleRate"], "species": len(keep), "classes": classes,
           "model": save("birds.onnx", birds.SerializeToString()), "input": v3["input"], "output": v3["output"],
           # Unpacking ahead of time would double the memory for no speed
           "graphOptimizationLevel": "disabled", "sessionOptions": {"enableCpuMemArena": False, "enableMemPattern": False},
           "labels": save("labels.json", compact({"classes": classes, "species": [species[i] for i in keep], "blacklist": [[new[i], f] for i, f in labels.get("blacklist", []) if i in new]})),
           "credits": save("credits.json", compact([credits[i] for i in keep]))},
    "geo": {"name": g4["name"] + ", US and Canada birds", "from": g4["source"], "outputs": len(index), "model": save("geo.onnx", geo.SerializeToString()),
            "index": save("geo-index.json", compact(index)), "input": g4["input"], "output": g4["output"], "sessionConfig": g4["sessionConfig"]}}))
