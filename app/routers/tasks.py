from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.webhook import trigger_n8n_webhook
from app.models.models import Task, User
from app.routers.auth import get_current_user, get_optional_current_user
from app.schemas.schema import TaskCreate, TaskResponse, TaskUpdate, _serialize_utc_iso

router = APIRouter(prefix="/tasks", tags=["Tasks"])

# 1. CREATE
@router.post("", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
def create_task(
    task_in: TaskCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    new_task = Task(**task_in.model_dump(), user_id=current_user.id)
    db.add(new_task)
    db.commit()
    db.refresh(new_task)
    if new_task.due_date:
        due_iso = _serialize_utc_iso(new_task.due_date)
        payload = {
            "event": "task_created",
            "task_id": new_task.id,
            "title": new_task.title,
            "description": new_task.description or "",
            "due_date": due_iso,
            "due_time": due_iso,
            "priority_level": new_task.priority_level,
        }
        background_tasks.add_task(trigger_n8n_webhook, payload)
    return new_task

# 2. READ ALL
@router.get("", response_model=List[TaskResponse])
def get_all_tasks(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(Task).filter(Task.user_id == current_user.id).all()

# 3. READ BY ID
@router.get("/{task_id}", response_model=TaskResponse)
def get_task_by_id(
    task_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    task = db.query(Task).filter(Task.id == task_id, Task.user_id == current_user.id).first()
    if not task:
        raise HTTPException(status_code=404, detail=f"Task with ID {task_id} not found")
    return task

# 4. UPDATE (PATCH)
@router.patch("/{task_id}", response_model=TaskResponse)
def update_task(
    task_id: int,
    task_in: TaskUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    update_data = task_in.model_dump(exclude_unset=True)

    if current_user:
        db_task = db.query(Task).filter(Task.id == task_id, Task.user_id == current_user.id).first()
    else:
        # Service / webhook callback (e.g. n8n saving Google Calendar event ID back as reminder_id)
        if list(update_data.keys()) == ["reminder_id"]:
            db_task = db.query(Task).filter(Task.id == task_id).first()
        else:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    if not db_task:
        raise HTTPException(status_code=404, detail=f"Task with ID {task_id} not found")

    had_reminder = bool(db_task.reminder_id)
    old_reminder_id = db_task.reminder_id
    old_due = db_task.due_date

    for key, value in update_data.items():
        setattr(db_task, key, value)

    # If user cleared due_date on a synced task, remove calendar link and delete event
    cleared_due = had_reminder and ("due_date" in update_data) and (db_task.due_date is None)
    if cleared_due:
        db_task.reminder_id = None

    db.commit()
    db.refresh(db_task)

    if cleared_due:
        payload = {
            "event": "task_deleted",
            "task_id": db_task.id,
            "gcal_event_id": old_reminder_id,
            "reminder_id": old_reminder_id,
        }
        background_tasks.add_task(trigger_n8n_webhook, payload)
    elif not had_reminder and db_task.due_date and (old_due is None):
        due_iso = _serialize_utc_iso(db_task.due_date)
        payload = {
            "event": "task_created",
            "task_id": db_task.id,
            "title": db_task.title,
            "description": db_task.description or "",
            "due_date": due_iso,
            "due_time": due_iso,
            "priority_level": db_task.priority_level,
        }
        background_tasks.add_task(trigger_n8n_webhook, payload)
    elif db_task.reminder_id and any(f in update_data for f in ["title", "description", "due_date"]):
        due_iso = _serialize_utc_iso(db_task.due_date) if db_task.due_date else None
        payload = {
            "event": "task_updated",
            "task_id": db_task.id,
            "gcal_event_id": db_task.reminder_id,
            "reminder_id": db_task.reminder_id,
            "title": db_task.title,
            "description": db_task.description or "",
            "due_date": due_iso,
            "due_time": due_iso,
            "priority_level": db_task.priority_level,
        }
        background_tasks.add_task(trigger_n8n_webhook, payload)

    return db_task

# 5. DELETE
@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    db_task = db.query(Task).filter(Task.id == task_id, Task.user_id == current_user.id).first()
    if not db_task:
        raise HTTPException(status_code=404, detail=f"Task with ID {task_id} not found")
    if db_task.reminder_id:
        payload = {
            "event": "task_deleted",
            "task_id": db_task.id,
            "gcal_event_id": db_task.reminder_id,
            "reminder_id": db_task.reminder_id,
        }
        background_tasks.add_task(trigger_n8n_webhook, payload)
    db.delete(db_task)
    db.commit()
    return None
