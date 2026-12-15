#!/usr/bin/env bash
# No account credentials, published ports, public search engines, or real listings.
# Build-time image/package downloads are distinct from the isolated runtime.
set -Eeuo pipefail

repo="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
scratch="$(mktemp -d)"
upstream="$scratch/upstream"
config="$scratch/compose.json"
project="ucuzubul-firecrawl-smoke-$$"
commit=7666c1f9ae8720a6bba271e0f60b6a217f8a5210
api_image=ghcr.io/firecrawl/firecrawl@sha256:1b223ef18d410f67615f32ccaa3dcedfc26af4286f096247bddca3b624545e63
compose=(docker compose --project-name "$project" --file "$config")
cleanup() {
  result=$?
  trap - EXIT
  if [[ -s "$config" ]]; then
    if (( result != 0 )); then
      "${compose[@]}" ps --all || true
      "${compose[@]}" logs --tail=45 api nuq-postgres rabbitmq searxng-fixture || true
    fi
    "${compose[@]}" down --volumes --remove-orphans || true
  fi
  # The disposable path is allocated above by mktemp and never supplied by the caller.
  rm -rf -- "$scratch"
  exit "$result"
}
trap cleanup EXIT
command -v git >/dev/null
command -v python3 >/dev/null
docker compose version
docker info >/dev/null
git clone --quiet --depth 1 --branch v2.11.162 https://github.com/firecrawl/firecrawl.git "$upstream"
[[ "$(git -C "$upstream" rev-parse HEAD)" == "$commit" ]]

# Compile the real UcuzuBul adapter and only its transitive runtime modules.
npm install --prefix "$scratch" --no-audit --no-fund --ignore-scripts --no-package-lock typescript@5.8.3
node --input-type=module - "$repo" "$scratch" <<'JS'
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";
const [repo, scratch] = process.argv.slice(2);
const ts = createRequire(join(scratch, "package.json"))("typescript");
const output = join(scratch, "adapter");
for (const file of ["types.ts", "providers/self-hosted-search.ts", "security/url-guard.ts"]) {
  const target = join(output, file.replace(/\.ts$/, ".js"));
  const result = ts.transpileModule(readFileSync(join(repo, "packages/core/src", file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  if (result.diagnostics?.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(
    result.diagnostics,
    { getCurrentDirectory: () => repo, getCanonicalFileName: (f) => f, getNewLine: () => "\n" },
  ));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, result.outputText);
}
writeFileSync(join(output, "package.json"), '{"type":"module"}');
JS

# Render upstream using a clean environment. Only generated credentials for the
# private fixture database are passed, never the caller's search/API variables.
pgpassword="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
env -i PATH="$PATH" HOME="$HOME"   POSTGRES_USER=postgres POSTGRES_PASSWORD="$pgpassword" POSTGRES_DB=postgres   USE_DB_AUTHENTICATION=false NUM_WORKERS_PER_QUEUE=1 CRAWL_CONCURRENT_REQUESTS=1   BROWSER_POOL_SIZE=1 MAX_CONCURRENT_JOBS=1   SEARXNG_ENDPOINT=http://searxng-fixture:8080 SEARXNG_CATEGORIES=general   docker compose --project-directory "$upstream" --file "$upstream/docker-compose.yaml"     --project-name "$project" config --format json > "$scratch/upstream.json"

python3 - "$scratch/upstream.json" "$config" "$api_image" "$repo/scripts/smoke-firecrawl-runtime-fixture.mjs" "$scratch/adapter" "${1:-}" <<'PY'
import json, sys

original, output, api_image, fixture, adapter, feed = sys.argv[1:]
with open(original, encoding="utf-8") as f:
    cfg = json.load(f)
services = cfg["services"]
services = {name: services[name] for name in ("api", "redis", "rabbitmq", "nuq-postgres", "playwright-service")}
cfg["services"] = services
cfg["networks"] = {"backend": {"driver": "bridge", "internal": True}}
cfg.pop("volumes", None)
for service in services.values():
    # Discard upward/host proximity inherited from upstream development Compose.
    for key in ("ports", "extra_hosts", "network_mode", "volumes", "links", "profiles"):
        service.pop(key, None)
    service["networks"] = {"backend": None}
    service["environment"] = {
        k: v for k, v in service.get("environment", {}).items() if v not in (None, "")
    }
    assert not service.get("privileged")
api = services["api"]
api.pop("build")
api["image"] = api_image
api["volumes"] = [{"type": "bind", "source": adapter, "target": "/ucuzubul-adapter", "read_only": True}]
api["depends_on"]["searxng-fixture"] = {"condition": "service_started"}
api["depends_on"]["nuq-postgres"] = {"condition": "service_healthy"}
services["nuq-postgres"]["healthcheck"] = {
    "test": ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U postgres -d postgres"],
    "interval": "3s", "timeout": "3s", "retries": 30,
}
services["searxng-fixture"] = {
    "image": api_image,
    "entrypoint": ["node", "/fixtures/search.mjs"],
    "command": [],
    "user": "10001:10001",
    "read_only": True,
    "cap_drop": ["ALL"],
    "security_opt": ["no-new-privileges:true"],
    "networks": {"backend": None},
    "volumes": [{"type": "bind", "source": fixture, "target": "/fixtures/search.mjs", "read_only": True}],
    "mem_limit": "128m",
}
if feed:
    from pathlib import Path
    source = Path(feed).resolve(strict=True)
    assert source.is_file() and source.stat().st_size <= 2048
    item = json.loads(source.read_text(encoding="utf-8"))
    assert item["url"] == "https://www.prix-carburants.gouv.fr/rubrique/opendata/"
    assert item["title"] == "French government published diesel price"
    assert isinstance(item["content"], str) and item["content"].startswith("Paris 75015; ")
    # Only this validated, minimized snapshot reaches the isolated containers.
    local_copy = Path(output).with_name("public-fuel-feed.json")
    local_copy.write_text(json.dumps(item), encoding="utf-8")
    local_copy.chmod(0o444)
    for name in ("api", "searxng-fixture"):
        svc = services[name]
        svc.setdefault("volumes", []).append({
            "type": "bind", "source": str(local_copy),
            "target": "/public-fuel-feed.json", "read_only": True,
        })
        svc.setdefault("environment", {})["UCUZUBUL_RUNTIME_FEED"] = "/public-fuel-feed.json"
with open(output, "x", encoding="utf-8") as f:
    json.dump(cfg, f)
PY

# Compose is schema-checked before any image download. Build only the two
# upstream support images that have no matching official version tag.
"${compose[@]}" config --quiet
"${compose[@]}" pull api redis rabbitmq
"${compose[@]}" build nuq-postgres playwright-service
"${compose[@]}" up -d --no-build --pull never
"${compose[@]}" exec -T api node --input-type=module - < "$repo/scripts/smoke-firecrawl-runtime-check.mjs"
