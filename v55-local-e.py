"""E-stage offline acceptance candidate. No SDK import, credentials or network.
A real provider is deliberately not constructible by this module."""
import argparse
import importlib.metadata as metadata
import importlib.util
import json
import os
import platform
import sys
from pathlib import Path

SCOPES=("ACCOUNT_ENTITLEMENT","LOCAL_PROCESSING","DERIVED_OUTPUT","PERMITTED_CONTRACTS",
        "TRUSTED_SDK","CALENDAR_COSTS","ORIGINAL_DATA_GATES","LOCAL_RUNTIME")
FLAGS=("realShadowEnabled","realHistoryEnabled","realPlanEnabled","realChartEnabled",
       "formalSignalsEnabled","eligibleForPromotion","publicHistoryExport","publicChartExport")
CLOUD=("CI","GITHUB_ACTIONS","GITLAB_CI","TF_BUILD","JENKINS_URL","CODESPACES",
       "KAGGLE_KERNEL_RUN_TYPE","COLAB_RELEASE_TAG","AWS_EXECUTION_ENV","K_SERVICE")
REASONS=("EVIDENCE_NOT_VERIFIED","CLOUD_MARKER_PRESENT","REAL_CONNECTOR_DISABLED",
         "SYNTHETIC_CHECK_PASS","SYNTHETIC_CHECK_FAILED","INVALID_OUTPUT")
def load(name,file):
    s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m

def evidence_check(evidence=None):
    # Only status categories, never evidence contents or paths. A declaration
    # is not proof. No external evidence parser or approval token is trusted.
    return {k:"UNVERIFIED" for k in SCOPES}

def local_environment():
    installed={}
    for name in ("pandas","tqsdk"):
        try: metadata.version(name);installed[name]=True
        except metadata.PackageNotFoundError: installed[name]=False
    return dict(cloudMarker=any(k in os.environ for k in CLOUD),
                windows=platform.system()=="Windows",python311=sys.version_info[:2]==(3,11),
                virtualEnv=sys.prefix!=sys.base_prefix,dependencies=installed,
                localityVerified=False)

def report(reason="EVIDENCE_NOT_VERIFIED"):
    return dict(status="BLOCKED",reason=reason,marketRequests=0,
                evidence=evidence_check(),environment=local_environment(),
                **{k:False for k in FLAGS})

def open_real_sdk(*args,**kwargs):
    # Not a capability switch. No import or provider instantiation even with
    # fabricated evidence, callbacks, credentials or environment flags.
    return report("REAL_CONNECTOR_DISABLED")

def safe_output(value):
    # Exact schema, types, and enumerated leaf values, not redaction by regex.
    try:
        if type(value) is not dict or set(value)!=set(("status","reason","marketRequests","evidence","environment")+FLAGS): raise ValueError()
        if value["status"]!="BLOCKED" or value["reason"] not in REASONS: raise ValueError()
        if type(value["marketRequests"]) is not int or value["marketRequests"]!=0: raise ValueError()
        if any(value[k] is not False for k in FLAGS): raise ValueError()
        e=value["evidence"]; env=value["environment"]
        if type(e) is not dict or set(e)!=set(SCOPES) or any(v!="UNVERIFIED" for v in e.values()): raise ValueError()
        if type(env) is not dict or set(env)!={"cloudMarker","windows","python311","virtualEnv","dependencies","localityVerified"}: raise ValueError()
        if any(type(env[k]) is not bool for k in env if k!="dependencies") or env["localityVerified"]: raise ValueError()
        deps=env["dependencies"]
        if type(deps) is not dict or set(deps)!={"pandas","tqsdk"} or any(type(v) is not bool for v in deps.values()): raise ValueError()
        return json.dumps(value,sort_keys=True,allow_nan=False)
    except (ValueError,TypeError,KeyError):
        return '{"status":"BLOCKED","reason":"INVALID_OUTPUT","marketRequests":0}'

def main():
    parser=argparse.ArgumentParser(description="E offline readiness only")
    parser.add_argument("--preflight",action="store_true",required=True)
    parser.parse_args()
    try:
        v=report()
        if v["environment"]["cloudMarker"]: v["reason"]="CLOUD_MARKER_PRESENT"
        print(safe_output(v))
    except Exception:
        print('{"status":"BLOCKED","reason":"INVALID_OUTPUT","marketRequests":0}')
    return 2

if __name__=="__main__": sys.exit(main())
