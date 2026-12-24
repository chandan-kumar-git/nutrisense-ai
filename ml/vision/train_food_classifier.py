"""
Zaykly · IDP P020: food image classifier (transfer learning).

Project : AI Nutrition Detection and Diet Suggestion using Deep Learning
Mentor  : Dr. Vivek Sharma
Team    : Garveet Singh, Vishwas Ahuja, Chandan Kumar, Reedima (CSE)
          Prerna Singh, Mehak Kamboj (Law) · Kushagra Sharma (Management)

What it does
  1. trains each candidate backbone (ImageNet weights, all layers fine-tuned)
  2. picks the winner on the validation photos only
  3. calibrates its confidence (temperature scaling) and picks the "not sure" cut-off, also on validation
  4. scores the winner once on the test photos, which nothing above has seen
  5. exports ONNX + the class list for the app, and checks that ONNX and PyTorch agree

Usage
  python vision/prepare_dataset.py --raw <downloads>     # once
  python vision/train_food_classifier.py                 # needs a CUDA GPU to be practical
"""

from __future__ import annotations

import argparse
import io
import json
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP_MODEL_DIR = ROOT.parent / "public" / "models"
MEAN, STD = [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]
REJECT = {"not_food", "other_food"}
TARGET_PRECISION = 0.95     # when the app names a dish on its own, it should be right this often
MAX_FALSE_NAMES = 0.08      # and at most this share of other photos may be given a dish name


class Photos:
    """One split. JPEG bytes stay in RAM (about 20 KB each) and threads decode them, so no worker processes
    are needed; on Windows each of those would take over 500 MB."""

    def __init__(self, folder: Path, classes: list[str], transform, pool, batch: int, weighted: bool = False):
        import torch

        files = [(f, i) for i, c in enumerate(classes) for f in sorted((folder / c).glob("*.jpg"))]
        self.targets = [i for _, i in files]
        self.source = [f.name.split("_")[0] for f, _ in files]
        self.data = list(pool.map(lambda x: x[0].read_bytes(), files))
        self.tf, self.pool, self.batch = transform, pool, batch
        self.weights = None
        if weighted:
            counts = torch.bincount(torch.tensor(self.targets), minlength=len(classes)).float()
            self.weights = (1 / counts.sqrt())[torch.tensor(self.targets)]    # soften the class imbalance

    def image(self, i: int):
        from PIL import Image

        return self.tf(Image.open(io.BytesIO(self.data[i])).convert("RGB"))

    def __len__(self):
        n = len(self.data)
        return n // self.batch if self.weights is not None else -(-n // self.batch)

    def __iter__(self):
        import torch

        n = len(self.data)
        order = torch.multinomial(self.weights, n, replacement=True).tolist() if self.weights is not None else list(range(n))
        chunks = [order[i * self.batch:(i + 1) * self.batch] for i in range(len(self))]

        def load(c):    # images of a batch in order, already decoded and augmented
            return [self.pool.submit(self.image, i) for i in c], torch.tensor([self.targets[i] for i in c])

        ahead, rest = deque(load(c) for c in chunks[:4]), iter(chunks[4:])
        while ahead:
            jobs, y = ahead.popleft()
            nxt = next(rest, None)
            if nxt is not None:
                ahead.append(load(nxt))
            yield torch.stack([j.result() for j in jobs]), y


def loaders(data: Path, batch: int, threads: int):
    from torchvision import transforms as T

    # threads only decode, crop and scale; colour, rotation and normalising run on the GPU in to_input()
    train_tf = T.Compose([T.RandomResizedCrop(224, scale=(0.5, 1.0), ratio=(0.8, 1.25)), T.PILToTensor()])
    # the app does exactly this: centre square, scaled to 224
    eval_tf = T.Compose([T.Resize(224), T.CenterCrop(224), T.PILToTensor()])
    classes = sorted(d.name for d in (data / "train").iterdir() if d.is_dir())
    pool = ThreadPoolExecutor(threads)
    return classes, {s: Photos(data / s, classes, train_tf if s == "train" else eval_tf, pool, batch, weighted=s == "train") for s in ("train", "val", "test")}


