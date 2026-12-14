from pydantic import BaseModel, Field


class PlanRequest(BaseModel):
    goal: str = Field(min_length=3, max_length=8000)


class PlanResponse(BaseModel):
    goal: str
    plan: list[str]
    provider: str
    mode: str


class TaskCreateRequest(BaseModel):
    goal: str = Field(min_length=3, max_length=8000)


class TaskResponse(BaseModel):
    id: str
    goal: str
    status: str
    plan: list[str]
    created_at: str
    updated_at: str


class MemoryCreateRequest(BaseModel):
    scope: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=1, max_length=12000)


class MemoryResponse(BaseModel):
    id: int
    scope: str
    content: str
    metadata: dict
    created_at: str
