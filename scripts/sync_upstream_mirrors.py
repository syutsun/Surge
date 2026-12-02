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


def active_rules(data):
    for raw in data.decode("utf-8").splitlines():
        rule = raw.split(" //", 1)[0].strip()
        if rule and not rule.startswith("#"):
            yield rule


def append_ai_rules(proxy, ai):
    rules = [rule.lower().split(",") for rule in active_rules(proxy)]
    additions = {}
    provider = None
    for raw in ai.decode("utf-8").splitlines():
        rule = raw.split(" //", 1)[0].strip()
        if rule.startswith("# ") and not rule.startswith("# >") and "," not in rule:
            provider = rule[2:].strip()
        if not rule or rule.startswith("#"):
            continue
        if not provider:
            raise ValueError("AI rule without a provider: " + rule)
        fields = rule.lower().split(",")
        kind, value, *options = fields
        if kind not in ("domain", "domain-suffix", "domain-keyword", "domain-wildcard"):
            raise ValueError("Unexpected AI rule: " + rule)
        for other_kind, other_value, *other_options in rules:
            if options and options != other_options:
                continue
            if (kind, value) == (other_kind, other_value):
                break
            if (other_kind == "domain-suffix" and kind in ("domain", "domain-suffix")
                    and (value == other_value or value.endswith("." + other_value))):
                break
            if other_kind == "domain-keyword" and other_value in value:
                break
        else:
            additions.setdefault(provider, []).append(rule)
            rules.append(fields)
    if not additions:
        return proxy
    lines = proxy.decode("utf-8").splitlines()
    aliases = {"Google": "Alphabet", "Apple Intelligence": "Apple"}
    for name, extra in additions.items():
        headings = [line.strip().casefold() for line in lines]
        targets = [name, aliases.get(name, name)]
        for target in targets:
            heading = "# > " + target.casefold()
            if heading in headings:
                end = headings.index(heading) + 1
                while end < len(lines):
                    line = lines[end].strip()
                    if line.startswith("#") and "," not in line:
                        break
                    end += 1
                while end > 0 and not lines[end - 1].strip():
                    end -= 1
                lines[end:end] = extra
                break
        else:
            lines.extend(["", "# > " + name, *extra])
    return ("\n".join(lines) + "\n").encode()


def sync(item):
    path, spec = item
    try:
        data = download(spec["url"])
        count = validate(data, path, spec)
        if path == Path("Ruleset/Proxy.list"):
            data = append_ai_rules(data, Path("Ruleset/AI.list").read_bytes())
            count = validate(data, path, spec)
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
