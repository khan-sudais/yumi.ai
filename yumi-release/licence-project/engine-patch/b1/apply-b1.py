#!/usr/bin/env python3
"""YUMI AI 1.1 "B1" engine patch: YUMI branding (dashboard + terminal + AI instructions) and English/简体中文 only.

    python3 apply-b1.py --source <engine source root> [--check]

Same rules as apply-l2.py: every anchor must occur exactly once BEFORE anything is changed (--check = verify only),
new files must not exist yet, a change that is already present is skipped. Run on a fresh copy of the source.
"""
import argparse
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

NEW_FILES = {
    "files/ui/src/yumi/brand.ts": "ui/src/yumi/brand.ts",
    "files/ui/src/yumi/brand-observer.ts": "ui/src/yumi/brand-observer.ts",
}

# YUMI-made files from the 1.0 kits replaced by their 1.1 version, only if unchanged since 1.0 (sha256 below).
REPLACE_FILES = {
    "files/ui/src/components/yumi-licence-gate.ts": (
        "ui/src/components/yumi-licence-gate.ts",
        {
            "653b6de0d085e7cf4775c6439f3ade1562edfe3cca6a6b98e2e66eb3cdf2e156",  # L2 kit 1.0 (used for RC4)
            "b507c8218a5ddd2b91b34f21f363c359bf7e3e6e679ff14a4b7de53608200905",  # same file, auto-formatted
        },
    ),
}

# Whole-file JSON rewrites: (path, check(old_json) -> bool, new_json)
JSON_REWRITES = [
    # Dashboard languages: English (built in) + Simplified Chinese only.
    ("scripts/lib/control-ui-i18n-config.json",
     lambda old: isinstance(old, list) and any(e.get("locale") == "zh-CN" for e in old),
     [{"locale": "zh-CN", "fileName": "zh-CN.ts", "exportName": "zh_CN", "languageKey": "zhCN"}]),
]

LOCALE_BLOCK_OLD = '''const LAZY_LOCALE_REGISTRY = {
  "zh-CN": () => import("../locales/zh-CN.ts"),
  "zh-TW": () => import("../locales/zh-TW.ts"),
  "pt-BR": () => import("../locales/pt-BR.ts"),
  de: () => import("../locales/de.ts"),
  es: () => import("../locales/es.ts"),
  "ja-JP": () => import("../locales/ja-JP.ts"),
  ko: () => import("../locales/ko.ts"),
  fr: () => import("../locales/fr.ts"),
  hi: () => import("../locales/hi.ts"),
  ar: () => import("../locales/ar.ts"),
  it: () => import("../locales/it.ts"),
  tr: () => import("../locales/tr.ts"),
  uk: () => import("../locales/uk.ts"),
  id: () => import("../locales/id.ts"),
  pl: () => import("../locales/pl.ts"),
  th: () => import("../locales/th.ts"),
  vi: () => import("../locales/vi.ts"),
  nl: () => import("../locales/nl.ts"),
  fa: () => import("../locales/fa.ts"),
  ru: () => import("../locales/ru.ts"),
} satisfies'''
LOCALE_BLOCK_NEW = '''// YUMI AI: dashboard languages are English (built in) and Simplified Chinese only.
const LAZY_LOCALE_REGISTRY = {
  "zh-CN": () => import("../locales/zh-CN.ts"),
} satisfies'''

NAV_OLD = '''  if (navLang.startsWith("zh")) {
    const [, ...subtags] = navLang.split("-");
    if (subtags.includes("hant")) {
      return "zh-TW";
    }
    if (subtags.includes("hans")) {
      return "zh-CN";
    }
    return subtags.some((subtag) => subtag === "tw" || subtag === "hk" || subtag === "mo")
      ? "zh-TW"
      : "zh-CN";
  }'''
NAV_NEW = '''  if (navLang.startsWith("zh")) {
    // YUMI AI: every Chinese browser (also zh-TW / zh-HK) gets Simplified Chinese.
    return "zh-CN";
  }'''

EDITS = [
    # ---------- dashboard: languages ----------
    ("ui/src/i18n/lib/registry.ts", LOCALE_BLOCK_OLD, LOCALE_BLOCK_NEW),
    ("ui/src/i18n/lib/registry.ts", NAV_OLD, NAV_NEW),
    # ---------- dashboard: every translated text goes through the YUMI display filter ----------
    ("ui/src/i18n/lib/translate.ts",
     '''    const value = lookupTranslation(this.translations[this.locale], key.split("."));
    return typeof value === "string" ? value : undefined;''',
     '''    const value = lookupTranslation(this.translations[this.locale], key.split("."));
    return typeof value === "string" ? yumiBrandText(value) : undefined;'''),
    ("ui/src/i18n/lib/translate.ts",
     '''      return value.replace(/\\{(\\w+)\\}/g, (_, k) => params[k] ?? `{${k}}`);
    }

    return value;
  }''',
     '''      return yumiBrandText(value.replace(/\\{(\\w+)\\}/g, (_, k) => params[k] ?? `{${k}}`));
    }

    return yumiBrandText(value);
  }'''),
    # ---------- dashboard: settings footer names the product (not a git branch/commit) ----------
    ("ui/src/components/sidebar-build-chip-format.ts",
     '''  const version = info.version ?? gatewayVersion;
  const gitIdentity = formatNonReleaseGitIdentity(info);
  if (!gitIdentity) {
    return version;
  }
  return [version, gitIdentity].filter((value): value is string => Boolean(value)).join(" · ");''',
     '''  const version = info.version ?? gatewayVersion;
  // YUMI AI: the settings footer names the product and the engine version (no git branch / commit).
  return version ? `YUMI AI · engine ${version}` : "YUMI AI";'''),
    # ---------- dashboard: display filter for hard-coded texts and Gateway messages ----------
    ("ui/src/main.ts",
     "installStaleChunkReloadListener();\ninstallMissingStylesheetRecovery();\n",
     "installStaleChunkReloadListener();\ninstallMissingStylesheetRecovery();\n"
     "// YUMI AI: show YUMI AI wherever the upstream name would appear (loaded outside the start-up bundle).\n"
     'void import("./yumi/brand-observer.ts").then((m) => m.installYumiBrandObserver());\n'),
]

