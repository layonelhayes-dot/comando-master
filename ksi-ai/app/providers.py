import httpx

from app.config import get_settings


class ProviderError(RuntimeError):
    pass


class ModelProvider:
    name = "base"

    async def create_plan(self, goal: str) -> list[str]:
        raise NotImplementedError


class MockProvider(ModelProvider):
    name = "mock"

    async def create_plan(self, goal: str) -> list[str]:
        return [
            "Clarificar requisitos, restrições e critérios de aceitação.",
            "Pesquisar e selecionar ferramentas e modelos compatíveis.",
            "Dividir o objetivo em tarefas pequenas, ordenadas por dependência.",
            "Executar cada tarefa em ambiente isolado e registrar checkpoints.",
            "Testar os resultados, corrigir falhas e validar os critérios de aceitação.",
            "Entregar artefatos, limitações conhecidas e próximos passos.",
        ]


class OpenAICompatibleProvider(ModelProvider):
    name = "openai_compatible"

    async def create_plan(self, goal: str) -> list[str]:
        settings = get_settings()
        if not settings.base_url or not settings.model or not settings.api_key:
            raise ProviderError(
                "Provider incompleto: configure BASE_URL, MODEL e API_KEY no ambiente privado."
            )

        url = settings.base_url.rstrip("/") + "/chat/completions"
        headers = {"Authorization": f"Bearer {settings.api_key}"}
        payload = {
            "model": settings.model,
            "temperature": 0.2,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "Você é o planejador da KSI AI. Crie um plano técnico conciso, "
                        "ordenado, verificável e seguro. Não afirme que executou tarefas. "
                        "Retorne somente uma lista numerada de etapas."
                    ),
                },
                {"role": "user", "content": goal},
            ],
        }
        try:
            async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
                response = await client.post(url, headers=headers, json=payload)
                response.raise_for_status()
                data = response.json()
                content = data["choices"][0]["message"]["content"]
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
            raise ProviderError(f"Falha ao consultar o provedor: {exc}") from exc

        steps = []
        for line in str(content).splitlines():
            cleaned = line.strip().lstrip("-*•0123456789. )\t")
            if cleaned:
                steps.append(cleaned)
        if not steps:
            raise ProviderError("O provedor não retornou etapas utilizáveis.")
        return steps[:20]


def get_provider() -> ModelProvider:
    provider = get_settings().provider.strip().lower()
    if provider == "mock":
        return MockProvider()
    if provider in {"openai_compatible", "openai-compatible"}:
        return OpenAICompatibleProvider()
    raise ProviderError(f"Provedor não suportado: {provider}")