def to_input(x, train: bool = False):
    """uint8 photos -> what the network sees. In training every photo gets its own random flip, tilt and light."""
    import torch
    import torch.nn.functional as F

    x = x.to(DEVICE, non_blocking=True).float() / 255
    n, dev = len(x), x.device
    if train:
        rnd = lambda k: (torch.rand(n, 1, 1, 1, device=dev) * 2 - 1) * k  # noqa: E731
        ang = rnd(0.26).view(n)                                           # about 15 degrees
        flip = torch.where(torch.rand(n, device=dev) < 0.5, -1.0, 1.0)
        zero = torch.zeros(n, device=dev)
        m = torch.stack([torch.stack([ang.cos() * flip, -ang.sin(), zero], 1), torch.stack([ang.sin() * flip, ang.cos(), zero], 1)], 1)
        x = F.grid_sample(x, F.affine_grid(m, x.shape, align_corners=False), padding_mode="reflection", align_corners=False)
        x = x * (1 + rnd(0.3))                                            # canteens and kitchens have very different light
        grey = x.mean(1, keepdim=True)
        x = grey + (x - grey) * (1 + rnd(0.25))
        mid = x.mean((1, 2, 3), keepdim=True)
        x = mid + (x - mid) * (1 + rnd(0.3))
        x = x * (1 + (torch.rand(n, 3, 1, 1, device=dev) * 2 - 1) * 0.08)  # warm or cold lamps
        x = x.clamp(0, 1)
    x = (x - torch.tensor(MEAN, device=dev).view(1, 3, 1, 1)) / torch.tensor(STD, device=dev).view(1, 3, 1, 1)
    if train:                                                             # hide a random square in 1 of 5 photos
        for i in (torch.rand(n) < 0.2).nonzero().flatten().tolist():
            h, w = torch.randint(30, 90, (2,)).tolist()
            t, l = torch.randint(0, 224 - h, (1,)).item(), torch.randint(0, 224 - w, (1,)).item()
            x[i, :, t:t + h, l:l + w] = 0
    return x


def build(name: str, n: int):
    import torch.nn as nn
    from torchvision import models

    if name == "efficientnet_b0":
        m = models.efficientnet_b0(weights=models.EfficientNet_B0_Weights.IMAGENET1K_V1)
        m.classifier = nn.Sequential(nn.Dropout(0.3), nn.Linear(1280, n))
    else:
        m = models.mobilenet_v3_large(weights=models.MobileNet_V3_Large_Weights.IMAGENET1K_V2)
        m.classifier[3] = nn.Linear(m.classifier[3].in_features, n)
    return m


def predict(model, loader):
    import torch

    model.eval()
    out, ys = [], []
    with torch.no_grad(), torch.autocast("cuda", enabled=torch.cuda.is_available()):
        for x, y in loader:
            out.append(model(to_input(x)).float().cpu())
            ys.append(y)
    return torch.cat(out), torch.cat(ys)


def topk(logits, y, k):
    return (logits.topk(k, 1).indices == y[:, None]).any(1).float().mean().item()


