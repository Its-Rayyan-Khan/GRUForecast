import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import main  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("TWELVE_API_SECRET_KEY", "")
        with TestClient(main.app) as test_client:
            yield test_client
