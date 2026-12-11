import unittest
from pathlib import Path
from fastapi.testclient import TestClient
import main

class TestWorkstationBackend(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)

    def test_health(self):
        r = self.client.get("/api/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "ok")

    def test_path_traversal_blocked(self):
        r = self.client.post("/api/verify-sha256?relative_path=../../Windows/System32/cmd.exe&expected_sha256=abc")
        self.assertEqual(r.status_code, 400)

    def test_hardware_and_shared_registries(self):
        self.assertEqual(self.client.get("/api/hardware").status_code, 200)
        self.assertEqual(self.client.get("/api/assets").status_code, 200)
        self.assertEqual(self.client.get("/api/characters").status_code, 200)
        self.assertEqual(self.client.get("/api/projects").status_code, 200)
        self.assertEqual(self.client.get("/api/storage").status_code, 200)

if __name__ == "__main__":
    unittest.main()
