#!/usr/bin/env python3
"""校验「照 compose 文件重建 == 线上正在跑的容器」。

做法：把 `docker compose config` 的解析结果与 `docker inspect` 的实际参数逐项比对
（image / cmd / entrypoint / restart / network / ports / 挂载 / healthcheck / env）。
只读，不启动、不删除、不重启任何容器。

不打印任何密钥明文：env 值不一致时只输出 sha256 前 8 位与长度。

用法（在服务器上，需要能 sudo docker）：
    sudo python3 verify-compose-drift.py
退出码：0 = 零差异；1 = 有差异。

背景见 运维手册.md 3.1。
"""
import hashlib
import json
import subprocess
import sys

PHASE3 = "/opt/lrcshare/restore/phase3"
PROJECT = "lrcshare-restore-p3"
ENV_FILE = "/etc/lrcshare/data.env"

# 容器名 -> compose 服务名
SERVICES = {
    "lrcshare-restore-gotrue": "gotrue-restore",
    "lrcshare-restore-postgrest": "postgrest-restore",
}


def run(cmd):
    r = subprocess.run(cmd, cwd=PHASE3, capture_output=True, text=True)
    if r.returncode != 0:
        print("命令失败:", " ".join(cmd))
        print(r.stderr)
        sys.exit(1)
    return r.stdout


def h(v):
    return hashlib.sha256((v or "").encode()).hexdigest()[:8]


def to_ns(x):
    """healthcheck 时长统一换算成纳秒，避免 '10s' 与 10000000000 误判。"""
    if x is None:
        return 0
    if isinstance(x, (int, float)):
        return int(x)
    s = str(x)
    if s.endswith("ms"):
        return int(float(s[:-2]) * 1e6)
    if s.endswith("s"):
        return int(float(s[:-1]) * 1e9)
    if s.endswith("m"):
        return int(float(s[:-1]) * 60e9)
    return int(s)


def main():
    cfg = json.loads(run([
        "sudo", "-n", "docker", "compose", "-p", PROJECT,
        "-f", "compose.yml", "-f", "compose.auth.yml",
        "--env-file", ENV_FILE, "config", "--format", "json",
    ]))

    diffs = []
    for cname, svc in SERVICES.items():
        insp = json.loads(run(["sudo", "-n", "docker", "inspect", cname]))[0]
        spec = cfg["services"][svc]
        img = json.loads(run(["sudo", "-n", "docker", "image", "inspect", spec["image"]]))[0]["Config"]
        tag = f"[{cname}]"

        def cmp(label, actual, expected):
            if actual != expected:
                diffs.append(f"{tag} {label}: inspect={actual!r} compose={expected!r}")

        cmp("image", insp["Config"]["Image"], spec["image"])

        # compose 未写 command/entrypoint 时，实际取镜像默认值
        exp_cmd = spec.get("command")
        exp_ep = spec.get("entrypoint")
        cmp("cmd", insp["Config"].get("Cmd"), img.get("Cmd") if exp_cmd is None else exp_cmd)
        cmp("entrypoint", insp["Config"].get("Entrypoint"),
            img.get("Entrypoint") if exp_ep is None else exp_ep)

        cmp("restart", insp["HostConfig"]["RestartPolicy"]["Name"] or "no",
            spec.get("restart") or "no")
        cmp("network", insp["HostConfig"]["NetworkMode"], cfg["networks"]["data-internal"]["name"])

        actual_ports = {}
        for cport, binds in (insp["HostConfig"].get("PortBindings") or {}).items():
            for b in binds or []:
                actual_ports[cport] = (b.get("HostIp") or "", b.get("HostPort") or "")
        expected_ports = {}
        for p in spec.get("ports") or []:
            expected_ports[f"{p['target']}/tcp"] = (p.get("host_ip") or "", str(p.get("published") or ""))
        cmp("ports", dict(sorted(actual_ports.items())), dict(sorted(expected_ports.items())))

        cmp("mounts", insp["Mounts"], [])

        ahc = insp["Config"].get("Healthcheck") or {}
        shc = spec.get("healthcheck") or {}
        if shc.get("disable"):
            cmp("healthcheck", ahc.get("Test"), ["NONE"])
        else:
            cmp("healthcheck.test", ahc.get("Test"), shc.get("test"))
            for key, field in (("interval", "Interval"), ("timeout", "Timeout"),
                               ("retries", "Retries"), ("start_period", "StartPeriod")):
                cmp(f"healthcheck.{key}", to_ns(ahc.get(field)), to_ns(shc.get(key)))

        actual_env = {}
        for kv in insp["Config"].get("Env") or []:
            k, _, v = kv.partition("=")
            actual_env[k] = v
        expected_env = dict(spec.get("environment") or {})
        for kv in img.get("Env") or []:  # 镜像自带默认 env（如 PATH）
            k, _, v = kv.partition("=")
            expected_env.setdefault(k, v)

        for k in sorted(set(actual_env) | set(expected_env)):
            if k not in expected_env:
                diffs.append(f"{tag} env 多余（compose 未定义）: {k} (hash={h(actual_env[k])})")
            elif k not in actual_env:
                diffs.append(f"{tag} env 缺失（compose 有但容器无）: {k}")
            elif actual_env[k] != expected_env[k]:
                diffs.append(
                    f"{tag} env 值不一致: {k} inspect_hash={h(actual_env[k])} "
                    f"compose_hash={h(expected_env[k])} "
                    f"len_inspect={len(actual_env[k])} len_compose={len(expected_env[k])}"
                )

    print("=== 差异项 ===")
    for d in diffs:
        print(d)
    if not diffs:
        print("（零差异：image / cmd / entrypoint / restart / network / ports / 挂载 / healthcheck / env 键值全部一致）")
    print(f"\n差异总数: {len(diffs)}")
    return 0 if not diffs else 1


if __name__ == "__main__":
    sys.exit(main())
