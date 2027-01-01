"""Validate upstream mirrors independently and preserve successful files byte for byte."""

from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path

from sync_advertising import validate as validate_advertising
from sync_apple import validate as validate_apple
from sync_modules import convert, download
from sync_selected_rules import validate as validate_selected
from sync_streaming import validate_rules


MANIFEST = Path("config/Upstream-mirrors.json")


def validate(data, path, spec):
    kind = spec["validator"]
    if kind == "advertising":
        return validate_advertising(data)
    if kind == "apple":
        return validate_apple(data)
    if kind == "selected":
        return validate_selected(data, dict(spec, name=path.name))
    if kind == "streaming":
        text = data.decode("utf-8")
        if not text.splitlines() or text.splitlines()[0] != spec["header"]:
            raise ValueError("Unexpected upstream header")
        return validate_rules(text, 1)
    if kind == "module":
        convert(data, dict(spec, name=path.name))
        return None
    raise ValueError("Unknown validator: " + kind)


def proxy_remainder(upstream, intelligence, before_telegram):
    def rule_key(line):
        text = line.split(" //", 1)[0].strip()
        if not text or text.startswith("#"):
            return None
        return tuple(field.strip().casefold() for field in text.split(","))

    included = {key for line in intelligence.splitlines() if (key := rule_key(line))}
    if not included:
        raise ValueError("No active Intelligence rules")
    labels = json.loads(Path("config/Proxy-labels.json").read_text(encoding="utf-8"))
    prefix = {}
    result = ["# Proxy"]
    heading = "# Proxy"
    last_heading = heading
    reserved = {rule_key(rule): label for label, rule in before_telegram.items()}
    moved = {}
    seen = set()
    for line in upstream.decode("utf-8").splitlines():
        key = rule_key(line)
        if key is None:
            if line.startswith("# ") and "," not in line:
                heading = "# > Telegram" if line in ("# ---(Telegram)---", "# Telegram") else line
            continue
        if key in included or key in seen:
            continue
        seen.add(key)
        if key in reserved:
            moved[reserved[key]] = line
            continue
        if heading == "# Proxy":
            rule = line.split(" //", 1)[0].strip()
            host = rule.split(",")[1]
            prefix.setdefault(labels.get(host, host), []).append(rule)
            continue
        if heading != last_heading:
            result.extend(["", heading])
            last_heading = heading
        result.append("# " + line if heading == "# > Telegram" else line)
    grouped = []
    for label in sorted(prefix, key=str.casefold):
        grouped.extend(["", "# > " + label, *prefix[label]])
    result[1:1] = grouped
    position = result.index("# > Telegram") - 1 if "# > Telegram" in result else len(result)
    blocks = []
    for label in before_telegram:
        if label in moved:
            blocks.extend(["", "# > " + label, moved[label]])
    result[position:position] = blocks
    return ("\n".join(result) + "\n").encode(), len(seen)


def read_section(source, heading):
    lines = source.read_text(encoding="utf-8").splitlines()
    if lines.count(heading) != 1:
        raise ValueError(f"Expected one {heading} section in {source}")
    start = lines.index(heading)
    end = start + 1
    while end < len(lines):
        line = lines[end]
        if line.startswith("# ") and not line.startswith("# > ") and "," not in line:
            break
        end += 1
    return ("\n".join(lines[start:end]).rstrip() + "\n").encode()


def sync(item):
    path, spec = item
    try:
        if "source_section_file" in spec:
            data = read_section(Path(spec["source_section_file"]), spec["header"])
        else:
            data = download(spec["url"])
        count = validate(data, path, spec)
        if path == Path("Ruleset/Proxy.list"):
            data, count = proxy_remainder(data, Path("Ruleset/Intelligence.list").read_text(encoding="utf-8"), spec["before_telegram"])
        if path.read_bytes() == data:
            print(f"{path}: unchanged")
            return True
        temporary = path.with_suffix(path.suffix + ".tmp")
        try:
            temporary.write_bytes(data)
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
        detail = f"{count} rules; " if count is not None else ""
        print(f"{path}: updated; {detail}SHA-256 {sha256(data).hexdigest()}")
        return True
    except Exception as error:
        print(f"::error::{path}: {error}")
        return False


def main():
    items = []
    seen = set()
    for spec in json.loads(MANIFEST.read_text(encoding="utf-8")):
        path = Path(spec["path"])
        module = spec["validator"] == "module"
        directory, suffix = ("Module", ".sgmodule") if module else ("Ruleset", ".list")
        if (path.is_absolute() or len(path.parts) < 2 or path.parts[0] != directory
                or ".." in path.parts or path.suffix != suffix or path in seen
                or not path.is_file() or path.is_symlink() or "display_name" in spec):
            raise ValueError("Invalid mirror destination: " + str(path))
        items.append((path, spec))
        seen.add(path)
    if not items:
        raise ValueError("Empty mirror manifest")
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(sync, items))
    return 0 if all(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
