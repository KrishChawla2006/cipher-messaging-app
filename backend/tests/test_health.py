import unittest

from sqlalchemy import text

from app.core.config import settings
from app.database import engine, verify_connection
from app.main import app
from app.routers.health import health


class HealthFoundationTests(unittest.TestCase):
    def test_app_imports_without_error(self) -> None:
        self.assertEqual(app.title, "Cipher API")

    def test_health_payload(self) -> None:
        self.assertEqual(
            health(),
            {
                "status": "healthy",
                "application": "Cipher API",
            },
        )

    def test_cors_allows_local_frontend_origins(self) -> None:
        self.assertIn("http://localhost:8080", settings.cors_origins)
        self.assertIn("http://127.0.0.1:8080", settings.cors_origins)
        self.assertIn("http://localhost:5173", settings.cors_origins)
        self.assertIn("http://127.0.0.1:5173", settings.cors_origins)
        self.assertNotIn("*", settings.cors_origins)

    def test_sqlite_connection_enforces_foreign_keys(self) -> None:
        verify_connection()
        with engine.connect() as connection:
            enabled = connection.execute(text("PRAGMA foreign_keys")).scalar()
        self.assertEqual(enabled, 1)


if __name__ == "__main__":
    unittest.main()
