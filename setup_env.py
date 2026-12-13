"""Create blockchain/.env with random passwords and API key. Never overwrites existing values."""
import re
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENV = ROOT / "blockchain" / ".env"
SECRETS = ("COMPANY_PASSWORD", "ADMIN_PASSWORD", "MINT_API_KEY")


def main():
    text = (ENV if ENV.exists() else ENV.with_name(".env.example")).read_text(encoding="utf-8")
    for name in SECRETS:
        line = f"{name}={secrets.token_urlsafe(12)}"
        found = re.search(rf"^{name}=(.*)$", text, re.M)
        if not found:
            text = text.rstrip("\n") + f"\n{line}\n"
        elif not found.group(1).strip():
            text = text[:found.start()] + line + text[found.end():]
    ENV.write_text(text, encoding="utf-8")
    ENV.chmod(0o600)
    print(f"Secrets are in {ENV} (not committed to git). Keep a backup.")


if __name__ == "__main__":
    main()
