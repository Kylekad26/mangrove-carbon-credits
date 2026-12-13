"""One-command start: installs dependencies, creates .env, runs the chain (if Node is installed) and the app."""
import os
import shutil
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CHAIN = ROOT / "blockchain"
VENV = ROOT / "venv"
PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def run(*cmd, cwd=ROOT):
    subprocess.run([str(c) for c in cmd], cwd=cwd, check=True)


def port_open(port):
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) == 0


def env_value(name):
    for line in (CHAIN / ".env").read_text(encoding="utf-8").splitlines():
        if line.startswith(name + "="):
            return line.split("=", 1)[1].strip()
    return os.getenv(name, "")


def stop(node):
    """Stop the chain, including the child process that npx starts."""
    if os.name == "nt":
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(node.pid)], capture_output=True)
    else:
        try:
            os.killpg(node.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass


def start_local_chain():
    npm, npx = shutil.which("npm"), shutil.which("npx")
    if not (npm and npx):
        print("\nNode.js not found: starting without blockchain (approval and retiring are disabled).\n")
        return None
    run(npm, "install", cwd=CHAIN)
    node = None
    if not port_open(8545):
        node = subprocess.Popen([npx, "hardhat", "node"], cwd=CHAIN, stdout=subprocess.DEVNULL,
                                start_new_session=True)
        for _ in range(120):
            if port_open(8545):
                break
            if node.poll() is not None:
                sys.exit("The local chain stopped. Run 'npx hardhat node' in blockchain/ to see why.")
            time.sleep(0.5)
        else:
            stop(node)
            sys.exit("The local chain did not start within 60 seconds.")
    try:
        run(npx, "hardhat", "run", "scripts/deploy.js", "--network", "localhost", cwd=CHAIN)
    except BaseException:
        if node:
            stop(node)
        raise
    return node


def main():
    # Stop the chain on a plain `kill` too, not only on Ctrl+C
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    if not PYTHON.exists():
        run(sys.executable, "-m", "venv", VENV)
    run(PYTHON, "-m", "pip", "install", "-q", "-r", ROOT / "requirements.txt")
    run(PYTHON, ROOT / "setup_env.py")
    local = env_value("NETWORK").lower() in ("", "local")
    node = start_local_chain() if local else None
    print(f"\nOpen http://127.0.0.1:8000/login  (passwords are in blockchain/.env)\n")
    try:
        run(PYTHON, "-m", "uvicorn", "backend.app:app", "--port", "8000")
    except KeyboardInterrupt:
        pass
    finally:
        if node:
            stop(node)


if __name__ == "__main__":
    main()
