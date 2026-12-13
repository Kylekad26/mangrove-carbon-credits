"""Checks which estimates are refused or blocked from approval. Offline. Run: python test_guards.py"""
from fastapi.testclient import TestClient

import backend.app as api

SITE = {"site_id": "GUARD-001", "latitude": 21.9497, "longitude": 89.1833,
        "area_hectares": 100, "region": "sundarbans"}


def fake_satellite(ndvi, source="REAL"):
    api.fetch_live_sentinel2_bands = lambda lat, lon: {
        "status": "success", "ndvi_source": source,
        "metadata": {"scene_id": "MOCK", "cloud_cover_percent": 5.0},
        "bands": {"NDVI": ndvi},
    }


def main():
    client = TestClient(api.app)
    api.SESSIONS["test-admin"] = {"username": "admin", "role": "admin"}

    def estimate(**changes):
        return client.post("/api/estimate", json={**SITE, **changes})

    def approve():
        return client.post("/api/approve/GUARD-001", headers={"Authorization": "Bearer test-admin"})

    fake_satellite(-0.1)
    assert estimate().json()["detail"]["error"] == "NO_VEGETATION"

    fake_satellite(0.6)
    assert estimate(latitude=23.0, longitude=88.0).json()["detail"]["error"] == "OUTSIDE_MANGROVE_ZONE"
    assert estimate(manual_ndvi=5).status_code == 422

    assert estimate(manual_ndvi=0.9).json()["ndvi_source"] == "MANUAL"
    assert approve().status_code == 409

    fake_satellite(0.6, "MODELLED")
    assert estimate().json()["ndvi_source"] == "MODELLED"
    assert approve().status_code == 409

    fake_satellite(0.6)
    assert estimate().json()["ndvi_source"] == "REAL"
    assert approve().status_code != 409  # passes the guard (no chain needed here)

    print("OK: all guard checks passed")


if __name__ == "__main__":
    main()
