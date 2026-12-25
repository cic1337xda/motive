from typing import Any
from pydantic import BaseModel


class ApiResponse(BaseModel):
    success: bool = True
    message: str = "Operation completed successfully"
    data: Any = None
    error: str | None = None
