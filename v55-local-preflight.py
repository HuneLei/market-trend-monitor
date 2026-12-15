"""D-stage local-only preparation. No SDK import, login, acquisition or live unlock."""
import argparse
import importlib.metadata
import json
import os
import sys

REQUIRED = ("ACCOUNT_SCOPE", "LOCAL_PROCESSING_PERMISSION", "DERIVED_OUTPUT_PERMISSION",
            "TRUSTED_SDK_AND_CONTRACT", "REAL_CALENDAR_AND_COSTS",
            "ORIGINAL_DATA_AND_CAUSALITY_GATES", "LOCAL_RUNTIME_REVIEW")
CLOUD_MARKERS = ("CI", "GITHUB_ACTIONS", "GITLAB_CI", "TF_BUILD", "JENKINS_URL",
                 "CODESPACES", "KAGGLE_KERNEL_RUN_TYPE", "COLAB_RELEASE_TAG")

def preflight():
    installed = {}
    for package in ("tqsdk", "pandas"):
        try:
            importlib.metadata.version(package)
            installed[package] = True
        except importlib.metadata.PackageNotFoundError:
            installed[package] = False
    cloud = any(k in os.environ for k in CLOUD_MARKERS)
    return dict(status="BLOCKED", reason="CLOUD_OR_CI" if cloud else
                "AUTHORIZATION_AND_REAL_RUNTIME_NOT_VERIFIED",
                environment="CLOUD_MARKER_PRESENT" if cloud else "LOCALITY_UNVERIFIED",
                dependencies=installed, required=list(REQUIRED),
                marketRequests=0, realShadowEnabled=False, realHistoryEnabled=False,
                realPlanEnabled=False, realChartEnabled=False, formalSignalsEnabled=False,
                eligibleForPromotion=False, publicHistoryExport=False, publicChartExport=False)

def main():
    parser = argparse.ArgumentParser(description="V5.5 D offline readiness only")
    parser.add_argument("--preflight", action="store_true", required=True)
    parser.parse_args()
    try:
        print(json.dumps(preflight(), ensure_ascii=True))
    except Exception:
        print('{"status":"BLOCKED","reason":"PREFLIGHT_ERROR","marketRequests":0}')
    return 2

if __name__ == "__main__":
    sys.exit(main())
