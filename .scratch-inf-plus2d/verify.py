import itertools
import subprocess


def run(exe, path):
    with open(path, "rb") as handle:
        return subprocess.run([exe], stdin=handle, capture_output=True, text=True).stdout


def reference_im2col(tokens):
    it = iter(tokens)
    H, W, C, K, S, P = (int(next(it)) for _ in range(6))
    values = [int(next(it)) for _ in range(H * W * C)]
    # Build an explicitly padded NHWC tensor, then slice windows out of it.
    Hp, Wp = H + 2 * P, W + 2 * P
    padded = [0] * (Hp * Wp * C)
    for h in range(H):
        for w in range(W):
            for c in range(C):
                padded[((h + P) * Wp + (w + P)) * C + c] = values[(h * W + w) * C + c]
    Hout = (Hp - K) // S + 1 if Hp >= K else 0
    Wout = (Wp - K) // S + 1 if Wp >= K else 0
    rows = []
    for oh in range(Hout):
        for ow in range(Wout):
            row = []
            for kh in range(K):
                for kw in range(K):
                    base = ((oh * S + kh) * Wp + (ow * S + kw)) * C
                    row.extend(padded[base:base + C])
            rows.append(row)
    lines = [f"out={Hout}x{Wout} col={len(rows)}x{K * K * C}"]
    lines.extend(" ".join(str(v) for v in row) for row in rows)
    return "\n".join(lines) + "\n"


def reference_depthwise(tokens):
    it = iter(tokens)
    H, W, C, K, S, P, M = (int(next(it)) for _ in range(7))
    values = [int(next(it)) for _ in range(H * W * C)]
    OC = C * M
    weights = [int(next(it)) for _ in range(OC * K * K)]
    bias = [int(next(it)) for _ in range(OC)]
    Hp, Wp = H + 2 * P, W + 2 * P
    padded = [0] * (Hp * Wp * C)
    for h in range(H):
        for w in range(W):
            for c in range(C):
                padded[((h + P) * Wp + (w + P)) * C + c] = values[(h * W + w) * C + c]
    Hout = (Hp - K) // S + 1 if Hp >= K else 0
    Wout = (Wp - K) // S + 1 if Wp >= K else 0
    lines = [f"out={Hout}x{Wout}x{OC}"]
    for oh in range(Hout):
        for ow in range(Wout):
            pixel = []
            for o in range(OC):
                c = o // M
                acc = bias[o]
                for kh in range(K):
                    for kw in range(K):
                        acc += padded[((oh * S + kh) * Wp + (ow * S + kw)) * C + c] * weights[(o * K + kh) * K + kw]
                pixel.append(acc)
            lines.append(" ".join(str(v) for v in pixel))
    return "\n".join(lines) + "\n"


def reference_transpose(tokens):
    it = iter(tokens)
    rank = int(next(it))
    shape = [int(next(it)) for _ in range(rank)]
    perm = [int(next(it)) for _ in range(rank)]
    total = 1
    for d in shape:
        total *= d
    values = [int(next(it)) for _ in range(total)]
    out_shape = [shape[p] for p in perm]
    out = [0] * total
    # Iterate over output coordinates instead of a linear index decomposition.
    for coord in itertools.product(*[range(d) for d in out_shape]):
        src_coord = [0] * rank
        for axis in range(rank):
            src_coord[perm[axis]] = coord[axis]
        src = 0
        for axis in range(rank):
            stride = 1
            for inner in range(axis + 1, rank):
                stride *= shape[inner]
            src += src_coord[axis] * stride
        dst = 0
        for axis in range(rank):
            stride = 1
            for inner in range(axis + 1, rank):
                stride *= out_shape[inner]
            dst += coord[axis] * stride
        out[dst] = values[src]
    lines = ["out=" + "x".join(str(d) for d in out_shape)]
    lines.append(" ".join(str(v) for v in out))
    return "\n".join(lines) + "\n"


CASES = [
    ("im2col", reference_im2col, [f"im2col_t{i}.txt" for i in range(1, 6)]),
    ("depthwise", reference_depthwise, [f"dw_t{i}.txt" for i in range(1, 6)]),
    ("transpose", reference_transpose, [f"tr_t{i}.txt" for i in range(1, 6)]),
]

for name, reference, paths in CASES:
    for path in paths:
        tokens = open(path).read().split()
        expected = reference(tokens)
        actual = run(f"./{name}_solution", path)
        status = "MATCH" if expected == actual else "MISMATCH"
        print(f"{name} {path}: {status}")
        if status == "MISMATCH":
            print("--- reference ---")
            print(expected)
            print("--- actual ---")
            print(actual)
