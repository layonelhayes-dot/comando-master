# KSI AI — Phase 1 Foundation

KSI AI is the intelligence layer of the KSI ecosystem. It is not a replacement for KSI or STINGER:
- **KSI** owns the platform, projects, permissions and integrations.
- **KSI AI** interprets goals, plans work, manages context and selects models.
- **STINGER** remains the central execution engine for implementation operations.

## Phase 1 scope

This isolated package establishes a small, testable backend:
- FastAPI service and health endpoint.
- SQLite persistence for tasks and conversation memory.
- Provider abstraction with an explicit mock mode and optional OpenAI-compatible endpoint.
- Goal-to-plan endpoint.
- Persistent task creation and retrieval.

This is a foundation, not a claim that autonomous coding, 3D generation, image generation or video generation is already implemented.

## Run

Python 3.11+ recommended.

```bash
cd ksi-ai
python -m venv .venv
# activate the virtual environment, then:
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload
```

Open `/docs` for the API documentation and `/health` for service status.

## Model configuration

The default provider is `mock`. It makes the API testable without paid services or credentials and clearly identifies its output as a mock plan.

To connect a compatible provider, configure:
- `KSI_AI_PROVIDER=openai_compatible`
- `KSI_AI_BASE_URL` (provider's API base URL)
- `KSI_AI_MODEL`
- `KSI_AI_API_KEY` (store only in a private runtime secret manager; never commit it)

The adapter uses the OpenAI-compatible `/chat/completions` interface. Provider compatibility and free-tier availability must be checked before use.

## Safety boundaries

- No arbitrary shell, filesystem or browser execution in this phase.
- No automatic deployment, purchases, destructive changes or credential handling.
- Task records are plans/status records only; STINGER integration requires a separately reviewed adapter.
- Keep secrets out of Git and use environment variables.
- SQLite is suitable for this initial prototype; move to managed PostgreSQL only after the data model and operational needs are validated.

## Tests

```bash
pip install -r requirements-dev.txt
pytest -q
```

## Current status

Phase 1 foundation scaffold. Not yet production-ready and not yet connected to the live KSI interface or STINGER.
