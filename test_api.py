"""Smoke test of /api/estimate against live satellite data. Run: python test_api.py"""
from fastapi.testclient import TestClient

from backend.app import app

SITES = {"sundarbans": (21.9497, 89.1833), "andaman": (11.9966, 92.7402)}


def main():
    client = TestClient(app)
    for region, (lat, lon) in SITES.items():
        def estimate(area):
            response = client.post("/api/estimate", json={
                "site_id": f"TEST-{region.upper()}", "latitude": lat, "longitude": lon,
                "area_hectares": area, "region": region, "manual_ndvi": 0.6,
            })
            assert response.status_code == 200, response.text
            return response.json()

        small, large = estimate(100), estimate(200)
        assert small["carbon_density_tC_ha"] > 0
        assert abs(large["total_carbon_stock_tC"] - 2 * small["total_carbon_stock_tC"]) < 1e-6
        print(f"OK {region}: {small['carbon_density_tC_ha']:.2f} tC/ha")


if __name__ == "__main__":
    main()
