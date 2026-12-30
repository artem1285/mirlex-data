#!/usr/bin/env python3
"""Fail-closed read-only MIRLEX Engine integration audit. No legal approval implied."""
import json
import os
import sys
import urllib.request
import urllib.error
import traceback
from pathlib import Path

BASE = os.environ.get("MIRLEX_MCP_URL", "https://yellow-tree-7185.camaction1285.workers.dev/mcp")
EXPECTED = {
    "get_radar_registry_index", "get_radar_batch", "get_radar_card",
    "get_eco_expert_package", "get_rop_expert_package", "get_mirlex_core",
    "get_rop_tests", "get_carwash_rules", "list_mirlex_industries",
    "get_industry_research", "get_industry_rulepack"
}

def rpc(method, params=None):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}).encode()
    request = urllib.request.Request(BASE, body, {"Content-Type": "application/json", "Accept": "application/json, text/event-stream", "MCP-Protocol-Version": "2025-03-26", "User-Agent": "MIRLEX-Integration-Audit/1.0 (+GitHub-Actions)"}, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            raw = response.read().decode()
            content_type = response.headers.get("Content-Type", "")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:1200]
        raise RuntimeError(f"MCP HTTP {exc.code} method={method}: {detail}") from exc
    if "text/event-stream" in content_type or raw.lstrip().startswith("event:") or raw.lstrip().startswith("data:"):
        events = [line[5:].strip() for line in raw.splitlines() if line.startswith("data:")]
        if not events:
            raise RuntimeError(f"MCP SSE without data, method={method}: {raw[:300]}")
        data = next((event for item in events if (event := json.loads(item)).get("id") == 1), json.loads(events[-1]))
    else:
        data = json.loads(raw)
    if "error" in data:
        raise AssertionError(f"MCP error {method}: {data['error']}")
    return data["result"]

def call(name, args=None):
    result = rpc("tools/call", {"name": name, "arguments": args or {}})
    if result.get("isError"):
        raise AssertionError(f"{name} isError: {result}")
    if "structuredContent" in result:
        return result["structuredContent"]
    for block in result.get("content", []):
        if block.get("type") == "text":
            return json.loads(block["text"])
    raise AssertionError(f"No JSON response from {name}")

def require(condition, message):
    if not condition:
        raise AssertionError(message)

def indexed_paths(index, radar_id):
    return {row["path"] for row in index["registries"] if radar_id in row.get("ids", [])}

def nested_id_present(obj, radar_id):
    if isinstance(obj, dict):
        return obj.get("id") == radar_id or any(nested_id_present(value, radar_id) for value in obj.values())
    if isinstance(obj, list):
        return any(nested_id_present(value, radar_id) for value in obj)
    return False

