from fastapi.testclient import TestClient

from app.main import app


def test_health():
    with TestClient(app) as client:
        response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["service"] == "ksi-ai"


def test_plan_uses_explicit_mock_provider(monkeypatch, tmp_path):
    monkeypatch.setenv("KSI_AI_DATABASE_PATH", str(tmp_path / "test.sqlite3"))
    monkeypatch.setenv("KSI_AI_PROVIDER", "mock")
    from app.config import get_settings
    get_settings.cache_clear()

    with TestClient(app) as client:
        response = client.post("/v1/plan", json={"goal": "Criar um aplicativo simples"})
    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "mock"
    assert body["mode"] == "mock"
    assert len(body["plan"]) >= 3
    get_settings.cache_clear()


def test_task_persists_and_can_be_retrieved(monkeypatch, tmp_path):
    monkeypatch.setenv("KSI_AI_DATABASE_PATH", str(tmp_path / "tasks.sqlite3"))
    monkeypatch.setenv("KSI_AI_PROVIDER", "mock")
    from app.config import get_settings
    get_settings.cache_clear()

    with TestClient(app) as client:
        created = client.post("/v1/tasks", json={"goal": "Planejar uma ferramenta de automação"})
        assert created.status_code == 200
        task_id = created.json()["id"]
        fetched = client.get(f"/v1/tasks/{task_id}")
    assert fetched.status_code == 200
    assert fetched.json()["id"] == task_id
    get_settings.cache_clear()
