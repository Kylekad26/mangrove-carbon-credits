"""The same checks as test_api.py with the satellite service faked. Run: python test_api_mock.py"""
import backend.app
import test_api

backend.app.fetch_live_sentinel2_bands = lambda lat, lon: {
    "status": "success",
    "metadata": {"scene_id": "MOCK_SCENE", "cloud_cover_percent": 5.0},
    "bands": {"NDVI": 0.6},
}

test_api.main()
