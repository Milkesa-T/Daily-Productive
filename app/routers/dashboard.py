from datetime import datetime, date, timedelta
from collections import defaultdict
from typing import List, Dict, Any
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, noload

from app.core.database import get_db
from app.models.models import Task, Habit, Goal, User
from app.routers.auth import get_current_user
from app.routers.habits import calculate_streaks
from app.schemas.schema import DashboardSummaryResponse, _serialize_utc_iso

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    tz_offset: int = Query(0, description="Client timezone offset in minutes (JS getTimezoneOffset)"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    utc_now = datetime.utcnow()
    local_now = utc_now - timedelta(minutes=tz_offset)
    today = local_now.date()

    local_start = datetime.combine(today, datetime.min.time())
    local_end = datetime.combine(today, datetime.max.time())

    # Convert local day bounds back to UTC for comparison with UTC DB timestamps
    start_of_today = local_start + timedelta(minutes=tz_offset)
    end_of_today = local_end + timedelta(minutes=tz_offset)
    seven_days_ago = start_of_today - timedelta(days=7)

    # 1. Goals (fetched without selectin tasks so we only query tasks once)
    all_user_goals = (
        db.query(Goal)
        .options(noload(Goal.tasks))
        .filter(Goal.user_id == current_user.id)
        .all()
    )
    goal_title_map = {g.id: g.title for g in all_user_goals}

    # 2. Tasks
    all_user_tasks = db.query(Task).filter(Task.user_id == current_user.id).all()
    tasks_by_goal: Dict[int, List[Task]] = defaultdict(list)
    for t in all_user_tasks:
        if t.goal_id is not None:
            tasks_by_goal[t.goal_id].append(t)

    tasks_today = [
        t for t in all_user_tasks
        if t.due_date and start_of_today <= t.due_date <= end_of_today
    ]
    overdue_tasks = [
        t for t in all_user_tasks
        if t.due_date and t.due_date < start_of_today and not t.is_completed
    ]
    completed_today = sum(1 for t in tasks_today if t.is_completed)

    def _serialize_task(t: Task) -> Dict[str, Any]:
        return {
            "id": t.id,
            "title": t.title,
            "description": t.description,
            "priority_level": t.priority_level,
            "due_date": _serialize_utc_iso(t.due_date),
            "is_completed": t.is_completed,
            "is_overdue": bool(t.due_date and t.due_date < start_of_today and not t.is_completed),
            "goal_id": t.goal_id,
            "goal_title": goal_title_map.get(t.goal_id) if t.goal_id else None,
            "category_id": t.category_id,
            "reminder_id": t.reminder_id,
        }

    # Focus tasks (today's tasks + overdue tasks)
    display_tasks = [_serialize_task(t) for t in (tasks_today + overdue_tasks)]

    # All tasks (incomplete first, then due_date asc, then newest)
    sorted_all_tasks = sorted(
        all_user_tasks,
        key=lambda t: (
            bool(t.is_completed),
            t.due_date is None,
            t.due_date or datetime.max,
            -(t.id or 0),
        ),
    )
    all_tasks_items = [_serialize_task(t) for t in sorted_all_tasks]

    # Weekly completion rate
    recent_tasks = [
        t for t in all_user_tasks
        if (t.due_date and t.due_date >= seven_days_ago) or (t.created_at and t.created_at >= seven_days_ago)
    ]
    if recent_tasks:
        recent_completed = sum(1 for t in recent_tasks if t.is_completed)
        weekly_rate = round((recent_completed / len(recent_tasks)) * 100.0, 1)
    else:
        weekly_rate = 100.0 if all_user_tasks and all(t.is_completed for t in all_user_tasks) else 0.0

    # 3. Habits
    all_user_habits = db.query(Habit).filter(Habit.user_id == current_user.id).all()
    habits_list = []
    habits_completed_today_count = 0
    for h in all_user_habits:
        completion_dates = {c.completed_date for c in h.completions} if h.completions else set()
        c_streak, l_streak, c_today = calculate_streaks(completion_dates, today=today)
        if c_today:
            habits_completed_today_count += 1
        habits_list.append({
            "id": h.id,
            "name": h.name,
            "frequency_type": h.frequency_type,
            "target_count": h.target_count,
            "current_streak": c_streak,
            "longest_streak": l_streak,
            "completed_today": c_today,
            "category_id": h.category_id,
        })

    # 4. Goals progress computed in memory from already-fetched tasks
    goals_list = []
    for g in all_user_goals:
        g_tasks = tasks_by_goal.get(g.id, [])
        total = len(g_tasks)
        completed = sum(1 for t in g_tasks if t.is_completed)
        progress = round((completed / total) * 100.0, 1) if total > 0 else (g.progress_percentage or 0.0)
        goals_list.append({
            "id": g.id,
            "title": g.title,
            "description": g.description,
            "start_date": g.start_date.isoformat() if g.start_date else None,
            "target_date": g.target_date.isoformat() if g.target_date else None,
            "progress_percentage": progress,
            "total_tasks": total,
            "completed_tasks": completed,
            "created_at": _serialize_utc_iso(g.created_at),
            "updated_at": _serialize_utc_iso(g.updated_at),
        })

    return DashboardSummaryResponse(
        today=today.isoformat(),
        tasks={
            "total_today": len(tasks_today),
            "completed_today": completed_today,
            "overdue_count": len(overdue_tasks),
            "total_all": len(all_tasks_items),
            "items": display_tasks,
            "all_items": all_tasks_items,
        },
        habits={
            "total_habits": len(all_user_habits),
            "completed_today": habits_completed_today_count,
            "items": habits_list,
        },
        goals=goals_list,
        weekly_completion_rate=weekly_rate,
    )
