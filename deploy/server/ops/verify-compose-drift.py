#!/usr/bin/env python3
"""校验「照 compose 文件重建 == 线上正在跑的容器」。

覆盖两组、三个容器：
  auth 组：/opt/lrcshare/restore/phase3/compose.yml + compose.auth.yml（project lrcshare-restore-p3）
           → lrcshare-restore-gotrue / lrcshare-restore-postgrest
  data 组：/opt/lrcshare/compose/docker-compose.yml（project lrcshare-data）
           → lrcshare-postgres

做法：把 `docker compose config` 的解析结果与 `docker inspect` 的实际参数逐项比对
（image / cmd / entrypoint / restart / network / ports / 挂载 / healthcheck / env / 内存上限），
另外先用 `compose config -q` 检查「变量未设置」之类告警（stderr 必须为空）。
只读，不启动、不删除、不重启任何容器。

不打印任何密钥明文：env 值不一致时只输出 sha256 前 8 位与长度。

用法（在服务器上，需要能 sudo docker）：
    sudo python3 verify-compose-drift.py          # 两组都查
    sudo python3 verify-compose-drift.py data     # 只查 data 组（postgres）
    sudo python3 verify-compose-drift.py auth     # 只查 auth 组
退出码：0 = 零差异；1 = 有差异。

背景见 运维手册.md 3.1 / 8.10。
"""
import hashlib
import json
import subprocess
import sys

ENV_FILE = "/etc/lrcshare/data.env"

GROUPS = {
    "auth": {
        "dir": "/opt/lrcshare/restore/phase3",
        "project": "lrcshare-restore-p3",
        "files": ["compose.yml", "compose.auth.yml"],
        # 容器名 -> compose 服务名
        "services": {
            "lrcshare-restore-gotrue": "gotrue-restore",
            "lrcshare-restore-postgrest": "postgrest-restore",
        },
    },
    "data": {
        "dir": "/opt/lrcshare/compose",
        "project": "lrcshare-data",
        "files": ["docker-compose.yml"],
        "services": {
            "lrcshare-postgres": "postgres",
        },
    },
}


def run(cmd, cwd):
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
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


def to_bytes(x):
    """mem_limit 可能是 '1536m' 也可能是 '1610612736' 字符串。"""
    if x is None:
        return 0
    s = str(x)
    if s.isdigit():
        return int(s)
    units = {"b": 1, "k": 1024, "m": 1024 ** 2, "g": 1024 ** 3}
    if s[-1].lower() in units:
        return int(float(s[:-1]) * units[s[-1].lower()])
    return int(s)


def expected_mounts(volumes, top_volumes):
    """compose volumes 列表 -> (type, 来源名, 容器内路径, 是否可写)。

    命名卷在 compose 里写的是 volumes 段的键（如 pgdata），实际卷名要查
    top-level volumes 的 name（如 lrcshare-pgdata），否则与 inspect 对不上。
    """
    out = set()
    for v in volumes or []:
        src = v.get("source") or ""
        if v.get("type") == "volume":
            src = (top_volumes.get(src) or {}).get("name") or src
        out.add((v.get("type"), src, v.get("target"), not v.get("read_only", False)))
    return out


def actual_mounts(mounts):
    out = set()
    for m in mounts or []:
        # 命名卷：compose 写卷名，inspect 写宿主路径 + Name
        src = m.get("Name") if m.get("Type") == "volume" else m.get("Source")
        out.add((m.get("Type"), src or "", m.get("Destination"), bool(m.get("RW"))))
    return out


def check_group(gname, g):
    diffs = []
    cwd = g["dir"]
    base = ["sudo", "-n", "docker", "compose", "-p", g["project"]]
    for f in g["files"]:
        base += ["-f", f]
    base += ["--env-file", ENV_FILE]

    # 1) 干跑：变量齐全时 stderr 必须为空（否则说明 env 文件缺键）
    q = subprocess.run(base + ["config", "-q"], cwd=cwd, capture_output=True, text=True)
    if q.returncode != 0:
        diffs.append(f"[{gname}] compose config -q 失败 exit={q.returncode}: {q.stderr.strip()}")
    elif q.stderr.strip():
        for line in q.stderr.strip().splitlines():
            diffs.append(f"[{gname}] compose config -q 告警: {line.strip()}")

    cfg = json.loads(run(base + ["config", "--format", "json"], cwd))

    for cname, svc in g["services"].items():
        insp = json.loads(run(["sudo", "-n", "docker", "inspect", cname], cwd))[0]
        spec = cfg["services"][svc]
        img = json.loads(run(["sudo", "-n", "docker", "image", "inspect", spec["image"]], cwd))[0]["Config"]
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

        # 挂载：命名卷按卷名比，bind 按宿主路径比；只读标志也要一致
        cmp("mounts", actual_mounts(insp.get("Mounts")),
            expected_mounts(spec.get("volumes"), cfg.get("volumes") or {}))

        # 内存上限（compose mem_limit 有写才比）
        if spec.get("mem_limit") is not None:
            cmp("mem_limit", insp["HostConfig"].get("Memory") or 0, to_bytes(spec["mem_limit"]))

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
    return diffs


def main():
    want = sys.argv[1:] or list(GROUPS)
    unknown = [w for w in want if w not in GROUPS]
    if unknown:
        print("未知分组:", ", ".join(unknown), "；可选:", ", ".join(GROUPS))
        return 2

    diffs = []
    for gname in want:
        diffs += check_group(gname, GROUPS[gname])

    print("=== 差异项 ===")
    for d in diffs:
        print(d)
    if not diffs:
        print("（零差异：config -q 无告警；image / cmd / entrypoint / restart / network / ports / "
              "挂载 / 内存上限 / healthcheck / env 键值全部一致）")
    print(f"\n差异总数: {len(diffs)}")
    return 0 if not diffs else 1


if __name__ == "__main__":
    sys.exit(main())