def run():
    # The checked-out canonical index and package are the minimum freshness
    # requirement. A newer live index is allowed if it includes these paths/IDs.
    root = Path(__file__).resolve().parents[2]
    canonical = json.loads((root / "research/registry/master-index.json").read_text(encoding="utf-8"))
    canonical_package = json.loads((root / "engine/expert-packages.v1.json").read_text(encoding="utf-8"))
    failures = []
    def check(condition, message):
        if not condition:
            failures.append(message)
            print("FAIL:", message)
        return bool(condition)

    names = {t["name"] for t in rpc("tools/list")["tools"]}
    require(EXPECTED <= names, f"Missing MCP tools: {sorted(EXPECTED - names)}")
    response = call("get_radar_registry_index")
    require(response.get("ok") is True and response.get("registry", {}).get("registries"), "Radar registry unavailable")
    live = response["registry"]
    local_pairs = {(r["path"], i) for r in canonical["registries"] for i in r.get("ids", [])}
    live_pairs = {(r["path"], i) for r in live["registries"] for i in r.get("ids", [])}
    local_paths = {r["path"] for r in canonical["registries"]}
    live_paths = {r["path"] for r in live["registries"]}
    check(not (local_paths - live_paths), f"Live index missing canonical paths: {sorted(local_paths - live_paths)}")
    check(not (local_pairs - live_pairs), f"Live index missing canonical path/ID pairs: {sorted(local_pairs - live_pairs)}")
    check(str(live.get("updated_on", "")) >= str(canonical.get("updated_on", "")), f"Stale index: live={live.get('updated_on')} checkout={canonical.get('updated_on')}")
    check(all(isinstance(r.get("ids"), list) for r in live["registries"]), "Missing ids arrays in live registry")
    print(f"INDEX: live={len(live_paths)}, checkout={len(local_paths)}")

    for radar_id in ("ROP-004", "ROP-008", "IND-STORM-001"):
        expected = indexed_paths(live, radar_id) | indexed_paths(canonical, radar_id)
        require(expected, f"No indexed paths for {radar_id}")
        card = call("get_radar_card", {"id": radar_id})
        found = {r.get("source") for r in card.get("records", [])
                 if r.get("card", {}).get("id") == radar_id and r.get("source")}
        extra = found - expected
        missing = expected - found
        check(not extra, f"{radar_id}: unexpected evidence paths: {sorted(extra)}")
        bulk_ok = card.get("ok") is True and card.get("complete") is True and not card.get("failures") and not missing and not extra
        check(bulk_ok, f"{radar_id}: bulk retrieval incomplete ({len(found & expected)}/{len(expected)} paths; missing={sorted(missing)}; errors={len(card.get('failures', []))})")
        # Addressed fallback is an independent diagnostic, not a way to turn
        # a broken bulk endpoint or stale live index into a passing release.
        verified = found & expected
        for path in sorted(missing & live_paths):
            batch = call("get_radar_batch", {"path": path})
            if batch.get("ok") is True and batch.get("source") == path and nested_id_present(batch.get("record"), radar_id):
                verified.add(path)
        print(f"DELIVERY: {radar_id} {'COMPLETE_BY_BATCH' if verified == expected and not bulk_ok else 'COMPLETE_BULK' if bulk_ok else 'PARTIAL'} {len(verified)}/{len(expected)} paths; remaining={sorted(expected - verified)}")
        check(verified == expected, f"{radar_id}: addressed delivery incomplete: {sorted(expected - verified)}")

    industries = call("list_mirlex_industries")
    registry = industries.get("data", industries)
    check(registry.get("industry_count", 0) >= 58, "Industry registry regressed below 58")
    industry = call("get_industry_research", {"industry_id": "IND-002"})
    check(industry.get("ok") is True and industry.get("expert_passport"), "IND-002 research unavailable")
    expected_fallback = canonical_package.get("retrieval_contract", {}).get("radar_retrieval_fallback")
    for name, key in [("get_eco_expert_package", "ECO_EXPERT"), ("get_rop_expert_package", "ROP_EXPERT")]:
        package = call(name)
        check(package.get("ok") is True and package.get("expert") == key, f"{key} package failed")
        check(package.get("core", {}).get("rules"), f"{key} common core missing")
        actual_fallback = package.get("packages", {}).get("retrieval_contract", {}).get("radar_retrieval_fallback")
        check(expected_fallback is not None and actual_fallback == expected_fallback, f"{key} retrieval fallback not current")
    require(not failures, f"{len(failures)} integration checks failed; see FAIL and DELIVERY rows")
    print("PASS: 11 MCP tools, current canonical index, exact ROP and ECO source coverage, 58+ industries, IND-002 and both expert packages")
    print("LIMIT: this tests server retrieval, not actual model decisions, legal validation, or radar write pipeline")

if __name__ == "__main__":
    try:
        run()
    except Exception as exc:
        print(f"FAIL: {type(exc).__name__}: {exc}", file=sys.stderr)
        traceback.print_exc(file=sys.stderr)
        sys.exit(1)