IMPORTS = [
    ("ui/src/i18n/lib/translate.ts", "yumiBrandText", "../../yumi/brand.ts"),
]



import b1_backend  # noqa: E402  (same folder)

NEW_FILES.update(b1_backend.NEW_FILES)
EDITS.extend(b1_backend.EDITS)
IMPORTS.extend(b1_backend.IMPORTS)

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True)
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    src = os.path.abspath(a.source)
    problems = []

    for rel_from, rel_to in NEW_FILES.items():
        if not os.path.isfile(os.path.join(HERE, rel_from)):
            problems.append(f"patch file missing: {rel_from}")
        if os.path.exists(os.path.join(src, rel_to)):
            problems.append(f"already exists (use a fresh copy): {rel_to}")

    import hashlib
    replace_now = []
    for rel_from, (rel_to, allowed) in REPLACE_FILES.items():
        new_bytes = open(os.path.join(HERE, rel_from), "rb").read()
        target = os.path.join(src, rel_to)
        if not os.path.isfile(target):
            problems.append(f"file to replace is missing (apply L2 first): {rel_to}")
            continue
        cur = open(target, "rb").read()
        if cur == new_bytes:
            print(f"  [INFO] already present, skipped: {rel_to}")
        elif hashlib.sha256(cur).hexdigest() in allowed:
            replace_now.append((rel_from, rel_to))
        else:
            problems.append(f"unexpected version (changed by hand?): {rel_to}")

    json_new = {}
    for path, check, new in JSON_REWRITES:
        full = os.path.join(src, path)
        try:
            old = json.load(open(full, encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            problems.append(f"cannot read {path}: {exc}")
            continue
        if old == new:
            print(f"  [INFO] already present, skipped: {path}")
        elif not check(old):
            problems.append(f"unexpected content: {path}")
        else:
            json_new[path] = new

    texts = {}
    already = set()
    for edit in EDITS:
        path, old, new = edit[:3]
        multi = len(edit) > 3 and edit[3] == "all"
        full = os.path.join(src, path)
        if path not in texts:
            if not os.path.isfile(full):
                problems.append(f"file missing: {path}")
                texts[path] = None
                continue
            texts[path] = open(full, encoding="utf-8").read()
        if texts[path] is not None:
            n = texts[path].count(old)
            if n == 0 and texts[path].count(new) >= 1:
                already.add((path, old))
            elif n != 1 and not (multi and n > 1):
                problems.append(f"anchor found {n}x (need 1): {path}: {old.strip()[:70]!r}")
    for path, name, _mod in IMPORTS:
        full = os.path.join(src, path)
        t = texts.get(path) or (open(full, encoding="utf-8").read() if os.path.isfile(full) else None)
        if t is None:
            problems.append(f"file missing: {path}")
        elif f"import {{ {name} }}" in t:
            problems.append(f"already patched: {path}")

    print(f"B1 patch check: {len(NEW_FILES)} new files, {len(JSON_REWRITES)} json, {len(EDITS)} edits, {len(IMPORTS)} imports")
    if problems:
        for p in problems:
            print(f"  [STOP] {p}")
        print("NOTHING CHANGED.")
        return 1
    for path, _old in sorted(already):
        print(f"  [INFO] already present, skipped: {path}")
    print("  [OK] all anchors found exactly once; no new file exists yet")
    if a.check:
        return 0

    for rel_from, rel_to in NEW_FILES.items():
        dest = os.path.join(src, rel_to)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copyfile(os.path.join(HERE, rel_from), dest)
    for rel_from, rel_to in replace_now:
        shutil.copyfile(os.path.join(HERE, rel_from), os.path.join(src, rel_to))
    for path, new in json_new.items():
        with open(os.path.join(src, path), "w", encoding="utf-8") as f:
            f.write(json.dumps(new, indent=2, ensure_ascii=False) + "\n")
    for edit in EDITS:
        path, old, new = edit[:3]
        if (path, old) not in already:
            texts[path] = texts[path].replace(old, new, -1 if (len(edit) > 3 and edit[3] == "all") else 1)
    for path, name, mod in IMPORTS:
        t = texts.get(path)
        if t is None:
            t = open(os.path.join(src, path), encoding="utf-8").read()
        lines = t.split("\n")
        last = max(i for i, line in enumerate(lines[:400]) if line.startswith("import ") or line.startswith("} from "))
        lines.insert(last + 1, f'import {{ {name} }} from "{mod}";')
        texts[path] = "\n".join(lines)
    for path, t in texts.items():
        if t is not None:
            with open(os.path.join(src, path), "w", encoding="utf-8") as f:
                f.write(t)
    print(f"  [OK] applied: {len(NEW_FILES)} files, {len(replace_now)} replaced, {len(json_new)} json, {len(EDITS)} edits, {len(IMPORTS)} imports")
    return 0


if __name__ == "__main__":
    sys.exit(main())
