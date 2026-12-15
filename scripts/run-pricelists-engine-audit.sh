#!/usr/bin/env bash
# Real observations only: this runner performs no provider network requests.
# Build-time image/package downloads are distinct from the isolated runtime.
set -Eeuo pipefail

repo="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
scratch="$(mktemp -d)"
upstream="$scratch/upstream"
config="$scratch/compose.json"
project="ucuzubul-pricelists-audit-$$"
commit=7666c1f9ae8720a6bba271e0f60b6a217f8a5210
api_image=ghcr.io/firecrawl/firecrawl@sha256:1b223ef18d410f67615f32ccaa3dcedfc26af4286f096247bddca3b624545e63
compose=(docker compose --project-name "$project" --file "$config")
cleanup() {
  result=$?
  trap - EXIT
  if [[ -s "$config" ]]; then
    if (( result != 0 )); then
      "${compose[@]}" ps --all || true
      "${compose[@]}" logs --tail=45 api nuq-postgres rabbitmq searxng fixture || true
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
env -i PATH="$PATH" HOME="$HOME"   POSTGRES_USER=postgres POSTGRES_PASSWORD="$pgpassword" POSTGRES_DB=postgres   USE_DB_AUTHENTICATION=false NUM_WORKERS_PER_QUEUE=1 CRAWL_CONCURRENT_REQUESTS=1   BROWSER_POOL_SIZE=1 MAX_CONCURRENT_JOBS=1   SEARXNG_ENDPOINT=http://fixture:8080 SEARXNG_CATEGORIES=general   docker compose --project-directory "$upstream" --file "$upstream/docker-compose.yaml"     --project-name "$project" config --format json > "$scratch/upstream.json"

python3 - "$scratch/upstream.json" "$config" "$api_image" "$repo/scripts/pricelists-audit-gateway.mjs" "$scratch/adapter" "${1:?Require live observation file}" "$repo/scripts/fixtures/searxng/settings.yml" <<'PY'
import json, sys

original, output, api_image, fixture, adapter, feed, searx_settings = sys.argv[1:]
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
api["depends_on"]["fixture"] = {"condition": "service_started"}
api["networks"]["backend"] = {"aliases": ["firecrawl"]}
api["depends_on"]["nuq-postgres"] = {"condition": "service_healthy"}
services["nuq-postgres"]["healthcheck"] = {
    "test": ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U postgres -d postgres"],
    "interval": "3s", "timeout": "3s", "retries": 30,
}
services["fixture"] = {
    "image": api_image,
    "entrypoint": ["node", "/fixtures/search.mjs", "--serve"],
    "command": [],
    "user": "10001:10001",
    "read_only": True,
    "cap_drop": ["ALL"],
    "security_opt": ["no-new-privileges:true"],
    "networks": {"backend": None},
    "volumes": [{"type": "bind", "source": fixture, "target": "/fixtures/search.mjs", "read_only": True}],
    "mem_limit": "128m",
}
from pathlib import Path
source = Path(feed).resolve(strict=True)
assert source.is_file() and source.stat().st_size <= 65536
observed = json.loads(source.read_text(encoding="utf-8"))
assert observed["source"] == "pricelists.org"
assert len(observed["observations"]) in (3, 5)
local_copy = Path(output).with_name("observed.json")
local_copy.write_text(json.dumps(observed), encoding="utf-8")
local_copy.chmod(0o444)
services["searxng"] = {
    "image": "ghcr.io/searxng/searxng@sha256:3ef88db494711025b27edfc1139f172ac0963b9672d4bd207420d929594146a8",
    "networks": {"backend": None},
    "environment": {"SEARXNG_SETTINGS_PATH": "/settings-fixture.yml"},
    "depends_on": {"fixture": {"condition": "service_started"}},
    "security_opt": ["no-new-privileges:true"],
    "volumes": [{"type": "bind", "source": searx_settings, "target": "/settings-fixture.yml", "read_only": True}],
}
services["audit-probe"] = {
    "image": api_image,
    "entrypoint": ["node", "-e", "setInterval(() => {}, 1000)"],
    "command": [],
    "read_only": True,
    "cap_drop": ["ALL"],
    "security_opt": ["no-new-privileges:true"],
    "networks": {"backend": None},
    "volumes": [{"type": "bind", "source": adapter, "target": "/ucuzubul-adapter", "read_only": True}],
}
for name in ("audit-probe", "fixture"):
    services[name]["volumes"].append({
        "type": "bind", "source": str(local_copy), "target": "/observed.json", "read_only": True,
    })
with open(output, "x", encoding="utf-8") as f:
    json.dump(cfg, f)
PY

# Compose is schema-checked before any image download. Build only the two
# upstream support images that have no matching official version tag.
"${compose[@]}" config --quiet
searx_status=0
firecrawl_status=0
echo "::group::Independent SearXNG audit"
if "${compose[@]}" pull fixture searxng audit-probe &&
  "${compose[@]}" up -d --no-build --pull never fixture searxng audit-probe &&
  timeout 210s "${compose[@]}" exec -T audit-probe node --input-type=module - --searxng < "$repo/scripts/pricelists-audit-gateway.mjs"; then
  echo "SearXNG audit passed"
else
  searx_status=1
  echo "SearXNG audit not verified; proceeding independently with Firecrawl"
fi
echo "::endgroup::"
echo "::group::Independent self-hosted Firecrawl audit"
if "${compose[@]}" pull api fixture redis rabbitmq audit-probe &&
  "${compose[@]}" build nuq-postgres playwright-service &&
  "${compose[@]}" up -d --no-build --pull never api audit-probe &&
  timeout 240s "${compose[@]}" exec -T audit-probe node --input-type=module - --firecrawl < "$repo/scripts/pricelists-audit-gateway.mjs"; then
  echo "Firecrawl audit passed"
else
  firecrawl_status=1
  echo "Firecrawl audit not verified"
fi
echo "::endgroup::"
printf 'SearXNG status=%s; Firecrawl status=%s\n' "$searx_status" "$firecrawl_status"
(( searx_status == 0 && firecrawl_status == 0 ))