def train_one(name, ld, n, epochs, lr):
    import torch

    model = build(name, n).to(DEVICE)
    head = [p for k, p in model.named_parameters() if k.startswith("classifier")]
    body = [p for k, p in model.named_parameters() if not k.startswith("classifier")]
    opt = torch.optim.AdamW([{"params": body, "lr": lr * 0.3}, {"params": head, "lr": lr}], weight_decay=0.02)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=[lr * 0.3, lr], total_steps=epochs * len(ld["train"]), pct_start=0.2)
    scaler = torch.amp.GradScaler("cuda", enabled=torch.cuda.is_available())
    loss_fn = torch.nn.CrossEntropyLoss(label_smoothing=0.1)
    best, state, hist = 0.0, None, []
    for ep in range(1, epochs + 1):
        t0, tot, seen = time.time(), 0.0, 0
        model.train()
        for x, y in ld["train"]:
            x, y = to_input(x, train=True), y.to(DEVICE, non_blocking=True)
            opt.zero_grad(set_to_none=True)
            with torch.autocast("cuda", enabled=torch.cuda.is_available()):
                loss = loss_fn(model(x), y)
            scaler.scale(loss).backward()
            scaler.step(opt)
            scaler.update()
            sched.step()
            tot += loss.detach() * len(y)
            seen += len(y)
        lo, y = predict(model, ld["val"])
        t1 = topk(lo, y, 1)
        hist.append({"epoch": ep, "train_loss": round(float(tot) / seen, 4), "val_top1": round(t1, 4), "val_top3": round(topk(lo, y, 3), 4), "seconds": round(time.time() - t0, 1)})
        print(f"[{name} {ep}/{epochs}] loss {float(tot) / seen:.3f} | val top1 {t1:.3f} top3 {hist[-1]['val_top3']:.3f} | {hist[-1]['seconds']}s", flush=True)
        if t1 > best:
            best, state = t1, {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
    model.load_state_dict(state)
    return model, best, hist


def calibrate(logits, y):
    """One number that makes the confidences honest, fitted on validation photos."""
    import torch

    t = torch.ones(1, requires_grad=True)
    opt = torch.optim.LBFGS([t], lr=0.1, max_iter=80)

    def step():
        opt.zero_grad()
        loss = torch.nn.functional.cross_entropy(logits / t.clamp(min=0.05), y)
        loss.backward()
        return loss

    opt.step(step)
    return float(t.detach().clamp(min=0.05))


def named_stats(prob, y, classes, cut):
    """Behaviour of the app's rule: name the dish only if it is a dish and confidence >= cut."""
    conf, pred = prob.max(1)
    dish = [c not in REJECT for c in classes]
    is_dish_pred = pred.clone().apply_(lambda i: dish[i]).bool()
    is_dish_true = y.clone().apply_(lambda i: dish[i]).bool()
    named = is_dish_pred & (conf >= cut)
    right = named & (pred == y)
    return {
        "precision_when_named": round((right.sum() / named.sum().clamp(min=1)).item(), 4),
        "dishes_named": round((named & is_dish_true).sum().item() / max(1, is_dish_true.sum().item()), 4),
        "non_dishes_wrongly_named": round((named & ~is_dish_true).sum().item() / max(1, (~is_dish_true).sum().item()), 4),
    }


def main() -> None:
    global DEVICE
    ap = argparse.ArgumentParser(description="Train the Zaykly food classifier")
    ap.add_argument("--data", type=Path, default=ROOT / "data" / "images")
    ap.add_argument("--backbones", nargs="+", default=["mobilenet_v3_large", "efficientnet_b0"])
    ap.add_argument("--epochs", type=int, default=12)
    ap.add_argument("--batch-size", type=int, default=64)
    ap.add_argument("--lr", type=float, default=2e-3)
    ap.add_argument("--threads", type=int, default=8, help="threads that decode photos")
    ap.add_argument("--seed", type=int, default=2026)
    ap.add_argument("--reuse", action="store_true", help="keep the trained weights; redo calibration, test and export")
    args = ap.parse_args()
    if not (args.data / "train").exists():
        raise SystemExit(f"No dataset at {args.data}. Run vision/prepare_dataset.py first (see vision/README.md).")

    import numpy as np
    import torch

    DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
    torch.backends.cudnn.benchmark = False    # its tuning step ran for minutes on a 4 GB laptop GPU
    torch.set_num_threads(2)    # the photo threads need the cores
    classes, ld = loaders(args.data, args.batch_size, args.threads)
    sets = {k: v.data for k, v in ld.items()}
    print(f"{DEVICE} | {len(classes)} classes | " + " ".join(f"{k} {len(v)}" for k, v in sets.items()), flush=True)

    runs = {}
    if args.reuse:
        old = json.loads((ROOT / "reports" / "vision_metrics.json").read_text())["candidates"]
        ck = torch.load(ROOT / "models" / "food_classifier.pt", weights_only=True)
        assert ck["classes"] == classes, "the dataset changed; train again"
        net = build(ck["backbone"], len(classes))
        net.load_state_dict(ck["state_dict"])
        runs = {k: (net.to(DEVICE) if k == ck["backbone"] else None, c["best_val_top1"], c["history"]) for k, c in old.items()}
    for name in [] if args.reuse else args.backbones:
        torch.manual_seed(args.seed)
        runs[name] = train_one(name, ld, len(classes), args.epochs, args.lr)
    winner = max(runs, key=lambda k: runs[k][1])
    model, best_val, _ = runs[winner]

    vlo, vy = predict(model, ld["val"])
    temp = calibrate(vlo, vy)
    vprob = (vlo / temp).softmax(1)
    def ok(c):
        r = named_stats(vprob, vy, classes, c)
        return r["precision_when_named"] >= TARGET_PRECISION and r["non_dishes_wrongly_named"] <= MAX_FALSE_NAMES

    cut = next((c / 100 for c in range(20, 96) if ok(c / 100)), 0.95)

    lo, y = predict(model, ld["test"])
    prob = (lo / temp).softmax(1)
    pred = prob.argmax(1)
    per = {}
    for i, c in enumerate(classes):
        tp = ((pred == i) & (y == i)).sum().item()
        n_true, n_pred = (y == i).sum().item(), (pred == i).sum().item()
        wrong = torch.bincount(pred[(y == i) & (pred != i)], minlength=len(classes))
        per[c] = {"n": n_true, "recall": round(tp / max(1, n_true), 3), "precision": round(tp / max(1, n_pred), 3),
                  "most_confused_with": classes[int(wrong.argmax())] if wrong.sum() else None}
    f1 = [2 * v["recall"] * v["precision"] / max(1e-9, v["recall"] + v["precision"]) for v in per.values()]
    conf = prob.max(1).values
    ece = sum(((conf > b / 10) & (conf <= (b + 1) / 10)).float().mean().item() * abs((pred == y)[(conf > b / 10) & (conf <= (b + 1) / 10)].float().mean().item() - conf[(conf > b / 10) & (conf <= (b + 1) / 10)].mean().item())
              for b in range(10) if ((conf > b / 10) & (conf <= (b + 1) / 10)).any())

    (ROOT / "models").mkdir(exist_ok=True)
    APP_MODEL_DIR.mkdir(parents=True, exist_ok=True)
    torch.save({"backbone": winner, "state_dict": model.state_dict(), "classes": classes, "temperature": temp}, ROOT / "models" / "food_classifier.pt")
    model.eval().cpu()
    onnx_path = APP_MODEL_DIR / "food_classifier.onnx"
    torch.onnx.export(model, torch.randn(1, 3, 224, 224), str(onnx_path), input_names=["image"], output_names=["logits"], opset_version=17, dynamo=False)

    import onnxruntime as ort

    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    sample = to_input(torch.stack([ld["test"].image(i) for i in range(0, len(sets["test"]), max(1, len(sets["test"]) // 60))])).cpu()
    with torch.no_grad():
        ref = model(sample).numpy()
    got = np.concatenate([sess.run(None, {"image": sample[i:i + 1].numpy()})[0] for i in range(len(sample))])
    agree = float((ref.argmax(1) == got.argmax(1)).mean())

    test = {"top1": round(topk(lo, y, 1), 4), "top3": round(topk(lo, y, 3), 4), "macro_f1": round(sum(f1) / len(f1), 4), "calibration_error": round(ece, 4), "n": len(y),
            "standard_error_top1": round((topk(lo, y, 1) * (1 - topk(lo, y, 1)) / len(y)) ** 0.5, 4)}
    app_rule = named_stats(prob, y, classes, cut)
    by_source = {}
    for name in sorted(set(ld["test"].source)):    # photos from different places are not equally hard
        m = torch.tensor([x == name for x in ld["test"].source])
        by_source[name] = {"n": int(m.sum()), "top1": round(topk(lo[m], y[m], 1), 4), "top3": round(topk(lo[m], y[m], 3), 4)}
    meta = {"classes": classes, "temperature": round(temp, 4), "minConfidence": cut, "input": 224, "mean": MEAN, "std": STD, "backbone": winner,
            "trainedOn": time.strftime("%Y-%m-%d"), "photos": {k: len(v) for k, v in sets.items()}, "test": test, "appRule": app_rule,
            "recall": {c: v["recall"] for c, v in per.items()}}
    (APP_MODEL_DIR / "food_classifier.json").write_text(json.dumps(meta, indent=1))
    report = {"selected": winner, "selected_on": "validation top-1", "candidates": {k: {"best_val_top1": round(v[1], 4), "history": v[2]} for k, v in runs.items()},
              "temperature": temp, "min_confidence": cut, "test": test, "test_by_source": by_source, "app_rule_on_test": app_rule, "onnx_agreement": agree, "per_class": per}
    (ROOT / "reports" / "vision_metrics.json").write_text(json.dumps(report, indent=2))
    print(f"\nselected {winner} (val top1 {best_val:.3f}) | TEST {test} | rule@{cut} {app_rule} | by source {by_source} | onnx agreement {agree:.3f} | {onnx_path.stat().st_size / 1e6:.1f} MB")
    print("weakest:", sorted(((v["recall"], c, v["most_confused_with"]) for c, v in per.items()))[:10])


if __name__ == "__main__":
    main()
