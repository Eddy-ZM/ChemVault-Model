"""Check resolved packages, including source installs missed by static scanners."""

import json
import re
from importlib.metadata import distribution, distributions
from pathlib import Path
from urllib.request import Request, urlopen


def audit():
    queries = [
        {"package": {"name": d.name.lower(), "ecosystem": "PyPI"}, "version": d.version}
        for d in distributions()
    ]
    # Check the installed artifact, not just the text of the requirement.
    pillow = distribution("Pillow")
    source = json.loads(pillow.read_text("direct_url.json") or "{}")
    if source:
        url = source["url"]
        commit = re.fullmatch(
            r"https://github\.com/python-pillow/Pillow/archive/([0-9a-f]{40})\.tar\.gz", url
        )
        digest = source["archive_info"]["hashes"]["sha256"]
        lock = Path(__file__).with_name("requirements.in").read_text().splitlines()
        if not commit or f"Pillow @ {url}#sha256={digest}" not in lock:
            raise SystemExit("Unexpected Pillow source or archive hash")
        queries.append({"commit": commit[1]})
        print(f"Verified Pillow {pillow.version} from {commit[1]} ({digest})")

    request = Request(
        "https://api.osv.dev/v1/querybatch",
        data=json.dumps({"queries": queries}).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urlopen(request, timeout=30) as response:
        results = json.load(response)["results"]
    failed = False
    for query, result in zip(queries, results, strict=True):
        if result.get("vulns") or result.get("next_page_token"):
            print(query, [v["id"] for v in result.get("vulns", [])])
            failed = True
    if failed:
        raise SystemExit("OSV reported vulnerable dependencies")
    print(f"All {len(queries)} OSV queries passed")


def smoke_test():
    from PIL import Image, ImageMath
    from main import SmilesPayload, generate, health

    image = Image.new("I", (1, 1), 2)
    result = ImageMath.lambda_eval(lambda args: args["im"] + 1, im=image)
    if result.getpixel((0, 0)) != 3 or health()["status"] != "ok":
        raise SystemExit("Pillow or backend health check failed")
    if not generate(SmilesPayload(smiles="CCO"))["success"]:
        raise SystemExit("RDKit 3D generation failed")
    print("Pillow, backend health and RDKit 3D checks passed")


if __name__ == "__main__":
    audit()
    smoke_test()
