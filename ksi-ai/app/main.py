from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, HTTPException

from app.db import get_task, init_db, list_memories, save_memory, save_task
from app.providers import ProviderError, get_provider
from app.schemas import (
    MemoryCreateRequest,
    MemoryResponse,
    PlanRequest,
    PlanResponse,
    TaskCreateRequest,
    TaskResponse,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="KSI AI",
    version="0.1.0",
    description="Intelligence foundation for the KSI ecosystem.",
    lifespan=lifespan,
)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "ksi-ai", "phase": 1}


@app.get("/v1/capabilities")
async def capabilities():
    return {
        "planning": True,
        "persistent_tasks": True,
        "persistent_memory": True,
        "model_provider": get_provider().name,
        "execution": False,
        "image_generation": False,
        "video_generation": False,
        "3d_generation": False,
        "stinger_connected": False,
    }


@app.post("/v1/plan", response_model=PlanResponse)
async def create_plan(request: PlanRequest):
    try:
        provider = get_provider()
        plan = await provider.create_plan(request.goal)
    except ProviderError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return PlanResponse(
        goal=request.goal,
        plan=plan,
        provider=provider.name,
        mode="mock" if provider.name == "mock" else "model",
    )


@app.post("/v1/tasks", response_model=TaskResponse)
async def create_task(request: TaskCreateRequest):
    try:
        provider = get_provider()
        plan = await provider.create_plan(request.goal)
    except ProviderError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    item = save_task(str(uuid4()), request.goal, plan)
    return item


@app.get("/v1/tasks/{task_id}", response_model=TaskResponse)
async def read_task(task_id: str):
    item = get_task(task_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Tarefa não encontrada.")
    return item


@app.post("/v1/memories", response_model=MemoryResponse)
async def create_memory(request: MemoryCreateRequest):
    memory_id = save_memory(request.scope, request.content)
    items = list_memories(request.scope, limit=100)
    item = next((memory for memory in items if memory["id"] == memory_id), None)
    if item is None:
        raise HTTPException(status_code=500, detail="Não foi possível recuperar a memória salva.")
    return item


@app.get("/v1/memories/{scope}", response_model=list[MemoryResponse])
async def read_memories(scope: str, limit: int = 20):
    return list_memories(scope, limit)
